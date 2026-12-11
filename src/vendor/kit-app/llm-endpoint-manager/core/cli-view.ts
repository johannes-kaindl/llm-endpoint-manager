// vendored from obsidian-kit@0.149.0, src/apps/llm-endpoint-manager/core/cli-view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Was die Antworten am Obsidian-CLI von der Endpunkt-Liste zeigen, ohne `obsidian`: Adressen ohne Zugangsdaten, Einträge ohne Token, die neue
 *  Reihenfolge eines „Zuerst verwenden“. Kein Wert aus dem Schlüsselbund und keine Adresse mit Zugangsdaten verlässt die App über eine Antwort. */
import { moveEndpointToFront } from "../../../kit/endpoint_config";
import { SECRET_REDACT_RULES, redactFields, redactKeysInValue, redactText, type Json } from "../../../kit/redact";
import type { ApiEndpoint, EndpointTransport } from "./api-types";
import type { Capability, ManagedEndpoint } from "./model";
import { CAPABILITIES } from "./model";

/** Alle Transporte: ohne `transports=` zeigt das CLI jede Zeile, wie der Einstellungs-Tab (die API für Nachbar-Plugins gibt ohne Angabe nur `http`). */
export const CLI_TRANSPORTS = ["http", "shortcuts", "anthropic"] as const satisfies readonly EndpointTransport[];

export const HIDDEN_ADDRESS = "(address not shown)";
/** Ein Pfadstück, das länger ist, kann ein Schlüssel eines Zwischendienstes sein; Basis-Pfade der Anbieter sind kurze Wörter. */
const PATH_PART_MAX = 24;
const HOST_AND_PORT = /^(\[[0-9a-fA-F:.%]*\]|[^:@[\]\s]*)(:\d*)?$/;

export interface PublicUrl {
  url: string;
  /** Etwas wurde weggelassen: Zugangsdaten, Abfrage, Anker oder ein langes Pfadstück. */
  trimmed: boolean;
}

function splitScheme(raw: string): [scheme: string, rest: string] {
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([\s\S]*)$/i.exec(raw.trim());
  return m ? [m[1] ?? "", m[2] ?? ""] : ["", raw.trim()];
}

/** Eine Adresse, wie sie das CLI zeigen darf: Schema, Rechner, Port und kurze Pfadstücke. Zugangsdaten vor dem `@`, Abfrage und Anker fallen immer weg.
 *  Im Zweifel wird nichts gezeigt (ein `@` hinter dem ersten `/`, `?` oder `#` kann ein Kennwort mit Sonderzeichen sein). */
export function publicUrl(raw: string): PublicUrl {
  const [scheme, rest] = splitScheme(raw);
  const end = rest.search(/[/?#]/);
  let authority = end < 0 ? rest : rest.slice(0, end);
  const tail = end < 0 ? "" : rest.slice(end);
  const hidden: PublicUrl = { url: `${scheme}${HIDDEN_ADDRESS}`, trimmed: true };
  if (tail.includes("@")) return hidden;
  let trimmed = false;
  const at = authority.lastIndexOf("@");
  if (at >= 0) { authority = authority.slice(at + 1); trimmed = true; }
  if (!HOST_AND_PORT.test(authority)) return hidden;
  const cut = tail.search(/[?#]/);
  if (cut >= 0) trimmed = true;
  const path = (cut < 0 ? tail : tail.slice(0, cut)).split("/").map((part) => {
    if (part.length <= PATH_PART_MAX && redactText(part).count === 0) return part;
    trimmed = true;
    return "…";
  }).join("/");
  return { url: `${scheme}${authority}${path}`, trimmed };
}

/** Eine Bezeichnung, die wie eine Adresse aussieht (leerer Rechnername: die Bezeichnung ist dann die rohe Adresse), geht denselben Weg. */
export function publicLabel(label: string): string {
  return label.includes("://") || /:[^\s:]*@/.test(label) ? publicUrl(label).url : label;
}

/** Was in Adressen selbst an Zugangsdaten steht: damit ein Echo davon (eine Bezeichnung, ein Modellname vom Server) maskiert wird. */
export function addressSecrets(url: string): string[] {
  const [, rest] = splitScheme(url);
  const authority = rest.split(/[/?#]/)[0] ?? "";
  const at = authority.lastIndexOf("@");
  const userinfo = at < 0 ? "" : authority.slice(0, at);
  const colon = userinfo.indexOf(":");
  const query = (rest.split("#")[0] ?? "").split("?").slice(1).join("?");
  return [userinfo, colon < 0 ? "" : userinfo.slice(colon + 1), ...query.split("&").map((p) => p.slice(p.indexOf("=") + 1))].filter((s) => s !== "");
}

/** Das letzte Netz über jeder Antwort: die bekannten Werte (Tokens, Zugangsdaten aus Adressen), dann Schlüssel-Muster (code-kit `redact`) werden in jedem
 *  Text maskiert, auch in dem, was ein Server oder ein Nachbar-Plugin geliefert hat. Erst die bekannten Werte: ein Muster, das nur ein Stück davon trifft,
 *  ließe den Rest stehen. Werte unter 8 Zeichen erkennt `redactKeys` nicht. */
export function cliSafe<T>(value: T, secrets: readonly string[]): T {
  return redactFields(redactKeysInValue(value as unknown as Json, secrets), { text: SECRET_REDACT_RULES }).value as unknown as T;
}

/** Ein Eintrag der Liste in der Antwort. `position` ist der Platz in der ganzen Liste (1 = höchste Priorität). */
export function endpointItem(e: ApiEndpoint, position: number, secretMissing: boolean): Record<string, unknown> {
  const address = publicUrl(e.url);
  return {
    position, id: e.id, label: publicLabel(e.label), url: address.url, ...(address.trimmed ? { url_trimmed: true } : {}),
    provider: e.provider, transport: e.transport ?? "http", capabilities: [...e.capabilities], enabled: e.enabled,
    has_secret: e.hasSecret, secret_missing: secretMissing,
    ...(e.defaultModel ? { default_model: e.defaultModel } : {}),
    ...(e.backend ? { backend: e.backend } : {}),
    ...(e.models ? { models: e.models.map((m) => ({ id: m.id, ...(m.family ? { family: m.family } : {}), ...(m.displayFamily ? { display_family: m.displayFamily } : {}), ...(m.aliasOf ? { alias_of: m.aliasOf } : {}), ...(m.vision ? { vision: m.vision } : {}) })) } : {}),
    ...(e.shortcut ? { shortcut: { name: e.shortcut.name, timeout_ms: e.shortcut.timeoutMs } } : {}),
  };
}

export function isCapability(value: string): value is Capability {
  return (CAPABILITIES as readonly string[]).includes(value);
}

/** `transports=http,shortcuts`; `null`, wenn ein Teil keiner der Transporte ist (auch ein leerer). */
export function parseTransports(value: string): EndpointTransport[] | null {
  const parts = value.split(",").map((p) => p.trim());
  if (!parts.every((p): p is EndpointTransport => (CLI_TRANSPORTS as readonly string[]).includes(p))) return null;
  return [...new Set(parts)];
}

export interface FrontPlan {
  /** Bisheriger Platz, ab 0. */
  index: number;
  next: ManagedEndpoint[];
}

/** Was „Zuerst verwenden“ aus der Liste macht (dieselbe Funktion wie der Knopf des Listen-Editors); `null` ohne Eintrag mit dieser Kennung. */
export function planMoveToFront(eps: ManagedEndpoint[], id: string): FrontPlan | null {
  const index = eps.findIndex((e) => e.id === id);
  if (index < 0) return null;
  return { index, next: moveEndpointToFront(eps, index) as ManagedEndpoint[] };
}
