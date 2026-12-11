// vendored from obsidian-kit@0.149.0, src/obsidian/setting-body-host.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// obsidian-kit/src/obsidian/setting-body-host.ts
//
// Herausgelöst aus settings_walker.ts (Welle 34, Paket 6): wer nur eine Setting-Zeile zum leeren Block-Container
// machen will, vendort dieses Modul statt des Walkers samt FolderSuggest. settings_walker.ts re-exportiert die
// Funktion, damit bestehende Vendorings und Importe weiter tragen.
//
// Innenabstand (Welle 41, kw41a): mit der Klasse setting-item verliert die Zeile in Obsidians Kartengruppe
// (.setting-group, 1.15.1) Innenabstand und Trennlinie; der Inhalt klebte am Kartenrand. SETTING_BODY_HOST_CSS gibt
// beides zurück (in die styles.css des Trägers). Die Klasse setting-item bleibt entfernt: ohne kopiertes CSS sieht
// alles aus wie bisher, mit ihr stünde der Inhalt ohne Kit-CSS als Zeile nebeneinander. Eigene Zeilen im Block
// (Endpunkt-Editor, Modellzeile, auch in einer Hülle) bleiben bündig mit den Nachbarzeilen: ihr seitlicher Abstand
// entfällt im Block. Grenzen: außerhalb einer Kartengruppe regelt das CSS nichts; eine eigene Kartengruppe INNERHALB
// eines Blocks bekommt seitlich keinen Abstand. Ein Träger mit eigenem Innenabstand am Wirt oder dessen Kindern
// streicht ihn nach dem Vendoring (sonst doppelt).
import type { Setting } from "obsidian";

/** Macht eine Setting-Zeile zum leeren Block-Container fuer Hatches mit
 *  Zusatz-DOM (Endpoint-Listen, Status-Anzeigen). Leert settingEl, entfernt
 *  die Zwei-Spalten-Klasse und markiert den Wirt mit okit-setting-body --
 *  Name/Desc muss die Hatch selbst neu setzen. */
export function settingBodyHost(setting: Setting): HTMLElement {
  setting.settingEl.empty();
  setting.settingEl.removeClass("setting-item");
  setting.settingEl.addClass("okit-setting-body");
  return setting.settingEl;
}

/** Gehört in die `styles.css` des Consumers — das Kit injiziert kein CSS. Nur Theme-Variablen. */
export const SETTING_BODY_HOST_CSS = `
/* Der Wirt steht in der Kartengruppe wie eine Zeile: seitlicher Abstand und Trennlinie wie bei den Nachbarn. flow-root hält die Abstände der Kinder im Wirt. */
.setting-group .okit-setting-body:not(.setting-item) { display: flow-root; position: relative; padding-inline: var(--setting-items-padding-x); }
.setting-group .okit-setting-body:not(.setting-item):not(:first-child)::before {
  content: ""; position: absolute; top: calc(-1 * var(--border-width)); inset-inline: var(--setting-items-padding-x);
  border-top: var(--setting-items-divider-width) solid var(--setting-items-divider-color);
}
/* Eigene Zeilen im Block stehen schon eingerückt: ihr seitlicher Abstand entfällt, auch in einer Hülle. */
.setting-group .okit-setting-body:not(.setting-item) > * { --setting-items-padding-x: 0px; }
/* Eine Überschrift (setHeading) rückt Obsidian mit eigenem seitlichem Innenabstand ein, nicht über die Variable oben: ohne diese Regel stünde sie doppelt eingerückt (gemessen 318 statt 302 px, llm-endpoint-manager). */
.setting-group .okit-setting-body:not(.setting-item) .setting-item.setting-item-heading { padding-inline: 0; }
/* Anderer Inhalt bekommt oben und unten den Zeilenabstand; steht vorn oder hinten eine eigene Zeile, bringt sie ihn mit. */
.setting-group .okit-setting-body:not(.setting-item) > :first-child:not(.setting-item) { margin-top: var(--setting-items-padding-y); }
.setting-group .okit-setting-body:not(.setting-item) > :last-child:not(.setting-item) { margin-bottom: var(--setting-items-padding-y); }
.setting-group .okit-setting-body:not(.setting-item) > :first-child:not(.setting-item) > .setting-item:first-child { padding-top: 0; }
.setting-group .okit-setting-body:not(.setting-item) > :first-child:not(.setting-item) > .setting-item:first-child::before { content: none; }
.setting-group .okit-setting-body:not(.setting-item) > :last-child:not(.setting-item) > .setting-item:last-child { padding-bottom: 0; }
/* Eine geschlossene Klapp-Sektion (collapsibleSection) am Ende des Wirts: unter ihrer Überschrift steht nichts, die Linie trennte nur Leerraum ab. */
.setting-group .okit-setting-body:not(.setting-item) > .okit-collapsible.is-collapsed:last-child > .okit-collapsible-header { border-bottom: 0; }
`;
