// vendored from obsidian-kit@0.160.0, src/obsidian/desktop-require.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Node- und Electron-Module am Desktop, erst beim Aufruf geladen (Welle 47, D21): ein `import` auf Modulebene bräche das Plugin auf dem Telefon beim Laden.
// Vorlage: docs-mirror `source-fs.ts`/`real-paths.ts`, mailstone `eml-probe.ts`, slide-deck `theme-source.ts` (viermal ein eigener `window.require`-Cast).
// `null` heißt: nicht verfügbar (mobil, kein `require`, Modul fehlt). Wer das Modul braucht, entscheidet, ob er wirft oder ausweicht. Die Form `T` sagt der Aufrufer (`src/` hat kein `@types/node`).
import { Platform } from "obsidian";

export type DesktopModule = "child_process" | "crypto" | "electron" | "fs" | "http" | "https" | "net" | "os" | "path" | "tls" | "url" | "zlib";

export function desktopRequire<T>(id: DesktopModule): T | null {
  if (!Platform.isDesktopApp) return null;
  try {
    const require = (window as unknown as { require?: (id: string) => unknown }).require;
    const loaded = typeof require === "function" ? require(id) : null;
    return loaded === undefined || loaded === null ? null : (loaded as T);
  } catch {
    return null;
  }
}
