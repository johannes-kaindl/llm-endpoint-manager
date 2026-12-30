// vendored from obsidian-kit@0.172.0, src/obsidian/safe-redirect-request.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * `createSafeRedirectRequest` (Welle 48, Task „Token-Kopf bei Weiterleitung auf fremden Ursprung in requestWithTimeout abfangen“): ein Ersatz für
 * `requestUrl`, der eine Weiterleitung auf einen anderen Ursprung nicht mit den Zugangs-Kopfzeilen mitgeht. Er hängt am Port `request` von
 * {@link requestWithTimeout} (`requestWithTimeout(params, { request: createSafeRedirectRequest() })`) und hat dessen Form.
 *
 * ## Warum
 *
 * `requestUrl` folgt Weiterleitungen selbst und reicht `Authorization` auf einen fremden Port und einen fremden Host weiter (gemessen in Obsidian 1.15.1,
 * 4 von 4 Fällen, gleicher Ursprung als Kontrolle grün; Review D41). Es bietet keinen Schalter dagegen und nennt die Ziel-Adresse nicht, ein Aufrufer kann
 * es hinterher nicht erkennen. Betroffen: jeder Aufrufer mit Token (GitHub-Assets auf Objektspeicher, Gitea mit `SERVE_DIRECT`, WebDAV mit Basic-Auth).
 *
 * ## Vertrag
 *
 * - **Nur eine Anfrage mit Zugangsdaten geht den eigenen Weg:** eine Kopfzeile mit Geheimnis-Namen (`isSecretName` plus `Cookie`, `Proxy-Authorization`, `Ocp-Apim-Subscription-Key`, `X-Access-Key`, `Signature`, `Key`)
 *   oder Benutzer und Passwort in der Adresse, oder `always: true` (der Aufrufer sagt, dass seine Anfrage Zugangsdaten trägt, auch unter einem unbekannten Namen; `requestWithTimeout`-Option `credentials`).
 *   Alles andere geht unverändert an `requestUrl` (Proxy, Zertifikate des Wirts, Verhalten wie bisher).
 * - **Weiterleitung 301/302/303/307/308 mit `Location`:** bei gleichem Ursprung (Schema, Host, Port) bleiben die Kopfzeilen; bei einem anderen bleibt nur eine Positivliste (`CROSS_ORIGIN_HEADERS`: Accept, Accept-Language,
 *   User-Agent, Range, If-None-Match, If-Modified-Since, Cache-Control, Content-Type) — jeder andere Name fällt, auch ein unbekannter Geheimnis-Name —, Benutzer und Passwort der Adresse fallen, und die Anfrage geht weiter (`crossOrigin: "strip"`, Vorgabe; der Objektspeicher
 *   hinter GitHub lehnt eine doppelte Anmeldung mit 400 ab) oder endet als Fehler (`"refuse"`). Behielte die Anfrage ihren Körper (Hochladen, Termin, Kontakt), endet sie bei einem anderen Ursprung immer als Fehler.
 * - **Abstieg von `https` auf `http` ist immer ein Fehler**, auch beim gleichen Host: der Aufrufer prüft sein Schema (`withBasicAuth`, `mayCarryCredentials`) nur für die erste Adresse.
 * - Bei 301/302 mit POST und bei 303 wird GET ohne Körper daraus, bei 307/308 bleiben Methode und Körper. Höchstens `maxRedirects` (Vorgabe 5) Sprünge.
 * - **Ohne Node** (mobil, `desktopRequire` liefert `null`) geht die Anfrage an `requestUrl` (`withoutNode: "plain"`, Vorgabe: die Lücke bleibt dort offen) oder endet als Fehler (`"refuse"`); mit `"fetch"` (Anfragen mit API-Schlüssel, `keyedRequest`) geht sie über `fetch` ohne Weiterleitungen.
 *
 * - **Zertifikate:** ein eigener `https.Agent` mit `rejectUnauthorized: true` je Transport, unabhängig von `NODE_TLS_REJECT_UNAUTHORIZED` im gemeinsamen Renderer (Review W1: ein anderes Plugin setzt sie auf 0). Vertraut wird
 *   `tls.getCACertificates("default")` plus `"system"` (der Speicher des Betriebssystems, gemessen: Node im Renderer kennt sonst nur die mitgelieferten Wurzeln). Ein Zertifikatsfehler endet mit einer verständlichen
 *   Meldung, **nie mit einem stillen Rückfall auf `requestUrl`** (der den Token an ein unbekanntes Ziel schickte).
 *
 * ## Grenzen (ungemessen, siehe Messfragen im Bericht der Welle)
 *
 * Node-`https` benutzt den Proxy des Wirts nicht; eine Anfrage mit Zugangsdaten hinter einem Firmenproxy scheitert hier geschlossen, wo `requestUrl`
 * gelingt. Das Verhalten in Obsidian 1.15.1 gegen echten Objektspeicher ist nicht gemessen. Mobil (Capacitor) ist die Lücke nur mit `withoutNode: "fetch"` zu. Gesetzt wird `User-Agent: obsidian`, wenn der Aufrufer keinen
 * mitgibt (GitHub lehnt Anfragen ohne ab).
 */
import { redactKeys, redactUrlCredentials } from "../kit/redact";
import { requestUrl, type RequestUrlParam, type RequestUrlResponse } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { isSecretName } from "../kit/redact";
import { bytesToBase64 } from "../kit/data-url";
import { desktopRequire } from "./desktop-require";

/** Eine einzelne Anfrage ohne Weiterleitung. Der Körper ist die ganze Antwort. */
export interface RawRequest { url: string; method: string; headers: Record<string, string>; body?: string | ArrayBuffer }
export interface RawResponse { status: number; headers: Record<string, string>; body: Uint8Array }
/** Für gestreamte Antworten: `onData` bekommt die Stücke einer Antwort, die keine Weiterleitung ist, `signal` schließt die Verbindung. */
export interface RawStream { onData?: (chunk: Uint8Array) => void; signal?: AbortSignal }
export type RawTransport = (req: RawRequest, stream?: RawStream) => Promise<RawResponse>;

export interface SafeRedirectOptions {
  /** Weiterleitung auf einen anderen Ursprung: Zugangs-Kopfzeilen weglassen und weitergehen (Vorgabe) oder mit Fehler enden. */
  crossOrigin?: "strip" | "refuse";
  /** Jede Anfrage gilt als eine mit Zugangsdaten (der Aufrufer weiß es, auch bei unbekanntem Kopfnamen). */
  always?: boolean;
  /** Ohne Node: die Anfrage an `requestUrl` geben (Vorgabe), mit Fehler enden, oder (`"fetch"`) über `fetch` mit `redirect: "manual"`;
   *  dort endet eine Weiterleitung als Fehler, und der Server muss CORS erlauben. */
  withoutNode?: "plain" | "refuse" | "fetch";
  maxRedirects?: number;
  /** Frist je Sprung in Millisekunden (Vorgabe 60 000); `requestWithTimeout` setzt die Frist über alles. */
  hopTimeoutMs?: number;
  /** Ersetzt Node `http`/`https` (Test-Port). */
  transport?: RawTransport;
  /** Ersetzt `requestUrl` für Anfragen ohne Zugangsdaten und ohne Node (Test-Port). */
  fallback?: (params: RequestUrlParam) => Promise<RequestUrlResponse>;
}

/** Stabile Kennung eines Fehlers dieses Ports, damit ein Aufrufer die (englische) Meldung nicht am Wortlaut erkennen muss. */
export type TransportErrorCode = "redirect-downgrade" | "redirect-cross-origin" | "redirect-unusable" | "redirect-limit" | "certificate" | "no-answer" | "desktop-required" | "cors" | "bad-address";

/** `args`: bei `redirect-limit` die Grenze, bei `certificate` Host und Zertifikatscode, bei `no-answer` die Frist in Millisekunden. */
export class TransportError extends Error {
  constructor(readonly code: TransportErrorCode, message: string, readonly args: readonly string[] = []) {
    super(message);
  }
}

/** Die Adresse zerlegt. Ohne sie: ein `new URL` nennt eine unlesbare Adresse im Fehler (WebKit im Text, Node als `input`), samt Benutzer und Passwort darin. */
function parsedAddress(url: string): URL {
  // Nur http und https: ohne Schema liest `new URL` in `token:x@host` den Token als Schema, und spätere Meldungen nennen ihn.
  const parsed = URL.canParse(url) ? new URL(url) : null;
  if (parsed?.protocol === "http:" || parsed?.protocol === "https:") return parsed;
  throw new TransportError("bad-address", "Invalid URL: the address of the server cannot be read. Check it in the settings; nothing was sent.");
}

const REFUSED = {
  downgrade: ["redirect-downgrade", "redirect from https to http refused"],
  "cross-origin": ["redirect-cross-origin", "redirect to another origin refused"],
  "bad-location": ["redirect-unusable", "redirect to an unusable address refused"],
} as const;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const ALWAYS_SECRET = new Set(["cookie", "proxy-authorization", "ocp-apim-subscription-key", "x-access-key", "signature", "key"]);
/** Was über eine Ursprungsgrenze mitgeht (Positivliste): jeder andere Name fällt, auch ein unbekannter Geheimnis-Name. */
export const CROSS_ORIGIN_HEADERS: ReadonlySet<string> = new Set(["accept", "accept-language", "user-agent", "range", "if-none-match", "if-modified-since", "cache-control", "content-type"]);

const isSecretHeader = (name: string): boolean => isSecretName(name) || ALWAYS_SECRET.has(name.toLowerCase());

function originOf(url: URL): string {
  return `${url.protocol}//${url.host}`;
}

export function hasCredentials(params: RequestUrlParam): boolean {
  if (Object.keys(params.headers ?? {}).some(isSecretHeader)) return true;
  try {
    const url = new URL(params.url);
    return url.username !== "" || url.password !== "";
  } catch {
    // Nicht lesbar, aber mit `@`: dort können Benutzer und Passwort stehen. Der eigene Weg lehnt sie ab, ohne sie zu nennen.
    return params.url.includes("@");
  }
}

function lacks(headers: Record<string, string>, name: string): boolean {
  return !Object.keys(headers).some((k) => k.toLowerCase() === name);
}

function toResponse(raw: RawResponse): RequestUrlResponse {
  const bytes = raw.body;
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return {
    status: raw.status,
    headers: raw.headers,
    arrayBuffer: buffer,
    get text(): string { return new TextDecoder().decode(bytes); },
    get json(): unknown { return JSON.parse(new TextDecoder().decode(bytes)) as unknown; },
  };
}

interface NodeResponse {
  statusCode?: number;
  headers: Record<string, string | string[] | undefined>;
  on(event: "data", cb: (chunk: Uint8Array) => void): void;
  on(event: "end", cb: () => void): void;
  on(event: "error", cb: (err: Error) => void): void;
}
interface NodeClientRequest {
  on(event: "error", cb: (err: Error) => void): void;
  on(event: "timeout", cb: () => void): void;
  write(data: string | Uint8Array): void;
  end(): void;
  destroy(err?: Error): void;
}
interface NodeHttpModule {
  request(url: string, options: { method: string; headers: Record<string, string>; timeout: number; agent?: unknown }, cb: (res: NodeResponse) => void): NodeClientRequest;
}
interface NodeHttpsModule extends NodeHttpModule { Agent: new (options: { rejectUnauthorized: boolean; ca?: string[] }) => unknown }
interface NodeTlsModule { getCACertificates?: (type: "default" | "system") => string[] }

const CERT_CODES = new Set(["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "SELF_SIGNED_CERT_IN_CHAIN", "DEPTH_ZERO_SELF_SIGNED_CERT", "CERT_HAS_EXPIRED", "CERT_NOT_YET_VALID", "ERR_TLS_CERT_ALTNAME_INVALID", "CERT_UNTRUSTED", "HOSTNAME_MISMATCH"]);

/** Ein Zertifikatsfehler in Worten (Meldung ohne Geheimnisse; nie ein stiller Rückfall auf `requestUrl`). */
function explain(err: Error, url: string): Error {
  const code = (err as Error & { code?: string }).code;
  if (code === undefined || !CERT_CODES.has(code)) return err;
  const host = new URL(url).host;
  return new TransportError("certificate", `the certificate of ${host} is not trusted (${code}); the request carries credentials and was not sent on another way`, [host, code]);
}

/** Vertrauen: die Wurzeln von Node plus der Speicher des Betriebssystems; ohne `getCACertificates` bleibt Nodes Vorgabe. */
function trustedRoots(): string[] | undefined {
  const tls = desktopRequire<NodeTlsModule>("tls");
  if (!tls || typeof tls.getCACertificates !== "function") return undefined;
  try { return [...tls.getCACertificates("default"), ...tls.getCACertificates("system")]; } catch { return undefined; }
}

let shared: { https: NodeHttpsModule; agent: unknown } | null = null;
/** Ein Agent je `https`-Modul: die Wurzeln des Betriebssystems werden einmal gelesen (rund 0,2 s), nicht je Anfrage. */
function strictAgent(https: NodeHttpsModule): unknown {
  if (shared?.https !== https) {
    const ca = trustedRoots();
    shared = { https, agent: new https.Agent({ rejectUnauthorized: true, ...(ca !== undefined ? { ca } : {}) }) };
  }
  return shared.agent;
}

/** Die Länge des Körpers in Bytes als Kopfzeile. Node sendet einen Körper ohne `Content-Length` mit `Transfer-Encoding: chunked`; viele WebDAV-Server (Radicale, Apache-Module, WSGI) lesen ihn dann als leer und
 *  antworten mit einem leeren Ergebnis statt mit einem Fehler (gemessen 2026-12-17: REPORT calendar-query gegen Radicale, chunked 0 Treffer, mit Länge 6). `requestUrl` im Browser setzt die Länge selbst. */
export function withContentLength(headers: Record<string, string>, body: string | ArrayBuffer | undefined): Record<string, string> {
  if (body === undefined || !lacks(headers, "content-length")) return headers;
  const bytes = typeof body === "string" ? new TextEncoder().encode(body).byteLength : body.byteLength;
  return { ...headers, "Content-Length": String(bytes) };
}

/** Node `http`/`https` ohne eigenes Folgen von Weiterleitungen; `null` ohne Node. */
function nodeTransport(timeoutMs: number): RawTransport | null {
  const http = desktopRequire<NodeHttpModule>("http");
  const https = desktopRequire<NodeHttpsModule>("https");
  if (!http || !https) return null;
  const agent = strictAgent(https);
  return (req, stream) =>
    new Promise<RawResponse>((resolve, reject) => {
      const signal = stream?.signal;
      if (signal?.aborted) { reject(abortError()); return; }
      const secure = parsedAddress(req.url).protocol === "https:";
      const lib = secure ? https : http;
      const out = lib.request(req.url, { method: req.method, headers: withContentLength(req.headers, req.body), timeout: timeoutMs, ...(secure ? { agent } : {}) }, (res) => {
        const chunks: Uint8Array[] = [];
        const live = REDIRECTS.has(res.statusCode ?? 0) && res.headers["location"] !== undefined ? undefined : stream?.onData;
        res.on("data", (c) => { if (live) live(c); else chunks.push(c); });
        // Node nennt den Abriss durch den Server nur „aborted“; das läse sich wie ein Abbruch durch den Nutzer.
        res.on("error", () => reject(new Error("the server closed the connection before the answer was complete")));
        res.on("end", () => {
          signal?.removeEventListener("abort", onAbort);
          const size = chunks.reduce((n, c) => n + c.byteLength, 0);
          const body = new Uint8Array(size);
          let at = 0;
          for (const c of chunks) { body.set(c, at); at += c.byteLength; }
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
          resolve({ status: res.statusCode ?? 0, headers, body });
        });
      });
      const onAbort = (): void => { reject(abortError()); out.destroy(); };
      signal?.addEventListener("abort", onAbort, { once: true });
      out.on("error", (err) => { signal?.removeEventListener("abort", onAbort); reject(explain(err, req.url)); });
      // Ohne Frist (0) auch kein Zuhörer: der gemeinsame Agent des Wirts meldet sonst nach seiner eigenen Frist „timeout“.
      if (timeoutMs > 0) out.on("timeout", () => out.destroy(new TransportError("no-answer", `no answer within ${timeoutMs} ms`, [String(timeoutMs)])));
      if (req.body !== undefined) out.write(typeof req.body === "string" ? req.body : new Uint8Array(req.body));
      out.end();
    });
}

function abortError(): Error {
  const e = new Error("aborted");
  e.name = "AbortError";
  return e;
}

/** Ein Host ohne `Platform` (Test-Mocks, die nur `requestUrl` liefern) hat keinen Node-Weg: `null`, nie ein Wurf aus dem Aufrufer. */
function safely(make: () => RawTransport | null): RawTransport | null {
  try { return make(); } catch { return null; }
}

/** Gibt es hier den Weg, der Weiterleitungen prüft (Node)? Mobil `false`. */
export function canCheckRedirects(): boolean {
  return safely(() => nodeTransport(0)) !== null;
}

/** Der nächste Sprung nach einer Weiterleitung, oder der Grund, warum keiner folgt. Rein, ohne Netz. */
export function nextHop(
  from: RawRequest,
  status: number,
  location: string,
  crossOrigin: "strip" | "refuse",
): { next: RawRequest } | { refused: "downgrade" | "cross-origin" | "bad-location" } {
  let source: URL;
  let target: URL;
  try {
    source = new URL(from.url);
    target = new URL(location, source);
  } catch {
    return { refused: "bad-location" };
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") return { refused: "bad-location" };
  if (source.protocol === "https:" && target.protocol === "http:") return { refused: "downgrade" };
  const same = originOf(source) === originOf(target);
  const toGet = status === 303 || ((status === 301 || status === 302) && from.method.toUpperCase() === "POST");
  // Was geschrieben wird, ist für den Server bestimmt, an den es geht: Eine Anfrage, die ihren Körper behielte, folgt keinem anderen Ursprung, auch bei `"strip"`.
  if (!same && (crossOrigin === "refuse" || (!toGet && from.body !== undefined))) return { refused: "cross-origin" };
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(from.headers)) if (same || CROSS_ORIGIN_HEADERS.has(k.toLowerCase())) headers[k] = v;
  if (!same) { target.username = ""; target.password = ""; }
  const next: RawRequest = { url: target.toString(), method: toGet ? "GET" : from.method, headers };
  if (toGet) {
    for (const k of Object.keys(headers)) if (/^content-(type|length)$/i.test(k)) delete headers[k];
  } else if (from.body !== undefined) next.body = from.body;
  return { next };
}

/** Eine Anfrage über `fetch`, die keiner Weiterleitung folgt (Gerät ohne Node): 3xx endet als `redirect-cross-origin`, ein Netz- oder CORS-Fehler wirft. */
export async function fetchWithoutRedirect(params: RequestUrlParam, signal?: AbortSignal): Promise<RequestUrlResponse> {
  const headers: Record<string, string> = { ...(params.headers ?? {}) };
  if (params.contentType !== undefined && lacks(headers, "content-type")) headers["Content-Type"] = params.contentType;
  // `fetch` nimmt keine Adresse mit Benutzer und Passwort an und nennt sie im Fehlertext: beides wird zur Kopfzeile, wie Node es tut.
  const target = parsedAddress(params.url);
  if (target.username !== "" || target.password !== "") {
    if (lacks(headers, "authorization")) headers["Authorization"] = `Basic ${bytesToBase64(new TextEncoder().encode(`${decoded(target.username)}:${decoded(target.password)}`))}`;
    target.username = "";
    target.password = "";
  }
  let res: Response;
  try {
    res = await window.fetch(target.href, { method: params.method ?? "GET", headers, redirect: "manual", ...(params.body !== undefined ? { body: params.body } : {}), ...(signal ? { signal } : {}) });
  } catch (e) {
    if (signal?.aborted) throw abortError();
    const origin = target.origin;
    // Der Satz des Systems kann die Adresse samt Passwort oder den Wert einer Kopfzeile zitieren.
    const secrets = Object.entries(headers).filter(([name, value]) => hasCredentials({ url: target.href, headers: { [name]: value } })).map(([, value]) => value);
    const reason = redactKeys(redactUrlCredentials(errorMessage(e), { mode: "strip" }), secrets);
    throw new TransportError("cors", `no answer from ${origin} (${reason}). On this device a request with an API key only works if the server allows requests from the app (CORS): turn CORS on at the server, or check that it is reachable.`, [origin]);
  }
  if (res.type === "opaqueredirect" || REDIRECTS.has(res.status)) {
    throw new TransportError("redirect-cross-origin", `the server at ${new URL(params.url).origin} answered with a redirect; this device cannot check where it leads, so nothing further was sent. Enter the final address.`);
  }
  const answer: Record<string, string> = {};
  res.headers.forEach((v, k) => { answer[k.toLowerCase()] = v; });
  return toResponse({ status: res.status, headers: answer, body: new Uint8Array(await res.arrayBuffer()) });
}

/** Teil einer Adresse entschlüsseln; ein kaputtes Prozentzeichen bleibt, wie es ist. */
function decoded(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

/** Der eine Weg für Anfragen mit API-Schlüssel an einen LLM-Server: kein Sprung auf einen anderen Ursprung, ohne Node nur `fetch` ohne Folgen. */
export const keyedRequest = (params: RequestUrlParam): Promise<RequestUrlResponse> => createSafeRedirectRequest({ crossOrigin: "refuse", withoutNode: "fetch" })(params);

/** Siehe Dateikopf. Der Rückgabewert passt als `request` von `requestWithTimeout`. */
export function createSafeRedirectRequest(options: SafeRedirectOptions = {}): (params: RequestUrlParam) => Promise<RequestUrlResponse> {
  const crossOrigin = options.crossOrigin ?? "strip";
  const maxRedirects = options.maxRedirects ?? 5;
  const fallback = options.fallback ?? requestUrl;
  return async (params) => {
    if (options.always !== true && !hasCredentials(params)) return fallback(params);
    parsedAddress(params.url);
    const transport = options.transport ?? safely(() => nodeTransport(options.hopTimeoutMs ?? 60_000));
    if (!transport) {
      if (options.withoutNode === "fetch") return fetchWithoutRedirect(params);
      if (options.withoutNode === "refuse") throw new TransportError("desktop-required", "a request with credentials needs the desktop app (no safe redirect handling here)");
      return fallback(params);
    }
    const headers: Record<string, string> = { ...(params.headers ?? {}) };
    if (params.contentType !== undefined && lacks(headers, "content-type")) headers["Content-Type"] = params.contentType;
    if (lacks(headers, "user-agent")) headers["User-Agent"] = "obsidian";
    let req: RawRequest = { url: params.url, method: params.method ?? "GET", headers, ...(params.body !== undefined ? { body: params.body } : {}) };
    for (let hop = 0; ; hop++) {
      const res = await transport(req);
      const location = res.headers["location"];
      if (!REDIRECTS.has(res.status) || location === undefined) return toResponse(res);
      if (hop >= maxRedirects) throw new TransportError("redirect-limit", `more than ${maxRedirects} redirects`, [String(maxRedirects)]);
      const step = nextHop(req, res.status, location, crossOrigin);
      if ("refused" in step) {
        const [code, message] = REFUSED[step.refused];
        throw new TransportError(code, message);
      }
      req = step.next;
    }
  };
}

/** POST mit Nachrichten oder Schlüssel, der gestreamt antwortet (`chat-transport`, Welle 50): Weiterleitungen im selben Ursprung werden befolgt, auf einen anderen
 *  Ursprung wird abgelehnt (`redirect-cross-origin`), bevor dorthin irgendetwas geht. Keine Frist: der Aufrufer bricht über `signal` ab.
 *  `null` ohne Node (mobil): der Aufrufer entscheidet, was er dort tut. */
export async function postWithoutForeignRedirect(
  url: string,
  body: string,
  headers: Record<string, string>,
  onChunk: (text: string) => void,
  signal: AbortSignal,
  transport: RawTransport | null = safely(() => nodeTransport(0)),
): Promise<number | null> {
  if (!transport) return null;
  parsedAddress(url);
  let req: RawRequest = { url, method: "POST", body, headers: lacks(headers, "user-agent") ? { ...headers, "User-Agent": "obsidian" } : { ...headers } };
  const decoder = new TextDecoder();
  const emit = (bytes?: Uint8Array): void => {
    const text = bytes ? decoder.decode(bytes, { stream: true }) : decoder.decode();
    if (text !== "") onChunk(text);
  };
  for (let hop = 0; ; hop++) {
    const res = await transport(req, { signal, onData: emit });
    const location = res.headers["location"];
    if (!REDIRECTS.has(res.status) || location === undefined) {
      if (res.body.byteLength > 0) emit(res.body);
      emit();
      return res.status;
    }
    if (hop >= 5) throw new TransportError("redirect-limit", "more than 5 redirects", ["5"]);
    const step = nextHop(req, res.status, location, "refuse");
    if ("refused" in step) {
      const [code, reason] = REFUSED[step.refused];
      const from = new URL(req.url).origin;
      let to = "";
      try { to = new URL(location, req.url).origin; } catch { /* unlesbare Adresse: nur die Quelle nennen */ }
      const where = to === "" ? `from ${from}` : `from ${from} to ${to}`;
      throw new TransportError(code, `${reason} (${where}); nothing was sent there. Enter the final address if you trust it.`, [from, to]);
    }
    req = step.next;
  }
}
