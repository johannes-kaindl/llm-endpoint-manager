// vendored from obsidian-kit@0.173.0, src/obsidian/external-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * `data.json` von außen und von innen (Welle 47, erweitert Welle 50): neu einlesen, wenn die Datei von außen geschrieben wurde (Obsidian Sync vom anderen Gerät), nichts überschreiben, was sich
 * nicht lesen ließ, und sagen, wenn ein Speichern verloren ging.
 *
 * Aufruf in `onload`, **vor** dem ersten `loadData`: Obsidian merkt sich die Änderungszeit der Datei nur, wenn `onExternalSettingsChange`
 * dann schon am Plugin hängt, sonst gälte bis zum ersten eigenen Speichern auch eine ältere Datei als Änderung. Danach `await external.start(() => app.load())`: **alles, was die Einstellungen braucht oder etwas anmeldet, gehört in
 * `start`**. Das Aufräumen meldet `external.onUnload(() => app.unload())` an, nicht `plugin.register`: sonst räumt das Entladen eine App ab, die nie lief.
 *
 * **Drei Zustände beim Laden** (Obsidian 1.16.2, `readJson`): ein Objekt; `null`, wenn die Datei fehlt; `undefined`, ohne zu werfen, wenn sie sich nicht lesen oder nicht parsen lässt (halb geschrieben, leer,
 * Konfliktmarken von Git). Ein Array, Text oder eine Zahl zählt wie `undefined`: jedes Plugin macht daraus Vorgaben.
 * - Objekt, `null`: wie immer. Eine fehlende Datei ist ein neuer Anfang, das erste Speichern legt sie an.
 * - **Nicht lesbar: die App startet nicht.** Mit Vorgaben zu laufen und nur nicht zu speichern genügt nicht: Vorgaben benennen um, löschen Aufzeichnungen, senden an einen anderen Endpunkt und schreiben Klartext, wo
 *   Pseudonymisieren verlangt war. `loadData` antwortet deshalb erst, wenn es eine Antwort gibt; `start` kehrt sofort zurück, denn Obsidian lädt die Plugins nacheinander und wartet auf jedes `onload`. Kurz darauf wird noch einmal
 *   gelesen (Sync schreibt vielleicht gerade), dann kommt ein bleibender Hinweis, dazu der Befehl „Einstellungsdatei prüfen“, der ihn wieder zeigt. Die App startet, sobald eine lesbare Fassung ankommt (gemeldet oder beim Nachsehen alle fünf
 *   Sekunden), die Datei weg ist oder der Nutzer neu beginnt; dabei wird die beschädigte Datei in `data-unreadable-<Prüfsumme>.json` umbenannt und bleibt im Plugin-Ordner. Bis dahin fehlen Befehle, Ansichten, Einstellungs-Tab und Plugin-API;
 *   Ansichten baut Obsidian nach, wenn ihr Typ angemeldet wird. Nachbarn erkennen das Warten an `pluginWaits` (`plugin-api`), auch schon während des ersten Lesens; wo ein Nachbar das Fehlen der API als „gibt es nicht“ läse, steht `waitingApi`.
 * - **Was ein Neubeginn kostet, sagt die App vorher:** `startOver` in den Optionen, ein bis drei Sätze in beiden Sprachen, stehen im Hinweis vor dem Knopf. Tun ihre Vorgaben von selbst etwas Unwiderrufliches (umbenennen, löschen,
 *   aufzeichnen, senden), fragt sie im Start `startedOver(plugin)`, setzt vorsichtige Werte und speichert sie. So hält es `filename-sanitizer`, `llm-lab` und `ghostline`; `tests/apps/settings-file-contract.test.ts` verlangt je App den Satz oder einen Platz in
 *   der Liste der Apps, bei denen nur Einstellungen verloren gehen.
 * - „Fehlt“ gilt nur, wenn der Plugin-Ordner sich auflisten lässt und die Datei nicht nennt, nie wegen einer Fehlermeldung allein: ist ein Netzlaufwerk ganz weg, fehlt jede Datei. Scheitert nur das Auflisten, zählt, ob sich `manifest.json` lesen lässt.
 *   Grenze: ist `data.json` selbst ein Verweis, dessen Ziel gerade fehlt, sieht das aus wie „fehlt“. Das erste Speichern scheitert dann und wird gemeldet, und kommt das Ziel zurück, gilt, was dort steht.
 * - **Kommt während des Starts eine Fassung von außen an** (neues Gerät, der erste Abgleich läuft), gilt sie: was die App im Start von sich aus speichert (ein Salz, eine Umstellung), geht weder über einen Stand, den sie noch nicht kennt, noch über
 *   eine Datei, die da und nicht lesbar ist. Es entfällt, und nach dem Start liest das Modul neu; gibt es dann gar keine Datei, holt es das Speichern nach. Nicht erfasst: sie kommt erst an, während das Modul sein eigenes Speichern prüft.
 * - **Startete die App ohne Datei, und dann kommt eine unlesbare an** (neues Gerät), geht auch eine Eingabe der Person nicht darüber: der Stand hier besteht aus Vorgaben, und der Abgleich trüge ihn zum anderen Gerät. Ein Hinweis sagt es, sein Knopf
 *   legt die beschädigte Datei beiseite und speichert den Stand von hier. Ist sie nur gesperrt, wartet die Eingabe, und nach anderthalb Minuten sagt es ein Hinweis. Kommt die ganze Fassung an, gilt sie. Das gilt, bis hier eine lesbare Fassung von außen gilt oder Obsidian neu startet.
 * - **Scheitert der Start, nachdem die Einstellungen gelesen sind**, läuft die App halb, und einen Stand von außen bekommt sie nicht mehr. Eingaben werden trotzdem gespeichert, auch über eine Fassung, die inzwischen vom anderen Gerät kam.
 * - Wird die Datei erst im Betrieb unlesbar, gilt der Stand im Speicher: er stammt aus einer lesbaren Fassung. Das Modul liest selbst nach, in wachsenden Abständen bis rund drei Minuten, denn Obsidian meldet eine Fassung nur einmal. Ist der
 *   Inhalt beschädigt, heilt ihn das nächste Speichern; es wartet vorher kurz und liest noch einmal: kam inzwischen eine lesbare Fassung an, gilt sie, und das Speichern entfällt. Ist die Datei nur gesperrt, wartet das Speichern nicht.
 *
 * **Speichern.** `saveData` wirft bei einem Schreibfehler nie (`writeJson` fängt ihn, `writePluginData` verwirft das `false`). Nach dem letzten Speichern einer Folge liest das Modul zurück. Steht dort nicht, was geschrieben wurde,
 * liest es nach einer Sekunde noch einmal und wiederholt das Speichern (eine Datei, die ein Virenscanner oder ein Abgleich kurz hält) und sagt es dann dem Nutzer. Lässt sich die Datei gar nicht lesen, ist das Speichern nicht verloren, nur
 * ungeprüft: rund eine Minute lang wieder lesen, nie auf Verdacht zweimal schreiben. Wer vor einem unwiderruflichen Schritt wissen muss, ob gespeichert ist, nimmt `saveDataChecked`.
 *
 * **Zwei Geräte.** Es gilt die jüngere Eingabe. Dafür trägt ein nachgeholtes Speichern die Uhrzeit der Eingabe, nicht die des Nachholens, und ein Stand, der einem eigenen älteren gleicht, gilt als fremder, wenn die Datei jünger ist als das letzte
 * eigene Speichern. Ersetzt ein Stand von außen eine Eingabe, die noch nicht nachweislich in der Datei stand, sagt es ein Hinweis. Grenzen: Führt Obsidian Sync `data.json` gerade zusammen, geht eine Eingabe aus demselben Augenblick verloren,
 * meist ohne Hinweis (Sync liest die Datei, führt zusammen und schreibt sie danach ganz); Obsidian meldet keine Fassung mit älterer Änderungszeit; und beim allerersten Lesen vergleicht das Modul
 * die Zeiten nicht (zwei Fragen mehr je Plugin und Start), eine Fassung, die genau in diesem Augenblick ankommt, gilt dann erst nach der nächsten Meldung oder dem nächsten Start. Geht die Uhr eines Laufwerks vor, oder rundet es Änderungszeiten
 * auf, kann ein eigener älterer Stand als jüngerer fremder gelten.
 *
 * Eigene Schreibvorgänge verfolgt das Modul (`saveData` wird umhüllt): solange einer läuft, liest es nicht, und beginnt einer während des Lesens, liest es danach neu.
 *
 * Das Modul liest selbst (`plugin.loadData()`). `apply` bekommt nur ein Objekt. Ein leeres Objekt ändert nichts, solange der Stand im Speicher nicht leer ist (sonst gälten überall die Vorgaben). `apply` prüft den Inhalt, tauscht den Stand und
 * **muss einen offenen Einstellungs-Tab neu zeichnen**: seine Zeilen und Felder zeigen sonst den alten Stand (`endpoint-list` verwirft dann die erste Eingabe und zeichnet selbst neu).
 * Grenze: Wer in diesem Augenblick in einem Feld tippt, verliert dort Fokus und angefangene Eingabe. Das trifft auch ein nachgeholtes Speichern, wenn das Lesen länger als etwa 50 ms dauert; über die öffentliche API ist es nicht zu verhindern (an Attrappen gemessen, nicht am Telefon).
 * `current` liefert den Stand im Speicher (JSON-fähig). Ändert er sich während des Lesens (ersetzt oder an Ort und Stelle, gespeichert oder nicht),
 * ist das Gelesene älter und verfällt.
 * Zwei Meldungen nacheinander laufen nie gleichzeitig: während eines Laufs gemeldete Änderungen ergeben genau einen weiteren. Eine Meldung während des Starts läuft danach einmal nach. Ein Fehler beim Lesen oder aus `apply` landet
 * ohne Inhalt in der Konsole.
 *
 * Origin: `apps/llm-endpoint-manager` (`mountLlmEndpointManager`) und `apps/mailstone`; die Trennung von „fehlt“ und „nicht lesbar“ und das Zurücklesen aus `apps/hackmanite` (führt beides selbst, weil es fremde Stände zusammenführt).
 */
import { normalizePath, Notice, Platform, type Plugin } from "obsidian";
import { errorMessage } from "../kit/error-message";
import { sha256HexUtf8 } from "../kit/sha256";
import { WAITS_FOR_SETTINGS } from "./plugin-api";
import { pluginDir } from "./plugin-dir";
import { noticeWithButton, settingsFileLang, settingsFileTexts } from "./settings-file-notices";

/** So lange darf ein Abgleich an einer unlesbaren Datei noch schreiben, bevor sie als beschädigt gilt. */
const RECHECK_MS = 1500;
/** Bis zum zweiten Versuch nach einem verlorenen Speichern. */
const RETRY_MS = 1000;
/** So oft wird nachgesehen, solange der Start wartet: eine Sperre endet ohne Meldung, und eine zurückgespielte Sicherung mit älterer Änderungszeit oder eine gelöschte Datei meldet Obsidian auch nicht. */
const LOOK_AGAIN_MS = 5000;
/** Ein Speichern, das länger als das gewartet hat, trägt die Uhrzeit der Eingabe statt der von jetzt. */
const LATE_MS = 500;
/** So viele Zeichen eigener Stände bleiben gemerkt, mindestens aber zwanzig Stände: bei gesperrter Datei tippt jemand in ein Textfeld, und jeder Buchstabe ist ein Speichern. */
const MINE_CHARS = 2_000_000;
/** So lange wartet `kept` auf die laufende Prüfung eines Speicherns. */
const KEPT_WAIT_MS = 5000;
const CHECK_COMMAND = "check-settings-file";
/** So lange bleibt der Hinweis auf ein verlorenes Speichern weg, nachdem er kam. */
const REMIND_MS = 300_000;

const isRecord = (data: unknown): data is Record<string, unknown> => typeof data === "object" && data !== null && !Array.isArray(data);
const isReadable = (data: unknown): data is Record<string, unknown> | null => data === null || isRecord(data);
const parse = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
const isEmpty = (data: Record<string, unknown>): boolean => Object.keys(data).length === 0;

/** Womit die App startet: mit einem Stand (`read`) oder ohne Datei (`missing`: Neuinstallation, neuer Vault, Neubeginn). Ist die Datei da, aber nicht lesbar, startet sie nicht. */
export type SettingsFile = "read" | "missing";
const withoutFile = new WeakSet<Plugin>();
const afterDamage = new WeakSet<Plugin>();

/** `missing` gilt, bis die App gestartet ist, auch über ihr erstes Speichern hinweg. Ohne `watchExternalSettings` immer `read`. */
export function settingsFile(plugin: Plugin): SettingsFile {
  return withoutFile.has(plugin) ? "missing" : "read";
}

/** Die App beginnt mit Vorgaben, obwohl es hier schon Einstellungen gab: die Datei war beschädigt, und die Person hat neu begonnen (oder sie gelöscht). Gilt bis zum Ende des Starts, zugleich ist `settingsFile` `missing`.
 *
 *  Für eine App, deren Vorgaben von selbst etwas tun, das sich nicht zurücknehmen lässt oder das die Person abgeschaltet haben kann: umbenennen, löschen, aufzeichnen, senden. Sie setzt dann vorsichtige Werte **und speichert sie**, sonst
 *  gälten beim nächsten Start und auf dem nächsten Gerät doch die Vorgaben. Was sie tut, steht in {@link ExternalSettingsOptions.startOver}. */
export function startedOver(plugin: Plugin): boolean {
  return afterDamage.has(plugin);
}

export interface ExternalSettings {
  /** Startet die App. Endet mit ihr, oder sofort, wenn `data.json` nicht lesbar ist: `run` läuft dann im Hintergrund weiter, sobald es eine Antwort gibt. */
  start(run: () => Promise<unknown>): Promise<void>;
  /** Aufräumen beim Entladen. Entfällt, solange die Einstellungen nicht gelesen sind: die App lief nie. Vor `start` gerufen läuft es nach allem, was die App selbst angemeldet hat. */
  onUnload(cleanup: () => void): void;
}

export interface ExternalSettingsOptions {
  /** Was unter `plugin.api` steht, bis die App ihre eigene Schnittstelle anlegt, und solange der Start wartet. Für eine Schnittstelle, deren Fehlen ein Abnehmer als „gibt es nicht“ liest und dann auf etwas ausweicht, das die Person
   *  nicht gewählt hat (ein alter Endpunkt, Klartext). Sie nennt nichts und meldet „nicht bereit“. Weil sie am Plugin selbst hängt, schützt sie auch Abnehmer mit einem älteren Kit, die `pluginWaits` nicht kennen. */
  waitingApi?: unknown;
  /** Was ein Neubeginn mit Standardwerten in dieser App kostet oder ändert, in ein bis drei Sätzen und beiden Sprachen; der Hinweis zeigt es vor dem Knopf. Kein `t(…)`: manche App kennt ihre Sprache erst nach dem Laden. Ohne Angabe gehen nur
   *  Einstellungen verloren. */
  startOver?: Record<"en" | "de", string>;
}

/** Was `saveDataChecked` vom Wächter braucht. */
export interface SettingsGate {
  /** Die App kennt ihre Einstellungen: ein Stand im Speicher ist keiner aus Vorgaben. */
  readonly answered: boolean;
  /** Liest, ohne dass die App es erfährt: im Start gilt eine Fassung von außen danach weiter als eine, die sie nicht kennt. */
  peek(): Promise<unknown>;
  /** Vor einem geprüften Speichern: was dort steht, und ob es ein Stand ist, den die App nicht kennt. Der gilt danach weiter als unbekannt, und die App bekommt ihn. */
  look(): Promise<{ text: string | undefined; foreign: boolean }>;
  /** Ein `saveData` in `run` prüft und wiederholt der Aufrufer selbst: das Modul schreibt es nicht später nach. */
  alone<T>(run: () => T): T;
  /** Wie oft die App bisher gespeichert hat; `kept` sagt, ob das seither Gespeicherte angekommen ist. */
  calls(): number;
  /** Trägt `data.json` das letzte Speichern? `kept`, wenn seit `since` keines kam oder die eigene Prüfung es bestätigt hat; sonst wird gelesen. `unknown`: die Datei ist gerade gesperrt, verloren ist damit nichts belegt. Wartet höchstens `KEPT_WAIT_MS`. */
  kept(since: number): Promise<"kept" | "lost" | "unknown">;
}
const gates = new WeakMap<object, SettingsGate>();
/** Nur für `save-checked`. `undefined`: das Plugin läuft ohne `watchExternalSettings`. */
export const settingsGate = (plugin: object): SettingsGate | undefined => gates.get(plugin);

export function watchExternalSettings(
  plugin: Plugin,
  current: () => unknown,
  apply: (data: Record<string, unknown>) => void | Promise<void>,
  options: ExternalSettingsOptions = {},
): ExternalSettings {
  let loaded = false;
  /** Das erste Lesen ist beantwortet: die App kennt ihre Einstellungen. Bis dahin speichert niemand, auch kein Nachbar-Plugin über `plugin.saveSettings()`: er schriebe Vorgaben. */
  let answered = false;
  /** In der Datei steht vielleicht eine Fassung, die die App nicht kennt: im Start kam eine an, ein Speichern entfiel davor, oder das letzte ging verloren. Bis das Einlesen sie wirklich gelesen hat, sieht jedes Speichern vorher nach. */
  let missed = false;
  /** Der Start ist gescheitert: die App läuft halb, `reload` kommt nie. */
  let crashed = false;
  /** Obsidian meldete eine Fassung, und sie ließ sich nicht lesen: bis das gelingt, sieht jedes Speichern vorher nach. */
  let unseen = false;
  /** Der Stand, den die App zuletzt aus der Datei übernommen hat, bis ein eigenes Speichern bestätigt ist: steht er noch dort, ist nichts Neues angekommen. */
  let taken: string | undefined;
  /** Ein Speichern, das entfiel, weil dort eine unlesbare Datei lag und der Stand hier aus Vorgaben stammt. Gibt es am Ende gar keine, wird es nachgeholt. */
  let skipped: { run: () => Promise<unknown>; early: boolean } | null = null;
  /** Der Hinweis dazu, wenn es eine Eingabe war, mit dem Knopf, der die beschädigte Datei beiseitelegt. */
  let asked: Notice | null = null;
  let gone = false;
  let running: Promise<void> | null = null;
  let again = false;
  let saving: Promise<unknown> | null = null;
  let saves = 0;
  /** Der zuletzt lesbare Inhalt als JSON, auch über einen Lesefehler hinweg; `undefined`, solange nichts gelesen ist. */
  let lastRead: string | undefined;
  /** Was dieses Gerät seit dem letzten bestätigten Stand selbst geschrieben hat, das Jüngste zuletzt, und wann das Schreiben fertig war (`Infinity`: noch nicht). */
  const mine = new Map<string, number>();
  /** Der Wortlaut des letzten eigenen Schreibens, bis er in der Datei gesehen ist. */
  let sent: string | undefined;
  /** Zur wartenden Eingabe ist der Hinweis „nicht gespeichert“ schon gekommen. */
  let toldWaiting = false;
  /** Der Start wartet auf eine lesbare Fassung: Zusage und Antwort darauf. */
  let waiting: { data: Promise<unknown>; answer: (data: Record<string, unknown> | null) => void; notice: Notice | null; api: PropertyDescriptor | undefined } | null = null;
  let started: Promise<void> = Promise.resolve();
  let release = (): void => undefined;
  const held = new Promise<void>((done) => { release = done; });
  let leave = (): void => undefined;
  const unloaded = new Promise<void>((done) => { leave = done; });
  /** Im Betrieb zuletzt nicht lesbar: der Stand im Speicher ist gut, die Datei nicht. */
  let torn = false;
  /** Ein Speichern, das auf das erneute Lesen wartet, und das Warten selbst. `early`: gerufen im Start, also von der App selbst (ein Salz, eine Umstellung), nicht von der Person. */
  let pending: { save: (exact?: boolean, when?: number) => Promise<unknown>; early: boolean; quiet: boolean } | null = null;
  let healing: Promise<void> | null = null;
  /** Beim Start gab es keine Datei: vor dem ersten Speichern wird nachgesehen, ob inzwischen eine ankam (neues Gerät, der erste Abgleich läuft). */
  let fresh = false;
  /** Beim Start gab es keine Datei, und seither galt keine von außen: der Stand hier besteht aus Vorgaben und den Eingaben seither. Er geht nie ungefragt über eine Datei, die von außen kam und nicht lesbar ist. */
  let bare = false;
  let alone = false;
  let closing = false;
  let listening = false;
  let toldAt = -Infinity;
  /** Das letzte Speichern ist noch nicht in der Datei gesehen worden. Übernimmt das Modul jetzt einen Stand von außen, ersetzt er die letzte Eingabe hier, und das sagt ein Hinweis. */
  let unconfirmed = false;
  /** Änderungszeit der zuletzt gelesenen Fassung, und wann hier zuletzt gespeichert wurde. */
  let readAt: number | undefined;
  let savedAt = Infinity;
  /** Die Änderungszeit, die beim letzten eigenen Speichern schon in der Datei stand: trägt sie danach noch dieselbe, hat niemand geschrieben, auch wenn die Uhr des anderen Geräts vorgeht. */
  let seenAt: number | undefined;
  /** Wie oft das erneute Einlesen nacheinander auf eine unlesbare Datei traf, und ob das nächste schon ansteht. */
  let unread = 0;
  let reading = false;
  /** Was nach einem Speichern noch läuft: Zurücklesen, Wiederholen, Heilen. */
  const work = new Set<Promise<unknown>>();
  /** Beendet ein laufendes Warten sofort. */
  const waits = new Set<() => void>();
  const timers = new Set<number>();

  /** Alle `saveData` der App und der Stand des letzten, als Text vom Zeitpunkt des Aufrufs. */
  let calls = 0;
  let lastCall: string | undefined;
  /** Bis zu welchem Aufruf die eigene Prüfung den Stand in der Datei gesehen hat. */
  let confirmed = 0;

  const host = plugin as unknown as Record<string, unknown>;
  /** Das `loadData` darunter, ohne Warten und ohne Wurf (`undefined`: nicht lesbar). */
  let read = (): Promise<unknown> => Promise.resolve(null);
  // Ein Proxy statt einer neuen Funktion: Eigenschaften des Originals (auch die eines Test-Spions) bleiben erreichbar.
  const wrap = (name: "loadData" | "saveData", around: (call: () => Promise<unknown>, data: unknown) => Promise<unknown>): void => {
    const original = host[name];
    if (typeof original !== "function") return;
    Object.defineProperty(plugin, name, {
      value: new Proxy(original, { apply: (target, _self, args: unknown[]) => around(() => Reflect.apply(target, plugin, args) as Promise<unknown>, args[0]) }),
      configurable: true,
      writable: true,
    });
  };
  const began = (data: Record<string, unknown> | null): void => {
    bare = fresh = data === null;
    if (fresh) withoutFile.add(plugin);
    else withoutFile.delete(plugin);
  };
  const later = (ms: number, run: () => void): void => {
    const id = window.setTimeout(() => { timers.delete(id); if (!gone) run(); }, ms);
    timers.add(id);
  };
  const hurry = (): void => { for (const end of [...waits]) end(); };
  const track = (run: Promise<unknown>): void => { work.add(run); void run.catch(() => undefined).then(() => work.delete(run)); };
  /** Beim Beenden entlädt Obsidian die Plugins nicht, es wartet aber höchstens drei Sekunden auf das, was hier angemeldet ist (1.16.2). Am Telefon gibt es kein Beenden, nur den Hintergrund. */
  const listen = (): void => {
    if (listening) return;
    listening = true;
    plugin.registerEvent(plugin.app.workspace.on("quit", (tasks) => {
      closing = true;
      hurry();
      if (work.size > 0) tasks.addPromise((async () => { while (work.size > 0) await Promise.allSettled([...work]); })());
    }));
    if (Platform.isMobileApp) plugin.registerDomEvent(activeDocument, "visibilitychange", () => { if (activeDocument.visibilityState === "hidden") hurry(); });
  };
  /** Wartet `ms`. Beim Entladen und Beenden endet das Warten sofort: was danach kommt, ist die letzte Gelegenheit. */
  const pause = (ms: number): Promise<void> => {
    if (ms === 0 || closing || gone) return Promise.resolve();
    listen();
    return new Promise((done) => {
      const end = (): void => { window.clearTimeout(id); waits.delete(end); done(); };
      const id = window.setTimeout(end, ms);
      waits.add(end);
    });
  };
  /** Seit dem letzten eigenen Speichern hat jemand anders `text` geschrieben, auch wenn er einem eigenen älteren Stand gleicht (ein Schalter, an und wieder aus). Nimmt ein Laufwerk keine Änderungszeit an, trägt die Datei die, zu der das eigene
   *  Schreiben fertig war: bis dahin kann sie von hier sein. */
  const isYounger = (text = ""): boolean => readAt !== undefined && readAt !== seenAt && readAt > Math.max(savedAt, mine.get(text) ?? 0);
  const path = (): string => normalizePath(`${pluginDir(plugin)}/data.json`);
  const changedAt = async (): Promise<number | undefined> => { try { return (await plugin.app.vault.adapter.stat(path()))?.mtime; } catch { return undefined; } };
  const listed = async (): Promise<string[]> => (await plugin.app.vault.adapter.list(pluginDir(plugin))).files;
  /** Gibt es wirklich keine Einstellungen? Nur wenn der Ordner sich lesen lässt und sie nicht nennt. `exists` antwortet bei jedem Fehler mit „nein“. `enoent`: das Lesen meldete schon, dass sie fehlt. Das allein genügt nicht, denn ist ein Netzlaufwerk
   *  ganz weg, fehlt jede Datei. Ohne diese Meldung darf sie sich auch nicht öffnen lassen: am Telefon erkennt Obsidian eine fehlende Datei allein am Wortlaut der Fehlermeldung, dort liest sich eine neue Installation sonst womöglich wie eine beschädigte. */
  const isMissing = async (enoent: boolean): Promise<boolean> => {
    try {
      if (!(await listed()).includes(path())) return enoent || await isLocked();
      // Sie ist da, und Obsidian las `null`: gilt nur, wenn das wörtlich darin steht. So löscht NeuroVim seinen Stand (`saveData(null)`).
      return enoent && await plugin.app.vault.adapter.read(path()).then((text) => parse(text) === null, () => false);
    } catch {
      if (!enoent) return false;
      // Am Rechner scheitert das Auflisten schon an einem toten Verweis im Ordner. Lässt sich das Manifest daneben lesen, ist der Ordner da.
      try { await plugin.app.vault.adapter.read(normalizePath(`${pluginDir(plugin)}/manifest.json`)); return true; } catch { return false; }
    }
  };
  /** Hält sie gerade jemand fest (Virenscanner, Abgleich, Netzlaufwerk)? Sonst lässt sie sich lesen, und nur der Inhalt taugt nichts. */
  const isLocked = async (): Promise<boolean> => { try { await plugin.app.vault.adapter.read(path()); return false; } catch { return true; } };

  wrap("loadData", async (call) => {
    read = async () => {
      let data: unknown;
      // Obsidian fragt die Änderungszeit erst nach dem Inhalt ab und meldet nur, was jünger ist. Schreibt in der Lücke jemand anders, gehört die gemerkte Zeit nicht zum Inhalt, und seine Änderung würde nie gemeldet: dann noch einmal lesen.
      // Nur das allererste Lesen ohne diese zwei Fragen: sie träfen jedes Plugin bei jedem Start.
      const careful = answered || waiting !== null;
      for (let left = 5; left > 0; left--) {
        readAt = careful ? await changedAt() : undefined;
        data = await call().catch(() => undefined);
        if (!careful || (await changedAt()) === readAt) break;
      }
      if (!isRecord(data)) data = await isMissing(data === null) ? null : undefined;
      if (isReadable(data)) {
        unread = 0;
        const text = JSON.stringify(data);
        // Im Start kennt die App eine Fassung von außen noch nicht: sie bleibt fremd, bis `reload` sie übernimmt. Gemerkt wird sie hier, denn was einmal gelesen ist, meldet Obsidian nicht mehr.
        if (answered && (!loaded || missed) && isRecord(data) && !isEmpty(data) && text !== lastRead && !mine.has(text)) missed = true;
        // Fehlt die Datei zwischendurch (das Laufwerk ist weg), bleibt der letzte Inhalt bekannt: kommt er zurück, ist er nichts Neues.
        else if (data !== null || lastRead === undefined) lastRead = text;
      }
      // Nur gesperrt ist nicht beschädigt: gewartet und nachgeholt trüge die nächste Eingabe eine spätere Uhrzeit und schlüge damit eine jüngere auf einem anderen Gerät.
      if (answered) torn = !isReadable(data) && !(await isLocked());
      return data;
    };
    const data = await read();
    if (loaded) return data;
    // Beim Lesen abgeschaltet: niemand räumt mehr ab, was die App jetzt noch anmeldete, und ein zweites Einschalten scheiterte daran. `onload` endet, die App läuft nicht weiter.
    if (gone) { release(); return new Promise<unknown>(() => undefined); }
    if (isReadable(data)) {
      // Die eine Frage, die das erste Lesen auslässt, nachgeholt, ohne dass der Start darauf wartet.
      if (!answered && readAt === undefined && data !== null) void changedAt().then((at) => { readAt ??= at; });
      answered = true;
      began(data);
      // Was die App selbst liest, kennt sie.
      if (data !== null) taken = lastRead = JSON.stringify(data);
    }
    // Liest eine App beim Start zweimal, gilt beim zweiten Mal notfalls die Antwort des ersten: halb gestartet warten kann sie nicht.
    else if (answered) return JSON.parse(lastRead ?? "null") as unknown;
    return answered ? data : hold();
  });

  const peek = (): Promise<unknown> => (loaded ? plugin.loadData() : read());
  /** Liest und sagt, ob dort ein Stand von außen steht. Fremd ist nur, was weder der zuletzt lesbare noch ein selbst geschriebener Stand ist: nach einem Lesefehler oder einem verlorenen Speichern steht dort ein eigener älterer. */
  const look = async (): Promise<{ text: string | undefined; foreign: boolean; younger: boolean; locked: boolean }> => {
    const known = lastRead;
    const data: unknown = await peek();
    const text = JSON.stringify(data) as string | undefined;
    const state = isRecord(data) && !isEmpty(data);
    const foreign = state && text !== known && !mine.has(text ?? "");
    return { text, foreign, younger: state && isYounger(text), locked: text === undefined && await isLocked() };
  };

  /** Beim Laden nicht lesbar: die Antwort kommt, wenn es eine gibt. */
  const hold = (): Promise<unknown> => {
    if (waiting === null) {
      let answer = (_data: Record<string, unknown> | null): void => undefined;
      const data = new Promise<unknown>((done) => { answer = done; });
      // Manche App legt ihre Plugin-API schon vor dem Laden an. Mit Vorgaben darf sie niemand benutzen: solange der Start wartet, sieht ein Abnehmer dasselbe wie ohne das Plugin, oder `waitingApi`.
      const api = Object.getOwnPropertyDescriptor(plugin, "api");
      if (api) Object.defineProperty(plugin, "api", { value: options.waitingApi, configurable: true, writable: true });
      waiting = { data, answer, notice: null, api };
      release();
      later(RECHECK_MS, () => { void ask(); });
    }
    return waiting.data;
  };
  /** Liest noch einmal und lässt den Start weiterlaufen, wenn die Datei jetzt lesbar oder weg ist. */
  const retry = async (): Promise<boolean> => {
    if (gone || waiting === null) return true;
    const data = await read();
    if (gone) return true;
    // Zwei lasen zugleich, der andere war schneller. Was hier gelesen wurde, kann jünger sein, und Obsidian meldet es nicht mehr.
    if (waiting === null) { void changed(); return true; }
    if (!isReadable(data) || (data === null && moving)) return false;
    resume(data);
    return true;
  };
  const lookAgain = (): void => { later(LOOK_AGAIN_MS, () => { void retry().then((done) => { if (!done) lookAgain(); }); }); };
  const resume = (data: Record<string, unknown> | null): void => {
    if (gone) return;
    const start = waiting;
    answered = true;
    began(data);
    if (data === null) afterDamage.add(plugin);
    lastRead ??= JSON.stringify(data);
    taken = JSON.stringify(data);
    waiting = null;
    start?.notice?.hide();
    plugin.removeCommand(CHECK_COMMAND);
    if (start?.api) Object.defineProperty(plugin, "api", start.api);
    start?.answer(data);
  };
  const ask = async (): Promise<void> => {
    if (await retry() || waiting === null) return;
    const texts = settingsFileTexts();
    // Der Weg zurück, wenn der Hinweis geschlossen ist, auch am Telefon. Ein Befehl, kein Einstellungs-Tab: nur er lässt sich über die öffentliche API wieder entfernen, bevor die App ihren eigenen Tab anmeldet.
    if (waiting.notice === null) {
      plugin.addCommand({ id: CHECK_COMMAND, name: texts.checkCommand, callback: () => { void ask(); } });
      lookAgain();
    }
    waiting.notice?.hide();
    waiting.notice = noticeWithButton(texts.unreadable(plugin.manifest.name, path(), options.startOver?.[settingsFileLang()]), texts.startOver, () => { void startOver(); });
  };
  let clearing = false;
  /** Der Knopf bleibt klickbar, während der Hinweis ausblendet: ein zweiter Klick zählt nicht. */
  const startOver = async (): Promise<void> => {
    if (clearing) return;
    clearing = true;
    try { await setAside(); } finally { clearing = false; }
  };
  /** Die Datei ist umbenannt, und noch steht nicht fest, was darin lag: solange heißt „fehlt“ nicht, dass es keine Einstellungen gibt. */
  let moving = false;
  /** Lässt sich die Datei jetzt lesen, oder ist sie weg? Im Betrieb liest `reload` sie dann ein und holt das entfallene Speichern nach. */
  const cleared = async (): Promise<boolean> => {
    if (!loaded && !crashed) return retry();
    const data = await read();
    if (gone) return true;
    if (!isReadable(data) || (data === null && moving)) return false;
    // Eine halb gestartete App liest nichts mehr ein.
    if (crashed) await (data === null ? skipped?.run() : forget());
    else await changed();
    return true;
  };
  /** Zeigt den Hinweis mit dem Knopf wieder. */
  const repeat = (): void => { if (loaded || crashed) offer(); else void ask(); };
  /** Legt die beschädigte Datei beiseite, beim Start oder im Betrieb. Umbenennen statt kopieren und überschreiben: es ist unteilbar, also bleibt auch eine Fassung erhalten, die gerade in diesem Augenblick ankommt, und danach fehlt die Datei wie bei einer neuen Installation. */
  const setAside = async (): Promise<void> => {
    if (await cleared()) return;
    const texts = settingsFileTexts();
    const files = plugin.app.vault.adapter;
    let copy = "";
    let damaged = "";
    /** Dieselbe beschädigte Datei, schon früher beiseitegelegt. */
    let twin: string | undefined;
    let found: Aside | null = null;
    try {
      damaged = await files.read(path());
      const name = `data-unreadable-${sha256HexUtf8(damaged).slice(0, 8)}`;
      for (let i = 1; ; i++) {
        copy = path().replace(/data\.json$/, `${name}${i === 1 ? "" : `-${i}`}.json`);
        if (!(await files.exists(copy))) break;
        if ((await files.read(copy)) === damaged) twin ??= copy;
      }
      if (gone || (waiting === null && !loaded && !crashed)) return;
      const target = copy;
      const move = async (): Promise<Aside | null> => {
        moving = true;
        // Obsidian bricht einen Vorgang nach einer Minute mit einem Fehler ab, das Dateisystem führt ihn vielleicht trotzdem aus.
        await files.rename(path(), target).catch(async (e: unknown) => { if (!(await files.exists(target))) throw e; });
        return takeBack(target);
      };
      // Beendet jemand Obsidian mittendrin, wartet es darauf: sonst fehlte beim nächsten Start die Datei, obwohl gerade eine lesbare angekommen war.
      listen();
      const moved = move();
      track(moved);
      found = await moved;
    } catch (e) {
      moving = false;
      new Notice(texts.startOverFailed(plugin.manifest.name, errorMessage(e)), 0);
      repeat();
      return;
    }
    // Beim Beenden nicht geklärt: mit Vorgaben beginnt hier niemand mehr.
    if (found === null) return;
    moving = false;
    const { back, text } = found;
    if (twin !== undefined && text === damaged) {
      // Eine Ausfertigung genügt, sie kann Zugangsdaten tragen. Es bleibt die, deren Ort die Person schon kennt.
      const extra = copy;
      copy = await files.remove(extra).then(() => twin ?? extra, () => extra);
    }
    if (!(await cleared())) {
      if (!back) new Notice(texts.setAside(plugin.manifest.name, copy), 0);
      repeat();
      return;
    }
    const empty = fresh;
    if (back) return;
    // Erst wenn die App wirklich läuft. Scheitert ihr Start, sagt es der Hinweis dazu; wird sie vorher abgeschaltet, muss die Person trotzdem wissen, wo die Datei liegt.
    const runs = gone ? false : await Promise.race([started.then(() => !gone, () => false), unloaded.then(() => false)]);
    new Notice((empty && runs ? texts.startedOver : texts.setAside)(plugin.manifest.name, copy), 0);
  };
  /** `back`: in `copy` liegt nichts mehr. `text`: ihr Inhalt, wenn sie dort bleibt und gelesen ist. */
  type Aside = { back: boolean; text?: string };
  /** Kam kurz vor dem Umbenennen eine lesbare Fassung an, liegt sie jetzt in `copy`: zurück damit. Ebenso, wenn das Plugin inzwischen abgeschaltet ist. Liegt an der alten Stelle schon eine neue Datei, bleibt sie ungelesen, wo sie ist. Lässt sie sich gerade
   *  nicht lesen oder bewegen (ein Virenscanner hält sie fest), jede Sekunde wieder; beim Beenden bleibt es offen (`null`). */
  const takeBack = async (copy: string): Promise<Aside | null> => {
    const files = plugin.app.vault.adapter;
    for (let tries = 1; ; tries++) {
      const last = closing || gone;
      try {
        // Auch ein Zurückbenennen kann einen Fehler melden und trotzdem geschehen sein.
        if (await files.exists(path())) return { back: !(await files.exists(copy)) };
        if (!gone) {
          const text = await files.read(copy);
          if (!isRecord(parse(text))) return { back: false, text };
        }
        await files.rename(copy, path());
        return { back: true };
      } catch {
        // Weg statt gesperrt: in Quarantäne, oder jemand hat sie gelöscht. Dann gibt es nichts mehr zu klären.
        if (await listed().then((all) => !all.includes(copy) && !all.includes(path()), () => false)) return { back: true };
        // Dauert es länger, erfährt die Person, wo ihre Datei liegt, auch wenn sie danach zurückkommt.
        if (last || tries === 5) new Notice(settingsFileTexts().setAside(plugin.manifest.name, copy), 0);
        if (last) return null;
      }
      await pause(RETRY_MS);
    }
  };

  wrap("saveData", (call, data) => {
    calls++;
    lastCall = JSON.stringify(data);
    if (!answered) return Promise.resolve();
    const quiet = alone;
    const early = !loaded && !crashed;
    const at = Date.now();
    const save = (exact = false, when = at): Promise<unknown> => write(call, data, quiet, when, early, exact);
    return torn || fresh || missed || unseen || healing !== null ? heal({ save, early, quiet }, torn ? RECHECK_MS : 0) : save();
  });
  /** Holt ein Speichern nach, mit der Uhrzeit der Eingabe: mit der des Nachholens schlüge es im Abgleich eine jüngere Eingabe von einem anderen Gerät. `saveData` setzt immer die von jetzt, der Adapter nimmt sie entgegen. */
  const late = async (call: () => Promise<unknown>, data: unknown, at: number): Promise<void> => {
    const turn = saves + 1;
    try {
      await plugin.app.vault.adapter.write(path(), JSON.stringify(data, undefined, 2), { mtime: at });
    } catch {
      // Inzwischen kam eine neue Eingabe: sie gilt, nicht diese.
      if (turn === saves) await call();
    }
  };
  /** Schreibt die Eingabe von `at` und merkt sich, was es war. Liefert, was danach in der Datei stehen muss. */
  const put = (call: () => Promise<unknown>, data: unknown, at: number, early: boolean, exact = false): { want: string | undefined; written: Promise<unknown> } => {
    const want = JSON.stringify(data) as string | undefined;
    if (want !== undefined) { remember(want); sent = JSON.stringify(data, undefined, 2); }
    // Beim Start geht keine Eingabe verloren.
    unconfirmed = !early;
    savedAt = at;
    seenAt = readAt;
    forget();
    const written = want === undefined || (Date.now() - at < LATE_MS && !(exact && Date.now() > at)) ? call() : late(call, data, at);
    const all: Promise<unknown> = Promise.allSettled([saving, written]).then(() => {
      if (want !== undefined && mine.has(want)) mine.set(want, Date.now());
      if (saving === all) saving = null;
    });
    saving = all;
    saves++;
    return { want, written };
  };
  const write = (call: () => Promise<unknown>, data: unknown, quiet: boolean, at: number, early: boolean, exact = false): Promise<unknown> => {
    const { want, written } = put(call, data, at, early, exact);
    const turn = saves;
    // Wer selbst prüft, sagt es auch selbst.
    if (quiet) unconfirmed = false;
    if (!quiet && want !== undefined && lastRead !== undefined) {
      track(written.then(() => check(want, turn, () => put(call, data, at, early)), () => undefined).catch(() => {
        // Läuft neben dem Speichern her, ein Fehler hier träfe niemanden, der ihn fangen kann.
        console.warn(`[${plugin.manifest.id}] data.json could not be checked after saving`);
      }));
    }
    return written;
  };
  const remember = (text: string): void => {
    mine.delete(text);
    mine.set(text, Infinity);
    // Jeder Eintrag ist ein ganzer Stand.
    let chars = 0;
    for (const one of mine.keys()) chars += one.length;
    for (const old of mine.keys()) { if (mine.size <= 20 || chars <= MINE_CHARS) break; chars -= old.length; mine.delete(old); }
  };
  /** Vor dem Schreiben noch einmal lesen, nach `ms`: eine neuere Fassung kann gerade ankommen. Von mehreren Speichern in der Zeit gilt das letzte. Steht dort inzwischen ein lesbarer Stand von außen, gilt er, und die letzte Eingabe hier geht
   *  verloren: das ist weniger als der ganze Stand des anderen Geräts. Was die App im Start von sich aus speichert, sind auf einem neuen Gerät Vorgaben: sie gehen nie über eine Datei, die da und nicht lesbar ist. */
  const heal = (next: NonNullable<typeof pending>, ms: number): Promise<void> => {
    pending = next;
    // Ein Speichern, das noch auf seine Wiederholung wartet, ist damit überholt.
    saves++;
    if (healing !== null) return healing;
    const run = async (): Promise<void> => {
      await pause(ms);
      let found = await look();
      if (ms === 0 && found.text === undefined && (fresh || missed || !found.locked)) { await pause(RECHECK_MS); found = await look(); }
      // Inzwischen hat `reload` einen Stand von außen übernommen.
      if (healing !== own) return;
      const last = pending;
      const first = fresh;
      const exact = unseen;
      // Umbenannt, aber noch nicht geprüft: „fehlt“ heißt gerade nicht, dass es keine gibt.
      const blind = last !== null && (moving || (found.text === undefined && (last.early || first || (bare && unseen))));
      if (found.text !== undefined && !moving) unseen = false;
      settled();
      // Eine halb gestartete App bekommt keinen Stand von außen mehr: dort gilt die Eingabe.
      if (!blind && (!found.foreign || crashed)) { await last?.save(exact); return; }
      unconfirmed = last?.early !== true;
      missed = true;
      if (blind) unseen = true;
      // Wer selbst prüft, erfährt es eben und speichert selbst wieder. Eine Eingabe trägt nachgeholt die Uhrzeit, zu der die Person sich dafür entschied.
      if (blind && !last.quiet) {
        skipped = { run: () => (last.early ? last.save() : last.save(false, Date.now())), early: last.early };
        if (!last.early && !found.locked && !clearing) offer();
      }
      // Nicht darauf warten: `reload` wartet selbst auf laufende Speichern.
      void changed();
    };
    const own: Promise<void> = run();
    healing = own;
    track(own);
    return own;
  };
  /** Das entfallene Speichern ist überholt: ein neueres schreibt, oder ein Stand von außen gilt. */
  const forget = (): void => { skipped = null; toldWaiting = false; asked?.hide(); asked = null; };
  /** Sagt, dass die Eingabe wegen der beschädigten Datei nicht gespeichert ist, und bietet an, diese beiseitezulegen. */
  const offer = (): void => {
    if (gone) return;
    const texts = settingsFileTexts();
    asked?.hide();
    asked = noticeWithButton(texts.blocked(plugin.manifest.name, path()), texts.saveAnyway, () => { void startOver(); });
  };
  /** Nichts wartet mehr auf die Datei. */
  const settled = (): void => { pending = healing = null; torn = fresh = false; };

  type Found = "written" | "foreign" | "lost" | "locked" | "overtaken";
  const compare = async (want: string, turn: number): Promise<Found> => {
    if (turn !== saves) return "overtaken";
    const { text, foreign, younger, locked } = await look();
    if (turn !== saves) return "overtaken";
    if (text !== want) return foreign || younger ? "foreign" : locked ? "locked" : "lost";
    mine.clear();
    mine.set(want, Date.now());
    sent = undefined;
    toldAt = -Infinity;
    unconfirmed = missed = unseen = false;
    taken = undefined;
    confirmed = calls;
    return "written";
  };
  /** Hält jemand die Datei fest, ist das Speichern nicht verloren, nur noch nicht zu prüfen: rund eine Minute lang wieder lesen. Ein zweites Speichern trüge eine neue Uhrzeit und schlüge damit eine jüngere Eingabe auf einem anderen Gerät. */
  const verify = async (want: string, turn: number): Promise<Found> => {
    let found = await compare(want, turn);
    for (let left = 12; found === "locked" && left > 0 && !closing && !gone; left--) {
      await pause(left === 12 ? RETRY_MS : LOOK_AGAIN_MS);
      found = await compare(want, turn);
    }
    // Die letzte Gelegenheit: lieber einmal zu oft gespeichert.
    return found === "locked" && (closing || gone) ? "lost" : found;
  };
  /** Steht dort, was geschrieben wurde? Geprüft wird nur das letzte Speichern einer Folge, ein verlorenes nach kurzem Warten noch einmal gelesen und dann wiederholt. */
  const check = async (want: string, turn: number, again: () => { want: string | undefined; written: Promise<unknown> }): Promise<void> => {
    let found = await verify(want, turn);
    if (found === "lost") {
      await pause(RETRY_MS);
      found = await verify(want, turn);
    }
    if (found === "lost") {
      const second = again();
      const last = saves;
      await second.written;
      if (second.want === undefined) return;
      found = await verify(second.want, last);
    }
    // Jemand anders hat danach geschrieben. Obsidian meldet das vielleicht nicht mehr, denn das Lesen eben hat die Änderungszeit übernommen.
    if (found === "foreign") void changed();
    // Dass es nicht zu prüfen war, sagt der Hinweis unten. Was Stunden danach von außen kommt, hat diese Eingabe nicht ersetzt.
    if (found === "locked") unconfirmed = false;
    // Was jetzt in der Datei steht, ist offen: vielleicht war das Laufwerk weg, und mit ihm kommen die Einstellungen zurück.
    if (found === "lost") missed = true;
    if ((found !== "lost" && found !== "locked") || Date.now() - toldAt < REMIND_MS) return;
    toldAt = Date.now();
    const texts = settingsFileTexts();
    new Notice((found === "lost" ? texts.notSaved : texts.notChecked)(plugin.manifest.name, path()), 0);
  };

  /** Liegt dort der Anfang dessen, was zuletzt von hier geschrieben und noch nicht gesehen wurde, oder nichts davon? */
  const isTorso = async (): Promise<boolean> => {
    if (sent === undefined) return false;
    try {
      const raw = await plugin.app.vault.adapter.read(path());
      return raw.length < sent.length && sent.startsWith(raw);
    } catch { return false; }
  };

  const reload = async (): Promise<void> => {
    // Ein laufender eigener Schreibvorgang: die Datei trägt noch den alten oder einen halben Stand.
    while (saving !== null) await saving;
    const seen = saves;
    const before = JSON.stringify(current());
    const data: unknown = await plugin.loadData();
    const text = JSON.stringify(data) as string | undefined;
    const younger = isYounger(text);
    if (gone) return;
    // Ein eigener Schreibvorgang während des Lesens: das Gelesene kann der alte Stand sein. Danach neu lesen; scheitert das Schreiben, gilt so der Stand von außen.
    if (saves !== seen) { again = true; return; }
    if (!isReadable(data)) {
      // Ein selbst abgerissenes Schreiben (volle Platte) meldet Obsidian auch: die halbe Datei stammt von hier, das nächste Speichern schreibt sie neu.
      if (await isTorso()) return;
      unseen = true;
      // Obsidian meldet eine Fassung nur einmal. Ist sie gerade gesperrt oder erst halb da, noch einmal lesen, in wachsenden Abständen bis rund drei Minuten: sonst gälte sie erst nach der nächsten Eingabe hier, und die ginge dafür verloren.
      // Wartet eine Eingabe darauf, hört es nicht auf.
      const waits = skipped?.early === false;
      if (waits && torn && asked === null && !clearing) offer();
      if (reading || (unread > 6 && !waits)) return;
      // Nicht nur beim sechsten Versuch: die Eingabe kann auch erst danach kommen.
      if (waits && unread >= 6 && !torn && !toldWaiting) { toldWaiting = true; new Notice(settingsFileTexts().notSaved(plugin.manifest.name, path()), 0); }
      reading = true;
      later(RECHECK_MS * 2 ** Math.min(unread++, 6), () => { reading = false; void changed(); });
      return;
    }
    // Gerade umbenannt und noch nicht geprüft: was darin lag, kann doch noch gelten.
    if (data === null && moving) return;
    unseen = false;
    if (data === null) {
      missed = false;
      if (skipped !== null) track(skipped.run());
      return;
    }
    if (JSON.stringify(current()) !== before) return;
    missed = false;
    lastRead = text;
    // Das letzte eigene Speichern ist nichts Neues, ein älteres eigenes (das letzte ging verloren) auch nicht. Schrieb es inzwischen jemand anders, schon.
    const known = text === [...mine.keys()].at(-1) || ((mine.has(text ?? "") || (text === taken && unconfirmed && readAt !== undefined && readAt === seenAt)) && !younger);
    if (known || (isEmpty(data) && before !== undefined && before !== "null" && before !== "{}")) {
      // Die unlesbare Datei ist weg, und dort steht nichts, was hier gelten müsste.
      if (skipped !== null) track(skipped.run());
      return;
    }
    // Was hier noch auf die Datei wartet, ist älter als dieser Stand und schriebe ihn sonst gleich wieder zurück.
    if ((pending?.early === false || unconfirmed) && text !== before) new Notice(settingsFileTexts().replaced(plugin.manifest.name), 0);
    settled();
    saves++;
    unconfirmed = bare = false;
    forget();
    mine.clear();
    taken = text;
    await apply(data);
  };
  const run = async (): Promise<void> => {
    do {
      again = false;
      try {
        await reload();
      } catch {
        console.warn(`[${plugin.manifest.id}] data.json changed on disk but could not be reloaded`);
      }
    } while (again);
    running = null;
  };
  const request = (): Promise<void> => {
    if (running) { again = true; return running; }
    running = run();
    return running;
  };
  const changed = async (): Promise<void> => {
    if (gone) return;
    if (loaded) await request();
    else if (waiting !== null) await retry();
    else missed = true;
  };

  plugin.register(() => {
    gone = true;
    leave();
    for (const id of timers) window.clearTimeout(id);
    waiting?.notice?.hide();
    asked?.hide();
    // Wartet noch ein Speichern, ist jetzt die letzte Gelegenheit.
    hurry();
  });
  gates.set(plugin, {
    get answered() { return answered; },
    peek,
    look: async () => {
      const known = lastRead;
      const { text, foreign } = await look();
      // Das Lesen eben hat ihn als bekannt gemerkt: das nächste gewöhnliche Speichern ginge sonst darüber.
      if (foreign) { lastRead = known; missed = true; void changed(); }
      return { text, foreign };
    },
    alone: (run) => { alone = true; try { return run(); } finally { alone = false; } },
    calls: () => calls,
    kept: async (since) => {
      if (calls === since) return "kept";
      if (saving !== null || work.size > 0) {
        let timer: number | undefined;
        const settle = async (): Promise<void> => { while (saving !== null || work.size > 0) await Promise.allSettled([...work, saving]); };
        await Promise.race([settle(), new Promise<void>((done) => { timer = window.setTimeout(done, KEPT_WAIT_MS); })]);
        window.clearTimeout(timer);
      }
      // Die eigene Prüfung hat ihn gesehen: was danach von außen kam, hat ihn nicht verloren.
      if (confirmed === calls) return "kept";
      const known = lastRead;
      const { text, foreign, locked } = await look();
      // Wie oben: das Lesen eben hat einen fremden Stand als bekannt gemerkt, die App bekäme ihn nie.
      if (foreign) { lastRead = known; missed = true; void changed(); }
      if (locked) return "unknown";
      return text === lastCall ? "kept" : "lost";
    },
  });
  if (options.waitingApi !== undefined && host["api"] === undefined) host["api"] = options.waitingApi;
  // Meldet Obsidian etwas, zählen die Versuche von vorn: die vorigen galten einer anderen Fassung.
  Object.defineProperty(plugin, "onExternalSettingsChange", { value: () => { unread = 0; return changed(); }, configurable: true });
  return {
    onUnload: (cleanup) => {
      plugin.register(() => {
        if (waiting !== null) return;
        // Ein Fehler hier bräche Obsidians Entladen ab, und was danach käme, bliebe angemeldet. Mitten im Start abgeschaltet fehlt der App vielleicht noch etwas.
        try { cleanup(); } catch (e) { console.error(`[${plugin.manifest.id}] cleanup failed`, e); }
      });
    },
    start: (run) => {
      // Vom ersten Augenblick an, nicht erst, wenn das Lesen scheiterte: ein Nachbar darf das Plugin zwischendurch nie für abgeschaltet halten.
      Object.defineProperty(plugin, WAITS_FOR_SETTINGS, { value: true, configurable: true });
      started = run().then(() => {
        loaded = answered = true;
        withoutFile.delete(plugin);
        afterDamage.delete(plugin);
        // Gelöscht wird der Merker erst, wenn das Einlesen wirklich etwas gelesen hat: bis dahin sieht jedes Speichern vorher nach.
        if (missed) void request();
      }).catch((e: unknown) => { crashed = true; throw e; }).finally(() => { delete host[WAITS_FOR_SETTINGS]; });
      // Nach dem Warten hört niemand mehr auf `onload`: ein Fehler beim Start stünde sonst nirgends.
      void held.then(() => started).catch((e: unknown) => {
        console.error(`[${plugin.manifest.id}] start failed`, e);
        if (!gone) new Notice(settingsFileTexts().startFailed(plugin.manifest.name), 0);
      });
      return Promise.race([started, held]);
    },
  };
}
