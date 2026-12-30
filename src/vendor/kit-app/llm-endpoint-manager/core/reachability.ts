// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/core/reachability.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { normalizeEndpoint } from "../../../kit/endpoint";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import { CAPABILITIES, type Capability, type EndpointTransport, type ManagedEndpoint } from "./model";

export const REACHABILITY_TTL_MS = 30_000;

export interface ReachabilityCache {
  get(url: string): boolean | null;
  set(url: string, reachable: boolean): void;
  invalidate(url: string): void;
  clear(): void;
}

/** Je normalisierter URL ein Ergebnis mit Zeitstempel. Die Regel aus Kit 0.34.1 als Vertrag:
 *  jede Mutation, die die Antwort ändern kann (URL, Token, enabled, Entfernen), ruft
 *  `invalidate(url)` — der Cache kann das nicht selbst wissen. */
export function createReachabilityCache(now: () => number, ttlMs: number = REACHABILITY_TTL_MS): ReachabilityCache {
  const entries = new Map<string, { reachable: boolean; at: number }>();
  return {
    get(url) {
      const key = normalizeEndpoint(url);
      const e = entries.get(key);
      if (!e) return null;
      if (now() - e.at > ttlMs) { entries.delete(key); return null; }
      return e.reachable;
    },
    set(url, reachable) { entries.set(normalizeEndpoint(url), { reachable, at: now() }); },
    invalidate(url) { entries.delete(normalizeEndpoint(url)); },
    clear() { entries.clear(); },
  };
}

/** Das Token unter dieser Kennung, wenn es an diese Adresse darf (`obsidian/key-servers`), sonst `null`. */
export type TokenLookup = (secretId: string, url: string) => string | null;

export interface Materialized { ep: ManagedEndpoint; config: EndpointConfig }

/** ManagedEndpoint → code-kit EndpointConfig mit Token aus dem Schlüsselbund. Das Token kommt
 *  NUR hier ins `apiKey`-Feld — zur Laufzeit, für den Aufrufer, nie in den Zustand. */
export function materialize(ep: ManagedEndpoint, token: TokenLookup): Materialized | { error: "disabled" | "secret-missing"; message: string } {
  if (!ep.enabled) return { error: "disabled", message: "the endpoint is switched off" };
  const config: EndpointConfig = { url: ep.url };
  if (ep.model) config.model = ep.model;
  if (ep.allowInsecureHttp === true) config.allowInsecureHttp = true;
  if (ep.secretId) {
    const t = token(ep.secretId, ep.url);
    if (!t) return { error: "secret-missing", message: "the endpoint expects a token that is not in the keychain of this device, or was entered there for another server" };
    config.apiKey = t;
  }
  return { ep, config };
}

/** Welche Einträge `resolve()` von selbst wählen darf. Ein Eintrag ohne `transport` ist `http`; ohne Opt-in des Aufrufers
 *  (`transports`) nur diese. `"anthropic"` kommt nur auf ausdrücklichen Wunsch dazu (Welle 23: ein älteres Plugin sieht den
 *  Endpunkt nie, weder in `list()` noch hier). Ein Kurzbefehl-Endpunkt wird NIE automatisch gewählt, auch nicht mit Opt-in:
 *  ein Plugin holt ihn über `list({ transports: ["shortcuts"] })` und `materialize(id)`. */
export function autoResolvable(ep: ManagedEndpoint, transports?: EndpointTransport[]): boolean {
  const own = ep.transport ?? "http";
  if (own === "shortcuts") return false;
  return (transports ?? ["http"]).includes(own);
}

/** Welche Einträge `materialize(id)` herausgibt. Die ausdrückliche ID-Wahl umgeht die Reihenfolge von `resolve()`, nicht den
 *  Opt-in: ohne `transports` bekommt der Aufrufer `http` und `shortcuts` (wie bisher), den Claude-Endpunkt nicht. Ein älteres
 *  Plugin mit einer gespeicherten `endpointId`, die auf ihn zeigt, bekäme sonst eine Konfiguration, die sein Chat-Client nicht
 *  spricht (Welle 33; `list()` und `resolve()` filtern seit Welle 23). Mit `transports` zählt genau diese Liste. */
export function materializable(ep: ManagedEndpoint, transports?: EndpointTransport[]): boolean {
  return (transports ?? ["http", "shortcuts"]).includes(ep.transport ?? "http");
}

/** Darf der Eintrag an Stelle `index` die Fähigkeit NICHT von selbst bekommen? Ein Eintrag mit `neverFallback` springt nie ein: er zählt nur, wenn
 *  kein Eintrag über ihm dieselbe Fähigkeit trägt. Ob der darüber eingeschaltet, erreichbar, mit Token oder für den Aufrufer sichtbar ist, spielt
 *  keine Rolle — sonst schickte ein Aus oder ein fehlendes Token Vault-Inhalte doch an ihn. Die ausdrückliche Wahl (`materialize`) ist kein Einspringen. */
export function standsInBlocked(eps: ManagedEndpoint[], index: number, cap: Capability): boolean {
  return eps[index]?.neverFallback === true && eps.slice(0, index).some((e) => e.capabilities.includes(cap));
}

export interface BlockedAuto { id: string; label: string; capability: Capability }

/** Gesperrte Einträge („springt nie ein“), die `resolve()` von selbst wählen kann: erster Träger der Fähigkeit, eingeschaltet, mit Token, über
 *  `resolve` wählbar (auch mit dem Opt-in für `anthropic`). Erreichbarkeit zählt nicht. */
export function blockedAutomatic(eps: ManagedEndpoint[], token: TokenLookup): BlockedAuto[] {
  const out: BlockedAuto[] = [];
  for (const capability of CAPABILITIES) {
    for (const [i, ep] of eps.entries()) {
      if (!ep.neverFallback || !ep.capabilities.includes(capability) || standsInBlocked(eps, i, capability)) continue;
      if (!autoResolvable(ep, ["http", "anthropic"]) || "error" in materialize(ep, token)) continue;
      out.push({ id: ep.id, label: ep.label, capability });
    }
  }
  return out;
}

/** Was nach einer Änderung neu dazugekommen ist: Eintrag und Fähigkeit, die vorher nicht von selbst benutzt wurden. */
export function newlyBlockedAutomatic(before: BlockedAuto[], after: BlockedAuto[]): BlockedAuto[] {
  return after.filter((a) => !before.some((b) => b.id === a.id && b.capability === a.capability));
}

/** Erster erreichbarer, aktivierter Eintrag mit der Fähigkeit, in Listenreihenfolge. Einträge mit
 *  fehlendem Token werden still übersprungen (kein Fehler — der Manager zeigt sie im Tab an). */
/** `resolve()` des öffentlichen Vertrags kennt kein `transports`-Opt-in (anders als `list()`) —
 *  ein unbedarfter Konsument, der einfach „das erste erreichbare" will, darf NIE einen
 *  Apple-Endpunkt bekommen (dessen `config.url` ist kein HTTP-Ziel). Default ist deshalb hier
 *  fest `"http"`, nicht konfigurierbar: ein Konsument, der einen Shortcuts-Endpunkt bewusst will,
 *  holt ihn über `list({transports:["shortcuts"]})` + `materialize(id)` mit expliziter ID. */
export async function resolveFirst(
  eps: ManagedEndpoint[],
  cap: Capability,
  cache: ReachabilityCache,
  probe: (m: Materialized) => Promise<boolean>,
  token: TokenLookup,
  transports?: EndpointTransport[],
  substitute?: boolean,
): Promise<Materialized | { error: "no-endpoint"; message: string }> {
  for (const [i, ep] of eps.entries()) {
    if (!ep.enabled || !ep.capabilities.includes(cap) || !autoResolvable(ep, transports) || standsInBlocked(eps, i, cap)) continue;
    // Ersatz für eine Wahl: ein Eintrag mit `neverFallback` zählt an keinem Platz.
    if (substitute && ep.neverFallback === true) continue;
    const m = materialize(ep, token);
    if ("error" in m) continue;
    let reachable = cache.get(ep.url);
    if (reachable === null) {
      reachable = await probe(m);
      cache.set(ep.url, reachable);
    }
    if (reachable) return m;
  }
  return { error: "no-endpoint", message: `no enabled and reachable endpoint with the capability "${cap}"` };
}

/** Welcher Eintrag bekäme `resolve(cap)` gerade? Dieselbe Auswahl wie `resolveFirst`, aber ohne Probe:
 *  Erreichbarkeit kommt aus `known` (unbekannt zählt wie nicht erreichbar). */
export function firstActive(
  eps: ManagedEndpoint[],
  cap: Capability,
  known: (url: string) => boolean | undefined,
  token: TokenLookup,
  transports?: EndpointTransport[],
): ManagedEndpoint | null {
  for (const [i, ep] of eps.entries()) {
    if (!ep.enabled || !ep.capabilities.includes(cap) || !autoResolvable(ep, transports) || standsInBlocked(eps, i, cap)) continue;
    if ("error" in materialize(ep, token)) continue;
    if (known(normalizeEndpoint(ep.url)) === true) return ep;
  }
  return null;
}

/** Wie `firstActive`, gibt aber die normalisierte URL zurück, damit die Endpunkt-Liste ihre Zeilen damit vergleichen kann. */
export function firstActiveUrl(
  eps: ManagedEndpoint[],
  cap: Capability,
  known: (url: string) => boolean | undefined,
  token: TokenLookup,
  transports?: EndpointTransport[],
): string | null {
  const ep = firstActive(eps, cap, known, token, transports);
  return ep ? normalizeEndpoint(ep.url) : null;
}
