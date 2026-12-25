// vendored from obsidian-kit@0.171.0, src/obsidian/plugin-dir.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** plugin-dir — der eigene Plugin-Ordner im Vault, für Zustandsdateien neben `data.json` (Welle 47, B16).
 *
 *  `manifest.dir` ist der Ordner, aus dem Obsidian das Plugin geladen hat; er kann anders heißen als die Kennung (git clone, manche BRAT-Setups). Fehlt er oder ist er leer, gilt `<configDir>/plugins/<id>`, nie die Vault-Wurzel: `${manifest.dir ?? ""}/datei` schreibt dort hin.
 *
 *  Träger: llm-lab `obsidian/app.ts:39` (bestes Exemplar), health-vitals, drawpad; calendar-notes, koda-agent, letterhead, wikijs-maintainer, docs-mirror und settings-assistant führten eigene Fassungen. Benannter Unterschied: der Rückfall greift auch bei `dir === ""` (die Träger nahmen `??`), aus demselben Grund. Der Wert wird nicht normalisiert; wer einen Dateinamen anhängt, nimmt wie gewohnt `normalizePath`. */
import type { Plugin } from "obsidian";

export function pluginDir(plugin: Pick<Plugin, "app" | "manifest">): string {
  return plugin.manifest.dir || `${plugin.app.vault.configDir}/plugins/${plugin.manifest.id}`;
}
