// vendored from obsidian-kit@0.164.6, src/apps/llm-endpoint-manager/core/api.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { createSignal } from "../../../kit/typed-emitter";
import { createModelListCache } from "../../../kit/model-list-cache";
import { redactKeys } from "../../../kit/redact";
import { errorMessage } from "../../../kit/error-message";
import type { SecretStore } from "../../../kit/secrets";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import { normalizeEndpoint } from "../../../kit/endpoint";
import { LLM_ENDPOINT_MANAGER_API_VERSION, type ApiEndpoint, type ApiError, type EndpointTransport, type ImportResult, type ManagerApi, type ModelListStatus, type ResolvedEndpoint } from "./api-types";
import { byTransport } from "./list-ops";
import { withVision } from "./model-rows";
import { byCapability, importEndpoints } from "./list-ops";
import { blockedAutomatic, newlyBlockedAutomatic, type BlockedAuto } from "./reachability";
import { toPersisted, type Capability, type ManagedEndpoint, type ManagerSettings, type Provider } from "./model";
import { createReachabilityCache, materializable, materialize, resolveFirst, type Materialized, type ReachabilityCache } from "./reachability";

/** Das Kit-Gegenstück (`resolveEndpointSource`, `embedding-connection`) reicht `transports` auch an `materialize` durch; die vendorte
 *  Schnittstellenzeile nennt nur `caller`. */
type MaterializeOpts = { caller?: string; transports?: EndpointTransport[] };

export interface CallerRecord { caller: string; capability?: Capability; at: number }
const CALLER_RING = 50;

export interface ApiDeps {
  /** Meldet dem Nutzer, dass ein gesperrter Eintrag durch eine Änderung jetzt von selbst benutzt wird (`newlyBlockedAutomatic`). */
  blockedNowAutomatic?(entries: BlockedAuto[]): void;
  settings(): ManagerSettings;
  /** Schreibt den neuen Zustand (Import). Der Aufrufer persistiert; die API mutiert nichts still. */
  replaceSettings(next: ManagerSettings): Promise<void>;
  secrets: SecretStore;
  probe(m: Materialized, provider: Provider): Promise<boolean>;
  listModels(m: Materialized, provider: Provider): Promise<string[]>;
  now(): number;
  mint(): string;
}

export interface ManagerApiHandle {
  api: ManagerApi;
  callers(): CallerRecord[];
  notifyChanged(): void;
  reachability: ReachabilityCache;
  /** Bei jeder Mutation eines Eintrags rufen (URL, Token, enabled, Entfernen). */
  invalidateUrl(url: string): void;
}

function toApiEndpoint(e: ManagedEndpoint, secrets: SecretStore): ApiEndpoint {
  const out: ApiEndpoint = {
    id: e.id, label: e.label, url: e.url, provider: e.provider, capabilities: [...e.capabilities],
    enabled: e.enabled, hasSecret: e.secretId !== undefined && secrets.has(e.secretId),
  };
  if (e.model) out.defaultModel = e.model;
  if (e.backend) out.backend = e.backend;
  if (e.models) out.models = withVision(e.models);
  if (e.transport) out.transport = e.transport;
  if (e.shortcut) out.shortcut = e.shortcut;
  if (e.allowInsecureHttp === true) out.allowInsecureHttp = true;
  if (e.neverFallback === true) out.neverFallback = true;
  return out;
}

/** `message` ist Anzeige, nicht tragend (Vertrag `ApiError`): wer verzweigt, liest `error`. Ein Eintrag, den der Aufrufer wegen seines Transports nicht sehen darf, liest sich wie eine unbekannte ID. */
const notFound = (): ApiError => ({ error: "not-found", message: "no endpoint with this id for this caller" });

function toResolved(m: Materialized): ResolvedEndpoint {
  const out: ResolvedEndpoint = { id: m.ep.id, label: m.ep.label, config: m.config };
  if (m.ep.model) out.defaultModel = m.ep.model;
  if (m.ep.backend) out.backend = m.ep.backend;
  if (m.ep.models) out.models = withVision(m.ep.models);
  if (m.ep.transport) out.transport = m.ep.transport;
  if (m.ep.shortcut) out.shortcut = m.ep.shortcut;
  return out;
}

export function createManagerApi(deps: ApiDeps): ManagerApiHandle {
  const reachability = createReachabilityCache(() => deps.now());
  const models = createModelListCache();
  const changed = createSignal();
  const callers: CallerRecord[] = [];
  const token = (sid: string): string | null => deps.secrets.get(sid);
  const record = (caller: string | undefined, capability?: Capability): void => {
    if (!caller) return;
    callers.push({ caller, capability, at: deps.now() });
    if (callers.length > CALLER_RING) callers.splice(0, callers.length - CALLER_RING);
  };
  const safeProbe = (m: Materialized): Promise<boolean> => deps.probe(m, m.ep.provider).catch(() => false);
  const find = (id: string): ManagedEndpoint | undefined => deps.settings().endpoints.find((e) => e.id === id);
  const notifyChanged = (): void => { changed.emit(); };

  const api: ManagerApi = {
    version: LLM_ENDPOINT_MANAGER_API_VERSION,
    list(filter) { return byTransport(byCapability(deps.settings().endpoints, filter?.capability), filter?.transports).map((e) => toApiEndpoint(e, deps.secrets)); },
    get(id) { const e = find(id); return e ? toApiEndpoint(e, deps.secrets) : null; },
    async resolve(capability, opts) {
      record(opts?.caller, capability);
      const r = await resolveFirst(deps.settings().endpoints, capability, reachability, safeProbe, token, opts?.transports, opts?.substitute);
      return "error" in r ? r : toResolved(r);
    },
    async materialize(id, opts?: MaterializeOpts) {
      record(opts?.caller);
      const e = find(id);
      // Ein Endpunkt, den der Aufrufer nicht sprechen will (oder dessen Transport er nie angefordert hat), ist für ihn nicht da.
      if (!e || !materializable(e, opts?.transports)) return notFound();
      const m = materialize(e, token);
      return await Promise.resolve("error" in m ? m : toResolved(m));
    },
    async modelList(id, opts) {
      const e = find(id);
      if (!e) return notFound();
      const m = materialize(e, token);
      if ("error" in m) return m;
      const key = normalizeEndpoint(e.url);
      if (opts?.force) { models.invalidate(key); reachability.invalidate(e.url); }
      const r = await models.load(key, {
        listModels: () => deps.listModels(m, e.provider).catch(() => []),
        probe: () => safeProbe(m).then((reachable) => ({ reachable })),
      });
      return { models: [...r.models].sort(), reachable: r.reachable } satisfies ModelListStatus;
    },
    async models(id, opts) {
      const r = await api.modelList(id, opts);
      return "error" in r ? r : r.models;
    },
    async importEndpoints(eps: EndpointConfig[], capability) {
      const before = blockedAutomatic(deps.settings().endpoints, token);
      const out = importEndpoints(deps.settings().endpoints, eps, capability, () => deps.mint(), (sid) => deps.secrets.has(sid));
      // Auch bei gescheitertem Schlüsselbund melden: die Liste ist dann schon gespeichert.
      const tell = (): void => {
        const fresh = newlyBlockedAutomatic(before, blockedAutomatic(deps.settings().endpoints, token));
        if (fresh.length > 0) deps.blockedNowAutomatic?.(fresh);
      };
      // Reihenfolge bewusst: erst die Settings persistieren (secretId-Zuordnung steht damit fest),
      // DANN die Secrets schreiben — scheitert das Secret-Schreiben, verweist trotzdem kein Eintrag
      // auf ein Token, das nie im Schlüsselbund landete (umgekehrt wäre ein Secret verwaist, wenn
      // replaceSettings scheitert). `obsidianSecretStore.set` wirft absichtlich bei einem Schlüsselbund,
      // der den Wert nicht persistiert; ein Konsument, der laut Vertrag "error" in result statt
      // try/catch prüft, darf das nie als unbehandelte Rejection sehen.
      // Die Marken einmaliger Bereinigungen gehören zum Bestand und überleben den Import (sonst liefe die Bereinigung beim nächsten Start erneut).
      const marks = deps.settings().migrations;
      await deps.replaceSettings(toPersisted({ version: 1, endpoints: out.endpoints, ...(marks ? { migrations: marks } : {}) }));
      for (const e of out.endpoints) { reachability.invalidate(e.url); models.invalidate(normalizeEndpoint(e.url)); }
      // Erst NACH dem Secret-Schreiben melden: ein synchroner „changed“-Listener, der sofort
      // `list()`/`get()` ruft, soll `hasSecret` des gerade importierten Endpunkts schon sehen.
      try {
        for (const s of out.secrets) deps.secrets.set(s.secretId, s.value);
      } catch (err) {
        notifyChanged();
        tell();
        // Der Grund kommt aus einem fremden Wurf und könnte den Wert wiederholen: Tokens maskieren.
        const reason = redactKeys(errorMessage(err), out.secrets.map((s) => s.value));
        return { error: "secret-missing", message: `the token could not be written to the keychain: ${reason}` } satisfies ApiError;
      }
      notifyChanged();
      tell();
      return out.result satisfies ImportResult;
    },
    on(_event, cb) { return changed.on(() => { cb(); }); },
  };

  return {
    api,
    callers: () => [...callers],
    notifyChanged,
    reachability,
    invalidateUrl: (url) => { reachability.invalidate(url); models.invalidate(normalizeEndpoint(url)); },
  };
}

export type { ApiError };
