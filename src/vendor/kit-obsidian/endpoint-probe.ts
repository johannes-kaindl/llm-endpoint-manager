// vendored from obsidian-kit@0.171.0, src/obsidian/endpoint-probe.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Endpunkt-Probe `GET /v1/models` mit Frist → Diagnosestatus plus Modell-IDs aus derselben Antwort (W47 E6).
 *
 *  Bestes Exemplar koda-agent `core/llm/probe.ts` (`probeModels`: Status und Liste aus einem Aufruf). Die Klassifikation ist code-kit `classifyEndpointStatus`,
 *  die Anfrage `requestWithTimeout`. Weitere Träger: vault-retrieval `obsidian/http.ts`, llm-endpoint-manager `obsidian/http.ts` (`probeStatus`, `listModels`),
 *  vault-crews `core/local-llm-client.ts` (`ping`, `listModels`) und `obsidian/app.ts` (`probeEndpoint`).
 *
 *  Benannte Unterschiede als Parameter (llm-endpoint-manager): Anbieter-Pfad (`path`), eigene Kopfzeilen (`headers`, ersetzen den Bearer, z. B. Anthropic),
 *  eigene Modell-Extraktion (`extractModels`), Ausweichpfad nur bei 404 (`fallbackPath`, Draw Things) und `accept: "any-2xx"` (A1111/ComfyUI: jede 2xx-Antwort zählt).
 *  Angeglichen ohne Grund zur Abweichung: Modelle nur aus einer 2xx-Antwort (ein Fehlerkörper mit `data` ist keine Modell-Liste); vault-crews wertete jedes JSON
 *  als erreichbar und gab den Status verloren, hier zählt die Form der Liste. */
import type { RequestUrlParam, RequestUrlResponse } from "obsidian";
import { classifyEndpointStatus, extractModelIds, type EndpointStatus, type ProbeInput } from "../kit/endpoint_diagnostics";
import { anthropicAuthHeaders, authHeaders, EndpointInsecureError, type EndpointConfig } from "../kit/endpoint_config";
import { ANTHROPIC_VERSION } from "../kit/anthropic-wire";
import { normalizeEndpoint } from "../kit/endpoint";
import type { TimeoutTimers } from "../kit/timeout";
import type { EndpointSourceResult } from "../kit/endpoint-source";
import { requestJson, type JsonResponse } from "./request";
import { createSafeRedirectRequest } from "./safe-redirect-request";
import { realClock } from "./clock";

export interface ProbeModelListOptions {
  /** Frist je Anfrage (Vorgabe 5000 ms). */
  timeoutMs?: number;
  /** Vorgabe `/v1/models`, angehängt an die Basis-URL ohne `/v1`. */
  path?: string;
  /** Zweiter Versuch, nur wenn `path` 404 antwortet. */
  fallbackPath?: string;
  /** Ersetzt die Kopfzeilen aus `apiKey` und `provider` vollständig. */
  headers?: Record<string, string>;
  /** Die Models-API von Anthropic: der Schlüssel geht als `x-api-key` statt als Bearer, dazu Version und die Zusage für den Aufruf aus einem Browser (wie `fetchEndpointContext`). */
  provider?: "anthropic" | undefined;
  extractModels?: (body: unknown) => string[];
  /** `"model-list"` (Vorgabe): erreichbar nur mit `{ data: [...] }` und 200. `"any-2xx"`: jede 2xx-Antwort. */
  accept?: "model-list" | "any-2xx";
  timers?: TimeoutTimers;
  /** Ersetzt `requestUrl` (Test-Port). */
  request?: (params: RequestUrlParam) => Promise<RequestUrlResponse>;
}

export interface ModelListProbe { status: EndpointStatus; models: string[] }

function probeInput(r: JsonResponse): ProbeInput {
  if (r.failure === "timeout") return { kind: "timeout" };
  if (r.failure === "network") return { kind: "error", message: r.message };
  return { kind: "response", status: r.status, body: r.json };
}

const readable = (url: string): boolean => { try { new URL(url); return true; } catch { return false; } };

/** Eine Probe; wirft nie. Die Klartexte des Status sind deutsch (code-kit), für andere Sprachen den `kind` abbilden. */
export async function probeModelList(cfg: EndpointConfig, opts: ProbeModelListOptions = {}): Promise<ModelListProbe> {
  const base = normalizeEndpoint(cfg.url);
  let headers: Record<string, string>;
  try {
    const key = cfg.apiKey === "" ? undefined : cfg.apiKey;
    const target = { url: cfg.url, allowInsecureHttp: cfg.allowInsecureHttp };
    headers = opts.headers ?? (opts.provider === "anthropic"
      ? { ...anthropicAuthHeaders(key, target), "anthropic-version": ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access": "true" }
      : authHeaders(key, target));
  } catch (e) {
    if (!(e instanceof EndpointInsecureError)) throw e;
    // Eine unlesbare Adresse (Port 99999) scheitert an derselben Prüfung; der Grund ist ein anderer. Die Adresse selbst steht nie im Text, sie kann ein Passwort tragen.
    return { status: classifyEndpointStatus({ kind: "error", message: readable(cfg.url) ? "the key is not sent unencrypted to this address" : "the address cannot be read" }), models: [] };
  }
  const get = (path: string): Promise<JsonResponse> => requestJson(
    { url: `${base}${path}`, headers },
    // Mit Schlüssel: kein Sprung auf einen fremden Ursprung; ohne Node nur `fetch` ohne Folgen.
    { timeoutMs: opts.timeoutMs ?? 5000, timers: opts.timers ?? realClock, request: opts.request ?? createSafeRedirectRequest({ crossOrigin: "refuse", withoutNode: "fetch" }) },
  );
  let res = await get(opts.path ?? "/v1/models");
  if (res.status === 404 && opts.fallbackPath !== undefined) res = await get(opts.fallbackPath);
  const status = opts.accept === "any-2xx" && res.ok
    ? classifyEndpointStatus({ kind: "response", status: 200, body: { data: [] } })
    : classifyEndpointStatus(probeInput(res));
  const models = res.ok ? (opts.extractModels ?? extractModelIds)(res.json) : [];
  return { status, models };
}

/** Die Probe einer aufgelösten Quelle (`llm.resolve()`): die Verbindungsart wählt die Kopfzeilen, die eine `EndpointConfig` allein nicht kennt. Ein Claude-Endpunkt bekäme sonst den Bearer, antwortete mit 401 und gälte
 *  als nicht erreichbar (Welle 50, vault-retrieval). Ohne Endpunkt: `null`, keine Anfrage. */
export async function probeSource(source: Pick<EndpointSourceResult, "config" | "transport">, opts: Omit<ProbeModelListOptions, "provider"> = {}): Promise<ModelListProbe | null> {
  if (source.config === null) return null;
  return probeModelList(source.config, { ...opts, provider: source.transport === "anthropic" ? "anthropic" : undefined });
}
