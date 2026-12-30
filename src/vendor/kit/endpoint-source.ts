// vendored from obsidian-kit@0.172.0, src/pure/endpoint-source.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { normalizeEndpoint } from "./endpoint";
import { hydrateEndpointSecrets, resolveActiveEndpointConfig, type EndpointConfig } from "./endpoint_config";
import { mayCarryCredentials } from "./loopback";
import type { SecretStore } from "./secrets";
import { familyFromName, type BackendId, type FamilyId, type ModelFamilyId, type ModelProfile } from "./sampling-profiles";
import { sanitizeModelProfile, type ModelProfileValues } from "./model-profiles";

/** Öffentlicher Vertrag des Plugins `llm-endpoint-manager` (dessen `src/core/api-types.ts` ist
 *  seit Plan 3 ein Re-Export dieser Datei — EINE Quelle). Fehler sind Werte, Methoden fangen
 *  selbst; Konsumenten lesen die API bei JEDEM Aufruf frisch (`findEndpointManager`). */
export const LLM_ENDPOINT_MANAGER_API_VERSION = 1;
export const LLM_ENDPOINT_MANAGER_PLUGIN_ID = "llm-endpoint-manager";

export type Provider = "openai" | "ollama" | "a1111" | "comfy" | "apple-shortcuts" | "anthropic";
export type Capability = "chat" | "embedding" | "vision" | "image";
export type ApiErrorCode = "no-endpoint" | "not-found" | "disabled" | "secret-missing" | "unreachable";
/** Grund in `EndpointSourceResult.reason`: die Codes des Managers, dazu `insecure-key` aus der lokalen Liste (Zeile mit Schlüssel über ungesichertes http zu einem anderen Gerät, ohne Freigabe:
 *  `authHeaders` sendet den Schlüssel nicht, die Probe scheitert). Kein Manager-Code, deshalb nicht in `ApiErrorCode`. */
export type SourceReason = ApiErrorCode | "insecure-key";
/** Fehlerwert der Plugin-API v1. `message` ist seit Welle 37 ein **optionales** Feld (Entscheidung 2026-11-24, `docs/internal/decisions.md` „Zwei Vertragsfragen aus dem Crews-API-Design“; Angleichen an die sechs anderen Fehlerformen des Kits
 *  `audio-provider`, `describe-provider`, `image-gen-provider`, `ocr-provider`, `filename-sanitizer-source`, `pseudonymizer-source`, die `message: string` als Pflichtfeld tragen): der Manager füllt es, wo der Grund schon als Text vorliegt, eine ältere
 *  Fassung des Managers liefert `{ error }` allein. Anzeige, nicht tragend: wer verzweigt, liest `error`. Pflicht wäre ein v2 und ist bewusst nicht gewählt (additiv, kein Bruch für die Konsumenten). */
export interface ApiError { error: ApiErrorCode; message?: string }
/** Der englische Satz zu einem Fehlercode des Managers (CLI-Antworten, Konsole), ohne Adresse und ohne Schlüssel. Träger: ghostline und
 *  lingotuner `obsidian/cli.ts` (Tabelle `REASONS`); Vorlage ist lingotuner. Angeglichen ohne Grund zur Abweichung: „offers no endpoint“ nennt
 *  den Manager statt „it“, `unreachable` steht in derselben Tabelle. Der Manager ist ein fremdes Plugin: ein anderes Wort von dort ergibt
 *  `undefined` und wird nicht wiederholt. */
export function endpointErrorSentence(code: string | undefined, capability: Capability = "chat"): string | undefined {
  const sentences: Record<SourceReason, string> = {
    "no-endpoint": `the LLM Endpoint Manager offers no endpoint for ${capability}`,
    "not-found": "the chosen endpoint does not exist any more",
    disabled: "the chosen endpoint is switched off",
    "secret-missing": "the key of the chosen endpoint is missing in the keychain",
    unreachable: "the LLM Endpoint Manager did not answer",
    "insecure-key": "the key is not sent unencrypted to this address",
  };
  return code !== undefined && Object.prototype.hasOwnProperty.call(sentences, code) ? sentences[code as SourceReason] : undefined;
}
/** `family` ist der Sampling-Schlüssel; `displayFamily` die Anzeige-Familie (kann `apple-fm` sein,
 *  das keinen Sampling-Schlüssel hat). Fehlt `displayFamily`, gilt `family` gespiegelt.
 *  `vision` ist additiv in API v1 (`version` bleibt 1) und **optional**: ob das Modell Bilder liest, vom Manager aus Familie und Alias
 *  abgeleitet (code-kit `modelTraits`), nicht gespeichert. Ein älterer Manager liefert das Feld nicht, das heißt `"unknown"`, nie `"no"`.
 *  Gelesen wird mit {@link modelVision}, nicht direkt: der Wert kommt von einem fremden Plugin. */
export interface ApiModelInfo { id: string; family?: FamilyId; displayFamily?: ModelFamilyId; aliasOf?: string; vision?: ModelVision }
/** Liest das Modell Bilder? `"unknown"` ist kein `"no"`: ein Konsument darf darauf hinweisen, aber nichts sperren oder ausblenden.
 *  Dieselben Werte wie `VisionSupport` in code-kit `capabilities`; hier eigen, damit dieser Vertrag das Modul nicht nachzieht. */
export type ModelVision = "yes" | "no" | "unknown";
/** Transportwahl eines Endpunkts — additiv, Opt-in (Spec § Baustein 2, Vertragsentscheidung
 *  2026-09-27). Fehlt das Feld, ist der Endpunkt `"http"` wie bisher; `apiVersion` bleibt 1.
 *  `shortcut` ist nur bei `transport: "shortcuts"` gesetzt (Kurzbefehl-Name + Timeout, kommen aus
 *  `ResolvedEndpoint` in den Konsumenten-Transport, s. `obsidian/chat-transport.ts`
 *  `createShortcutsChatTransport`). */
export type EndpointTransport = "http" | "shortcuts" | "anthropic";
export interface ShortcutTransportConfig { name: string; timeoutMs: number }
export interface ApiEndpoint {
  id: string; label: string; url: string; provider: Provider; capabilities: Capability[];
  defaultModel?: string; enabled: boolean; hasSecret: boolean;
  backend?: BackendId; models?: ApiModelInfo[];
  transport?: EndpointTransport; shortcut?: ShortcutTransportConfig;
  /** Additiv: der Nutzer hat diesem Endpunkt erlaubt, den Schlüssel über http an einen fremden Rechner zu senden (Heimnetz). Fehlt = nein. */
  allowInsecureHttp?: boolean;
  /** Additiv in API v1 (llm-endpoint-manager, Welle 49): „springt nie ein“. Ein Konsument, der selbst einen Ersatz sucht, überspringt den
   *  Eintrag, außer er ist der erste der Fähigkeit oder ausdrücklich gewählt. Fehlt = nein. */
  neverFallback?: boolean;
}
export interface ResolvedEndpoint {
  id: string; label: string; config: EndpointConfig; defaultModel?: string; backend?: BackendId; models?: ApiModelInfo[];
  transport?: EndpointTransport; shortcut?: ShortcutTransportConfig;
}
export interface ImportResult { added: string[]; merged: string[]; skipped: string[] }
/** `transports` ist ein Opt-in-Filter, Default `["http"]` — ein Aufrufer, der nicht ausdrücklich
 *  `"shortcuts"` anfordert, bekommt nie ungefragt einen Apple-Endpunkt zurück (dessen `url` ist
 *  kein HTTP-Ziel; alte Vendor-Kopien würden sonst ins Leere feuern, Spec § Baustein 2). */
export interface ListFilter { capability?: Capability; transports?: EndpointTransport[] }
export interface LlmEndpointManagerApi {
  version: 1;
  list(filter?: ListFilter): ApiEndpoint[];
  get(id: string): ApiEndpoint | null;
  /** `substitute` (additiv, Welle 49): der Aufruf sucht Ersatz für eine nicht nutzbare Wahl; der Manager überspringt dann jeden Eintrag mit „springt nie ein“, auch den ersten. */
  resolve(capability: Capability, opts?: { caller?: string; transports?: EndpointTransport[]; substitute?: boolean }): Promise<ResolvedEndpoint | ApiError>;
  materialize(id: string, opts?: { caller?: string; transports?: EndpointTransport[] }): Promise<ResolvedEndpoint | ApiError>;
  models(id: string, opts?: { force?: boolean }): Promise<string[] | ApiError>;
  /** Additiv in API v1 (llm-endpoint-manager seit b9849b2, `version` bleibt 1) und **optional**: wie `models()`, aber mit Erreichbarkeit. `models: []` mit `reachable: true` heißt „antwortet, gibt aber keine Liste
   *  heraus“, mit `reachable: false` „nicht erreichbar“ (`models()` kann beides nicht trennen). Ein Manager ohne diese Methode besteht `isLlmEndpointManagerApi` weiter (`METHODS` kennt sie nicht); ein Konsument
   *  prüft `typeof api.modelList === "function"` und fällt sonst auf `models()` zurück (`managerModelList` in `obsidian/endpoint-plumbing`). */
  modelList?(id: string, opts?: { force?: boolean }): Promise<{ models: string[]; reachable: boolean } | ApiError>;
  importEndpoints(eps: EndpointConfig[], capability: Capability): Promise<ImportResult | ApiError>;
  on(event: "changed", cb: () => void): () => void;
  /** Additiv in API v1 und **optional**: das Profil, das der Nutzer diesem Modellnamen zugewiesen hat (über alle Endpunkte), sonst `null`. Ein älterer Manager hat die Methode nicht.
   *  Gelesen wird mit {@link managerProfile}, nicht direkt: die Werte kommen von einem fremden Plugin. */
  profileFor?(model: string): ModelProfile | null;
  /** Additiv, optional: auf ausdrücklichen Klick die heutigen Werte eines Plugins in das Profil von `model` übernehmen. Ohne Profil entsteht eines mit dem Namen des Modells;
   *  ein vorhandenes bekommt nur, was es noch offen lässt (`adoptProfileValues`). `filled` nennt, was geschrieben wurde. */
  adoptProfile?(model: string, values: ModelProfileValues): Promise<{ profile: ModelProfile; filled: string[] } | ApiError>;
}

/** Das Profil eines Modells beim Manager: gefragt zuerst mit dem gewählten Namen, dann mit dem gesendeten (ein Alias mit eigenem Profil geht seinem Ziel vor). Ohne Manager, ohne
 *  `profileFor` (ältere Fassung), ohne Treffer oder bei einem Wurf `undefined`. Fremde Daten: jeder Wert wird geprüft (`sanitizeModelProfile`), ein ungültiger fällt weg. */
export function managerProfile(manager: Pick<LlmEndpointManagerApi, "profileFor"> | null | undefined, ...names: (string | undefined)[]): ModelProfile | undefined {
  if (!manager || typeof manager.profileFor !== "function") return undefined;
  for (const name of new Set(names)) {
    if (!name) continue;
    let raw: unknown;
    try { raw = manager.profileFor(name); } catch { return undefined; }
    const checked = sanitizeModelProfile(raw).profile;
    if (checked) {
      const { models: _models, ...profile } = checked;
      return profile;
    }
  }
  return undefined;
}

const METHODS = ["list", "get", "resolve", "materialize", "models", "importEndpoints", "on"] as const;

/** Form-Prüfung statt Vertrauen: ein Fremdplugin bekommt kein TS-Vertrauen geschenkt. */
export function isLlmEndpointManagerApi(x: unknown): x is LlmEndpointManagerApi {
  if (x === null || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  if (o.version !== LLM_ENDPOINT_MANAGER_API_VERSION) return false;
  return METHODS.every((m) => typeof o[m] === "function");
}

const noAnswer = { error: "unreachable" } as const;
/** Was der Manager zeigt, solange er seine Einstellungen nicht gelesen hat: er ist da und nennt keinen Endpunkt. Fehlte die Schnittstelle, läse ein Abnehmer „kein Manager“ und schickte seinen Text an die alte lokale Liste, also an einen
 *  Endpunkt, den dort niemand mehr gewählt hat. Sie hängt am Manager selbst (`waitingApi` in `external-settings`), damit sie auch Abnehmer mit einem älteren Kit schützt. */
export const WAITING_ENDPOINT_MANAGER: LlmEndpointManagerApi = {
  version: 1, list: () => [], get: () => null, on: () => () => undefined,
  resolve: () => Promise.resolve(noAnswer), materialize: () => Promise.resolve(noAnswer), models: () => Promise.resolve(noAnswer), importEndpoints: () => Promise.resolve(noAnswer),
};

export interface EndpointChoice { endpointId?: string; model?: string }

/** Ein wählbarer Endpunkt in der Modellzeile (seit 0.87.0): `id` und `label` des Managers, `defaultModel` für „Standard (…)“ in seiner Gruppe. Liegt hier und nicht in `model-bar` (seit Welle 35): `llm-connection` braucht den Typ für `endpoints()`,
 *  und ein Import aus `model-bar` zog die Modellzeile samt ihren Strings, dem Denk-Knopf und zwei CSS-Blöcken in jedes Plugin, das nur die Verbindung vendort. `model-bar` führt den Namen weiter (`export type`), `obsidian/index` bleibt gleich. */
export interface ModelBarEndpoint { id: string; label: string; defaultModel?: string }

/** Liest eine gespeicherte Endpunkt-Wahl aus `data.json`: nur nicht-leere Strings in `endpointId` und `model` bleiben, alles andere
 *  fällt weg. `raw` ist untrusted — die Datei ist von Hand editierbar, und ein unbekanntes Feld (ein Schlüssel, eine URL) soll nie
 *  zurück in die Datei wandern. Kein Objekt (`null`, `undefined`, String, Zahl) ergibt `{}`; ein Array hat keine dieser Felder, also
 *  ebenfalls `{}`. Das Ergebnis ist ein neues Objekt, `raw` bleibt unverändert, ein fehlendes Feld steht nicht als `undefined` darin.
 *
 *  Getrimmt wird nicht: `" "` ist nicht leer und bleibt (so taten es alle Träger). Gelesen werden nur die zwei benannten Felder, nie
 *  geerbte (`__proto__` aus einem geparsten JSON zählt nicht).
 *
 *  Fünf Plugins schrieben dasselbe (Welle 19, Erhebung a4): vault-crews `src/obsidian/settings.ts:51`, slide-deck `src/settings.ts:53`,
 *  json-editor `src/core/repair/settings.ts:24`, neurovim-obsidian `src/settings.ts:64`, image-to-markdown `src/resolve_endpoint.ts:8`;
 *  die Unterschiede (`!== ""` gegen Wahrheitswert, `c.endpointId`) waren Schreibweise ohne Folge für einen String. ghostline
 *  (`src/core/settings.ts:47`) schreibt dieselbe Regel inline in ein bestehendes Objekt und ist kein Tausch ohne Umbau. */
export function sanitizeChoice(raw: unknown): EndpointChoice {
  if (raw === null || typeof raw !== "object") return {};
  const { endpointId, model } = raw as Record<string, unknown>;
  return {
    ...(typeof endpointId === "string" && endpointId !== "" ? { endpointId } : {}),
    ...(typeof model === "string" && model !== "" ? { model } : {}),
  };
}
export type SourceKind = "manager" | "local";
export interface EndpointSourceInput {
  manager?: LlmEndpointManagerApi | null;
  local: EndpointConfig[];
  /** Schlüsselbund der LOKALEN Liste: ist er gesetzt, trägt die aufgelöste Config den Schlüssel
   *  als `apiKey` (hydriert aus `secretId`), damit `authHeaders` ihn sieht. Nur der lokale Pfad;
   *  der Manager hat seinen eigenen Schlüsselbund. Obsidian-Konsumenten rufen dafür
   *  `prepareLocalEndpoints` (migriert und hydriert) und lassen dieses Feld leer. */
  secrets?: Pick<SecretStore, "get"> | null;
  /** Namensraum der Schlüssel in `secrets` (z. B. `<pluginId>-ep`), Pflicht zusammen mit `secrets`:
   *  gelesen wird nur eine `secretId` im Raum `<secretPrefix>-` (code-kit 0.15.0). Fehlt er, wird nicht
   *  hydriert — die Config trägt dann keinen Schlüssel, es wird aber auch nie ein fremder gelesen. */
  secretPrefix?: string;
  capability: Capability;
  choice?: EndpointChoice;
  caller?: string;
  /** Opt-in für `resolve()` wie `list()`: ohne Angabe nur `"http"` (ein älterer Manager ignoriert das Feld). Wer `"anthropic"`
   *  oder `"shortcuts"` anfordert, muss den passenden Transport bereitstellen (`llm-connection` `transports`). */
  transports?: EndpointTransport[];
  /** Seit 0.73.0: die Transporte nur für den AUTOMATISCHEN Weg (`manager.resolve`). Fehlt die Angabe, gilt `transports` auch dort. Eine
   *  ausdrückliche Wahl (`materialize`) und die wählbare Liste bleiben bei `transports`: so kennt „Automatisch“ einen Endpunkt nicht,
   *  den der Nutzer nur ausdrücklich wählen kann (`llm-connection` `transports.anthropic: "explicit"`). */
  autoTransports?: EndpointTransport[];
  /** Kein Ersatz für eine ausdrückliche Wahl: liefert der Manager den Endpunkt aus `choice.endpointId` nicht (`disabled`, `not-found`, `secret-missing`), endet die Auflösung mit `config: null` und diesem
   *  Grund, `manager.resolve` wird nicht gerufen. Gilt auch ohne Manager: eine gespeicherte Wahl ergibt dann `reason: "unreachable"` statt der lokalen Liste. Vorgabe aus: dann springt der automatische Endpunkt ein und `reason` begleitet ihn (ohne Manager: die lokale Liste). Für Konsumenten, die zusagen, dass Text nur an den gewählten Endpunkt
   *  geht (ghostline). Ohne `choice.endpointId` („Automatisch“) wirkungslos. */
  strictChoice?: boolean;
  backendOf?: (cfg: EndpointConfig) => Promise<BackendId | null>;
}
export interface EndpointSourceResult {
  kind: SourceKind;
  config: EndpointConfig | null;
  /** Modell für den Aufruf: choice.model → defaultModel → "" (lokal: choice.model → Modell der Zeile → ""). */
  model: string;
  reason?: SourceReason;
  /** Adresse eines Endpunkts, dessen Server nicht antwortet (`reason: "unreachable"` meint dann ihn, nicht den Manager). Setzt `embedding-connection`. */
  downUrl?: string;
  family: FamilyId | null;
  familySource: "manager" | "name" | "none";
  /** Anzeige-Familie: Manager `displayFamily` > Manager `family` (gespiegelt) > Namensrater > fehlt. */
  displayFamily?: ModelFamilyId;
  backend: BackendId;
  backendSource: "manager" | "probe" | "none";
  sentModel: string;
  defaultModel?: string;
  /** Nur vom Manager-Pfad gesetzt (lokale Endpunkte kennen nur `"http"`); additiv, Opt-in. */
  transport?: EndpointTransport;
  shortcut?: ShortcutTransportConfig;
  /** Modell-Tabelle des Managers (nur Manager-Pfad), damit ein Aufruf mit anderem Modell dessen Familie und Alias kennt. Ob ein Modell Bilder
   *  liest: `modelVision(model, models)`. */
  models?: ApiModelInfo[];
  /** Das Profil des Modells beim Manager (`managerProfile`), nur auf dem Manager-Pfad und nur, wenn eines zugewiesen ist. */
  profile?: ModelProfile;
  /** Die `id` des `ResolvedEndpoint`, das der Manager geliefert hat (`resolve` wie `materialize`): der Endpunkt, der diese Quelle trägt. Gesetzt genau dann, wenn `kind === "manager"`, ein `config` aufgelöst wurde
   *  und die `id` ein nicht-leerer String ist (Formprüfung statt Vertrauen: ein Fremdplugin liefert vielleicht keine). Lokal, ohne `config` und ohne brauchbare `id` fehlt es: unbekannt bleibt unbekannt, nie geraten
   *  (Welle 34, Paket 9; vorher erriet jede Verbindung den Endpunkt aus `list()` und band bei einem unerreichbaren ersten Eintrag den falschen). */
  endpointId?: string;
}

/** Kennung des aufgelösten Endpunkts, für alles, was nur an diesem einen gilt (ein Modellname): die ID beim Endpoint Manager, ohne ihn die
 *  Adresse der lokalen Zeile (deren `id` gibt es nur mit Schlüssel). `undefined`, wenn der Manager keine brauchbare ID liefert oder keiner aufgelöst ist. */
export function endpointKeyOf(r: Pick<EndpointSourceResult, "kind" | "config" | "endpointId">): string | undefined {
  if (!r.config) return undefined;
  return (r.kind === "manager" ? r.endpointId : normalizeEndpoint(r.config.url)) || undefined;
}

/** Familie und gesendete Schreibweise eines Modells. `aliasOf` wird genau EINMAL aufgelöst —
 *  eine Kette oder ein Kreis in der Manager-Tabelle darf keine Schleife erzeugen.
 *  `displayFamily` (Anzeige, nur gesetzt wenn bekannt): Manager `displayFamily` > `family`
 *  (Manager oder Namensrater, gespiegelt) > fehlt. */
export function describeModel(model: string, models: ApiModelInfo[] | undefined): {
  family: FamilyId | null; familySource: "manager" | "name" | "none"; sentModel: string; displayFamily?: ModelFamilyId;
} {
  const row = models?.find((m) => m.id === model);
  const sentModel = row?.aliasOf?.trim() || model;
  const target = sentModel === model ? row : models?.find((m) => m.id === sentModel);
  const managerDisplay = target?.displayFamily ?? row?.displayFamily;
  const managerFamily = target?.family ?? row?.family;
  let family: FamilyId | null;
  let familySource: "manager" | "name" | "none";
  if (managerFamily) { family = managerFamily; familySource = "manager"; }
  else {
    const guess = familyFromName(sentModel) ?? familyFromName(model);
    family = guess ?? null; familySource = guess ? "name" : "none";
  }
  const displayFamily = managerDisplay ?? family ?? undefined;
  return { family, familySource, sentModel, ...(displayFamily ? { displayFamily } : {}) };
}

const asVision = (v: unknown): ModelVision => (v === "yes" || v === "no" ? v : "unknown");

/** Was der Manager über Bilder bei `model` sagt (Auswahlname oder gesendete Schreibweise). Die Zeile des Modells entscheidet; hat die
 *  gesendete Schreibweise keine eigene, gelten die Zeilen, die per `aliasOf` auf sie zeigen, sofern sie sich einig sind. Alles andere ist
 *  `"unknown"`: keine Tabelle, keine Zeile, ein Manager ohne das Feld, ein ungültiger Wert. Wirft nie. */
export function modelVision(model: string, models: ApiModelInfo[] | undefined): ModelVision {
  const rows = Array.isArray(models) ? models.filter((m) => !!m) : [];
  const row = rows.find((m) => m.id === model);
  if (row) return asVision(row.vision);
  const [first, ...others] = rows.filter((m) => m.aliasOf === model).map((m) => asVision(m.vision));
  return first !== undefined && others.every((v) => v === first) ? first : "unknown";
}

/** Die Tabelle eines fremden Plugins, bevor sie weitergereicht wird: ein ungültiges `vision` wird `"unknown"`, ein fehlendes bleibt fehlend. */
function checkedModels(models: ApiModelInfo[]): ApiModelInfo[] {
  if (!Array.isArray(models)) return models;
  return models.map((m) => (m?.vision === undefined || asVision(m.vision) === m.vision ? m : { ...m, vision: "unknown" }));
}

function modelOf(choice: EndpointChoice | undefined, fallback: string | undefined): string {
  return choice?.model?.trim() || fallback?.trim() || "";
}

/** Modell-Priorität für den lokalen Pfad: choice.model (explizite Nutzerwahl) → config.model
 *  (das Modell der Zeile; es gibt keinen globalen Rückfall mehr, `localModel` entfiel in 0.55.0) → "". */
function localModelOf(choice: EndpointChoice | undefined, config: EndpointConfig | null): string {
  return choice?.model?.trim() || config?.model?.trim() || "";
}

async function finish(
  base: { kind: SourceKind; config: EndpointConfig | null; model: string; reason?: SourceReason },
  input: EndpointSourceInput,
  manager: { id?: unknown; backend?: BackendId; models?: ApiModelInfo[]; defaultModel?: string; transport?: EndpointTransport; shortcut?: ShortcutTransportConfig } | null,
): Promise<EndpointSourceResult> {
  const d = describeModel(base.model, manager?.models);
  let backend: BackendId = "unknown";
  let backendSource: EndpointSourceResult["backendSource"] = "none";
  if (manager?.backend) { backend = manager.backend; backendSource = "manager"; }
  // Ein Shortcuts-Endpunkt trägt eine Sentinel-URL (`apple-shortcuts://on-device`), kein HTTP-Ziel —
  // eine Probe darauf ist sinnlos, `backend` bleibt `unknown`/`none`.
  else if (base.config && input.backendOf && manager?.transport !== "shortcuts") {
    try { const b = await input.backendOf(base.config); if (b) { backend = b; backendSource = "probe"; } } catch { /* bleibt unknown */ }
  }
  const out: EndpointSourceResult = { ...base, ...d, backend, backendSource };
  const profile = base.kind === "manager" && base.config ? managerProfile(input.manager, base.model, d.sentModel) : undefined;
  if (profile) out.profile = profile;
  // Das Standardmodell in DERSELBEN Schreibweise wie sentModel — sonst meldet der Abschnitt
  // „Anfrage" eine JIT-Abweichung, wo nur der Alias greift.
  if (manager?.defaultModel) out.defaultModel = describeModel(manager.defaultModel, manager.models).sentModel;
  if (manager?.models) out.models = checkedModels(manager.models);
  if (manager?.transport) out.transport = manager.transport;
  if (manager?.shortcut) out.shortcut = manager.shortcut;
  if (base.kind === "manager" && base.config && typeof manager?.id === "string" && manager.id !== "") out.endpointId = manager.id;
  return out;
}

/** Quellenwahl des Konsumenten. Ist der Manager da, entscheidet er (kein lokaler Fallback bei
 *  „kein Endpunkt" — die eine Wahrheit soll auch die eine Meldung sein); fehlt er, läuft die
 *  lokale Liste wie bisher. Wirft nie. */
export async function resolveEndpointSource(
  input: EndpointSourceInput,
  ping: (cfg: EndpointConfig) => Promise<boolean>,
): Promise<EndpointSourceResult> {
  const { manager } = input;
  if (!manager) {
    // `strictChoice` und eine gespeicherte Manager-Wahl: ohne Manager ginge der Text an die lokale Liste, also an einen nicht gewählten
    // Endpunkt. Stattdessen kein Endpunkt, Grund `unreachable` (Quelle `manager`); heraus führt nur, den Manager zu aktivieren oder die Wahl zu verwerfen.
    if (input.strictChoice === true && input.choice?.endpointId) return finish({ kind: "manager", config: null, model: "", reason: "unreachable" }, input, null);
    const rows = input.secrets && input.secretPrefix ? hydrateEndpointSecrets(input.local, input.secrets, input.secretPrefix) : input.local;
    const config = await resolveActiveEndpointConfig(rows, ping);
    const blocked = !config && rows.some((r) => (r.apiKey?.trim() ?? "") !== "" && !mayCarryCredentials(r.url, r.allowInsecureHttp) && mayCarryCredentials(r.url, true));
    return finish({ kind: "local", config, model: config ? localModelOf(input.choice, config) : "", ...(blocked ? { reason: "insecure-key" as const } : {}) }, input, null);
  }
  const optsFor = (transports: EndpointTransport[] | undefined) => input.caller || transports
    ? { ...(input.caller ? { caller: input.caller } : {}), ...(transports ? { transports } : {}) } : undefined;
  const opts = optsFor(input.transports);
  const autoOpts = optsFor(input.autoTransports ?? input.transports);
  try {
    let reason: ApiErrorCode | undefined;
    const wanted = input.choice?.endpointId;
    if (wanted) {
      const m = await manager.materialize(wanted, opts);
      if (!("error" in m)) {
        return finish({ kind: "manager", config: m.config, model: modelOf(input.choice, m.defaultModel) }, input, m);
      }
      if (input.strictChoice === true) return finish({ kind: "manager", config: null, model: "", reason: m.error }, input, null);
      reason = m.error;   // verwaiste Wahl → automatisch weiter, Grund mitteilen
    }
    // Ersatz für eine Wahl: „springt nie ein“ gilt unabhängig vom Listenplatz.
    const r = await manager.resolve(input.capability, reason ? { ...autoOpts, substitute: true } : autoOpts);
    if ("error" in r) {
      // Der Manager-`resolve` kennt nur `no-endpoint` (er überspringt abgeschaltete und schlüssellose Endpunkte still).
      // Hat der Nutzer einen Endpunkt ausdrücklich gewählt und DER scheiterte an etwas, das er abstellen kann, ist das
      // der Grund, den er braucht — „kein Endpunkt“ schickte ihn an die falsche Stelle (Welle 22). `not-found` bleibt
      // überschrieben: eine verwaiste Wahl ist nur weg, daran ist nichts zu beheben.
      const fixable = reason === "disabled" || reason === "secret-missing" ? reason : undefined;
      return finish({ kind: "manager", config: null, model: "", reason: fixable ?? r.error }, input, null);
    }
    // Verwaiste Wahl (`reason` gesetzt): `choice.model` gehörte zum gewählten, nicht erreichbaren Endpunkt. An den automatischen geschickt wäre es ein
    // fremder Modellname an einen fremden Endpunkt (0.87.0, Spec § 4.9); es gilt dessen Standard-Modell. Die gespeicherte Wahl bleibt unberührt:
    // wird der Endpunkt wieder eingeschaltet, gilt sie wieder. Eine Alt-Wahl `{ model }` ohne `endpointId` hat keinen `reason` und behält ihr Modell.
    const base = { kind: "manager" as const, config: r.config, model: reason ? modelOf(undefined, r.defaultModel) : modelOf(input.choice, r.defaultModel), ...(reason ? { reason } : {}) };
    return finish(base, input, r);
  } catch {
    return finish({ kind: "manager", config: null, model: "", reason: "unreachable" }, input, null);
  }
}
