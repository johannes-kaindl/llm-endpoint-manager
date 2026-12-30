// vendored from obsidian-kit@0.173.0, src/obsidian/llm-connection-strings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Default-Texte (EN/DE) für `LlmConnection.renderSettings` — nach dem Muster von
 *  `HELP_SETTING_TEXTS_EN/DE`. Ohne sie formulierte jeder Konsument rund 60 Texte selbst, obwohl
 *  „Reset“ oder „Open manager settings“ je Plugin nichts anderes heißen soll.
 *
 *  Herkunft: lingotuner `src/i18n/strings.ts` (Schlüssel `src.*`, `ep.*`, `request.*`, `set.*`) und
 *  `src/obsidian/settings-tab.ts` — die reichste Fassung (UI-STANDARD § 10). Nicht in lingotuner und
 *  deshalb aus settings-assistant `src/i18n/strings.ts` gelesen: die vier Schlüsselbund-Texte
 *  (`ep.secret*`). Eigene Formulierung, in keinem Konsumenten belegt: die Überschrift des Modus
 *  `complete` (lingotuner kennt ihn nicht). Die Plugin-Namen aus den Quellen sind entfernt; der
 *  Name „LLM Endpoint Manager“ ist der Produktname des Nachbarplugins, kein Plugin-Name des Konsumenten.
 *
 *  Bewusst nicht im Bündel: der Hinweis zum Apple-Kurzbefehl (`src.appleHint`) und `src.modelManaged`
 *  hängen an Plugin-Eigenheiten und bleiben beim Konsumenten. Familie und Backend in der Kopfzeile des
 *  Anfrage-Abschnitts tragen die Labels der Kit-Tabellen (`FAMILIES`/`BACKENDS`).
 *
 *  Seit 0.50.0 trägt das Bündel auch den Notice-Text einer Abweichung (`deviationNotice`), den
 *  `createLlmConnection` als Default nimmt. Er stand bis dahin in elf Plugins als Kopie
 *  (`deviationNotice` in `request-text.ts`, Herkunft lingotuner), die Satzteile lagen hier schon.
 *
 *  Seit 0.52.0: `noEndpoint` (Text für das lokale `kind: "no-endpoint"`, Herkunft koda-agent
 *  `src/i18n/strings.ts` `error.noEndpoint`, die reichste Fassung), die reicheren Statustexte
 *  `timeout`/`not-an-llm-api` aus vault-rag (`endpointStatus.*`), `unknown` ohne Strich, wenn kein
 *  Rohtext da ist, und das optionale Listen-Label `listAriaLabel` für `ariaUrl`/`ariaAdd`.
 *  Die heutigen Kit-Texte lagen daneben; übernommen wurde nur, was reicher ist (UI-STANDARD § 10).
 *
 *  Überschreiben: `renderSettings(el, { lang: "de", request: { title: "…" } })` — ein Teil-Merge
 *  über dem Default, je Abschnitt ein Feld genau. */
import { BACKENDS, FAMILIES, type FamilyId, type BackendId, type Deviation, type DeviationKind, type ThinkingLevel } from "../kit/sampling-profiles";
import type { EndpointSourceSectionStrings } from "./endpoint-source";
import type { ApiErrorCode, SourceKind } from "../kit/endpoint-source";
import type { EndpointListStrings } from "./endpoint-list";
import type { RequestSectionStrings } from "./request-section";
import { endpointStatusText, endpointWarningText } from "./endpoint-status-text";

/** Das volle Text-Bündel von `LlmConnection.renderSettings` (liegt hier, damit dieses Modul nicht von
 *  `llm-connection` abhängt; `llm-connection` exportiert den Typ weiter). */
export interface LlmConnectionStrings {
  endpointSource: EndpointSourceSectionStrings;
  endpointList: EndpointListStrings;
  listLabel: string;
  listDesc: string;
  listPlaceholder: string;
  /** Notice-Text einer Abweichung, die das Ergebnis ändert (Satz plus Verweis auf den Abschnitt). */
  deviationNotice: (d: Deviation) => string;
  /** Hinweiszeile unter einer Vorschau des GESENDETEN Textes: „N Stellen geschwärzt“ (`redactions`). */
  redactedNote: (n: number) => string;
  /** Hinweis in den Einstellungen mit `managerOnly`, wenn der Manager fehlt. */
  noManager: string;
  /** Text für ein lokales `kind: "no-endpoint"`. Optional, damit ein volles Bündel ohne dieses Feld
   *  weiter übersetzt; das Default-Bündel trägt es immer. */
  noEndpoint?: string;
  /** Modellzeile einer Funktion, für die sich kein Endpunkt auflösen lässt. Optional wie `noEndpoint`. */
  noFunctionEndpoint?: string;
  /** Text für `NoEndpointResult.reason === "transport-missing"`; bekommt den verlangten Transport. Optional wie `noEndpoint`. */
  transportMissing?: (transport: string) => string;
  /** Text zum Grund `insecure-key` (lokale Zeile: Schlüssel über ungesichertes http zu einem anderen Gerät). Optional wie `noEndpoint`. */
  keyBlocked?: string;
  /** Text je Grund, den der LLM Endpoint Manager nennt (`NoEndpointResult.detail`, `EndpointSourceResult.reason`).
   *  NICHT `noEndpoint`: das ist der lokale Fall. Optional wie `noEndpoint`; `managerErrorText` liest es. */
  managerErrors?: Record<ApiErrorCode, string>;
  /** `endpointSource.managedDesc` für `managerOnly`, ohne den Satz über die lokale Liste. */
  managedDescManagerOnly: string;
  managedDescStrict?: string;
  request: RequestSectionStrings;
}

/** `{0}`, `{1}` … ersetzen. */
const fmt = (tpl: string, ...args: string[]): string => tpl.replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? "");

/** Die Texte einer Sprache als flache Tabelle; `build` macht daraus das Bündel. Beide Sprachen
 *  tragen dieselbe Schlüsselmenge — der Typ erzwingt es. */
interface Texts {
  listLabel: string; listDesc: string; listPlaceholder: string;
  // Endpunkt-Quelle (Manager da)
  managed: string; managedDesc: string; openManager: string; pickEndpoint: string; automatic: string; choiceGone: string; choiceNoManager: string; discardChoice: string; managerWaits: string; model: string;
  importLocal: string; imported: string; importFailed: string;
  // gemeinsam (Quelle und Liste)
  hintUnreachable: string; hintNoList: string; saved: string; refreshModels: string; saveFailed: string;
  noFunctionEndpoint: string;
  emptyModel: string;
  contextLoaded: string; contextMax: string; contextLoadedOnly: string;
  // Endpunkt-Liste
  addPlaceholder: string; apiKeyPlaceholder: string; modelPlaceholder: string; ariaUrl: string; ariaAdd: string;
  ariaApiKey: string; ariaModel: string;
  moveToFront: string; remove: string; thirdParty: string; probing: string;
  insecureHttp: string; insecureHttpDesc: string; insecureHttpBlocked: string;
  roleActive: string; roleStandby: string; roleUnreachable: string; roleSearchOnly: string; roleSkippedModel: string;
  preset: string; checkConnection: string;
  secretSaved: string; secretChange: string; secretClear: string; secretUnavailable: string;
  secretHeld: string; secretHeldDesc: string; secretAllowHere: string; secretMissing: string; secretMissingDesc: string;
  // Anfrage-Abschnitt
  requestTitle: string; requestFamily: string; requestFamilyNone: string; requestBackend: string; requestBackendNone: string; familyManager: string; familyName: string; familyNone: string;
  backendManager: string; backendProbe: string; backendNone: string; unknownFamily: string; unrecognisedBackend: string; unrecognisedFamily: string; jitWarning: string; jitRuntimeWarning: string; sentAs: string;
  modes: Record<"agent" | "structured" | "transform" | "grounded" | "companion" | "creative" | "complete", string>;
  fields: Record<"temperature" | "top_p" | "top_k" | "min_p" | "presence_penalty" | "reasoning_effort" | "max_tokens" | "seed", string>;
  /** `fields.reasoning_effort` mit dem Wire-Namen der Messages-API: Backend `anthropic` sendet `effort`. */
  effortAnthropic: string;
  states: Record<"sent-effective" | "sent-unproven" | "not-sent-ignored" | "not-sent-unsupported" | "not-sent-unknown-family" | "not-sent-no-value", string>;
  notes: Record<"raised-to-reserve" | "raised-to-thinking-floor" | "below-thinking-floor" | "off-not-possible" | "override-below-backend-min", string>;
  topPHint: string;
  /** Herkunft eines Werts aus dem Profil des Modells; {0} = Name des Profils. */
  fromProfile: string;
  /** Was das Feld bewirkt; steht vor dem Zustand. */
  about: Record<"temperature" | "top_p" | "top_k" | "min_p" | "presence_penalty" | "reasoning_effort" | "max_tokens" | "seed", string>;
  fieldLocked: string; effortSent: string; effortReplacesLevel: string; levelReplaced: string;
  reset: string; thinkingLevel: string; levels: Record<ThinkingLevel, string>;
  levelPicker: string; levelPickerDesc: string; requestSaveFailed: string; dormant: string; deleteDormant: string;
  lastRequest: string; lastRequestNone: string; copy: string; copied: string; deviationsOk: string; deviationsWarn: string;
  /** Knopf am Hinweis „Familie erkannt“: öffnet die Manager-Einstellungen. */
  setFamily: string;
  deviations: Record<DeviationKind, string>;
  /** Zweiter Satz der Abweichungs-Notice; `{0}` = Titel des Abschnitts „Anfrage“. */
  seeSettings: string;
  /** Hinweiszeile unter einer Vorschau des gesendeten Textes; `{0}` = Zahl der geschwärzten Werte. */
  redactedOne: string; redactedMany: string;
  /** Hinweis in den Einstellungen eines Manager-only-Plugins, wenn der Manager fehlt. */
  noManager: string;
  /** Text für ein lokales `kind: "no-endpoint"` (kein Endpunkt erreichbar). */
  noEndpoint: string;
  transportMissing: string;
  /** Meldung zum Grund `insecure-key` (lokale Liste). */
  keyBlocked: string;
  /** Texte je Grund des Managers; jeder nennt die Stelle, an der der Nutzer es behebt. */
  managerErrors: Record<ApiErrorCode, string>;
  /** `managedDesc` für `managerOnly`: ohne den Satz über die lokale Liste. */
  managedDescManagerOnly: string;
  /** `managedDesc` für `strictChoice`: die lokale Liste springt nur bei „automatisch“ ein. */
  managedDescStrict: string;
}

const familyLabel = (f: string): string => (f === "—" ? "—" : (FAMILIES[f as FamilyId]?.label ?? f));
const backendLabel = (b: string, none: string): string => (b === "unknown" ? none : (BACKENDS[b as BackendId]?.label ?? b));

function build(x: Texts, lang: "en" | "de"): LlmConnectionStrings {
  const pick = (map: Record<string, string>, key: string): string => map[key] ?? key;
  const source = (map: Record<string, string>) => (key: string): string => map[key] ?? key;
  const familySource = source({ manager: x.familyManager, name: x.familyName, none: x.familyNone });
  const backendSource = source({ manager: x.backendManager, probe: x.backendProbe, none: x.backendNone });
  const hint = (key: string): string => (key === "unreachable" ? x.hintUnreachable : key === "no-list" ? x.hintNoList : "");
  return {
    listLabel: x.listLabel, listDesc: x.listDesc, listPlaceholder: x.listPlaceholder,
    deviationNotice: (d) => `${fmt(pick(x.deviations, d.kind), d.detail ?? "")} ${fmt(x.seeSettings, x.requestTitle)}`,
    redactedNote: (n) => fmt(n === 1 ? x.redactedOne : x.redactedMany, String(n)),
    noManager: x.noManager,
    noEndpoint: x.noEndpoint,
    noFunctionEndpoint: x.noFunctionEndpoint,
    keyBlocked: x.keyBlocked,
    transportMissing: (transport) => fmt(x.transportMissing, transport),
    managerErrors: x.managerErrors,
    managedDescManagerOnly: x.managedDescManagerOnly,
    managedDescStrict: x.managedDescStrict,
    endpointSource: {
      managed: x.managed, managedDesc: x.managedDesc, openManager: x.openManager, pickEndpoint: x.pickEndpoint,
      automatic: x.automatic, choiceGone: x.choiceGone, choiceNoManager: x.choiceNoManager, discardChoice: x.discardChoice, managerWaits: x.managerWaits, model: x.model, importLocal: x.importLocal,
      imported: (r) => fmt(x.imported, String(r.added.length), String(r.merged.length)), importFailed: x.importFailed,
      modelHint: hint, savedSuffix: x.saved, refreshModels: x.refreshModels, saveFailed: x.saveFailed,
    },
    endpointList: {
      addPlaceholder: x.addPlaceholder, apiKeyPlaceholder: x.apiKeyPlaceholder, modelPlaceholder: x.modelPlaceholder,
      ariaUrl: x.ariaUrl, ariaAdd: x.ariaAdd,
      ariaApiKey: (url) => fmt(x.ariaApiKey, url), ariaModel: (url) => fmt(x.ariaModel, url),
      modelHint: hint, savedSuffix: x.saved, refreshModels: x.refreshModels, emptyModel: x.emptyModel,
      contextText: (c) => (c.loadedContextLength !== undefined && c.maxContextLength !== undefined
        ? fmt(x.contextLoaded, c.loadedContextLength.toLocaleString(lang), c.maxContextLength.toLocaleString(lang))
        : c.loadedContextLength !== undefined ? fmt(x.contextLoadedOnly, c.loadedContextLength.toLocaleString(lang))
        : fmt(x.contextMax, (c.maxContextLength ?? 0).toLocaleString(lang))), moveToFront: x.moveToFront,
      remove: x.remove, thirdParty: x.thirdParty, probing: x.probing,
      insecureHttp: x.insecureHttp, insecureHttpDesc: x.insecureHttpDesc, insecureHttpBlocked: x.insecureHttpBlocked,
      statusTooltip: (s) => endpointStatusText(s.kind, { lang, raw: s.raw }),
      role: (r) => (r.kind === "active" ? x.roleActive
        : r.kind === "standby" ? fmt(x.roleStandby, String(r.position))
        : r.kind === "unreachable" ? x.roleUnreachable
        : r.kind === "search-only" ? x.roleSearchOnly
        : x.roleSkippedModel),
      warnings: (ws) => ws.map((w) => endpointWarningText(w.rule, { lang, fallback: w.message })).join(" · "),
      presetTooltip: (p) => fmt(x.preset, p.label), presetLabel: (p) => p.label,
      checkConnection: x.checkConnection, saveFailed: x.saveFailed,
      secretSaved: x.secretSaved, secretChange: x.secretChange, secretClear: x.secretClear, secretUnavailable: x.secretUnavailable,
      secretHeld: x.secretHeld, secretHeldDesc: (server) => fmt(x.secretHeldDesc, server), secretAllowHere: x.secretAllowHere,
      secretMissing: x.secretMissing, secretMissingDesc: x.secretMissingDesc,
    },
    request: {
      title: x.requestTitle,
      // Unbekannt ist bei einem frisch eingetragenen Endpunkt der Normalfall: kein „— (unknown)“, sondern
      // „noch nicht erkannt“ ohne Klammer (die Quelle gibt es dann nicht).
      head: (family, fSource, backend, bSource) => [
        family === "—" ? x.requestFamilyNone : fmt(x.requestFamily, familyLabel(family), familySource(fSource)),
        backend === "unknown" ? x.requestBackendNone : fmt(x.requestBackend, backendLabel(backend, x.backendNone), backendSource(bSource)),
      ].join(" · "),
      unknownFamily: x.unknownFamily,
      unrecognised: (u) => [
        u.backend !== undefined ? fmt(x.unrecognisedBackend, u.backend) : "",
        u.family !== undefined ? fmt(x.unrecognisedFamily, u.family) : "",
      ].filter((t) => t !== "").join(" "),
      jitWarning: (model, def) => fmt(x.jitWarning, model, def),
      jitRuntimeWarning: (model, loaded) => fmt(x.jitRuntimeWarning, model, loaded.join(", ")),
      sentAs: (model) => fmt(x.sentAs, model),
      modeHeading: (m) => x.modes[m],
      fieldName: (f, backend) => (f === "reasoning_effort" && backend === "anthropic" ? x.effortAnthropic : x.fields[f]),
      fieldDesc: (e) => {
        let s = `${x.about[e.field]} ${x.states[e.state]}`;
        if (e.origin === "profile") s += ` ${fmt(x.fromProfile, e.source ?? "")}`;
        if (e.note) s += ` ${x.notes[e.note]}`;
        if (e.field === "top_p") s += x.topPHint;
        return s;
      },
      fieldLocked: x.fieldLocked, effortReplacesLevel: x.effortReplacesLevel,
      thinkingLevelDesc: (e, backend, own) => {
        const about = x.about.reasoning_effort;
        if (own) return `${about} ${x.levelReplaced}`;
        const wire = backend === "anthropic" ? "effort" : "reasoning_effort";
        const sent = e.value !== undefined ? ` ${fmt(x.effortSent, wire, String(e.value))}` : "";
        return `${about} ${x.states[e.state]}${e.note ? ` ${x.notes[e.note]}` : ""}${sent}`;
      },
      reset: x.reset, thinkingLevel: x.thinkingLevel, level: (l) => x.levels[l],
      levelFromProfile: (name) => fmt(x.fromProfile, name),
      levelPicker: x.levelPicker, levelPickerDesc: x.levelPickerDesc, saveFailed: x.requestSaveFailed,
      dormant: (fam) => fmt(x.dormant, fam === "unknown" ? x.familyNone : (FAMILIES[fam]?.label ?? fam)),
      deleteDormant: x.deleteDormant, lastRequest: x.lastRequest, lastRequestNone: x.lastRequestNone,
      copy: x.copy, copied: x.copied, deviationsOk: x.deviationsOk,
      deviationsWarn: (n) => fmt(x.deviationsWarn, String(n)),
      setFamily: x.setFamily,
      deviation: (kind, count, detail) => `${fmt(pick(x.deviations, kind), detail ?? "")} (${count}×)`,
    },
  };
}

const EN: Texts = {
  listLabel: "Endpoints",
  listDesc: "Tried in order — the first reachable one is used. Local servers first; a hosted provider can carry its own API key.",
  listPlaceholder: "http://127.0.0.1:1234",
  managed: "Endpoints come from the LLM Endpoint Manager",
  managedDesc: "This plugin uses the endpoints configured in the LLM Endpoint Manager plugin. Your local list stays as a fallback.",
  openManager: "Open manager settings", pickEndpoint: "Endpoint", automatic: "automatic (first reachable)", choiceGone: "chosen endpoint no longer exists", model: "Model",
  managerWaits: "The LLM Endpoint Manager is turned on, but its settings file cannot be read. No request goes to a model until it can. Your choice stays saved.",
  choiceNoManager: "The chosen endpoint belongs to the LLM Endpoint Manager, which is not active. No request goes to a model until you enable the manager or remove the choice.", discardChoice: "Remove choice",
  importLocal: "Copy local endpoints into the manager", imported: "Copied: {0} new, {1} merged.", importFailed: "Copying failed.",
  hintUnreachable: "endpoint unreachable — no model list", hintNoList: "endpoint returns no model list — type the name",
  noFunctionEndpoint: "No endpoint answers for this function, so there is no model list. With the LLM Endpoint Manager, an endpoint has to be set up for it.",
  saved: "saved", refreshModels: "Refresh models", saveFailed: "Could not save the endpoint list.",
  emptyModel: "— (server picks)",
  contextLoaded: "Context: loaded {0} · max {1} tokens", contextMax: "Context: max {0} tokens", contextLoadedOnly: "Context: loaded {0} tokens",
  addPlaceholder: "add another endpoint…", apiKeyPlaceholder: "API key (optional)", modelPlaceholder: "model (optional)",
  ariaUrl: "Endpoint address", ariaAdd: "Add another endpoint", ariaApiKey: "API key for {0}", ariaModel: "Model override for {0}",
 
  moveToFront: "Try this endpoint first", remove: "Remove endpoint",
  thirdParty: "Carries an API key — your text goes to this provider, not to a local server.", probing: "Checking…",
  insecureHttp: "Allow unencrypted on the home network",
  insecureHttpDesc: "Send the API key over http to this address. Anyone on the network path can read it.",
  insecureHttpBlocked: "The key is not sent: this address is plain http to another device. Use https or allow it above.",
  roleActive: "active — this one is used", roleStandby: "reachable — fallback {0}", roleUnreachable: "not reachable — skipped",
  roleSearchOnly: "used for search — does not write",
  roleSkippedModel: "skipped — model does not fit",
  preset: "Insert the {0} address", checkConnection: "Test connection",
  secretSaved: "saved", secretChange: "Change key", secretClear: "Remove key",
  secretUnavailable: "Secret storage is not available in this Obsidian version.",
  secretHeld: "Key belongs to another server",
  secretHeldDesc: "The saved key was entered on this device for {0}. It is not sent to this address until you enter it again or allow it here.",
  secretAllowHere: "Use it here too",
  secretMissing: "Key missing on this device",
  secretMissingDesc: "This endpoint uses an API key, but this device has none stored for it, or its keychain is locked. Until you enter it in this row, requests go out without a key. Other devices keep theirs.",
  requestTitle: "Request", requestFamily: "Family: {0} ({1})", requestFamilyNone: "Family: not detected yet",
  requestBackend: "Backend: {0} ({1})", requestBackendNone: "Backend: not detected yet",
  familyManager: "from the LLM Endpoint Manager", familyName: "estimated from the name", familyNone: "unknown",
  backendManager: "from the LLM Endpoint Manager", backendProbe: "detected", backendNone: "unknown",
  unknownFamily: "Normal for a freshly added endpoint. Until the model family (the model line, e.g. Qwen or gpt-oss) is known, only the mode's temperature is sent and the rest comes from the server defaults. The LLM Endpoint Manager records family and backend per model — add them there.",
  unrecognisedBackend: "The backend \"{0}\" is not in this plugin's table yet (a newer manager than this plugin): only the standard fields are sent.",
  unrecognisedFamily: "The model family \"{0}\" is not in this plugin's table yet (a newer manager than this plugin): no family-specific values are sent.",
  jitWarning: "This plugin sends model {0}, the endpoint's default is {1}. On LM Studio, every request unloads the other plugins' model.",
  jitRuntimeWarning: "{0} is not loaded; loaded now: {1}. LM Studio loads it on this request and may unload one of them, so a request that is still running there ends with \"Model unloaded.\".",
  sentAs: "Sent as {0}",
  modes: {
    transform: "Transform", agent: "Agent", structured: "Structured", grounded: "Grounded chat", companion: "Companion",
    creative: "Creative", complete: "Completion",
  },
  fields: {
    temperature: "Temperature (temperature)", top_p: "Nucleus sampling (top_p)", top_k: "Top-k sampling (top_k)",
    min_p: "Minimum probability (min_p)", presence_penalty: "Presence penalty (presence_penalty)",
    reasoning_effort: "Thinking effort (reasoning_effort)", max_tokens: "Token budget (max_tokens)",
    seed: "Random seed (seed)",
  },
  effortAnthropic: "Thinking effort (effort)",
  states: {
    "sent-effective": "Sent — measured to work on this backend.",
    "sent-unproven": "Sent — effect on this backend not proven yet.",
    "not-sent-ignored": "Not sent — measured to have no effect on this backend.",
    "not-sent-unsupported": "Not sent — this backend doesn't support it, or it's unmeasured.",
    "not-sent-unknown-family": "Not sent yet — waits for the model family (see above).",
    "not-sent-no-value": "Empty, so nothing is sent and the server uses its own default. Type a value to send it.",
  },
  about: {
    temperature: "How much the answers vary: low is steadier, high is more varied.",
    top_p: "Only the likeliest words up to this share (0 to 1) are considered.",
    top_k: "Only this many of the likeliest words are considered.",
    min_p: "Drops words that are far less likely than the best one (0 to 1).",
    presence_penalty: "Makes words that already appeared less likely, so the model repeats itself less.",
    reasoning_effort: "How much the model may think before it answers.",
    max_tokens: "Longest answer in tokens (word pieces), thinking included.",
    seed: "A fixed number makes answers to the same request repeatable, as far as the server supports it.",
  },
  fieldLocked: "That is why the field is locked.", effortSent: "Sent as {0} = {1}.",
  effortReplacesLevel: "Your own value here replaces the thinking level.",
  levelReplaced: "Your own thinking effort above replaces this level. Choose another level here or reset that value.",
  notes: {
    "raised-to-reserve": "Raised to the family's reserve so thinking can't eat the whole budget.",
    "raised-to-thinking-floor": "Raised to the family's floor while thinking (the vendor warns against greedy decoding).",
    "below-thinking-floor": "Below the family's thinking floor — your value wins anyway.",
    "off-not-possible": "Thinking can't be fully turned off here; the lowest available level is sent.",
    "override-below-backend-min": "Your value is below the minimum this backend takes, so it is not sent (the family value applies, if there is one).",
  },
  topPHint: " For near-deterministic answers use temperature 0 or top_k 1 instead of a very small top_p.",
  fromProfile: "From profile “{0}”.",
  reset: "Reset", thinkingLevel: "Thinking level", levels: { off: "off", minimal: "minimal", low: "low", medium: "medium", high: "high", xhigh: "very high", max: "max" },
  levelPicker: "Level picker in chat",
  levelPickerDesc: "Shows a dropdown with the levels of the chosen model in the panel instead of the two-state button.",
  requestSaveFailed: "Could not save the request settings.",
  dormant: "Own values for {0}, not active right now", deleteDormant: "Delete",
  lastRequest: "Last request", lastRequestNone: "No request sent yet this session.", copy: "Copy", copied: "Copied",
  deviationsOk: "No deviations this session.", deviationsWarn: "{0} deviation(s) this session.", setFamily: "Set family in the manager",
  deviations: {
    "thinking-despite-off": "The model thought even though thinking is off.",
    "empty-by-budget": "Empty answer: thinking used up the token budget.",
    "family-mismatch": "The answer came from a different model family ({0}).",
    "family-detected": "Model family detected: {0}. Set it in the LLM Endpoint Manager.",
    "rejected": "The server rejected the request: {0}",
    "override-dropped": "Request values not sent, the model does not accept them: {0}.",
  },
  seeSettings: "Details in the settings under “{0}”.",
  redactedOne: "{0} passage redacted", redactedMany: "{0} passages redacted",
  noManager: "No LLM Endpoint Manager found. Install and enable it to choose an endpoint.",
  keyBlocked: "The key is not sent: the address of this endpoint is plain http to another device. Use https or allow it in the settings of this endpoint.",
  noEndpoint: "No endpoint reachable. Check the endpoint list in the settings — the test button says which one answers.",
  transportMissing: "The endpoint needs a connection type this plugin does not support ({0}).",
  managedDescManagerOnly: "This plugin uses the endpoints configured in the LLM Endpoint Manager plugin.",
  managedDescStrict: "This plugin uses the endpoints configured in the LLM Endpoint Manager plugin. With an endpoint chosen here, your requests go nowhere else; from the other endpoints only the list of models is read. Your local list is used only with “automatic” while the manager is off.",
  managerErrors: {
    "no-endpoint": "The LLM Endpoint Manager has no usable endpoint. Add or switch on one there, and check its API key and that its server is running.",
    "not-found": "The endpoint chosen in this plugin no longer exists in the LLM Endpoint Manager. Pick another one in this plugin's settings.",
    "disabled": "The chosen endpoint is switched off in the LLM Endpoint Manager. Switch it on there, or pick another one in this plugin's settings.",
    "secret-missing": "The endpoint chosen in the LLM Endpoint Manager needs an API key that isn't stored yet. Enter it in the manager's settings, not in this plugin.",
    "unreachable": "The LLM Endpoint Manager did not answer. Check that the plugin is enabled and its secret storage is unlocked, or reload Obsidian.",
  },
};

const DE: Texts = {
  listLabel: "Endpunkte",
  listDesc: "Werden der Reihe nach probiert — der erste erreichbare wird genutzt. Lokale Server zuerst; ein gehosteter Anbieter kann einen eigenen API-Schlüssel tragen.",
  listPlaceholder: "http://127.0.0.1:1234",
  managed: "Endpunkte kommen vom LLM Endpoint Manager",
  managedDesc: "Dieses Plugin nutzt die Endpunkte aus dem Plugin LLM Endpoint Manager. Die lokale Liste bleibt als Rückfall erhalten.",
  openManager: "Manager-Einstellungen öffnen", pickEndpoint: "Endpunkt", automatic: "automatisch (erster erreichbarer)", choiceGone: "gewählter Endpunkt existiert nicht mehr", model: "Modell",
  managerWaits: "Der LLM Endpoint Manager ist eingeschaltet, seine Einstellungsdatei ist aber nicht lesbar. Solange geht keine Anfrage an ein Modell. Deine Wahl bleibt gespeichert.",
  choiceNoManager: "Der gewählte Endpunkt gehört zum LLM Endpoint Manager, der nicht aktiv ist. Bis du den Manager aktivierst oder die Wahl verwirfst, geht keine Anfrage an ein Modell.", discardChoice: "Wahl verwerfen",
  importLocal: "Lokale Endpunkte in den Manager übernehmen", imported: "Übernommen: {0} neu, {1} zusammengeführt.",
  importFailed: "Übernahme fehlgeschlagen.",
  hintUnreachable: "Endpunkt nicht erreichbar — keine Modell-Liste", hintNoList: "Endpunkt gibt keine Modell-Liste heraus — Namen eintippen",
  noFunctionEndpoint: "Für diese Funktion antwortet kein Endpunkt, deshalb gibt es keine Modell-Liste. Mit dem LLM Endpoint Manager muss ein Endpunkt dafür eingerichtet sein.",
  saved: "gespeichert", refreshModels: "Modelle neu laden", saveFailed: "Die Endpunkt-Liste konnte nicht gespeichert werden.",
  emptyModel: "— (Server wählt)",
  contextLoaded: "Kontext: geladen {0} · max {1} Token", contextMax: "Kontext: max {0} Token", contextLoadedOnly: "Kontext: geladen {0} Token",
  addPlaceholder: "weiterer Endpunkt…", apiKeyPlaceholder: "API-Schlüssel (optional)", modelPlaceholder: "Modell (optional)",
  ariaUrl: "Adresse des Endpunkts", ariaAdd: "Weiteren Endpunkt hinzufügen", ariaApiKey: "API-Schlüssel für {0}",
  ariaModel: "Modell-Override für {0}",
  moveToFront: "Diesen Endpunkt zuerst versuchen", remove: "Endpunkt entfernen",
  thirdParty: "Trägt einen API-Schlüssel — dein Text geht an diesen Anbieter, nicht an einen lokalen Server.", probing: "Wird geprüft…",
  insecureHttp: "Unverschlüsselt im Heimnetz erlauben",
  insecureHttpDesc: "Den API-Schlüssel per http an diese Adresse senden. Wer im Netzweg mitliest, sieht ihn.",
  insecureHttpBlocked: "Der Schlüssel wird nicht gesendet: Die Adresse ist ungesichertes http zu einem anderen Gerät. Nutze https oder erlaube es oben.",
  roleActive: "aktiv — dieser wird genutzt", roleStandby: "erreichbar — Reserve {0}", roleUnreachable: "nicht erreichbar — wird übersprungen",
  roleSearchOnly: "für Suche genutzt, schreibt nicht",
  roleSkippedModel: "übersprungen — Modell passt nicht",
  preset: "Adresse von {0} eintragen", checkConnection: "Verbindung prüfen",
  secretSaved: "gespeichert", secretChange: "Schlüssel ändern", secretClear: "Schlüssel entfernen",
  secretUnavailable: "Der Schlüsselbund ist in dieser Obsidian-Version nicht verfügbar.",
  secretHeld: "Schlüssel gehört zu einem anderen Server",
  secretHeldDesc: "Der gespeicherte Schlüssel wurde auf diesem Gerät für {0} eingegeben. An diese Adresse wird er nicht gesendet, bis du ihn neu eingibst oder hier freigibst.",
  secretAllowHere: "Hier auch verwenden",
  secretMissing: "Schlüssel fehlt auf diesem Gerät",
  secretMissingDesc: "Dieser Endpunkt benutzt einen API-Schlüssel, auf diesem Gerät ist aber keiner dafür gespeichert, oder der Schlüsselbund ist gesperrt. Bis du ihn in dieser Zeile eingibst, gehen Anfragen ohne Schlüssel hinaus. Andere Geräte behalten ihren.",
  requestTitle: "Anfrage", requestFamily: "Familie: {0} ({1})", requestFamilyNone: "Familie: noch nicht erkannt",
  requestBackend: "Backend: {0} ({1})", requestBackendNone: "Backend: noch nicht erkannt",
  familyManager: "vom LLM Endpoint Manager", familyName: "geschätzt aus dem Namen", familyNone: "unbekannt",
  backendManager: "vom LLM Endpoint Manager", backendProbe: "erkannt", backendNone: "unbekannt",
  unknownFamily: "Bei einem frisch eingetragenen Endpunkt ist das normal. Solange die Modellfamilie (die Modellreihe, z. B. Qwen oder gpt-oss) unbekannt ist, wird nur die Temperatur des Modus gesendet, der Rest kommt vom Server-Standard. Familie und Backend hält der LLM Endpoint Manager je Modell fest — trag sie dort ein.",
  unrecognisedBackend: "Das Backend „{0}“ steht in der Tabelle dieses Plugins noch nicht (ein neuerer Manager als das Plugin): gesendet werden nur die Standardfelder.",
  unrecognisedFamily: "Die Modellfamilie „{0}“ steht in der Tabelle dieses Plugins noch nicht (ein neuerer Manager als das Plugin): es werden keine familienspezifischen Werte gesendet.",
  jitWarning: "Dieses Plugin sendet Modell {0}, der Standard des Endpunkts ist {1}. Auf LM Studio entlädt jede Anfrage das Modell der anderen Plugins.",
  jitRuntimeWarning: "{0} ist nicht geladen; geladen ist: {1}. LM Studio lädt es mit dieser Anfrage und entlädt dabei womöglich eines davon — eine dort noch laufende Anfrage endet dann mit „Model unloaded.“.",
  sentAs: "Gesendet als {0}",
  modes: {
    transform: "Umformen", agent: "Agent", structured: "Strukturiert", grounded: "Chat mit Quellen", companion: "Begleiter",
    creative: "Kreativ", complete: "Vervollständigung",
  },
  fields: {
    temperature: "Temperatur (temperature)", top_p: "Nucleus-Sampling (top_p)", top_k: "Top-k-Sampling (top_k)",
    min_p: "Mindestwahrscheinlichkeit (min_p)", presence_penalty: "Präsenz-Strafe (presence_penalty)",
    reasoning_effort: "Denkaufwand (reasoning_effort)", max_tokens: "Token-Budget (max_tokens)",
    seed: "Zufallsstartwert (seed)",
  },
  effortAnthropic: "Denkaufwand (effort)",
  states: {
    "sent-effective": "Gesendet — gemessen wirksam auf diesem Backend.",
    "sent-unproven": "Gesendet — Wirkung auf diesem Backend noch nicht belegt.",
    "not-sent-ignored": "Nicht gesendet — gemessen wirkungslos auf diesem Backend.",
    "not-sent-unsupported": "Nicht gesendet — dieses Backend kennt es nicht, oder es ist ungemessen.",
    "not-sent-unknown-family": "Noch nicht gesendet — wartet auf die Modellfamilie (siehe oben).",
    "not-sent-no-value": "Leer, deshalb wird nichts gesendet und der Server nimmt seinen eigenen Standard. Ein eingetragener Wert wird gesendet.",
  },
  about: {
    temperature: "Wie stark die Antworten streuen: niedrig ist gleichmäßiger, hoch abwechslungsreicher.",
    top_p: "Nur die wahrscheinlichsten Wörter bis zu diesem Anteil (0 bis 1) kommen infrage.",
    top_k: "Nur so viele der wahrscheinlichsten Wörter kommen infrage.",
    min_p: "Verwirft Wörter, die viel unwahrscheinlicher sind als das beste (0 bis 1).",
    presence_penalty: "Macht schon vorgekommene Wörter unwahrscheinlicher, damit sich das Modell weniger wiederholt.",
    reasoning_effort: "Wie viel das Modell vor der Antwort nachdenken darf.",
    max_tokens: "Höchstlänge der Antwort in Tokens (Wortstücken), Nachdenken inbegriffen.",
    seed: "Eine feste Zahl macht Antworten auf dieselbe Anfrage wiederholbar, soweit der Server das kann.",
  },
  fieldLocked: "Deshalb ist das Feld gesperrt.", effortSent: "Gesendet als {0} = {1}.",
  effortReplacesLevel: "Dein eigener Wert hier ersetzt die Denkstufe.",
  levelReplaced: "Dein eigener Denkaufwand darüber ersetzt diese Stufe. Wähle hier eine andere Stufe oder setze den Wert zurück.",
  notes: {
    "raised-to-reserve": "Angehoben auf die Reserve der Familie, damit das Denken nicht das ganze Budget aufbraucht.",
    "raised-to-thinking-floor": "Beim Denken auf die Untergrenze der Familie angehoben (der Hersteller warnt vor Greedy Decoding).",
    "below-thinking-floor": "Unter der Denk-Untergrenze der Familie — dein Wert gewinnt trotzdem.",
    "off-not-possible": "Das Denken lässt sich hier nicht ganz abschalten; die niedrigste verfügbare Stufe wird gesendet.",
    "override-below-backend-min": "Dein Wert liegt unter dem Minimum, das dieses Backend annimmt, und wird deshalb nicht gesendet (es gilt der Wert der Familie, wenn es einen gibt).",
  },
  topPHint: " Für fast feste Antworten Temperatur 0 oder top_k 1 statt sehr kleinem top_p verwenden.",
  fromProfile: "Aus Profil „{0}“.",
  reset: "Zurücksetzen", thinkingLevel: "Denkstufe", levels: { off: "aus", minimal: "minimal", low: "niedrig", medium: "mittel", high: "hoch", xhigh: "sehr hoch", max: "maximal" },
  levelPicker: "Stufenwahl im Chat",
  levelPickerDesc: "Zeigt im Panel ein Dropdown mit den Stufen des gewählten Modells statt des Zwei-Zustands-Knopfs.",
  requestSaveFailed: "Die Anfrage-Einstellungen konnten nicht gespeichert werden.",
  dormant: "Eigene Werte für {0}, gerade nicht aktiv", deleteDormant: "Löschen",
  lastRequest: "Letzte Anfrage", lastRequestNone: "In dieser Sitzung noch keine Anfrage gesendet.", copy: "Kopieren", copied: "Kopiert",
  deviationsOk: "Keine Abweichungen in dieser Sitzung.", deviationsWarn: "{0} Abweichung(en) in dieser Sitzung.", setFamily: "Familie im Manager setzen",
  deviations: {
    "thinking-despite-off": "Das Modell hat gedacht, obwohl Denken aus war.",
    "empty-by-budget": "Leere Antwort: das Denken hat das Tokenbudget verbraucht.",
    "family-mismatch": "Die Antwort kam von einer anderen Modellfamilie ({0}).",
    "family-detected": "Modellfamilie erkannt: {0}. Im LLM Endpoint Manager setzen.",
    "rejected": "Der Server hat die Anfrage abgelehnt: {0}",
    "override-dropped": "Anfragewerte nicht gesendet, das Modell nimmt sie nicht an: {0}.",
  },
  seeSettings: "Details in den Einstellungen unter „{0}“.",
  redactedOne: "{0} Stelle geschwärzt", redactedMany: "{0} Stellen geschwärzt",
  noManager: "Kein LLM Endpoint Manager gefunden. Installiere und aktiviere ihn, um einen Endpunkt zu wählen.",
  keyBlocked: "Der Schlüssel wird nicht gesendet: Die Adresse des Endpunkts ist ungesichertes http zu einem anderen Gerät. Nutze https oder erlaube es in den Einstellungen des Endpunkts.",
  noEndpoint: "Kein Endpunkt erreichbar. Prüf die Endpunkt-Liste in den Einstellungen — der Testknopf sagt, welcher antwortet.",
  transportMissing: "Der Endpunkt braucht eine Verbindungsart, die dieses Plugin nicht unterstützt ({0}).",
  managedDescManagerOnly: "Dieses Plugin nutzt die Endpunkte aus dem Plugin LLM Endpoint Manager.",
  managedDescStrict: "Dieses Plugin nutzt die Endpunkte aus dem Plugin LLM Endpoint Manager. Ist hier ein Endpunkt gewählt, gehen deine Anfragen nirgendwo anders hin; von den übrigen Endpunkten wird nur die Modell-Liste gelesen. Die lokale Liste gilt nur bei „automatisch“ ohne Manager.",
  managerErrors: {
    "no-endpoint": "Der LLM Endpoint Manager hat keinen nutzbaren Endpunkt. Leg dort einen an oder schalte einen ein, und prüf seinen API-Schlüssel und ob sein Server läuft.",
    "not-found": "Der in diesem Plugin gewählte Endpunkt existiert im LLM Endpoint Manager nicht mehr. Wähl in den Einstellungen dieses Plugins einen anderen.",
    "disabled": "Der gewählte Endpunkt ist im LLM Endpoint Manager abgeschaltet. Schalte ihn dort ein oder wähl in den Einstellungen dieses Plugins einen anderen.",
    "secret-missing": "Der im LLM Endpoint Manager gewählte Endpunkt braucht einen API-Schlüssel, der noch nicht hinterlegt ist. Trag ihn in den Einstellungen des Managers ein, nicht in diesem Plugin.",
    "unreachable": "Der LLM Endpoint Manager antwortet nicht. Prüf, ob das Plugin aktiviert und sein Schlüsselbund entsperrt ist, oder lade Obsidian neu.",
  },
};

export const LLM_CONNECTION_STRINGS_EN: LlmConnectionStrings = build(EN, "en");
export const LLM_CONNECTION_STRINGS_DE: LlmConnectionStrings = build(DE, "de");

/** Teil-Überschreibung: je Abschnitt einzelne Felder, dazu die Sprache des Defaults. */
export interface LlmConnectionStringsOverride {
  lang?: "en" | "de";
  listLabel?: string;
  listDesc?: string;
  listPlaceholder?: string;
  deviationNotice?: (d: Deviation) => string;
  redactedNote?: (n: number) => string;
  noManager?: string;
  noEndpoint?: string;
  noFunctionEndpoint?: string;
  transportMissing?: (transport: string) => string;
  keyBlocked?: string;
  /** Einzelne Manager-Gründe überschreiben; die übrigen bleiben Default. */
  managerErrors?: Partial<Record<ApiErrorCode, string>>;
  /** Label dieser Liste für `ariaUrl`/`ariaAdd` („Chat endpoints: Endpoint address“) — nötig, sobald zwei
   *  Listen auf einem Tab stehen und die Beschriftungen sonst gleich lauten. Ohne Angabe wie bisher. */
  listAriaLabel?: string;
  managedDescManagerOnly?: string;
  endpointSource?: Partial<LlmConnectionStrings["endpointSource"]>;
  endpointList?: Partial<LlmConnectionStrings["endpointList"]>;
  request?: Partial<LlmConnectionStrings["request"]>;
}

/** Nur die gesetzten Felder: ein ausdrückliches `undefined` im Override überschriebe sonst den Default. */
function definedOnly<T extends object>(o: T | undefined): Partial<T> {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** `ariaUrl`/`ariaAdd` mit vorangestelltem Listen-Label; ohne Label nichts. */
function labelled(list: LlmConnectionStrings["endpointList"], label: string | undefined): Partial<LlmConnectionStrings["endpointList"]> {
  return label ? { ariaUrl: `${label}: ${list.ariaUrl}`, ariaAdd: `${label}: ${list.ariaAdd}` } : {};
}

/** Default der Sprache (EN ohne Angabe), Abschnitt für Abschnitt von `override` überlagert. */
export function resolveLlmConnectionStrings(override?: LlmConnectionStringsOverride): LlmConnectionStrings {
  const base = override?.lang === "de" ? LLM_CONNECTION_STRINGS_DE : LLM_CONNECTION_STRINGS_EN;
  if (!override) return base;
  return {
    listLabel: override.listLabel ?? base.listLabel,
    listDesc: override.listDesc ?? base.listDesc,
    listPlaceholder: override.listPlaceholder ?? base.listPlaceholder,
    deviationNotice: override.deviationNotice ?? base.deviationNotice,
    redactedNote: override.redactedNote ?? base.redactedNote,
    noManager: override.noManager ?? base.noManager,
    noEndpoint: override.noEndpoint ?? base.noEndpoint,
    noFunctionEndpoint: override.noFunctionEndpoint ?? base.noFunctionEndpoint,
    keyBlocked: override.keyBlocked ?? base.keyBlocked,
    transportMissing: override.transportMissing ?? base.transportMissing,
    ...(base.managerErrors ? { managerErrors: { ...base.managerErrors, ...definedOnly(override.managerErrors) } } : {}),
    managedDescManagerOnly: override.managedDescManagerOnly ?? base.managedDescManagerOnly,
    endpointSource: { ...base.endpointSource, ...override.endpointSource },
    endpointList: { ...base.endpointList, ...labelled(base.endpointList, override.listAriaLabel), ...override.endpointList },
    request: { ...base.request, ...override.request },
  };
}

const MANAGER_CODES: readonly string[] = ["no-endpoint", "not-found", "disabled", "secret-missing", "unreachable"];

/** Text zu einem Grund des Managers (`NoEndpointResult.detail` bei `source.kind === "manager"`,
 *  `EndpointSourceResult.reason`) — **nur für die Quelle Manager**: bei einer lokalen Endpunkt-Liste liest der Nutzer sonst „Der LLM Endpoint
 *  Manager hat keinen nutzbaren Endpunkt“. Wer `LlmResult.source` hat, ruft `noEndpointText(strings, source, detail)`, das die Quelle
 *  mitnimmt. **Jeder der fünf Codes hat einen eigenen Text, weil jeder an einer anderen
 *  Stelle zu beheben ist:** `no-endpoint` im Manager einen Endpunkt anlegen oder einschalten, `not-found` und
 *  `disabled` im eigenen Plugin einen anderen wählen (bzw. im Manager einschalten), `secret-missing` den Schlüssel
 *  im Manager eintragen, `unreachable` den Manager selbst starten. Die drei Vorlagen (lingotuner, obsidian-transmute,
 *  json-editor) trennten nur `secret-missing` ab und schickten alles andere an die lokale Liste — die falsche Stelle
 *  für vier der fünf. `unreachable` heißt dabei, dass die Manager-API nicht antwortete (`resolveEndpointSource`
 *  fängt eine werfende Methode), nicht, dass ein Endpunkt-Server aus ist.
 *
 *  **Wo welcher Text ankommt:** bei `config === null` liefert `resolveEndpointSource` nur `no-endpoint`, `disabled`, `secret-missing` und
 *  `unreachable`, mit `strictChoice` auch `not-found`. Sonst erreicht `not-found` den Nutzer als Begleit-`reason`, wenn eine verwaiste Wahl auf ein anderes Ziel ausgewichen ist
 *  (`config` nicht null), und als Antwort von `materialize`/`models` — wer nur den Fehlerzweig bedient, braucht ihn nicht.
 *
 *  Ein unbekannter Code (neuere Manager-Version) und ein Bündel ohne `managerErrors` fallen auf den Text zu `no-endpoint`, danach auf
 *  `noEndpoint`; nie auf den leeren String. **`NoEndpointResult.detail` kann auch die Konfigurationsmeldung einer Ausnahme sein**
 *  (`llm-connection`, `chatClientFor`): wer sie nicht durch den Text zu `no-endpoint` ersetzen will, prüft vorher mit
 *  `isManagerErrorCode(detail)`. */
export function isManagerErrorCode(detail: string): detail is ApiErrorCode {
  return MANAGER_CODES.includes(detail);
}

export function managerErrorText(strings: Pick<LlmConnectionStrings, "managerErrors" | "noEndpoint" | "keyBlocked">, detail: string): string {
  if (detail === "insecure-key") return strings.keyBlocked ?? LLM_CONNECTION_STRINGS_EN.keyBlocked ?? "";
  const map = strings.managerErrors;
  if (map && isManagerErrorCode(detail)) return map[detail];
  return map?.["no-endpoint"] ?? strings.noEndpoint ?? LLM_CONNECTION_STRINGS_EN.managerErrors?.["no-endpoint"] ?? "";
}

/** Der Text zu einem fehlenden Endpunkt, **passend zur Quelle** — die Funktion, die ein Konsument ruft, wenn er `LlmResult.source` zur Hand hat.
 *
 *  `managerErrorText` ist nur für die Quelle Manager richtig: dort sind `no-endpoint`, `disabled` & Co. Aussagen über den Manager („Der LLM
 *  Endpoint Manager hat keinen nutzbaren Endpunkt“). Bei einem lokalen Endpunkt-Verzeichnis liest der Nutzer sie als falsche Stelle zum
 *  Beheben (gemessen im kuro-Test, Welle 22). Diese Funktion trennt: Quelle `manager` → `managerErrorText(strings, detail)`; Quelle `local` →
 *  der lokale Text `noEndpoint` (englischer Default, wenn das Bündel keinen trägt), `detail` wird dort nicht gelesen.
 *
 *  Eine Konfigurationsmeldung einer Ausnahme in `detail` (`NoEndpointResult.detail`) ersetzt sie bei Quelle `manager` weiter durch den Text
 *  zu `no-endpoint`; wer sie zeigen will, prüft vorher mit `isManagerErrorCode(detail)` (siehe `managerErrorText`). */
export function noEndpointText(
  strings: Pick<LlmConnectionStrings, "managerErrors" | "noEndpoint" | "keyBlocked">,
  source: { kind: SourceKind },
  detail: string,
): string {
  if (source.kind === "manager" || detail === "insecure-key") return managerErrorText(strings, detail);
  return strings.noEndpoint ?? LLM_CONNECTION_STRINGS_EN.noEndpoint ?? "";
}

/** Der Text zu `NoEndpointResult.reason === "transport-missing"`: „Der Endpunkt braucht eine Verbindungsart, die dieses Plugin nicht unterstützt (anthropic).“
 *  Ein Konsument ruft sie, bevor er `noEndpointText` fragt — das Ergebnis ist kein Fehler des Managers und keiner des Kurzbefehls. */
export function transportMissingText(strings: Pick<LlmConnectionStrings, "transportMissing">, transport: string): string {
  return (strings.transportMissing ?? LLM_CONNECTION_STRINGS_EN.transportMissing)?.(transport) ?? "";
}
