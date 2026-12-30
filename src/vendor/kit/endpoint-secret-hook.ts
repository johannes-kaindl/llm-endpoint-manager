// vendored from obsidian-kit@0.172.0, src/pure/endpoint-secret-hook.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { EndpointConfig } from "./endpoint_config";

/** Schlüssel-Hook: der Consumer hält das Token woanders (Obsidian-Schlüsselbund, Kit-Modul
 *  `secrets`) — die Liste schreibt dann NIE in `cfg.apiKey`, sondern ruft diese vier. Fehlt der
 *  Hook, gilt das bisherige Verhalten (Passwortfeld → `apiKey` in der Liste).
 *
 *  Eigene Datei (rein, ohne `obsidian`), damit `endpoint-secrets` ihn nutzen kann, ohne `endpoint-list`
 *  und dessen CSS mitzuziehen; `endpoint-list` re-exportiert ihn. */
export interface EndpointSecretHook<T extends EndpointConfig = EndpointConfig> {
  available: boolean;
  has(cfg: T, index: number): boolean;
  set(cfg: T, index: number, value: string): Promise<void>;
  clear(cfg: T, index: number): Promise<void>;
  /** Optional: die Zeile wird entfernt (Mülleimer oder leere URL) — ihr Schlüssel geht mit, damit
   *  kein verwaister Schlüssel im Schlüsselbund bleibt. Wirkt nur auf den Schlüsselbund, nicht
   *  auf die Liste (die mutiert der Aufrufer). */
  release?(cfg: T): void;
  /** Optional: Der Schlüssel dieser Zeile liegt hier für einen anderen Server, als ihre Adresse nennt, und wird deshalb nicht gesendet. Liefert dessen
   *  Adresse für den Hinweis unter der Zeile, sonst `null`. */
  heldFor?(cfg: T): string | null;
  /** Mit `heldFor`: Die Person gibt den vorhandenen Schlüssel für die Adresse der Zeile frei. */
  allowHere?(cfg: T): void;
  /** Mit `heldFor`: Eine Zeile, deren Schlüssel noch im Klartext in der Liste steht, bekommt eine Adresse an einem anderen Ort. Liefert die Zeile, wie sie
   *  gespeichert wird (mit `id`, an der der Vermerk hängt). Ohne diesen Weg nimmt die Liste den Schlüssel heraus: Vermerken kann sie nichts. */
  keepKey?(was: T, now: T): T;
}
