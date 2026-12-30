// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/core/provider.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { extractModelIds } from "../../../kit/endpoint_diagnostics";
import type { ApiModelInfo } from "../../../kit/endpoint-source";
import type { BackendId } from "../../../kit/sampling-profiles";
import type { Capability, EndpointTransport, Provider, ShortcutTransportConfig } from "./model";
import { ANTHROPIC_URL, APPLE_SHORTCUTS_URL, DEFAULT_SHORTCUT_NAME, DEFAULT_SHORTCUT_TIMEOUT_MS } from "./model";

export interface ProviderProbe {
  /** Pfad relativ zur normalisierten Basis-URL (ohne /v1), der Erreichbarkeit UND Modell-Liste liefert. */
  path: string;
  /** Ausweichpfad, den NUR die Erreichbarkeits-Probe nimmt, wenn `path` mit 404 antwortet: ein Server, der die Schnittstelle spricht, aber diese Liste nicht führt
   *  (Draw Things antwortet auf `/sdapi/v1/sd-models` mit 404, auf `/sdapi/v1/options` mit 200). Die Modell-Liste fragt ihn nie. */
  fallbackPath?: string;
  models(body: unknown): string[];
}

/** Wire-Format → Probe-Pfad. Der Manager spricht keine Bild-API, er prüft nur, ob der Server
 *  antwortet, und liest, wo es eine gibt, die Modell-Liste. `apple-shortcuts` hat KEINEN
 *  HTTP-Pfad (Spec § Baustein 2): `null` heißt hier "gar nicht per HTTP fragen", nicht "unbekannt"
 *  — Erreichbarkeit läuft für diesen Provider über einen Plattform-Check (src/obsidian/http.ts). */
export function providerProbe(p: Provider): ProviderProbe | null {
  switch (p) {
    case "openai":
    case "ollama":
      return { path: "/v1/models", models: (body) => extractModelIds(body).sort() };
    case "a1111":
      return {
        path: "/sdapi/v1/sd-models",
        fallbackPath: "/sdapi/v1/options",
        models: (body) => Array.isArray(body)
          ? body.map((m) => (m && typeof m === "object" && typeof (m as { title?: unknown }).title === "string" ? (m as { title: string }).title : "")).filter(Boolean)
          : [],
      };
    case "comfy":
      return { path: "/system_stats", models: () => [] };
    case "anthropic":
      // Wie openai/ollama `{data:[{id,…}]}`; ohne `limit` liefert die API nur die ersten 20 Modelle. Die Kopfzeilen
      // (x-api-key, anthropic-version) setzt http.ts.
      return { path: "/v1/models?limit=1000", models: (body) => extractModelIds(body).sort() };
    case "apple-shortcuts":
      return null;
  }
}

export interface ProviderPreset {
  /** Vorbelegte Modellzeilen (additiv): ein Anbieter ohne Modell-Liste zum Abfragen (apple-shortcuts) beschreibt sein eines Modell hier; die Preset-Anlage kopiert sie in den Endpunkt. */
  models?: ApiModelInfo[];
  /** Kanonische (englische) Bezeichnung; die Oberfläche zeigt sie über `labelKey`, sofern gesetzt. Marken (LM Studio, Ollama) tragen keinen Schlüssel. */
  label: string;
  labelKey?: string;
  url: string;
  provider: Provider;
  capabilities: Capability[];
  transport?: Exclude<EndpointTransport, "http">;
  shortcut?: ShortcutTransportConfig;
  /** Das Backend, das der Eintrag trägt (Anthropic: der Manager sagt es, die Plugins brauchen es für das Sampling-Profil). */
  backend?: BackendId;
  /** „Springt nie ein“ vorgewählt (externer Dienst, Entscheidung Johannes 2026-12-11). */
  neverFallback?: boolean;
  /** Ein Satz, der im Tooltip der Vorlage steht, wo ein Plugin-Zusammenhang erklärt werden muss (Claude: welche Plugins schon können). */
  hintKey?: string;
}

export const PRESETS: readonly ProviderPreset[] = [
  // Kein `embedding`: ein Endpunkt trägt ein Standardmodell, und das ist bei LM Studio ein Chat-Modell (Welle 33). Wer Embeddings will, legt einen eigenen Endpunkt mit dem Embedding-Modell an.
  { label: "LM Studio", url: "http://localhost:1234", provider: "openai", capabilities: ["chat", "vision"], backend: "lmstudio" },
  { label: "Ollama", url: "http://localhost:11434", provider: "ollama", capabilities: ["chat", "embedding"], backend: "ollama" },
  { label: "OpenAI-compatible cloud", labelKey: "preset.cloud", url: "https://", provider: "openai", capabilities: ["chat"] },
  {
    label: "Apple Intelligence (on-device)", labelKey: "preset.apple", url: APPLE_SHORTCUTS_URL, provider: "apple-shortcuts", capabilities: ["chat"],
    models: [{ id: "apple-fm", displayFamily: "apple-fm" }],
    transport: "shortcuts", shortcut: { name: DEFAULT_SHORTCUT_NAME, timeoutMs: DEFAULT_SHORTCUT_TIMEOUT_MS },
  },
  {
    label: "Anthropic (Claude API)", labelKey: "preset.anthropic", hintKey: "preset.anthropic.hint", url: ANTHROPIC_URL, provider: "anthropic", capabilities: ["chat", "vision"],
    transport: "anthropic", backend: "anthropic", neverFallback: true,
  },
];

/** Frühere Vorgaben eines Presets, die ältere Zeilen noch tragen (bis Welle 33 setzte LM Studio auch `embedding`): eine Liste, die noch genau so steht, hat der Nutzer nie angefasst. */
const FORMER_PRESET_CAPABILITIES: readonly (readonly Capability[])[] = [["chat", "vision", "embedding"]];

const IMAGE_PROVIDERS: readonly Provider[] = ["a1111", "comfy"];

function sameSet(a: readonly Capability[], b: readonly Capability[]): boolean {
  return a.length === b.length && a.every((c) => b.includes(c));
}

/** Fähigkeiten nach einem Protokollwechsel. Wechselt eine Zeile auf ein Bild-Protokoll (a1111, comfy), wird `image` vorbelegt:
 *  steht die Liste noch genau auf der Vorgabe eines Presets (LM Studio, Ollama, Cloud …) oder ist leer, hat der Nutzer sie nie
 *  angefasst, und sie wird zu `["image"]` — sonst bekäme `resolve("chat")` einen Bild-Server. Eine bewusst angepasste Liste bleibt, `image`
 *  kommt nur dazu. Jedes andere Protokoll lässt die Liste unberührt. Gibt eine neue Liste zurück. */
export function capabilitiesForProvider(caps: readonly Capability[], provider: Provider): Capability[] {
  if (!IMAGE_PROVIDERS.includes(provider)) return [...caps];
  if (caps.includes("image")) return [...caps];
  if (caps.length === 0 || PRESETS.some((p) => sameSet(p.capabilities, caps)) || FORMER_PRESET_CAPABILITIES.some((c) => sameSet(c, caps))) return ["image"];
  return [...caps, "image"];
}
