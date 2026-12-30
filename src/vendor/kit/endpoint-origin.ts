// vendored from obsidian-kit@0.172.0, src/pure/endpoint-origin.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { isLoopbackHost } from "./loopback";

/** Der Ort einer Endpunkt-Adresse: Schema, Host und Port. Pfad, Schrägstrich am Ende, Groß- und Kleinschreibung und ein ausgeschriebener Standardport zählen nicht; `localhost`, `127.0.0.1` und `[::1]` sind derselbe
 *  Rechner. `http` und `https` sind verschiedene Orte. Eine Adresse ohne Schema zählt als `http`; `null` für eine unlesbare und für ein Ziel, das kein Server ist (`apple-shortcuts://…`). */
export function endpointOrigin(url: string): string | null {
  const text = url.trim();
  try {
    // Wie beim Senden gelesen: auch `https:/server` und `https:server` meinen diesen Server.
    const at = new URL(text.includes("://") || /^https?:/i.test(text) ? text : `http://${text}`);
    if (at.origin === "null") return null;
    return isLoopbackHost(at.hostname) ? `${at.protocol}//localhost${at.port === "" ? "" : `:${at.port}`}` : at.origin;
  } catch { return null; }
}

/** Zeigen zwei Endpunkt-Adressen auf denselben Ort? Eine unlesbare Adresse ist nie derselbe Ort. Anlass: Die Freigabe „Schlüssel unverschlüsselt ins Heimnetz“ (`allowInsecureHttp`)
 *  und der Schlüssel selbst (`obsidian/key-servers`) gelten für einen Ort, nicht für den Listeneintrag. */
export function sameEndpointOrigin(a: string, b: string): boolean {
  const left = endpointOrigin(a);
  return left !== null && left === endpointOrigin(b);
}
