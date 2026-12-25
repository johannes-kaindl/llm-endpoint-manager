// vendored from obsidian-kit@0.168.0, src/apps/llm-endpoint-manager/obsidian/http.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// uebernommen aus lingotuner/src/obsidian/http.ts (probeEndpoint/listModels/clientFor), 2026-09-13 — Abweichung: Pfad und Modell-Extraktion je Provider
import { Platform } from "obsidian";
import { classifyEndpointStatus, type EndpointStatus } from "../../../kit/endpoint_diagnostics";
import { anthropicAuthHeaders, authHeaders, EndpointInsecureError, type EndpointConfig } from "../../../kit/endpoint_config";
import { ANTHROPIC_VERSION } from "../../../kit/anthropic-wire";
import { createCapabilityFetch } from "../../../kit-obsidian/request";
import { keyedRequest } from "../../../kit-obsidian/safe-redirect-request";
import { probeModelList } from "../../../kit-obsidian/endpoint-probe";
import { realClock } from "../../../kit-obsidian/clock";
import { fetchModelKind, parseModelKind, probeBaseUrl, type CapabilityFetch, type ModelKind } from "../../../kit/capabilities";
import type { ModelContext } from "../../../kit/model-context";
import { fetchEndpointContext } from "../../../kit-obsidian/backend-probe";
import { providerProbe } from "../core/provider";
import type { Provider } from "../core/model";

export const PROBE_TIMEOUT_MS = 5000;

/** Transport für die Backend-/Capability-Probe (`probeEndpoint`, `fetchCapabilities` aus dem Kit): Status ≠ 2xx oder nicht parsebares JSON → `null`,
 *  nie ein Wurf (CapabilityFetch-Vertrag). Kit-Baustein `createCapabilityFetch` (Herkunft: diese Datei) mit der 5-s-Frist der Probe. */
export const capabilityFetch: CapabilityFetch = createCapabilityFetch({ timeoutMs: PROBE_TIMEOUT_MS, timers: realClock, request: keyedRequest });

/** Kopfzeilen der Probe: Anthropic nimmt den Schlüssel in `x-api-key` und verlangt `anthropic-version` (ohne sie 401/400),
 *  alle anderen Anbieter `Authorization: Bearer`. Mobil geht eine Anfrage mit Schlüssel über `fetch` (`safe-redirect-request`), dort antwortet Anthropic
 *  nur mit `anthropic-dangerous-direct-browser-access` (wie `fetchEndpointContext`); am Desktop schadet die Kopfzeile nicht. */
export function probeHeaders(cfg: EndpointConfig, provider: Provider): Record<string, string> {
  const target = { url: cfg.url, allowInsecureHttp: cfg.allowInsecureHttp };
  if (provider !== "anthropic") return authHeaders(cfg.apiKey, target);
  return { ...anthropicAuthHeaders(cfg.apiKey, target), "anthropic-version": ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access": "true" };
}

/** Wie `probeHeaders`, aber `null`, wenn der Schlüssel an diese Adresse nicht gehen darf (http an einen fremden Rechner ohne Freigabe des Endpunkts): die Probe fragt dann nicht an. */
function probeHeadersOrNull(cfg: EndpointConfig, provider: Provider): Record<string, string> | null {
  try { return probeHeaders(cfg, provider); } catch (e) {
    if (e instanceof EndpointInsecureError) return null;
    throw e;
  }
}

/** `apple-shortcuts` hat keinen HTTP-Pfad (Spec § Baustein 2): Erreichbarkeit ist ein reiner
 *  Plattform-Check, kein Netzwerk-Aufruf. Apple Intelligence selbst (aktiviert? Modell geladen?)
 *  kann das Plugin von hier aus nicht prüfen — dafür ist der Probelauf-Knopf mit Mini-Prompt da
 *  (settings-tab.ts), der echte Rundlauf bleibt Gerätemessung. `isMacOS`/`isIosApp` prüfen nur die
 *  Geräteart, keine OS-Version — Obsidian exponiert 26+ nicht; das ist eine bekannte Grenze
 *  (Doku nennt sie), keine Falschmeldung. */
export function applePlatformStatus(): EndpointStatus {
  const supported = Platform.isIosApp || Platform.isMacOS;
  return supported
    ? { reachable: true, kind: "ok", klartext: "Gerät unterstützt Kurzbefehle (iOS/macOS) — Apple Intelligence selbst ungeprüft." }
    : { reachable: false, kind: "unknown", klartext: "", raw: "Kurzbefehle gibt es nur auf iOS und macOS." };
}

/** Erreichbarkeit MIT Token — ohne meldet ein gehosteter Anbieter 401 und gilt still als tot.
 *  Für a1111/comfy zählt nur „antwortet mit 2xx"; `classifyEndpointStatus` würde deren Antwort
 *  als not-an-llm-api werten, was hier keine Aussage ist. */
export async function probeStatus(cfg: EndpointConfig, provider: Provider, timeoutMs: number = PROBE_TIMEOUT_MS): Promise<EndpointStatus> {
  if (provider === "apple-shortcuts") return applePlatformStatus();
  const probe = providerProbe(provider);
  if (!probe) return applePlatformStatus();
  const headers = probeHeadersOrNull(cfg, provider);
  if (headers === null) return classifyEndpointStatus({ kind: "error", message: "the key is not sent unencrypted to this address" });
  // Ein Server ohne die Liste (Draw Things) antwortet 404, ist aber da: `fallbackPath`, nur bei 404, nicht bei 401/5xx/Netzfehler.
  return (await probeModelList(cfg, {
    timeoutMs, path: probe.path, headers, extractModels: (body) => probe.models(body),
    ...(probe.fallbackPath === undefined ? {} : { fallbackPath: probe.fallbackPath }),
    ...(provider === "a1111" || provider === "comfy" ? { accept: "any-2xx" as const } : {}),
  })).status;
}

export function probeReachable(cfg: EndpointConfig, provider: Provider): Promise<boolean> {
  return probeStatus(cfg, provider).then((s) => s.reachable);
}

/** `apple-shortcuts` hat keine Modell-Liste zum Abfragen — die (einzige) Modellzeile
 *  `{ id: "apple-fm", displayFamily: "apple-fm" }` kommt vorbevölkert über den Preset
 *  (`ProviderPreset.models`, beim Anlegen nach `ep.models` kopiert), `modelRows()` zeigt sie
 *  auch ohne Live-Discovery an (src/core/model-rows.ts). Vor Welle 14 stand das hier, der
 *  Preset trug aber keine Zeile. */
export async function listModels(cfg: EndpointConfig, provider: Provider, timeoutMs: number = PROBE_TIMEOUT_MS, configured: readonly string[] = []): Promise<string[]> {
  // Kein Netz: die eingetragenen Modelle sind die Liste (`configuredModelNames`), sonst zeigte die Modellzeile der Plugins dauerhaft
  // „keine Liste“ (Entscheidung Johannes 2026-12-01). Ein scheiterndes `/v1/models` anderer Anbieter bleibt `[]` und damit ein Hinweis.
  if (provider === "apple-shortcuts") return [...configured];
  const probe = providerProbe(provider);
  if (!probe) return [];
  // Ohne `fallbackPath`: die Modell-Liste fragt den Ausweichpfad nie (`ProviderProbe.fallbackPath`).
  const headers = probeHeadersOrNull(cfg, provider);
  if (headers === null) return [];
  return (await probeModelList(cfg, { timeoutMs, path: probe.path, headers, extractModels: (body) => probe.models(body) })).models;
}

/** EIN Client je Zeile für den Kit-Listen-Editor (Status-Icon UND Modell-Liste). */
export function clientFor(cfg: EndpointConfig, provider: Provider, configured: readonly string[] = []): { probe(): Promise<EndpointStatus>; listModels(): Promise<string[]> } {
  return { probe: () => probeStatus(cfg, provider), listModels: () => listModels(cfg, provider, PROBE_TIMEOUT_MS, configured) };
}

/** Kontextlänge des Zeilen-Modells (Kit `fetchEndpointContext`: LM Studio, dann Ollama; wirft nie, `null` = der Server nennt keine Zahl). Nur für HTTP-Zeilen,
 *  die ein Chat-Modell tragen können: Kurzbefehl-, A1111- und ComfyUI-Zeilen haben keinen Kontext-Endpunkt und bekommen keine Anfrage. Der Schlüssel der Zeile
 *  geht mit (`Authorization: Bearer`, bei Claude `x-api-key`; dort genau ein `GET /v1/models?limit=1000`, Fenster aus `max_input_tokens`), sonst bleibt ein geschützter
 *  Server still bei `null`. Die Transport-Wahl folgt dem Anbieter der Zeile, nicht der URL (ein Gateway verdeckt den Host). Der Transport ist der eigene mit 5-s-Frist (`capabilityFetch`). */
export function loadModelContext(cfg: EndpointConfig, provider: Provider): Promise<ModelContext | null> {
  if (provider !== "openai" && provider !== "ollama" && provider !== "anthropic") return Promise.resolve(null);
  return fetchEndpointContext(cfg.url, cfg.model ?? "", cfg.apiKey, { fetch: capabilityFetch, allowInsecureHttp: cfg.allowInsecureHttp, ...(provider === "anthropic" ? { provider: "anthropic" as const } : {}) });
}

/** Modelltyp des Zeilen-Modells (Kit `fetchModelKind`: Ollama, dann LM Studio v1, dann v0; wirft nie, `unknown` = der Server sagt es nicht).
 *  Nur `openai` und `ollama` mit einem Modell werden gefragt; die Anfragen lesen nur und laden kein Modell. Der Schlüssel der Zeile geht mit. */
export function loadModelKind(cfg: EndpointConfig, provider: Provider): Promise<ModelKind> {
  const model = cfg.model?.trim() ?? "";
  if ((provider !== "openai" && provider !== "ollama") || model === "") return Promise.resolve("unknown");
  let auth: Record<string, string>;
  try { auth = authHeaders(cfg.apiKey, { url: cfg.url, allowInsecureHttp: cfg.allowInsecureHttp }); } catch (e) {
    if (e instanceof EndpointInsecureError) return Promise.resolve("unknown");
    throw e;
  }
  return fetchModelKind((req) => capabilityFetch({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }), probeBaseUrl(cfg.url), model);
}

/** Wie `loadModelKind`, aber nur, was LM Studio ausdrücklich sagt (`type` in `/api/v1/models`, dann `/api/v0/models`): kein Ollama-`/api/show`,
 *  dessen „Chat" aus einer fehlenden Fähigkeit geschlossen ist. Grundlage der Bestandsbereinigung beim Start, die nur auf eine ausdrückliche
 *  Aussage hin etwas wegnimmt. Nur `openai`-Zeilen mit einem Modell; wirft nie. */
export async function loadLmStudioModelKind(cfg: EndpointConfig, provider: Provider): Promise<ModelKind> {
  const model = cfg.model?.trim() ?? "";
  if (provider !== "openai" || model === "") return "unknown";
  let auth: Record<string, string>;
  try { auth = authHeaders(cfg.apiKey, { url: cfg.url, allowInsecureHttp: cfg.allowInsecureHttp }); } catch (e) {
    if (e instanceof EndpointInsecureError) return "unknown";
    throw e;
  }
  const base = probeBaseUrl(cfg.url);
  for (const [path, flavor] of [["/api/v1/models", "lmstudio-v1"], ["/api/v0/models", "lmstudio-v0"]] as const) {
    try {
      const r = await capabilityFetch({ url: `${base}${path}`, headers: { ...auth } });
      if (r) { const kind = parseModelKind(r.json, model, flavor); if (kind !== "unknown") return kind; }
    } catch { /* nächste Route */ }
  }
  return "unknown";
}
