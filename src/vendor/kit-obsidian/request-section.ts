// vendored from obsidian-kit@0.173.0, src/obsidian/request-section.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Notice, Setting } from "obsidian";
import { buildStatus, paintStatus, type StatusParts } from "./status-indicator";
import { collapsibleSection, type CollapsibleStorage } from "./collapsible";
import { copyToClipboard } from "./clipboard";
import type { RequestSession } from "./request-session";
import type { EndpointTransport, SourceReason } from "../kit/endpoint-source";
import { isModelLoaded, type LoadedModel } from "../kit/capabilities";
import {
  BACKENDS, FAMILY_IDS, profileThinking, resolveRequestParams, resolveThinkingLevel, thinkingFor, thinkingLevels, validateOverride, withThinkingLevel,
  type BackendId, type FamilyId, type FamilyKey, type FieldExplain, type FieldId, type ModeId, type ModelFamilyId, type ModelProfile,
  type RequestSettings, type ThinkingLevel, type DeviationKind,
} from "../kit/sampling-profiles";

/** Abschnitt „Anfrage" (Spec § 5.1): zeigt je Modus, was gesendet wird und was davon wirkt,
 *  nimmt Überschreibungen je Modus × Familie an, zeigt ruhende Überschreibungen, die letzte
 *  Anfrage der Sitzung und die Abweichungen. Formuliert nichts selbst — alle Texte aus
 *  `opts.strings`. Zeilen sind native `Setting`s (UI-STANDARD §2/§5). */
export interface RequestSectionState {
  family: FamilyId | null;
  familySource: "manager" | "name" | "none";
  /** Anzeige-Familie (`EndpointSourceResult.displayFamily`); der Kopf fällt darauf zurück, wenn
   *  `family` fehlt — als ID, das Plugin übersetzt sie selbst in `strings.head`. */
  displayFamily?: ModelFamilyId;
  backend: BackendId;
  backendSource: "manager" | "probe" | "none";
  model: string;
  sentModel: string;
  defaultModel?: string;
  /** Seit 0.73.0: der Transport der Quelle (`EndpointSourceResult.transport`, nur der Manager-Pfad kennt ihn); fehlt er, ist es `"http"`. Der Abschnitt zeichnet ihn nicht, ein Wirt liest ihn hier statt aus `resolve()`. */
  transport?: EndpointTransport;
  /** Seit 0.87.0: der Grund der Auflösung (`EndpointSourceResult.reason`), wenn sie einen trägt: eine verwaiste Wahl (`disabled`, `not-found`, `secret-missing`)
   *  fiel auf „Automatisch“ zurück, oder es gibt keinen Endpunkt. Die Modellzeile zeigt daraus das Warnzeichen mit Grund. */
  reason?: SourceReason;
  /** Das Profil, das der Manager diesem Modell zugewiesen hat: seine Werte stehen unter den eigenen und über Familie und Aufgabe. */
  profile?: ModelProfile;
}
export interface RequestSectionStrings {
  title: string;
  head(family: string, familySource: string, backend: string, backendSource: string): string;
  unknownFamily: string;
  /** Seit 0.61.0, optional: Hinweis, wenn die Tabelle Backend oder Familie nicht kennt (`ResolvedRequest.unrecognised`, ein neuerer Manager als das
   *  Plugin). Fehlt er, bleibt die Ansicht stumm, die Anfrage ist dieselbe. */
  unrecognised?(u: { backend?: string; family?: string }): string;
  jitWarning(model: string, defaultModel: string): string;
  /** Seit 0.63.0, optional: Warnung zur Laufzeit — das gesendete Modell ist nicht geladen, aber andere sind (`loaded` = deren Schlüssel). Die Anfrage
   *  lädt es per JIT und kann ein geladenes verdrängen. Fehlt der Text, bleibt die Zeile weg. */
  jitRuntimeWarning?: (model: string, loaded: string[]) => string;
  sentAs(model: string): string;
  modeHeading(mode: ModeId): string;
  /** `backend` (seit 0.63.0): der Wire-Name in der Klammer hängt am Backend — die Messages-API kennt `effort`, nicht `reasoning_effort`. */
  fieldName(field: FieldId, backend?: BackendId): string;
  fieldDesc(e: FieldExplain): string;
  /** Optional: Zusatz an einem gesperrten Feld (das Backend führt es nicht oder es wirkt dort nicht). */
  fieldLocked?: string;
  /** Optional: Beschreibung unter „Denkstufe“; `e` ist die Zeile `reasoning_effort` der Auflösung, `own` = ein eigener Denkaufwand ersetzt die Stufe. */
  thinkingLevelDesc?(e: FieldExplain, backend: BackendId, own: boolean): string;
  /** Optional: Zusatz an der Zeile eines eigenen Denkaufwands, die nur dann neben der Denkstufe steht. */
  effortReplacesLevel?: string;
  reset: string;
  thinkingLevel: string;
  level(l: ThinkingLevel): string;
  /** Optional: Beschreibung der Zeile „Denkstufe“, wenn die angezeigte Stufe aus dem Profil `name` kommt. */
  levelFromProfile?(name: string): string;
  levelPicker: string;
  levelPickerDesc: string;
  dormant(family: FamilyKey): string;
  deleteDormant: string;
  lastRequest: string;
  lastRequestNone: string;
  copy: string;
  copied: string;
  deviationsOk: string;
  deviationsWarn(n: number): string;
  deviation(kind: DeviationKind, count: number, detail?: string): string;
  /** Seit 0.63.0, optional: Beschriftung des Knopfs am Hinweis „Familie erkannt“ (`family-detected`), der die Einstellungen des
   *  Managers öffnet. Der Knopf erscheint nur mit diesem Text UND `openManager`. */
  setFamily?: string;
  /** Notice und Status-Text, wenn `save` zurückweist. Optional, damit Konsumenten mit eigenen
   *  `strings` nicht brechen; fehlt es, gilt `SAVE_FAILED_FALLBACK`. */
  saveFailed?: string;
}
export interface RequestSectionOptions {
  containerEl: HTMLElement;
  modes: ModeId[];
  state(): RequestSectionState;
  settings(): RequestSettings;
  save(s: RequestSettings): Promise<void>;
  maxTokens(mode: ModeId): number | undefined;
  session: RequestSession;
  strings: RequestSectionStrings;
  collapsedStorage?: CollapsibleStorage;
  rerender(): void;
  /** Öffnet die Einstellungen des LLM Endpoint Managers — für den Knopf „Familie im Manager setzen“ am Hinweis `family-detected`.
   *  `createLlmConnection` reicht `openEndpointManagerSettings(app)`. Die Familie wird nicht aus der Antwort gelernt und nicht gesetzt: der Knopf
   *  führt nur an die Stelle, an der der Nutzer sie einträgt (Entscheidung 2026-10-17, Manager schickt keine Anfragen). */
  openManager?: () => void;
  /** Seit 0.63.0: was der Endpunkt gerade geladen hat (`fetchLoadedModelsAt`); `null` = unbekannt (anderes Backend, altes Schema, Fehler). Gerufen
   *  nur bei Backend `lmstudio`, einmal je Aufbau des Abschnitts; die Warnzeile erscheint, wenn es antwortet, ohne den Aufbau aufzuhalten. */
  loadedModels?: () => Promise<readonly LoadedModel[] | null>;
  /** Phase 2 (Systemprompt): der Konsument hängt hier sein Kapitel ein. */
  promptSlot?(el: HTMLElement): void;
  /** Zeigt den Schalter „Stufenwahl im Chat“. Default `false`: er wirkt nur dort, wo das Plugin
   *  `settings.levelPickerInChat` an ein frei eingebautes `buildThinkingControl` (`levelPicker`) reicht, also **nicht** mit der Modellzeile (`buildModelBar`): die zeigt die Stufe seit 0.73.0
   *  immer als Dropdown. Seit 0.76.0 hält ein gespeichertes `levelPickerInChat: true` die Zeile nicht mehr am Leben; der Wert bleibt in den Daten, das Plugin muss nichts ändern. */
  levelPicker?: boolean;
  /** Seit 0.86.0, optional: die stream-Einstellung des Plugins (`createLlmConnection({ stream })`). `false` bringt die Reserve von `xhigh` und `max` auf die von `high`
   *  (Claude: 16000 statt 64000, code-kit 0.66.0), damit der Abschnitt zeigt, was `LlmConnection` sendet. Fehlt sie, gilt wie dort der Stream. */
  stream?: boolean;
}

const SAVE_FAILED_FALLBACK = "Could not save the request settings.";

/** Fallback, wenn der Konsument kein `collapsedStorage` übergibt: Das Modul merkt sich den
 *  Auf/Zu-Zustand für die Laufzeit selbst. Ohne ihn klappte der Abschnitt nach jeder
 *  Überschreibung und jedem Zurücksetzen wieder zu, weil `rerender()` ihn neu aufbaut und
 *  `collapsibleSection` dann auf `defaultCollapsed` zurückfällt (Pilot lingotuner,
 *  2026-09-23, gefunden am Screenshot, nicht am Smoke). Jedes Plugin vendort eine eigene
 *  Kopie, der Zustand ist also je Plugin getrennt. */
const memoryStorage: CollapsibleStorage = (() => {
  const m = new Map<string, boolean>();
  return { getCollapsed: (k) => m.get(k), setCollapsed: (k, c) => { m.set(k, c); } };
})();

const famKey = (f: FamilyId | null): FamilyKey => f ?? "unknown";
const clone = (s: RequestSettings): RequestSettings => structuredClone(s);

/** Nimmt eine Überschreibung heraus und räumt leer gewordene Ebenen ab (ändert `s`). */
function dropOverride(s: RequestSettings, mode: ModeId, key: FamilyKey, field: FieldId): void {
  const byFam = s.overrides[mode]?.[key];
  if (!byFam) return;
  delete byFam[field];
  if (Object.keys(byFam).length === 0) delete s.overrides[mode]![key];
  if (Object.keys(s.overrides[mode] ?? {}).length === 0) delete s.overrides[mode];
}

/** Ein leeres Feld nennt nur dann „leer“, wenn das Backend eine Eingabe auch senden würde; sonst den Grund, aus dem es gesperrt ist.
 *  Ein Backend, das die Tabelle nicht kennt, zählt als „führt das Feld nicht“. */
function explainEmpty(e: FieldExplain, backend: BackendId): FieldExplain {
  if (e.state !== "not-sent-no-value") return e;
  const support = BACKENDS[backend]?.fields[e.field];
  if (support === "effective" || support === "accepted") return e;
  return { ...e, state: support === "ignored" ? "not-sent-ignored" : "not-sent-unsupported" };
}

/** Prüft die Eingabe gegen die Grenze des Backends, das tatsächlich sendet (`top_p` an LM Studio und Ollama ab 0,1, sonst ab 0,01; code-kit 0.77.0).
 *  Ohne bekanntes Backend gilt die globale Grenze (`validateOverride` ohne dritten Wert). */
function parseInput(field: FieldId, raw: string, backend?: string): number | string | null {
  const t = raw.trim();
  if (field === "reasoning_effort") return validateOverride(field, t);
  if (t === "") return null;
  return validateOverride(field, Number(t.replace(",", ".")), backend);
}

export function buildRequestSection(opts: RequestSectionOptions): void {
  const st = opts.strings;
  const sectionOpts: Parameters<typeof collapsibleSection>[1] = {
    title: st.title, defaultCollapsed: true, key: "request", storage: opts.collapsedStorage ?? memoryStorage,
  };
  const body = collapsibleSection(opts.containerEl, sectionOpts);
  const state = opts.state();
  const settings = opts.settings();
  const key = famKey(state.family);
  // Das Modell, das auf den Draht geht (ein Alias des Managers ist hier schon aufgelöst): seine Zeile in der Stufentabelle von code-kit gilt, und mit ihm klemmt `resolveRequestParams`
  // die gespeicherte Stufe, damit der Abschnitt zeigt, was `LlmConnection` sendet (0.73.0).
  const model = state.sentModel || state.model;
  const modelPart = { ...(model !== "" ? { model } : {}), ...(opts.stream !== undefined ? { stream: opts.stream } : {}), ...(state.profile ? { profile: state.profile } : {}) };
  const thinkingContext = { ...(model !== "" ? { model } : {}), ...(state.profile ? { profile: state.profile } : {}) };

  // Speichern: ein Fehler wird zur Notice und färbt den Status-Indikator (entsteht erst weiter unten).
  const ui: { status?: StatusParts } = {};
  const failed = (): void => {
    const msg = st.saveFailed ?? SAVE_FAILED_FALLBACK;
    new Notice(msg);
    if (ui.status) paintStatus(ui.status, "error", msg);
  };
  const persist = (next: RequestSettings, then?: () => void): void => {
    void opts.save(next).then(then, failed);
  };

  // 1. Kopf
  new Setting(body)
    .setName(st.head(state.family ?? state.displayFamily ?? "—", state.familySource, state.backend, state.backendSource))
    .setDesc(state.family ? "" : st.unknownFamily);
  // 2. JIT-Warnung und Alias
  if (state.backend === "lmstudio" && state.defaultModel && state.sentModel !== state.defaultModel) {
    body.createDiv({ cls: "okit-request-warning mod-warning", text: st.jitWarning(state.sentModel, state.defaultModel) });
  }
  if (state.sentModel !== state.model) body.createDiv({ cls: "okit-request-note", text: st.sentAs(state.sentModel) });
  // 2a. Laufzeitwarnung: das gesendete Modell ist nicht geladen, andere sind — die Anfrage verdrängt dann eines (JIT). Unbekannt (`null`) und
  // „nichts geladen“ warnen nicht: im ersten Fall wüsste die Zeile nichts, im zweiten wird nichts verdrängt.
  if (state.backend === "lmstudio" && opts.loadedModels !== undefined && st.jitRuntimeWarning !== undefined && state.sentModel !== "") {
    // Ein leerer Platzhalter hält die Stelle im Abschnitt; die Zeile entsteht erst, wenn die Antwort da ist (ein leeres Div hat keine Höhe).
    const slot = body.createDiv({ cls: "okit-request-jit-slot" });
    const text = st.jitRuntimeWarning;
    void opts.loadedModels().then((loaded) => {
      if (loaded === null || loaded.length === 0 || isModelLoaded(loaded, state.sentModel)) return;
      slot.createDiv({ cls: "okit-request-warning mod-warning", text: text(state.sentModel, [...new Set(loaded.map((l) => l.model))]) });
    }, () => { /* unbekannt: keine Warnung */ });
  }

  // 2b. Backend oder Familie unbekannt (neuerer Manager als diese Tabelle): ehrlich zeigen, was daraus wurde.
  const firstMode = opts.modes[0];
  if (firstMode !== undefined && st.unrecognised) {
    const probe = resolveRequestParams({ family: state.family, mode: firstMode, backend: state.backend, thinking: thinkingFor(settings, firstMode, thinkingContext), ...modelPart });
    if (probe.unrecognised) body.createDiv({ cls: "okit-request-warning mod-warning", text: st.unrecognised(probe.unrecognised) });
  }

  // 3. Je Modus
  for (const mode of opts.modes) {
    new Setting(body).setName(st.modeHeading(mode)).setHeading();
    const ov = settings.overrides[mode]?.[key] ?? {};
    const level = thinkingFor(settings, mode, thinkingContext);
    const resolved = resolveRequestParams({
      family: state.family, mode, backend: state.backend, thinking: level, ...modelPart,
      ...(opts.maxTokens(mode) !== undefined ? { maxTokens: opts.maxTokens(mode) } : {}),
      overrides: ov,
    });
    // Eine Größe, ein Feld: Wo es die Denkstufe gibt, steht `reasoning_effort` nur noch da, wenn eine eigene Überschreibung sie ersetzt
    // (gespeicherte Werte wirken weiter und bleiben zurücksetzbar).
    const offered = thinkingLevels(state.family, state.backend, model);
    for (const row of resolved.explain) {
      const own = ov[row.field];
      const isEffort = row.field === "reasoning_effort";
      if (isEffort && own === undefined && offered.levels.length > 0) continue;
      const e = explainEmpty(row, state.backend);
      // Gesperrt ist, was das Backend oder die unbekannte Familie nicht nimmt; ein bloß leeres Feld lässt sich füllen.
      const notSent = e.state.startsWith("not-sent") && e.state !== "not-sent-no-value" && own === undefined;
      let desc = st.fieldDesc(e);
      if (notSent && e.state !== "not-sent-unknown-family" && st.fieldLocked !== undefined) desc += ` ${st.fieldLocked}`;
      if (isEffort && offered.levels.length > 0 && st.effortReplacesLevel !== undefined) desc += ` ${st.effortReplacesLevel}`;
      const s = new Setting(body).setName(st.fieldName(e.field, state.backend)).setDesc(desc);
      s.addText((t) => {
        t.inputEl.dataset.field = e.field;
        t.setPlaceholder(e.value !== undefined ? String(e.value) : "");
        t.setValue(own !== undefined ? String(own) : "");
        t.setDisabled(notSent);
        if (own !== undefined) t.inputEl.addClass("okit-request-own");
        t.inputEl.addEventListener("blur", () => {
          const raw = t.getValue();
          if (raw.trim() === "") return;
          const v = parseInput(e.field, raw, state.backend);
          if (v === null) { t.inputEl.addClass("is-invalid"); return; }
          const next = clone(opts.settings());
          ((next.overrides[mode] ??= {})[key] ??= {})[e.field] = v;
          persist(next, () => opts.rerender());
        });
      });
      if (own !== undefined) {
        s.addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(st.reset).onClick(() => {
          const next = clone(opts.settings());
          dropOverride(next, mode, key, e.field);
          persist(next, () => opts.rerender());
        }));
      }
    }
    // Denkstufe je Modus: die Stufen des Modells (`thinkingLevels`), die gespeicherte durch `resolveThinkingLevel` darauf gebracht (nie still überschrieben, gespeichert wird bei einer Wahl).
    // Ohne Stufen (Haiku 4.5, Claude über Open WebUI) gibt es keine Zeile: sie zeigte etwas, das nie gesendet wird.
    if (offered.levels.length > 0) {
      const effort = resolved.explain.find((r) => r.field === "reasoning_effort");
      const levelSetting = new Setting(body).setName(st.thinkingLevel);
      // Kommt die Stufe aus dem Profil (keine eigene Wahl für dieses Modell), sagt die Zeile es; dahinter, was gesendet wird.
      const fromProfile = profileThinking(state.profile, mode);
      const desc: string[] = [];
      if (fromProfile !== undefined && level === fromProfile && state.profile && st.levelFromProfile) desc.push(st.levelFromProfile(state.profile.name));
      if (effort && st.thinkingLevelDesc) desc.push(st.thinkingLevelDesc(effort, state.backend, ov.reasoning_effort !== undefined));
      if (desc.length > 0) levelSetting.setDesc(desc.join(" "));
      levelSetting.addDropdown((d) => {
        for (const l of offered.levels) d.addOption(l, st.level(l));
        d.setValue(resolveThinkingLevel(level, state.family, state.backend, model)).onChange((v) => {
          // Der Handler klont vorher: `withThinkingLevel` teilt `overrides` und was es nicht ändert mit dem Eingang, und das Ergebnis geht in `save`.
          const next = withThinkingLevel(clone(opts.settings()), mode, v as ThinkingLevel, thinkingContext);
          // Wer eine Stufe wählt, will sie: ein eigener Denkaufwand dieses Modus und dieser Familie würde sie still ersetzen.
          dropOverride(next, mode, key, "reasoning_effort");
          persist(next, () => opts.rerender());
        });
      });
    }
    // Ruhende Überschreibungen
    for (const fam of [...FAMILY_IDS, "unknown"] as FamilyKey[]) {
      if (fam === key) continue;
      const other = settings.overrides[mode]?.[fam];
      if (!other || Object.keys(other).length === 0) continue;
      new Setting(body).setDesc(st.dormant(fam)).addExtraButton((b) => b.setIcon("trash-2").setTooltip(st.deleteDormant).onClick(() => {
        const next = clone(opts.settings());
        delete next.overrides[mode]![fam];
        if (Object.keys(next.overrides[mode] ?? {}).length === 0) delete next.overrides[mode];
        persist(next, () => opts.rerender());
      }));
    }
  }

  // 4. Stufenwahl im Chat
  // Seit 0.76.0 folgt die Zeile allein der Option des Plugins: ein gespeichertes `levelPickerInChat: true` hält sie nicht mehr am Leben (ein Plugin mit Modellzeile meldet die Stufenwahl nie an, die Zeile ist dort wirkungslos).
  if (opts.levelPicker === true) {
    new Setting(body).setName(st.levelPicker).setDesc(st.levelPickerDesc).addToggle((t) =>
      t.setValue(settings.levelPickerInChat).onChange((v) => {
        const next = clone(opts.settings());
        next.levelPickerInChat = v;
        persist(next);
      }));
  }

  // 5. Letzte Anfrage
  const last = opts.session.lastRequest();
  const lastSetting = new Setting(body).setName(st.lastRequest);
  if (!last) {
    lastSetting.setDesc(st.lastRequestNone);
  } else {
    const json = JSON.stringify(last.params, null, 2);
    body.createEl("pre", { cls: "okit-request-last", text: json });
    lastSetting.addExtraButton((b) => b.setIcon("copy").setTooltip(st.copy).onClick(() => {
      void copyToClipboard(json, { copiedMessage: st.copied });
    }));
  }

  // 6. Abweichungen (Status-Indikator, UI-STANDARD §8)
  const devs = opts.session.deviations();
  // Seit 0.76.0 über den Baustein `status-indicator` (DOM: Wurzel, Symbol, Text, aria-label). Die Farben des ganzen Zeilentextes bleiben in REQUEST_SECTION_CSS, ein Konsument kopiert deshalb nichts Neues.
  const status = buildStatus(body, "okit-request-status");
  ui.status = status;
  paintStatus(status, devs.length === 0 ? "ok" : "warning", devs.length === 0 ? st.deviationsOk : st.deviationsWarn(devs.length));
  for (const d of devs) {
    const line = body.createDiv({ cls: "okit-request-deviation", text: st.deviation(d.kind, d.count, d.detail) });
    if (d.kind === "family-detected" && opts.openManager !== undefined && st.setFamily !== undefined) {
      const open = opts.openManager;
      line.createEl("button", { cls: "okit-request-deviation-action", text: st.setFamily, attr: { type: "button" } })
        .addEventListener("click", () => { open(); });
    }
  }

  // 7. Platz für den Systemprompt (Phase 2)
  if (opts.promptSlot) opts.promptSlot(body.createDiv({ cls: "okit-request-prompt" }));
}

export const REQUEST_SECTION_CSS = `
.okit-request-warning { color: var(--text-warning); margin: var(--size-4-2) 0; }
.okit-request-note { color: var(--text-muted); font-size: var(--font-ui-small); }
.okit-request-own { border-color: var(--interactive-accent); }
.okit-request-last { font-size: var(--font-ui-smaller); background: var(--background-secondary); padding: var(--size-4-2); border-radius: var(--radius-s); white-space: pre-wrap; }
.okit-request-status { display: flex; gap: var(--size-4-2); align-items: center; margin-top: var(--size-4-2); }
.okit-request-status.is-ok { color: var(--text-success); }
.okit-request-status.is-warning { color: var(--text-warning); }
.okit-request-status.is-error { color: var(--text-error); }
.okit-request-deviation-action { margin-inline-start: var(--size-4-2); }
.okit-request-deviation { color: var(--text-muted); font-size: var(--font-ui-small); padding-left: var(--size-4-6); }
`;
