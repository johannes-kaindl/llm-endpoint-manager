import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { makeFakeApp } from "./vendor/kit/obsidian-mock";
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
  it("styles.css trägt jede vendorte Stylesheet-Konstante des Kits", () => {
    expect(findVendoredCss("src/vendor").map((v) => v.name)).toContain("LLM_ENDPOINT_MANAGER_CSS");
    // Ausnahme SETTING_BODY_HOST_CSS (Kit 0.117.0): die App-CSS gibt .lem-keychain-status, .lem-consumers-empty und .lem-row-note schon eigenen
    // Seitenabstand, mit der Konstante käme er doppelt. Ohne sie sieht der Block aus wie bisher. Fällt, sobald `css.ts` im Kit angeglichen ist.
    expect(missingKitCss("src/vendor", readFileSync("styles.css", "utf8"))).toEqual(["SETTING_BODY_HOST_CSS"]);
  });
});
