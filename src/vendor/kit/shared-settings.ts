// vendored from obsidian-kit@0.159.2, src/pure/shared-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { isRecord } from "./is-record";
import { OUTPUT_DESTINATIONS } from "./output-target";
import { normalizeVaultDir } from "./vault-path";

/** Einstellungen, die mehrere Plugins gleich tragen und deshalb an **einer** Stelle stehen: beim Plugin `settings-assistant`. Baustein 8 der Theme-Quelle (Runde C, Welle 42).
 *  Dieses Modul ist der Vertrag beider Seiten (obsidian-frei); gelesen wird mit `obsidian/shared-settings`, bereitgestellt von der App `settings-assistant`.
 *
 *  **Positivliste.** Teilbar ist nur, was in {@link SHARED_SETTING_KEYS} steht; die Anbieter-Seite antwortet auf jeden anderen Schlüssel mit `null`. So kann nie ein Geheimnis
 *  oder ein Endpunkt über diesen Weg das Plugin verlassen. Ein neuer Schlüssel braucht hier einen Eintrag samt Prüfung in {@link cleanSharedValue}.
 *
 *  **Werte sind fremd:** der Abnehmer prüft, was er bekommt, selbst noch einmal mit {@link cleanSharedValue}. */

export const SHARED_SETTINGS_PROVIDER_ID = "settings-assistant";

/** Die Gestalten großer Einstellungsseiten (`obsidian/settings-overview`, Einstellungs-Übersicht Runde 3): Menü mit Sprungmarken, Unterseiten, alles auf einer Seite. */
export const SETTINGS_LAYOUTS = ["jump", "pages", "single"] as const;
export type SettingsLayout = (typeof SETTINGS_LAYOUTS)[number];

/** `settingsLayout` (Werte {@link SETTINGS_LAYOUTS}): Aufbau der Einstellungen in allen Plugins. `themesFolder`: Ordner mit Theme-Dateien. `outputDestination` (Werte {@link OUTPUT_DESTINATIONS}) und `outputFolder`: Ziel der Ausgabe der Export-Plugins (Welle 42), gelesen mit `obsidian/output-destination-setting`. */
export const SHARED_SETTING_KEYS = ["themesFolder", "outputDestination", "outputFolder", "settingsLayout"] as const;
export type SharedSettingKey = (typeof SHARED_SETTING_KEYS)[number];

/** Die lesende Hälfte der API des Anbieters. */
export interface SharedSettingsProvider {
  /** Der gemeinsame Wert, `null` wenn nicht gesetzt oder der Schlüssel nicht teilbar ist. */
  getShared(key: string): unknown;
  /** Ruft `cb` nach jeder Änderung des Werts; gibt die Abmeldung zurück. */
  onSharedChange(key: string, cb: (value: string | null) => void): () => void;
}

export function isSharedSettingsProvider(x: unknown): x is SharedSettingsProvider {
  return isRecord(x) && typeof x.getShared === "function" && typeof x.onSharedChange === "function";
}

export function isSharedSettingKey(key: unknown): key is SharedSettingKey {
  return (SHARED_SETTING_KEYS as readonly unknown[]).includes(key);
}

const MAX_VALUE = 1024;

/** Ein Vault-Ordner ohne Ausbruch: normalisiert, nicht leer, kein Abschnitt `.` oder `..`, kein Laufwerksbuchstabe, keine Steuerzeichen. */
function cleanFolder(value: string): string | null {
  if (/\p{Cc}/u.test(value)) return null;
  const dir = normalizeVaultDir(value.trim());
  if (dir === "" || /^[A-Za-z]:/.test(dir) || dir.split("/").some((s) => s === "." || s === "..")) return null;
  return dir;
}

/** Der geprüfte Wert eines teilbaren Schlüssels, sonst `null` (nicht gesetzt). */
export function cleanSharedValue(key: SharedSettingKey, value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_VALUE) return null;
  switch (key) {
    case "themesFolder":
    case "outputFolder": return cleanFolder(value);
    case "outputDestination": return (OUTPUT_DESTINATIONS as readonly string[]).includes(value) ? value : null;
    case "settingsLayout": return (SETTINGS_LAYOUTS as readonly string[]).includes(value) ? value : null;
  }
}
