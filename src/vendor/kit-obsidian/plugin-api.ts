// vendored from obsidian-kit@0.171.0, src/obsidian/plugin-api.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die öffentliche `api` eines geladenen Plugins, defensiv aus dem Plugin-Register gelesen — **bei JEDEM Aufruf frisch** (das Plugin kann
 *  zur Laufzeit an- oder abgeschaltet werden) und mit **Form-Guard statt Versionskopie**: ein halb initialisiertes oder fremdes Objekt unter
 *  demselben Schlüssel ergibt `null`. `null` auch bei jedem fehlenden Zwischenglied (kein `app`, kein Register, kein Plugin, keine `api`)
 *  statt einer Ausnahme mitten in einem Werkzeug-Lauf. Nur eigene Einträge des Registers zählen (`__proto__`, `toString`: `null`).
 *
 *  Dasselbe Muster stand als Kopie in koda-agent (`src/obsidian/image-gen.ts`, `ocr.ts`, `retrieval.ts`), yijing-oracle (`image-gen.ts`),
 *  epub-exporter und slide-deck (`image-api.ts`), mailstone (`*-bridge.ts`) und `findEndpointManager`/`readLabApi` in diesem Kit.
 *  `findEndpointManager` ruft sie seit 0.61.1 selbst; `readImageGenApi`/`readOcrApi` (`capability-apis`) sind die ersten Tauscher, die übrigen
 *  rufen `readPluginApi(app, id, guard)` mit ihrem eigenen Guard. Die Datei hat keine Importe: wer nur den Lookup vendort, braucht keinen Vertrag. `app` ist `unknown`, damit auch ein Test-Double und ein Plugin ohne `App`-Import es rufen können. */
export function readPluginApi<T>(app: unknown, pluginId: string, isApi: (x: unknown) => x is T): T | null {
  const reg = (app as { plugins?: { plugins?: unknown } } | null | undefined)?.plugins?.plugins;
  if (reg === null || reg === undefined || typeof reg !== "object") return null;
  if (!Object.prototype.hasOwnProperty.call(reg, pluginId)) return null;
  const api = ((reg as Record<string, unknown>)[pluginId] as { api?: unknown } | null | undefined)?.api;
  return isApi(api) ? api : null;
}

/** Eigenschaft am Plugin-Objekt, solange sein Start auf eine lesbare `data.json` wartet (`external-settings` setzt und entfernt sie). Ein Text statt eines Symbols oder einer Liste im Modul: jedes Plugin bündelt seine eigene Kopie des Kits. */
export const WAITS_FOR_SETTINGS = "waitsForSettings";

/** `true`: das Plugin ist eingeschaltet, startet aber nicht, weil seine Einstellungen nicht lesbar sind. Seine `api` fehlt dann wie bei einem abgeschalteten, sein `settings` trägt Vorgaben.
 *  Wer bei einem fehlenden Plugin auf etwas Eigenes ausweicht, was die Person so nicht gewählt hat (ein anderer Endpunkt, ein anderer Ordner), fragt vorher hier. */
export function pluginWaits(app: unknown, pluginId: string): boolean {
  const reg = (app as { plugins?: { plugins?: unknown } } | null | undefined)?.plugins?.plugins;
  if (reg === null || reg === undefined || typeof reg !== "object" || !Object.prototype.hasOwnProperty.call(reg, pluginId)) return false;
  return ((reg as Record<string, unknown>)[pluginId] as Record<string, unknown> | null | undefined)?.[WAITS_FOR_SETTINGS] === true;
}
