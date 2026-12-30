// vendored from obsidian-kit@0.172.0, src/obsidian/device-store.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Gerätelokaler Zustand eines Plugins über `app.loadLocalStorage`/`saveLocalStorage`: je Gerät und Vault, nie synchronisiert (anders als `data.json`), seit Obsidian 1.8.7 (Kit-Untergrenze).
 *  Der Divergenz-Lauf vom 2026-11-25 (Weg B) fand denselben Zugriff in fünf Plugins, jedes mit eigener Antwort darauf, ob ein Wurf gefangen wird, wie ein Schlüssel heißt und was mit
 *  einem kaputten Wert geschieht. Bestes Exemplar filename-sanitizer `src/obsidian/device.ts:13` (Lesen und Schreiben fangen Würfe, `false` als Text); Anschluss an
 *  `device-files.ts` `loadOrCreateDeviceId` (dasselbe Zurücklesen nach dem Schreiben).
 *
 *  Vertrag von {@link createDeviceStore}:
 *  - Schlüssel: `<pluginId><separator><name>`, Trenner Vorgabe `-` (filename-sanitizer, pseudonymizer); docs-mirror führt `:`. Der Trenner ist ein Parameter, weil ein neuer
 *    Schlüssel jeden auf einem Gerät gespeicherten Wert verwaiste (der Wert liegt nur dort, eine Migration müsste auf jedem Gerät laufen). Zwei Plugins mit gleichem `name`
 *    stören einander nicht; `pluginId` und `name` dürfen nicht leer sein.
 *  - Lesen (`get`, `read`): ein Wurf von `loadLocalStorage` wird gefangen; fehlt der Wert, gilt die Vorgabe still; ist er da, aber der Prüfer (`parse`) lehnt ihn ab, gilt die Vorgabe
 *    UND es entsteht ein Befund (`onFinding`, CORE-DATA-01: ein alter oder kaputter Wert wird nicht still übernommen und nicht still verworfen; er bleibt liegen, bis `set` oder
 *    `clear` ihn ersetzt). Derselbe Befund wird je Schlüssel und Rohwert einmal gemeldet, nicht bei jedem Lesen.
 *  - Schreiben (`set`, `clear`): liefert ein Ergebnis statt zu werfen. `{ ok: false, error: "write-failed" }` bei einem Wurf (Speicher voll), `"not-kept"`, wenn der Wert beim
 *    Zurücklesen nicht ankam. Obsidian löscht beim Speichern jeden falschen Wert (`false`, `0`, `""`; gemessen 1.15.1 in filename-sanitizer, im Pilot `geraet-speicher`
 *    nachgemessen): ein Wahrheitswert gehört deshalb als Text in den Speicher ({@link deviceFlag}), und das Zurücklesen macht den Verlust sichtbar. Wer wie docs-mirror einen
 *    Schreibfehler als Fehler melden will, wirft auf `!r.ok` selbst (`if (!r.ok) throw new Error(r.message)`): das ist der benannte Unterschied als Ergebniswert, kein zweiter Baustein.
 *  - `persistFallback`: fehlt der Wert oder ist er ungültig, wird die Vorgabe geschrieben (ein erzeugter Gerätename bleibt danach stabil).
 *  - `clear()` am Speicher leert alle Werte, die über ihn angelegt wurden.
 *
 *  Grenzen: Der Speicher hält wenige Megabyte je Vault (docs-mirror warnt ab 2 MB); ein großer Wert gehört in eine Datei (`device-files`). Ein Wert über `window.localStorage` gilt
 *  für alle Vaults der Maschine und ist ein anderer Fall (vault-rag `EmbeddingPause`, benannt: die knappe Ressource ist die Maschine). Der Speicher kennt keine Ereignisse; ein
 *  zweites Fenster desselben Vaults sieht einen neuen Wert erst beim nächsten Lesen.
 *
 *  Träger (gelesen, nicht umgestellt): filename-sanitizer `src/obsidian/device.ts:13`, pseudonymizer `src/obsidian/device.ts:24`, docs-mirror `src/obsidian/device-state.ts:18`,
 *  finance-ledger `src/state/filterState.ts:36`, audio-interface `src/main.ts:89`. */

import { Platform, type App } from "obsidian";
import { errorMessage } from "../kit/error-message";

export type DeviceStorageApp = Pick<App, "loadLocalStorage" | "saveLocalStorage">;

/** Was ein Wert auf diesem Gerät gerade ist. `value` ist immer verwendbar (bei allem außer `"stored"` die Vorgabe). */
export type DeviceRead<T> =
  | { state: "stored"; value: T }
  | { state: "absent"; value: T }
  | { state: "invalid"; value: T; raw: unknown }
  | { state: "read-failed"; value: T; message: string };

export type DeviceWriteResult = { ok: true } | { ok: false; error: "write-failed" | "not-kept"; message: string };

/** Ein Befund beim Lesen oder Schreiben, für ein Protokoll oder eine Meldung des Plugins. */
export interface DeviceFinding {
  key: string;
  kind: "invalid" | "read-failed" | "write-failed" | "not-kept";
  message: string;
  /** Bei `"invalid"`: der abgelehnte Rohwert. */
  raw?: unknown;
}

export interface DeviceValueSpec<T> {
  /** Die Vorgabe, oder eine Funktion, die sie erzeugt (etwa einen Gerätenamen). */
  fallback: T | (() => T);
  /** Prüft den gespeicherten Rohwert: der Wert, oder `undefined` für „ungültig“. Ein Rohwert ist, was `saveLocalStorage` bekam (JSON-tauglich). */
  parse: (raw: unknown) => T | undefined;
  /** Der Rohwert zum Speichern; Vorgabe der Wert selbst. `null` löscht. */
  store?: (value: T) => unknown;
  /** Fehlt der Wert oder ist er ungültig, die Vorgabe schreiben. Vorgabe `false`. */
  persistFallback?: boolean;
}

export interface DeviceValue<T> {
  readonly key: string;
  /** Der gespeicherte Wert oder die Vorgabe. */
  get(): T;
  /** Wie `get`, mit dem Zustand. */
  read(): DeviceRead<T>;
  set(value: T): DeviceWriteResult;
  /** Löscht den Wert auf diesem Gerät; danach gilt die Vorgabe. */
  clear(): DeviceWriteResult;
}

export interface DeviceStoreOptions {
  /** Zwischen Plugin-Id und Name; Vorgabe `-`. */
  separator?: string;
  /** Wird je Befund gerufen (siehe Kopf). Ohne Rückruf bleiben Befunde in `findings()`. */
  onFinding?: (finding: DeviceFinding) => void;
}

export interface DeviceStore {
  /** Der volle Schlüssel zu `name`. */
  key(name: string): string;
  /** Ein getippter Wert unter `name`. */
  value<T>(name: string, spec: DeviceValueSpec<T>): DeviceValue<T>;
  /** Löscht alle über diesen Speicher angelegten Werte; das erste Fehlergebnis, sonst `{ ok: true }`. */
  clear(): DeviceWriteResult;
  /** Die bisher gemeldeten Befunde, älteste zuerst. */
  findings(): readonly DeviceFinding[];
}

/** Ein Ein-Aus-Wert als Text (`"on"`/`"off"`): Obsidian verwirft `false` beim Speichern. Ein früher gespeichertes `true` gilt weiter (filename-sanitizer `repairs`). */
export function deviceFlag(fallback: boolean | (() => boolean)): DeviceValueSpec<boolean> {
  return {
    fallback,
    parse: (raw) => (raw === "on" || raw === true ? true : raw === "off" ? false : undefined),
    store: (on) => (on ? "on" : "off"),
  };
}

/** Der lesbare Gerätename: `Desktop-xxxx` oder `Mobile-xxxx`, beim ersten Lesen festgeschrieben und danach stabil. Eine leere Eingabe vergibt sofort
 *  neu (sonst schriebe der nächste, der den Namen nur liest). Träger: filename-sanitizer `obsidian/device.ts` (Vorlage) und pseudonymizer
 *  `obsidian/device.ts`. Angeglichen ohne Grund zur Abweichung: die Zufallszahl kommt aus `crypto.getRandomValues`. Der Schlüssel-Name bleibt beim
 *  Aufrufer (`name` bzw. `device-name`), weil auf den Geräten schon Werte darunter liegen. `random` liefert eine ganze Zahl von 0 bis 0xffff; alles andere (etwa `Math.random`) wird verworfen,
 *  dann gilt `crypto`. */
export function deviceName(options: { mobile?: () => boolean; random?: () => number } = {}): DeviceValueSpec<string> {
  const mobile = options.mobile ?? (() => Platform.isMobile);
  const secure = (): number => crypto.getRandomValues(new Uint16Array(1))[0] ?? 0;
  const random = (): number => {
    const n = options.random?.() ?? secure();
    return Number.isInteger(n) && n >= 0 && n <= 0xffff ? n : secure();
  };
  const fresh = (): string => `${mobile() ? "Mobile" : "Desktop"}-${random().toString(16).padStart(4, "0")}`;
  return {
    fallback: fresh,
    parse: (raw) => (typeof raw === "string" && raw.trim() !== "" ? raw : undefined),
    store: (name) => (name.trim() === "" ? fresh() : name.trim()),
    persistFallback: true,
  };
}

/** Ein Wert als JSON-Text im Gerätespeicher: was kein Text, kein JSON oder vom Prüfer abgelehnt ist (auch mit Wurf), gilt als ungültig und bleibt liegen, bis
 *  `set` oder `clear` es ersetzt. `parse` bekommt nur geparstes JSON; `null` (auch `undefined`) löscht. Träger: finance-ledger `obsidian/state/filterState.ts` und
 *  docs-mirror `obsidian/device-state.ts` (beide gleich). */
export function deviceJson<T>(fallback: T | (() => T), parse: (json: unknown) => T | undefined): DeviceValueSpec<T> {
  return {
    fallback,
    parse: (raw) => {
      if (typeof raw !== "string") return undefined;
      try { return parse(JSON.parse(raw) as unknown); } catch { return undefined; }
    },
    store: (value) => (value === null || value === undefined ? null : JSON.stringify(value)),
  };
}

const kurz = (raw: unknown): string => {
  let s: string;
  try { s = JSON.stringify(raw) ?? String(raw); } catch { s = String(raw); }
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
};
const gleich = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

/** Gerätelokaler Speicher für `pluginId`; siehe den Kopf des Moduls. */
export function createDeviceStore(app: DeviceStorageApp, pluginId: string, options: DeviceStoreOptions = {}): DeviceStore {
  if (pluginId.trim() === "") throw new Error("createDeviceStore: pluginId ist leer");
  const separator = options.separator ?? "-";
  const findings: DeviceFinding[] = [];
  const gemeldet = new Map<string, string>();
  const keys = new Set<string>();
  const key = (name: string): string => {
    if (name === "") throw new Error("createDeviceStore: name ist leer");
    return `${pluginId}${separator}${name}`;
  };
  const melde = (f: DeviceFinding, einmal: string | null): void => {
    if (einmal !== null) {
      if (gemeldet.get(f.key) === einmal) return;
      gemeldet.set(f.key, einmal);
    }
    findings.push(f);
    options.onFinding?.(f);
  };
  const schreibe = (k: string, raw: unknown): DeviceWriteResult => {
    try {
      app.saveLocalStorage(k, raw);
    } catch (e) {
      const message = `${k}: Schreiben fehlgeschlagen (${errorMessage(e)})`;
      melde({ key: k, kind: "write-failed", message }, null);
      return { ok: false, error: "write-failed", message };
    }
    let zurueck: unknown;
    try { zurueck = app.loadLocalStorage(k); } catch (e) { zurueck = new Error(errorMessage(e)); }
    const erwartet = raw === undefined ? null : raw;
    if (!gleich(zurueck ?? null, erwartet)) {
      const message = `${k}: geschrieben ${kurz(erwartet)}, zurückgelesen ${kurz(zurueck)} (ein falscher Wert wie false, 0 oder "" wird von Obsidian nicht gespeichert)`;
      melde({ key: k, kind: "not-kept", message }, null);
      return { ok: false, error: "not-kept", message };
    }
    gemeldet.delete(k);
    return { ok: true };
  };

  return {
    key,
    value<T>(name: string, spec: DeviceValueSpec<T>): DeviceValue<T> {
      const k = key(name);
      keys.add(k);
      const vorgabe = (): T => (typeof spec.fallback === "function" ? (spec.fallback as () => T)() : spec.fallback);
      const roh = (v: T): unknown => (spec.store ? spec.store(v) : v);
      const read = (): DeviceRead<T> => {
        let raw: unknown;
        try {
          raw = app.loadLocalStorage(k);
        } catch (e) {
          const message = `${k}: Lesen fehlgeschlagen (${errorMessage(e)})`;
          melde({ key: k, kind: "read-failed", message }, `read-failed:${message}`);
          return { state: "read-failed", value: vorgabe(), message };
        }
        if (raw === null || raw === undefined) {
          const value = vorgabe();
          if (spec.persistFallback === true) schreibe(k, roh(value));
          return { state: "absent", value };
        }
        const value = spec.parse(raw);
        if (value !== undefined) return { state: "stored", value };
        melde({ key: k, kind: "invalid", message: `${k}: gespeicherter Wert ${kurz(raw)} ist ungültig, es gilt die Vorgabe`, raw }, `invalid:${kurz(raw)}`);
        const ersatz = vorgabe();
        if (spec.persistFallback === true) schreibe(k, roh(ersatz));
        return { state: "invalid", value: ersatz, raw };
      };
      return {
        key: k,
        get: () => read().value,
        read,
        set: (v) => {
          let raw: unknown;
          // `store` kann werfen (JSON: Zyklus, BigInt); auch das ist ein Ergebnis, kein Wurf.
          try { raw = roh(v); } catch (e) {
            const message = `${k}: Wert nicht speicherbar (${errorMessage(e)})`;
            melde({ key: k, kind: "write-failed", message }, null);
            return { ok: false, error: "write-failed", message };
          }
          return schreibe(k, raw);
        },
        clear: () => schreibe(k, null),
      };
    },
    clear(): DeviceWriteResult {
      let erstes: DeviceWriteResult = { ok: true };
      for (const k of keys) {
        const r = schreibe(k, null);
        if (!r.ok && erstes.ok) erstes = r;
      }
      return erstes;
    },
    findings: () => findings,
  };
}
