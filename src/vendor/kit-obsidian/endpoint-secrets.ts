// vendored from obsidian-kit@0.173.0, src/obsidian/endpoint-secrets.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Schlüsselbund für die LOKALE Endpunkt-Liste eines Plugins ohne Endpoint-Manager.
 *
 *  Die Liste persistiert `secretId` statt `apiKey`; der Schlüssel lebt im Obsidian-Schlüsselbund
 *  (`app.secretStorage`). `apiKey` bleibt ein In-Memory-Feld, das erst `hydrateLocalEndpoints`
 *  füllt — damit `authHeaders` den Schlüssel sieht, ohne dass er je in `data.json` landet.
 *
 *  Namensraum: jeder Schlüssel einer Zeile heißt `<pluginId>-ep-<uuid>`. Eine `secretId`, die in
 *  `data.json` steht (und über Vault-Sync von außen kommen kann), wird nur gelesen oder
 *  geschrieben, wenn sie in diesem Namensraum liegt — sonst könnte eine präparierte Zeile das
 *  Geheimnis eines anderen Plugins als Bearer an eine fremde URL schicken.
 *
 *  Der Namensraum gilt je Plugin, nicht je Liste. Wer zwei Listen führt, gibt jedem Weg dieses Moduls, der den Schlüsselbund
 *  schreibt oder löscht, die jeweils andere als `other` mit, damit eine kopierte oder präparierte Zeile den Schlüssel der
 *  Nachbarliste weder überschreibt noch löscht.
 *
 *  Ein Schlüssel gilt für den Server, für den er auf diesem Gerät eingegeben wurde (`key-servers`): Zeigt die Adresse der Zeile
 *  auf einen anderen, liefert `hydrateLocalEndpoints` die Zeile ohne Schlüssel, bis er neu eingegeben oder freigegeben ist. */
import type { App } from "obsidian";
import { secretIdFor, type SecretStore } from "../kit/secrets";
import { errorMessage } from "../kit/error-message";
import { isRecord } from "../kit/is-record";
import { obsidianSecretStore, secretStorageAvailable } from "./secrets";
import { keyServers } from "./key-servers";
import { ensureEndpointIds, hydrateEndpointSecrets, migrateEndpointSecrets, type EndpointConfig } from "../kit/endpoint_config";
import type { EndpointSecretHook } from "../kit/endpoint-secret-hook";

/** Präfix aller Zeilen-Schlüssel dieses Plugins (ohne abschließenden Bindestrich). */
export function endpointSecretPrefix(pluginId: string): string {
  return secretIdFor(pluginId, "ep");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Im Namensraum liegt nur `<pluginId>-ep-<uuid>`: das Kit vergibt die Zeilen-Id selbst als UUID.
 *  Ein bloßes Präfix reichte nicht — ein anderes Plugin namens `<pluginId>-ep-x` hätte Schlüssel
 *  im Präfix dieses Plugins. */
function inScope(pluginId: string, id: string): boolean {
  const prefix = `${endpointSecretPrefix(pluginId)}-`;
  return id.startsWith(prefix) && UUID.test(id.slice(prefix.length));
}

/** Store, der nur Schlüssel im Namensraum des Plugins sieht. Außerhalb: `get`/`has` leer,
 *  `delete` ohne Wirkung, `set` wirft. */
export function scopedSecretStore(store: SecretStore, pluginId: string): SecretStore {
  return {
    get: (id) => (inScope(pluginId, id) ? store.get(id) : null),
    has: (id) => inScope(pluginId, id) && store.has(id),
    set: (id, value) => {
      if (!inScope(pluginId, id)) throw new Error(`secretId außerhalb des Namensraums: ${id}`);
      store.set(id, value);
    },
    delete: (id) => { if (inScope(pluginId, id)) store.delete(id); },
  };
}

const newId = (): string => crypto.randomUUID();

/** Zeilen-Ids, die keine UUID sind (von Hand geschrieben, aus einem anderen Stand), tragen
 *  keinen gültigen Schlüsselnamen: sie werden verworfen und beim Setzen/Migrieren neu vergeben. */
function dropForeignIds<T extends EndpointConfig>(list: T[]): T[] {
  return list.map((e) => {
    if (!e.id || UUID.test(e.id)) return e;
    const { id: _drop, ...rest } = e;
    return rest as T;
  });
}

export interface LocalEndpointSecretsOptions<T extends EndpointConfig> {
  app: App;
  pluginId: string;
  /** Die aktuelle Liste des Plugins (dieselbe, die `buildEndpointList` über `get` bekommt). */
  getList(): T[];
  /** Übernimmt die geänderte Liste in die Settings; gespeichert wird danach von der Liste. */
  setList(eps: T[]): void;
  /** Die übrigen Endpunkt-Listen desselben Plugins. Einen Eintrag, den dort (oder in einer anderen Zeile dieser Liste) eine
   *  `secretId` belegt, überschreibt `set` nicht (die Zeile bekommt eine neue `id`), und `clear`/`release` löschen ihn nicht. */
  other?(): readonly EndpointConfig[];
}

/** Default-Hook für `buildEndpointList`: Schlüssel über `app.secretStorage`, Liste trägt nur
 *  `id` und `secretId`. Ein noch nicht migrierter Klartext-`apiKey` zählt für `has` als
 *  gespeichert und wird von `clear` entfernt. */
export function localEndpointSecrets<T extends EndpointConfig = EndpointConfig>(
  o: LocalEndpointSecretsOptions<T>,
): EndpointSecretHook<T> {
  const available = secretStorageAvailable(o.app);
  const store = available ? scopedSecretStore(obsidianSecretStore(o.app), o.pluginId) : null;
  const servers = keyServers(o.app, o.pluginId);
  const prefix = endpointSecretPrefix(o.pluginId);
  const inOtherList = (secretId: string): boolean => (o.other?.() ?? []).some((e) => e.secretId === secretId);
  const inOtherRow = (list: readonly T[], index: number, secretId: string): boolean =>
    list.some((e, i) => i !== index && e.secretId === secretId) || inOtherList(secretId);

  return {
    available,
    has(cfg) {
      if (cfg.apiKey?.trim()) return true;
      return !!(store && cfg.secretId && store.has(cfg.secretId));
    },
    heldFor(cfg) {
      if (!cfg.apiKey?.trim() && !(store && cfg.secretId && store.has(cfg.secretId))) return null;
      servers.adopt(rowsWithKeys(o.app, o.pluginId, [...o.getList(), ...(o.other?.() ?? [])]));
      return servers.heldFor(keyed(cfg));
    },
    allowHere(cfg) {
      const { secretId } = keyed(cfg);
      if (secretId) servers.allow(secretId, cfg.url);
    },
    keepKey(was, now) {
      const id = was.id || newId();
      servers.adopt([{ url: was.url, secretId: id }]);
      return { ...now, id };
    },
    // Promise-Executor statt `async`: ein werfender Schlüsselbund (`set` liest zurück und wirft)
    // wird so zur Ablehnung, die `buildEndpointList` per `.catch` meldet, nicht zur Ausnahme.
    set: (_cfg, index, value) => new Promise<void>((resolve) => {
      if (!store) { resolve(); return; }
      const before = o.getList()[index]?.id;
      const list = ensureEndpointIds(dropForeignIds(o.getList()), newId) as T[];
      const e = list[index];
      if (!e?.id) { resolve(); return; }
      let id = e.id;
      let secretId = e.secretId && inScope(o.pluginId, e.secretId) ? e.secretId : secretIdFor(prefix, id);
      if (inOtherRow(list, index, secretId)) { id = newId(); secretId = secretIdFor(prefix, id); }
      store.set(secretId, value);
      servers.entered(secretId, e.url);
      if (before) servers.forget(before);
      const { apiKey: _drop, ...rest } = e;
      list[index] = { ...rest, id, secretId } as T;
      o.setList(list);
      resolve();
    }),
    clear: (_cfg, index) => new Promise<void>((resolve) => {
      const list = [...o.getList()];
      const e = list[index];
      if (e) {
        if (store && e.secretId && !inOtherRow(list, index, e.secretId)) { store.delete(e.secretId); servers.forget(e.secretId); }
        if (e.id) servers.forget(e.id);
        const { apiKey: _a, secretId: _s, ...rest } = e;
        list[index] = rest as T;
        o.setList(list);
      }
      resolve();
    }),
    // Gerufen, solange die Zeile noch in der Liste steht: erst ein ZWEITER Treffer ist eine fremde Zeile.
    release(cfg) {
      const id = cfg.secretId;
      if (!store || !id) return;
      if (o.getList().filter((e) => e.secretId === id).length > 1 || inOtherList(id)) return;
      store.delete(id);
      servers.forget(id);
    },
  };
}

/** Woran der Vermerk einer Zeile hängt (`key-servers`): am Schlüsselbund-Eintrag, bei einem Schlüssel im Klartext an der Zeile selbst. */
function keyed(row: EndpointConfig): { url: string; secretId?: string } {
  const key = row.apiKey?.trim() ? row.id : row.secretId;
  return { url: row.url, ...(key ? { secretId: key } : {}) };
}

/** Die Zeilen, wie der Vermerk sie beim Laden sehen soll. Eine Zeile ohne `secretId` (ein anderes Gerät hat seinen Schlüssel entfernt, bevor es hier einen Vermerk gab) zählt mit dem Eintrag, den dieses Gerät unter ihrer `id` hält:
 *  Kommt die Kennung mit einer neuen Adresse zurück, gilt der alte Schlüssel dafür nicht von selbst. */
function rowsWithKeys(app: App, pluginId: string, rows: readonly EndpointConfig[]): { url: string; secretId?: string }[] {
  const store = secretStorageAvailable(app) ? obsidianSecretStore(app) : null;
  return rows.map((row) => {
    if (row.secretId || !row.id || row.apiKey?.trim() || !store) return row;
    const secretId = secretIdFor(endpointSecretPrefix(pluginId), row.id);
    try { return store.has(secretId) ? { url: row.url, secretId } : row; } catch { return row; }
  });
}

/** Zwei Zeilen, die auf denselben Schlüsselbund-Eintrag zielen (doppelte `id`, kopierte `secretId`), überschrieben sich beim
 *  Migrieren: der zweite Schlüssel ersetzte den ersten, dessen Klartext schon weg war. Eine Zeile mit Klartext, deren Ziel belegt
 *  ist, bekommt deshalb eine neue `id`. Belegt ist zuerst jeder Eintrag einer Zeile OHNE Klartext (ihr Schlüssel liegt nur dort),
 *  dann in Listenreihenfolge der jeder früheren Zeile mit Klartext. Eine `secretId` außerhalb des Namensraums verliert eine Zeile
 *  mit Klartext: code-kit übernähme jede mit passendem Präfix, der Store wiese sie ab, und der Klartext bliebe für immer stehen. */
function separateSharedSecrets<T extends EndpointConfig>(pluginId: string, list: T[], other: readonly EndpointConfig[]): T[] {
  const prefix = endpointSecretPrefix(pluginId);
  const claimed = new Set([...list, ...other].filter((e) => !e.apiKey?.trim()).map((e) => e.secretId));
  return list.map((row) => {
    if (!row.apiKey?.trim()) return row;
    let e = row;
    if (e.secretId && !inScope(pluginId, e.secretId)) {
      const { secretId: _unusable, ...rest } = e;
      e = rest as T;
    }
    const target = e.secretId || (e.id ? secretIdFor(prefix, e.id) : undefined);
    if (target === undefined) return e;
    if (!claimed.has(target)) { claimed.add(target); return e; }
    const { secretId: _drop, ...rest } = e;
    return { ...rest, id: newId() } as T;
  });
}

/** Verschiebt Klartext-Schlüssel der lokalen Liste in den Schlüsselbund. Ohne Schlüsselbund
 *  bleibt alles, wie es ist — es wird nie ein Schlüssel verworfen, der nicht gespeichert wurde.
 *  `other`: die übrigen Listen desselben Plugins; deren Schlüsselbund-Einträge gelten als belegt. */
export function migrateLocalEndpoints<T extends EndpointConfig>(
  app: App, pluginId: string, list: T[], opts: { other?: readonly EndpointConfig[] } = {},
): { list: T[]; changed: boolean } {
  if (!secretStorageAvailable(app)) return { list, changed: false };
  const store = scopedSecretStore(obsidianSecretStore(app), pluginId);
  const rows = separateSharedSecrets(pluginId, dropForeignIds(list), opts.other ?? []);
  const moved = migrateEndpointSecrets(rows, store, endpointSecretPrefix(pluginId), newId) as { list: T[]; changed: boolean };
  const servers = keyServers(app, pluginId);
  // Ein Klartext-Schlüssel stand neben der Adresse, für die er gilt, außer sie wurde seither geändert (`keepKey`); ein früherer Vermerk unter derselben Kennung gehörte einem anderen Schlüssel.
  // Aus `list`, nicht aus `rows`: Dort kann die `id`, an der der Vermerk hängt, schon ersetzt sein.
  moved.list.forEach((e, i) => {
    const from = list[i];
    if (!from?.apiKey?.trim() || e.apiKey || !e.secretId) return;
    servers.entered(e.secretId, servers.heldFor(keyed(from)) ?? e.url);
    if (from.id) servers.forget(from.id);
  });
  servers.adopt(rowsWithKeys(app, pluginId, [...moved.list, ...(opts.other ?? [])]));
  return moved;
}

/** Beim Laden, mit der ganzen Liste: Vorhandene Schlüssel gelten für die Server, die jetzt in ihren Zeilen stehen (`key-servers`). Ändert ein anderes Gerät danach eine Adresse, fragt die Zeile hier nach.
 *  Alle Wege dieses Moduls, die eine Liste laden, rufen das selbst. */
export function rememberKeyServers(app: App, pluginId: string, list: readonly EndpointConfig[], other: readonly EndpointConfig[] = []): void {
  if (secretStorageAvailable(app)) keyServers(app, pluginId).adopt(rowsWithKeys(app, pluginId, [...list, ...other]));
}

/** Nur die Migration, ohne Hydrierung: für den Fall, dass die lokale Liste ruht (Endpoint-Manager aktiv, `managerOnly`) oder
 *  beim Laden niemand sie auflöst. Liest die Liste über `list`, speichert die bereinigte über `persist` — nur wenn sich ein
 *  Schlüssel bewegt hat. Wirft nie: scheitert Lesen oder Speichern, bleibt der Klartext in `data.json`, die Konsole nennt es,
 *  und der nächste Start versucht es erneut. `createLlmConnection` ruft das selbst; ein Plugin ohne die Verbindung ruft es am
 *  Ende seines `onload`. */
export function migrateStoredEndpoints<T extends EndpointConfig>(o: {
  app: App; pluginId: string; list(): T[]; persist(list: T[]): void | Promise<void>; other?(): readonly EndpointConfig[];
}): void {
  const warn = (e: unknown): void => {
    console.warn(`${o.pluginId}: could not move endpoint API keys out of data.json, trying again later: ${errorMessage(e)}`);
  };
  try {
    const list = o.list();
    if (!list.some((e) => e.apiKey?.trim())) { rememberKeyServers(o.app, o.pluginId, list, o.other?.()); return; }
    const m = migrateLocalEndpoints(o.app, o.pluginId, list, { other: o.other?.() ?? [] });
    if (m.changed) void Promise.resolve(o.persist(m.list)).catch(warn);
  } catch (e) {
    warn(e);
  }
}

/** Wie {@link migrateStoredEndpoints}, aber auf den Zeilen, wie sie in `data.json` stehen, vor jeder Prüfung: für den Fall, dass beim Laden Zeilen verworfen werden und das
 *  Speichern der geprüften Liste sie aus `data.json` entfernte. Angefasst wird nur ein Objekt mit nicht leerem String-`apiKey` und einer `id`, die ein Text ist oder fehlt (eine
 *  fehlende oder fremde bekommt wie bei {@link migrateLocalEndpoints} eine neue); es verliert `apiKey` und bekommt `id` und `secretId`. Jede andere Zeile, auch eine ungültige,
 *  geht als dasselbe Objekt an `persist`. Ohne Schlüsselbund, der den Wert nachweislich zurückgibt, bleibt die Zeile. Wirft nie.
 *
 *  Vor dem Prüfen der Einstellungen rufen und mit den zurückgegebenen `rows` weiterladen: wer danach den alten Stand speichert, schreibt den Klartext wieder hin. */
export function migrateRawEndpointKeys(o: {
  app: App; pluginId: string; rows: unknown[]; persist(rows: unknown[]): void | Promise<void>; other?: readonly EndpointConfig[];
}): { rows: unknown[]; changed: boolean } {
  const warn = (e: unknown): void => {
    console.warn(`${o.pluginId}: could not move endpoint API keys out of data.json, trying again later: ${errorMessage(e)}`);
  };
  const unchanged = { rows: o.rows, changed: false };
  let rows: unknown[];
  try {
    if (!Array.isArray(o.rows)) return unchanged;
    // Je Zeile ein Stellvertreter in derselben Reihenfolge, nur mit dem, was die Migration braucht. Auch eine Zeile ohne Klartext belegt ihren Schlüsselbund-Eintrag.
    const moving = new Set<number>();
    const stubs = o.rows.map((row, i): EndpointConfig => {
      if (!isRecord(row)) return { url: "" };
      const { apiKey, id, secretId } = row;
      const url = typeof row.url === "string" ? row.url : "";
      const claim = typeof secretId === "string" ? { secretId } : {};
      if (typeof apiKey !== "string" || !apiKey.trim() || !(id === undefined || id === null || typeof id === "string")) return { url, ...claim };
      moving.add(i);
      return { url, apiKey, ...(id ? { id } : {}), ...claim };
    });
    if (moving.size === 0) { rememberKeyServers(o.app, o.pluginId, stubs, o.other); return unchanged; }
    const moved = migrateLocalEndpoints(o.app, o.pluginId, stubs, { other: o.other ?? [] }).list;
    let changed = false;
    rows = o.rows.map((row, i) => {
      const stub = moved[i];
      if (!moving.has(i) || stub === undefined || stub.apiKey !== undefined || !stub.secretId) return row;
      changed = true;
      const { apiKey: _drop, ...rest } = row as Record<string, unknown>;
      return { ...rest, id: stub.id, secretId: stub.secretId };
    });
    if (!changed) return unchanged;
  } catch (e) {
    warn(e);
    return unchanged;
  }
  // Eigener Block: die Schlüssel liegen jetzt im Schlüsselbund, auch wenn das Speichern wirft.
  try {
    void Promise.resolve(o.persist(rows)).catch(warn);
  } catch (e) {
    warn(e);
  }
  return { rows, changed: true };
}

/** Kopien der Liste mit `apiKey` aus dem Schlüsselbund — für `authHeaders` und Clients. Liegt der Schlüssel einer Zeile hier für einen anderen Server, bleibt sie ohne. */
export function hydrateLocalEndpoints<T extends EndpointConfig>(app: App, pluginId: string, list: T[]): T[] {
  const servers = keyServers(app, pluginId);
  servers.adopt(rowsWithKeys(app, pluginId, list));
  const rows = secretStorageAvailable(app)
    ? hydrateEndpointSecrets(list, scopedSecretStore(obsidianSecretStore(app), pluginId), endpointSecretPrefix(pluginId)) as T[]
    : list.map((e) => ({ ...e }));
  return rows.map((row, i) => {
    const stored = list[i] ?? row;
    // Trägt die Zeile Klartext UND einen Schlüsselbund-Eintrag, gewinnt der Eintrag: Dann zählt auch dessen Vermerk.
    const key = row.apiKey === stored.apiKey ? keyed(stored) : { url: row.url, ...(row.secretId ? { secretId: row.secretId } : {}) };
    if (!row.apiKey || servers.heldFor(key) === null) return row;
    const { apiKey: _held, ...rest } = row;
    return rest as T;
  });
}

/** Ein Aufruf vor dem Auflösen: migriert (wer den Settings-Tab nie öffnet, migriert trotzdem),
 *  meldet die bereinigte Liste über `persist` zum Speichern und liefert hydrierte Kopien. */
export function prepareLocalEndpoints<T extends EndpointConfig>(o: {
  app: App; pluginId: string; list: T[]; persist?(list: T[]): void | Promise<void>; other?: readonly EndpointConfig[];
}): T[] {
  const m = migrateLocalEndpoints(o.app, o.pluginId, o.list, { other: o.other ?? [] });
  if (m.changed && o.persist) void Promise.resolve(o.persist(m.list)).catch(() => { /* Klartext ist weg, Schlüssel ist im Schlüsselbund; nächster Lauf speichert erneut */ });
  return hydrateLocalEndpoints(o.app, o.pluginId, m.list);
}
