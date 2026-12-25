// vendored from obsidian-kit@0.171.0, src/obsidian/backend-probe.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Backend-Erkennung für Obsidian: der `requestUrl`-Adapter für die pure Probe aus code-kit
 *  (`vendor/code-kit/pure/backend-probe`). Die Kopier-Kette, die hier endet, hieß in zehn
 *  Konsumenten `cachedProbe(url, model)` (Herkunft lingotuner `obsidian/http.ts`); der Adapter ist
 *  die Fassung von dort, gehoben. Der Zwischenspeicher gehört der Instanz — `createLlmConnection`
 *  nimmt je Verbindung eine eigene; `cachedProbe` ist die modulweite Instanz für Plugins, die nur
 *  die Probe wollen. */
import { createSafeRedirectRequest } from "./safe-redirect-request";
import { createBackendProbe, type BackendProbeOptions } from "../kit/backend-probe";
import type { BackendId } from "../kit/sampling-profiles";
import { fetchLoadedModels, probeBaseUrl, type CapabilityFetch, type LoadedModel } from "../kit/capabilities";
import { withTimeout } from "../kit/timeout";
import { anthropicAuthHeaders, authHeaders, EndpointInsecureError } from "../kit/endpoint_config";
import { normalizeEndpoint } from "../kit/endpoint";
import { fetchModelContext, type ModelContext } from "../kit/model-context";
import type { TimeoutTimers } from "../kit/timeout";
import { realClock } from "./clock";

/** `null`, wenn die Antwort kein 2xx mit JSON ist — der Probe-Ablauf geht dann zum nächsten Versuch. */
export const requestUrlCapabilityFetch: CapabilityFetch = async (req) => {
  // Die Anfrage kann den Schlüssel tragen: kein Sprung auf einen fremden Ursprung (am Desktop Node, mobil `fetch` ohne Folgen).
  const res = await createSafeRedirectRequest({ crossOrigin: "refuse", withoutNode: "fetch" })({ url: req.url, method: req.method ?? "GET", ...(req.headers ? { headers: req.headers } : {}), ...(req.body !== undefined ? { body: req.body } : {}), throw: false });
  if (res.status < 200 || res.status >= 300) return null;
  try { return { json: JSON.parse(res.text) as unknown }; } catch { return null; }
};

/** So lange wartet ein Aufrufer höchstens auf die Erkennung. Vor der ersten Anfrage an einen Endpunkt wartet das Gespräch auf sie; ein gesunder Server antwortet in Millisekunden. */
export const BACKEND_PROBE_TOTAL_MS = 4000;

export interface ObsidianBackendProbeOptions extends BackendProbeOptions {
  /** Timer für die Frist; Default sind die Fenster-Timer (in einem Node-Test ohne `window` übergeben). */
  timers?: TimeoutTimers;
  /** So lange wartet ein Aufrufer höchstens, für alle Anfragen einer Erkennung zusammen. Default {@link BACKEND_PROBE_TOTAL_MS}. */
  totalMs?: number;
}

/** So lange läuft eine Erkennung weiter, nachdem der Aufrufer nicht mehr wartet. */
const BACKEND_PROBE_BACKGROUND_MS = 30_000;

/** Eine Erkennung je Server. Der Aufrufer wartet höchstens `totalMs`; die Erkennung läuft danach im Hintergrund weiter (bis {@link BACKEND_PROBE_BACKGROUND_MS}), damit ein träger Server beim
 *  nächsten Aufruf bekannt ist. Bräche sie mit der Frist ab, begänne jede von vorn und käme bei einem Server, der je Antwort über eine Sekunde braucht, nie ans Ende. Solange nichts Neues feststeht, gilt
 *  das zuletzt erkannte Backend, sonst `unknown`. Gleichzeitige Aufrufe teilen sich den Lauf. */
function probeWithDeadline(fetch: CapabilityFetch, opts: ObsidianBackendProbeOptions): (url: string, model: string) => Promise<BackendId | null> {
  const now = opts.now ?? Date.now;
  const timers = opts.timers ?? realClock;
  let known: BackendId = "unknown";
  let end = 0, patience = 0;
  let cut = false;   // die laufende Erkennung kam nicht ans Ende: ihr `unknown` ist keine Antwort des Servers
  let running: Promise<BackendId | null> | null = null;
  const probe = createBackendProbe(async (req) => {
    const left = end - now();
    if (left <= 0) { cut = true; return null; }
    const r = await withTimeout(fetch(req), left, timers);
    if (!r.timedOut) return r.value;
    cut = true;
    return null;
  }, opts);
  return async (url, model) => {
    if (running === null) {
      cut = false;
      end = now() + BACKEND_PROBE_BACKGROUND_MS;
      patience = now() + (opts.totalMs ?? BACKEND_PROBE_TOTAL_MS);
      running = probe(url, model).then((found) => {
        if (found !== null && !(found === "unknown" && cut)) known = found;
        return found === null ? null : known;
      }).finally(() => { running = null; });
    }
    const left = patience - now();
    if (left <= 0) return known;
    const r = await withTimeout(running, left, timers);
    return r.timedOut ? known : r.value;
  };
}

/** Die Probe mit optionalem Schlüssel: ein Server mit Pflicht-Auth beantwortet `GET /api/v1/models` ohne
 *  `Authorization` nicht, das Backend bliebe `unknown`. Je Schlüssel eine eigene Instanz mit eigenem
 *  Zwischenspeicher, damit ein falscher Schlüssel kein gutes Ergebnis verdrängt (und umgekehrt). */
export function createObsidianBackendProbe(opts: ObsidianBackendProbeOptions = {}): (url: string, model: string, apiKey?: string, allowInsecureHttp?: boolean) => Promise<BackendId | null> {
  const byServer = new Map<string, ReturnType<typeof createBackendProbe>>();
  return (url, model, apiKey, allowInsecureHttp) => {
    const key = apiKey?.trim() ?? "";
    // Ein Schlüssel geht nur über https, an diese Maschine oder mit Freigabe des Endpunkts: sonst bleibt das Backend unbekannt (null), nichts wird gesendet.
    let auth: Record<string, string>;
    try { auth = authHeaders(key, { url, allowInsecureHttp }); } catch (e) {
      if (e instanceof EndpointInsecureError) return Promise.resolve(null);
      throw e;
    }
    const cacheKey = `${key}\n${allowInsecureHttp === true}\n${url}`;
    let probe = byServer.get(cacheKey);
    if (!probe) {
      probe = probeWithDeadline(key === "" ? requestUrlCapabilityFetch : (req) => requestUrlCapabilityFetch({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }), opts);
      byServer.set(cacheKey, probe);
    }
    return probe(url, model);
  };
}

export const cachedProbe = createObsidianBackendProbe();

/** Kontextlänge eines Modells am Endpunkt (`fetchModelContext` aus code-kit) mit den Obsidian-Anschlüssen:
 *  `requestUrl` als Transport, der Schlüssel als `Authorization: Bearer` (sonst bleibt ein Server mit Pflicht-Auth
 *  stumm), die Fenster-Timer für die Frist (5 s je Versuch). `url` darf mit `/v1` enden (`normalizeEndpoint`).
 *  Ohne Modell `null` ohne Anfrage; wirft nie, `null` heißt „der Endpunkt nennt sie nicht“. Mit `effectiveContext`
 *  (code-kit) wird daraus die eine Zahl.
 *
 *  **`opts.provider: "anthropic"` (seit 0.70.0)** fragt die Models-API von Anthropic statt LM Studio und Ollama (code-kit 0.37.x: genau eine Anfrage
 *  `GET {url}/v1/models?limit=1000`, das Fenster ist `max_input_tokens`). Der reine Zweig sendet weder `x-api-key` noch `Authorization`, **der Schlüssel gehört der Hülle**,
 *  und sie macht daraus zwei Dinge: `x-api-key` (nur mit Schlüssel) **statt** `Authorization: Bearer` (ersetzt, nicht ergänzt: Bearer ist für OAuth-Token und
 *  brächte ein 401, also `null`) und `anthropic-dangerous-direct-browser-access: true` wie `anthropic-transport.ts`; `anthropic-version` setzt der reine Zweig.
 *  **Ob `requestUrl` den Browser-Zugriff-Header braucht, ist ungemessen gegen die echte API:** der Stub (`llm-stub.ts`) prüft ihn nicht, und `requestUrl` läuft ohne
 *  CORS-Preflight; er wird gesendet, weil der Transport für die Gespräche es auch tut. Wer den Anbieter kennt, reicht ihn durch: der Verbindungsmanager meldet ihn als
 *  `source.transport === "anthropic"` (`EndpointSourceResult`); `EndpointConfig` kennt ihn nicht. Ohne `provider` ändert sich nichts.
 *
 *  Herkunft: die Hülle in `endpoint-plumbing` (`modelContext.load`), gehoben, damit Plugins, die die Kontextlänge
 *  außerhalb der Endpunkt-Liste brauchen (slide-deck Generate-Ansicht, vault-crews Orchestrator), sie nicht
 *  nachbauen. Die Optionen sind für Tests und Sonderfälle; `fetch` bekommt die Header schon eingemischt.
 *  Ohne `timers` gelten die Fenster-Timer: in einem Node-Test ohne `window` `timers` übergeben oder
 *  `installWindowTimers()` (`testing/window-timers`) im Setup — sonst fängt das stille `null` den Fehler. */
export function fetchEndpointContext(
  url: string,
  model: string,
  apiKey?: string,
  opts?: { timers?: TimeoutTimers; timeoutMs?: number; fetch?: CapabilityFetch; provider?: "anthropic" | undefined; allowInsecureHttp?: boolean },
): Promise<ModelContext | null> {
  const base = opts?.fetch ?? requestUrlCapabilityFetch;
  const key = apiKey?.trim() ?? "";
  const target = { url, allowInsecureHttp: opts?.allowInsecureHttp };
  let auth: Record<string, string>;
  try {
    auth = opts?.provider === "anthropic"
      ? { ...anthropicAuthHeaders(key, target), "anthropic-dangerous-direct-browser-access": "true" }
      : authHeaders(apiKey, target);
  } catch (e) {
    if (e instanceof EndpointInsecureError) return Promise.resolve(null);
    throw e;
  }
  return fetchModelContext(
    (req) => base({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }),
    normalizeEndpoint(url),
    model.trim(),
    { timers: opts?.timers ?? realClock, ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}), ...(opts?.provider === "anthropic" ? { provider: "anthropic" as const } : {}) },
  );
}

/** Welche Modelle LM Studio gerade geladen hat (`GET /api/v1/models`, nur lesend: ein Abruf lädt und entlädt nichts) — Grundlage der Warnung
 *  vor einer Anfrage, die ein Modell per JIT laden und dabei ein geladenes verdrängen würde (llm-setup 2026-09-20: laufende Anfragen
 *  brechen dann mit `Model unloaded.` ab). Mit `requestUrl` als Transport und dem Schlüssel als `Authorization: Bearer`.
 *
 *  `null` heißt **unbekannt**, nicht „nichts geladen“: ein anderes Backend, ein altes Schema, ein Fehler, kein Antwort in `timeoutMs`
 *  (Default 4 s; `requestUrl` kennt keinen Abbruch, die laufende Anfrage verfällt nur). Ein leeres Array heißt: nativer Server, nichts geladen.
 *  Wirft nie. Ohne `timers` gelten die Fenster-Timer (in einem Node-Test `timers` übergeben). */
export async function fetchLoadedModelsAt(
  url: string,
  apiKey?: string,
  opts?: { timers?: TimeoutTimers; timeoutMs?: number; fetch?: CapabilityFetch; allowInsecureHttp?: boolean },
): Promise<LoadedModel[] | null> {
  const base = opts?.fetch ?? requestUrlCapabilityFetch;
  let auth: Record<string, string>;
  try { auth = authHeaders(apiKey, { url, allowInsecureHttp: opts?.allowInsecureHttp }); } catch (e) {
    if (e instanceof EndpointInsecureError) return null;
    throw e;
  }
  try {
    const r = await withTimeout(
      fetchLoadedModels((req) => base({ ...req, headers: { ...auth, ...(req.headers ?? {}) } }), probeBaseUrl(normalizeEndpoint(url))),
      opts?.timeoutMs ?? 4000,
      opts?.timers ?? realClock,
    );
    return r.timedOut ? null : r.value;
  } catch {
    return null;
  }
}
