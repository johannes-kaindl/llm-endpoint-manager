/**
 * GUI-Smoke — faehrt die 9 Pruefpunkte aus docs/SMOKE.md gegen ein LAUFENDES Obsidian
 * (CORE-TEST-02 b), Zweitinstanz-Rezept aus der Dach-AGENTS.md § Staging-Vaults.
 *
 * A1-A5: Schluesselbund (Settings-Tab, Preset, Token setzen/entfernen, Endpunkt entfernen).
 * B1-B3: API (list/resolve/models) gegen einen im Treiber selbst laufenden Fake-Endpunkt
 *        (koda-agent-Muster `startFakeEndpoint`) — unabhaengig davon, ob irgendwo ein
 *        echter LLM-Server laeuft.
 * C1:    Restricted-Mode-Guard eines frischen Zweitinstanz-Profils.
 *
 * ## Zweitinstanz (eigenes Profil, eigener Port — NICHT die reguläre Instanz anfassen)
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz, hält den Lock (`--exclusive focus`, davor, mit `export`)
 * und räumt auf; das Rezept steht nur dort. Für diesen Treiber: `REPO=llm-endpoint-manager PORT=9395` (Port als Vorschlag, jeder freie geht).
 *
 * Vertrauensdialog und Restricted Mode eines frischen Profils erledigt `bereiteInstanzVor`
 * (Brücke) vor der ersten Messung; C1 meldet ihren `hinweis`. Der erste Lauf nach der
 * Profilanlage ist ein Aufwärmlauf und zählt nicht.
 *
 * Bilanz in vier Zuständen (CORE-TEST-19): grün · rot · übersprungen · nichts gemessen. Nenner ist
 * `PUNKTE`; ein Punkt, der nie aufgezeichnet wurde (Abbruch), zählt als „nichts gemessen".
 *
 * Typen: `tsconfig.scripts.json` (im `gate` ueber `npm run typecheck:scripts`).
 */
import { readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cwd } from "node:process";

import { Cdp, attachTo, beimAbbruch, bereiteInstanzVor, clickReal, istAbgebrochen, messeAlleEinstellungsSeiten, pollUntil, requireVisible, schliesseEinstellungen } from "../../../tools/obsidian-cdp/cdp.js";
import { startLlmStub, type LlmStub } from "../../../tools/obsidian-cdp/llm-stub.js";
import { zeichnePflicht } from "../../../tools/obsidian-cdp/pflichtpunkte.js";
import { createBilanz, parseArgs, runDriver } from "../../../tools/obsidian-cdp/bilanz.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";

const REPO_NAME = "llm-endpoint-manager";
const PLUGIN_ID = "llm-endpoint-manager";
const REPO_ROOT = cwd();
const FIXTURE_DIR = join(REPO_ROOT, "fixtures/vault");

const PUNKTE = [
  "C1 Restricted-Mode-Guard (Plugin nach setEnable geladen)",
  "C2 Keine liegen gebliebenen Test-Endpunkte aus einem abgebrochenen Vorlauf",
  "A1 Settings-Tab offen, Adder-Zeile leer",
  "A2 Preset LM Studio → Zeile localhost:1234, openai, chat/vision, KEIN embedding",
  "L1 Vorlage LM Studio: die neue Zeile trägt Backend lmstudio, die Plugin-API gibt es mit aus (damit geht Top K hinaus)",
  "A3 Token setzen → secretStorage=sk-test, data.json ohne sk-test, Zeile „Token gespeichert“",
  "A4 Token entfernen → Secret null, Zeile zeigt Passwortfeld",
  "A5 Endpunkt entfernen → Secret null, Liste leer",
  "B1 api.list({capability:\"embedding\"}) → genau der Fake-Eintrag",
  "B2 api.resolve(\"chat\",{caller}) → config.url=Fake-Server, Konsumenten-Übersicht zeigt gui-smoke — chat",
  "B3 Fake-Server stoppen → no-endpoint; innerhalb TTL trotz Neustart weiter no-endpoint (Cache); api.models(force) wieder erreichbar",
  "D1 Modellblock sichtbar — Zeile für verdigado-pro",
  "E1 Zusatzzeile: Bezeichnung, Protokoll, Fähigkeiten, Aktiv sind sichtbar beschriftet",
  "F1 Hilfe-Zeile ist die erste Zeile, sichtbar, mit „Open documentation“ und bug-Knopf",
  "D2 Familie für ein Alias setzen → nach Neuladen der Settings wieder da",
  "D3 „Erkennen“ gegen Fake-LM-Studio liefert lmstudio (nur Lesen, kein Modell-Load)",
  "G1 Preset Apple Intelligence (on-device) → Zeile mit transport=shortcuts, Kurzbefehl-Name, KEIN HTTP-Ziel, Modellzeile apple-fm (displayFamily) und Modellblock aus Kit-Daten",
  "G2 Filter-Default: list() ohne transports-Opt-in zeigt apple-shortcuts NICHT, list({transports:[\"shortcuts\"]}) UND resolve() bleibt bei http; der Opt-in-Eintrag traegt displayFamily apple-fm",
  "G3 api.modelList am Apple-Endpunkt liefert die eingetragene Zeile apple-fm (keine leere Liste, also kein Hinweis „keine Liste“ in der Kit-Modellzeile), ohne Netz",
  "H1 Verwaiste Schlüsselbund-Einträge: Zeile mit Zahl und Knopf „Clean up“, Bestätigung, danach Eintrag gelöscht und Zeile weg",
  "I1 Preset Anthropic (Claude API) → Zeile mit provider/transport/backend anthropic, chat+vision, Hinweis zum Schlüssel sichtbar; die Knopfreihe der Vorlagen bricht um und liegt ganz im Fenster",
  "I2 Claude-Endpunkt gegen den Anthropic-Stub: Schlüssel setzen → Status grün, Modelle aus /v1/models, Stub sah x-api-key und anthropic-version; list()/resolve() ohne Opt-in zeigen ihn nie, mit Opt-in ja",
  "I3 Ungültiger Schlüssel → Status rot mit dem Text „Access denied — API key missing or invalid.“ (EN) bzw. dem deutschen Gegenstück",
  "L1 Claude-Karte mit Modell: die Zeile zeigt „Context: max 200,000 tokens“ (max_input_tokens aus dem Anthropic-Stub, genau eine Anfrage GET /v1/models?limit=1000 mit x-api-key); ein Modell ohne Zahl bekommt keine Zeile",
  "M1 api.modelList am laufenden Plugin: gestoppter Server {[], false}, Server ohne Liste {[], true}, Server mit Liste sortiert und erreichbar; models() bleibt in beiden Fällen []",
  "J1 URL in einer unteren Endpunkt-Zeile tippen, dann das Schlüsselfeld anklicken: die Eingabe ist übernommen, die Scrollposition bleibt, der Fokus liegt im Schlüsselfeld derselben Zeile",
  "J2 URL in einer unteren Endpunkt-Zeile tippen, dann neben das Feld tippen (kein Feld): die Eingabe ist übernommen, die Scrollposition bleibt, der Fokus springt nicht in ein Feld der ersten Zeile",
  "K1 embedding an einem Chat-Modell → roter Hinweis unter den Fähigkeiten mit dem Modellnamen (Modelltyp vom Server, Fake-LM-Studio mit llm und embedding)",
  "K2 embedding an einem Embedding-Modell desselben Servers → kein Hinweis (und der Server wurde für beide Zeilen gefragt)",
  "K3 embedding an einem Modell, dessen Server nicht antwortet → gelber Hinweis „nicht prüfbar“, kein roter",
  "K4 Mit Marke in data.json: ein bewusst an einem Chat-Modell gesetztes embedding bleibt nach dem Neuladen des Plugins stehen (die Bereinigung läuft einmal je Bestand)",
  "K5 Ohne Marke und ohne stummen Server: nach dem Neuladen nimmt das Plugin embedding vom Chat-Modell (LM Studio sagt llm), das Embedding-Modell behält es, die Marke steht danach",
  "N1 „Never steps in“ am zweiten Endpunkt (Klick): data.json trägt neverFallback, resolve(\"chat\") liefert bei totem erstem Endpunkt keinen Ersatz, die Zeile sagt „Not used automatically“; Haken weg → resolve liefert den zweiten",
  "N2 Bild-Server (comfy) mit Fähigkeit chat zeigt die Warnung",
  "P1 Modellprofil im Tab anlegen, Temperatur und Denkstufe setzen, in der Modellzeile zuweisen: data.json und api.profileFor tragen beides",
  "P2 Name ändern und in das Feld Temperatur wechseln: das Neuzeichnen lässt den Fokus dort",
  "L2 Zeile ohne Backend, Profil mit Top K zugewiesen: die Profilkarte nennt Endpunkt, Wert und das Feld Backend",
  "P3 data.json ohne `profiles` von außen (ältere Fassung auf einem zweiten Gerät): die Profile bleiben und stehen wieder in der Datei",
  "Z1 Adresse eines Endpunkts mit Token auf einen anderen Server ändern: die Zeile nennt es, die API gibt kein Token heraus, „Use it here too“ gibt es frei",
  "X1 data.json von außen vor dem ersten eigenen Speichern: eine ältere Datei bleibt ohne Wirkung",
  "X2 data.json von außen vor dem ersten eigenen Speichern: eine neuere Datei wird übernommen",
  "V1 Bild-Dropdown je Modellzeile: „ja“ wird als visionChoice gespeichert und steht nach dem Neuladen des Plugins noch da",
  "V2 Bild-Dropdown: „nein“ gespeichert, „automatisch“ entfernt das Feld aus data.json",
  "S1 Sicherheit: eine Adresse mit Zugangsdaten wird nicht gespeichert, meldet sich und löst keine Anfrage aus",
  "I4 Import über die API: ein gesperrter Eintrag, der neu automatisch benutzt würde, löst die Meldung aus (Gegenprobe: Import ohne Sperre meldet nichts)",
  "U1 Kein waagrechter Überlauf in den Einstellungen (Desktop)",
  "U2 Überlauf-Gegenprobe wirkt",
] as const;
const bilanz = createBilanz({ punkte: PUNKTE });
const { record, abschluss } = bilanz;

const q = (s: unknown): string => JSON.stringify(s);
// `deleteSecret` statt `setSecret(id, "")`: das Leeren lässt den Meta-Eintrag im Schlüsselbund stehen (Task „Treiber-Skripte räumen ihren Platzhalter-Schlüssel nicht ab“).
const SECRET_WEG = (idAusdruck: string): string =>
  `{ const s = app.secretStorage; if (typeof s.deleteSecret === "function") await s.deleteSecret(${idAusdruck}); else await s.setSecret(${idAusdruck}, ""); }`;

/** Fake-Server auf dem zentralen LLM-Stub; `stub.start()` belegt nach `close()` denselben Port (B3). */
interface FakeServer { url: string; stub: LlmStub; close: () => Promise<void> }

// --- Fake-Endpunkt (koda-agent-Muster) -------------------------------------------------
/**
 * Eigener Mini-HTTP-Server statt eines evtl. laufenden echten LLM-Servers: die B-Punkte
 * pruefen die API-Schicht (list/resolve/models, Cache), nicht einen echten Provider. Ein
 * fester Port waere zerbrechlich (belegt/frei je nach Rechner) — `listen(0, …)` laesst das
 * OS einen freien waehlen, `close()` gibt ein Promise, weil B3 denselben Server-Zustand
 * (Port) fuer die Wieder-Erreichbarkeits-Probe braucht.
 */
async function startFakeEndpoint(): Promise<FakeServer> {
  const stub = await startLlmStub({ models: ["smoke-model"] });
  return { url: stub.url, stub, close: () => stub.stop() };
}

/** Eigener Mini-Server statt eines evtl. laufenden echten LM Studio — D3 prueft nur den
 *  Erkennungspfad (`/api/config` → 404, `/api/v1/models` → Treffer), reiner Lesevorgang, kein
 *  Modell-Load (Auftragsregel 12: „Im Smoke nur gegen die Endpunkte, die der Treiber ohnehin
 *  anlegt"). `model` muss in der zurueckgegebenen Liste stehen — `probeEndpoint`/`parseLmStudioV1`
 *  matcht per `id`, ein Treffer ohne passende ID gilt als „nicht gefunden" (siehe capabilities.ts). */
async function startFakeLmStudio(): Promise<FakeServer> {
  const stub = await startLlmStub({ models: ["smoke-model"], lmStudioV1: { capabilities: {} } });
  return { url: stub.url, stub, close: () => stub.stop() };
}

// --- Settings-Stelle: Modal (< 1.13) oder eigenes Fenster (>= 1.13) --------------------
/** Uebernommen aus anysource-sideloader/scripts/gui-smoke.ts (Modal-vs-eigenes-Fenster-
 *  Unterscheidung), 2026-09-15 — Obsidian 1.13 macht aus den Einstellungen ein eigenes
 *  Fenster ohne `window.app`; DOM-Pruefungen laufen deshalb ueber `stelle`, Zustands-
 *  Pruefungen (Plugin-Settings, Secrets, API) immer ueber die Workspace-Verbindung `cdp`. */
interface SettingsStelle {
  cdp: Cdp;
  eigenesFenster: boolean;
  el: (ausdruck: string) => string;
}
async function settingsStelle(cdp: Cdp, port: number): Promise<SettingsStelle | null> {
  const alsModal = await cdp.evaluate<boolean>(`return Boolean(document.querySelector(".modal.mod-settings"));`);
  if (alsModal) {
    return {
      cdp,
      eigenesFenster: false,
      el: (ausdruck) => `(() => { const root = document.querySelector(".modal.mod-settings"); if (!root) return null; return (${ausdruck}) ?? null; })()`,
    };
  }
  const fenster = await attachTo("settings", port, REPO_NAME);
  if (!fenster) return null;
  return {
    cdp: fenster,
    eigenesFenster: true,
    el: (ausdruck) => `(() => { const root = document.body; return (${ausdruck}) ?? null; })()`,
  };
}

async function openSettings(cdp: Cdp, port: number): Promise<SettingsStelle> {
  await cdp.evaluate(`
    app.setting.open();
    await new Promise((r) => setTimeout(r, 500));
    app.setting.openTabById(${q(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 1000));
    return true;
  `);
  const stelle = await settingsStelle(cdp, port);
  if (!stelle) throw new Error("Kein Einstellungen-Fenster/Modal gefunden.");
  if (stelle.eigenesFenster) await requireVisible(stelle.cdp).catch(() => undefined);
  return stelle;
}

function closeSettings(cdp: Cdp, stelle: SettingsStelle): void {
  if (stelle.eigenesFenster) stelle.cdp.close();
  else void schliesseEinstellungen(cdp);
}

/** Settings-Ansicht neu aufbauen (nach einer Mutation, damit ein Re-Render sicher gesehen
 *  wird) — schliesst dabei die VORHERIGE Verbindung, wenn sie ein eigenes Fenster war, sonst
 *  bleibt eine verwaiste WebSocket-Verbindung auf demselben Fenster offen. */
async function reopenSettings(cdp: Cdp, port: number, previous: SettingsStelle | null): Promise<SettingsStelle> {
  if (previous?.eigenesFenster) previous.cdp.close();
  return openSettings(cdp, port);
}

// --- Kleine DOM-Helfer (immer ueber stelle.el) ------------------------------------------
async function count(stelle: SettingsStelle, selector: string): Promise<number> {
  const r = await stelle.cdp.evaluate<{ n: number | null }>(`return { n: ${stelle.el(`root.querySelectorAll(${q(selector)}).length`)} };`);
  return r.n ?? 0;
}

/** Ein `.clickable-icon`-Button einer Zeile ueber sein `aria-label` treffen (das `setTooltip`
 *  auf `extraSettingsEl` setzt) statt ueber seine Position — die Reihenfolge der Icons haengt
 *  von asynchron nachgeladenen Elementen ab (Modell-Refresh-Knopf laedt erst nach dem
 *  Cache-Promise), Text ist stabil. `text` matcht exakt gegen EN- oder DE-String. */
async function clickIconByLabel(stelle: SettingsStelle, rowExpr: string, textEn: string, textDe: string): Promise<boolean> {
  return (await stelle.cdp.evaluate<{ ok: boolean }>(`
    const row = ${stelle.el(rowExpr)};
    if (!row) return { ok: false };
    const btn = Array.from(row.querySelectorAll(".clickable-icon")).find((b) => {
      const label = b.getAttribute("aria-label") || "";
      return label === ${q(textEn)} || label === ${q(textDe)};
    });
    if (!btn) return { ok: false };
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return { ok: true };
  `)).ok;
}

function setup(): void {
  const vaultDir = stagingVaultDir(REPO_NAME);
  const log = buildVault({ repoRoot: REPO_ROOT, vaultDir, fixtureDir: FIXTURE_DIR, pluginId: PLUGIN_ID });
  console.log(`Staging-Vault gebaut: ${vaultDir}`);
  for (const l of log) console.log(`  · ${l}`);
  console.log(
    "\nZweitinstanz starten (Rezept im Dateikopf), dann:\n" +
    "  npm run smoke:gui -- --port 9395",
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has("setup")) { setup(); return; }
  const port = Number(args.value("port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("--port <1024-65535> ist Pflicht (kein Standardport: 9222 gehoert der regulaeren Instanz). Beispiel: npm run smoke:gui -- --port 9395");
  }

  console.log(`GUI-Smoke llm-endpoint-manager — Obsidian auf Port ${port}`);
  const cdp = await attachTo("workspace", port, REPO_NAME);
  if (!cdp) {
    throw new Error(
      `Kein Obsidian-Hauptfenster auf Port ${port} fuer Vault „${REPO_NAME}". ` +
      "Laeuft die Zweitinstanz mit --remote-debugging-port? (siehe Kopfkommentar)",
    );
  }

  let fake: FakeServer | null = null;
  let fakeLm: FakeServer | null = null;
  let kindServer: FakeServer | null = null;
  let claudeStub: LlmStub | null = null;
  let settings: SettingsStelle | null = null;
  const warnungen: string[] = [];
  // Zwei Zustandssorten ueberleben einen Ctrl-C mitten im Lauf, das `finally` unten nie: der
  // Fake-Endpunkt in `settings.endpoints` (data.json des Vaults) und ein per A3 geschriebenes
  // Klartext-Token im echten macOS-Schluesselbund (`app.secretStorage`, keyed auf
  // `${PLUGIN_ID}-${epId}`) — die zufaellige `epId` macht diesen Eintrag ohne den Handler
  // dauerhaft verwaist: kein kuenftiger Lauf generiert je wieder dieselbe UUID, um ihn zu finden.
  let activeSecretId: string | null = null;
  // Abbruch-Modul der Bruecke (Welle 21): das Modul sperrt den Hauptzweig, ruft diesen Schritt und druckt die Bilanz.
  // Idempotent: derselbe Schritt laeuft im Normalweg ueber `schliesse()` im `finally`.
  const zustandZurueck = async (): Promise<void> => {
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}]?.controller;
      if (p) { p.settings.endpoints = []; await p.saveSettings(); }
      ${activeSecretId ? SECRET_WEG(q(activeSecretId)) : ""}
      return true;
    `).catch(() => { console.log("  ! Aufraeumen im Renderer fehlgeschlagen — data.json/Schluesselbund von Hand pruefen"); });
  };
  const zustand = beimAbbruch(zustandZurueck, "Test-Endpunkte und Schluesselbund-Eintrag zuruecksetzen");

  try {
    await requireVisible(cdp);

    const vaultInfo = await cdp.evaluate<{ name: string; basePath: string; configDir: string }>(`
      return window.app ? { name: app.vault.getName(), basePath: app.vault.adapter.basePath, configDir: app.vault.configDir } : { name: "", basePath: "", configDir: "" };
    `);
    if (!vaultInfo.name) throw new Error("Obsidians `app` ist im Renderer nicht erreichbar.");
    console.log(`Vault: ${vaultInfo.name} (${vaultInfo.basePath})\n`);

    // Build-Herkunft VOR jeder Messung pruefen (CORE-TEST-02 g): ein gruener Lauf gegen einen
    // Store-Build oder einen veralteten Deploy ist schlimmer als kein Lauf, weil er nicht
    // untersucht wird (Dach-Lesson 2026-08-30: 69/150 gruene Punkte liefen auf einem
    // Store-Build, weil `manifest.version` fuer Store- vs. Repo-Build blind ist). Bricht bei
    // "fehlt"/"store-installiert"/"fremd" hart ab; bei "ungeklaert" (kein Store-Suffix, aber
    // auch kein sha1-Beweis) sammelt `melde` die Warnung fuer die Abschlusszeile.
    requireEigenerBuild(
      join(vaultInfo.basePath, vaultInfo.configDir, "plugins", PLUGIN_ID, "main.js"),
      join(REPO_ROOT, "main.js"),
      (m) => warnungen.push(m),
    );

    // --- C1: Restricted-Mode-Guard -------------------------------------------------
    console.log("C · Zweitinstanz-Grundlage");
    // Vertrauensdialog, Restricted Mode und Plugin-Laden einer frischen Instanz: zentrale Bruecke
    // (nichts angefasst, wenn der Vault nicht REPO_NAME heisst).
    const instanz = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
    // Plugin neu laden, BEVOR irgendetwas gemessen wird: Obsidian haelt main.js im Speicher,
    // ein frisch deploytes Bundle wirkt sonst erst nach einem manuellen Reload (koda-agent-
    // Lehre, LESSONS 2026-09-03).
    await cdp.evaluate(`
      try {
        await app.plugins.disablePlugin(${q(PLUGIN_ID)});
        await app.plugins.enablePlugin(${q(PLUGIN_ID)});
      } catch { /* wird unten als nicht geladen gemeldet */ }
      return true;
    `);
    const geladen = (await cdp.evaluate<{ g: boolean }>(`return { g: Boolean(app.plugins.plugins[${q(PLUGIN_ID)}]) };`)).g;
    record("C1 Restricted-Mode-Guard (Plugin nach setEnable geladen)", geladen, geladen ? `Vault ${vaultInfo.name} — ${instanz.hinweis}` : `app.plugins.plugins.${PLUGIN_ID} fehlt — ${instanz.hinweis}`);
    if (!geladen) throw new Error("Ohne geladenes Plugin ist jeder weitere Punkt gegenstandslos.");

    // Frischer Ausgangszustand: alle evtl. vom letzten Lauf verbliebenen Endpunkte weg. Ein
    // nicht-leeres Array an dieser Stelle ist der einzige nach aussen sichtbare Rest eines per
    // Ctrl-C abgebrochenen Vorlaufs (der Schluesselbund-Eintrag aus A3 ist UUID-keyed und ohne
    // Listing-API von hier aus nicht auffindbar — der Handler unten verhindert seine Entstehung
    // direkt, statt sie hinterher zu erkennen).
    const vorher = await cdp.evaluate<number>(`return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.length;`);
    record(
      "C2 Keine liegen gebliebenen Test-Endpunkte aus einem abgebrochenen Vorlauf",
      vorher === 0,
      vorher === 0 ? "Liste war leer" : `${vorher} Endpunkt(e) gefunden und weggeraeumt`,
    );
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      p.settings.endpoints = [];
      await p.saveSettings();
      return true;
    `);

    // --- A1-A5: Schluesselbund --------------------------------------------------------
    console.log("\nA · Schlüsselbund");
    settings = await openSettings(cdp, port);

    const adderRows = await count(settings, ".okit-ep-row");
    const adderUrl = await settings.cdp.evaluate<{ v: string | null }>(`return { v: ${settings.el(`root.querySelector(".okit-ep-row input[type=text]")`)} ? ${settings.el(`root.querySelector(".okit-ep-row input[type=text]")`)}.value : null };`);
    record("A1 Settings-Tab offen, Adder-Zeile leer", adderRows === 1 && adderUrl.v === "", `${adderRows} .okit-ep-row, Adder-URL=${q(adderUrl.v)}`);

    // A2 — Preset "LM Studio" klicken.
    const presetOk = await clickReal(settings.cdp, settings.el(`Array.from(root.querySelectorAll("button")).find((b) => b.textContent.trim() === "LM Studio")`));
    const nachPreset = await pollUntil<{ ok: boolean }>(settings.cdp, `return (${settings.el(`root.querySelectorAll(".okit-ep-row").length`)}) === 2 ? { ok: true } : null;`, 8000, 300);
    const ep0 = await cdp.evaluate<{ url: string; provider: string; caps: string[]; id: string } | null>(`
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints[0];
      return e ? { url: e.url, provider: e.provider, caps: [...e.capabilities].sort(), id: e.id } : null;
    `);
    const capsOk = ep0 !== null && JSON.stringify(ep0.caps) === JSON.stringify(["chat", "vision"]);
    record(
      "A2 Preset LM Studio → Zeile localhost:1234, openai, chat/vision, KEIN embedding",
      presetOk && nachPreset !== null && ep0?.url === "http://localhost:1234" && ep0.provider === "openai" && capsOk,
      `Klick=${presetOk}, Zeile=${JSON.stringify(ep0)}`,
    );
    const l1 = await cdp.evaluate<{ zeile: string | null; api: string | null }>(`
      const pl = app.plugins.plugins[${q(PLUGIN_ID)}];
      const e = pl.controller.settings.endpoints[0];
      const a = (await pl.api.list({ capability: "chat" })).find((x) => x.id === e?.id);
      return { zeile: e?.backend ?? null, api: a?.backend ?? null };
    `);
    record(PUNKTE.find((x) => x.startsWith("L1"))!, l1.zeile === "lmstudio" && l1.api === "lmstudio", JSON.stringify(l1));
    if (!ep0) throw new Error("A2 fehlgeschlagen — ohne Endpunkt sind A3-A5 gegenstandslos.");
    const epId = ep0.id;
    activeSecretId = `${PLUGIN_ID}-${epId}`; // ab hier kann A3 jederzeit den Schluesselbund schreiben

    // A3 — Token setzen.
    const secretTyped = await settings.cdp.evaluate<{ ok: boolean }>(`
      const pw = ${settings.el(`root.querySelector(".okit-ep-row input[type=password]")`)};
      if (!pw) return { ok: false };
      pw.focus();
      pw.value = "sk-test";
      pw.dispatchEvent(new Event("input", { bubbles: true }));
      pw.dispatchEvent(new Event("blur", { bubbles: true }));
      return { ok: true };
    `);
    const secretSet = await pollUntil<{ ok: boolean }>(cdp, `
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(epId)});
      return e && e.secretId ? { ok: true } : null;
    `, 8000, 300);
    const secretVal = await cdp.evaluate<{ v: string | null }>(`
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(epId)});
      const v = e && e.secretId ? await app.secretStorage.getSecret(e.secretId) : null;
      return { v: v ?? null };
    `);
    const vaultDirForFile = stagingVaultDirSafe();
    let dataJsonClean = true;
    let dataJsonDetail = "data.json nicht geprueft (STAGING_VAULTS_DIR fehlt)";
    if (vaultDirForFile) {
      try {
        const raw = readFileSync(join(vaultDirForFile, ".obsidian", "plugins", PLUGIN_ID, "data.json"), "utf-8");
        dataJsonClean = !raw.includes("sk-test");
        dataJsonDetail = dataJsonClean ? "data.json enthaelt kein sk-test" : "data.json ENTHAELT sk-test!";
      } catch (e) { dataJsonDetail = `data.json nicht lesbar: ${(e as Error).message}`; }
    }
    // Die Zeile rendert erst NACH afterSecret()s Kette (save → reconnect → rerender) neu —
    // der State-Poll oben (secretSet) kann bereits durchkommen, bevor rerender() fertig ist.
    // Gepollt statt einmal gelesen, sonst ist der Punkt an einem Zeitfenster rot, das nichts
    // mit dem Plugin zu tun hat (gemessen 2026-09-15, erster Lauf nach Plugin-Reload).
    const secretRowText = await pollUntil<{ t: string }>(settings.cdp, `
      const t = ${settings.el(`root.querySelector(".okit-ep-secret") ? root.querySelector(".okit-ep-secret").textContent : null`)};
      return t ? { t } : null;
    `, 8000, 300) ?? { t: null as unknown as string };
    const savedTextOk = secretRowText.t === "token saved" || secretRowText.t === "Token gespeichert";
    record(
      "A3 Token setzen → secretStorage=sk-test, data.json ohne sk-test, Zeile „Token gespeichert“",
      secretTyped.ok && secretSet !== null && secretVal.v === "sk-test" && dataJsonClean && savedTextOk,
      `getSecret=${q(secretVal.v)} · ${dataJsonDetail} · Zeilentext=${q(secretRowText.t)}`,
    );

    // A4 — Token entfernen. Der Knopf traegt kein stabiles Klassenmerkmal (extraButton
    // "key-round"), wohl aber ein `aria-label` aus `setTooltip` — darüber treffen statt
    // über die Position (die Reihenfolge der Icons haengt vom asynchron nachgeladenen
    // Modell-Refresh-Knopf ab, siehe clickIconByLabel).
    const clearOkResult = await clickIconByLabel(settings, `root.querySelector(".okit-ep-row")`, "Remove token", "Token entfernen");
    const clearOk = { ok: clearOkResult };
    const secretCleared = await pollUntil<{ ok: boolean }>(cdp, `
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(epId)});
      return e && !e.secretId ? { ok: true } : null;
    `, 8000, 300);
    const secretValAfterClear = await cdp.evaluate<{ v: string | null }>(`
      const v = await app.secretStorage.getSecret(${q(`${PLUGIN_ID}-${epId}`)});
      return { v: v ?? null };
    `);
    settings = await reopenSettings(cdp, port, settings); // sicherheitshalber neu holen (reconnect() rendert bereits selbst neu)
    const pwFieldBack = await count(settings, ".okit-ep-row input[type=password]");
    record(
      "A4 Token entfernen → Secret null, Zeile zeigt Passwortfeld",
      clearOk.ok && secretCleared !== null && (secretValAfterClear.v === null || secretValAfterClear.v === "") && pwFieldBack >= 1,
      `clear=${clearOk.ok}, secret=${q(secretValAfterClear.v)}, Passwortfelder=${pwFieldBack}`,
    );

    // A5 — Endpunkt entfernen. Wieder ueber aria-label statt Position (siehe A4).
    const rowByUrlExpr = `Array.from(root.querySelectorAll(".okit-ep-row")).find((r) => { const inp = r.querySelector("input[type=text]"); return inp && inp.value === "http://localhost:1234"; })`;
    const removeOkResult = await clickIconByLabel(
      settings,
      rowByUrlExpr,
      "Remove endpoint (also removes its token)",
      "Endpunkt entfernen (entfernt auch sein Token)",
    );
    const removeOk = { ok: removeOkResult };
    const removed = await pollUntil<{ ok: boolean }>(cdp, `
      return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.length === 0 ? { ok: true } : null;
    `, 8000, 300);
    const secretValAfterRemove = await cdp.evaluate<{ v: string | null }>(`
      const v = await app.secretStorage.getSecret(${q(`${PLUGIN_ID}-${epId}`)});
      return { v: v ?? null };
    `);
    record(
      "A5 Endpunkt entfernen → Secret null, Liste leer",
      removeOk.ok && removed !== null && (secretValAfterRemove.v === null || secretValAfterRemove.v === ""),
      `remove=${removeOk.ok}, secret=${q(secretValAfterRemove.v)}, endpoints=${(await cdp.evaluate<number>(`return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.length;`))}`,
    );
    activeSecretId = null; // A5 hat das Token bereits mitentfernt — ab hier nichts mehr im Schluesselbund

    // --- B1-B3: API gegen den Fake-Endpunkt --------------------------------------------
    console.log("\nB · API gegen den Fake-Endpunkt");
    fake = await startFakeEndpoint();
    console.log(`  Fake-Endpunkt: ${fake.url}`);

    const fakeId = await cdp.evaluate<string>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const id = crypto.randomUUID();
      p.settings.endpoints.push({ id, label: "gui-smoke fake", url: ${q(fake.url)}, provider: "openai", capabilities: ["chat", "embedding"], enabled: true });
      await p.saveSettings();
      return id;
    `);

    // B1 — api.list({capability:"embedding"}) liefert genau den Fake-Eintrag.
    const listRes = await cdp.evaluate<Array<{ id: string; url: string; capabilities: string[] }>>(`
      return app.plugins.plugins[${q(PLUGIN_ID)}].api.list({ capability: "embedding" });
    `);
    record(
      "B1 api.list({capability:\"embedding\"}) → genau der Fake-Eintrag",
      listRes.length === 1 && listRes[0]?.id === fakeId && (listRes[0]?.capabilities ?? []).includes("embedding"),
      `${listRes.length} Eintraege: ${JSON.stringify(listRes.map((e) => ({ id: e.id, url: e.url, capabilities: e.capabilities })))}`,
    );

    // B2 — api.resolve("chat", {caller}) → config.url = Fake-Server; Konsumenten-Übersicht
    // zeigt "gui-smoke — chat" nach Re-Render.
    const resolveRes = await cdp.evaluate<{ error?: string; config?: { url: string } }>(`
      return await app.plugins.plugins[${q(PLUGIN_ID)}].api.resolve("chat", { caller: "gui-smoke" });
    `);
    settings = await reopenSettings(cdp, port, settings);
    const consumerRowText = await settings.cdp.evaluate<{ texts: string[] }>(`
      return { texts: Array.from(${settings.el(`root.querySelectorAll(".setting-item-name")`)}).map((n) => n.textContent) };
    `);
    const consumerOk = consumerRowText.texts.some((t) => t === "gui-smoke — chat" || t === "gui-smoke — Chat");
    record(
      "B2 api.resolve(\"chat\",{caller}) → config.url=Fake-Server, Konsumenten-Übersicht zeigt gui-smoke — chat",
      resolveRes.config?.url !== undefined && resolveRes.config.url.startsWith(fake.url) && consumerOk,
      `resolve=${JSON.stringify(resolveRes)}, Konsumenten-Zeilen=${JSON.stringify(consumerRowText.texts)}`,
    );

    // B3 — Fake-Server stoppen: resolve() muss no-endpoint liefern. Die Reachability-Cache
    // von B2 traegt ansonsten ein positives Ergebnis fuer die volle TTL (30 s) weiter — ein
    // erneutes resolve() ohne Invalidierung wuerde die tote Verbindung also faelschlich als
    // erreichbar melden. `handle.invalidateUrl` ist genau das, was jede Listenmutation in
    // der Settings-UI ohnehin ausloest (siehe endpoint-list.ts commit()); es hier direkt zu
    // rufen entspricht also reeller Nutzung, nicht einem Sonderpfad des Treibers.
    await fake.close();
    console.log("  Fake-Endpunkt gestoppt");
    const fakeUrl = fake.url;
    await cdp.evaluate(`app.plugins.plugins[${q(PLUGIN_ID)}].controller.handle.invalidateUrl(${q(fakeUrl)}); return true;`);
    const resolveDown1 = await cdp.evaluate<{ error?: string }>(`return await app.plugins.plugins[${q(PLUGIN_ID)}].api.resolve("chat");`);

    // Server wieder starten, WÄHREND der Cache das negative Ergebnis noch haelt (TTL 30 s,
    // keine erneute Invalidierung) — resolve() muss trotz laufendem Server weiter
    // no-endpoint melden, weil der Cache nicht erneut probt. Derselbe Port (nicht irgendein
    // neuer): "innerhalb der TTL" prueft denselben Endpunkt-Eintrag, nur mit wiederkehrendem
    // Server dahinter — ein neuer Port waere ein neuer, noch nie gecachter Endpunkt.
    await fake.stub.start();
    const resolveDown2 = await cdp.evaluate<{ error?: string }>(`return await app.plugins.plugins[${q(PLUGIN_ID)}].api.resolve("chat");`);

    // api.models(id,{force:true}) haengt an einem EIGENEN Cache (model-list-cache in
    // api.ts), der die Reachability-Cache von resolve() gar nicht kennt — force zwingt
    // ihn zu einer frischen, direkten Probe gegen den jetzt wieder laufenden Server.
    const modelsRes = await cdp.evaluate<{ error?: string } | string[]>(`
      return await app.plugins.plugins[${q(PLUGIN_ID)}].api.models(${q(fakeId)}, { force: true });
    `);
    await fake.close();
    const modelsOk = Array.isArray(modelsRes) && modelsRes.includes("smoke-model");
    record(
      "B3 Fake-Server stoppen → no-endpoint; innerhalb TTL trotz Neustart weiter no-endpoint (Cache); api.models(force) wieder erreichbar",
      (resolveDown1 as { error?: string }).error === "no-endpoint"
        && (resolveDown2 as { error?: string }).error === "no-endpoint"
        && modelsOk,
      `stop→${JSON.stringify(resolveDown1)} · restart-in-TTL→${JSON.stringify(resolveDown2)} · models(force)→${JSON.stringify(modelsRes)}`,
    );
    fake = null;

    // --- D1-D3: Modelltabelle und Backend -----------------------------------------------
    console.log("\nD · Modelltabelle und Backend");

    // D1 — Modellblock sichtbar: Metadaten direkt ueber die API setzen (kein Netzwerk noetig),
    // Settings neu oeffnen, Zeile fuer die Modell-ID erscheint.
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const e = p.settings.endpoints.find((x) => x.id === ${q(fakeId)});
      e.models = [{ id: "verdigado-pro" }];
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const modelRowVisible = await settings.cdp.evaluate<{ ok: boolean }>(`
      const names = Array.from(${settings.el(`root.querySelectorAll(".setting-item-name")`)}).map((n) => n.textContent);
      return { ok: names.includes("verdigado-pro") };
    `);
    record("D1 Modellblock sichtbar — Zeile für verdigado-pro", modelRowVisible.ok, `Zeile vorhanden=${modelRowVisible.ok}`);

    // E1 — jede Zeile der Zusatzzeile ist SICHTBAR beschriftet (Layout-Regel, kein DOM-Vorhandensein:
    // die Kit-Regel `.okit-ep-row .setting-item-info { display: none }` blendete Bezeichnung,
    // Protokoll und „Aktiv“ aus, obwohl setName sie im DOM anlegte — gemeldet 2026-09-25).
    const extraLabels = await settings.cdp.evaluate<{ name: string; visible: boolean }[]>(`
      const shown = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== "none"; };
      const extra = ${settings.el(`root.querySelector(".okit-ep-extra")`)};
      if (!extra) return [];
      const out = Array.from(extra.querySelectorAll(".setting-item")).map((it) => ({ name: it.querySelector(".setting-item-name")?.textContent ?? "(ohne Name)", visible: shown(it.querySelector(".setting-item-name")) && (it.querySelector(".setting-item-name")?.textContent ?? "").trim() !== "" }));
      for (const l of extra.querySelectorAll(".lem-cap-label")) out.push({ name: "cap:" + l.textContent, visible: shown(l) });
      return out;
    `);
    record(
      "E1 Zusatzzeile: Bezeichnung, Protokoll, Fähigkeiten, Aktiv sind sichtbar beschriftet",
      extraLabels.length >= 8 && extraLabels.every((l) => l.visible),
      JSON.stringify(extraLabels),
    );

    // F1 — Hilfe-Zeile (UI-STANDARD §8) ist die ERSTE Setting-Zeile des Tabs, sichtbar, mit Text-Knopf und bug-Knopf.
    const helpRow = await settings.cdp.evaluate<{ first: string; button: string; bug: boolean; visible: boolean }>(`
      const it = ${settings.el(`root.querySelector(".setting-item")`)};
      const r = it ? it.getBoundingClientRect() : { width: 0, height: 0 };
      return {
        first: it?.querySelector(".setting-item-name")?.textContent ?? "(keine Zeile)",
        button: it?.querySelector("button")?.textContent ?? "",
        bug: !!it?.querySelector(".extra-setting-button svg.lucide-bug, .clickable-icon svg.lucide-bug, svg.bug"),
        visible: r.width > 0 && r.height > 0,
      };
    `);
    record(
      "F1 Hilfe-Zeile ist die erste Zeile, sichtbar, mit „Open documentation“ und bug-Knopf",
      ["Help", "Hilfe"].includes(helpRow.first) && ["Open documentation", "Dokumentation öffnen"].includes(helpRow.button) && helpRow.bug && helpRow.visible,
      JSON.stringify(helpRow),
    );

    // D2 — Familie fuer den Alias per Dropdown setzen, Settings neu laden, Wert bleibt.
    const familySetOk = await settings.cdp.evaluate<{ ok: boolean }>(`
      const row = Array.from(${settings.el(`root.querySelectorAll(".setting-item")`)}).find((r) => {
        const n = r.querySelector(".setting-item-name");
        return n && n.textContent === "verdigado-pro";
      });
      const dd = row ? row.querySelector("select") : null;
      if (!dd) return { ok: false };
      dd.value = "gpt-oss";
      dd.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true };
    `);
    const familyPersisted = await pollUntil<{ ok: boolean }>(cdp, `
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(fakeId)});
      const m = e && e.models ? e.models.find((mm) => mm.id === "verdigado-pro") : null;
      return m && m.family === "gpt-oss" ? { ok: true } : null;
    `, 8000, 300);
    settings = await reopenSettings(cdp, port, settings);
    const familyAfterReload = await settings.cdp.evaluate<{ v: string | null }>(`
      const row = Array.from(${settings.el(`root.querySelectorAll(".setting-item")`)}).find((r) => {
        const n = r.querySelector(".setting-item-name");
        return n && n.textContent === "verdigado-pro";
      });
      const dd = row ? row.querySelector("select") : null;
      return { v: dd ? dd.value : null };
    `);
    record(
      "D2 Familie für ein Alias setzen → nach Neuladen der Settings wieder da",
      familySetOk.ok && familyPersisted !== null && familyAfterReload.v === "gpt-oss",
      `set=${familySetOk.ok}, persistiert=${familyPersisted !== null}, nach Reload=${q(familyAfterReload.v)}`,
    );

    // D3 — „Erkennen“ gegen einen treibereigenen Fake-LM-Studio (Auftragsregel 12: kein
    // JIT-Load, nur Lesevorgaenge). `model` muss zur zurueckgegebenen Modell-ID passen, sonst
    // gilt der LM-Studio-v1-Treffer laut capabilities.ts als „nicht gefunden".
    fakeLm = await startFakeLmStudio();
    console.log(`  Fake-LM-Studio: ${fakeLm.url} (nur /api/v1/models beantwortet, sonst 404)`);
    const lmId = await cdp.evaluate<string>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const id = crypto.randomUUID();
      p.settings.endpoints.push({ id, label: "gui-smoke lmstudio", url: ${q(fakeLm.url)}, provider: "openai", capabilities: ["chat"], enabled: true, model: "smoke-model" });
      await p.saveSettings();
      return id;
    `);
    settings = await reopenSettings(cdp, port, settings);
    // Zwei „Erkennen"-Knoepfe stehen jetzt im DOM (je Endpunkt einer) — der zuletzt eingefuegte
    // Endpunkt (gui-smoke lmstudio) rendert seinen Block als letzten, `.pop()` trifft ihn gezielt.
    const detectOk = await clickReal(settings.cdp, settings.el(
      `Array.from(root.querySelectorAll("button")).filter((b) => b.textContent.trim() === "Detect" || b.textContent.trim() === "Erkennen").pop()`,
    ));
    const backendDetected = await pollUntil<{ ok: boolean }>(cdp, `
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(lmId)});
      return e && e.backend === "lmstudio" ? { ok: true } : null;
    `, 8000, 300);
    await fakeLm.close();
    fakeLm = null;
    record(
      "D3 „Erkennen“ gegen Fake-LM-Studio liefert lmstudio (nur Lesen, kein Modell-Load)",
      detectOk && backendDetected !== null,
      `Klick=${detectOk}, backend=${backendDetected !== null ? "lmstudio" : "nicht gesetzt"}`,
    );

    // --- G1-G2: Provider apple-shortcuts (Welle 13, Spec § Baustein 2) --------------------
    console.log("\nG · Provider apple-shortcuts");

    // G1 — Preset "Apple Intelligence (on-device)" anlegen: Zeile traegt provider/transport/
    // shortcut, KEIN HTTP-Ziel als URL (Sentinel apple-shortcuts://on-device).
    const applePresetOk = await clickReal(settings.cdp, settings.el(
      `Array.from(root.querySelectorAll("button")).find((b) => ["Apple Intelligence (on-device)", "Apple Intelligence (auf dem Gerät)"].includes(b.textContent.trim()))`,
    ));
    const appleRowAppeared = await pollUntil<{ ok: boolean }>(cdp, `
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      return p.settings.endpoints.some((e) => e.provider === "apple-shortcuts") ? { ok: true } : null;
    `, 8000, 300);
    const appleEp = await cdp.evaluate<{ url: string; provider: string; transport: string; shortcut: { name: string; timeoutMs: number }; models?: unknown } | null>(`
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.provider === "apple-shortcuts");
      return e ? { url: e.url, provider: e.provider, transport: e.transport, shortcut: e.shortcut, models: e.models } : null;
    `);
    // Der Modellblock des Apple-Endpunkts kommt aus den Kit-Daten (Anzeige-Familie), nicht aus einem Fliesstext.
    const appleBlock = await pollUntil<{ ok: boolean }>(settings.cdp, `
      const t = document.body.innerText;
      return t.includes("apple-fm") && t.includes("Apple Foundation Models") ? { ok: true } : null;
    `, 8000, 300).catch(() => null);
    record(
      "G1 Preset Apple Intelligence (on-device) → Zeile mit transport=shortcuts, Kurzbefehl-Name, KEIN HTTP-Ziel, Modellzeile apple-fm (displayFamily) und Modellblock aus Kit-Daten",
      applePresetOk && appleRowAppeared !== null && appleEp?.transport === "shortcuts" && !appleEp.url.startsWith("http") && typeof appleEp.shortcut?.name === "string" && appleEp.shortcut.name.length > 0
        && JSON.stringify(appleEp.models) === JSON.stringify([{ id: "apple-fm", displayFamily: "apple-fm" }]) && appleBlock !== null,
      `Klick=${applePresetOk}, Zeile=${JSON.stringify(appleEp)}, Block=${appleBlock !== null}`,
    );

    // G3 — Entscheidung Johannes 2026-12-01: ein Endpunkt ohne abfragbare Liste meldet die eingetragenen Modelle. Die Kit-Modellzeile zeigt
    // ihren Hinweis bei `models.length === 0`; gemessen wird die Quelle, die sie liest (`modelList`). Der tote Endpunkt mit Hinweis ist M1.
    const appleList = await cdp.evaluate<{ models: string[]; reachable: boolean } | { error: string } | null>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const e = p.settings.endpoints.find((x) => x.provider === "apple-shortcuts");
      return e ? await p.api.modelList(e.id, { force: true }) : null;
    `);
    record(
      "G3 api.modelList am Apple-Endpunkt liefert die eingetragene Zeile apple-fm (keine leere Liste, also kein Hinweis „keine Liste“ in der Kit-Modellzeile), ohne Netz",
      appleList !== null && "models" in appleList && JSON.stringify(appleList.models) === JSON.stringify(["apple-fm"]) && appleList.reachable,
      `modelList=${JSON.stringify(appleList)}`,
    );

    // G2 — Filter-Default: ein Konsument ohne transports-Opt-in sieht den Apple-Endpunkt NIE
    // (Spec § Baustein 2) — weder in list() noch als resolve()-Treffer; erst der ausdrueckliche
    // Opt-in liefert ihn.
    const filterRes = await cdp.evaluate<{ defaultIds: string[]; optInIds: string[]; optInModels: unknown; resolveProvider: string | null }>(`
      const api = app.plugins.plugins[${q(PLUGIN_ID)}].api;
      const defaultIds = api.list({ capability: "chat" }).map((e) => e.provider);
      const optInIds = api.list({ capability: "chat", transports: ["shortcuts"] }).map((e) => e.provider);
      const r = await api.resolve("chat");
      const optInModels = api.list({ capability: "chat", transports: ["shortcuts"] }).find((e) => e.provider === "apple-shortcuts")?.models ?? null;
      return { defaultIds, optInIds, optInModels, resolveProvider: r && r.id ? (api.get(r.id)?.provider ?? null) : null };
    `);
    record(
      "G2 Filter-Default: list() ohne transports-Opt-in zeigt apple-shortcuts NICHT, list({transports:[\"shortcuts\"]}) UND resolve() bleibt bei http; der Opt-in-Eintrag traegt displayFamily apple-fm",
      !filterRes.defaultIds.includes("apple-shortcuts") && filterRes.optInIds.includes("apple-shortcuts") && filterRes.resolveProvider !== "apple-shortcuts"
        && JSON.stringify(filterRes.optInModels) === JSON.stringify([{ id: "apple-fm", displayFamily: "apple-fm", vision: "unknown" }]),
      JSON.stringify(filterRes),
    );

    // --- H1: verwaiste Schluesselbund-Eintraege (Welle 23) --------------------------------
    console.log("\nH · Schluesselbund aufraeumen");
    const orphanId = `${PLUGIN_ID}-gui-smoke-orphan`;
    await cdp.evaluate(`app.secretStorage.setSecret(${q(orphanId)}, "orphan-token"); return true;`);
    settings = await reopenSettings(cdp, port, settings);
    const orphanRow = (): Promise<{ text: string; button: string; visible: boolean } | null> => settings!.cdp.evaluate(`
      const rows = Array.from(${settings!.el(`root.querySelectorAll(".setting-item")`)});
      const r = rows.find((x) => /unused token|ungenutzte? Token/.test(x.querySelector(".setting-item-name")?.textContent ?? ""));
      if (!r) return null;
      const b = r.querySelector("button");
      const box = r.getBoundingClientRect();
      return { text: r.querySelector(".setting-item-name").textContent, button: b ? b.textContent : "", visible: box.width > 0 && box.height > 0 };
    `);
    const before = await orphanRow();
    const cleanClicked = before
      ? await clickReal(settings.cdp, settings.el(`Array.from(root.querySelectorAll(".setting-item")).find((x) => /unused token|ungenutzte? Token/.test(x.querySelector(".setting-item-name")?.textContent ?? "")).querySelector("button")`))
      : false;
    // Die Bestaetigung ist ein Modal; vor ihr ist nichts geloescht.
    const confirmExpr = `Array.from(document.querySelectorAll(".modal-container .modal-button-container button")).find((b) => ["Delete", "Löschen"].includes(b.textContent.trim()))`;
    const confirmCdp = (await pollUntil<{ ok: boolean }>(cdp, `return ${confirmExpr} ? { ok: true } : null;`, 4000, 200).catch(() => null)) ? cdp : settings.cdp;
    const stillThere = await cdp.evaluate<boolean>(`return app.secretStorage.getSecret(${q(orphanId)}) === "orphan-token";`);
    const confirmClicked = await clickReal(confirmCdp, confirmExpr);
    const gone = await pollUntil<{ ok: boolean }>(cdp, `return (app.secretStorage.getSecret(${q(orphanId)}) ?? "") === "" ? { ok: true } : null;`, 6000, 200).catch(() => null);
    settings = await reopenSettings(cdp, port, settings);
    const after = await orphanRow();
    record(
      "H1 Verwaiste Schlüsselbund-Einträge: Zeile mit Zahl und Knopf „Clean up“, Bestätigung, danach Eintrag gelöscht und Zeile weg",
      before !== null && before.visible && ["Clean up", "Aufräumen"].includes(before.button) && cleanClicked && stillThere && confirmClicked && gone !== null && after === null,
      JSON.stringify({ before, cleanClicked, stillThere, confirmClicked, gone: gone !== null, after }),
    );

    // Der Platzhalter von H1 wird vom Plugin gelöscht; scheitert H1, räumt dieser Aufruf auf (ohne Eintrag ein No-op).
    await cdp.evaluate(`${SECRET_WEG(q(orphanId))} return true;`).catch(() => undefined);

    // --- I1-I3: Claude API (Welle 23) -----------------------------------------------------
    // Der LLM-Stub der Brücke im Anthropic-Modus stellt die Messages-API nach (strenge Pfade, Kopfzeilen, Schlüssel). Kein echter
    // Aufruf an api.anthropic.com: Kosten und Schlüssel (Auftrag Welle 23).
    console.log("\nI · Claude API");
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      for (const e of p.settings.endpoints) if (e.secretId) ${SECRET_WEG("e.secretId")}
      p.settings.endpoints = [];
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const claudePresetOk = await clickReal(settings.cdp, settings.el(
      `Array.from(root.querySelectorAll("button")).find((b) => b.textContent.trim() === "Anthropic (Claude API)")`,
    ));
    const claudeRow = await pollUntil<{ ok: boolean }>(cdp, `
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      return p.settings.endpoints.some((e) => e.provider === "anthropic") ? { ok: true } : null;
    `, 8000, 300);
    const claudeEp = await cdp.evaluate<{ id: string; url: string; provider: string; transport: string; backend: string; caps: string[] } | null>(`
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.provider === "anthropic");
      return e ? { id: e.id, url: e.url, provider: e.provider, transport: e.transport, backend: e.backend, caps: [...e.capabilities].sort() } : null;
    `);
    activeSecretId = claudeEp ? `${PLUGIN_ID}-${claudeEp.id}` : activeSecretId;
    const claudeNote = await pollUntil<{ t: string }>(settings.cdp, `
      const n = ${settings.el(`Array.from(root.querySelectorAll(".lem-row-note")).map((x) => x.textContent).find((t) => /Anthropic API key|Anthropic-API-Schlüssel/.test(t))`)};
      return n ? { t: n } : null;
    `, 8000, 300);
    // Die Knopfreihe der Vorlagen bricht um und liegt ganz im Fenster (sechs Knöpfe; vorher war der letzte abgeschnitten).
    const presetRow = await settings.cdp.evaluate<{ wrap: string; inside: boolean; buttons: number }>(`
      const ctl = ${settings.el(`root.querySelector(".lem-presets .setting-item-control")`)};
      if (!ctl) return { wrap: "(keine Reihe)", inside: false, buttons: 0 };
      const box = ctl.getBoundingClientRect();
      const btns = Array.from(ctl.querySelectorAll("button"));
      return { wrap: getComputedStyle(ctl).flexWrap, inside: btns.every((b) => { const r = b.getBoundingClientRect(); return r.right <= box.right + 1 && r.left >= box.left - 1; }), buttons: btns.length };
    `);
    record(
      "I1 Preset Anthropic (Claude API) → Zeile mit provider/transport/backend anthropic, chat+vision, Hinweis zum Schlüssel sichtbar; die Knopfreihe der Vorlagen bricht um und liegt ganz im Fenster",
      claudePresetOk && claudeRow !== null && claudeEp?.url === "https://api.anthropic.com" && claudeEp.provider === "anthropic" && claudeEp.transport === "anthropic"
        && claudeEp.backend === "anthropic" && JSON.stringify(claudeEp.caps) === JSON.stringify(["chat", "vision"]) && claudeNote !== null
        && presetRow.wrap === "wrap" && presetRow.inside && presetRow.buttons === 6,
      `Klick=${claudePresetOk}, Zeile=${JSON.stringify(claudeEp)}, Hinweis=${claudeNote !== null}, Knopfreihe=${JSON.stringify(presetRow)}`,
    );
    if (!claudeEp) throw new Error("I1 fehlgeschlagen — ohne Claude-Zeile sind I2/I3 gegenstandslos.");

    claudeStub = await startLlmStub({ anbieter: "anthropic", schluessel: "sk-ant-smoke", models: [{ id: "claude-haiku-5-5", max_input_tokens: 200000, max_tokens: 64000 }, { id: "claude-sonnet-5-5", max_input_tokens: null }] });
    // Die Zeile zeigt auf den Stub (die Vorlage trägt den echten Host, der hier nie angefragt wird), Token über die Oberfläche.
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const e = p.settings.endpoints.find((x) => x.id === ${q(claudeEp.id)});
      e.url = ${q(claudeStub.url)};
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const claudeTyped = await settings.cdp.evaluate<{ ok: boolean }>(`
      const pw = ${settings.el(`root.querySelector(".okit-ep-row input[type=password]")`)};
      if (!pw) return { ok: false };
      pw.focus();
      pw.value = "sk-ant-smoke";
      pw.dispatchEvent(new Event("input", { bubbles: true }));
      pw.dispatchEvent(new Event("blur", { bubbles: true }));
      return { ok: true };
    `);
    await pollUntil<{ ok: boolean }>(cdp, `
      const e = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.find((x) => x.id === ${q(claudeEp.id)});
      return e && e.secretId ? { ok: true } : null;
    `, 8000, 300);
    settings = await reopenSettings(cdp, port, settings);
    const statusOk = await pollUntil<{ cls: string }>(settings.cdp, `
      const el = ${settings.el(`root.querySelector(".okit-ep-row .okit-ep-status")`)};
      return el && (el.classList.contains("is-ok") || el.classList.contains("is-error")) ? { cls: el.classList.contains("is-ok") ? "is-ok" : "is-error" } : null;
    `, 10000, 300);
    const claudeApi = await cdp.evaluate<{ defaultIds: string[]; optIn: Array<{ id: string; provider: string; transport: string; backend: string }>; resolveDefault: string | null; resolveOptIn: string | null; models: unknown }>(`
      const api = app.plugins.plugins[${q(PLUGIN_ID)}].api;
      const rd = await api.resolve("chat");
      const ro = await api.resolve("chat", { transports: ["http", "anthropic"] });
      return {
        defaultIds: api.list({ capability: "chat" }).map((e) => e.id),
        optIn: api.list({ capability: "chat", transports: ["http", "anthropic"] }).map((e) => ({ id: e.id, provider: e.provider, transport: e.transport, backend: e.backend })),
        resolveDefault: rd && rd.id ? rd.id : (rd && rd.error) ?? null,
        resolveOptIn: ro && ro.id ? ro.id : (ro && ro.error) ?? null,
        models: await api.models(${q(claudeEp.id)}, { force: true }),
      };
    `);
    const modelsReq = claudeStub.letzte("models");
    const claudeKopf = modelsReq ? { key: modelsReq.header["x-api-key"], version: modelsReq.header["anthropic-version"], auth: modelsReq.header["authorization"] ?? null } : null;
    record(
      "I2 Claude-Endpunkt gegen den Anthropic-Stub: Schlüssel setzen → Status grün, Modelle aus /v1/models, Stub sah x-api-key und anthropic-version; list()/resolve() ohne Opt-in zeigen ihn nie, mit Opt-in ja",
      claudeTyped.ok && statusOk?.cls === "is-ok" && JSON.stringify(claudeApi.models) === JSON.stringify(["claude-haiku-5-5", "claude-sonnet-5-5"])
        && claudeKopf?.key === "sk-ant-smoke" && claudeKopf.version === "2023-06-01" && claudeKopf.auth === null
        && claudeApi.defaultIds.length === 0 && claudeApi.optIn.length === 1 && claudeApi.optIn[0]?.provider === "anthropic" && claudeApi.optIn[0].transport === "anthropic" && claudeApi.optIn[0].backend === "anthropic"
        && claudeApi.resolveDefault === "no-endpoint" && claudeApi.resolveOptIn === claudeEp.id,
      JSON.stringify({ status: statusOk?.cls, kopf: claudeKopf, api: claudeApi }),
    );

    // L1 — die Kontextgrenze der Claude-Zeile (Welle 34): Modell eintragen, Einstellungen neu öffnen, die Zeile unter der Claude-Karte nennt das Fenster.
    // Das zweite Modell trägt `max_input_tokens: null` (die API nennt dann keine Zahl): die Zeile bleibt leer wie vorher.
    const ctxText = async (modell: string): Promise<{ t: string } | null> => {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
        const e = p.settings.endpoints.find((x) => x.id === ${q(claudeEp.id)});
        e.model = ${q(modell)};
        await p.saveSettings();
        return true;
      `);
      settings = await reopenSettings(cdp, port, settings);
      return pollUntil<{ t: string }>(settings.cdp, `
        const row = ${settings.el(`root.querySelector(".okit-ep-row")`)};
        const c = row ? row.querySelector(".okit-ep-context") : null;
        return c ? { t: c.textContent || "" } : null;
      `, 8000, 300);
    };
    const mitZahl = await ctxText("claude-haiku-5-5");
    const ctxReq = claudeStub.letzte("models");
    const ctxKopf = ctxReq ? { url: ctxReq.url, key: ctxReq.header["x-api-key"], version: ctxReq.header["anthropic-version"], auth: ctxReq.header["authorization"] ?? null } : null;
    const ohneZahl = await ctxText("claude-sonnet-5-5").catch(() => null);
    const nachZeit = await settings.cdp.evaluate<{ n: number }>(`
      const row = ${settings.el(`root.querySelector(".okit-ep-row")`)};
      return { n: row ? row.querySelectorAll(".okit-ep-context").length : -1 };
    `);
    record(
      "L1 Claude-Karte mit Modell: die Zeile zeigt „Context: max 200,000 tokens“ (max_input_tokens aus dem Anthropic-Stub, genau eine Anfrage GET /v1/models?limit=1000 mit x-api-key); ein Modell ohne Zahl bekommt keine Zeile",
      mitZahl !== null && ["Context: max 200,000 tokens", "Kontext: max 200.000 Token"].includes(mitZahl.t)
        && ctxKopf?.key === "sk-ant-smoke" && ctxKopf.version === "2023-06-01" && ctxKopf.auth === null && ctxKopf.url.includes("/v1/models?limit=1000")
        && ohneZahl === null && nachZeit.n === 0,
      JSON.stringify({ mitZahl, ohneZahl, kopf: ctxKopf, zeilenOhneZahl: nachZeit.n }),
    );

    // I3 — falscher Schlüssel: der Stub antwortet 401 authentication_error, die Zeile sagt es in Worten.
    await cdp.evaluate(`
      app.secretStorage.setSecret(${q(`${PLUGIN_ID}-${claudeEp.id}`)}, "falsch");
      app.plugins.plugins[${q(PLUGIN_ID)}].controller.handle.invalidateUrl(${q(claudeStub.url)});
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const statusBad = await pollUntil<{ cls: string; tip: string }>(settings.cdp, `
      const el = ${settings.el(`root.querySelector(".okit-ep-row .okit-ep-status")`)};
      return el && el.classList.contains("is-error") ? { cls: "is-error", tip: el.getAttribute("aria-label") || "" } : null;
    `, 10000, 300);
    record(
      "I3 Ungültiger Schlüssel → Status rot mit dem Text „Access denied — API key missing or invalid.“ (EN) bzw. dem deutschen Gegenstück",
      statusBad !== null && ["Access denied — API key missing or invalid.", "Zugriff verweigert — Schlüssel fehlt oder ist ungültig."].includes(statusBad.tip),
      JSON.stringify(statusBad),
    );

    // M1 — api.modelList am laufenden Plugin (Welle 34, obsidian-kit 0.89.0): drei Endpunkte ohne Schlüssel, gestoppt / ohne Liste / mit Liste.
    const mDown = await startLlmStub({ models: ["m"] });
    const mDownUrl = mDown.url;
    await mDown.stop();
    const mNoList = await startLlmStub({ models: [] });
    const mList = await startLlmStub({ models: ["zeta", "alpha"] });
    const modelListe = await cdp.evaluate<{ down: unknown; noList: unknown; list: unknown; modelsDown: unknown; modelsNoList: unknown; unbekannt: unknown; vorhanden: boolean }>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      p.settings.endpoints = [
        { id: "m-down", label: "M down", url: ${q(mDownUrl)}, provider: "openai", capabilities: ["chat"], enabled: true },
        { id: "m-nolist", label: "M nolist", url: ${q(mNoList.url)}, provider: "openai", capabilities: ["chat"], enabled: true },
        { id: "m-list", label: "M list", url: ${q(mList.url)}, provider: "openai", capabilities: ["chat"], enabled: true },
      ];
      await p.saveSettings();
      p.handle.reachability.clear();
      const api = p.api;
      return {
        vorhanden: typeof api.modelList === "function",
        down: await api.modelList("m-down", { force: true }),
        noList: await api.modelList("m-nolist", { force: true }),
        list: await api.modelList("m-list", { force: true }),
        modelsDown: await api.models("m-down"),
        modelsNoList: await api.models("m-nolist"),
        unbekannt: await api.modelList("gibt-es-nicht"),
      };
    `);
    await mNoList.stop().catch(() => undefined);
    await mList.stop().catch(() => undefined);
    record(
      "M1 api.modelList am laufenden Plugin: gestoppter Server {[], false}, Server ohne Liste {[], true}, Server mit Liste sortiert und erreichbar; models() bleibt in beiden Fällen []",
      modelListe.vorhanden
        && JSON.stringify(modelListe.down) === JSON.stringify({ models: [], reachable: false })
        && JSON.stringify(modelListe.noList) === JSON.stringify({ models: [], reachable: true })
        && JSON.stringify(modelListe.list) === JSON.stringify({ models: ["alpha", "zeta"], reachable: true })
        && JSON.stringify(modelListe.modelsDown) === "[]" && JSON.stringify(modelListe.modelsNoList) === "[]"
        && (modelListe.unbekannt as { error?: string }).error === "not-found",
      JSON.stringify(modelListe),
    );

    // J1 — der Ablauf eines Nutzers mit echten Klicks: URL einer Zeile weiter unten ändern, dann ins Schlüsselfeld wechseln. Das
    // Übernehmen sperrt die Zeilen und baut sie neu; vorher sprang das Fenster und der Fokus ging verloren (Task „Fokus springt …“).
    await cdp.evaluate(`
      ${SECRET_WEG(q(`${PLUGIN_ID}-${claudeEp.id}`))}
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      p.settings.endpoints = [1, 2, 3, 4].map((n) => ({ id: "j" + n, label: "J" + n, url: "http://localhost:" + (1240 + n), provider: "openai", capabilities: ["chat"], enabled: true }));
      p.handle.reachability.clear();
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const urlJ = settings.el(`root.querySelectorAll(".okit-ep-row")[2].querySelector("input[type=text]")`);
    const keyJ = settings.el(`root.querySelectorAll(".okit-ep-row")[2].querySelector("input[type=password]")`);
    const neueUrl = "http://localhost:1299";
    const klickUrl = await clickReal(settings.cdp, urlJ);
    await settings.cdp.evaluate(`const f = ${urlJ}; f.select(); return true;`);
    await settings.cdp.send("Input.insertText", { text: neueUrl });
    const klickKey = await clickReal(settings.cdp, keyJ);
    const scrollVor = await settings.cdp.evaluate<number>(`const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)}; return Math.round(sc ? sc.scrollTop : -1);`);
    const uebernommen = await pollUntil<{ ok: boolean }>(cdp, `
      return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints[2].url === ${q(neueUrl)} ? { ok: true } : null;
    `, 8000, 300);
    await new Promise((r) => setTimeout(r, 2000));   // Neuaufbau nach dem Speichern und Verbinden
    const nach = await settings.cdp.evaluate<{ scroll: number; row: number; type: string | null; disabled: boolean | null; tag: string }>(`
      const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)};
      const a = document.activeElement;
      const rows = ${settings.el(`Array.from(root.querySelectorAll(".okit-ep-row"))`)};
      return { scroll: Math.round(sc ? sc.scrollTop : -1), row: rows.findIndex((r) => r.contains(a)), type: a && a.getAttribute ? a.getAttribute("type") : null, disabled: a ? a.disabled ?? null : null, tag: a ? a.tagName : "" };
    `);
    record(
      "J1 URL in einer unteren Endpunkt-Zeile tippen, dann das Schlüsselfeld anklicken: die Eingabe ist übernommen, die Scrollposition bleibt, der Fokus liegt im Schlüsselfeld derselben Zeile",
      klickUrl && klickKey && uebernommen !== null && scrollVor > 0 && Math.abs(nach.scroll - scrollVor) <= 2 && nach.row === 2 && nach.tag === "INPUT" && nach.type === "password" && nach.disabled === false,
      JSON.stringify({ klickUrl, klickKey, uebernommen: uebernommen !== null, scrollVor, nach }),
    );

    // J2 — wie J1, aber der Nutzer tippt nach der URL NEBEN das Feld (auf Text im Zusatzblock) statt in ein Nachbarfeld. Das Übernehmen
    // zeichnet die Liste neu, und Obsidian fokussiert dann das erste Feld der Liste (Zeile 1); am iPhone sprang die Seite dorthin.
    const urlJ2 = settings.el(`root.querySelectorAll(".okit-ep-row")[2].querySelector("input[type=text]")`);
    const namensText = settings.el(`(() => { const rs = [...root.querySelectorAll(".okit-ep-row")]; const b = rs[2].getBoundingClientRect().bottom; return [...root.querySelectorAll(".okit-ep-extra .setting-item-name")].find((n) => n.getBoundingClientRect().top > b); })()`);
    const neueUrl2 = "http://localhost:1298";
    const klickUrl2 = await clickReal(settings.cdp, urlJ2);
    await settings.cdp.evaluate(`const f = ${urlJ2}; f.select(); return true;`);
    await settings.cdp.send("Input.insertText", { text: neueUrl2 });
    // Den Text neben dem Feld in die Fenstermitte holen: `clickReal` scrollt das Ziel selbst dorthin und würde die Messung verfälschen (gemessen: ein scroll-Ereignis 1 ms nach Start, vom Treiber).
    await settings.cdp.evaluate(`const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)}; const n = ${namensText}; const sr = sc.getBoundingClientRect(), nr = n.getBoundingClientRect(); sc.scrollTop += nr.top + nr.height / 2 - (sr.top + sr.height / 2); await new Promise((x) => setTimeout(x, 300)); return true;`);
    const scrollVor2 = await settings.cdp.evaluate<number>(`const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)}; return Math.round(sc ? sc.scrollTop : -1);`);
    const zielInfo = await settings.cdp.evaluate<string>(`const n = ${namensText}; if (!n) return "kein Element"; const r = n.getBoundingClientRect(); return JSON.stringify({ top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), vh: innerHeight, text: n.textContent.slice(0, 20) });`);
    await settings.cdp.evaluate(`const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)}; window.__sj = []; const t0 = performance.now(); sc.addEventListener("scroll", () => window.__sj.push([Math.round(performance.now() - t0), Math.round(sc.scrollTop)])); document.addEventListener("focusin", (e) => window.__sj.push([Math.round(performance.now() - t0), "focusin " + (e.target.getAttribute && e.target.getAttribute("aria-label") || e.target.tagName)]), true); return true;`);
    const klickDanebe = await clickReal(settings.cdp, namensText);
    const uebernommen2 = await pollUntil<{ ok: boolean }>(cdp, `
      return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints[2].url === ${q(neueUrl2)} ? { ok: true } : null;
    `, 8000, 300);
    await new Promise((r) => setTimeout(r, 2000));
    const nach2 = await settings.cdp.evaluate<{ scroll: number; max: number; row: number; tag: string }>(`
      const sc = ${settings.el(`root.querySelector(".vertical-tab-content")`)};
      const a = document.activeElement;
      const rows = ${settings.el(`Array.from(root.querySelectorAll(".okit-ep-row"))`)};
      return { scroll: Math.round(sc ? sc.scrollTop : -1), max: Math.round(sc ? sc.scrollHeight - sc.clientHeight : -1), row: rows.findIndex((r) => r.contains(a)), tag: a ? a.tagName : "" };
    `);
    const spur = await settings.cdp.evaluate<string>(`return JSON.stringify((window.__sj || []).slice(0, 14));`);
    record(
      "J2 URL in einer unteren Endpunkt-Zeile tippen, dann neben das Feld tippen (kein Feld): die Eingabe ist übernommen, die Scrollposition bleibt, der Fokus springt nicht in ein Feld der ersten Zeile",
      klickUrl2 && klickDanebe && uebernommen2 !== null && scrollVor2 > 0 && Math.abs(nach2.scroll - Math.min(scrollVor2, nach2.max)) <= 2 && nach2.row !== 0 && !(nach2.row >= 0 && nach2.tag === "INPUT"),
      JSON.stringify({ spur, zielInfo, klickUrl2, klickDanebe, uebernommen: uebernommen2 !== null, scrollVor2, nach2 }),
    );

    // --- K1-K3: Hinweis zu `embedding` an einem Chat-Modell (Welle 33) ----------------------------
    console.log("\nK · embedding-Hinweis");
    const kindStub = await startLlmStub({ models: [{ id: "smoke-chat", type: "llm" }, { id: "smoke-embed", type: "embedding" }], lmStudioV1: { capabilities: {} } });
    kindServer = { url: kindStub.url, stub: kindStub, close: () => kindStub.stop() };
    const kIds = await cdp.evaluate<{ chat: string; emb: string; dead: string }>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      const mk = (label, url, model) => { const id = crypto.randomUUID(); p.settings.endpoints.push({ id, label, url, provider: "openai", capabilities: ["chat", "embedding"], enabled: true, model }); return id; };
      const ids = { chat: mk("gui-smoke K chat", ${q(kindStub.url)}, "smoke-chat"), emb: mk("gui-smoke K embed", ${q(kindStub.url)}, "smoke-embed"), dead: mk("gui-smoke K dead", "http://127.0.0.1:9", "smoke-chat") };
      await p.saveSettings();
      return ids;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const kNote = (id: string): string => `(() => { const n = document.querySelector('.lem-row-embed[data-for="${id}"]'); return n ? { text: n.textContent, cls: n.className } : null; })()`;
    const kChat = await pollUntil<{ text: string; cls: string }>(settings.cdp, `const r = ${kNote(kIds.chat)}; return r && r.text ? r : null;`, 15000, 300);
    record(
      "K1 embedding an einem Chat-Modell → roter Hinweis unter den Fähigkeiten mit dem Modellnamen (Modelltyp vom Server, Fake-LM-Studio mit llm und embedding)",
      kChat !== null && kChat.cls.includes("is-mismatch") && kChat.text.includes("smoke-chat") && /chat model|Chat-Modell/.test(kChat.text),
      JSON.stringify(kChat),
    );
    const kDead = await pollUntil<{ text: string; cls: string }>(settings.cdp, `const r = ${kNote(kIds.dead)}; return r && r.text ? r : null;`, 20000, 300);
    const kEmb = await settings.cdp.evaluate<{ text: string; cls: string } | null>(`return ${kNote(kIds.emb)};`);
    const kAsked = kindStub.anfragen().filter((a) => a.route === "api-v1-models").length;
    record(
      "K2 embedding an einem Embedding-Modell desselben Servers → kein Hinweis (und der Server wurde für beide Zeilen gefragt)",
      kEmb !== null && kEmb.text === "" && !kEmb.cls.includes("is-mismatch") && kChat !== null && kAsked >= 2,
      JSON.stringify({ kEmb, anfragenApiV1Models: kAsked }),
    );
    record(
      "K3 embedding an einem Modell, dessen Server nicht antwortet → gelber Hinweis „nicht prüfbar“, kein roter",
      kDead !== null && kDead.cls.includes("is-unverified") && !kDead.cls.includes("is-mismatch") && /Could not check|nicht prüfen/.test(kDead.text),
      JSON.stringify(kDead),
    );
    // K4/K5 — Bestandsbereinigung beim Start (Marke `migrations.embeddingOnChatModels`). Gegen denselben Fake-LM-Studio wie K1-K3.
    const kState = `(() => { const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; const by = (id) => p.settings.endpoints.find((e) => e.id === id); return { marker: p.settings.migrations ? p.settings.migrations.embeddingOnChatModels === true : false, chat: by(${q(kIds.chat)}) ? by(${q(kIds.chat)}).capabilities : null, emb: by(${q(kIds.emb)}) ? by(${q(kIds.emb)}).capabilities : null, dead: Boolean(by(${q(kIds.dead)})) }; })()`;
    const kReload = `await app.plugins.disablePlugin(${q(PLUGIN_ID)}); await app.plugins.enablePlugin(${q(PLUGIN_ID)}); await new Promise((r) => setTimeout(r, 3000));`;
    const k4Vorher = await cdp.evaluate<{ marker: boolean; chat: string[] | null }>(`return ${kState};`);
    const k4Nachher = await cdp.evaluate<{ marker: boolean; chat: string[] | null }>(`${kReload} return ${kState};`);
    record(
      "K4 Mit Marke in data.json: ein bewusst an einem Chat-Modell gesetztes embedding bleibt nach dem Neuladen des Plugins stehen (die Bereinigung läuft einmal je Bestand)",
      k4Vorher.marker && k4Vorher.chat !== null && k4Vorher.chat.includes("embedding") && k4Nachher.marker && (k4Nachher.chat ?? []).includes("embedding"),
      JSON.stringify({ k4Vorher, k4Nachher }),
    );
    // Marke weg, den stummen Server (K3) entfernen: jetzt ist die Bereinigung vollständig und läuft.
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      p.settings.endpoints = p.settings.endpoints.filter((e) => e.id !== ${q(kIds.dead)});
      delete p.settings.migrations;
      await p.saveSettings();
      return true;
    `);
    await cdp.evaluate(`${kReload} return true;`);
    const k5 = await pollUntil<{ marker: boolean; chat: string[] | null; emb: string[] | null }>(cdp, `const st = ${kState}; return st.marker && st.chat && !st.chat.includes("embedding") ? st : null;`, 15000, 500);
    const k5Ende = await cdp.evaluate<{ marker: boolean; chat: string[] | null; emb: string[] | null }>(`return ${kState};`);
    record(
      "K5 Ohne Marke und ohne stummen Server: nach dem Neuladen nimmt das Plugin embedding vom Chat-Modell (LM Studio sagt llm), das Embedding-Modell behält es, die Marke steht danach",
      k5 !== null && k5Ende.marker && !(k5Ende.chat ?? []).includes("embedding") && (k5Ende.emb ?? []).includes("embedding"),
      JSON.stringify({ k5, k5Ende }),
    );
    await kindServer.close();
    kindServer = null;

    // --- N1-N2: „springt nie ein“ und Warnung am Bild-Server (Welle 49) ----------------------------
    console.log("\nN · springt nie ein");
    const nFake = await startFakeEndpoint();
    const nBilder = args.value("bilder");
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      window.__nBestand = p.settings.endpoints;
      p.settings.endpoints = [
        { id: "n-own", label: "gui-smoke N own", url: "http://127.0.0.1:9", provider: "openai", capabilities: ["chat"], enabled: true },
        { id: "n-cloud", label: "gui-smoke N cloud", url: ${q(nFake.url)}, provider: "openai", capabilities: ["chat"], enabled: true },
        { id: "n-img", label: "gui-smoke N image", url: "http://127.0.0.1:9/img", provider: "comfy", capabilities: ["chat", "image"], enabled: true },
      ];
      p.handle.reachability.clear();
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    const nRow = (i: number): string => `root.querySelectorAll(".okit-ep-extra")[${i}]`;
    const nClick = async (i: number): Promise<void> => {
      await settings!.cdp.evaluate(`const t = ${settings!.el(`${nRow(i)}.querySelector('.checkbox-container[aria-label="Never steps in"]')`)}; t.scrollIntoView({ block: "center" }); t.click(); await new Promise((r) => setTimeout(r, 800)); return true;`);
    };
    const nState = `const p = app.plugins.plugins[${q(PLUGIN_ID)}]; p.controller.handle.reachability.clear(); const r = await p.api.resolve("chat"); const d = await p.loadData(); return { id: r.id ?? r.error, stored: d.endpoints.map((e) => e.neverFallback === true) };`;
    await nClick(1);
    const nAn = await cdp.evaluate<{ id: string; stored: boolean[] }>(nState);
    const nNote = await settings.cdp.evaluate<string>(`return ${settings.el(`${nRow(1)}.textContent`)};`);
    if (nBilder) {
      const shot = await settings.cdp.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(nBilder, "n1-never-steps-in.png"), Buffer.from((shot.result as { data: string }).data, "base64"));
    }
    await nClick(1);
    const nAus = await cdp.evaluate<{ id: string; stored: boolean[] }>(nState);
    record(
      PUNKTE.find((x) => x.startsWith("N1"))!,
      nAn.id === "no-endpoint" && nAn.stored[1] === true && nNote.includes("Not used automatically") && nAus.id === "n-cloud" && nAus.stored[1] === false,
      JSON.stringify({ nAn, nAus, hinweis: nNote.includes("Not used automatically") }),
    );
    const nWarn = await settings.cdp.evaluate<string>(`const w = ${settings.el(`${nRow(2)}.querySelector(".lem-row-warn")`)}; w.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 500)); return w.textContent;`);
    if (nBilder) {
      const shot = await settings.cdp.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(nBilder, "n2-image-chat.png"), Buffer.from((shot.result as { data: string }).data, "base64"));
    }
    record(PUNKTE.find((x) => x.startsWith("N2"))!, nWarn.includes("image server"), JSON.stringify(nWarn));
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; p.settings.endpoints = window.__nBestand; await p.saveSettings(); return true;`);
    await nFake.close();

    // --- V1-V2: Bild-Dropdown je Modellzeile (Welle 50) ------------------------------------------------------------------
    console.log("\nV · Bild-Dropdown je Modell");
    const vReload = `await app.plugins.disablePlugin(${q(PLUGIN_ID)}); await app.plugins.enablePlugin(${q(PLUGIN_ID)}); await new Promise((r) => setTimeout(r, 1500));`;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      window.__vBestand = p.settings.endpoints;
      p.settings.endpoints = [{ id: "v-ep", label: "gui-smoke V", url: "http://127.0.0.1:9", provider: "openai", capabilities: ["chat"], enabled: true, models: [{ id: "smoke-vision-model", displayFamily: "qwen3" }] }];
      await p.saveSettings();
      return true;
    `);
    const vRow = `Array.from(root.querySelectorAll(".setting-item")).find((r) => r.querySelector(".setting-item-name")?.textContent === "smoke-vision-model")?.querySelector('select[aria-label="Reads images"], select[aria-label="Liest Bilder"]')`;
    const vStored = `const d = await app.plugins.plugins[${q(PLUGIN_ID)}].loadData(); const m = d.endpoints.find((e) => e.id === "v-ep")?.models?.find((x) => x.id === "smoke-vision-model"); return { choice: m?.visionChoice ?? null, vision: m?.vision ?? null };`;
    const vSet = async (v: string): Promise<boolean> => (await settings!.cdp.evaluate<{ ok: boolean }>(`const dd = ${settings!.el(vRow)}; if (!dd) return { ok: false }; dd.value = ${q(v)}; dd.dispatchEvent(new Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 1000)); return { ok: true };`)).ok;
    const vValue = async (): Promise<string | null> => (await settings!.cdp.evaluate<{ v: string | null }>(`await new Promise((r) => setTimeout(r, 800)); const dd = ${settings!.el(vRow)}; if (dd) dd.scrollIntoView({ block: "center" }); return { v: dd ? dd.value : null };`)).v;
    const vBild = async (name: string): Promise<void> => {
      const dir = args.value("bilder");
      if (!dir) return;
      const shot = await settings!.cdp.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(dir, name), Buffer.from((shot.result as { data: string }).data, "base64"));
    };
    settings = await reopenSettings(cdp, port, settings);
    const vSetOk = await vSet("yes");
    const vGespeichert = await cdp.evaluate<{ choice: string | null; vision: string | null }>(vStored);
    await cdp.evaluate(`${vReload} return true;`);
    settings = await reopenSettings(cdp, port, settings);
    const vNeu = await vValue();
    await vBild("v1-vision-ja.png");
    record(PUNKTE.find((x) => x.startsWith("V1"))!, vSetOk && vGespeichert.choice === "yes" && vNeu === "yes", JSON.stringify({ vSetOk, vGespeichert, nachNeuladen: vNeu }));
    await vSet("no");
    const vNein = await cdp.evaluate<{ choice: string | null }>(vStored);
    await vSet("");
    const vAuto = await cdp.evaluate<{ choice: string | null; vision: string | null }>(vStored);
    record(PUNKTE.find((x) => x.startsWith("V2"))!, vNein.choice === "no" && vAuto.choice === null && vAuto.vision === null, JSON.stringify({ vNein, vAuto }));

    // --- I4: Import meldet einen gesperrten Eintrag, der neu automatisch benutzt würde ---------------------------------
    console.log("\nI4 · Import-Meldung");
    // Die Meldung erscheint im aktiven Fenster: ein offenes Einstellungsfenster bekäme sie statt des Hauptfensters.
    if (settings) { closeSettings(cdp, settings); settings = null; }
    await schliesseEinstellungen(cdp);
    await new Promise((r) => setTimeout(r, 800));
    const iImport = async (url: string): Promise<{ result: unknown; notices: string[] }> => cdp.evaluate(`
      for (const n of document.querySelectorAll(".notice")) n.remove();
      const result = await app.plugins.plugins[${q(PLUGIN_ID)}].api.importEndpoints([{ url: ${q(url)} }], "embedding");
      await new Promise((r) => setTimeout(r, 800));
      const docs = new Set([document, activeDocument]);
      return { result, notices: [...docs].flatMap((d) => [...d.querySelectorAll(".notice")]).map((n) => n.textContent) };
    `);
    const iSetze = async (gesperrt: boolean): Promise<void> => {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
        p.settings.endpoints = [{ id: "i-ep", label: "gui-smoke I", url: "http://127.0.0.1:9", provider: "openai", capabilities: ["chat"], enabled: true, neverFallback: ${String(gesperrt)} }];
        await p.saveSettings();
        return true;
      `);
    };
    await iSetze(false);
    const iFrei = await iImport("http://127.0.0.1:9");
    await iSetze(true);
    const iGesperrt = await iImport("http://127.0.0.1:9");
    record(
      PUNKTE.find((x) => x.startsWith("I4"))!,
      iFrei.notices.every((n) => !n.includes("never stand in")) && iGesperrt.notices.some((n) => n.includes("gui-smoke I") && n.includes("never stand in")),
      JSON.stringify({ iFrei, iGesperrt }),
    );
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; p.settings.endpoints = window.__vBestand; await p.saveSettings(); return true;`);

    // --- S1: Adresse mit Zugangsdaten im Add-Feld (erfundene Werte) ------------------------------------------------------
    console.log("\nS1 · Adresse mit Zugangsdaten");
    const sStub = await startLlmStub({ models: ["s-modell"] });
    const sHost = new URL(sStub.url).host;
    const sUrl = `http://smoke-user:smoke-geheim@${sHost}`;
    const sVorher = await cdp.evaluate<{ n: number }>(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; window.__sBestand = p.settings.endpoints; p.settings.endpoints = []; await p.saveSettings(); return { n: p.settings.endpoints.length };`);
    settings = await reopenSettings(cdp, port, settings);
    const sFeld = settings.el(`Array.from(root.querySelectorAll('input[aria-label="New endpoint address"], input[aria-label="Neue Endpunkt-Adresse"]'))[0]`);
    const sTippe = await settings.cdp.evaluate<{ ok: boolean; wert: string; notices: string[] }>(`
      const feld = ${sFeld};
      if (!feld) return { ok: false, wert: "", notices: [] };
      for (const d of [document, activeDocument]) for (const n of d.querySelectorAll(".notice")) n.remove();
      feld.focus(); feld.value = ${q(sUrl)}; feld.dispatchEvent(new Event("input", { bubbles: true })); feld.blur();
      await new Promise((r) => setTimeout(r, 2000));
      return { ok: true, wert: feld.value, notices: [...new Set([document, activeDocument])].flatMap((d) => [...d.querySelectorAll(".notice")]).map((n) => n.textContent) };
    `);
    const sDaten = await cdp.evaluate<{ json: string }>(`return { json: JSON.stringify(await app.plugins.plugins[${q(PLUGIN_ID)}].loadData()) };`);
    record(
      PUNKTE.find((x) => x.startsWith("S1"))!,
      sVorher.n === 0 && sTippe.ok && sTippe.notices.some((n) => /token/i.test(n ?? "")) && !sDaten.json.includes("smoke-geheim") && !sDaten.json.includes("smoke-user") && sStub.anfragen().length === 0,
      JSON.stringify({ sTippe, gespeichert: sDaten.json.includes("smoke-geheim"), anfragen: sStub.anfragen().length }),
    );
    await sStub.stop();
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; p.settings.endpoints = window.__sBestand; await p.saveSettings(); return true;`);

    // --- U1-U2: Überlauf der Einstellungen ------------------------------------------------------------------------------
    if (settings) { closeSettings(cdp, settings); settings = null; }
    const u = await messeAlleEinstellungsSeiten(cdp, PLUGIN_ID, { lage: "Desktop" });
    zeichnePflicht(bilanz, PUNKTE.find((x) => x.startsWith("U1"))!, u.messung);
    zeichnePflicht(bilanz, PUNKTE.find((x) => x.startsWith("U2"))!, u.gegenprobe);

    // --- P1-P3: Modellprofile (Welle 50) ------------------------------------------------------------------------------
    console.log("\nP · Modellprofile");
    const pDatei = join(vaultInfo.basePath, vaultInfo.configDir, "plugins", PLUGIN_ID, "data.json");
    const pBild = async (name: string): Promise<void> => {
      const dir = args.value("bilder");
      if (!dir) return;
      const shot = await settings!.cdp.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(dir, name), Buffer.from((shot.result as { data: string }).data, "base64"));
    };
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      window.__pBestand = p.settings.endpoints;
      p.settings.endpoints = [{ id: "p-ep", label: "gui-smoke P", url: "http://127.0.0.1:9", provider: "openai", capabilities: ["chat"], enabled: true, models: [{ id: "smoke-profile-model" }] }];
      await p.saveSettings();
      return true;
    `);
    settings = await reopenSettings(cdp, port, settings);
    // Der Knopf öffnet den Namens-Dialog im aktiven Fenster.
    const pNeu = await settings.cdp.evaluate<{ ok: boolean }>(`const root = ${settings.el("root")}; const b = ${settings.el(`Array.from(root.querySelectorAll("button")).find((x) => x.textContent === "New profile")`)}; if (!b) return { ok: false }; b.click(); await new Promise((r) => setTimeout(r, 800)); const m = [...new Set([activeDocument, document, root.ownerDocument])].flatMap((doc) => Array.from(doc.querySelectorAll(".modal"))).find((x) => !x.querySelector(".vertical-tab-content") && Array.from(x.querySelectorAll("button")).some((k) => k.textContent === "Create")); if (!m) return { ok: false }; const f = m.querySelector("input"); f.value = "Smoke"; f.dispatchEvent(new Event("input", { bubbles: true })); Array.from(m.querySelectorAll("button")).find((x) => x.textContent === "Create").click(); await new Promise((r) => setTimeout(r, 1500)); return { ok: true };`);
    const pFeld = (label: string): string => `Array.from(root.querySelectorAll('.okit-collapsible-body [aria-label="${label}"]'))[0]`;
    const pSet = async (label: string, value: string): Promise<boolean> => (await settings!.cdp.evaluate<{ ok: boolean }>(`const f = ${settings!.el(pFeld(label))}; if (!f) return { ok: false }; f.value = ${q(value)}; f.dispatchEvent(new Event("input", { bubbles: true })); f.dispatchEvent(new Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 1000)); return { ok: true };`)).ok;
    const pTemp = await pSet("Temperature", "0.4");
    const pDenk = await pSet("Thinking level", "high");
    const pZu = await settings.cdp.evaluate<{ ok: boolean }>(`const dd = ${settings.el(`root.querySelector('select[aria-label="Profile"]')`)}; if (!dd) return { ok: false }; dd.value = Array.from(dd.options).find((o) => o.textContent === "Smoke").value; dd.dispatchEvent(new Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 1500)); return { ok: true };`);
    const pStand = await cdp.evaluate<{ profile: unknown; datei: unknown }>(`const pl = app.plugins.plugins[${q(PLUGIN_ID)}]; const d = await pl.loadData(); return { profile: pl.api.profileFor?.("smoke-profile-model") ?? null, datei: d.profiles };`);
    await settings.cdp.evaluate(`const t = ${settings.el(`root.querySelector(".okit-collapsible-title")`)}; t?.scrollIntoView({ block: "start" }); await new Promise((r) => setTimeout(r, 500)); return true;`);
    await pBild("p1-profile.png");
    const pJson = JSON.stringify(pStand);
    record(PUNKTE.find((x) => x.startsWith("P1"))!, pNeu.ok && pTemp && pDenk && pZu.ok && pJson.includes('"temperature":0.4') && pJson.includes('"thinking":"high"') && pJson.includes('"models":["smoke-profile-model"]'), JSON.stringify({ pNeu, pTemp, pDenk, pZu, pStand }));

    const pFokus = await settings.cdp.evaluate<{ aktiv: string | null; name: string | null }>(`
      const name = ${settings.el(pFeld("Name"))};
      const temp = ${settings.el(pFeld("Temperature"))};
      if (!name || !temp) return { aktiv: null, name: null };
      name.focus(); name.value = "Smoke zwei"; name.dispatchEvent(new Event("input", { bubbles: true }));
      temp.focus();
      await new Promise((r) => setTimeout(r, 2000));
      const doc = temp.ownerDocument;
      return { aktiv: doc.activeElement?.getAttribute("aria-label") ?? null, name: ${settings.el(pFeld("Name"))}?.value ?? null };
    `);
    record(PUNKTE.find((x) => x.startsWith("P2"))!, pFokus.aktiv === "Temperature" && pFokus.name === "Smoke zwei", JSON.stringify(pFokus));
    await pBild("p2-fokus.png");

    const lTopK = await pSet("Top K", "20");
    settings = await reopenSettings(cdp, port, settings);
    const l2 = await settings.cdp.evaluate<{ text: string | null }>(`
      const root = ${settings.el("root")};
      const n = Array.from(root.querySelectorAll(".lem-row-note")).find((x) => x.textContent.includes("Top K"));
      n?.scrollIntoView({ block: "center" });
      return { text: n?.textContent ?? null };
    `);
    await pBild("l2-hinweis.png");
    record(PUNKTE.find((x) => x.startsWith("L2"))!, lTopK && (l2.text ?? "").includes("gui-smoke P") && (l2.text ?? "").includes("Backend"), JSON.stringify({ lTopK, l2 }));

    const pOhne = JSON.parse(readFileSync(pDatei, "utf-8")) as Record<string, unknown>;
    delete pOhne.profiles;
    writeFileSync(pDatei, JSON.stringify(pOhne, null, 2));
    const pZurueck = await pollUntil<string>(cdp, `const t = await app.vault.adapter.read(${q(".obsidian/plugins/")} + ${q(PLUGIN_ID)} + "/data.json"); return JSON.parse(t).profiles?.length === 1 && app.plugins.plugins[${q(PLUGIN_ID)}].api.profileFor?.("smoke-profile-model") ? t : null;`, 20000, 500);
    record(PUNKTE.find((x) => x.startsWith("P3"))!, pZurueck !== null, pZurueck === null ? "Profile fehlen nach dem Schreiben von außen" : "wieder in data.json");
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; for (const x of [...(p.settings.profiles ?? [])]) await p.deleteProfile(x.id); p.settings.endpoints = window.__pBestand; await p.saveSettings(); return true;`);

    // --- Z1: ein Token gehört zu dem Server, für den es auf diesem Gerät eingegeben wurde ---------------------------------------
    console.log("\nZ · Token je Server");
    const zSid = await cdp.evaluate<string | null>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller;
      window.__zBestand = p.settings.endpoints;
      p.settings.endpoints = [{ id: "z-ep", label: "gui-smoke Z", url: "http://127.0.0.1:9", provider: "openai", capabilities: ["chat"], enabled: true }];
      await p.saveSettings();
      await p.setSecret(p.settings.endpoints[0], "sk-smoke-z");
      p.settings.endpoints[0].url = "http://127.0.0.1:10";
      await p.saveSettings();
      return p.settings.endpoints[0].secretId ?? null;
    `);
    activeSecretId = zSid;
    settings = await reopenSettings(cdp, port, settings);
    const zApi = (): Promise<{ fehler: string | null; token: boolean }> => cdp.evaluate(`const m = await app.plugins.plugins[${q(PLUGIN_ID)}].api.materialize("z-ep"); return { fehler: m?.error ?? null, token: JSON.stringify(m ?? null).includes("sk-smoke-z") };`);
    const zVorher = await zApi();
    const zZeile = await settings.cdp.evaluate<{ hinweis: boolean; geklickt: boolean }>(`const root = ${settings.el("root")}; const hinweis = root.textContent.includes("Token belongs to another server"); const b = Array.from(root.querySelectorAll("button")).find((x) => x.textContent === "Use it here too"); if (!b) return { hinweis, geklickt: false }; b.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 300)); return { hinweis, geklickt: true };`);
    await pBild("z1-token.png");
    await settings.cdp.evaluate(`const root = ${settings.el("root")}; Array.from(root.querySelectorAll("button")).find((x) => x.textContent === "Use it here too")?.click(); await new Promise((r) => setTimeout(r, 1500)); return true;`);
    const zNachher = await zApi();
    record(PUNKTE.find((x) => x.startsWith("Z1"))!, zZeile.hinweis && zZeile.geklickt && zVorher.fehler === "secret-missing" && !zVorher.token && zNachher.fehler === null && zNachher.token, JSON.stringify({ zZeile, zVorher, zNachher }));
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}].controller; p.settings.endpoints = window.__zBestand; await p.saveSettings(); ${zSid ? SECRET_WEG(q(zSid)) : ""} return true;`);
    activeSecretId = null;

    // --- X1-X2: data.json von außen (Obsidian Sync vom anderen Gerät), frisch geladen und noch ohne eigenes Speichern ----------
    console.log("\nX · data.json von außen");
    const xDatei = join(vaultInfo.basePath, vaultInfo.configDir, "plugins", PLUGIN_ID, "data.json");
    const xOriginal = readFileSync(xDatei, "utf-8");
    const xMit = (label: string): string => {
      const d = JSON.parse(xOriginal) as { endpoints: unknown[] };
      d.endpoints = [...d.endpoints, { id: label, label, url: "http://127.0.0.1:9/x", provider: "openai", capabilities: ["chat"], enabled: true }];
      return JSON.stringify(d, null, 2);
    };
    const xLabels = `return app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.map((e) => e.label);`;
    try {
      await cdp.evaluate(`${kReload} return true;`);
      writeFileSync(xDatei, xMit("x-older"));
      const xFrueher = new Date(Date.now() - 3_600_000);
      utimesSync(xDatei, xFrueher, xFrueher);
      await new Promise((r) => setTimeout(r, 4000));
      const xNachAlt = await cdp.evaluate<string[]>(xLabels);
      writeFileSync(xDatei, xMit("x-newer"));
      const xNachNeu = await pollUntil<string[]>(cdp, `const l = app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings.endpoints.map((e) => e.label); return l.includes("x-newer") ? l : null;`, 15000, 500);
      record(PUNKTE.find((x) => x.startsWith("X1"))!, !xNachAlt.includes("x-older"), JSON.stringify(xNachAlt));
      record(PUNKTE.find((x) => x.startsWith("X2"))!, xNachNeu !== null, JSON.stringify(xNachNeu));
    } finally {
      writeFileSync(xDatei, xOriginal);
      await cdp.evaluate(`${kReload} return true;`);
    }
  } finally {
    // B haengt seinen Fake-Endpunkt am Ende NICHT selbst aus — ohne diesen Schritt hinterlaesst
    // schon ein regulaer DURCHGELAUFENER Lauf einen Rest in settings.endpoints, den C2 des
    // naechsten Laufs faelschlich als „aus einem Ctrl-C" liest. Nach Ctrl-C raeumt das Modul.
    await zustand.schliesse();
    if (istAbgebrochen()) return;
    if (settings) closeSettings(cdp, settings);
    if (fake) await fake.close().catch(() => undefined);
    if (fakeLm) await fakeLm.close().catch(() => undefined);
    if (kindServer) await kindServer.close().catch(() => undefined);
    if (claudeStub) await claudeStub.stop().catch(() => undefined);
    cdp.close();
    // Auch nach einem Abbruch: Punkte, die nie aufgezeichnet wurden, zaehlen als „nichts gemessen“.
    abschluss();
    // Build-Herkunft-Warnung ("ungeklaert") gehoert in die Abschlusszeile, nicht nur nach oben
    // ins Protokoll — sonst wird sie zwischen neun gruenen Haken uebersehen.
    for (const w of warnungen) console.log(`\n${w}`);
  }
}

/** `STAGING_VAULTS_DIR` optional lesen, ohne bei Fehlen zu werfen — A3 prueft `data.json`
 *  nur, wenn der Ort bekannt ist; ohne die Variable wird der Punkt trotzdem gemessen (ueber
 *  Schluesselbund + UI-Text), nur die Datei-Halbmessung entfaellt mit Begruendung im Detail. */
function stagingVaultDirSafe(): string | null {
  try { return stagingVaultDir(REPO_NAME); } catch { return null; }
}

runDriver(main);
