// uebernommen aus lingotuner/src/obsidian/http.ts (probeEndpoint/listModels/clientFor), 2026-09-13 — Abweichung: Pfad und Modell-Extraktion je Provider
import { Platform } from "obsidian";
import { classifyEndpointStatus, type EndpointStatus } from "../vendor/kit/endpoint_diagnostics";
import { normalizeEndpoint } from "../vendor/kit/endpoint";
import { authHeaders, type EndpointConfig } from "../vendor/kit/endpoint_config";
import { ANTHROPIC_VERSION } from "../vendor/kit/anthropic-wire";
import { requestWithTimeout } from "../vendor/kit-obsidian/request";
import { fetchModelKind, parseModelKind, probeBaseUrl, type CapabilityFetch, type ModelKind } from "../vendor/kit/capabilities";
import { fetchModelContext, type ModelContext } from "../vendor/kit/model-context";
import { providerProbe } from "../core/provider";
import type { Provider } from "../core/model";

export const PROBE_TIMEOUT_MS = 5000;

type Wire = { status: number; text: string; timedOut: boolean; error: string | null };

/** Eine Anfrage über den Kit-Baustein `requestWithTimeout` (obsidian-kit `request`, hervorgegangen aus dem früheren `send` hier):
 *  Frist, synchroner Wurf gefangen, Fehler als Wert, Meldungen ohne Geheimnisse. Hier nur noch die Übersetzung in die `Wire`-Form,
 *  die `probeStatus`/`listModels`/`capabilityFetch` lesen: ein Status außerhalb 2xx bleibt ein Status mit Körper (die Diagnose
 *  braucht ihn), eine Zeitüberschreitung `timedOut`, ein Netzfehler `error`. */
async function send(url: string, timeoutMs: number, headers?: Record<string, string>, method = "GET", body?: string): Promise<Wire> {
  const r = await requestWithTimeout({ url, method, headers, body }, { timeoutMs, timers: window });
  if (r.ok || r.kind === "http") return { status: r.status, text: r.text, timedOut: false, error: null };
  if (r.kind === "timeout") return { status: 0, text: "", timedOut: true, error: null };
  return { status: 0, text: "", timedOut: false, error: r.message };
}

/** Transport für die Backend-/Capability-Probe (`probeEndpoint`, `fetchCapabilities` aus dem
 *  Kit): Status ≠ 2xx oder nicht parsebares JSON → `null`, nie ein Wurf (CapabilityFetch-Vertrag). */
export const capabilityFetch: CapabilityFetch = async (req) => {
  const res = await send(req.url, PROBE_TIMEOUT_MS, req.headers, req.method ?? "GET", req.body);
  if (res.timedOut || res.error !== null || res.status < 200 || res.status >= 300) return null;
  try { return { json: JSON.parse(res.text) }; } catch { return null; }
};

/** Kopfzeilen der Probe: Anthropic nimmt den Schlüssel in `x-api-key` und verlangt `anthropic-version` (ohne sie 401/400),
 *  alle anderen Anbieter `Authorization: Bearer`. `requestUrl` läuft im Hauptprozess, der Browser-Header für CORS ist hier
 *  nicht nötig (er gehört in den Transport der Plugins, die aus dem Renderer senden). */
export function probeHeaders(cfg: EndpointConfig, provider: Provider): Record<string, string> {
  if (provider !== "anthropic") return authHeaders(cfg.apiKey);
  return { ...(cfg.apiKey ? { "x-api-key": cfg.apiKey } : {}), "anthropic-version": ANTHROPIC_VERSION };
}

function target(cfg: EndpointConfig, provider: Provider, probe: ReturnType<typeof providerProbe>, path: string | undefined = probe?.path): string {
  return `${normalizeEndpoint(cfg.url)}${path ?? ""}`;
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
  let res = await send(target(cfg, provider, probe), timeoutMs, probeHeaders(cfg, provider));
  // Ein Server ohne die Liste (Draw Things) antwortet 404, ist aber da: dann der Ausweichpfad. Nur 404, nicht 401/5xx/Netzfehler.
  if (res.status === 404 && probe?.fallbackPath) res = await send(target(cfg, provider, probe, probe.fallbackPath), timeoutMs, probeHeaders(cfg, provider));
  if (res.timedOut) return classifyEndpointStatus({ kind: "timeout" });
  if (res.error !== null) return classifyEndpointStatus({ kind: "error", message: res.error });
  if (provider === "a1111" || provider === "comfy") {
    const ok = res.status >= 200 && res.status < 300;
    return ok
      ? { reachable: true, kind: "ok", klartext: "Verbunden" }
      : classifyEndpointStatus({ kind: "response", status: res.status, body: null });
  }
  let body: unknown = null;
  try { body = JSON.parse(res.text); } catch { /* kein JSON → not-an-llm-api */ }
  return classifyEndpointStatus({ kind: "response", status: res.status, body });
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
  const res = await send(target(cfg, provider, probe), timeoutMs, probeHeaders(cfg, provider));
  if (res.timedOut || res.error !== null || res.status < 200 || res.status >= 300) return [];
  try { return probe.models(JSON.parse(res.text)); } catch { return []; }
}

/** EIN Client je Zeile für den Kit-Listen-Editor (Status-Icon UND Modell-Liste). */
export function clientFor(cfg: EndpointConfig, provider: Provider, configured: readonly string[] = []): { probe(): Promise<EndpointStatus>; listModels(): Promise<string[]> } {
  return { probe: () => probeStatus(cfg, provider), listModels: () => listModels(cfg, provider, PROBE_TIMEOUT_MS, configured) };
}

/** Kontextlänge des Zeilen-Modells (Kit `fetchModelContext`: LM Studio, dann Ollama; wirft nie, `null` =
 *  der Server nennt keine Zahl). Nur für HTTP-Zeilen, die ein Chat-Modell tragen können: Kurzbefehl-,
 *  A1111- und ComfyUI-Zeilen haben keinen Kontext-Endpunkt und bekommen keine Anfrage. Der Schlüssel der
 *  Zeile geht mit, sonst bleibt ein geschützter Server still bei `null`.
 *  Claude-Zeilen (`provider: "anthropic"`) fragen den Zweig des Kits: genau ein `GET /v1/models?limit=1000`, Fenster aus
 *  `max_input_tokens`. Die Kopfzeilen kommen aus `probeHeaders` (`x-api-key` statt `Bearer`, sonst 401 und still `null`);
 *  der Kit-Zweig sendet selbst nur `anthropic-version`. Die Transport-Wahl folgt dem Anbieter der Zeile, nicht der URL
 *  (ein Gateway verdeckt den Host). Nennt die Liste keine Zahl, bleibt die Zeile leer wie vorher. */
export function loadModelContext(cfg: EndpointConfig, provider: Provider): Promise<ModelContext | null> {
  if (provider !== "openai" && provider !== "ollama" && provider !== "anthropic") return Promise.resolve(null);
  const auth = provider === "anthropic" ? probeHeaders(cfg, provider) : authHeaders(cfg.apiKey);
  return fetchModelContext(
    (req) => capabilityFetch({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }),
    normalizeEndpoint(cfg.url),
    cfg.model?.trim() ?? "",
    { timers: window, ...(provider === "anthropic" ? { provider: "anthropic" as const } : {}) },
  );
}

/** Modelltyp des Zeilen-Modells (Kit `fetchModelKind`: Ollama, dann LM Studio v1, dann v0; wirft nie, `unknown` = der Server sagt es nicht).
 *  Nur `openai` und `ollama` mit einem Modell werden gefragt; die Anfragen lesen nur und laden kein Modell. Der Schlüssel der Zeile geht mit. */
export function loadModelKind(cfg: EndpointConfig, provider: Provider): Promise<ModelKind> {
  const model = cfg.model?.trim() ?? "";
  if ((provider !== "openai" && provider !== "ollama") || model === "") return Promise.resolve("unknown");
  const auth = authHeaders(cfg.apiKey);
  return fetchModelKind((req) => capabilityFetch({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }), probeBaseUrl(cfg.url), model);
}

/** Wie `loadModelKind`, aber nur, was LM Studio ausdrücklich sagt (`type` in `/api/v1/models`, dann `/api/v0/models`): kein Ollama-`/api/show`,
 *  dessen „Chat" aus einer fehlenden Fähigkeit geschlossen ist. Grundlage der Bestandsbereinigung beim Start, die nur auf eine ausdrückliche
 *  Aussage hin etwas wegnimmt. Nur `openai`-Zeilen mit einem Modell; wirft nie. */
export async function loadLmStudioModelKind(cfg: EndpointConfig, provider: Provider): Promise<ModelKind> {
  const model = cfg.model?.trim() ?? "";
  if (provider !== "openai" || model === "") return "unknown";
  const auth = authHeaders(cfg.apiKey);
  const base = probeBaseUrl(cfg.url);
  for (const [path, flavor] of [["/api/v1/models", "lmstudio-v1"], ["/api/v0/models", "lmstudio-v0"]] as const) {
    try {
      const r = await capabilityFetch({ url: `${base}${path}`, headers: { ...auth } });
      if (r) { const kind = parseModelKind(r.json, model, flavor); if (kind !== "unknown") return kind; }
    } catch { /* nächste Route */ }
  }
  return "unknown";
}
