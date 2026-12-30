// vendored from obsidian-kit@0.173.0, src/obsidian/settings-file-notices.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Was der Nutzer erfährt, wenn `data.json` nicht lesbar ist oder sich nicht schreiben lässt (Welle 50). Gerufen nur von `external-settings`; ein Plugin zeigt diese Hinweise nie selbst.
 *
 *  Die Texte stehen hier in beiden Sprachen und folgen der Sprache von Obsidian: `watchExternalSettings` läuft vor dem Laden der Einstellungen, eine eigene Sprachwahl des Plugins gibt es da noch nicht.
 *  Kein `action-notice`: dessen `ACTION_NOTICE_CSS` müsste sonst in die `styles.css` jedes Plugins, das seine Einstellungen über `external-settings` lädt, also in alle. Die Knopfzeile trägt deshalb
 *  Obsidians eigene Klasse `notice-button-container` (1.16.2, `Notice.addButton`) und braucht kein CSS. */
import { Notice } from "obsidian";
import { readObsidianLanguage } from "./plugin-language";
import { pickLang } from "../kit/i18n";

export interface SettingsFileTexts {
  /** `consequences`: was ein Neubeginn in diesem Plugin kostet oder ändert (`ExternalSettingsOptions.startOver`). */
  unreadable: (name: string, path: string, consequences?: string) => string;
  startOver: string;
  /** Name des Befehls, der den Hinweis wieder zeigt. */
  checkCommand: string;
  startedOver: (name: string, copy: string) => string;
  startOverFailed: (name: string, reason: string) => string;
  /** Die beschädigte Datei liegt beiseite, das Plugin läuft aber nicht mit Vorgaben: es fand doch noch einen Stand, oder sein Start scheiterte. */
  setAside: (name: string, copy: string) => string;
  /** Ohne Datei gestartet, dann kam eine beschädigte an: die Eingabe wartet, bis die Person entscheidet. */
  blocked: (name: string, path: string) => string;
  /** Der Knopf dazu. */
  saveAnyway: string;
  notSaved: (name: string, path: string) => string;
  /** Gespeichert vielleicht, aber eine Minute lang ließ sich die Datei nicht lesen. */
  notChecked: (name: string, path: string) => string;
  /** Ein Stand von außen kam an, bevor die letzte Eingabe hier nachweislich in der Datei stand, und gilt jetzt. */
  replaced: (name: string) => string;
  /** Warum `saveDataOrThrow` wirft: die Datei ist wie vorher, oder dort steht ein Stand von einem anderen Gerät. */
  notWritten: string;
  otherDevice: string;
  /** Warum ein eingeschaltetes Plugin nicht antwortet (`pluginWaits`); für den Abnehmer, der es braucht. */
  waits: (name: string) => string;
  /** Der Start nach dem Warten scheiterte. Beim normalen Start sagt es Obsidian selbst. */
  startFailed: (name: string) => string;
}

export const SETTINGS_FILE_TEXTS: Record<"en" | "de", SettingsFileTexts> = {
  en: {
    unreadable: (name, path, consequences) => `${name} has not started, because its settings file cannot be read (${path}). This way the file stays as it is. `
      + `Restore it from a backup or from the version history of Obsidian Sync, and ${name} starts by itself. `
      + "Or start over: the damaged file is kept under another name, and your synced devices get the new settings too. "
      + (consequences === undefined ? "" : `${consequences} `)
      + `The command “${name}: Check settings file” shows this notice again.`,
    startOver: "Start over with default settings",
    checkCommand: "Check settings file",
    startedOver: (name, copy) => `${name} has started with default settings. The damaged file is now here: ${copy}. It can contain passwords or tokens, so delete it when you no longer need it.`,
    startOverFailed: (name, reason) => `${name}: The damaged settings file could not be read or renamed, so nothing was changed (${reason}). Check whether another program is using it, or rename it yourself.`,
    setAside: (name, copy) => `${name}: The damaged settings file is now here: ${copy}. It can contain passwords or tokens, so delete it when you no longer need it.`,
    blocked: (name, path) => `${name}: A damaged settings file has arrived, probably from another device (${path}). Your change is not saved, so that the file stays as it is. `
      + "When a readable version arrives, it takes effect by itself. "
      + "Or save the settings from this device: the damaged file is kept under another name, and your synced devices get these settings too.",
    saveAnyway: "Save the settings from this device",
    notSaved: (name, path) => `${name}: The settings could not be saved (${path}). Your latest change is lost when Obsidian closes. Check the free disk space and whether the file is write-protected.`,
    notChecked: (name, path) => `${name}: The settings file has been locked for a minute (${path}), so it is unclear whether your latest change was saved. Another program may be using the file.`,
    replaced: (name) => `${name}: Settings have arrived from another device and replaced what was last saved on this device. If you have just changed a setting, check it.`,
    notWritten: "The settings file was not written. Check the free disk space and whether the file is write-protected.",
    otherDevice: "Settings from another device have just arrived and were not overwritten.",
    waits: (name) => `${name} is turned on, but its settings file cannot be read. It answers again as soon as the file is readable.`,
    startFailed: (name) => `${name} did not start completely. Turn it off and on again under Settings → Community plugins.`,
  },
  de: {
    unreadable: (name, path, consequences) => `${name} ist nicht gestartet, weil sich die Einstellungsdatei nicht lesen lässt (${path}). So bleibt die Datei, wie sie ist. `
      + `Stell sie aus einer Sicherung oder aus dem Versionsverlauf von Obsidian Sync wieder her, dann startet ${name} von selbst. `
      + "Oder fang neu an: Die beschädigte Datei bleibt unter einem anderen Namen erhalten, und deine abgeglichenen Geräte bekommen die neuen Einstellungen auch. "
      + (consequences === undefined ? "" : `${consequences} `)
      + `Der Befehl „${name}: Einstellungsdatei prüfen“ zeigt diesen Hinweis wieder.`,
    startOver: "Mit Standardwerten neu beginnen",
    checkCommand: "Einstellungsdatei prüfen",
    startedOver: (name, copy) => `${name} ist mit Standardwerten gestartet. Die beschädigte Datei liegt jetzt hier: ${copy}. Sie kann Passwörter oder Tokens enthalten, lösch sie also, wenn du sie nicht mehr brauchst.`,
    startOverFailed: (name, reason) => `${name}: Die beschädigte Einstellungsdatei ließ sich nicht lesen oder umbenennen, deshalb wurde nichts geändert (${reason}). Prüf, ob ein anderes Programm sie benutzt, oder benenne sie selbst um.`,
    setAside: (name, copy) => `${name}: Die beschädigte Einstellungsdatei liegt jetzt hier: ${copy}. Sie kann Passwörter oder Tokens enthalten, lösch sie also, wenn du sie nicht mehr brauchst.`,
    blocked: (name, path) => `${name}: Eine beschädigte Einstellungsdatei ist angekommen, wahrscheinlich von einem anderen Gerät (${path}). Deine Änderung ist nicht gespeichert, damit die Datei bleibt, wie sie ist. `
      + "Kommt eine lesbare Fassung an, gilt sie von selbst. "
      + "Oder speichere die Einstellungen von diesem Gerät: Die beschädigte Datei bleibt unter einem anderen Namen erhalten, und deine abgeglichenen Geräte bekommen diese Einstellungen auch.",
    saveAnyway: "Einstellungen von diesem Gerät speichern",
    notSaved: (name, path) => `${name}: Die Einstellungen ließen sich nicht speichern (${path}). Deine letzte Änderung geht verloren, wenn Obsidian schließt. Prüf den freien Speicherplatz und ob die Datei schreibgeschützt ist.`,
    notChecked: (name, path) => `${name}: Die Einstellungsdatei ist seit einer Minute gesperrt (${path}). Ob deine letzte Änderung gespeichert ist, lässt sich deshalb nicht sagen. Vielleicht benutzt ein anderes Programm die Datei.`,
    replaced: (name) => `${name}: Von einem anderen Gerät sind Einstellungen angekommen, sie haben den zuletzt gespeicherten Stand auf diesem Gerät ersetzt. Hast du gerade etwas geändert, prüf es noch einmal.`,
    notWritten: "Die Einstellungsdatei wurde nicht geschrieben. Prüf den freien Speicherplatz und ob die Datei schreibgeschützt ist.",
    otherDevice: "Gerade sind Einstellungen von einem anderen Gerät angekommen, sie wurden nicht überschrieben.",
    waits: (name) => `${name} ist eingeschaltet, seine Einstellungsdatei lässt sich aber nicht lesen. Es antwortet wieder, sobald die Datei lesbar ist.`,
    startFailed: (name) => `${name} ist nicht vollständig gestartet. Schalte es unter Einstellungen → Externe Erweiterungen aus und wieder ein.`,
  },
};

export const settingsFileLang = (): "en" | "de" => pickLang(readObsidianLanguage() ?? "en");

export function settingsFileTexts(): SettingsFileTexts {
  return SETTINGS_FILE_TEXTS[settingsFileLang()];
}

/** Ein Hinweis, der stehen bleibt, mit einem Knopf darunter. Ein Klick auf den Knopf schließt ihn und läuft dann `run`. */
export function noticeWithButton(text: string, label: string, run: () => void): Notice {
  const frag = createFragment();
  frag.createDiv({ text });
  const button = frag.createDiv({ cls: "notice-button-container" }).createEl("button", { text: label, attr: { type: "button" } });
  const notice = new Notice(frag, 0);
  button.addEventListener("click", () => { notice.hide(); run(); });
  return notice;
}
