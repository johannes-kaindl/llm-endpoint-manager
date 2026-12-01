import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import { requestUrl } from "obsidian";
import { listModels, loadLmStudioModelKind, loadModelContext, probeHeaders, probeStatus } from "../src/obsidian/http";
import { classifyEndpointStatus } from "../src/vendor/kit/endpoint_diagnostics";

// Der vendorte Obsidian-Mock (tests/vendor/kit/obsidian-mock.ts) baut `requestUrl` mit einem
// eigenen, dependency-freien Spy-Helfer (`fn`/`MockFn`), nicht mit `vi.fn` — er kennt deshalb
// `mockReset`/`mockClear` und `.mock.calls`, aber NICHT vitests `toHaveBeenCalledWith`/
// `toHaveBeenLastCalledWith` (die verlangen intern eine per tinyspy erkannte Spy-Instanz).
// Aufrufe werden deshalb direkt über `.mock.calls` geprüft statt über die Matcher.
interface MockFnLike {
  (...args: unknown[]): unknown;
  mock: { calls: unknown[][] };
  mockClear(): void;
  mockResolvedValue(v: unknown): void;
  mockRejectedValue(v: unknown): void;
  mockImplementation(impl: (...args: unknown[]) => unknown): void;
}
const rq = requestUrl as unknown as MockFnLike;
beforeEach(() => { rq.mockClear(); });

// Testumgebung ist "node" (kein jsdom, siehe vitest.config.ts) — http.ts braucht
// window.setTimeout/clearTimeout (obsidianmd/prefer-window-timers). Stub global.window
// mit den echten Node-Timern und mach das nach dieser Datei wieder rückgängig
// (Muster übernommen aus obsidian-transmute/tests/http.test.ts).
const hadWindow = "window" in globalThis;
const previousWindow = (globalThis as { window?: unknown }).window;
beforeAll(() => {
  (globalThis as { window?: unknown }).window = { setTimeout, clearTimeout };
});
afterAll(() => {
  if (hadWindow) (globalThis as { window?: unknown }).window = previousWindow;
  else delete (globalThis as { window?: unknown }).window;
});

function lastCallArg(): unknown {
  return rq.mock.calls[rq.mock.calls.length - 1]?.[0];
}

describe("probeStatus/listModels", () => {
  it("openai: GET <base>/v1/models mit Bearer, Modelle sortiert", async () => {
    rq.mockResolvedValue({ status: 200, text: JSON.stringify({ data: [{ id: "z" }, { id: "a" }] }) });
    const st = await probeStatus({ url: "http://h:1234/v1/", apiKey: "tok" }, "openai", 100);
    expect(st.reachable).toBe(true);
    expect(lastCallArg()).toEqual(expect.objectContaining({ url: "http://h:1234/v1/models", headers: { Authorization: "Bearer tok" } }));
    rq.mockResolvedValue({ status: 200, text: JSON.stringify({ data: [{ id: "z" }, { id: "a" }] }) });
    expect(await listModels({ url: "http://h:1234" }, "openai", 100)).toEqual(["a", "z"]);
  });
  it("anthropic: GET /v1/models?limit=1000 mit x-api-key und anthropic-version, nie Authorization; Modelle sortiert", async () => {
    rq.mockResolvedValue({ status: 200, text: JSON.stringify({ data: [{ id: "claude-sonnet-5-5" }, { id: "claude-haiku-5-5" }], has_more: false }) });
    const st = await probeStatus({ url: "https://api.anthropic.com", apiKey: "sk-ant-x" }, "anthropic", 100);
    expect(st.reachable).toBe(true);
    expect(lastCallArg()).toEqual(expect.objectContaining({ url: "https://api.anthropic.com/v1/models?limit=1000", headers: { "x-api-key": "sk-ant-x", "anthropic-version": "2023-06-01" } }));
    rq.mockResolvedValue({ status: 200, text: JSON.stringify({ data: [{ id: "claude-sonnet-5-5" }, { id: "claude-haiku-5-5" }] }) });
    expect(await listModels({ url: "https://api.anthropic.com", apiKey: "k" }, "anthropic", 100)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
  });
  it("anthropic: ungültiger Schlüssel (401 mit Fehlerkörper) ist nicht erreichbar mit lesbarem Grund, kein Wurf", async () => {
    rq.mockResolvedValue({ status: 401, text: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    const st = await probeStatus({ url: "https://api.anthropic.com", apiKey: "falsch" }, "anthropic", 100);
    expect(st.reachable).toBe(false);
    expect(st.kind).toBe(classifyEndpointStatus({ kind: "response", status: 401, body: {} }).kind);
    expect(await listModels({ url: "https://api.anthropic.com", apiKey: "falsch" }, "anthropic", 100)).toEqual([]);
  });
  it("probeHeaders: ohne Schlüssel kein x-api-key, andere Anbieter bleiben bei Bearer", () => {
    expect(probeHeaders({ url: "https://api.anthropic.com" }, "anthropic")).toEqual({ "anthropic-version": "2023-06-01" });
    expect(probeHeaders({ url: "http://h", apiKey: "t" }, "openai")).toEqual({ Authorization: "Bearer t" });
    expect(probeHeaders({ url: "http://h", apiKey: "t" }, "ollama")).toEqual({ Authorization: "Bearer t" });
  });
  it("a1111: eigener Pfad, Titel als Modelle; comfy: erreichbar ohne Modelle", async () => {
    rq.mockResolvedValue({ status: 200, text: JSON.stringify([{ title: "sd" }]) });
    expect(await listModels({ url: "http://h:7860" }, "a1111", 100)).toEqual(["sd"]);
    expect(lastCallArg()).toEqual(expect.objectContaining({ url: "http://h:7860/sdapi/v1/sd-models" }));
    rq.mockResolvedValue({ status: 200, text: "{}" });
    expect((await probeStatus({ url: "http://h:8188" }, "comfy", 100)).reachable).toBe(true);
    expect(await listModels({ url: "http://h:8188" }, "comfy", 100)).toEqual([]);
  });
  it("a1111 ohne Modell-Liste (Draw Things: sd-models 404): Probe fällt auf /sdapi/v1/options zurück und meldet erreichbar", async () => {
    const urls: string[] = [];
    rq.mockImplementation((arg) => {
      const url = (arg as { url: string }).url;
      urls.push(url);
      return Promise.resolve(url.endsWith("/sdapi/v1/options") ? { status: 200, text: "{}" } : { status: 404, text: "Not Found" });
    });
    const st = await probeStatus({ url: "http://127.0.0.1:7860" }, "a1111", 100);
    expect(st.reachable).toBe(true);
    expect(st.kind).toBe("ok");
    expect(urls).toEqual(["http://127.0.0.1:7860/sdapi/v1/sd-models", "http://127.0.0.1:7860/sdapi/v1/options"]);
  });
  it("a1111 mit Modell-Liste (echtes AUTOMATIC1111): eine Anfrage, kein Ausweichpfad", async () => {
    rq.mockClear();
    rq.mockResolvedValue({ status: 200, text: JSON.stringify([{ title: "sd" }]) });
    expect((await probeStatus({ url: "http://h:7860" }, "a1111", 100)).reachable).toBe(true);
    expect(rq.mock.calls.length).toBe(1);
  });
  it("a1111: auch der Ausweichpfad 404 → nicht erreichbar (kein Draw Things, kein A1111)", async () => {
    rq.mockResolvedValue({ status: 404, text: "Not Found" });
    const st = await probeStatus({ url: "http://h:7860" }, "a1111", 100);
    expect(st.reachable).toBe(false);
    expect(st.kind).toBe(classifyEndpointStatus({ kind: "response", status: 404, body: null }).kind);
  });
  it("a1111: nur 404 greift den Ausweichpfad (401 bleibt 401, kein zweiter Aufruf)", async () => {
    rq.mockClear();
    rq.mockResolvedValue({ status: 401, text: "" });
    const st = await probeStatus({ url: "http://h:7860" }, "a1111", 100);
    expect(st.reachable).toBe(false);
    expect(rq.mock.calls.length).toBe(1);
  });
  it("a1111 ohne Modell-Liste: listModels liefert [] ohne zweite Anfrage (Modelle nur, wenn vorhanden)", async () => {
    rq.mockClear();
    rq.mockResolvedValue({ status: 404, text: "Not Found" });
    expect(await listModels({ url: "http://h:7860" }, "a1111", 100)).toEqual([]);
    expect(rq.mock.calls.length).toBe(1);
  });
  it("Netzfehler → nicht erreichbar, leere Liste, kein Wurf", async () => {
    rq.mockRejectedValue(new Error("ECONNREFUSED"));
    expect((await probeStatus({ url: "http://h" }, "openai", 100)).reachable).toBe(false);
    expect(await listModels({ url: "http://h" }, "openai", 100)).toEqual([]);
  });
  it("synchroner Wurf von requestUrl selbst → nicht erreichbar, leere Liste, kein Wurf", async () => {
    // requestUrl(...) kann synchron werfen (bevor .then()/.catch() angehaengt sind) — anders als
    // ein rejected Promise, das mockRejectedValue simuliert. Deckt src/obsidian/http.ts' send().
    rq.mockImplementation(() => { throw new Error("sync boom"); });
    expect((await probeStatus({ url: "http://h" }, "openai", 100)).reachable).toBe(false);
    expect(await listModels({ url: "http://h" }, "openai", 100)).toEqual([]);
  });
  it("apple-shortcuts: reiner Plattform-Check, NIE ein Netzwerk-Aufruf (Spec § Baustein 2)", async () => {
    const st = await probeStatus({ url: "apple-shortcuts://on-device" }, "apple-shortcuts", 100);
    expect(st.reachable).toBe(true);   // obsidian-mock: Platform.isMacOS = true
    expect(rq.mock.calls.length).toBe(0);
    expect(await listModels({ url: "apple-shortcuts://on-device" }, "apple-shortcuts", 100)).toEqual([]);
    // Die eingetragenen Modelle sind die Liste (Entscheidung 2026-12-01), weiter ohne Netz.
    expect(await listModels({ url: "apple-shortcuts://on-device" }, "apple-shortcuts", 100, ["apple-fm"])).toEqual(["apple-fm"]);
    expect(rq.mock.calls.length).toBe(0);
  });
  it("a1111/comfy-klartext bei 2xx ist an classifyEndpointStatus['ok'] gebunden, kein freistehendes Literal", async () => {
    // http.ts kann KLARTEXT nicht importieren (privates const in endpoint_diagnostics.ts) und
    // traegt den Text deshalb als eigenes Literal — dieser Test verriegelt beide Werte gegeneinander,
    // damit ein Re-Vendoring mit geaendertem KLARTEXT["ok"] hier sichtbar auseinanderlaeuft statt
    // lautlos zu driften.
    const referenz = classifyEndpointStatus({ kind: "response", status: 200, body: { data: [] } });
    expect(referenz.kind).toBe("ok");
    rq.mockResolvedValue({ status: 200, text: "{}" });
    const a1111 = await probeStatus({ url: "http://h:7860" }, "a1111", 100);
    const comfy = await probeStatus({ url: "http://h:8188" }, "comfy", 100);
    expect(a1111.klartext).toBe(referenz.klartext);
    expect(comfy.klartext).toBe(referenz.klartext);
  });
});

describe("loadModelContext", () => {
  it("LM Studio: fragt /api/v0/models mit dem Schlüssel der Zeile und liefert geladen/max", async () => {
    rq.mockResolvedValue({ status: 200, text: JSON.stringify({ data: [{ id: "m", loaded_context_length: 65536, max_context_length: 262144 }] }) });
    const ctx = await loadModelContext({ url: "http://h:1234/v1", apiKey: "tok", model: "m" }, "openai");
    expect(ctx).toEqual({ loadedContextLength: 65536, maxContextLength: 262144 });
    expect(lastCallArg()).toEqual(expect.objectContaining({ url: "http://h:1234/api/v0/models", headers: { Authorization: "Bearer tok" } }));
  });
  it("ohne Modell, bei a1111/comfy/apple-shortcuts: null und KEINE Anfrage", async () => {
    rq.mockClear();
    expect(await loadModelContext({ url: "http://h:1234" }, "openai")).toBeNull();
    for (const p of ["a1111", "comfy", "apple-shortcuts"] as const) expect(await loadModelContext({ url: "http://h", model: "m" }, p)).toBeNull();
    expect(rq.mock.calls.length).toBe(0);
  });
  it("Server nennt keine Zahl oder antwortet nicht: null, kein Wurf", async () => {
    rq.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await loadModelContext({ url: "http://h:1234", model: "m" }, "openai")).toBeNull();
  });
  describe("Anthropic (Kit-Zweig `provider: \"anthropic\"`)", () => {
    const models = { data: [{ id: "claude-a", max_input_tokens: 200000, max_tokens: 64000 }, { id: "claude-b", max_input_tokens: null }], has_more: false };
    it("fragt genau einmal GET /v1/models?limit=1000 mit x-api-key und anthropic-version, nie mit Bearer, und liest max_input_tokens", async () => {
      rq.mockClear();
      rq.mockResolvedValue({ status: 200, text: JSON.stringify(models) });
      const ctx = await loadModelContext({ url: "https://api.anthropic.com", apiKey: "sk-ant-x", model: "claude-a" }, "anthropic");
      expect(ctx).toEqual({ maxContextLength: 200000 });
      expect(rq.mock.calls.length).toBe(1);
      const arg = lastCallArg() as { url: string; method: string; headers: Record<string, string> };
      expect(arg.url).toBe("https://api.anthropic.com/v1/models?limit=1000");
      expect(arg.method).toBe("GET");
      expect(arg.headers).toEqual({ "x-api-key": "sk-ant-x", "anthropic-version": "2023-06-01" });
      expect(Object.keys(arg.headers)).not.toContain("Authorization");
    });
    it("Modell ohne Fenster (null) oder nicht in der Liste: kein Wurf, keine LM-Studio-/Ollama-Anfrage", async () => {
      rq.mockClear();
      rq.mockResolvedValue({ status: 200, text: JSON.stringify(models) });
      expect(await loadModelContext({ url: "https://api.anthropic.com", apiKey: "k", model: "claude-b" }, "anthropic")).toEqual({});
      expect(await loadModelContext({ url: "https://api.anthropic.com", apiKey: "k", model: "unbekannt" }, "anthropic")).toBeNull();
      expect(rq.mock.calls.map((c) => (c[0] as { url: string }).url).every((u) => u.endsWith("/v1/models?limit=1000"))).toBe(true);
    });
    it("ohne Modell: null und keine Anfrage; 401 oder Netzfehler: null", async () => {
      rq.mockClear();
      expect(await loadModelContext({ url: "https://api.anthropic.com", apiKey: "k" }, "anthropic")).toBeNull();
      expect(rq.mock.calls.length).toBe(0);
      rq.mockResolvedValue({ status: 401, text: "{}" });
      expect(await loadModelContext({ url: "https://api.anthropic.com", model: "claude-a" }, "anthropic")).toBeNull();
      rq.mockRejectedValue(new Error("offline"));
      expect(await loadModelContext({ url: "https://api.anthropic.com", apiKey: "k", model: "claude-a" }, "anthropic")).toBeNull();
    });
  });
});

describe("loadLmStudioModelKind (nur, was LM Studio ausdrücklich sagt)", () => {
  const urls = (): string[] => rq.mock.calls.map((c) => (c[0] as { url: string }).url);
  it("v1: type llm → chat, type embedding → embedding; fragt nie Ollamas /api/show", async () => {
    rq.mockClear();
    rq.mockImplementation(((arg: { url: string }) => Promise.resolve(arg.url.endsWith("/api/v1/models")
      ? { status: 200, text: JSON.stringify({ models: [{ key: "q", type: "llm", loaded_instances: [] }, { key: "e", type: "embedding", loaded_instances: [] }] }) }
      : { status: 404, text: "" })) as never);
    expect(await loadLmStudioModelKind({ url: "http://h:1234/v1", model: "q" }, "openai")).toBe("chat");
    expect(await loadLmStudioModelKind({ url: "http://h:1234", model: "e" }, "openai")).toBe("embedding");
    expect(urls().some((u) => u.endsWith("/api/show"))).toBe(false);
  });
  it("v0 als zweite Route: type embeddings → embedding", async () => {
    rq.mockImplementation(((arg: { url: string }) => Promise.resolve(arg.url.endsWith("/api/v0/models")
      ? { status: 200, text: JSON.stringify({ data: [{ id: "e", type: "embeddings" }] }) }
      : { status: 404, text: "" })) as never);
    expect(await loadLmStudioModelKind({ url: "http://h:1234", model: "e" }, "openai")).toBe("embedding");
  });
  it("ein Ollama-Server (nur /api/show antwortet) bleibt unknown, auch bei einem Chat-Modell; Ollama-Zeilen und Zeilen ohne Modell werden gar nicht gefragt", async () => {
    rq.mockClear();
    rq.mockImplementation(((arg: { url: string }) => Promise.resolve(arg.url.endsWith("/api/show")
      ? { status: 200, text: JSON.stringify({ capabilities: ["completion"] }) }
      : { status: 404, text: "" })) as never);
    expect(await loadLmStudioModelKind({ url: "http://h:11434", model: "llama3.2:3b" }, "openai")).toBe("unknown");
    rq.mockClear();
    expect(await loadLmStudioModelKind({ url: "http://h:11434", model: "llama3.2:3b" }, "ollama")).toBe("unknown");
    expect(await loadLmStudioModelKind({ url: "http://h:1234" }, "openai")).toBe("unknown");
    expect(rq.mock.calls.length).toBe(0);
  });
  it("kein Server: unknown, kein Wurf", async () => {
    rq.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await loadLmStudioModelKind({ url: "http://h:1234", model: "q" }, "openai")).toBe("unknown");
  });
});
