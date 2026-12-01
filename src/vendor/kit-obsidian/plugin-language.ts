// vendored from obsidian-kit@0.115.0, src/obsidian/plugin-language.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** plugin-language — die Obsidian-Sprache lesen und das i18n aus code-kit in einem Aufruf anwerfen (Welle 38, Divergenz-Lauf).
 *
 *  Vertrag:
 *  - `readObsidianLanguage()` liefert den rohen Sprachcode der Obsidian-Oberfläche (`getLanguage()`, etwa `de`, `en`, `pt-BR`) oder `null`, wenn die Abfrage wirft. `null` heißt „hat nicht geklappt“, ausdrücklich nicht „Englisch“ (Lehre aus koda-agent `src/core/lang.ts:15`).
 *  - `initPluginLanguage(opts?)` bestimmt die Sprache, setzt sie mit `setLang` und gibt sie zurück. Reihenfolge: eine ausdrückliche Einstellung (`setting: "de" | "en"`) gilt vor der Erkennung; bei `"auto"` (Standard) wählt `pickLang` aus dem gelesenen Code (`de`, `de-AT`, `de-CH` → `de`, jede andere Sprache → `en`); scheitert die Erkennung, bleibt die bisherige Sprache (`getLang()`, beim ersten Aufruf im `onload` also `en`). Mit `strings` registriert derselbe Aufruf vorher die Texte (`defineStrings`), damit sich `registerI18n()` und `setLang()` nicht in der Reihenfolge unterscheiden.
 *  - Aufrufort: `onload`, vor `addCommand`, `addRibbonIcon` und `addSettingTab` (PROF-OBS-07), denn Obsidian liest Befehlsnamen nur beim Registrieren. Ein erneuter Aufruf beim Umschalten der eigenen Spracheinstellung ist erlaubt und wirkt sofort auf alles, was danach `t()` ruft.
 *
 *  Grenzen:
 *  - Kein Nachziehen beim Sprachwechsel von Obsidian selbst: Obsidian verlangt dafür einen Neustart, und der lädt das Plugin neu. Es gibt kein Ereignis, auf das ein Nachziehen hören könnte.
 *  - Die i18n-Engine kennt nur `en` und `de`. Eine dritte Sprache ist eine Änderung an code-kit `pure/i18n`, nicht an diesem Modul.
 *  - **Modulzustand:** `setLang` schreibt in den Zustand der vendorten i18n-Kopie. Ein Plugin, das dieses Modul vendort, muss den Import `../vendor/code-kit/pure/i18n` per `rewrite` auf **dieselbe** Datei zeigen lassen, aus der es selbst `t()` importiert. Zwei Kopien von `i18n.ts` im selben Plugin hießen zwei Sprachen: dieses Modul setzte die eine, das Plugin läse die andere. Der Rückgabewert macht den Fehler prüfbar (`getLang() === initPluginLanguage()` im eigenen Test).
 *  - Das `try`/`catch` um `getLanguage()` hat keinen Grund in Obsidian (die API gibt es seit 1.8.7, dem niedrigsten Floor aller Konsumenten). Es bleibt an genau dieser Stelle für Testumgebungen, deren eigener `obsidian`-Mock `getLanguage` nicht trägt (vault-crews `src/main.ts:1095`), und weil ein Fehlschlag hier nie den `onload` sprengen darf.
 *
 *  Herkunft: 19 Plugins tragen den Rumpf `try { return getLanguage(); } catch { return null; }` Zeichen für Zeichen gleich, etwa anysource-sideloader `src/main.ts:13`, filename-sanitizer `src/main.ts:15`, vault-crews `src/main.ts:1096`; die Rückfallsprache „bisherige“ aus diachronic `src/main.ts:51` (`safeGetLanguage() ?? getLang()`) und koda-agent `src/main.ts:931`; die Einstellung `"auto" | Lang` aus calendar-notes `src/main.ts:111` und mailstone `src/main.ts:342`; der Hinweis auf die Mindestversion aus kuro-gamification `src/i18n/index.ts:24`. */
import { getLanguage } from "obsidian";
import { defineStrings, getLang, pickLang, setLang, type Lang } from "../kit/i18n";

/** Die Spracheinstellung eines Plugins: `"auto"` folgt Obsidian, `"de"`/`"en"` übersteuert. */
export type PluginLanguageSetting = "auto" | Lang;

export interface PluginLanguageOptions {
  /** Eigene Übersteuerung aus den Einstellungen (`PluginLanguageSetting`); Standard `"auto"`. Typ bewusst `string`: gespeicherte Daten sind ungeprüft, ein unbekannter Wert gilt als `"auto"`. */
  setting?: string | null;
  /** Die Texte des Plugins; werden vor dem Setzen der Sprache mit `defineStrings` registriert. */
  strings?: Record<Lang, Record<string, string>>;
}

/** Der rohe Sprachcode der Obsidian-Oberfläche, oder `null`, wenn die Abfrage wirft. */
export function readObsidianLanguage(): string | null {
  try {
    const raw = getLanguage();
    return typeof raw === "string" && raw !== "" ? raw : null;
  } catch {
    return null;
  }
}

/** Bestimmt die Sprache (Einstellung vor Erkennung, Rückfall die bisherige), setzt sie mit `setLang` und gibt sie zurück. */
export function initPluginLanguage(opts: PluginLanguageOptions = {}): Lang {
  if (opts.strings) defineStrings(opts.strings);
  const setting = opts.setting;
  let lang: Lang;
  if (setting === "de" || setting === "en") {
    lang = setting;
  } else {
    const raw = readObsidianLanguage();
    lang = raw === null ? getLang() : pickLang(raw);
  }
  setLang(lang);
  return lang;
}
