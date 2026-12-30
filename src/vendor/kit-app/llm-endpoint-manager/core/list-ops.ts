// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/core/list-ops.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { PRESETS } from "./provider";
import { endpointOrigin } from "../../../kit/endpoint-origin";
import { needsInsecureHttpOptIn } from "../../../kit/endpoint_config";
import { HIDDEN_ADDRESS } from "../../../kit/redact";
import { urlCarriesCredentials } from "../../../kit/endpoint_diagnostics";
import { normalizeEndpoint } from "../../../kit/endpoint";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import type { ImportResult } from "./api-types";
import { SECRET_PREFIX, labelFromUrl, secretIdOf, type Capability, type EndpointTransport, type ManagedEndpoint } from "./model";

export function byCapability(eps: ManagedEndpoint[], cap?: Capability): ManagedEndpoint[] {
  return cap ? eps.filter((e) => e.capabilities.includes(cap)) : [...eps];
}

/** Opt-in-Filter (Spec § Baustein 2): Default `["http"]` — ein Aufrufer, der `transports` nicht
 *  ausdrücklich nennt, sieht nie einen Apple-Endpunkt (dessen `url` ist kein HTTP-Ziel; alte
 *  Vendor-Kopien der Konsumenten würden sonst ins Leere feuern). Ein Endpunkt ohne `transport`
 *  gilt als `"http"`. */
export function byTransport(eps: ManagedEndpoint[], transports?: EndpointTransport[]): ManagedEndpoint[] {
  const wanted = transports ?? ["http"];
  return eps.filter((e) => wanted.includes(e.transport ?? "http"));
}

/** Die Freigabe „Unverschlüsselt im Heimnetz erlauben“ gilt für den Ort, den der Nutzer freigegeben hat, nicht für den Eintrag: wechselt
 *  die Adresse eines Eintrags (gleiche `id`) auf einen anderen Ort, fällt sie weg, und der Nutzer stimmt für den neuen neu zu. Reine Funktion,
 *  ändert die Eingabe nicht. */
export function dropStaleInsecureOptIn(before: readonly ManagedEndpoint[], after: readonly ManagedEndpoint[]): ManagedEndpoint[] {
  const was = new Map(before.filter((e) => e.id).map((e) => [e.id, e]));
  return after.map((e) => {
    if (e.allowInsecureHttp !== true) return e;
    const prev = was.get(e.id);
    const o = endpointOrigin(e.url);
    if (prev && o !== null && o === endpointOrigin(prev.url)) return e;
    const { allowInsecureHttp: _drop, ...rest } = e;
    void _drop;
    return rest;
  });
}

/** Trägt die Zeile das Backend, das die Vorlage ihrer Adresse setzt? Dann gehört es zu dieser Vorlage, nicht zu einer Wahl des Nutzers. */
export function hasPresetBackend(e: ManagedEndpoint): boolean {
  const origin = endpointOrigin(e.url);
  return e.backend !== undefined && e.backend !== "anthropic" && PRESETS.some((p) => p.backend === e.backend && endpointOrigin(p.url) === origin);
}

/** Das Backend, das eine Vorlage gesetzt hat, gilt für ihren Server: zeigt die Zeile auf einen anderen, fällt es weg. Ein Backend an einer eigenen Adresse bleibt. */
export function dropStalePresetBackend(before: readonly ManagedEndpoint[], after: readonly ManagedEndpoint[]): ManagedEndpoint[] {
  const was = new Map(before.filter((e) => e.id).map((e) => [e.id, e]));
  return after.map((e) => {
    const prev = was.get(e.id);
    if (!prev || e.backend !== prev.backend || !hasPresetBackend(prev) || endpointOrigin(prev.url) === endpointOrigin(e.url)) return e;
    const { backend: _drop, ...rest } = e;
    void _drop;
    return rest;
  });
}

/** Adresse ohne Schema: `http://` für diesen Rechner, sonst `https://`. */
function withScheme(url: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return url;
  return needsInsecureHttpOptIn(`http://${url}`) ? `https://${url}` : `http://${url}`;
}

/** Rechner und Port ohne Schema und Pfad; 80 und 443 zählen wie kein Port. */
function hostOf(url: string): string | null {
  try {
    const u = new URL(url.includes("://") ? url : `http://${url}`);
    return u.port === "" || u.port === "80" || u.port === "443" ? u.hostname : u.host;
  } catch { return null; }
}

export interface ImportOutcome {
  endpoints: ManagedEndpoint[];
  result: ImportResult;
  /** Vom Aufrufer in den Schlüsselbund zu schreiben — pure Funktionen schreiben nichts. */
  secrets: Array<{ secretId: string; value: string; url: string }>;
}

/** Konsumenten-Liste → Manager-Liste. Gleiche normalisierte URL wird zusammengeführt
 *  (Fähigkeiten vereinigt, vorhandenes Token bleibt), sonst neu angelegt. Rückgabe trägt Labels
 *  für die Anzeige und die zu schreibenden Secrets getrennt vom Zustand. */
export function importEndpoints(
  existing: ManagedEndpoint[],
  incoming: EndpointConfig[],
  cap: Capability,
  mint: () => string,
  /** Liegt unter der Kennung ein Token, das an diese Adresse darf? */
  hasSecret: (secretId: string, url: string) => boolean,
): ImportOutcome {
  const endpoints = existing.map((e) => ({ ...e, capabilities: [...e.capabilities] }));
  const result: ImportResult = { added: [], merged: [], skipped: [] };
  const secrets: ImportOutcome["secrets"] = [];
  const seen = new Set<string>();
  for (const raw of incoming) {
    const given = raw?.url?.trim() ?? "";
    if (!given) { result.skipped.push("(leer)"); continue; }
    const url = withScheme(given);
    const key = normalizeEndpoint(url);
    // Eine Adresse mit Zugangsdaten erscheint nirgends im Ergebnis: ein nicht zerlegbares `labelFromUrl` gäbe sie roh zurück.
    // Geprüft wird auch die getippte Fassung: `withScheme` setzt vor `http:/…` ein zweites Schema und verdeckt die Zugangsdaten.
    const carries = urlCarriesCredentials(given) || urlCarriesCredentials(url);
    const shown = carries ? HIDDEN_ADDRESS : labelFromUrl(url);
    if (seen.has(key)) { result.skipped.push(shown); continue; }
    seen.add(key);
    const token = raw.apiKey?.trim() ?? "";
    const found = endpoints.find((e) => normalizeEndpoint(e.url) === key);
    if (found) {
      if (!found.capabilities.includes(cap)) found.capabilities.push(cap);
      const sid = found.secretId ?? secretIdOf(found.id);
      // Liegt unter der Standard-ID schon ein Token, ohne dass der Eintrag darauf zeigt, wird es wieder verknüpft
      // (sonst bliebe es verwaist und der Eintrag ohne Token); ein mitgebrachtes Token überschreibt nie.
      if (hasSecret(sid, found.url)) found.secretId = sid;
      else if (token) { secrets.push({ secretId: sid, value: token, url: found.url }); found.secretId = sid; }
      result.merged.push(found.label);
      continue;
    }
    // Neue Adressen mit Zugangsdaten werden nicht übernommen (sie stünden im Klartext in `data.json`); zusammengeführt wird nur,
    // was der Bestand schon trägt. Der Verbraucher behält seine eigene Liste, der Eintrag zählt als übersprungen.
    if (carries) { result.skipped.push(HIDDEN_ADDRESS); continue; }
    const id = mint();
    const entry: ManagedEndpoint = { id, label: labelFromUrl(url), url: key, provider: "openai", capabilities: [cap], enabled: true };
    const model = raw.model?.trim();
    if (model) entry.model = model;
    // Ein importierter Cloud-Zugang bekommt „springt nie ein“ vorgewählt wie ein von Hand angelegter, und eine andere Schreibweise
    // eines gesperrten Dienstes (Schema, Pfad, Groß-/Kleinschreibung, Standard-Port) erbt die Sperre.
    const host = hostOf(key);
    if (host === "api.anthropic.com" || endpoints.some((e) => e.neverFallback === true && hostOf(e.url) === host)) entry.neverFallback = true;
    if (token) { const sid = secretIdOf(id); secrets.push({ secretId: sid, value: token, url: key }); entry.secretId = sid; }
    endpoints.push(entry);
    result.added.push(entry.label);
  }
  return { endpoints, result, secrets };
}

/** Schlüsselbund-Einträge dieses Plugins (Präfix `llm-endpoint-manager-`), auf die kein Endpunkt zeigt.
 *  Belegt gilt auch die Standard-ID eines vorhandenen Endpunkts ohne `secretId`: der Import verknüpft
 *  sie wieder (siehe `importEndpoints`). `stored` sind bereits nur die Einträge mit Wert — Obsidian
 *  „löscht“ durch den Leerstring, der Eintrag bleibt in `listSecrets()` stehen. Gelöscht wird nie
 *  automatisch: ein zweites Gerät mit noch nicht synchronisierter `data.json` kann den Eintrag brauchen. */
export function orphanSecretIds(stored: string[], eps: ManagedEndpoint[]): string[] {
  const used = new Set<string>();
  for (const e of eps) { if (e.secretId) used.add(e.secretId); used.add(secretIdOf(e.id)); }
  const prefix = `${SECRET_PREFIX}-`;
  return stored.filter((id) => id.startsWith(prefix) && !used.has(id));
}
