import { describe, it, expect } from "vitest";
import { DEFAULT_SETTINGS, configuredModelNames, labelFromUrl, loadSettings, normalizeEndpointEntry, secretIdOf, toPersisted, withProvider, type ManagedEndpoint } from "../src/core/model";
import { validateEndpointInput } from "../src/vendor/kit/endpoint_diagnostics";

const mint = (() => { let n = 0; return () => `id-${++n}`; })();

describe("normalizeEndpointEntry", () => {
  it("ergänzt fehlende Felder mit Defaults und vergibt eine ID", () => {
    expect(normalizeEndpointEntry({ url: "http://localhost:1234" }, () => "x1")).toEqual({
      id: "x1", label: "localhost:1234", url: "http://localhost:1234",
      provider: "openai", capabilities: ["chat"], enabled: true,
    });
  });
  it("verwirft Einträge ohne URL, unbekannte Provider/Fähigkeiten und jedes apiKey", () => {
    expect(normalizeEndpointEntry({ url: "  " }, () => "x")).toBeNull();
    const e = normalizeEndpointEntry({ url: "http://a", provider: "azure", capabilities: ["chat", "magic", "chat"], apiKey: "sk", model: " m " }, () => "x");
    expect(e).toEqual({ id: "x", label: "a", url: "http://a", provider: "openai", capabilities: ["chat"], enabled: true, model: "m" });
    expect(e && "apiKey" in e).toBe(false);
  });
  it("behält id, label, secretId, enabled=false", () => {
    expect(normalizeEndpointEntry({ id: "keep", label: "L", url: "http://a", enabled: false, secretId: "llm-endpoint-manager-keep" }, () => "x"))
      .toMatchObject({ id: "keep", label: "L", enabled: false, secretId: "llm-endpoint-manager-keep" });
  });
});

describe("loadSettings", () => {
  it("liefert Defaults bei null/undefined/Müll", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings("x")).toEqual(DEFAULT_SETTINGS);
  });
  it("normalisiert die Liste und setzt version 1", () => {
    const s = loadSettings({ version: 99, endpoints: [{ url: "http://a" }, { url: "" }, 5] }, mint);
    expect(s.version).toBe(1);
    expect(s.endpoints.map(e => e.url)).toEqual(["http://a"]);
  });
  it("behält nur bekannte Felder und die Migrationsmarke nur bei true (validateSettings)", () => {
    expect(loadSettings({ endpoints: [], migrations: { embeddingOnChatModels: true }, junk: 1 }, mint))
      .toEqual({ version: 1, endpoints: [], migrations: { embeddingOnChatModels: true } });
    expect(loadSettings({ endpoints: "x", migrations: { embeddingOnChatModels: "yes" } }, mint)).toEqual({ version: 1, endpoints: [] });
  });
});

describe("toPersisted", () => {
  it("entfernt apiKey, auch wenn es zur Laufzeit gesetzt wurde", () => {
    const s = loadSettings({ endpoints: [{ url: "http://a" }] }, mint);
    (s.endpoints[0] as { apiKey?: string }).apiKey = "leak";
    expect("apiKey" in (toPersisted(s).endpoints[0] ?? {})).toBe(false);
  });
});

describe("Hilfen", () => {
  it("secretIdOf nutzt den Plugin-Präfix", () => {
    expect(secretIdOf("3f2a")).toBe("llm-endpoint-manager-3f2a");
  });
  it("labelFromUrl nimmt Host und Port, ohne Schema und Pfad", () => {
    expect(labelFromUrl("http://localhost:1234/v1")).toBe("localhost:1234");
    expect(labelFromUrl("https://api.openai.com")).toBe("api.openai.com");
    expect(labelFromUrl("kaputt")).toBe("kaputt");
    expect(labelFromUrl("https://")).toBe("");   // Platzhalter ohne Host ist kein Label
    expect(labelFromUrl("http:")).toBe("");
  });
});

describe("models and backend", () => {
  it("keeps valid model rows and backend, and toPersisted keeps them", () => {
    const s = loadSettings({ endpoints: [{
      id: "e1", label: "LGS", url: "https://h/api", capabilities: ["chat"],
      backend: "openwebui",
      models: [{ id: "verdigado-pro", family: "gpt-oss" }, { id: "a", aliasOf: "b" }],
    }] });
    expect(s.endpoints[0]!.backend).toBe("openwebui");
    expect(s.endpoints[0]!.models).toEqual([{ id: "verdigado-pro", family: "gpt-oss" }, { id: "a", aliasOf: "b" }]);
    expect(toPersisted(s).endpoints[0]!.models).toEqual(s.endpoints[0]!.models);
  });
  it("drops unknown backend, unknown family, self-alias and rows without id", () => {
    const s = loadSettings({ endpoints: [{
      id: "e1", url: "http://h", capabilities: ["chat"],
      backend: "vllm", models: [{ id: "m", family: "llama", aliasOf: "m" }, { family: "gemma4" }, "x"],
    }] });
    expect(s.endpoints[0]!.backend).toBeUndefined();
    expect(s.endpoints[0]!.models).toEqual([{ id: "m" }]);
  });
});

describe("displayFamily", () => {
  it("keeps a valid displayFamily (incl. apple-fm) and drops an unknown one", () => {
    const s = loadSettings({ endpoints: [{
      id: "e1", label: "A", url: "apple-shortcuts://on-device", provider: "apple-shortcuts", capabilities: ["chat"],
      models: [{ id: "apple-fm", displayFamily: "apple-fm" }, { id: "g", family: "gpt-oss", displayFamily: "gpt-oss" }, { id: "x", displayFamily: "llama" }],
    }] });
    expect(s.endpoints[0]!.models).toEqual([
      { id: "apple-fm", displayFamily: "apple-fm" }, { id: "g", family: "gpt-oss", displayFamily: "gpt-oss" }, { id: "x" },
    ]);
  });
});

describe("transport und shortcut (apple-shortcuts)", () => {
  it("uebernimmt transport und shortcut bei gueltigen Werten", () => {
    const e = normalizeEndpointEntry(
      { url: "apple-shortcuts://on-device", provider: "apple-shortcuts", transport: "shortcuts", shortcut: { name: "Ask On-Device Model (Obsidian)", timeoutMs: 30000 } },
      () => "x",
    );
    expect(e?.transport).toBe("shortcuts");
    expect(e?.shortcut).toEqual({ name: "Ask On-Device Model (Obsidian)", timeoutMs: 30000 });
  });
  it("verwirft unbekannten transport und unvollstaendigen shortcut", () => {
    const e1 = normalizeEndpointEntry({ url: "http://a", transport: "carrier-pigeon" }, () => "x");
    expect(e1?.transport).toBeUndefined();
    const e2 = normalizeEndpointEntry({ url: "http://a", shortcut: { name: "X" } }, () => "x");
    expect(e2?.shortcut).toBeUndefined();
    const e3 = normalizeEndpointEntry({ url: "http://a", shortcut: { timeoutMs: 1000 } }, () => "x");
    expect(e3?.shortcut).toBeUndefined();
  });
  it("toPersisted behaelt transport/shortcut", () => {
    const s = loadSettings({ endpoints: [{
      id: "e1", url: "apple-shortcuts://on-device", provider: "apple-shortcuts", capabilities: ["chat"],
      transport: "shortcuts", shortcut: { name: "Ask On-Device Model (Obsidian)", timeoutMs: 30000 },
    }] });
    expect(toPersisted(s).endpoints[0]!.transport).toBe("shortcuts");
    expect(toPersisted(s).endpoints[0]!.shortcut).toEqual({ name: "Ask On-Device Model (Obsidian)", timeoutMs: 30000 });
  });
});

describe("Anbieter anthropic (Welle 23)", () => {
  it("ein Eintrag mit provider anthropic trägt immer transport und backend anthropic, auch wenn die Datei sie nicht nennt oder falsch nennt", () => {
    const a = normalizeEndpointEntry({ url: "https://api.anthropic.com", provider: "anthropic" }, () => "x");
    expect([a?.provider, a?.transport, a?.backend]).toEqual(["anthropic", "anthropic", "anthropic"]);
    const b = normalizeEndpointEntry({ url: "https://api.anthropic.com", provider: "anthropic", transport: "http", backend: "openai" }, () => "x");
    expect([b?.transport, b?.backend]).toEqual(["anthropic", "openai"]);   // ein ausdrücklich gesetztes Backend bleibt, der Transport nicht
  });
  it("transport anthropic überlebt Laden und Speichern", () => {
    const s = loadSettings({ endpoints: [{ id: "c", url: "https://api.anthropic.com", provider: "anthropic", capabilities: ["chat"] }] });
    expect(toPersisted(s).endpoints[0]).toMatchObject({ provider: "anthropic", transport: "anthropic", backend: "anthropic" });
  });
  it("withProvider: anthropic setzt Transport und Backend, ein Wechsel zurück nimmt beide weg, ein fremdes Backend bleibt", () => {
    const e: ManagedEndpoint = { id: "e", label: "E", url: "http://a", provider: "openai", capabilities: ["chat"], enabled: true, backend: "lmstudio" };
    withProvider(e, "anthropic");
    expect([e.provider, e.transport, e.backend]).toEqual(["anthropic", "anthropic", "anthropic"]);
    withProvider(e, "openai");
    expect([e.provider, e.transport, e.backend]).toEqual(["openai", undefined, undefined]);
    const f: ManagedEndpoint = { id: "f", label: "F", url: "http://a", provider: "openai", capabilities: ["chat"], enabled: true, backend: "lmstudio", transport: "shortcuts" };
    withProvider(f, "ollama");
    expect([f.transport, f.backend]).toEqual(["shortcuts", "lmstudio"]);   // nur, was von anthropic stammt, fällt weg
  });
});

describe("Marke migrations.embeddingOnChatModels", () => {
  it("bleibt über Laden und Speichern erhalten, fehlt bei fehlender Marke, und Unsinn wird verworfen", async () => {
    const { loadSettings, toPersisted } = await import("../src/core/model");
    const withMark = loadSettings({ endpoints: [], migrations: { embeddingOnChatModels: true } });
    expect(withMark.migrations).toEqual({ embeddingOnChatModels: true });
    expect(toPersisted(withMark).migrations).toEqual({ embeddingOnChatModels: true });
    expect("migrations" in loadSettings({ endpoints: [] })).toBe(false);
    expect("migrations" in toPersisted(loadSettings({ endpoints: [] }))).toBe(false);
    expect("migrations" in loadSettings({ endpoints: [], migrations: { embeddingOnChatModels: "ja" } })).toBe(false);
    expect("migrations" in loadSettings({ endpoints: [], migrations: 3 })).toBe(false);
  });
});

describe("0.0.0.0 als Zieladresse (Welle 34, Messung auf Windows/Linux/Handy steht aus)", () => {
  const raw = { id: "dt", label: "Draw Things", url: "http://0.0.0.0:7860", provider: "a1111", capabilities: ["image"] };
  it("die Adresse bleibt beim Laden, Speichern und Auflösen unverändert (Roundtrip-Treue), auch über Neustart", () => {
    const loaded = loadSettings({ version: 1, endpoints: [raw] }, mint);
    expect(loaded.endpoints[0]!.url).toBe("http://0.0.0.0:7860");
    const again = loadSettings(JSON.parse(JSON.stringify(toPersisted(loaded))), mint);
    expect(again.endpoints[0]!.url).toBe("http://0.0.0.0:7860");
    withProvider(again.endpoints[0]!, "comfy");
    expect(again.endpoints[0]!.url).toBe("http://0.0.0.0:7860");
  });
  it("die Warnung vor einer Platzhalter-Adresse gilt für 0.0.0.0 und nicht für 127.0.0.1", () => {
    expect(validateEndpointInput("http://0.0.0.0:7860").some((w) => w.rule === "placeholder-ip")).toBe(true);
    expect(validateEndpointInput("http://127.0.0.1:7860").some((w) => w.rule === "placeholder-ip")).toBe(false);
  });
});

describe("configuredModelNames (Modell-Liste ohne Abfrage, apple-shortcuts)", () => {
  it("nimmt die Modellzeilen in Reihenfolge, dann das Standardmodell, ohne Doppel", () => {
    expect(configuredModelNames({ models: [{ id: "apple-fm" }, { id: "b" }], model: "b" })).toEqual(["apple-fm", "b"]);
    expect(configuredModelNames({ models: [{ id: "apple-fm" }], model: "x" })).toEqual(["apple-fm", "x"]);
  });
  it("ohne Eintrag ist die Liste leer (dann bleibt der Hinweis „keine Liste“)", () => {
    expect(configuredModelNames({})).toEqual([]);
    expect(configuredModelNames({ model: "" })).toEqual([]);
  });
});
