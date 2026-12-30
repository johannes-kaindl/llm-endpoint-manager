// vendored from obsidian-kit@0.172.0, src/obsidian/number-setting.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// obsidian-kit/src/obsidian/number-setting.ts
//
// Das Zahlenfeld für Einstellungen mit mehr als etwa 20 Stufen (UI-STANDARD §8, Entscheidung Johannes 2026-12-13; Welle 47): statt eines Schiebers, auf dem man einen genauen Wert nicht trifft.
//
// **Zuerst der native Weg.** Hat der Tab `getControlValue`/`setControlValue`, braucht es diesen Baustein nicht: `control: { type: "number", key, min, max, step, defaultValue }` (Verhalten an 1.15.1 gemessen,
// Kopf von `settings_walker`). Dieser Baustein ist für Zeilen ohne Schlüssel: Zeilen-Bausteine des Kits, `render`-Hatches, Fenster.
//
// Verhalten wie nativ: gespeichert wird nur eine Zahl innerhalb der Grenzen; außerhalb wird nichts gespeichert und die Eingabe bleibt stehen; leer oder unlesbar wird `defaultValue`.
// Zwei Abweichungen, beide mit Grund:
// - Gespeichert wird beim Übernehmen (`change`, also Verlassen oder Enter) und beim Abbau der Zeile, nie je Ziffer: auf dem Weg zu „200“ stünde sonst kurz „2“ im Speicher, und eine Grenze wie die
//   Aufbewahrung alter Chats löscht danach.
// - Ohne `defaultValue` speichert ein leeres Feld nichts und zeigt wieder den gespeicherten Wert (nativ wäre es `0`). Mit `onClear` ist „leer“ selbst eine Wahl (ein Wert, der auch fehlen darf).
import type { Setting, SettingDefinitionRender } from "obsidian";
import { heldValue } from "./setting-status";

export interface NumberSettingOptions {
  name: string;
  desc?: string;
  aliases?: string[];
  /** Der gespeicherte Wert. Als Funktion wird er bei jedem Zeichnen neu gelesen. */
  value: number | (() => number);
  min?: number;
  max?: number;
  /** Eingabehinweis des Felds; ohne Angabe `any` (Dezimalzahlen gelten). */
  step?: number;
  /** Ganze Zahlen: die Eingabe wird vor dem Speichern gerundet. */
  integer?: boolean;
  /** Was ein leeres oder unlesbares Feld speichert; ohne Angabe nichts. */
  defaultValue?: number;
  /** Speichern. Kommt nur mit einer Zahl innerhalb der Grenzen. */
  onChange: (value: number) => void | Promise<void>;
}

/** Ein Feld, dessen Wert fehlen darf: `undefined` zeigt ein leeres Feld, ein geleertes ruft `onClear`, statt den alten Wert zurückzuholen (`defaultValue` gilt dann nicht). Nur für {@link applyNumberSetting}. */
export type OptionalNumberSettingOptions = Omit<NumberSettingOptions, "value" | "defaultValue"> & {
  value: number | undefined | (() => number | undefined);
  defaultValue?: undefined;
  onClear: () => void | Promise<void>;
};

/** Zeichnet das Feld in eine vorhandene Zeile (Name und Beschreibung setzt es mit) und gibt den Abbau zurück, der eine offene Eingabe übernimmt. */
export function applyNumberSetting(setting: Setting, o: NumberSettingOptions | OptionalNumberSettingOptions): () => void {
  setting.setName(o.name);
  if (o.desc !== undefined) setting.setDesc(o.desc);
  let stored = typeof o.value === "function" ? o.value() : o.value;
  let dirty = false;
  let commit = (): void => {};
  setting.addText((tx) => {
    tx.inputEl.type = "number";
    if (o.min !== undefined) tx.inputEl.setAttribute("min", String(o.min));
    if (o.max !== undefined) tx.inputEl.setAttribute("max", String(o.max));
    tx.inputEl.setAttribute("step", String(o.step ?? "any"));
    tx.inputEl.setAttribute("aria-label", o.name);
    const shownValue = (): string => (stored === undefined ? "" : String(stored));
    tx.setValue(shownValue());
    tx.onChange(() => { dirty = true; });
    commit = (): void => {
      if (!dirty) return;
      dirty = false;
      const raw = tx.getValue().trim();
      let n = raw === "" ? NaN : Number(raw);
      if (!Number.isFinite(n)) {
        if ("onClear" in o && raw === "") {
          if (stored !== undefined) { stored = undefined; void o.onClear(); }
          return;
        }
        if (o.defaultValue === undefined) { tx.setValue(shownValue()); return; }
        n = o.defaultValue;
      }
      if (o.integer === true) n = Math.round(n);
      if ((o.min !== undefined && n < o.min) || (o.max !== undefined && n > o.max)) return;
      tx.setValue(String(n));
      stored = n;
      void o.onChange(n);
    };
    tx.inputEl.addEventListener("change", () => { commit(); });
  });
  return () => { commit(); };
}

/** Das Zahlenfeld als deklarative Definition (Render-Hatch). */
export function numberSettingDefinition(o: NumberSettingOptions): SettingDefinitionRender {
  const held = heldValue(o.value);
  const row: NumberSettingOptions = { ...o, value: held.read, onChange: (n) => { held.wrote(n); return o.onChange(n); } };
  return { name: o.name, ...(o.desc !== undefined ? { desc: o.desc } : {}), ...(o.aliases !== undefined ? { aliases: o.aliases } : {}), render: (setting) => applyNumberSetting(setting, row) };
}
