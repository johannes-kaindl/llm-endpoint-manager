// vendored from obsidian-kit@0.168.0, src/obsidian/request.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * `requestWithTimeout` (Welle 39, kw39b, Teil B): Obsidians `requestUrl` mit Frist und Fehler als Wert. Eine Anfrage liefert immer ein Ergebnis, nie einen Wurf:
 * `{ ok: true, status, headers, text, arrayBuffer, json() }` für 2xx, sonst `{ ok: false, kind, status, message, headers, text }` mit `kind`
 * `"timeout"` (keine Antwort binnen `timeoutMs`), `"network"` (die Anfrage scheiterte vor einer HTTP-Antwort: Verbindung verweigert, Name unbekannt, ungültige URL) oder
 * `"http"` (der Server antwortete mit einem Status außerhalb 200 bis 299; Kopfzeilen und Körper stehen dabei).
 *
 * ## Vertrag
 *
 * - **`throw: false` immer:** ein Status außerhalb 2xx ist ein Ergebnis, kein Wurf; der Aufrufer liest `kind: "http"` und `status` (401/403 für Anmeldung, 404, 5xx) selbst.
 * - **Der synchrone Wurf ist gefangen:** `requestUrl(...)` kann werfen, bevor es eine Promise gibt (ungültige URL); auch das wird `kind: "network"`.
 * - **Die Frist bricht nichts ab.** `requestUrl` kennt keinen Abbruch: nach der Frist läuft die Anfrage im Hintergrund weiter, ihr spätes Ergebnis (auch ein später Fehler) wird verworfen,
 *   ohne als unbehandelte Ablehnung aufzutauchen. Wer einen Abbruch zwischen Schritten braucht (protocol-droid: `AbortSignal` je Datei), prüft sein Signal vor und nach dem Aufruf selbst.
 * - **Keine Geheimnisse in `message`:** die Texte sind eigene („HTTP 500“, „no answer within 5000 ms“) oder die Meldung des Netzwerk-Stacks, und die geht vor der Rückgabe durch `redactKeys`
 *   (die Werte aller Kopfzeilen mit Geheimnis-Namen, auch der Token nach `Bearer`; Passwort aus der URL; Werte von Abfrage-Parametern mit Geheimnis-Namen) und `redactText` (Bearer-, `sk-`-,
 *   `ghp_`-Muster) aus dem vendorten code-kit `pure/redact`; kein eigener Schwärzer. **Der Körper (`text`) einer `http`-Antwort ist roh**: der Aufrufer braucht ihn (JSON-Fehler des Servers) und
 *   schwärzt ihn selbst, bevor er ihn anzeigt oder schreibt.
 * - **`text`, `arrayBuffer` und `json()` lesen erst beim Zugriff** (die Antwort von `requestUrl` dekodiert in Gettern): ein Aufrufer, der 27 MB Binärdaten holt (protocol-droid), dekodiert sie nie als Text.
 *   `json()` wirft nie: `{ ok: true, value }` oder `{ ok: false, message }` (eine HTML-Fehlerseite hinter einem Proxy mit Status 200 ist bei wikijs-maintainer der Normalfall einer Störung).
 * - **`noCache: true`** setzt bei einem GET `Cache-Control: no-cache`, wenn der Aufrufer keine `Cache-Control`-Zeile mitgibt. Grund (calendar-notes `src/obsidian/transport.ts`, Welle 36):
 *   `requestUrl` läuft über den Netzwerk-Stack des Wirts, ein Server mit `Last-Modified` ohne `Cache-Control` wird heuristisch gecacht, ein GET kurz nach einem PUT derselben Adresse kam mit dem alten
 *   Stand zurück (Obsidian 1.12.4: 15 von 600 veraltet, mit `no-cache` 0 von 600). Vorgabe aus, weil der Fall nur für Leser eines eben geschriebenen Stands gilt und für die übrigen Träger ungemessen ist.
 *
 * ## Woher (Divergenz-Lauf 2026-11-25, Weg A; Task „requestUrl mit Frist und Fehler als Wert“)
 *
 * Bestes Exemplar llm-endpoint-manager `src/obsidian/http.ts:22` (`send`: fängt den synchronen Wurf, `withTimeout` aus dem Kit, Fehler als Wert `{ status, text, timedOut, error }`).
 * Weitere Träger und ihre Unterschiede, jeder mit Grund:
 * - protocol-droid `src/obsidian/asset-transport.ts:18`: eigenes `Promise.race` (Drift, entfällt: `withTimeout` räumt den Zeitgeber), Frist 15 min je Datei (Parameter `timeoutMs`), Körper als
 *   `arrayBuffer` (Getter, ohne Textdekodierung), Abbruch per Signal zwischen den Dateien (bleibt beim Aufrufer, siehe oben).
 * - obsidian-paperize `src/obsidian/main.ts:246`: eigenes `withTimeout` mit `null` nach der Frist (Drift), braucht `arrayBuffer` und die Kopfzeile `content-type` (beides im Ergebnis).
 * - wikijs-maintainer `src/wikijs/client.ts:99`: fängt den synchronen Wurf NICHT (der `requestUrl`-Aufruf steht vor dem `try`; Drift, das beste Exemplar gilt), `contentType` (durchgereicht),
 *   unterscheidet 401/403 von anderen Status (bleibt beim Aufrufer über `status`), `res.json` geschützt gelesen (hier `json()`).
 * - vault-rag `src/main.ts:2484` (`mcpSelfCheck`): Frist 5 s, Zeitüberschreitung und Netzfehler gleich behandelt (`networkError`), liest `text` (beides im Ergebnis).
 * - calendar-notes `src/obsidian/transport.ts:34`: Zeitüberschreitung und Netzfehler als Status 0 mit Text, `Cache-Control: no-cache` bei GET (Option `noCache`).
 * Was die Träger mit dem Ergebnis tun (eigene Fehlertypen, `Response` für den Asset-Store, Klassifikation des Selbsttests), bleibt bei ihnen: der Baustein endet beim Wert.
 *
 * ## Grenzen
 *
 * Kein Streaming (das kann `requestUrl` nicht; dafür `fetch` mit `AbortController` im Renderer, mit CORS), kein Wiederholen, keine Weiterleitungs-Steuerung (der Wirt folgt Weiterleitungen selbst).
 * Ein Fehler beim späten Lesen eines Getters (`text` einer Antwort, die keinen Text hat) wirft aus dem Getter, nicht aus `requestWithTimeout`.
 * Gemessen im Pilot `netz-frist` (Obsidian 1.15.1, Desktop) gegen einen lokalen HTTP-Server: 200, 500, hängt länger als die Frist (Frist 800 ms, Ergebnis nach 810 ms; das rohe `requestUrl` kam
 * erst nach 5,2 s), Verbindung verweigert, ungültige URL, späte Antwort und später Abbruch nach der Frist ohne unbehandelte Ablehnung, je mit Positivkontrolle (6 von 6). Dabei gesehen: Eine ungültige URL
 * lehnt `requestUrl` in 1.15.1 als Promise ab („Invalid URL“), es wirft nicht synchron; der Fang des synchronen Wurfs bleibt als Netz (das beste Exemplar fing ihn, andere Fassungen oder
 * Plattformen sind ungemessen). Die echten Meldungen („net::ERR_CONNECTION_REFUSED“, „Invalid URL“) nennen weder URL noch Kopfzeilen; die Schwärzung ist dort ein Netz, ihre Wirkung belegen die Unit-Tests.
 * Ungemessen: Mobil (iOS, Android).
 */
import { requestUrl, type RequestUrlParam, type RequestUrlResponse } from "obsidian";
import { createSafeRedirectRequest, hasCredentials, TransportError, type TransportErrorCode } from "./safe-redirect-request";
import { withTimeout, type TimeoutTimers } from "../kit/timeout";
import { errorMessage } from "../kit/error-message";
import { isSecretName, redactKeys, redactText } from "../kit/redact";
import { bytesToBase64 } from "../kit/data-url";
import type { CapabilityFetch } from "../kit/capabilities";
import { realClock } from "./clock";

/** Art eines Fehlschlags: keine Antwort binnen der Frist, keine HTTP-Antwort, oder eine HTTP-Antwort außerhalb 2xx. */
export type RequestFailureKind = "timeout" | "network" | "http";

/** Ergebnis von `json()`: nie ein Wurf. */
export type RequestJson = { ok: true; value: unknown } | { ok: false; message: string };

/** Antwort mit Status 200 bis 299. `text`, `arrayBuffer` lesen erst beim Zugriff. */
export interface RequestOk {
  ok: true;
  status: number;
  /** Kopfzeilen der Antwort, wie `requestUrl` sie liefert (Namen klein geschrieben). */
  headers: Record<string, string>;
  readonly text: string;
  readonly arrayBuffer: ArrayBuffer;
  json(): RequestJson;
}

/** Fehlschlag als Wert. `status` ist 0 bei `timeout` und `network`; `headers` und `text` sind nur bei `http` gefüllt (`text` roh, ungeschwärzt). */
export interface RequestFailure {
  ok: false;
  kind: RequestFailureKind;
  status: number;
  /** Kurzer Text für Log oder Hinweis, ohne Geheimnisse (siehe Kopf). */
  message: string;
  headers: Record<string, string>;
  readonly text: string;
  /** Nur bei `network` aus dem sicheren Weiterleitungs-Weg: stabile Kennung neben der Meldung, `args` wie bei {@link TransportError}. */
  code?: TransportErrorCode;
  args?: readonly string[];
}

export type RequestResult = RequestOk | RequestFailure;

export interface RequestWithTimeoutOptions {
  /** Höchstens so lange warten (Millisekunden). Die Anfrage selbst läuft danach weiter, ihr Ergebnis wird verworfen. */
  timeoutMs: number;
  /** Bei GET `Cache-Control: no-cache` setzen, wenn der Aufrufer keine `Cache-Control` mitgibt (Vorgabe aus; siehe Kopf). */
  noCache?: boolean;
  /** Zeitgeber der Frist (Vorgabe `realClock`, also `window`); im Test ein Fake. */
  timers?: TimeoutTimers;
  /** Ersetzt `requestUrl` (Test-Port). */
  request?: (params: RequestUrlParam) => Promise<RequestUrlResponse>;
  /** Die Anfrage trägt Zugangsdaten unter einem Namen, den `isSecretName` nicht kennt: sie geht über den sicheren Weg (`createSafeRedirectRequest`, Weiterleitung auf fremden Ursprung ohne Zugangs-Kopfzeilen). Eine Kopfzeile mit bekanntem Geheimnis-Namen oder Benutzer und Passwort in der Adresse genügt ohne die Option. Ohne Node (mobil) bleibt `requestUrl`. */
  credentials?: boolean;
}

/** Die Geheimnisse, die eine Fehlermeldung zu dieser Anfrage nicht enthalten darf: Werte von Kopfzeilen mit Geheimnis-Namen (und der Token nach einem Schema wie `Bearer`),
 *  das Passwort aus der URL, Werte von Abfrage-Parametern mit Geheimnis-Namen. */
function secretsOf(params: RequestUrlParam): string[] {
  const out: string[] = [];
  for (const [name, value] of Object.entries(params.headers ?? {})) {
    if (!isSecretName(name) || typeof value !== "string") continue;
    out.push(value);
    const space = value.indexOf(" ");
    if (space > 0) out.push(value.slice(space + 1));
  }
  // Tolerant per Text statt `new URL`: gerade die ungültige URL (synchroner Wurf) steht oft wörtlich in der Meldung, und `new URL` zerlegt sie nicht.
  const pass = /^[a-z][a-z0-9+.-]*:\/\/[^/?#@:]*:([^/?#@]*)@/i.exec(params.url)?.[1];
  if (pass !== undefined && pass !== "") out.push(pass, safeDecode(pass));
  const query = params.url.split("#")[0]?.split("?").slice(1).join("?") ?? "";
  for (const pair of query.split("&")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const value = pair.slice(eq + 1);
    if (value !== "" && isSecretName(safeDecode(pair.slice(0, eq)))) out.push(value, safeDecode(value));
  }
  return out;
}

function safeDecode(s: string): string { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } }

function failure(kind: RequestFailureKind, message: string, params: RequestUrlParam, res?: RequestUrlResponse): RequestFailure {
  const clean = redactText(redactKeys(message, secretsOf(params))).text;
  return {
    ok: false, kind, status: res?.status ?? 0, message: clean, headers: res?.headers ?? {},
    get text(): string { return res ? res.text : ""; },
  };
}

function success(res: RequestUrlResponse): RequestOk {
  return {
    ok: true, status: res.status, headers: res.headers,
    get text(): string { return res.text; },
    get arrayBuffer(): ArrayBuffer { return res.arrayBuffer; },
    json(): RequestJson {
      try { return { ok: true, value: JSON.parse(res.text) as unknown }; } catch (e) { return { ok: false, message: errorMessage(e) }; }
    },
  };
}

function withNoCache(params: RequestUrlParam): RequestUrlParam {
  if ((params.method ?? "GET").toUpperCase() !== "GET") return params;
  const headers = params.headers ?? {};
  if (Object.keys(headers).some((k) => k.toLowerCase() === "cache-control")) return params;
  return { ...params, headers: { ...headers, "Cache-Control": "no-cache" } };
}

let safeDefaultFn: ReturnType<typeof createSafeRedirectRequest> | null = null;
let safeAlwaysFn: ReturnType<typeof createSafeRedirectRequest> | null = null;
const safeDefault = (): ReturnType<typeof createSafeRedirectRequest> => (safeDefaultFn ??= createSafeRedirectRequest());
const safeAlways = (): ReturnType<typeof createSafeRedirectRequest> => (safeAlwaysFn ??= createSafeRedirectRequest({ always: true }));

/** Eine Anfrage über `requestUrl` mit Frist; liefert immer einen Wert (siehe Kopf). */
export async function requestWithTimeout(params: RequestUrlParam, opts: RequestWithTimeoutOptions): Promise<RequestResult> {
  const send = opts.request ?? (opts.credentials === true ? safeAlways() : hasCredentials(params) ? safeDefault() : requestUrl);
  const p: RequestUrlParam = { ...(opts.noCache === true ? withNoCache(params) : params), throw: false };
  let work: Promise<RequestResult>;
  try {
    // `.then(ok, fehler)` hängt an der Anfrage selbst: auch eine Ablehnung NACH der Frist ist so behandelt und taucht nie als unbehandelte Ablehnung auf.
    work = Promise.resolve(send(p)).then(
      (res) => (res.status >= 200 && res.status < 300 ? success(res) : failure("http", `HTTP ${res.status}`, p, res)),
      (err: unknown) => {
        const result = failure("network", errorMessage(err), p);
        return err instanceof TransportError ? Object.assign(result, { code: err.code, args: err.args }) : result;
      },
    );
  } catch (err) {
    // Synchroner Wurf vor jeder Promise (ungültige URL).
    return failure("network", errorMessage(err), p);
  }
  const raced = await withTimeout(work, opts.timeoutMs, opts.timers ?? realClock);
  return raced.timedOut ? failure("timeout", `no answer within ${opts.timeoutMs} ms`, p) : raced.value;
}

/** Anfrage von {@link requestJson}. `body`: Text geht unverändert raus, `Uint8Array`/`ArrayBuffer` als Bytes (eine Teilansicht wird auf ihre Bytes zugeschnitten),
 *  alles andere als JSON mit `Content-Type: application/json`, sofern weder `contentType` noch eine Content-Type-Kopfzeile mitkommt. Ohne `method` gilt GET, mit Körper POST. */
export interface JsonRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  contentType?: string;
}

/** Antwort von {@link requestJson}. Der Status bleibt auch außerhalb 2xx (0 ohne HTTP-Antwort). `json`, `text`, `arrayBuffer` lesen erst beim Zugriff. */
export interface JsonResponse {
  /** Status 200 bis 299. */
  ok: boolean;
  status: number;
  /** `null` bei 2xx, sonst die Art des Fehlschlags. */
  failure: RequestFailureKind | null;
  /** Geschwärzter Kurztext des Fehlschlags, sonst leer. */
  message: string;
  headers: Record<string, string>;
  /** Der geparste Körper; `undefined`, wenn er kein JSON ist oder keine Antwort kam. */
  readonly json: unknown;
  /** Der rohe Körper (ungeschwärzt), auch bei HTTP-Fehlern; leer ohne Antwort. */
  readonly text: string;
  /** Die Bytes einer 2xx-Antwort, sonst leer. */
  readonly arrayBuffer: ArrayBuffer;
  /** Die Bytes einer 2xx-Antwort als Base64, sonst leer. */
  base64(): string;
}

function jsonParams(req: JsonRequest): RequestUrlParam {
  const out: RequestUrlParam = { url: req.url, method: req.method ?? (req.body === undefined ? "GET" : "POST") };
  if (req.headers) out.headers = req.headers;
  let contentType = req.contentType;
  const body = req.body;
  if (typeof body === "string" || body instanceof ArrayBuffer) out.body = body;
  else if (body instanceof Uint8Array) out.body = new Uint8Array(body).buffer;
  else if (body !== undefined) {
    out.body = JSON.stringify(body);
    if (contentType === undefined && !Object.keys(req.headers ?? {}).some((k) => k.toLowerCase() === "content-type")) contentType = "application/json";
  }
  if (contentType !== undefined) out.contentType = contentType;
  return out;
}

function parsed(text: string): unknown {
  try { return JSON.parse(text) as unknown; } catch { return undefined; }
}

function jsonResponse(r: RequestResult): JsonResponse {
  const bytes = (): ArrayBuffer => (r.ok ? r.arrayBuffer : new ArrayBuffer(0));
  return {
    ok: r.ok, status: r.status, failure: r.ok ? null : r.kind, message: r.ok ? "" : r.message, headers: r.headers,
    get json(): unknown { return parsed(r.text); },
    get text(): string { return r.text; },
    get arrayBuffer(): ArrayBuffer { return bytes(); },
    base64: () => (r.ok ? bytesToBase64(new Uint8Array(r.arrayBuffer)) : ""),
  };
}

/** {@link requestWithTimeout} für JSON-Schnittstellen (W47 E5): Status behalten, Nicht-JSON → `json: undefined`, Frist, Bytes/Base64; wirft nie.
 *  Träger der früheren Hüllen: vault-retrieval `obsidian/http`, koda-agent `obsidian/http-probe`, local-image-generator `obsidian/http`,
 *  image-to-markdown `obsidian/http`, vault-crews `obsidian/transports`. Benannte Unterschiede: die Frist ist Pflicht-Parameter (local-image-generator 30 min,
 *  Proben Sekunden; vault-retrieval, koda-agent und vault-crews hatten keine); ein Netzfehler oder eine Frist ist ein Wert (`failure`), wer einen Wurf braucht, wirft selbst. */
export async function requestJson(req: JsonRequest, opts: RequestWithTimeoutOptions): Promise<JsonResponse> {
  let params: RequestUrlParam;
  try {
    params = jsonParams(req);
  } catch (err) {
    return jsonResponse(failure("network", errorMessage(err), { url: req.url, ...(req.headers ? { headers: req.headers } : {}) }));
  }
  return jsonResponse(await requestWithTimeout(params, opts));
}

/** {@link requestJson} für Ports, die bei Frist und Netzfehler einen Wurf erwarten (W49): wirft `Error` mit der geschwärzten Meldung, ein HTTP-Status bleibt Antwort.
 *  Träger: koda-agent `obsidian/http-probe`, `comfy-transport`. */
export async function requestJsonOrThrow(req: JsonRequest, opts: RequestWithTimeoutOptions): Promise<JsonResponse> {
  const r = await requestJson(req, opts);
  if (r.failure === "timeout" || r.failure === "network") throw new Error(r.message);
  return r;
}

/** `CapabilityFetch` (code-kit) mit Frist je Anfrage: 2xx mit JSON → `{ json }`, sonst `null`, nie ein Wurf. Gegenstück zu `requestUrlCapabilityFetch`
 *  (`backend-probe`, ohne Frist, ein Netzfehler wirft); Herkunft llm-endpoint-manager `capabilityFetch`. */
export function createCapabilityFetch(opts: RequestWithTimeoutOptions): CapabilityFetch {
  return async (req) => {
    const r = await requestWithTimeout({ url: req.url, method: req.method ?? "GET", ...(req.headers ? { headers: req.headers } : {}), ...(req.body !== undefined ? { body: req.body } : {}) }, opts);
    if (!r.ok) return null;
    const json = r.json();
    return json.ok ? { json: json.value } : null;
  };
}
