// vendored from obsidian-kit@0.168.0, src/obsidian/external-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * Neu einlesen, wenn `data.json` von außen geschrieben wurde (Obsidian Sync vom anderen Gerät). Ohne das schreibt der nächste `saveData`
 * den alten Stand aus dem Speicher darüber.
 *
 * Aufruf in `onload`, **vor** dem ersten `loadData`: Obsidian merkt sich die Änderungszeit der Datei nur, wenn `onExternalSettingsChange`
 * dann schon am Plugin hängt, sonst gälte bis zum ersten eigenen Speichern auch eine ältere Datei als Änderung. Nach dem Laden `ready()` rufen;
 * davor liest der Haken nichts.
 *
 * Eigene Schreibvorgänge verfolgt das Modul (`saveData` wird umhüllt): solange einer läuft, liest es nicht, und beginnt einer während des Lesens, liest es danach neu.
 *
 * Das Modul liest selbst (`plugin.loadData()`). `apply` bekommt nur ein Objekt: bei halber Datei liefert `loadData` `undefined` (ohne zu werfen),
 * bei fehlender `null`, beides ändert nichts. Ein leeres Objekt ändert ebenfalls nichts, solange der Stand im Speicher nicht leer ist (sonst gälten überall die Vorgaben). `apply` prüft den Inhalt, tauscht den Stand und **muss einen offenen Einstellungs-Tab neu zeichnen**:
 * seine Zeilen und Felder zeigen sonst den alten Stand (`endpoint-list` verwirft dann die erste Eingabe und zeichnet selbst neu).
 * `current` liefert den Stand im Speicher (JSON-fähig). Ändert er sich während des Lesens (ersetzt oder an Ort und Stelle, gespeichert oder nicht),
 * ist das Gelesene älter und verfällt.
 * Zwei Meldungen nacheinander laufen nie gleichzeitig: während eines Laufs gemeldete Änderungen ergeben genau einen weiteren. Eine Meldung vor
 * `ready()` läuft in `ready()` einmal nach. Ein Fehler beim Lesen oder aus `apply` landet ohne Inhalt in der Konsole.
 *
 * **Unlesbare Datei beim Start (Welle 50).** Liefert `loadData` beim Start `undefined`, ist `data.json` da, aber halb geschrieben oder beschädigt, und im Speicher stehen Vorgaben. Speichert die App dann ohne Zutun der Person
 * (Vault-Salz, Umzug, Merkmarke, Einrichtung einer Neuinstallation), sind die Einstellungen weg. Bis `ready()` schreibt `saveData` in diesem Fall nichts.
 * Lädt die App nach dem Anmelden ihres Einstellungs-Tabs noch weiter (`await`), ruft sie direkt davor `editable()`: ab da kann die Person etwas ändern, und ihr Speichern muss ankommen. Bricht der Start vor `ready()` ab, bleibt es bis zum Neustart gesperrt.
 * Danach kann das Modul nicht unterscheiden, wer speichert: was von selbst läuft (Zeitgeber, `onLayoutReady`), fragt vorher {@link settingsUnread}. Speichert die Person selbst, wird geschrieben wie bisher. Eine fehlende Datei (`null`) ist eine Neuinstallation und sperrt nichts.
 *
 * Origin: `apps/llm-endpoint-manager` (`mountLlmEndpointManager`) und `apps/mailstone`.
 */
import type { Plugin } from "obsidian";

/** Was `loadData` beim Start ergab: ein Stand (`read`), keine Datei (`missing`, eine Neuinstallation oder ein neuer Vault) oder eine, die da ist und sich nicht lesen ließ (`unread`). */
export type SettingsFile = "read" | "missing" | "unread";
const startedWith = new WeakMap<Plugin, Exclude<SettingsFile, "read">>();

/** `missing` gilt bis `ready()`, `unread` siehe {@link settingsUnread}. Ohne `watchExternalSettings` immer `read`. */
export function settingsFile(plugin: Plugin): SettingsFile {
  return startedWith.get(plugin) ?? "read";
}

/** `true`, solange der Stand im Speicher aus Vorgaben besteht, weil `data.json` beim Start da, aber nicht lesbar war. Wer ohne Zutun der Person speichert, lässt es dann.
 *  Endet, sobald eine lesbare Fassung ankommt oder die Person selbst etwas gespeichert hat. Wird die Datei erst im Betrieb unlesbar, bleibt es `false`: dann steht der volle Stand im Speicher, und Speichern heilt sie. */
export function settingsUnread(plugin: Plugin): boolean {
  return startedWith.get(plugin) === "unread";
}

export function watchExternalSettings(
  plugin: Plugin,
  current: () => unknown,
  apply: (data: Record<string, unknown>) => void | Promise<void>,
): { editable(): void; ready(): void } {
  let loaded = false;
  /** Noch kann niemand etwas geändert haben: was jetzt speichert, ist die App selbst. */
  let holding = true;
  let missed = false;
  let running: Promise<void> | null = null;
  let again = false;
  let saving: Promise<unknown> | null = null;
  let saves = 0;
  const save = (plugin as unknown as { saveData?: (this: void, data: unknown) => Promise<void> }).saveData;
  if (save !== undefined) {
    Object.defineProperty(plugin, "saveData", {
      // Ein Proxy statt einer neuen Funktion: Eigenschaften des Originals (auch die eines Test-Spions) bleiben erreichbar.
      value: new Proxy(save, {
        apply: (target, _self, args: unknown[]): Promise<void> => {
          if (holding && settingsUnread(plugin)) {
            console.warn(`[${plugin.manifest.id}] data.json could not be read; nothing is saved while the plugin starts`);
            return Promise.resolve();
          }
          if (settingsUnread(plugin)) startedWith.delete(plugin);
          const written = Reflect.apply(target, plugin, args) as Promise<void>;
          const all: Promise<unknown> = Promise.allSettled([saving, written]).then(() => { if (saving === all) saving = null; });
          saving = all;
          saves++;
          return written;
        },
      }),
      configurable: true,
      writable: true,
    });
  }
  const load = (plugin as unknown as { loadData?: (this: void) => Promise<unknown> }).loadData;
  if (load !== undefined) {
    Object.defineProperty(plugin, "loadData", {
      value: new Proxy(load, {
        apply: async (target, _self, args: unknown[]): Promise<unknown> => {
          const data: unknown = await Reflect.apply(target, plugin, args as []);
          if (!loaded) {
            if (data === undefined) startedWith.set(plugin, "unread");
            else if (data === null) startedWith.set(plugin, "missing");
            else startedWith.delete(plugin);
          }
          return data;
        },
      }),
      configurable: true,
      writable: true,
    });
  }
  const reload = async (): Promise<void> => {
    // Ein laufender eigener Schreibvorgang: die Datei trägt noch den alten oder einen halben Stand.
    while (saving !== null) await saving;
    const seen = saves;
    const before = JSON.stringify(current());
    const data: unknown = await plugin.loadData();
    // Ein eigener Schreibvorgang während des Lesens: das Gelesene kann der alte Stand sein. Danach neu lesen; scheitert das Schreiben, gilt so der Stand von außen.
    if (saves !== seen) { again = true; return; }
    if (typeof data !== "object" || data === null || Array.isArray(data) || JSON.stringify(current()) !== before) return;
    if (Object.keys(data).length === 0 && before !== undefined && before !== "null" && before !== "{}") return;
    startedWith.delete(plugin);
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
    editable: (): void => { holding = false; },
    ready: (): void => {
      loaded = true;
      holding = false;
      if (settingsFile(plugin) === "missing") startedWith.delete(plugin);
      if (!missed) return;
      missed = false;
      void request();
    },
  };
}
