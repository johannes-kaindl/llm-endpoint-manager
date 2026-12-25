// vendored from code-kit@0.148.1, src/ts/pure/endpoint_diagnostics.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { SECRET_REDACT_RULES, redactText, redactUrlCredentials } from "./redact";

export type EndpointStatusKind =
  | "ok" | "refused" | "unknown-host" | "timeout" | "not-an-llm-api" | "unauthorized" | "unknown";

export interface EndpointStatus {
  reachable: boolean;         // true nur bei kind === "ok"
  kind: EndpointStatusKind;
  klartext: string;           // deutsche, handlungsleitende Meldung (Tooltip-Text)
  raw?: string;               // rohe Fehlermeldung, nur bei kind === "unknown"
}

/** Rohsignal einer Erreichbarkeits-Probe: erfolgreiche Response, gefangener Fehler, oder Timeout. */
export type ProbeInput =
  | { kind: "response"; status: number; body: unknown }
  | { kind: "error"; message: string }
  | { kind: "timeout" };

const KLARTEXT: Record<Exclude<EndpointStatusKind, "unknown">, string> = {
  "ok": "Verbunden",
  "refused": "Verbindung abgelehnt — Server läuft nicht oder Port falsch.",
  "unknown-host": "Hostname unbekannt — Tippfehler in der Adresse?",
  "timeout": "Zeitüberschreitung — Netz nicht erreichbar (falsches Netz / VPN aus?).",
  "not-an-llm-api": "Antwortet, ist aber kein OpenAI-kompatibler Endpunkt — falscher Pfad/Dienst?",
  "unauthorized": "Zugriff verweigert — Schlüssel fehlt oder ist ungültig.",
};

function hasModelListForm(body: unknown): boolean {
  return Array.isArray((body as { data?: unknown } | null | undefined)?.data);
}

/** Übersetzt ein Probe-Rohsignal in einen benannten Status + Klartext.
 *  Lesson (vault-crews): bei einer Response ERST die valide API-Form prüfen → "ok";
 *  die Fehler-Klassifikation läuft nur auf dem Nicht-verwertbar-Pfad, nie über eine
 *  legitime Antwort. */
export function classifyEndpointStatus(input: ProbeInput): EndpointStatus {
  if (input.kind === "timeout") {
    return { reachable: false, kind: "timeout", klartext: KLARTEXT["timeout"] };
  }
  if (input.kind === "response") {
    if (input.status === 200 && hasModelListForm(input.body)) {
      return { reachable: true, kind: "ok", klartext: KLARTEXT["ok"] };
    }
    if (input.status === 401 || input.status === 403) {
      return { reachable: false, kind: "unauthorized", klartext: KLARTEXT["unauthorized"] };
    }
    return { reachable: false, kind: "not-an-llm-api", klartext: KLARTEXT["not-an-llm-api"] };
  }
  const m = input.message;
  if (/ECONNREFUSED|ERR_CONNECTION_REFUSED/i.test(m)) {
    return { reachable: false, kind: "refused", klartext: KLARTEXT["refused"] };
  }
  if (/ENOTFOUND|ERR_NAME_NOT_RESOLVED|getaddrinfo/i.test(m)) {
    return { reachable: false, kind: "unknown-host", klartext: KLARTEXT["unknown-host"] };
  }
  if (/ETIMEDOUT|ERR_CONNECTION_TIMED_OUT|timed out/i.test(m)) {
    return { reachable: false, kind: "timeout", klartext: KLARTEXT["timeout"] };
  }
  return { reachable: false, kind: "unknown", klartext: `Nicht erreichbar — ${m}`, raw: m };
}

export interface EndpointPreset { label: string; url: string; }

/** Benannte Ein-Klick-Presets für den Endpunkt-Editor. Base-URLs ohne /v1
 *  (normalizeEndpoint strippt es ohnehin). */
export const ENDPOINT_PRESETS: EndpointPreset[] = [
  { label: "LM Studio", url: "http://localhost:1234" },
  { label: "Ollama", url: "http://localhost:11434" },
];

export interface EndpointWarning { rule: string; message: string; }

const PLACEHOLDER_IP = [/^192\.0\.2\./, /^198\.51\.100\./, /^203\.0\.113\./];

/** Host und Port, wie sie vor dem Pfad stehen dürfen; alles andere dort ist vermutlich `nutzer:passwort`, abgeschnitten an einem
 *  Zeichen des Passworts (`/`, `?`, `#`, `\\`). Ein Doppelpunkt ohne Port gehört dazu: `user:/x@host`. */
const HOST_AND_PORT = /^(\[[0-9a-fA-F:.]*(?:%[A-Za-z0-9._~%-]+)?\]|[^:@[\]\s%]*)(:\d+)?$/;

/** `//models:latest@sha256:…` ist die Prüfsumme eines Abbilds, kein Rechner. */
const IMAGE_DIGEST = /^@sha(?:1|256|384|512):[0-9a-f]/i;

/** Steht in `s` ab `from` eine Adresse mit Nutzerteil? `lastAt` ist das letzte `@` in `s`. Hinter `//` ohne Schema (`bare`) zählt nur `nutzer:passwort@`,
 *  denn ein Pfad darf `//models@latest` heißen. */
function userInfoAt(s: string, from: number, lastAt: number, bare: boolean): boolean {
  if (lastAt < from) return false;
  let end = from;
  while (end < s.length && !"/?#\\".includes(s.charAt(end))) end++;
  const authority = s.slice(from, end);
  const at = authority.indexOf("@");
  if (bare) return at > 0 && authority.lastIndexOf(":", at) >= 0 && !IMAGE_DIGEST.test(authority.slice(at));
  if (at >= 0) return true;
  // `http:` vor `//` ist ein weiteres Schema, die Adresse dahinter liest der nächste Schritt
  if (/^[a-z][a-z0-9+.-]*:$/i.test(authority) && /^[/\\]{2}/.test(s.slice(end, end + 2))) return false;
  return !HOST_AND_PORT.test(authority);
}

/** Trägt `rest` (eine Adresse ohne ihr Schema) selbst einen Nutzerteil, oder eine Adresse, die in ihr steht? Mit EINEM Schrägstrich zählt nur ein Web-Schema
 *  (`https:/user:pw@host`), sonst wäre `files/C:/max@home` eine Adresse. */
function carriesUserInfo(rest: string): boolean {
  const lastAt = rest.lastIndexOf("@");
  if (userInfoAt(rest, 0, lastAt, false)) return true;
  if (lastAt >= 0) {
    for (const m of rest.matchAll(/(?:https?|wss?):[/\\]+|:[/\\]{2,}|[/\\]{2,}/gi)) if (userInfoAt(rest, m.index + m[0].length, lastAt, !m[0].includes(":"))) return true;
  }
  return false;
}

const decoded = (s: string): string => {
  try { return decodeURIComponent(s); } catch { return s; }
};

/** Trägt die Adresse Zugangsdaten (`user:pass@`, `token@host`, geheimnisartiger Query-Name oder -Wert)? Gelesen wird EINE Adresse,
 *  auch ohne Schema oder mit einfachem Schrägstrich, wie im Eingabefeld getippt — anders als {@link redactUrlCredentials}, das Fließtext
 *  liest und Passwörter mit `/ ? #` oder Leerraum übergeht. Wer eine Adresse speichert, weist eine solche ab; die Meldung aus
 *  {@link validateEndpointInput} (`credentials`) deckt den Bestand ab. Eine Adresse in der Adresse (doppeltes Schema, Proxy mit Ziel im Pfad, auch
 *  prozentkodiert) wird mitgelesen. **Grenzen:** `user:12/x@host` sieht aus wie Host und Port; umgekehrt gelten `http://host:/a@b` (Doppelpunkt
 *  ohne Port) und ein Pfad mit doppeltem Schrägstrich wie `//llama3:8b@q4` als Nutzer und Passwort. */
export function urlCarriesCredentials(url: string): boolean {
  const v = url.replace(/[\t\r\n]/g, "").trim();
  if (!v) return false;
  const rest = v.replace(/^(?:[a-z][a-z0-9+.-]*:)?[/\\]+/i, "");
  if (carriesUserInfo(rest) || (rest.includes("%") && carriesUserInfo(decoded(rest)))) return true;
  const query = rest.search(/[?#]/);
  if (query < 0) return false;
  return rest.slice(query + 1).split(/[?&#;]/).some((pair) => {
    const eq = pair.indexOf("=");
    if (eq < 0 || eq === pair.length - 1) return false;
    const name = decoded(pair.slice(0, eq));
    const probe = `//h?${name}=x`;
    return redactUrlCredentials(probe) !== probe || redactText(decoded(pair.slice(eq + 1)), SECRET_REDACT_RULES).count > 0;
  });
}

/** Nicht-blockierende Eingabe-Prüfung: gibt Hinweise, blockiert nie.
 *  Bewusst OHNE Reachability-Raten und OHNE "falsches Subnetz" (das ist der legitime
 *  LAN-Fallback-Fall). */
export function validateEndpointInput(url: string): EndpointWarning[] {
  const warnings: EndpointWarning[] = [];
  const v = url.trim();
  if (!v) return warnings;
  if (urlCarriesCredentials(v)) {
    warnings.push({ rule: "credentials", message: "Adresse enthält Zugangsdaten; sie stünden unverschlüsselt in den Einstellungen. Der Schlüssel gehört ins Token-Feld." });
  }
  if (!/^https?:\/\//i.test(v)) {
    warnings.push({ rule: "scheme", message: "Adresse braucht http:// oder https://" });
    return warnings;   // ohne Schema lässt sich Host/Port nicht sinnvoll parsen
  }
  let host = "";
  let port = "";
  try {
    const u = new URL(v);
    host = u.hostname;
    port = u.port;
  } catch {
    warnings.push({ rule: "malformed", message: "Adresse ist keine gültige URL" });
    return warnings;
  }
  const isHttp = /^http:\/\//i.test(v);
  const isLocalOrIp = host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (isHttp && isLocalOrIp && !port) {
    warnings.push({ rule: "port", message: "Lokale LLM-Server brauchen fast immer einen Port (z. B. :1234)" });
  }
  if (host === "0.0.0.0" || PLACEHOLDER_IP.some(re => re.test(host))) {
    warnings.push({ rule: "placeholder-ip", message: "Sieht aus wie eine Beispiel-/Platzhalter-Adresse" });
  }
  return warnings;
}

/** Zieht die Modell-ids aus der Antwort von `GET /v1/models` (OpenAI-kompatible Form
 *  `{ data: [{ id }] }`). Tolerant gegen alles, was ein Endpunkt statt JSON liefern kann:
 *  HTML-Fehlerseiten, `null`, fehlendes `data`, Einträge ohne `id`. Wirft nie — ein
 *  unbrauchbarer Body ergibt eine leere Liste, die der Aufrufer wie „keine Modelle"
 *  behandelt. Gegenstück zu `classifyEndpointStatus`, das denselben Body auf
 *  *Erreichbarkeit* prüft; beide werden typisch am selben Probe-Ergebnis aufgerufen. */
export function extractModelIds(body: unknown): string[] {
  if (typeof body !== "object" || body === null) return [];
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data
    .map((entry) => (typeof entry === "object" && entry !== null ? (entry as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === "string");
}
