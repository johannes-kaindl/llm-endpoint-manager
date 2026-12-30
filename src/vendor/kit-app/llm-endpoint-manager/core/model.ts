// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/core/model.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { type AssignedModelProfile } from "../../../kit/model-profiles";
import { nonEmptyTrimmed } from "../../../kit/read-value";
import { arrayThen, validateSettings } from "../../../kit/settings_schema";
import { isRecord } from "../../../kit/is-record";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import { secretIdFor } from "../../../kit/secrets";
import type { Provider, Capability, ApiModelInfo, EndpointTransport, ShortcutTransportConfig } from "../../../kit/endpoint-source";
import { BACKEND_IDS, FAMILY_IDS, MODEL_FAMILY_IDS, type BackendId, type FamilyId, type ModelFamilyId } from "../../../kit/sampling-profiles";
import { readModelProfiles } from "../../../kit/model-profile-list";

export type { Provider, Capability, EndpointTransport, ShortcutTransportConfig } from "../../../kit/endpoint-source";

/** `as const satisfies` statt eines Laufzeit-Arrays über dem Typ: erweitert ein Re-Vendoring die
 *  `Provider`/`Capability`-Union der Kit-Quelle, bricht der Compiler HIER statt still einen
 *  unbekannten Wert in `normalizeEndpointEntry` auf "openai" herunterzustufen bzw. im
 *  Settings-Dropdown wegzulassen (Finding 3, Whole-Branch-Review). */
export const PROVIDERS = ["openai", "ollama", "a1111", "comfy", "apple-shortcuts", "anthropic"] as const satisfies readonly Provider[];
export type _AlleProviderAbgedeckt = Exclude<Provider, (typeof PROVIDERS)[number]> extends never ? true : never;

export const CAPABILITIES = ["chat", "embedding", "vision", "image"] as const satisfies readonly Capability[];
export type _AlleCapabilityAbgedeckt = Exclude<Capability, (typeof CAPABILITIES)[number]> extends never ? true : never;
/** Die Typen oben prüfen nichts, solange niemand sie belegt: erst die Zuweisung erzwingt `never`-Freiheit. */
export const _pruefeProvider: _AlleProviderAbgedeckt = true;
export const _pruefeCapability: _AlleCapabilityAbgedeckt = true;

/** Modellzeile, wie sie in data.json liegt: der API-Vertrag plus die Wahl des Nutzers zu „liest Bilder“. */
export type StoredModel = ApiModelInfo & { visionChoice?: "yes" | "no" };

/** Ein Endpunkt des Managers. `extends EndpointConfig`, damit der Kit-Listen-Editor
 *  (buildEndpointList<T>) URL, Reihenfolge und Modell unverändert bedient — `model` ist hier das
 *  Default-Modell des Endpunkts (Spec nennt es nach außen `defaultModel`). `apiKey` ist im
 *  gespeicherten Zustand IMMER abwesend: das Token lebt im Schlüsselbund unter `secretId`. */
export interface ManagedEndpoint extends EndpointConfig {
  id: string;
  label: string;
  provider: Provider;
  capabilities: Capability[];
  enabled: boolean;
  secretId?: string;
  backend?: BackendId;
  models?: StoredModel[];
  /** Additiv, Opt-in (Spec § Baustein 2): fehlt das Feld, ist der Endpunkt `"http"` wie bisher.
   *  `shortcut` ist nur bei `transport: "shortcuts"` gesetzt. */
  transport?: EndpointTransport;
  shortcut?: ShortcutTransportConfig;
  /** „Springt nie ein“ (Entscheidung Johannes 2026-12-11, Datenschutz): der Eintrag wird nie als Ersatz für einen Eintrag darüber gewählt
   *  (Regel `standsInBlocked` in reachability.ts). Fehlt = nein. */
  neverFallback?: boolean;
}

/** `url` ist bei `EndpointConfig` Pflicht, obwohl ein Kurzbefehl-Endpunkt kein HTTP-Ziel hat —
 *  dieser Platzhalter macht die Normalisierung/Dedupe-Logik (`normalizeEndpoint`) stabil, ohne
 *  dass irgendein Code ihn je als URL anfragt (`providerProbe("apple-shortcuts")` liefert `null`,
 *  s. provider.ts). */
export const APPLE_SHORTCUTS_URL = "apple-shortcuts://on-device";
export const ANTHROPIC_URL = "https://api.anthropic.com";
export const DEFAULT_SHORTCUT_NAME = "Ask On-Device Model (Obsidian)";
/** Spike-Messung: 8–14 s Rundlauf bei > 8k Zeichen Payload (Spec § Kontext und Messgrundlage).
 *  30 s Marge für Guardrail-Prüfung und langsamere Geräte. */
export const DEFAULT_SHORTCUT_TIMEOUT_MS = 30_000;

/** Marken einmaliger Bereinigungen des Bestands: ohne Marke läuft die Bereinigung, mit Marke nie wieder (wer danach bewusst etwas wieder einschaltet, verliert es nicht beim nächsten Start). */
export interface SettingsMigrations { embeddingOnChatModels?: boolean }

export interface ManagerSettings {
  version: 1;
  endpoints: ManagedEndpoint[];
  /** Modellprofile samt den Modellnamen, denen sie zugewiesen sind (ein Modell hat höchstens eines, über alle Endpunkte). Steht immer in data.json, auch leer: fehlt der Schlüssel, hat eine
   *  ältere Fassung des Managers die Datei geschrieben (Sync, Downgrade) und der Controller stellt die Profile aus der Kopie dieses Geräts wieder her. */
  profiles: AssignedModelProfile[];
  migrations?: SettingsMigrations;
}

export const DEFAULT_SETTINGS: ManagerSettings = { version: 1, endpoints: [], profiles: [] };
export const SECRET_PREFIX = "llm-endpoint-manager";

export function secretIdOf(id: string): string {
  return secretIdFor(SECRET_PREFIX, id);
}

export function newId(): string {
  return crypto.randomUUID();
}

/** Host (mit Port) als Anzeigename; leer, wenn die Adresse nur ein Schema ohne Host ist — der
 *  Preset „OpenAI-compatible cloud“ startet mit `https://`, und das ist kein Name. Der Aufrufer
 *  entscheidet den Ersatz (Preset-Name, i18n-Platzhalter). */
export function labelFromUrl(url: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/*$/i.test(url.trim())) return "";
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url;
  }
}

const str = (v: unknown): string => nonEmptyTrimmed(v) ?? "";

function backendOf(raw: unknown): BackendId | undefined {
  return typeof raw === "string" && (BACKEND_IDS as readonly string[]).includes(raw) ? (raw as BackendId) : undefined;
}

function modelsOf(raw: unknown): ApiModelInfo[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ApiModelInfo[] = [];
  for (const r of raw) {
    if (typeof r !== "object" || r === null) continue;
    const o = r as Record<string, unknown>;
    const id = str(o.id);
    if (!id) continue;
    const row: ApiModelInfo = { id };
    if (typeof o.family === "string" && (FAMILY_IDS as readonly string[]).includes(o.family)) row.family = o.family as FamilyId;
    // Anzeige-Familie gegen MODEL_FAMILY_IDS (kennt apple-fm), nicht gegen FAMILY_IDS (Sampling-Familien).
    if (typeof o.displayFamily === "string" && (MODEL_FAMILY_IDS as readonly string[]).includes(o.displayFamily)) row.displayFamily = o.displayFamily as ModelFamilyId;
    const alias = str(o.aliasOf);
    if (alias && alias !== id) row.aliasOf = alias;
    // Die Wahl des Nutzers (ja/nein) steht als `visionChoice`; „automatisch“ ist das fehlende Feld, die abgeleitete `vision` steht nie in data.json.
    if (o.visionChoice === "yes" || o.visionChoice === "no") (row as StoredModel).visionChoice = o.visionChoice;
    out.push(row);
  }
  return out;
}

function transportOf(raw: unknown): EndpointTransport | undefined {
  return raw === "http" || raw === "shortcuts" || raw === "anthropic" ? raw : undefined;
}

/** Der Anbieter `anthropic` spricht die native Messages-API: Transport und Backend folgen ihm, sonst gäbe die API einen
 *  Eintrag heraus, den ein älteres Plugin als `http` liest (Welle 23: der Transport ist der Opt-in, hinter dem der Endpunkt
 *  für ältere Plugins unsichtbar bleibt). Beim Wechsel zu einem anderen Anbieter fallen beide wieder weg, aber nur, wo sie
 *  von `anthropic` stammen. */
export function withProvider(e: ManagedEndpoint, provider: Provider): void {
  // Wer eine Zeile auf den Cloud-Anbieter umstellt, bekommt „springt nie ein“ vorgewählt; nur beim Wechsel, sonst käme ein abgewählter Haken zurück.
  if (provider === "anthropic" && e.provider !== "anthropic") e.neverFallback = true;
  e.provider = provider;
  if (provider === "anthropic") {
    e.transport = "anthropic";
    e.backend = "anthropic";
    return;
  }
  if (e.transport === "anthropic") delete e.transport;
  if (e.backend === "anthropic") delete e.backend;
}

function shortcutOf(raw: unknown): ShortcutTransportConfig | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const o = raw as Record<string, unknown>;
  const name = str(o.name);
  const timeoutMs = typeof o.timeoutMs === "number" && Number.isFinite(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : undefined;
  if (!name || !timeoutMs) return undefined;
  return { name, timeoutMs };
}

function capabilitiesOf(raw: unknown): Capability[] {
  if (!Array.isArray(raw)) return [];
  const out: Capability[] = [];
  for (const c of raw) {
    if (typeof c === "string" && (CAPABILITIES as readonly string[]).includes(c) && !out.includes(c as Capability)) out.push(c as Capability);
  }
  return out;
}

/** Ein roher Listeneintrag → ManagedEndpoint oder null (kein Eintrag ohne URL). Unbekannte
 *  Provider fallen auf openai, unbekannte Fähigkeiten fliegen, ein leeres Fähigkeiten-Array wird
 *  zu ["chat"] (ein Eintrag ohne Fähigkeit fände sonst nie ein Plugin). `apiKey` wird NIE
 *  übernommen — auch nicht aus einer alten data.json. */
export function normalizeEndpointEntry(raw: unknown, mint: () => string): ManagedEndpoint | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const url = str(r.url);
  if (!url) return null;
  const rawProvider = str(r.provider);
  const provider = (PROVIDERS as readonly string[]).includes(rawProvider) ? (rawProvider as Provider) : "openai";
  const caps = capabilitiesOf(r.capabilities);
  const model = str(r.model);
  const secretId = str(r.secretId);
  const out: ManagedEndpoint = {
    id: str(r.id) || mint(),
    label: str(r.label) || labelFromUrl(url),
    url,
    provider,
    capabilities: caps.length ? caps : ["chat"],
    enabled: r.enabled !== false,
  };
  if (model) out.model = model;
  // Nur eigene Einträge: data.json wird abgeglichen, und eine fremde Kennung nennte den Schlüssel eines anderen Plugins.
  if (secretId.startsWith(`${SECRET_PREFIX}-`)) out.secretId = secretId;
  // Nur das wörtliche `true` bleibt: „1“, „yes“ oder ein String öffnet den Schlüsselweg nicht.
  if (r.allowInsecureHttp === true) out.allowInsecureHttp = true;
  if (r.neverFallback === true) out.neverFallback = true;
  const backend = backendOf(r.backend);
  if (backend) out.backend = backend;
  const models = modelsOf(r.models);
  if (models && models.length) out.models = models;
  const transport = transportOf(r.transport);
  if (transport) out.transport = transport;
  if (provider === "anthropic") { out.transport = "anthropic"; out.backend ??= "anthropic"; }
  const shortcut = shortcutOf(r.shortcut);
  if (shortcut) out.shortcut = shortcut;
  return out;
}

/** Die im Endpunkt eingetragenen Modellnamen: die Modellzeilen (`models`) in ihrer Reihenfolge, dazu das Standardmodell (`model`),
 *  falls es dort nicht steht; ohne Doppel. Für Anbieter ohne abfragbare Modell-Liste (apple-shortcuts): dort ist die eingetragene
 *  Zeile die Liste, eine leere Liste hieße „keine Liste“ und ließe die Modellzeile der Plugins dauerhaft einen Hinweis zeigen. */
export function configuredModelNames(ep: Pick<ManagedEndpoint, "model" | "models">): string[] {
  const out: string[] = [];
  for (const id of [...(ep.models ?? []).map((m) => m.id), ep.model ?? ""]) if (id !== "" && !out.includes(id)) out.push(id);
  return out;
}

/** data.json lesen: die oberste Ebene über code-kit `validateSettings` (geschlossene Welt: nur `endpoints`, `profiles` und `migrations`
 *  kommen durch, `version` ist immer 1). Jeder Eintrag der Liste geht weiter durch `normalizeEndpointEntry`, nicht durch ein
 *  Feld-Schema: ein Eintrag kennt optionale Felder, deren Fehlen „nicht gesetzt“ heißt (ein Default wie `model: ""` änderte die
 *  gespeicherte Form), Felder, die voneinander abhängen (`anthropic` erzwingt `transport` und `backend`), und eine neue ID über `mint`. */
export function loadSettings(raw: unknown, mint: () => string = newId, onDropped?: (what: string) => void): ManagerSettings {
  const v = validateSettings<{ endpoints: ManagedEndpoint[]; profiles: AssignedModelProfile[]; migrations: SettingsMigrations }>({ endpoints: [], profiles: [], migrations: {} }, raw, {
    profiles: arrayThen((items) => readModelProfiles(items, onDropped)),
    endpoints: arrayThen((items) => items.map((e) => normalizeEndpointEntry(e, mint)).filter((e): e is ManagedEndpoint => e !== null)),
    migrations: (r) => (isRecord(r) && r.embeddingOnChatModels === true ? { embeddingOnChatModels: true } : {}),
  });
  const out: ManagerSettings = { version: 1, endpoints: v.endpoints, profiles: v.profiles };
  if (v.migrations.embeddingOnChatModels) out.migrations = v.migrations;
  return out;
}

/** Der EINZIGE Weg nach data.json: baut jeden Eintrag neu auf, ohne `apiKey`. */
export function toPersisted(s: ManagerSettings): ManagerSettings {
  return {
    version: 1,
    endpoints: s.endpoints.map((e) => {
      const { apiKey: _drop, ...rest } = e;
      void _drop;
      return { ...rest, capabilities: [...new Set(e.capabilities)] };
    }),
    profiles: s.profiles.map((p) => ({ ...p, models: [...p.models] })),
    ...(s.migrations?.embeddingOnChatModels ? { migrations: { embeddingOnChatModels: true } } : {}),
  };
}
