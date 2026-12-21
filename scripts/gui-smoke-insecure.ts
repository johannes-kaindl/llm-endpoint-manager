/**
 * GUI-Smoke „Unverschlüsselt im Heimnetz erlauben“ (W48, Sicherheitsfix obsidian-kit 59fa7802): der Schlüssel eines
 * Endpunkts geht über http nur an diese Maschine oder mit der Freigabe je Endpunkt.
 *
 * Gemessen wird ein echter Mini-Server auf der LAN-Adresse dieses Rechners (nicht Loopback: Loopback ist immer erlaubt),
 * der mitschreibt, welche Kopfzeilen ankommen. Lauf: `tools/obsidian-cdp/messlauf.sh` mit `RUNNER=smoke:insecure`
 * (Kopfkommentar von gui-smoke.ts, Rezept nur dort); Zweitinstanz, nie Port 9222.
 */
import { networkInterfaces } from "node:os";
import { createServer, type Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { attachTo, bereiteInstanzVor, clickReal, pollUntil, requireVisible, schliesseEinstellungen, type Cdp } from "../../../tools/obsidian-cdp/cdp.js";
import { createBilanz, parseArgs, runDriver } from "../../../tools/obsidian-cdp/bilanz.js";
import { capture } from "../../../tools/obsidian-cdp/shot.js";

const REPO_NAME = "llm-endpoint-manager";
const PLUGIN_ID = "llm-endpoint-manager";
const SECRET = "sk-lan-test";

const PUNKTE = [
  "P1 http-LAN-Endpunkt mit Schlüssel: Schalter „Allow unencrypted in the home network“ sichtbar, Schalter aus, Warnzeile da",
  "P2 Ohne Schalter: die Probe (api.models force) wird abgewiesen, der Server sah keine Anfrage mit Schlüssel",
  "P3 Schalter an (Klick): gespeichert, Warnzeile weg; der Server sieht jetzt Authorization: Bearer mit dem Schlüssel",
  "P4 Adresswechsel auf einen anderen Port per Eingabe: der Schalter fällt (gespeichert aus, Warnzeile zurück), der zweite Server sieht keinen Schlüssel",
  "P5 Loopback-Endpunkt mit Schlüssel: kein Schalter, der Schlüssel kommt an (unverändert)",
  "P6 https-Endpunkt mit Schlüssel: kein Schalter (unverändert)",
] as const;
const { record, abschluss } = createBilanz({ punkte: PUNKTE });
const q = (s: unknown): string => JSON.stringify(s);

interface Mit { server: Server; port: number; auth: string[]; anfragen: number; close: () => Promise<void> }
function lanIp(): string {
  for (const liste of Object.values(networkInterfaces())) for (const a of liste ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  throw new Error("keine LAN-Adresse gefunden (kein Netz?): P2 bis P4 sind ohne fremden Host nicht messbar");
}
async function startMit(host: string): Promise<Mit> {
  const m: Mit = { server: undefined as unknown as Server, port: 0, auth: [], anfragen: 0, close: () => Promise.resolve() };
  m.server = createServer((req, res) => {
    m.anfragen++;
    const a = req.headers.authorization;
    if (typeof a === "string") m.auth.push(a);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "smoke-model", object: "model" }] }));
  });
  await new Promise<void>((ok) => m.server.listen(0, host, ok));
  m.port = (m.server.address() as { port: number }).port;
  m.close = () => new Promise<void>((ok) => { m.server.closeAllConnections(); m.server.close(() => ok()); });
  return m;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const port = Number(args.value("port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("--port <1024-65535> ist Pflicht (nie 9222).");
  const bilder = args.value("bilder") || "";
  if (bilder) mkdirSync(bilder, { recursive: true });
  const cdp = await attachTo("workspace", port, REPO_NAME);
  if (!cdp) throw new Error(`Kein Obsidian-Hauptfenster auf Port ${port} für Vault „${REPO_NAME}“.`);

  const ip = lanIp();
  const lan1 = await startMit("0.0.0.0");
  const lan2 = await startMit("0.0.0.0");
  const loop = await startMit("127.0.0.1");
  interface Stelle { cdp: Cdp; el: (a: string) => string; eigenesFenster: boolean }
  let stelle = null as Stelle | null;
  const ctl = `app.plugins.plugins[${q(PLUGIN_ID)}].controller`;

  const reset = async (eps: Array<{ id: string; url: string }>): Promise<void> => {
    await cdp.evaluate(`
      const c = ${ctl};
      c.settings.endpoints = ${q(eps.map((e) => ({ id: e.id, label: e.id, url: e.url, provider: "openai", capabilities: ["chat"], enabled: true, secretId: `${PLUGIN_ID}-${e.id}` })))};
      for (const e of c.settings.endpoints) await app.secretStorage.setSecret(e.secretId, ${q(SECRET)});
      await c.saveSettings();
      return true;`);
  };
  const aufraeumen = async (): Promise<void> => {
    await cdp.evaluate(`
      const c = ${ctl};
      for (const e of c.settings.endpoints) { if (e.secretId) { const s = app.secretStorage; if (typeof s.deleteSecret === "function") await s.deleteSecret(e.secretId); else await s.setSecret(e.secretId, ""); } }
      c.settings.endpoints = []; await c.saveSettings(); return true;`).catch(() => undefined);
  };
  const oeffne = async (): Promise<void> => {
    if (stelle?.eigenesFenster) stelle.cdp.close();
    await cdp.evaluate(`app.setting.open(); await new Promise((r) => setTimeout(r, 500)); app.setting.openTabById(${q(PLUGIN_ID)}); await new Promise((r) => setTimeout(r, 1200)); return true;`);
    const modal = await cdp.evaluate<boolean>(`return Boolean(document.querySelector(".modal.mod-settings"));`);
    if (modal) stelle = { cdp, eigenesFenster: false, el: (a) => `(() => { const root = document.querySelector(".modal.mod-settings"); if (!root) return null; return (${a}) ?? null; })()` };
    else {
      const f = await attachTo("settings", port, REPO_NAME);
      if (!f) throw new Error("Kein Einstellungsfenster gefunden.");
      stelle = { cdp: f, eigenesFenster: true, el: (a) => `(() => { const root = document.body; return (${a}) ?? null; })()` };
      await requireVisible(f).catch(() => undefined);
    }
  };
  const ZEILE = (text: string): string => `Array.from(root.querySelectorAll(".setting-item")).find((s) => (s.querySelector(".setting-item-name")?.textContent ?? "").trim() === ${q(text)})`;
  const NAME = "Allow unencrypted in the home network";
  const sicht = async (): Promise<{ da: boolean; an: boolean; warn: boolean }> => {
    const s = stelle!;
    return s.cdp.evaluate<{ da: boolean; an: boolean; warn: boolean }>(`
      const z = ${s.el(ZEILE(NAME))};
      const warn = Array.from(${s.el(`root.querySelectorAll(".lem-row-warn")`)}).some((w) => /not sent/i.test(w.textContent || ""));
      return { da: Boolean(z), an: Boolean(z && z.querySelector(".checkbox-container.is-enabled")), warn };`);
  };
  const aufnahme = async (name: string): Promise<void> => {
    if (!bilder || !stelle) return;
    await stelle.cdp.evaluate(`
      const z = ${stelle.el(ZEILE(NAME))};
      if (z) z.scrollIntoView({ block: "center" });
      return Boolean(z);`);
    await new Promise((r) => setTimeout(r, 400));
    const png = await capture(stelle.cdp);
    writeFileSync(join(bilder, name), png);
  };
  const modelle = (id: string): Promise<unknown> => cdp.evaluate(`
    const api = app.plugins.plugins[${q(PLUGIN_ID)}].api;
    const r = await api.models(${q(id)}, { force: true });
    return r;`);

  try {
    await requireVisible(cdp);
    await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
    await cdp.evaluate(`try { await app.plugins.disablePlugin(${q(PLUGIN_ID)}); await app.plugins.enablePlugin(${q(PLUGIN_ID)}); } catch {} return true;`);
    await pollUntil(cdp, `return app.plugins.plugins[${q(PLUGIN_ID)}]?.controller ? true : null;`, 8000, 300);

    // P1 + P2 + P3
    await reset([{ id: "lan", url: `http://${ip}:${lan1.port}` }]);
    await oeffne();
    const s1 = await sicht();
    await aufnahme("p1-schalter-aus-mit-warnzeile.png");
    record("P1 http-LAN-Endpunkt mit Schlüssel: Schalter „Allow unencrypted in the home network“ sichtbar, Schalter aus, Warnzeile da", s1.da && !s1.an && s1.warn, JSON.stringify(s1));

    const r2 = await modelle("lan");
    record("P2 Ohne Schalter: die Probe (api.models force) wird abgewiesen, der Server sah keine Anfrage mit Schlüssel", lan1.auth.length === 0, `Antwort=${JSON.stringify(r2)} · Anfragen=${lan1.anfragen}, mit Authorization=${lan1.auth.length}`);

    const klick = await clickReal(stelle!.cdp, stelle!.el(`${ZEILE(NAME)}.querySelector(".checkbox-container")`));
    const gespeichert = await pollUntil<{ v: boolean }>(cdp, `const e = ${ctl}.settings.endpoints[0]; return e && e.allowInsecureHttp === true ? { v: true } : null;`, 6000, 200);
    await oeffne();
    const s3 = await sicht();
    await aufnahme("p3-schalter-an.png");
    const r3 = await modelle("lan");
    record("P3 Schalter an (Klick): gespeichert, Warnzeile weg; der Server sieht jetzt Authorization: Bearer mit dem Schlüssel",
      klick && gespeichert !== null && s3.an && !s3.warn && lan1.auth.includes(`Bearer ${SECRET}`),
      `Klick=${klick} · gespeichert=${gespeichert !== null} · Ansicht=${JSON.stringify(s3)} · Server sah ${JSON.stringify(lan1.auth)} · Antwort=${JSON.stringify(r3)}`);

    // P4: Adresswechsel per Eingabe in der URL-Zeile
    const neu = `http://${ip}:${lan2.port}`;
    await stelle!.cdp.evaluate(`
      const i = ${stelle!.el(`root.querySelector(".okit-ep-row input[type=text]")`)};
      if (!i) return false;
      i.value = ${q(neu)};
      i.dispatchEvent(new Event("input", { bubbles: true }));
      i.dispatchEvent(new Event("change", { bubbles: true }));
      i.dispatchEvent(new Event("blur", { bubbles: true }));
      return true;`);
    const gewechselt = await pollUntil<{ url: string; flag: unknown }>(cdp, `const e = ${ctl}.settings.endpoints[0]; return e && e.url === ${q(neu)} ? { url: e.url, flag: e.allowInsecureHttp ?? null } : null;`, 6000, 200);
    await oeffne();
    const s4 = await sicht();
    await aufnahme("p4-nach-adresswechsel.png");
    await modelle("lan");
    record("P4 Adresswechsel auf einen anderen Port per Eingabe: der Schalter fällt (gespeichert aus, Warnzeile zurück), der zweite Server sieht keinen Schlüssel",
      gewechselt !== null && gewechselt.flag === null && s4.da && !s4.an && s4.warn && lan2.auth.length === 0,
      `Zustand=${JSON.stringify(gewechselt)} · Ansicht=${JSON.stringify(s4)} · Server 2: Anfragen=${lan2.anfragen}, Authorization=${lan2.auth.length}`);

    // P5 Loopback
    await reset([{ id: "loop", url: `http://127.0.0.1:${loop.port}` }]);
    await oeffne();
    const s5 = await sicht();
    await modelle("loop");
    await aufnahme("p5-loopback.png");
    record("P5 Loopback-Endpunkt mit Schlüssel: kein Schalter, der Schlüssel kommt an (unverändert)", !s5.da && loop.auth.includes(`Bearer ${SECRET}`), `Ansicht=${JSON.stringify(s5)} · Server sah ${JSON.stringify(loop.auth)}`);

    // P6 https
    await reset([{ id: "tls", url: "https://llm.example.invalid" }]);
    await oeffne();
    const s6 = await sicht();
    await aufnahme("p6-https.png");
    record("P6 https-Endpunkt mit Schlüssel: kein Schalter (unverändert)", !s6.da && !s6.warn, `Ansicht=${JSON.stringify(s6)}`);
  } finally {
    await aufraeumen();
    const letzte = stelle as Stelle | null;
    if (letzte) { if (letzte.eigenesFenster) letzte.cdp.close(); else void schliesseEinstellungen(cdp); }
    await Promise.all([lan1.close(), lan2.close(), loop.close()]).catch(() => undefined);
    cdp.close();
    abschluss();
  }
}

runDriver(main);
