/**
 * Aufnahmen für die Store-Bilder und den Clip: dunkel, ohne Seitenleisten, am Desktop und in der Mobil-Emulation. Die README-Bilder bleiben bei
 * `shots.ts`. Vertrag: `docs/images/README.md` § Store listing. Gemeinsame Schritte (dunkel, Fenstermaß, Herkunft, Bild samt JSON, Sequenz):
 * `tools/obsidian-cdp/` im Dach.
 *
 * ```bash
 * (cd ../ghostline && npm run build) && (cd ../json-editor && npm run build)
 * npm run build && npm run shots -- --setup --port <port>
 * # Zweitinstanz mit eigenem Profil und Port, Lock holen, Arbeitsbaum committet (Dach: tools/obsidian-cdp/messlauf.sh mit RUNNER=listing)
 * LISTING_LLM_ZIEL=<host:port> npm run listing -- --port <port> [--only zeile,presets]
 * ```
 *
 * `LISTING_LLM_ZIEL` ist der Modell-Server (LM Studio), `LISTING_MODELL` das dort schon geladene Modell. Der Treiber reicht `127.0.0.1:1234`
 * per TCP dorthin weiter (nur Loopback, am Ende zu), damit im Bild `http://localhost:1234` steht. Der Name des Ziels kommt in kein Bild, keine
 * Datei und kein Log: vor jedem Bild wird jedes Fenster durchsucht, jede Ausgabe wird ersetzt. Der Treiber stellt nie eine Anfrage, die ein
 * Modell laden würde: vor den Motiven mit Vorschlag muss `/api/v0/models` das Modell als geladen melden.
 *
 * Ghostline und JSON Editor werden aus ihren Nachbar-Repos (gebauter Stand) in den Wegwerf-Vault gelegt. Am Ende steht der Vault wieder auf
 * dem Stand von `shots.ts --setup`. Ohne `--only` läuft alles, das Riskanteste zuerst, mobil zuletzt.
 */
import { execFileSync } from "node:child_process";
import { lookup } from "node:dns/promises";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer, isIP, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";

import { type Cdp, attachTo, bereiteInstanzVor, closeExtraLeaves, installiereAbbruch, mitAufraeumen, oeffnePluginEinstellungen, openExisting, pollUntil, requireVisible, type PluginEinstellungen } from "../../../tools/obsidian-cdp/cdp.js";
import { mobilAus, mobilEin } from "../../../tools/obsidian-cdp/chat-layout.js";
import { bereichSetzen, dunkelBereit, herkunftAus, nimmMotiv, schriftAn, sequenzSchrift, type Herkunft, type Motiv } from "../../../tools/obsidian-cdp/listing.js";
import type { Schritt } from "../../../tools/obsidian-cdp/sequenz.js";
import { aufnehmen, ergebnisSchreiben, tasteSenden } from "../../../tools/obsidian-cdp/sequenz-aufnahme.js";
import type { Rect } from "../../../tools/obsidian-cdp/shot.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { oeffneBereich } from "../../../tools/obsidian-cdp/uebersicht.js";

const REPO_NAME = "llm-endpoint-manager";
const PLUGIN_ID = "llm-endpoint-manager";
const GHOSTLINE = "ghostline";
const JSON_EDITOR = "json-editor";
const NACHBARN = [GHOSTLINE, JSON_EDITOR];
const PLUGIN_DATEIEN = ["main.js", "manifest.json", "styles.css"];
const OUT_DIR = "out/listing";
const FIXTURE = "docs/images/fixture/listing/notes";
const NOTIZ = "Robin's birthday.md";
const GETIPPT = "We could bake a ";
const ADRESSE = "http://localhost:1234";
const PORT_IM_BILD = 1234;
const MODELL = env["LISTING_MODELL"] || "qwen/qwen4-35b-a3b";
const TELEFON: Rect = { x: 0, y: 0, width: 440, height: 956 };
/** Sequenz: Ausschnitt in CSS-Pixeln, in beiden Fenstern gleich groß. */
const SEQUENZ = { name: "einmal-eintragen", breite: 800, hoehe: 317, dichte: 2.4 };
/** Inhaltsbreite der Blätter, die clipwerk vergrößert zeigt: bei lesbarer Schrift passen rund 250 CSS-Pixel ins Bild, breiter wären Sätze abgeschnitten. */
const SCHMAL = 330;
const VORSCHLAG_MS = 60_000;

const BEREICH_LISTE = ["Connection", "LLM endpoints"];
const BEREICH_AUFRUFER = ["Advanced", "Plugins using these endpoints"];
const BEREICH_JSON = ["Connection", "Repair with an LLM"];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = (wert: unknown): string => JSON.stringify(wert);
const MANAGER = `app.plugins.plugins[${q(PLUGIN_ID)}]`;
const GHOST = `document.querySelector(".workspace-leaf.mod-active .ghostline-ghost")`;
const URL_FELD = `[...document.querySelectorAll(".okit-ep-row input")].find((e) => e.value === ${q(ADRESSE)} && e.checkVisibility())`;
const ZEILE = `(${URL_FELD})?.closest(".okit-ep-row")`;
/** JSON Editor bringt seine eigene Standardadresse mit (`DEFAULT_LLM_ENDPOINT_URL`), die Vorlage des Managers heißt `localhost`. */
const URL_FELD_EIGEN = URL_FELD.replace(q(ADRESSE), q("http://127.0.0.1:1234"));
const EIGEN_AKTIV = `(${URL_FELD_EIGEN})?.closest(".okit-ep-row")?.querySelector(".okit-ep-state")?.textContent.startsWith("active")`;
const MODELLWAHL = `${ZEILE}?.querySelector(".okit-model-slot select")`;
const VORLAGENKNOPF = `[...document.querySelectorAll(".okit-ep-presets button, .lem-presets button")].find((e) => e.textContent.trim() === "LM Studio" && e.checkVisibility())`;
const NEU_FELD = `[...document.querySelectorAll("input")].find((e) => /^add an(other)? endpoint/i.test(e.placeholder) && e.checkVisibility())`;
const ZEILE_GRUEN = `(() => { const z = ${ZEILE}; return !!z && !!z.querySelector(".okit-ep-status.is-ok") && z.querySelector(".okit-ep-state")?.textContent.trim() === "active"; })()`;
/** Zeilen „wer hat gefragt“, neueste zuerst, wie die Einstellungen sie zeigen. */
const AUFRUFER = `[...document.querySelectorAll(".setting-item")].filter((e) => e.checkVisibility() && / — /.test(e.querySelector(".setting-item-name")?.textContent ?? ""))`;

const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

// ---------------------------------------------------------------------------
// Das Ziel bleibt unsichtbar
// ---------------------------------------------------------------------------

/** Voller Name und Adressen: nirgends, auch nicht im HTML. */
let geheim: string[] = [];
/** Erstes Namensglied: nur gegen sichtbaren Text und Eingaben (im HTML stünde etwa in SVG-Pfaden Zufälliges). */
let geheimKurz: RegExp | null = null;

function rein(text: string): string {
  let aus = text;
  for (const g of geheim) aus = aus.replace(new RegExp(g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "<ziel>");
  return geheimKurz ? aus.replace(new RegExp(geheimKurz.source, "gi"), "<ziel>") : aus;
}

function ausgabenSaeubern(): void {
  for (const art of ["log", "warn", "error"] as const) {
    const echt = console[art].bind(console);
    console[art] = (...teile: unknown[]): void => echt(...teile.map((t) => rein(t instanceof Error ? t.message : String(t))));
  }
}

async function zielLesen(): Promise<{ host: string; port: number }> {
  const roh = env["LISTING_LLM_ZIEL"];
  if (!roh) throw new Error("LISTING_LLM_ZIEL fehlt (host:port des Modell-Servers); es wird nicht mit einer Attrappe aufgenommen.");
  let u: URL;
  try { u = new URL(roh.includes("://") ? roh : `http://${roh}`); } catch { throw new Error("LISTING_LLM_ZIEL ist keine Adresse der Form host:port"); }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const port = Number(u.port || PORT_IM_BILD);
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    geheim = [host];
    if (!isIP(host)) {
      const kurz = host.split(".")[0] ?? "";
      if (kurz.length >= 2 && kurz !== host) geheimKurz = new RegExp(`(?<![a-z0-9-])${kurz}(?![a-z0-9-])`, "i");
      const adressen = await lookup(host, { all: true }).catch(() => []);
      geheim.push(...adressen.map((a) => a.address).filter((a) => a !== "127.0.0.1" && a !== "::1"));
    }
  }
  return { host, port };
}

const lauscht = (host: string): Promise<boolean> => new Promise((ok) => {
  const s = connect({ host, port: PORT_IM_BILD });
  s.once("connect", () => { s.destroy(); ok(true); });
  s.once("error", () => ok(false));
});

/** TCP-Durchreicher nur auf Loopback. `tools/obsidian-cdp/cors-durchreicher.ts` nimmt als Ziel nur localhost. */
async function durchreicher(ziel: { host: string; port: number }): Promise<() => Promise<void>> {
  if ((await lauscht("127.0.0.1")) || (await lauscht("::1"))) throw new Error(`Port ${PORT_IM_BILD} ist auf diesem Rechner belegt; Abbruch.`);
  const offen = new Set<Socket>();
  const server: Server = createServer((ein) => {
    const aus = connect(ziel);
    for (const s of [ein, aus]) {
      offen.add(s);
      s.on("close", () => offen.delete(s));
      s.on("error", () => { ein.destroy(); aus.destroy(); });
    }
    ein.pipe(aus);
    aus.pipe(ein);
  });
  await new Promise<void>((ok, nein) => { server.once("error", nein); server.listen(PORT_IM_BILD, "127.0.0.1", ok); });
  return () => new Promise<void>((ok) => { for (const s of offen) s.destroy(); server.close(() => ok()); });
}

/** Nur lesen: `/api/v0/models` lädt nichts. */
async function modellGeladen(): Promise<void> {
  let daten: { data?: { id: string; state?: string }[] };
  try {
    const res = await fetch(`http://127.0.0.1:${PORT_IM_BILD}/api/v0/models`, { signal: AbortSignal.timeout(8000) });
    daten = (await res.json()) as typeof daten;
  } catch (e) {
    throw new Error(`Modell-Server antwortet nicht auf /api/v0/models (${(e as Error).message})`);
  }
  if (daten.data?.find((m) => m.id === MODELL)?.state !== "loaded") {
    throw new Error(`Modell ${MODELL} ist nicht geladen. Erst laden oder LISTING_MODELL auf ein geladenes setzen; der Treiber lädt keines.`);
  }
}

// ---------------------------------------------------------------------------
// Grundschritte
// ---------------------------------------------------------------------------

/** Der Treiber erkennt den Zustand nicht (anderes DOM, andere Version). */
class ZustandUnbekannt extends Error {}

let letzterSchritt = "";
function spur(text: string): void {
  letzterSchritt = text;
  console.log(`    · ${new Date().toISOString().slice(11, 23)} ${text}`);
}

async function diagnose(cdp: Cdp): Promise<string> {
  const ordner = env["LISTING_DIAGNOSE"] ?? join(cwd(), OUT_DIR);
  mkdirSync(ordner, { recursive: true });
  const pfad = join(ordner, "zustand-unbekannt.html");
  writeFileSync(pfad, rein(await cdp.evaluate<string>("return document.body.outerHTML;").catch((e: unknown) => String(e))));
  return pfad;
}

async function warte(cdp: Cdp, ausdruck: string, was: string, ms = 20_000): Promise<void> {
  const wert = await pollUntil<boolean>(cdp, `const w = await (async () => (${ausdruck}))(); return w ? true : null;`, ms, 150);
  if (wert === null) throw new ZustandUnbekannt(`${was} (HTML: ${await diagnose(cdp)})`);
}

async function klickAuf(cdp: Cdp, finde: string, was: string): Promise<{ x: number; y: number }> {
  await warte(cdp, `(${finde})?.getBoundingClientRect().height > 1`, `${was} fehlt`);
  const p = await cdp.evaluate<{ x: number; y: number }>(`const r = (${finde}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`);
  spur(`Klick: ${was} bei ${Math.round(p.x)},${Math.round(p.y)}`);
  const m = { x: p.x, y: p.y, button: "left", clickCount: 1 };
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseMoved", button: "none" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mousePressed" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseReleased" });
  return p;
}

const zeigerWeg = (cdp: Cdp): Promise<unknown> => cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1, buttons: 0 });

/** Vor jedem Bild: in keinem Fenster steht das Ziel, auch nicht in Eingabefeldern, Tooltips oder im Titel. */
async function ohneZiel(fenster: Cdp[]): Promise<void> {
  if (geheim.length === 0) return;
  for (const f of fenster) {
    const t = await f.evaluate<{ html: string; sichtbar: string }>(`
      const werte = [...document.querySelectorAll("input, textarea, select")].map((e) => e.value + " " + (e.selectedOptions?.[0]?.text ?? ""));
      const attribute = [...document.querySelectorAll("[title], [aria-label], [placeholder]")].map((e) => [e.title, e.getAttribute("aria-label"), e.getAttribute("placeholder")].join(" "));
      const sichtbar = [document.title, document.body.innerText, ...werte, ...attribute].join("\\n");
      return { html: document.documentElement.outerHTML + "\\n" + sichtbar, sichtbar };
    `);
    const html = t.html.toLowerCase();
    if (geheim.some((g) => html.includes(g.toLowerCase())) || geheimKurz?.test(t.sichtbar)) throw new Error("im Fenster steht der Name oder die Adresse des Modell-Servers; kein Bild");
  }
}

/** Verbindung, die vor jedem Bildschirmfoto `ohneZiel` prüft; `ziel()` erlaubt der Sequenz den Wechsel zwischen zwei Fenstern. */
function bewacht(ziel: () => Cdp, alle: () => Cdp[]): Cdp {
  return {
    evaluate: <T>(a: string) => ziel().evaluate<T>(a),
    send: async (m: string, p?: Record<string, unknown>) => {
      if (m === "Page.captureScreenshot") await ohneZiel(alle());
      return ziel().send(m, p);
    },
  } as unknown as Cdp;
}

/** Rechteck um die Elemente aus `liste` (Ausdruck, der ein Array liefert); bei `nurText` um ihre Textzeilen. Alles muss im Fenster liegen. */
async function kasten(cdp: Cdp, liste: string, was: string, o: { nurText?: boolean; rand?: number } = {}): Promise<Rect> {
  const rand = o.rand ?? 12;
  const box = await cdp.evaluate<{ x: number; y: number; r: number; b: number; w: number; h: number } | null>(`
    const els = ${liste};
    if (!els.length || els.some((e) => !e || !e.checkVisibility())) return null;
    const rects = [];
    for (const e of els) {
      if (!${Boolean(o.nurText)}) { rects.push(e.getBoundingClientRect()); continue; }
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const r = document.createRange(); r.selectNodeContents(n); rects.push(...r.getClientRects()); }
    }
    if (!rects.length) return null;
    return { x: Math.min(...rects.map((r) => r.left)), y: Math.min(...rects.map((r) => r.top)), r: Math.max(...rects.map((r) => r.right)), b: Math.max(...rects.map((r) => r.bottom)), w: window.innerWidth, h: window.innerHeight };
  `);
  if (!box) throw new ZustandUnbekannt(`${was}: Elemente fehlen (HTML: ${await diagnose(cdp)})`);
  if (box.x < -1 || box.y < -1 || box.r > box.w + 1 || box.b > box.h + 1) throw new Error(`${was} liegt nicht ganz im Fenster (${Math.round(box.x)},${Math.round(box.y)} bis ${Math.round(box.r)},${Math.round(box.b)} in ${box.w} × ${box.h})`);
  const x = Math.max(0, box.x - rand);
  const y = Math.max(0, box.y - rand);
  return { x, y, width: Math.min(box.w, box.r + rand) - x, height: Math.min(box.h, box.b + rand) - y };
}

/** Das ganze Blatt der Einstellungen als Bild (clipwerk schneidet zu); was im Bild stehen muss (`muss`), liegt darin. */
async function blatt(l: Lauf, cdp: Cdp, muss: Rect): Promise<Rect> {
  if (l.mobil) return TELEFON;
  const r = await inhaltRect(cdp);
  const hoch = await cdp.evaluate<number>("return window.innerHeight;");
  const y = Math.max(0, r.y);
  const box = { x: r.x, y, width: r.width, height: Math.min(hoch, r.y + r.height) - y };
  const drin = (a: number, b: number): boolean => a >= b - 13;
  if (!drin(muss.x, box.x) || !drin(muss.y, box.y) || !drin(box.x + box.width, muss.x + muss.width) || !drin(box.y + box.height, muss.y + muss.height)) throw new Error("die Stelle liegt nicht ganz im Blatt der Einstellungen");
  return box;
}

const hauptstelle = (cdp: Cdp, finde: string): Promise<unknown> => cdp.evaluate(`
  for (const e of document.querySelectorAll("[data-listing]")) delete e.dataset.listing;
  (${finde}).dataset.listing = "haupt";
  return true;
`);

const inhaltRect = (cdp: Cdp): Promise<Rect> => cdp.evaluate<Rect>(`
  const r = [...document.querySelectorAll(".vertical-tab-content")].filter((e) => e.getClientRects().length).at(-1).getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
`);

/** Das Einstellungen-Fenster so ziehen, dass sein Inhalt `breite` CSS-Pixel misst. Liefert die erreichte Breite. */
async function fensterBreite(e: PluginEinstellungen, breite: number, hoehe: number): Promise<number> {
  if (!e.eigenesFenster) return (await inhaltRect(e.sicht)).width;
  for (let i = 0; i < 4; i++) {
    const ist = (await inhaltRect(e.sicht)).width;
    await e.sicht.evaluate(`
      const w = window.require("electron").remote.getCurrentWindow();
      w.setMinimumSize(200, 200);
      w.setSize(Math.round(window.outerWidth + ${breite - ist}), ${hoehe});
      await new Promise((r) => setTimeout(r, 600));
      return true;
    `);
  }
  const ist = (await inhaltRect(e.sicht)).width;
  spur(`Einstellungen: Inhalt ${Math.round(ist)} px breit (gewünscht ${breite})`);
  return ist;
}

// ---------------------------------------------------------------------------
// Plugins und Einstellungen
// ---------------------------------------------------------------------------

interface Lauf { ws: Cdp; vault: string; einstellungen: PluginEinstellungen | null; mobil: boolean }

async function einstellungenZu(l: Lauf): Promise<void> {
  if (!l.einstellungen) return;
  await l.einstellungen.schliessen();
  l.einstellungen = null;
  await sleep(500);
}

async function einstellungen(l: Lauf, pluginId: string, bereich: string[]): Promise<PluginEinstellungen> {
  await einstellungenZu(l);
  spur(`Einstellungen öffnen: ${pluginId}`);
  l.einstellungen = await oeffnePluginEinstellungen(l.ws, pluginId);
  await oeffneBereich(l.einstellungen.sicht, bereich);
  await sleep(800);
  return l.einstellungen;
}

async function aus(l: Lauf, id: string): Promise<void> {
  await l.ws.evaluate(`await app.plugins.disablePlugin(${q(id)}); return true;`);
}

/** Ohne `enablePluginAndSave`: die Plugin-Liste des Vaults bleibt, wie das Fixture sie setzt. */
async function ein(l: Lauf, id: string): Promise<void> {
  await l.ws.evaluate(`await app.plugins.enablePlugin(${q(id)}); return true;`);
  await warte(l.ws, `!!app.plugins.plugins[${q(id)}]`, `${id} lädt nicht`);
}

async function neuLaden(l: Lauf, id: string): Promise<void> {
  await aus(l, id);
  await ein(l, id);
}

/** Die gebauten Nachbar-Plugins frisch (ohne `data.json`) in den Vault legen. */
async function nachbarnEinbauen(l: Lauf): Promise<void> {
  for (const id of NACHBARN) {
    await aus(l, id);
    const ziel = join(l.vault, ".obsidian", "plugins", id);
    rmSync(ziel, { recursive: true, force: true });
    mkdirSync(ziel, { recursive: true });
    for (const datei of PLUGIN_DATEIEN) cpSync(join(cwd(), "..", id, datei), join(ziel, datei));
  }
  await l.ws.evaluate(`await app.plugins.loadManifests(); return true;`);
}

function nachbarStand(id: string): { version: string; commit: string } {
  const root = join(cwd(), "..", id);
  const fehlt = PLUGIN_DATEIEN.filter((d) => !existsSync(join(root, d)));
  if (fehlt.length > 0) throw new Error(`${id}: ${fehlt.join(", ")} fehlt, erst dort npm run build`);
  const git = (...a: string[]): string => execFileSync("git", a, { cwd: root, encoding: "utf-8" }).trim();
  if (git("status", "--porcelain") !== "") throw new Error(`${id}: Arbeitsbaum unsauber, der Commit beschreibt den gebauten Stand nicht`);
  return { version: (JSON.parse(readFileSync(join(root, "manifest.json"), "utf-8")) as { version: string }).version, commit: git("rev-parse", "HEAD") };
}

/** Manager ohne Endpunkte und ohne Aufrufer. */
async function managerLeer(l: Lauf): Promise<void> {
  await einstellungenZu(l);
  await aus(l, PLUGIN_ID);
  rmSync(join(l.vault, ".obsidian", "plugins", PLUGIN_ID, "data.json"), { force: true });
  await ein(l, PLUGIN_ID);
  await warte(l.ws, `${MANAGER}.controller.settings.endpoints.length === 0`, "der frische Manager hat schon Endpunkte");
}

/** Ein echter Klick auf die Vorlage „LM Studio“, bis die Zeile grün und `active` ist. */
async function vorlageKlicken(l: Lauf, sicht: Cdp): Promise<{ x: number; y: number }> {
  const p = await klickAuf(sicht, VORLAGENKNOPF, "Vorlage „LM Studio“");
  await warte(l.ws, `${MANAGER}.controller.settings.endpoints.length === 1 && ${MANAGER}.controller.settings.endpoints[0].url === ${q(ADRESSE)}`, "die Vorlage legt keine Zeile mit localhost an");
  await zeigerWeg(sicht);
  await warte(sicht, ZEILE_GRUEN, "die neue Zeile wird nicht grün und „active“");
  return p;
}

/**
 * Modell der Zeile wählen: Fokus auf die Auswahl und den Namen tippen (Tippsuche der geschlossenen Liste, ohne natives Menü).
 * Greift die Tippsuche nicht, setzt der Treiber den Wert und sagt es im Log.
 */
async function modellWaehlen(l: Lauf, sicht: Cdp): Promise<void> {
  spur(`Modell wählen: ${MODELL}`);
  await warte(sicht, `[...(${MODELLWAHL})?.options ?? []].some((o) => o.value === ${q(MODELL)})`, `die Modell-Liste der Zeile nennt ${MODELL} nicht`);
  await sicht.evaluate(`const s = ${MODELLWAHL}; s.scrollIntoView({ block: "nearest" }); s.focus(); return true;`);
  for (const zeichen of MODELL) {
    await sicht.send("Input.dispatchKeyEvent", { type: "keyDown", key: zeichen, text: zeichen });
    await sicht.send("Input.dispatchKeyEvent", { type: "keyUp", key: zeichen });
  }
  const gesetzt = `${MANAGER}.controller.settings.endpoints[0]?.model === ${q(MODELL)}`;
  if ((await pollUntil<boolean>(l.ws, `return ${gesetzt} ? true : null;`, 2000, 100)) === null) {
    spur("Tippsuche ohne Wirkung, Wert direkt setzen");
    await sicht.evaluate(`const s = ${MODELLWAHL}; s.value = ${q(MODELL)}; s.dispatchEvent(new Event("change", { bubbles: true })); return true;`);
    await warte(l.ws, gesetzt, "das Modell kommt nicht in die Einstellungen");
  }
  await warte(sicht, `(${MODELLWAHL})?.value === ${q(MODELL)}`, "die Auswahl zeigt das Modell nicht");
}

/** Manager mit genau der einen Zeile aus der Vorlage. */
async function managerMitZeile(l: Lauf, o: { modell?: boolean } = {}): Promise<PluginEinstellungen> {
  await managerLeer(l);
  const e = await einstellungen(l, PLUGIN_ID, BEREICH_LISTE);
  await vorlageKlicken(l, e.sicht);
  if (o.modell) await modellWaehlen(l, e.sicht);
  return e;
}

// ---------------------------------------------------------------------------
// Notiz und Vorschlag
// ---------------------------------------------------------------------------

/** Notiz auf den Fixture-Stand, offen, Cursor am Ende, Editor fokussiert, kein Vorschlag. */
async function notizBereit(l: Lauf): Promise<Rect> {
  await einstellungenZu(l);
  const text = readFileSync(join(cwd(), FIXTURE, NOTIZ), "utf-8");
  writeFileSync(join(l.vault, NOTIZ), text);
  await warte(l.ws, `!!app.vault.getAbstractFileByPath(${q(NOTIZ)})`, "Obsidian sieht die Notiz nicht");
  await l.ws.evaluate(`app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse(); return true;`);
  if (!(await openExisting(l.ws, NOTIZ, "source"))) throw new ZustandUnbekannt("die Notiz öffnet sich nicht");
  await closeExtraLeaves(l.ws);
  const box = await bereichSetzen(l.ws, SEQUENZ.breite, SEQUENZ.hoehe);
  await requireVisible(l.ws);
  await l.ws.evaluate(`
    const ed = app.workspace.activeEditor.editor;
    ed.setValue(${q(text)});
    ed.focus();
    ed.setCursor({ line: ed.lastLine(), ch: ed.getLine(ed.lastLine()).length });
    return true;
  `);
  await sleep(1500);
  if (await l.ws.evaluate<boolean>(`return !!(${GHOST})?.textContent.trim();`)) await tasteSenden(l.ws, "ESC");
  return box;
}

async function ghostlineBereit(l: Lauf): Promise<void> {
  await ein(l, GHOSTLINE);
  await warte(l.ws, `(() => { const p = app.plugins.plugins[${q(GHOSTLINE)}]; return p.settings.enabled && !p.settings.choice?.endpointId; })()`, "Ghostline ist aus oder hat schon einen Endpunkt gewählt");
}

/** Wartet, bis der Vorschlag 1,5 s steht; er muss ganz im Ausschnitt liegen. */
async function vorschlag(cdp: Cdp, box: Rect): Promise<string> {
  const t0 = Date.now();
  let letzter = "";
  let seit = t0;
  while (Date.now() - t0 < VORSCHLAG_MS) {
    const z = await cdp.evaluate<{ t: string; prueft: boolean }>(`return { t: (${GHOST})?.textContent ?? "", prueft: !!document.querySelector(".ghostline-status.is-checking") };`);
    if (z.t !== letzter) { letzter = z.t; seit = Date.now(); }
    if (letzter.trim().length > 3 && !z.prueft && Date.now() - seit > 1500) {
      const passt = await cdp.evaluate<boolean>(`return [...(${GHOST}).getClientRects()].every((r) => r.right <= ${box.x + box.width + 1} && r.bottom <= ${box.y + box.height + 1});`);
      if (!passt) throw new Error(`Vorschlag ist abgeschnitten: ${JSON.stringify(letzter)}. Lauf wiederholen.`);
      spur(`Vorschlag nach ${seit - t0} ms: ${JSON.stringify(letzter)}`);
      return letzter;
    }
    await sleep(200);
  }
  throw new Error(`Kein Vorschlag nach ${VORSCHLAG_MS / 1000} s (${MODELL})`);
}

async function tippen(cdp: Cdp, text: string): Promise<void> {
  for (const zeichen of text) { await tasteSenden(cdp, zeichen); await sleep(80); }
}

// ---------------------------------------------------------------------------
// Standbilder
// ---------------------------------------------------------------------------

/** Die Liste „wer hat gefragt“ mit echten Aufrufen füllen. JSON Editor zuletzt, er steht dann oben. Ghostline gibt es nur am Desktop. */
async function verbraucher(l: Lauf): Promise<Rect> {
  if (!l.mobil) {
    await managerMitZeile(l, { modell: true });
    await einstellungenZu(l);
    await nachbarnEinbauen(l);
    await neuLaden(l, PLUGIN_ID);
    await ghostlineBereit(l);
    const box = await notizBereit(l);
    spur("Ghostline fragt: eine Zeile tippen");
    await tippen(l.ws, GETIPPT);
    await vorschlag(l.ws, box);
    await tasteSenden(l.ws, "ESC");
    await aus(l, GHOSTLINE);
  } else {
    await managerMitZeile(l);
    await einstellungenZu(l);
    await nachbarnEinbauen(l);
    await neuLaden(l, PLUGIN_ID);
  }
  spur("JSON Editor fragt beim Laden");
  await ein(l, JSON_EDITOR);
  await warte(l.ws, `${MANAGER}.controller.handle.callers().at(-1)?.caller === ${q(JSON_EDITOR)}`, "der Aufruf von JSON Editor fehlt");
  const e = await einstellungen(l, PLUGIN_ID, BEREICH_AUFRUFER);
  const erwartet = l.mobil ? ["json-editor — chat"] : ["json-editor — chat", "ghostline — chat"];
  const oben = `(${AUFRUFER}).slice(0, ${erwartet.length})`;
  await warte(e.sicht, `JSON.stringify(${oben}.map((z) => z.querySelector(".setting-item-name").textContent)) === ${q(q(erwartet))}`, `die Liste beginnt nicht mit ${erwartet.join(", ")}`);
  if (!l.mobil) await fensterBreite(e, 480, 800);
  await e.sicht.evaluate(`(${AUFRUFER})[0].scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 400)); return true;`);
  await hauptstelle(e.sicht, `(${AUFRUFER})[0].querySelector(".setting-item-name")`);
  return blatt(l, e.sicht, await kasten(e.sicht, oben, "Aufrufer", { nurText: true }));
}

async function zeile(l: Lauf, mitVorlagen: boolean): Promise<Rect> {
  const e = await managerMitZeile(l);
  // Mit den Vorlagen darunter ist die Zeile bei 480 px höher als ein Laptop-Bildschirm; breiter bricht weniger Text um.
  if (!l.mobil) await fensterBreite(e, mitVorlagen ? 640 : SCHMAL + 50, 1100);
  await e.sicht.evaluate(`(${ZEILE}).scrollIntoView({ block: ${q(mitVorlagen ? "nearest" : "center")} }); return true;`);
  // Die Zeile ist schmal höher als das Fenster: die Adresse rückt nach oben, am Telefon unter die Kopfzeile, die über dem Blatt liegt.
  if (!mitVorlagen) await e.sicht.evaluate(`
    let r = (${URL_FELD}).parentElement;
    while (r && !(r.scrollHeight > r.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(r).overflowY))) r = r.parentElement;
    r.scrollTop += (${URL_FELD}).getBoundingClientRect().top - ${l.mobil ? 150 : 90};
    return true;
  `);
  if (mitVorlagen) await e.sicht.evaluate(`(${VORLAGENKNOPF}).scrollIntoView({ block: "end" }); return true;`);
  await sleep(600);
  await zeigerWeg(e.sicht);
  await warte(e.sicht, ZEILE_GRUEN, "die Zeile ist nicht mehr grün und „active“");
  // Am Telefon passen Zeile und Vorlagen nicht zusammen aufs Blatt: dort steht das Eingabefeld für einen neuen Endpunkt über den Vorlagen.
  if (l.mobil && mitVorlagen) {
    await hauptstelle(e.sicht, VORLAGENKNOPF);
    return blatt(l, e.sicht, await kasten(e.sicht, `[${NEU_FELD}, ${VORLAGENKNOPF}]`, "Eingabefeld und Vorlagen"));
  }
  await hauptstelle(e.sicht, URL_FELD);
  const teile = `[${URL_FELD}, (${ZEILE}).querySelector(".okit-ep-status"), (${ZEILE}).querySelector(".okit-ep-state")${mitVorlagen ? `, ${VORLAGENKNOPF}` : ""}]`;
  return blatt(l, e.sicht, await kasten(e.sicht, teile, mitVorlagen ? "Zeile und Vorlagen" : "Zeile"));
}

/** JSON Editor ohne (`vorher`) und mit (`nachher`) Manager. */
async function jsonEditor(l: Lauf, stand: "vorher" | "nachher"): Promise<Rect> {
  await einstellungenZu(l);
  await nachbarnEinbauen(l);
  if (stand === "vorher") {
    await aus(l, PLUGIN_ID);
  } else {
    await managerMitZeile(l);
    await einstellungenZu(l);
  }
  await ein(l, JSON_EDITOR);
  let e = await einstellungen(l, JSON_EDITOR, BEREICH_JSON);
  // Antwortet die Probe der Zeile vor der ersten Auflösung, bleibt dort „fallback 1“ stehen, bis die Einstellungen neu aufgehen.
  if (stand === "vorher") {
    await sleep(3000);
    if (!(await e.sicht.evaluate<boolean>(`return !!(${EIGEN_AKTIV});`))) e = await einstellungen(l, JSON_EDITOR, BEREICH_JSON);
  }
  let teile: string;
  let haupt: string;
  if (stand === "vorher") {
    await warte(e.sicht, `!!(${URL_FELD_EIGEN}) && !document.body.innerText.includes("Endpoints come from the LLM Endpoint Manager")`, "JSON Editor zeigt keine eigene Adressliste");
    await warte(e.sicht, EIGEN_AKTIV, "die eigene Adresse von JSON Editor wird nicht „active“");
    haupt = URL_FELD_EIGEN;
    teile = `[[...document.querySelectorAll(".setting-item-name")].find((n) => n.textContent.trim() === "Endpoints" && n.checkVisibility()), ${URL_FELD_EIGEN}]`;
  } else {
    const kopf = `[...document.querySelectorAll(".setting-item")].find((z) => z.querySelector(".setting-item-name")?.textContent.trim() === "Endpoints come from the LLM Endpoint Manager" && z.checkVisibility())`;
    const wahl = `[...document.querySelectorAll('select[aria-label="Endpoint"]')].find((s) => s.checkVisibility())`;
    await warte(e.sicht, `!!(${kopf}) && (${wahl})?.selectedOptions[0]?.text === "automatic (first reachable)"`, "JSON Editor zeigt nicht „automatic“ aus dem Manager");
    haupt = wahl;
    teile = `[${kopf}, (${wahl}).closest(".setting-item")]`;
  }
  if (!l.mobil) await fensterBreite(e, SCHMAL, 900);
  await e.sicht.evaluate(`(${teile})[0].scrollIntoView({ block: "start" }); await new Promise((r) => setTimeout(r, 1500)); return true;`);
  await zeigerWeg(e.sicht);
  await hauptstelle(e.sicht, haupt);
  return blatt(l, e.sicht, await kasten(e.sicht, teile, `JSON Editor ${stand}`));
}

const STANDBILDER: Record<string, (l: Lauf) => Promise<Rect>> = {
  verbraucher,
  zeile: (l) => zeile(l, false),
  presets: (l) => zeile(l, true),
  nachher: (l) => jsonEditor(l, "nachher"),
  vorher: (l) => jsonEditor(l, "vorher"),
};

// ---------------------------------------------------------------------------
// Sequenz
// ---------------------------------------------------------------------------

/** Klick auf die Vorlage → Zeile grün → Modell wählen → Wechsel in die Notiz → tippen → Vorschlag von Ghostline. */
async function sequenz(l: Lauf, herkunft: Herkunft): Promise<string> {
  await managerLeer(l);
  await nachbarnEinbauen(l);
  await ghostlineBereit(l);
  // Erst die Notiz stellen (Fenstermaß, Ghost weg), dann die Einstellungen davor öffnen.
  const notiz = await notizBereit(l);
  const notizSchrift = await schriftAn(l.ws, ".workspace-leaf.mod-active .cm-line");
  const e = await einstellungen(l, PLUGIN_ID, BEREICH_LISTE);
  const breite = await fensterBreite(e, SEQUENZ.breite, 900);
  if (breite < SEQUENZ.breite - 4) throw new Error(`Einstellungen: Inhalt nur ${Math.round(breite)} px statt ${SEQUENZ.breite}`);
  await warte(e.sicht, `!!(${VORLAGENKNOPF})`, "die Vorlagen fehlen");
  const clip: Rect = { x: 0, y: 0, width: SEQUENZ.breite, height: SEQUENZ.hoehe };
  /** Ausschnitt ab der Oberkante von `oben`, so dass `drin` ganz darin liegt. */
  const stellen = async (oben: string, drin: string, was: string): Promise<void> => {
    const inhalt = await inhaltRect(e.sicht);
    const h = await e.sicht.evaluate<number>("return window.innerHeight;");
    const y = await e.sicht.evaluate<number>(`return (${oben}).getBoundingClientRect().top;`);
    clip.x = inhalt.x;
    clip.y = Math.max(0, Math.min(y - 12, h - clip.height));
    const k = await kasten(e.sicht, drin, was, { rand: 0 });
    if (k.y < clip.y - 1 || k.y + k.height > clip.y + clip.height + 1 || k.x + k.width > clip.x + clip.width + 1) throw new Error(`${was} passt nicht in ${clip.width} × ${clip.height}`);
  };
  await e.sicht.evaluate(`(${VORLAGENKNOPF}).scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 500)); return true;`);
  const liste = `[...document.querySelectorAll(".setting-item-name")].find((n) => n.textContent.trim() === "LLM endpoints" && n.checkVisibility()) ?? (${VORLAGENKNOPF})`;
  const vorlagenUnten = await e.sicht.evaluate<number>(`return (${VORLAGENKNOPF}).getBoundingClientRect().bottom - (${liste}).getBoundingClientRect().top;`);
  // Liegt die Überschrift zu weit über den Knöpfen, rückt der Ausschnitt so weit hinunter, dass die Knöpfe unten stehen.
  await stellen(vorlagenUnten > SEQUENZ.hoehe - 24 ? VORLAGENKNOPF : liste, `[${VORLAGENKNOPF}]`, "Vorlagenknopf");
  await zeigerWeg(e.sicht);

  let aktiv = e.sicht;
  let offen = true;
  const cdp = bewacht(() => aktiv, () => (offen && e.eigenesFenster ? [l.ws, e.sicht] : [l.ws]));
  const klicks: { key: string; x: number; y: number }[] = [];
  let ghost = "";
  let wartezeit = 0;
  const zeileDrin = `[${URL_FELD}, (${ZEILE}).querySelector(".okit-ep-status"), (${ZEILE}).querySelector(".okit-ep-state"), ${MODELLWAHL}]`;
  const schritte: Schritt[] = [
    {
      key: "LM Studio", kind: "key", target: "preset", halt: 0.8,
      aktion: async () => {
        const p = await vorlageKlicken(l, e.sicht);
        klicks.push({ key: "LM Studio", x: Number(((p.x - clip.x) / clip.width).toFixed(4)), y: Number(((p.y - clip.y) / clip.height).toFixed(4)) });
        await sleep(800);
        await e.sicht.evaluate(`(${ZEILE}).scrollIntoView({ block: "start" }); await new Promise((r) => setTimeout(r, 400)); return true;`);
        await stellen(ZEILE, zeileDrin, "neue Zeile");
      },
    },
    { key: "Modell", kind: "key", target: "model", halt: 1.2, aktion: () => modellWaehlen(l, e.sicht) },
    {
      key: "Notiz", kind: "key", target: "note", halt: 1.4,
      aktion: async () => {
        await einstellungenZu(l);
        offen = false;
        aktiv = l.ws;
        await requireVisible(l.ws);
        await l.ws.evaluate(`const ed = app.workspace.activeEditor.editor; ed.focus(); ed.setCursor({ line: ed.lastLine(), ch: 0 }); return true;`);
        await warte(l.ws, `app.workspace.activeEditor.editor.cm.hasFocus`, "der Editor hat keinen Fokus");
        Object.assign(clip, { x: notiz.x, y: notiz.y });
      },
    },
    { key: GETIPPT, kind: "text", target: "editor", halt: 0.2 },
    {
      key: "VORSCHLAG", kind: "key", target: "ghost", halt: 2.5,
      aktion: async () => {
        const t0 = Date.now();
        ghost = await vorschlag(l.ws, clip);
        wartezeit = Date.now() - t0 - 1500;
      },
    },
  ];
  const stand = Object.fromEntries(NACHBARN.map((id) => [id, nachbarStand(id)]));
  const herk: Record<string, unknown> = {
    ...herkunft, license: "AGPL-3.0-or-later", theme: "Standard dunkel (Obsidian)", inhalt: "erfundene Notiz aus docs/images/fixture/listing, Vorschlag vom Modell",
    modell: MODELL, nachbarn: stand, klicks,
  };
  const scale = SEQUENZ.dichte / (await l.ws.evaluate<number>("return window.devicePixelRatio;"));
  const ziel = join(OUT_DIR, SEQUENZ.name);
  const listenSchrift = await schriftAn(e.sicht, ".setting-item-name");
  const ergebnis = await aufnehmen(cdp, SEQUENZ.name, schritte, { outDir: ziel, modus: "schritt", clip, scale, anschlag: 0.08, vorhalt: 1.2, herkunft: herk });
  herk["wartezeit_ms"] = wartezeit;
  if (!ghost) throw new Error("kein Vorschlag, nichts geschrieben");
  const daten = JSON.parse(readFileSync(join(l.vault, ".obsidian", "plugins", PLUGIN_ID, "data.json"), "utf-8")) as { endpoints: { apiKey?: string; model?: string }[] };
  if (daten.endpoints.length !== 1 || daten.endpoints[0]?.apiKey || daten.endpoints[0]?.model !== MODELL) throw new Error("data.json passt nicht zum Bild");
  await warte(l.ws, `!app.plugins.plugins[${q(GHOSTLINE)}].settings.choice?.endpointId`, "in Ghostline wurde ein Endpunkt gewählt");
  const schrift = await sequenzSchrift(l.ws, () => Promise.resolve(Math.min(listenSchrift, notizSchrift)), ergebnis.pixel_je_css);
  await tasteSenden(l.ws, "ESC");
  return ergebnisSchreiben(ziel, { ...ergebnis, ...schrift });
}

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------

const DESKTOP = [SEQUENZ.name, ...Object.keys(STANDBILDER)];
const MOBIL = Object.keys(STANDBILDER).map((n) => `${n}-mobil`);
const ALLE = [...DESKTOP, ...MOBIL];
/** Diese Motive brauchen einen echten Vorschlag, also ein geladenes Modell. */
const MIT_MODELL = [SEQUENZ.name, "verbraucher"];

async function main(): Promise<void> {
  if (argv.includes("--list")) { console.log(ALLE.join("\n")); return; }
  const port = Number(flag("--port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 9222) throw new Error("--port <1024-65535> ist Pflicht (Port der eigenen Zweitinstanz, nie 9222).");
  const nur = flag("--only")?.split(",");
  const unbekannt = (nur ?? []).filter((n) => !ALLE.includes(n));
  if (unbekannt.length > 0) throw new Error(`Unbekanntes Motiv ${unbekannt.join(", ")}; bekannt: ${ALLE.join(", ")}`);
  const dran = ALLE.filter((n) => !nur || nur.includes(n));
  const vault = stagingVaultDir(REPO_NAME);
  if (!existsSync(join(vault, ".obsidian"))) throw new Error(`${vault} fehlt: erst npm run shots -- --setup`);
  requireEigenerBuild(join(vault, ".obsidian", "plugins", PLUGIN_ID, "main.js"), join(cwd(), "main.js"));
  for (const id of NACHBARN) nachbarStand(id);
  const ziel = await zielLesen();
  ausgabenSaeubern();
  const schliesseDurchreicher = await durchreicher(ziel);

  const haenge = async (): Promise<Cdp> => {
    const c = await attachTo("workspace", port, REPO_NAME);
    if (!c) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${REPO_NAME}" auf Port ${port}.`);
    await requireVisible(c);
    console.log(`Instanz: ${(await bereiteInstanzVor(c, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" })).hinweis}`);
    return c;
  };

  let l: Lauf | null = null;
  let fehler = 0;
  try {
    if (dran.some((n) => MIT_MODELL.includes(n))) await modellGeladen();
    installiereAbbruch();
    l = { ws: await haenge(), vault, einstellungen: null, mobil: false };
    const lauf = l;
    const herkunft = await herkunftAus(lauf.ws, cwd(), PLUGIN_ID);
    const bereit = async (): Promise<void> => {
      await lauf.ws.evaluate(`for (const [k, v] of [["showRibbon", false], ["readableLineLength", false], ["showInlineTitle", true]]) app.vault.setConfig(k, v); return true;`);
      await dunkelBereit(lauf.ws, { zoom: 1 });
    };

    await mitAufraeumen(async () => {
      await bereit();
      for (const name of dran) {
        try {
          console.log(`  … ${name}`);
          if (name === SEQUENZ.name) {
            console.log(`  ✓ ${await sequenz(lauf, herkunft)}`);
            continue;
          }
          const mobil = name.endsWith("-mobil");
          if (mobil && !lauf.mobil) {
            await einstellungenZu(lauf);
            lauf.mobil = true;
            lauf.ws = await mobilEin(lauf.ws, haenge, { dichte: 4, breite: TELEFON.width, hoehe: TELEFON.height });
            await bereit();
          }
          const box = await (STANDBILDER[name.replace(/-mobil$/, "")] as (x: Lauf) => Promise<Rect>)(lauf);
          const sicht = lauf.einstellungen?.sicht ?? lauf.ws;
          const motiv: Motiv<Cdp> = { name, mobil, hauptstelle: "[data-listing='haupt']", run: () => Promise.resolve(box) };
          const fenster = sicht === lauf.ws ? [sicht] : [lauf.ws, sicht];
          console.log(`  ✓ ${await nimmMotiv(bewacht(() => sicht, () => fenster), motiv, { outDir: OUT_DIR, dichte: mobil ? 4 : 3, herkunft })}`);
        } catch (err) {
          fehler++;
          console.log(`  ✗ ${name}: ${(err as Error).message}\n    letzter Schritt: ${letzterSchritt}`);
        }
      }
    }, async () => {
      try {
        spur("Aufräumen");
        await einstellungenZu(lauf).catch(() => undefined);
        if (lauf.mobil) { await mobilAus(lauf.ws); lauf.ws = await haenge(); }
        for (const id of [...NACHBARN, PLUGIN_ID]) await aus(lauf, id);
        for (const id of NACHBARN) rmSync(join(vault, ".obsidian", "plugins", id), { recursive: true, force: true });
        await lauf.ws.evaluate(`
          await app.plugins.loadManifests();
          for (const [k, v] of [["showRibbon", true], ["readableLineLength", true], ["theme", "moonstone"]]) app.vault.setConfig(k, v);
          app.updateTheme();
          return true;
        `);
        buildVault({ repoRoot: cwd(), vaultDir: vault, fixtureDir: join(cwd(), "docs/images/fixture"), pluginId: PLUGIN_ID });
        await ein(lauf, PLUGIN_ID);
      } catch (err) {
        fehler++;
        console.log(`  ✗ Vault steht nicht wieder wie vorher: ${(err as Error).message}`);
      }
    }, "Vault zurückstellen");
  } finally {
    l?.ws.close();
    await schliesseDurchreicher();
  }
  if (fehler > 0) throw new Error(`${fehler} Motiv(e) offen`);
  console.log("\nJetzt die Bilder ANSEHEN.");
}

main().then(() => exit(0), (e: Error) => { console.error(rein(e.message)); exit(1); });
