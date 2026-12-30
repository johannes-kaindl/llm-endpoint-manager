// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle des Plugins am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt nur: Liste und
 *  Modelle kommen aus der Plugin-API v1, die Prüfung aus demselben Client wie die Zeile im Einstellungs-Tab, Kontextlänge und Modelltyp aus denselben
 *  Lesefunktionen wie deren Hinweise, die Reihenfolge aus derselben Funktion wie
 *  „Zuerst verwenden“. Keine Antwort trägt ein Token oder eine Adresse mit Zugangsdaten (`core/cli-view`); Token setzen und Endpunkte samt Token
 *  einlesen gibt es hier nicht. Die Texte sind Englisch und laufen nicht über die Sprachtexte des Plugins. */
import { blockedAutomatic, newlyBlockedAutomatic } from "../core/reachability";
import type { Plugin } from "obsidian";
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { realClock } from "../../../kit-obsidian/clock";
import { endpointStatusText } from "../../../kit-obsidian/endpoint-status-text";
import { CliActionError, cliChoiceListParam, cliChoiceParam, cliCount, cliLimit, cliSealed, cliShown, cliStateText, cliTextParam, cliWithDeadline, type CliOutcome, type CliParamSpec } from "../../../kit/cli-contract";
import { normalizeEndpoint } from "../../../kit/endpoint";
import type { EndpointStatus } from "../../../kit/endpoint_diagnostics";
import { publicLabel, publicUrl, urlSecrets } from "../../../kit/redact";
import type { ApiError, ModelListStatus } from "../core/api-types";
import { CLI_TRANSPORTS, endpointItem, planMoveToFront } from "../core/cli-view";
import { cliSafe } from "../../../kit/cli-safe";
import { CAPABILITIES, secretIdOf, type ManagedEndpoint, type Provider } from "../core/model";
import { embeddingVerdict, modelKindAskable, type EmbeddingVerdict } from "../core/embedding-check";
import { firstActive } from "../core/reachability";
import type { EndpointManagerController } from "./controller";
import { loadModelContext, loadModelKind } from "./http";

/** So lange warten `models`, `check` und `inspect` höchstens; jede Anfrage darin hat selbst 5 s. Danach ein Fehler, die Anfrage läuft im Hintergrund aus. */
export const CLI_NETWORK_DEADLINE_MS = 60_000;

const LIST_LIMIT = 50;
const MODEL_LIMIT = 200;

const LIST_CAP = cliLimit("endpoints", { fallback: LIST_LIMIT });
const MODEL_CAP = cliLimit("models", { fallback: MODEL_LIMIT });
const idParam = (description: string, required: boolean): CliParamSpec => ({ name: "id", value: "<id>", description, required });


/** Jeder Wert, der in keiner Antwort stehen darf: die Tokens aller Zeilen, verwaiste Einträge und Zugangsdaten aus Adressen. */
function knownSecrets(host: EndpointManagerController): string[] {
  const ids = new Set<string>(host.orphanSecrets());
  const out: string[] = [];
  for (const e of host.settings.endpoints) {
    if (e.secretId) ids.add(e.secretId);
    ids.add(secretIdOf(e.id));
    out.push(...urlSecrets(e.url));
  }
  for (const id of ids) {
    const value = host.secrets.get(id);
    if (value) out.push(value);
  }
  return out;
}

/** Lässt von dem, was eine Aktion wirft, nur eigene Sätze hinaus (eine fremde Meldung kann eine Adresse oder einen Schlüssel tragen); jede Antwort geht
 *  durch `cliSafe`. */
async function answer(host: EndpointManagerController, run: () => CliOutcome | Promise<CliOutcome>): Promise<CliOutcome> {
  try {
    return await cliSealed(
      async () => {
        const out = await run();
        return { ...out, ...cliSafe({ summary: out.summary, details: [...(out.details ?? [])], data: out.data ?? {} }, knownSecrets(host)) };
      },
      "the action failed inside the plugin; the message is not repeated here because it may hold an address or a key",
    );
  } catch (e) {
    // Nach `cliSealed` ist es immer ein eigener Satz; auch der kann ein Echo tragen (eine Bezeichnung, ein Modellname), also maskiert.
    if (!(e instanceof CliActionError)) throw e;
    const secrets = knownSecrets(host);
    throw new CliActionError(e.code, cliSafe(e.message, secrets), e.hint, e.extra.data === undefined ? e.extra : { ...e.extra, data: cliSafe(e.extra.data, secrets) });
  }
}

function notFound(): CliActionError {
  return new CliActionError("not-found", "no endpoint with that id", "llm-endpoint-manager:list names the ids.");
}

function endpointOf(host: EndpointManagerController, id: string): ManagedEndpoint {
  const e = host.settings.endpoints.find((x) => x.id === id);
  if (!e) throw notFound();
  return e;
}

const positionOf = (host: EndpointManagerController, id: string): number => host.settings.endpoints.findIndex((e) => e.id === id) + 1;
const secretMissing = (host: EndpointManagerController, e: ManagedEndpoint): boolean => e.secretId !== undefined && host.token(e.secretId, e.url) === null;
const hasSecret = (host: EndpointManagerController, e: ManagedEndpoint): boolean => e.secretId !== undefined && host.token(e.secretId, e.url) !== null;
const nameOf = (e: ManagedEndpoint): string => `${publicLabel(e.label)} [${e.id}]`;

function list(host: EndpointManagerController, call: CliCall): CliOutcome {
  const id = cliTextParam(call.values, "id");
  if (id !== undefined && ["capability", "transports", "limit"].some((p) => call.values[p] !== undefined)) {
    throw new CliActionError("usage", "id= names one endpoint; it does not take capability=, transports= or limit=");
  }
  const capability = cliChoiceParam(call.values, "capability", CAPABILITIES);
  const transports = cliChoiceListParam(call.values, "transports", CLI_TRANSPORTS) ?? [...CLI_TRANSPORTS];
  const limit = LIST_CAP.read(call.values);
  const one = id === undefined ? null : host.api.get(id);
  if (id !== undefined && !one) throw notFound();
  const found = one ? [one] : host.api.list({ ...(capability ? { capability } : {}), transports });
  const cut = cliShown(found, limit);
  const shown = cut.shown.map((e) => {
    const stored = endpointOf(host, e.id);
    const missing = secretMissing(host, stored);
    const token = e.hasSecret ? "token stored" : missing ? "token missing from the keychain" : "no token";
    const model = e.defaultModel ? `; model ${e.defaultModel}` : "";
    return {
      item: endpointItem(e, positionOf(host, e.id), missing),
      line: `${positionOf(host, e.id)}. ${nameOf(stored)} ${publicUrl(e.url).url} (${e.provider}; ${e.capabilities.join(", ") || "no capability"}; ${e.enabled ? "on" : "off"}; ${token}${model})`,
    };
  });
  const filter = `${capability ? ` with capability ${capability}` : ""}${call.values.transports === undefined ? "" : ` with transport ${transports.join(" or ")}`}`;
  const summary = one
    ? `Endpoint ${nameOf(endpointOf(host, one.id))}, position ${positionOf(host, one.id)} of ${host.settings.endpoints.length}.`
    : found.length === 0
      ? `No endpoint${filter} in the list.`
      : `${cliCount(found.length, "endpoint")}${filter}, in the order of priority.`;
  return {
    summary,
    effect: "none",
    details: [...shown.map((s) => s.line), ...cut.more],
    data: { total: cut.total, truncated: cut.truncated, endpoints: shown.map((s) => s.item) },
  };
}

const inTime = <T>(work: Promise<T>): Promise<T> => cliWithDeadline(() => work, {
  what: "the server", timers: realClock, ms: CLI_NETWORK_DEADLINE_MS,
  note: "the request goes on in the background and its answer is dropped",
  hint: "Check the server and call again.",
});

function modelError(error: ApiError["error"]): CliActionError {
  if (error === "not-found") return notFound();
  if (error === "disabled") return new CliActionError("refused", "the endpoint is switched off", "Switch it on in the settings of the plugin.");
  if (error === "secret-missing") return new CliActionError("refused", "the endpoint expects a token that is not in the keychain of this device, or was entered there for another server", "Enter the token in the settings of the plugin, or allow it there for this address.");
  return new CliActionError("failed", `the model list could not be read (${error})`);
}

const CACHED = "The answer may come from the cache of this session; add force to ask the server again.";

async function models(host: EndpointManagerController, call: CliCall): Promise<CliOutcome> {
  const limit = MODEL_CAP.read(call.values);
  const e = endpointOf(host, call.values.id ?? "");
  const r: ModelListStatus | ApiError = await inTime(host.api.modelList(e.id, { force: call.flags.force === true }));
  if ("error" in r) throw modelError(r.error);
  if (!r.reachable && r.models.length === 0) {
    throw new CliActionError("failed", `${nameOf(e)} did not answer, so there is no model list`, `llm-endpoint-manager:check id=${e.id} says why. ${CACHED}`, { data: { id: e.id, reachable: false } });
  }
  const cut = cliShown(r.models, limit);
  const { shown, total } = cut;
  return {
    summary: total === 0 ? `${nameOf(e)} answers but gives no model list.` : `${cliCount(total, "model")} at ${nameOf(e)}.`,
    effect: "none",
    details: [...shown, ...cut.more],
    data: { id: e.id, label: publicLabel(e.label), reachable: r.reachable, total, truncated: cut.truncated, models: shown },
  };
}

function statusMessage(provider: Provider, status: EndpointStatus): string {
  if (provider === "apple-shortcuts") return status.reachable ? "This device can run Shortcuts; Apple Intelligence itself is not checked." : "Shortcuts exist on iOS and macOS only.";
  return endpointStatusText(status.kind, { lang: "en" });
}

async function check(host: EndpointManagerController, call: CliCall): Promise<CliOutcome> {
  const id = cliTextParam(call.values, "id");
  const rows = id === undefined ? [...host.settings.endpoints] : [endpointOf(host, id)];
  const results = await inTime(Promise.all(rows.map(async (e) => {
    const status = await host.clientOf(e).probe().catch((): EndpointStatus => ({ reachable: false, kind: "unknown", klartext: "" }));
    return { e, status };
  })));
  const items = results.map(({ e, status }) => {
    const address = publicUrl(e.url);
    return {
      position: positionOf(host, e.id), id: e.id, label: publicLabel(e.label), url: address.url, ...(address.trimmed ? { url_trimmed: true } : {}),
      provider: e.provider, enabled: e.enabled, has_secret: hasSecret(host, e), secret_missing: secretMissing(host, e),
      reachable: status.reachable, status: status.kind, message: statusMessage(e.provider, status),
    };
  });
  // Welche Zeile `resolve("chat")` bekäme, lässt sich nur sagen, wenn jede Zeile gefragt wurde. Wie in `resolve()` zählt je Adresse die erste aktive Zeile.
  const reach = new Map<string, boolean>();
  for (const { e, status } of results) {
    const key = normalizeEndpoint(e.url);
    if (e.enabled && !reach.has(key)) reach.set(key, status.reachable);
  }
  const active = id === undefined ? firstActive(rows, "chat", (u) => reach.get(u), host.token) : null;
  const answered = items.filter((i) => i.reachable).length;
  const pick = active ? ` resolve("chat") would pick ${nameOf(active)}.` : ' resolve("chat") would find no endpoint.';
  const only = id === undefined ? undefined : rows[0];
  const summary = only
    ? `${nameOf(only)} ${answered === 1 ? "answered" : "did not answer"}.`
    : rows.length === 0
      ? "The endpoint list is empty, no server was asked."
      : `${answered} of ${cliCount(rows.length, "endpoint")} answered.${pick}`;
  return {
    summary,
    effect: "none",
    details: items.map((i) => `${i.position}. ${i.label} [${i.id}] ${i.url} ${i.reachable ? "reachable" : "not reachable"}: ${i.message}${i.enabled ? "" : " (switched off)"}${i.secret_missing ? " (token missing from the keychain)" : ""}`),
    data: { total: items.length, reachable: answered, ...(id === undefined ? { active_chat: active?.id ?? null } : {}), endpoints: items },
  };
}

const EMBEDDING_NOTE: Partial<Record<EmbeddingVerdict, string>> = {
  mismatch: " The row has embedding switched on, but the server calls this a chat model.",
  unverified: " The row has embedding switched on; nothing says this model can do it.",
};

/** Was der Server über das Standardmodell einer Zeile sagt: Kontextlänge und Modelltyp, wie die Hinweise im Einstellungs-Tab. Lädt kein Modell. */
async function inspect(host: EndpointManagerController, call: CliCall): Promise<CliOutcome> {
  const e = endpointOf(host, call.values.id ?? "");
  if (secretMissing(host, e)) throw modelError("secret-missing");
  const model = e.model?.trim() ?? "";
  // Kurzbefehl-, A1111- und ComfyUI-Zeilen nennen weder Kontext noch Typ; ohne Standardmodell gibt es nichts zu fragen (Claude nennt nur den Kontext).
  const asked = model !== "" && (modelKindAskable(e) || e.provider === "anthropic");
  const cfg = host.withToken(e);
  const [context, kind] = asked ? await inTime(Promise.all([loadModelContext(cfg, e.provider), loadModelKind(cfg, e.provider)])) : [null, "unknown" as const];
  const max = context?.maxContextLength ?? null;
  const loaded = context?.loadedContextLength ?? null;
  const verdict = embeddingVerdict(e, kind);
  const address = publicUrl(e.url);
  const tokens = [loaded === null ? "" : `loaded ${loaded}`, max === null ? "" : `max ${max}`].filter((s) => s !== "").join(", ");
  const summary = !asked
    ? model === ""
      ? `${nameOf(e)} has no default model, so no server was asked.`
      : `The protocol ${e.provider} reports neither context length nor model type; no server was asked.`
    : tokens === "" && kind === "unknown"
      ? `The server of ${nameOf(e)} says nothing about ${model}. llm-endpoint-manager:check id=${e.id} says whether it answers.`
      : `${model} at ${nameOf(e)}: ${kind === "unknown" ? "model type not reported" : `${kind} model`}, ${tokens === "" ? "context length not reported" : `context ${tokens} tokens`}.`;
  return {
    summary: `${summary}${EMBEDDING_NOTE[verdict] ?? ""}`,
    effect: "none",
    data: {
      id: e.id, label: publicLabel(e.label), url: address.url, ...(address.trimmed ? { url_trimmed: true } : {}), provider: e.provider,
      model: model === "" ? null : model, asked, context_loaded: loaded, context_max: max, model_kind: kind, embedding_check: verdict,
    },
  };
}

async function moveToFront(host: EndpointManagerController, call: CliCall, write: boolean): Promise<CliOutcome> {
  const id = call.values.id ?? "";
  const plan = planMoveToFront(host.settings.endpoints, id);
  if (!plan) throw notFound();
  const e = endpointOf(host, id);
  const data = { id, label: publicLabel(e.label), from_position: plan.index + 1, to_position: 1, order: plan.next.map((x) => x.id) };
  if (plan.index === 0) return { summary: `${nameOf(e)} is already first.`, effect: "unchanged", data };
  const details = plan.next.map((x, i) => `${i + 1}. ${nameOf(x)}`);
  const { token } = host;
  for (const b of newlyBlockedAutomatic(blockedAutomatic(host.settings.endpoints, token), blockedAutomatic(plan.next, token))) {
    details.push(`Note: ${publicLabel(b.label)} is set to never stand in; at the front it is used automatically for ${b.capability}.`);
  }
  if (write) await host.moveToFront(id);
  return {
    summary: `${write ? "Moved" : "Would move"} ${nameOf(e)} from position ${plan.index + 1} to the front of the endpoint list in the plugin settings.`,
    effect: "changed",
    details,
    data,
  };
}

export function llmEndpointManagerCliActions(host: EndpointManagerController): CliAction[] {
  return [
    {
      name: "list",
      description: "List the endpoints in the order of priority: id, label, address, protocol, capabilities, switched on or off, and whether a token is stored. Without transports= every endpoint is listed. Tokens are never part of the answer; credentials, query and long path parts of an address are left out. Reads only, asks no server.",
      writes: false,
      params: [
        idParam("Only the endpoint with this id (not together with capability=, transports= or limit=).", false),
        { name: "capability", value: "<capability>", description: `Only endpoints with this capability: ${CAPABILITIES.join(", ")}.` },
        { name: "transports", value: "<list>", description: `Only these transports, comma-separated: ${CLI_TRANSPORTS.join(", ")} (default: all).` },
        LIST_CAP.param,
      ],
      run: (call) => answer(host, () => list(host, call)),
    },
    {
      name: "models",
      description: `Read the model list of one endpoint, as neighbor plugins get it; sends the stored token to that server and loads no model. Answered from the cache of the session unless force is given. Waits at most ${CLI_NETWORK_DEADLINE_MS / 1000} seconds. Writes nothing.`,
      writes: false,
      params: [
        idParam("The endpoint, by its id.", true),
        { name: "force", description: "Drop the cached model list and reachability of this address and ask the server again." },
        MODEL_CAP.param,
      ],
      run: (call) => answer(host, () => models(host, call)),
    },
    {
      name: "check",
      description: `Ask every endpoint (or the one of id=) whether it answers, as "Check connections" in the settings does, switched-off rows too; sends each stored token to its server and loads no model. Without id= the answer names the endpoint resolve("chat") would pick. Waits at most ${CLI_NETWORK_DEADLINE_MS / 1000} seconds. Writes nothing.`,
      writes: false,
      params: [idParam("Only the endpoint with this id.", false)],
      run: (call) => answer(host, () => check(host, call)),
    },
    {
      name: "inspect",
      description: `Ask the server of one endpoint what it says about the default model of the row: context length (loaded and maximum) and whether it is a chat or an embedding model, as the notes in the settings show. Sends the stored token to that server and loads no model. Waits at most ${CLI_NETWORK_DEADLINE_MS / 1000} seconds. Writes nothing.`,
      writes: false,
      params: [idParam("The endpoint, by its id.", true)],
      run: (call) => answer(host, () => inspect(host, call)),
    },
    {
      name: "move-to-front",
      description: 'Move one endpoint to the front of the list, as "Use first" in the settings does. The order is the priority: neighbor plugins get the endpoints in the new order at once. Writes the plugin settings, no vault file.',
      writes: true,
      dryRun: true,
      stateOnly: true,
      params: [idParam("The endpoint, by its id.", true)],
      preview: (call) => answer(host, () => moveToFront(host, call, false)),
      run: (call) => answer(host, () => moveToFront(host, call, true)),
    },
  ];
}

/** Was der Statusbefehl zeigt: Zählwerte und die Namen der Plugins, die seit dem Start Endpunkte angefragt haben. Keine Adressen, keine Tokens, keine Netzanfrage. */
export function llmEndpointManagerCliState(host: EndpointManagerController): Record<string, unknown> {
  const eps = host.settings.endpoints;
  const callers = host.handle.callers();
  const names = [...new Set(callers.map((c) => c.caller))].join(", ");
  return cliSafe({
    endpoints: eps.length,
    endpoints_enabled: eps.filter((e) => e.enabled).length,
    keychain: host.keychain,
    ...(host.keychain ? { orphan_tokens: host.orphanSecrets().length } : {}),
    consumer_calls: callers.length,
    ...(names === "" ? {} : { consumers: cliStateText(names) }),
  }, knownSecrets(host));
}

export function registerLlmEndpointManagerCli(plugin: Plugin, host: EndpointManagerController): CliRegistration {
  return registerCliActions(plugin, llmEndpointManagerCliActions(host), { state: () => llmEndpointManagerCliState(host) });
}
