// vendored from obsidian-kit@0.164.6, src/pure/endpoint-origin.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Zeigen zwei Endpunkt-Adressen auf denselben Ort (Schema, Host, Port)? Eine Adresse ohne Schema zählt als `http`. Eine unlesbare Adresse ist
 *  nie derselbe Ort. Anlass: Die Freigabe „Schlüssel unverschlüsselt ins Heimnetz“ (`allowInsecureHttp`) gilt für den freigegebenen Ort, nicht für den Listeneintrag. */
export function sameEndpointOrigin(a: string, b: string): boolean {
  const origin = (url: string): string | null => {
    try { return new URL(url.includes("://") ? url : `http://${url}`).origin; } catch { return null; }
  };
  const left = origin(a);
  return left !== null && left !== "null" && left === origin(b);
}
