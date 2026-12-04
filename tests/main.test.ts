import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { makeFakeApp, runCli } from "./vendor/kit/obsidian-mock";
import { validateCliEnvelope, validateCliStatus } from "../src/vendor/kit/cli-contract";
import { isLlmEndpointManagerApi, type LlmEndpointManagerApi } from "../src/vendor/kit/endpoint-source";
import LlmEndpointManagerPlugin from "../src/main";

describe("LlmEndpointManagerPlugin (Verdrahtung)", () => {
  it("montiert die Kit-App beim Laden: Settings-Tab, Controller und Plugin-API v1 am Plugin-Objekt", async () => {
    const app = makeFakeApp();
    const plugin = new LlmEndpointManagerPlugin(app as never, { id: "llm-endpoint-manager", name: "x", version: "0", minAppVersion: "1.15.1" } as never);
    (plugin as unknown as { loadData: () => Promise<unknown> }).loadData = () => Promise.resolve({ endpoints: [{ id: "a", url: "http://a", apiKey: "leak" }] });
    const saved: unknown[] = [];
    (plugin as unknown as { saveData: (d: unknown) => Promise<void> }).saveData = (d) => { saved.push(d); return Promise.resolve(); };
    await plugin.onload();
    // Typ-Zusage der Plugin-API v1: übersetzt nur, solange der Vertrag des Kits erfüllt ist.
    const api: LlmEndpointManagerApi = plugin.api!;
    expect(api.version).toBe(1);
    expect(isLlmEndpointManagerApi(api)).toBe(true);
    expect(api.list().map((e) => e.id)).toEqual(["a"]);
    expect((plugin as unknown as { settingTabs: unknown[] }).settingTabs).toHaveLength(1);
    await plugin.controller.saveSettings();
    expect(JSON.stringify(saved.at(-1))).not.toContain("leak");
  });
  it("meldet die Befehle am Obsidian-CLI ohne Mangel an, und jede Aktion antwortet im Vertrag ohne Token", async () => {
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    const id = "llm-endpoint-manager";
    const app = makeFakeApp();
    app.secretStorage.setSecret(`${id}-a`, "placeholder-token-0001");
    const plugin = new LlmEndpointManagerPlugin(app as never, { id, name: "x", version: "0.0.1", minAppVersion: "1.15.1" } as never);
    (plugin as unknown as { loadData: () => Promise<unknown> }).loadData = () => Promise.resolve({ endpoints: [{ id: "a", url: "http://a.test:1", secretId: `${id}-a` }, { id: "b", url: "http://b.test:2" }], migrations: { embeddingOnChatModels: true } });
    await plugin.onload();
    expect(plugin.controller.cli.defects).toEqual([]);
    expect(plugin.controller.cli.commands).toEqual(["status", "list", "models", "check", "move-to-front"].map((a) => `${id}:${a}`));
    const calls: [string, Record<string, string>][] = [["status", {}], ["list", {}], ["models", { id: "a" }], ["check", {}], ["move-to-front", { id: "b", "dry-run": "true" }]];
    for (const [action, params] of calls) {
      const raw = await runCli(plugin as never, `${id}:${action}`, { ...params, format: "json" });
      expect(raw, action).not.toContain("placeholder-token-0001");
      const env: unknown = JSON.parse(raw);
      expect(validateCliEnvelope(env), action).toEqual([]);
      if (action === "status") expect(validateCliStatus(env)).toEqual([]);
    }
    vi.unstubAllGlobals();
  });
  it("styles.css trägt jede vendorte Stylesheet-Konstante des Kits", () => {
    expect(findVendoredCss("src/vendor").map((v) => v.name)).toContain("LLM_ENDPOINT_MANAGER_CSS");
    // Ausnahme SETTING_BODY_HOST_CSS (Kit 0.117.0): die App-CSS gibt .lem-keychain-status, .lem-consumers-empty und .lem-row-note schon eigenen
    // Seitenabstand, mit der Konstante käme er doppelt. Ohne sie sieht der Block aus wie bisher. Fällt, sobald `css.ts` im Kit angeglichen ist.
    expect(missingKitCss("src/vendor", readFileSync("styles.css", "utf8"))).toEqual(["SETTING_BODY_HOST_CSS"]);
  });
});
