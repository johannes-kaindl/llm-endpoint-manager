// vendored from obsidian-kit@0.173.0, src/obsidian/setting-status.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { Setting } from "obsidian";
import { buildStatus, paintStatus, type StatusPhase } from "./status-indicator";

/** Statuszeilen unter einer Einstellungszeile: der §8-Status-Indikator (Symbol, Farbe, Klasse, `aria-label`) über die volle Breite. Für Zeilen-Bausteine mit `render`-Hatch (Zeilenliste, Geheimnis,
 *  Verbindungstest, Dateinamen-Schema, Ausgabeziel). Styles: `SETTING_STATUS_CSS` und `STATUS_INDICATOR_CSS`, wortgleich in die `styles.css` des Plugins. */
/** Interner Helfer der Zeilen-Bausteine (nicht im Index): Kit-Texte einer Sprache, einzelne Felder ersetzt; `undefined` ersetzt nichts. */
export function kitTexts<T extends object>(base: { en: T; de: T }, override: (Partial<T> & { lang?: "en" | "de" }) | undefined): T {
  const { lang, ...fields } = override ?? {};
  return { ...(lang === "de" ? base.de : base.en), ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<T>) };
}

/** Interner Helfer der Zeilen-Bausteine: `{name}` durch den Wert ersetzen; unbekannte Namen bleiben stehen. */
export function fillText(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] ?? "" : all));
}

/** Interner Helfer der Zeilen-Bausteine: der Wert einer Einstellung für eine deklarative Definition. Obsidian zeichnet aus derselben Definition erneut; ein beim Bau mitgegebener Wert wäre danach veraltet.
 *  Eine Funktion wird bei jedem Lesen gefragt; ein fester Wert folgt dem, was die Zeile selbst gespeichert hat (`wrote`). */
export function heldValue<T extends string | number | boolean>(value: T | (() => T)): { read: () => T; wrote: (next: T) => void } {
  if (typeof value === "function") return { read: value, wrote: () => {} };
  let held: T = value;
  return { read: () => held, wrote: (next) => { held = next; } };
}

export interface SettingStatusLine {
  phase: StatusPhase;
  text: string;
}

/** Hängt den Statusblock an die Zeile und gibt den Zeichner zurück; jeder Aufruf ersetzt die Zeilen. `key` unterscheidet mehrere Blöcke einer Zeile. Der native Weg ruft `render` erneut auf dieselbe
 *  Zeile: ein früherer Block gleichen Schlüssels wird ersetzt. Eine neutrale Zeile (`idle`) trägt kein Symbol. */
export function settingStatusBlock(setting: Setting, key = "main"): (lines: readonly SettingStatusLine[]) => void {
  const cls = `okit-setting-status-${key}`;
  setting.settingEl.addClass("okit-setting-status-host");
  setting.settingEl.querySelectorAll<HTMLElement>(`.${cls}`).forEach((old) => { old.remove(); });
  const el = setting.settingEl.createDiv({ cls: `okit-setting-status ${cls}` });
  el.setAttribute("aria-live", "polite");
  return (lines) => {
    el.empty();
    for (const line of lines) paintStatus(buildStatus(el, "okit-setting-status-line", { idleIcon: null }), line.phase, line.text);
  };
}

/** Styles des Statusblocks; nur Theme-Variablen. Die Zeile bricht um, der Block steht unter Name und Bedienelement; reicht die Breite nicht für 12em Text neben dem Bedienelement, rückt das Bedienelement darunter. */
export const SETTING_STATUS_CSS = `
.okit-setting-status-host { flex-wrap: wrap; }
.okit-setting-status-host > .setting-item-info { flex: 1 1 12em; }
.okit-setting-status-host > .setting-item-control { flex: 0 1 auto; margin-inline-start: auto; }
.okit-setting-status { flex: 1 1 100%; display: flex; flex-direction: column; gap: var(--size-4-1); margin-top: var(--size-4-1); }
.okit-setting-status:empty { display: none; }
.okit-setting-status .okit-status-label { overflow-wrap: anywhere; }
`;
