// vendored from obsidian-kit@0.164.6, src/obsidian/external-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * Neu einlesen, wenn `data.json` von außen geschrieben wurde (Obsidian Sync vom anderen Gerät). Ohne das schreibt der nächste `saveData`
 * den alten Stand aus dem Speicher darüber.
 *
 * Aufruf in `onload`, **vor** dem ersten `loadData`: Obsidian merkt sich die Änderungszeit der Datei nur, wenn `onExternalSettingsChange`
 * dann schon am Plugin hängt, sonst gälte bis zum ersten eigenen Speichern auch eine ältere Datei als Änderung. Nach dem Laden `ready()` rufen;
 * davor liest der Haken nichts.
 *
 * Das Modul liest selbst (`plugin.loadData()`). `apply` bekommt nur ein Objekt: bei halber Datei liefert `loadData` `undefined` (ohne zu werfen),
 * bei fehlender `null`, beides ändert nichts. Ein leeres Objekt ändert ebenfalls nichts, solange der Stand im Speicher nicht leer ist (sonst gälten überall die Vorgaben). `apply` prüft den Inhalt, tauscht den Stand und **muss einen offenen Einstellungs-Tab neu zeichnen**:
 * seine Zeilen und Felder zeigen sonst den alten Stand (`endpoint-list` verwirft dann die erste Eingabe und zeichnet selbst neu).
 * `current` liefert den Stand im Speicher (JSON-fähig). Ändert er sich während des Lesens (ersetzt oder an Ort und Stelle, gespeichert oder nicht),
 * ist das Gelesene älter und verfällt.
 * Zwei Meldungen nacheinander laufen nie gleichzeitig: während eines Laufs gemeldete Änderungen ergeben genau einen weiteren. Eine Meldung vor
 * `ready()` läuft in `ready()` einmal nach. Ein Fehler beim Lesen oder aus `apply` landet ohne Inhalt in der Konsole.
 *
 * Origin: `apps/llm-endpoint-manager` (`mountLlmEndpointManager`) und `apps/mailstone`.
 */
import type { Plugin } from "obsidian";

export function watchExternalSettings(
  plugin: Plugin,
  current: () => unknown,
  apply: (data: Record<string, unknown>) => void | Promise<void>,
): { ready(): void } {
  let loaded = false;
  let missed = false;
  let running: Promise<void> | null = null;
  let again = false;
  const reload = async (): Promise<void> => {
    const before = JSON.stringify(current());
    const data: unknown = await plugin.loadData();
    if (typeof data !== "object" || data === null || Array.isArray(data) || JSON.stringify(current()) !== before) return;
    if (Object.keys(data).length === 0 && before !== undefined && before !== "null" && before !== "{}") return;
    await apply(data as Record<string, unknown>);
  };
  const run = async (): Promise<void> => {
    do {
      again = false;
      try {
        await reload();
      } catch {
        console.warn(`[${plugin.manifest.id}] data.json changed on disk but could not be reloaded`);
      }
    } while (again);
    running = null;
  };
  const request = (): Promise<void> => {
    if (running) { again = true; return running; }
    running = run();
    return running;
  };
  Object.defineProperty(plugin, "onExternalSettingsChange", {
    value: (): Promise<void> => {
      if (loaded) return request();
      missed = true;
      return Promise.resolve();
    },
    configurable: true,
  });
  return {
    ready: (): void => {
      loaded = true;
      if (!missed) return;
      missed = false;
      void request();
    },
  };
}
