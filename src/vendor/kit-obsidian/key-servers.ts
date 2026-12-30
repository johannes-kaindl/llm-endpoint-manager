// vendored from obsidian-kit@0.172.0, src/obsidian/key-servers.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// obsidian-kit/src/obsidian/key-servers.ts
//
// Für welche Server ein Endpunkt-Schlüssel auf DIESEM Gerät gilt (Welle 50). Ein Eintrag der Endpunkt-Liste trägt Adresse und Schlüssel; die Adresse lässt sich ändern und wandert mit `data.json` zwischen den Geräten, der
// Schlüssel liegt im Schlüsselbund des Geräts. Dieser Vermerk hält beide zusammen.
//
// **Regel.** Ein Schlüssel gilt für die Orte (Schema, Host, Port), für die er hier eingegeben oder ausdrücklich freigegeben wurde. Ein anderer Pfad ist derselbe Ort, `http` statt `https` nicht. Der frühere Ort bleibt vermerkt:
// Er hat den Schlüssel schon, und wer einen Tippfehler zurücknimmt, muss nichts neu eingeben. Ein neuer Schlüssel gilt nur für den Ort, der gerade im Eintrag steht.
//
// **Bestand.** Ein Schlüssel ohne Vermerk (erster Start mit dieser Fassung) gilt für die Adresse, die dann dasteht. Deshalb beim Laden `adopt` rufen, bevor jemand sie ändern kann.
//
// Grenzen: Der Vermerk liegt im Gerätespeicher; nimmt der nichts an, gilt er bis zum Beenden. Ein Schlüssel, der noch im Klartext in der Liste steht, bekommt seinen erst, wenn jemand hier die Adresse ändert
// (unter der `id` der Zeile): Er wandert mit `data.json`, ein anderes Gerät ändert Adresse und Schlüssel also zusammen.
import { endpointOrigin } from "../kit/endpoint-origin";
import { isRecord } from "../kit/is-record";
import { createDeviceStore, deviceJson, type DeviceStorageApp } from "./device-store";

interface KeyedRow { url: string; secretId?: string }

export interface KeyServers {
  /** Beim Laden, mit der ganzen Liste: Jeder Schlüssel ohne Vermerk gilt ab jetzt für die Orte seiner Zeilen. */
  adopt(rows: readonly KeyedRow[]): void;
  /** Der Ort, für den der Schlüssel dieser Zeile hier liegt, wenn er NICHT an ihre Adresse darf; sonst `null`. Ein Schlüssel ohne Vermerk darf. */
  heldFor(row: KeyedRow): string | null;
  /** Der Schlüssel wurde gerade für diese Adresse eingegeben. */
  entered(secretId: string, url: string): void;
  /** Die Person gibt den vorhandenen Schlüssel auch für diese Adresse frei. */
  allow(secretId: string, url: string): void;
  /** Der Schlüssel ist gelöscht. */
  forget(secretId: string): void;
}

type Known = Record<string, string[]>;

function parseKnown(json: unknown): Known | undefined {
  if (!isRecord(json)) return undefined;
  const out: Known = {};
  for (const [secretId, servers] of Object.entries(json)) {
    const valid = Array.isArray(servers) ? servers.filter((s): s is string => typeof s === "string" && s !== "") : [];
    if (valid.length > 0) out[secretId] = valid;
  }
  return out;
}

/** Was der Gerätespeicher nicht angenommen hat, je App und Plugin bis zum Beenden. */
const unsaved = new WeakMap<object, Map<string, Known>>();

export function keyServers(app: DeviceStorageApp, pluginId: string): KeyServers {
  const value = createDeviceStore(app, pluginId).value<Known>("key-servers", deviceJson<Known>({}, parseKnown));
  const load = (): Known => unsaved.get(app)?.get(pluginId) ?? value.get();
  const save = (known: Known): void => {
    if (value.set(known).ok) { unsaved.get(app)?.delete(pluginId); return; }
    const mine = unsaved.get(app) ?? new Map<string, Known>();
    mine.set(pluginId, known);
    unsaved.set(app, mine);
    // Ein alter Stand im Gerätespeicher bleibt stehen: Nach dem nächsten Start fragt er eher einmal zu viel. Ohne ihn gälte der Schlüssel für jede Adresse, die dann dasteht.
  };
  const put = (secretId: string, servers: readonly string[]): void => { save({ ...load(), [secretId]: [...new Set(servers)] }); };

  return {
    adopt(rows) {
      const known = load();
      const fresh: Known = {};
      for (const row of rows) {
        const server = endpointOrigin(row.url);
        if (row.secretId === undefined || row.secretId === "" || server === null || known[row.secretId] !== undefined) continue;
        fresh[row.secretId] = [...new Set([...(fresh[row.secretId] ?? []), server])];
      }
      if (Object.keys(fresh).length > 0) save({ ...known, ...fresh });
    },
    heldFor(row) {
      const servers = row.secretId === undefined ? undefined : load()[row.secretId];
      if (servers === undefined) return null;
      const server = endpointOrigin(row.url);
      return server !== null && servers.includes(server) ? null : servers[servers.length - 1] ?? null;
    },
    entered(secretId, url) {
      const server = endpointOrigin(url);
      if (server === null) { this.forget(secretId); return; }
      put(secretId, [server]);
    },
    allow(secretId, url) {
      const server = endpointOrigin(url);
      if (server !== null) put(secretId, [...(load()[secretId] ?? []).filter((s) => s !== server), server]);
    },
    forget(secretId) {
      const { [secretId]: gone, ...rest } = load();
      if (gone !== undefined) save(rest);
    },
  };
}
