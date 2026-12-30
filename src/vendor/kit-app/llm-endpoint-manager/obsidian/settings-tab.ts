// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungen, deklarativ: `getSettingDefinitions()` gibt die Seite der Kit-Übersicht (`settings-overview`) zurück, Hilfe-Zeile zuerst (UI-STANDARD § 8), die Überschriften sind die festen Bereichsnamen des Kits.
// Zuordnung: Endpunkte, Modelle und API-Tokens → Verbindung (alles, was den Zugang zu den Servern ausmacht); „Plugins, die diese Endpunkte nutzen“ (Protokoll der letzten Aufrufer, rein lesend) → Erweitert (Diagnose).
// Vier Zeilen liegen unter der Schwelle von 20: eine Seite mit zwei Abschnitten, keine Unterseiten. Alle Zeilen sind `render`-Hatches; jede Änderung ihres Zustands zeichnet über `refreshUi()` (`refreshSettingsTab`) neu.
import { App, Notice, PluginSettingTab, Setting, type ButtonComponent, type Plugin, type SettingDefinitionItem } from "obsidian";
import type { EndpointManagerController } from "./controller";
import { createViewKeeper } from "../../../kit-obsidian/keep-view";
import { getLang, t } from "../../../kit/i18n";
import { confirmAction } from "../../../kit-obsidian/confirm";
import { promptText } from "../../../kit-obsidian/prompt-text";
import { collapsibleSection } from "../../../kit-obsidian/collapsible";
import { applyNumberSetting } from "../../../kit-obsidian/number-setting";
import { resolveLlmConnectionStrings } from "../../../kit-obsidian/llm-connection-strings";
import { PROFILE_SAMPLING_FIELDS, type AssignedModelProfile } from "../../../kit/model-profiles";
import { refreshSettingsTab, settingBodyHost } from "../../../kit-obsidian/settings_walker";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { buildEndpointList, type EndpointListStrings, type EndpointSecretHook } from "../../../kit-obsidian/endpoint-list";
import { createModelListCache, type ModelListCache } from "../../../kit/model-list-cache";
import { endpointStatusText, endpointWarningText } from "../../../kit-obsidian/endpoint-status-text";
import { authHeaders, EndpointInsecureError, needsInsecureHttpOptIn, type EndpointRole } from "../../../kit/endpoint_config";
import { normalizeEndpoint } from "../../../kit/endpoint";
import { BACKEND_IDS, BACKENDS, FAMILIES, FAMILY_IDS, MODE_IDS, MODEL_FAMILIES, THINKING_LEVELS, rangeFor, type BackendId, type FamilyId, type ThinkingLevel, resolveRequestParams } from "../../../kit/sampling-profiles";
import { probeBaseUrl, probeEndpoint, type ModelKind } from "../../../kit/capabilities";
import { embeddingVerdict, modelKindAskable } from "../core/embedding-check";
import { CAPABILITIES, PROVIDERS, DEFAULT_SHORTCUT_NAME, DEFAULT_SHORTCUT_TIMEOUT_MS, labelFromUrl, newId, withProvider, type ManagedEndpoint, type Provider } from "../core/model";
import { modelRows, setModelMeta, type ModelRow } from "../core/model-rows";
import { PRESETS, capabilitiesForProvider } from "../core/provider";
import { firstActiveUrl, materialize, standsInBlocked } from "../core/reachability";
import { dropStaleInsecureOptIn, dropStalePresetBackend, hasPresetBackend } from "../core/list-ops";
import { capabilityFetch, loadModelContext, loadModelKind } from "./http";
import type { ModelContext } from "../../../kit/model-context";

/** Anzeigename eines Presets in der gewählten Sprache: der Kit-Editor reicht nur `{label, url}` durch, die
 *  Übersetzung hängt deshalb am kanonischen `label` (Marken ohne `labelKey` bleiben stehen). */
/** Tooltip der Vorlage: „X hinzufügen“, bei Vorlagen mit Zusammenhang (Claude) mit dem einen Satz dahinter. */
export function presetTooltip(p: { label: string }): string {
  const hint = PRESETS.find((x) => x.label === p.label)?.hintKey;
  return hint ? `${t("ep.preset", presetText(p))} ${t(hint)}` : t("ep.preset", presetText(p));
}

export function presetText(p: { label: string }): string {
  const key = PRESETS.find((x) => x.label === p.label)?.labelKey;
  return key ? t(key) : p.label;
}

export class LlmEndpointManagerSettingTab extends PluginSettingTab {
  private modelLists: ModelListCache = createModelListCache();
  /** Modelltyp je (URL, Anbieter, Modell) für den Hinweis unter `embedding`. Eine Antwort „Chat" oder „Embedding" gilt, bis der Tab schließt;
   *  „unbekannt" nur kurz, damit ein später gestarteter Server nicht für die ganze Sitzung als ungeprüft stehen bleibt. */
  private embeddingKinds = new Map<string, { kind: ModelKind; at: number }>();
  private embeddingAsking = new Set<string>();
  /** Kontextlänge je (URL, Modell): die Zeile zeichnet sich bei jeder Änderung neu, ohne Zwischenspeicher
   *  ginge jedes Mal eine Anfrage an den Server. „Modelle neu laden" leert den Eintrag der URL. */
  private contextCache = new Map<string, Promise<ModelContext | null>>();
  /** Probe-Ergebnisse der Zeilen im aktuellen Render (normalisierte URL → erreichbar) und die laufenden
   *  Proben. Daraus bestimmt `active()` die Zeile, die `resolve("chat")` gerade bekäme. */
  private ownSaves = 0;
  private unsubscribeChanged: (() => void) | null = null;
  /** Hält Scrollstand und Feld über jedes Neuzeichnen (Kit `keep-view`); die Endpunkt-Liste ist eine einzige Einstellung. */
  private view = createViewKeeper(() => this.containerEl, ".okit-ep-row, .okit-collapsible-body > .setting-item");
  /** Abbau der Zahlenfelder der Profile: übernimmt eine getippte Zahl, die noch kein `change` gemeldet hat. */
  private openNumbers: (() => void)[] = [];
  private rowReach = new Map<string, boolean>();
  private rowProbes = new Map<string, Promise<unknown>>();
  /** Welche Profil-Abschnitte offen sind: nur für diese Sitzung, damit ein Neuzeichnen sie nicht zuklappt. */
  private profileCollapsed = new Map<string, boolean>();

  constructor(app: App, owner: Plugin, readonly ctl: EndpointManagerController) {
    super(app, owner);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  /** Die Zeilen nach Bereichen (feste Namen und Texte aus dem Kit): Endpunkte, Modelle und Tokens gehören zur Verbindung, das Aufrufer-Protokoll ist Diagnose und steht unter Erweitert. */
  private areas(): SettingsArea[] {
    return [
      { kind: "connection", items: [
        { name: t("set.endpoints"), desc: t("set.endpointsDesc"), render: (s: Setting) => { this.renderEndpoints(s); } },
        { name: t("models.heading"), render: (s: Setting) => { this.renderModelsAndBackend(s); } },
        { name: t("profiles.heading"), desc: t("profiles.desc"), render: (s: Setting) => { this.renderProfiles(s); return () => { this.flushNumbers(); }; } },
        { name: t("set.groupKeychain"), render: (s: Setting) => { this.renderKeychainStatus(s); } },
      ] },
      { kind: "advanced", items: [
        { name: t("set.groupConsumers"), desc: t("set.consumersDesc"), render: (s: Setting) => { this.renderConsumers(s); } },
      ] },
    ];
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: "llm-endpoint-manager" }, areas: this.areas(), lang: getLang() });
  }

  private flushNumbers(): void {
    for (const commit of this.openNumbers.splice(0)) commit();
  }

  hide(): void {
    this.flushNumbers();
    this.stopWatching();
    this.contextCache.clear();
    this.embeddingKinds.clear();
    this.modelLists.clear();   // Kit-Vertrag: sonst bleibt „nicht erreichbar" für die Sitzung stehen
  }

  /** Neu zeichnen, ohne dass der Nutzer die Stelle verliert: Scrollposition und das Feld, in dem er war, bleiben. */
  private refreshUi(): void {
    this.view.redraw(() => { refreshSettingsTab(this); });
  }

  private endpointStrings(): EndpointListStrings {
    return {
      addPlaceholder: t("ep.addPlaceholder"), apiKeyPlaceholder: t("ep.apiKeyPlaceholder"), modelPlaceholder: t("ep.modelPlaceholder"),
      ariaUrl: t("ep.ariaUrl"), ariaAdd: t("ep.ariaAdd"),
      ariaApiKey: (url) => t("ep.ariaApiKey", url), ariaModel: (url) => t("ep.ariaModel", url),
      modelHint: (key) => (key === "unreachable" ? t("ep.hint.unreachable") : key === "no-list" ? t("ep.hint.noList") : ""),
      savedSuffix: t("ep.saved"), refreshModels: t("ep.refreshModels"), moveToFront: t("ep.moveToFront"),
      remove: t("ep.remove"), thirdParty: t("ep.thirdParty"), probing: t("ep.probing"),
      statusTooltip: (status) => endpointStatusText(status.kind, { lang: getLang(), ...(status.raw !== undefined ? { raw: status.raw } : {}) }),
      role: (role: EndpointRole) => role.kind === "active" ? t("ep.role.active")
        : role.kind === "standby" ? t("ep.role.standby", String(role.position))
        : role.kind === "unreachable" ? t("ep.role.unreachable") : t("ep.role.skippedModel"),
      warnings: (ws) => ws.map((w) => endpointWarningText(w.rule, { lang: getLang(), fallback: w.message })).join(" · "),
      presetTooltip: (p) => presetTooltip(p), presetLabel: (p) => presetText(p),
      emptyModel: t("ep.emptyModel"),
      contextText: (c) => c.loadedContextLength !== undefined && c.maxContextLength !== undefined
        ? t("ep.context.loaded", c.loadedContextLength.toLocaleString(getLang()), c.maxContextLength.toLocaleString(getLang()))
        : c.loadedContextLength !== undefined ? t("ep.context.loadedOnly", c.loadedContextLength.toLocaleString(getLang()))
        : t("ep.context.max", (c.maxContextLength ?? 0).toLocaleString(getLang())),
      checkConnection: t("ep.checkConnection"), saveFailed: t("ep.saveFailed"),
      secretSaved: t("ep.secretSaved"), secretChange: t("ep.secretChange"), secretClear: t("ep.secretClear"), secretUnavailable: t("ep.secretUnavailable"),
      secretHeld: t("ep.secretHeld"), secretHeldDesc: (server) => t("ep.secretHeldDesc", server), secretAllowHere: t("ep.secretAllowHere"),
      secretMissing: t("ep.secretMissing"), secretMissingDesc: t("ep.secretMissingDesc"),
    };
  }

  private secretHook(): EndpointSecretHook<ManagedEndpoint> {
    return {
      available: this.ctl.keychain,
      has: (cfg) => cfg.secretId !== undefined && this.ctl.secrets.has(cfg.secretId),
      set: (cfg, _i, value) => this.own(() => this.ctl.setSecret(cfg, value)),
      clear: (cfg) => this.own(() => this.ctl.clearSecret(cfg)),
      heldFor: (cfg) => this.ctl.heldFor(cfg),
      // Als eigene Änderung: Die Zeile zeichnet sich selbst neu, der ganze Tab muss es nicht.
      allowHere: (cfg) => { void this.own(() => { this.ctl.allowTokenHere(cfg); return Promise.resolve(); }); },
    };
  }

  /** Einträge, die der Kit-Editor neu anlegt (Adder, Preset), sind nackte `{url}` — hier bekommen
   *  sie id, Label, Provider und Fähigkeiten. Presets liefern Provider/Fähigkeiten mit. */
  private complete(eps: ManagedEndpoint[]): ManagedEndpoint[] {
    return eps.map((e) => {
      if (e.id) return e;
      const preset = PRESETS.find((p) => normalizeEndpoint(p.url) === normalizeEndpoint(e.url));
      const out: ManagedEndpoint = { ...e, id: newId(), label: e.label || (preset?.transport && presetText(preset)) || labelFromUrl(e.url) || (preset && presetText(preset)) || t("row.newEndpoint"), provider: preset?.provider ?? "openai",
        capabilities: preset ? [...preset.capabilities] : ["chat"], enabled: true };
      if (preset?.transport) out.transport = preset.transport;
      if (preset?.backend) out.backend = preset.backend;
      if (preset?.neverFallback) out.neverFallback = true;
      if (preset?.shortcut) out.shortcut = { ...preset.shortcut };
      if (preset?.models) out.models = preset.models.map((m) => ({ ...m }));
      return out;
    });
  }

  /** Client einer Zeile. Die Probe wartet auf die Proben aller Zeilen darüber und hält ihr Ergebnis fest:
   *  Erst dann weiß `active()`, ob eine frühere Zeile den Platz schon belegt (sonst markierte die schnellere
   *  Zeile weiter unten sich selbst, bevor die erste geantwortet hat). */
  private rowClient(cfg: ManagedEndpoint): ReturnType<EndpointManagerController["clientOf"]> {
    const base = this.ctl.clientOf(cfg);
    const key = normalizeEndpoint(cfg.url);
    return {
      ...base,
      probe: () => {
        const eps = this.ctl.settings.endpoints;
        const idx = eps.findIndex((e) => e.id === cfg.id);
        const earlier = (idx < 0 ? [] : eps.slice(0, idx)).flatMap((e) => this.rowProbes.get(normalizeEndpoint(e.url)) ?? []);
        const run = Promise.allSettled(earlier).then(() => base.probe()).then((status) => { this.rowReach.set(key, status.reachable); return status; });
        this.rowProbes.set(key, run.catch(() => undefined));
        return run;
      },
    };
  }

  /** Die Liste des Kit-Editors wird übernommen; entfernte Einträge gehen über denselben Weg wie
   *  `plugin.removeEndpoint` (`forgetEndpoint`: Token und Zwischenspeicher), die Liste kennt den Schlüsselbund nicht. */
  private applyEndpointList(eps: ManagedEndpoint[]): void {
    const kept = new Set(eps.map((e) => e.id));
    for (const old of this.ctl.settings.endpoints) {
      if (old.id && !kept.has(old.id)) this.ctl.forgetEndpoint(old);
    }
    const before = this.ctl.settings.endpoints;
    this.ctl.settings.endpoints = dropStalePresetBackend(before, dropStaleInsecureOptIn(before, this.complete(eps)));
  }

  /** Eigene Speicherung dieses Tabs: `saveSettings` meldet „changed“ synchron, der Tab soll darauf nicht
   *  neu zeichnen (er hat die Änderung selbst gemacht, ein Neuzeichnen risse das Eingabefeld weg). */
  private async own<T>(fn: () => Promise<T>): Promise<T> {
    this.ownSaves++;
    try { return await fn(); } finally { this.ownSaves--; }
  }

  /** Ein Nachbarplugin importiert Endpunkte, während der Tab offen ist: die Liste zieht nach. */
  private watchChanges(): void {
    // Nur einmal je Sichtbarkeit abonnieren: das Neuzeichnen ruft diese Methode wieder, und ein Abo, das beim
    // Melden ein neues Abo anlegt, wird von der Listener-Menge des Managers im selben Durchlauf erneut gerufen
    // (Endlosschleife, gemessen im Smoke: Renderer 108 % CPU, Runtime.evaluate läuft in den Timeout).
    if (this.unsubscribeChanged) return;
    this.unsubscribeChanged = this.ctl.api.on("changed", () => { if (this.ownSaves === 0) this.refreshUi(); });
  }

  private stopWatching(): void {
    this.unsubscribeChanged?.();
    this.unsubscribeChanged = null;
  }

  private renderEndpoints(setting: Setting): void {
    this.rowReach.clear(); this.rowProbes.clear();
    this.watchChanges();
    // Obsidian zeichnet den Tab selbst aus `getSettingDefinitions()` (`update()` liest sie neu); Code, der bei jedem Zeichnen laufen muss, gehört
    // deshalb in diesen Render-Haken. Der Container des Tabs überlebt jedes Neuzeichnen.
    this.view.watch();
    const listHost = settingBodyHost(setting);
    buildEndpointList<ManagedEndpoint>({
      containerEl: listHost,
      label: t("set.endpoints"), desc: t("set.endpointsDesc"), placeholder: "http://localhost:1234",
      strings: this.endpointStrings(), cache: this.modelLists,
      get: () => this.ctl.settings.endpoints,
      set: (eps) => { this.applyEndpointList(eps); },
      active: () => firstActiveUrl(this.ctl.settings.endpoints, "chat", (u) => this.rowReach.get(u), this.ctl.token),
      clientFor: (cfg) => this.rowClient(cfg),
      save: () => this.own(() => this.ctl.saveSettings()),
      reconnect: () => { this.ctl.handle.reachability.clear(); return Promise.resolve(); },
      rerender: () => { this.refreshUi(); },
      presets: PRESETS.map((p) => ({ label: p.label, url: p.url })),
      // Die Apple-Zeile hat kein HTTP-Ziel (`apple-shortcuts://on-device`): die Prüfung auf http(s) gilt dort nicht.
      checksUrl: (cfg) => cfg.transport !== "shortcuts",
      secret: this.secretHook(),
      modelContext: {
        load: (cfg) => {
          const key = `${normalizeEndpoint(cfg.url)}\n${cfg.model?.trim() ?? ""}`;
          let hit = this.contextCache.get(key);
          if (!hit) { hit = loadModelContext(this.ctl.withToken(cfg), cfg.provider ?? "openai"); this.contextCache.set(key, hit); }
          return hit;
        },
        invalidate: (cfg) => {
          const prefix = `${normalizeEndpoint(cfg.url)}\n`;
          for (const k of [...this.contextCache.keys()]) if (k.startsWith(prefix)) this.contextCache.delete(k);
        },
      },
      extraRow: (host, cfg) => { this.renderExtra(host, cfg); },
    });
    // Die Knopfreihe der Vorlagen („LM Studio“ … „Check connections“) ist die LETZTE Zeile, die der Kit-Editor anlegt, und trägt keine
    // eigene Klasse; mit der Claude-Vorlage reicht das schmale Fenster nicht mehr für eine Reihe (der letzte Knopf war abgeschnitten).
    // Die Klasse erlaubt den Umbruch in styles.css.
    (listHost.lastElementChild as HTMLElement | null)?.classList.add("lem-presets");
  }

  private renderExtra(host: HTMLElement, cfg: ManagedEndpoint): void {
    const save = async (mutate: (e: ManagedEndpoint) => void): Promise<void> => {
      const target = this.ctl.settings.endpoints.find((e) => e.id === cfg.id);
      if (!target) return;
      mutate(target);
      this.ctl.handle.invalidateUrl(target.url);
      await this.own(() => this.ctl.saveSettings());
    };
    new Setting(host).setName(t("row.label")).addText((tx) => {
      tx.setValue(cfg.label);
      tx.inputEl.setAttribute("aria-label", t("row.label"));
      tx.inputEl.addEventListener("blur", () => { void save((e) => { e.label = tx.getValue().trim() || labelFromUrl(e.url) || t("row.newEndpoint"); }); });
    });
    new Setting(host).setName(t("row.provider")).addDropdown((d) => {
      for (const p of PROVIDERS) d.addOption(p, t(`row.provider.${p}`));
      d.setValue(cfg.provider);
      d.selectEl.setAttribute("aria-label", t("row.provider"));
      // Protokollwechsel ändert den Probe-Pfad, nicht die (normalisierte) URL — der Modell-Cache
      // ist nach Schlüssel indiziert, muss also hier gezielt invalidiert werden. `save()` invalidiert
      // nur `handle.invalidateUrl` (API-interne Caches, s. Kommentar dort); dieser Cache ist lokal
      // im Settings-Tab und lebt in `this.modelLists`, nicht im Handle.
      d.onChange((v) => { this.modelLists.invalidate(normalizeEndpoint(cfg.url)); void save((e) => { if (v !== e.provider && hasPresetBackend(e)) delete e.backend; withProvider(e, v as Provider); e.capabilities = capabilitiesForProvider(e.capabilities, v as Provider); }).then(() => this.refreshUi()); });
    });
    const caps = new Setting(host).setName(t("row.capabilities")).setDesc(t("row.capabilitiesDesc"));
    // Eigene Klasse statt `:has(.lem-cap)` in styles.css (Store-Befund „Avoid :has“, 0.2.3).
    caps.settingEl.addClass("lem-cap-row");
    for (const c of CAPABILITIES) {
      // Toggle und Beschriftung als eine Einheit, damit ein schmales Fenster sie nicht trennt
      // (das Label rutschte sonst als Einzelzeile unter den Toggle, s. Screenshot 2026-09-25).
      const unit = caps.controlEl.createDiv({ cls: "lem-cap" });
      caps.addToggle((tg) => {
        tg.setValue(cfg.capabilities.includes(c)).setTooltip(t(`cap.${c}`));
        tg.toggleEl.setAttribute("aria-label", t(`cap.${c}`));
        tg.onChange((on) => { void save((e) => {
          e.capabilities = on ? [...new Set([...e.capabilities, c])] : e.capabilities.filter((x) => x !== c);
        }).then(() => { this.syncCapWarning(host, cfg.id); this.syncEmbeddingNote(host, cfg.id); this.syncFallbackNotes(); }); });
      });
      const toggleEl = caps.controlEl.lastElementChild;
      if (toggleEl && toggleEl !== unit) unit.appendChild(toggleEl);
      unit.createSpan({ cls: "lem-cap-label", text: t(`cap.${c}`) });
    }
    new Setting(host).setName(t("row.enabled")).addToggle((tg) => {
      tg.setValue(cfg.enabled);
      tg.toggleEl.setAttribute("aria-label", t("row.enabled"));
      tg.onChange((on) => { void save((e) => { e.enabled = on; }); });
    });
    new Setting(host).setName(t("row.neverFallback")).setDesc(t("row.neverFallbackDesc")).addToggle((tg) => {
      tg.setValue(cfg.neverFallback === true);
      tg.toggleEl.setAttribute("aria-label", t("row.neverFallback"));
      tg.onChange((on) => { void save((e) => { if (on) e.neverFallback = true; else delete e.neverFallback; }).then(() => this.syncFallbackNotes()); });
    });
    host.createDiv({ cls: "lem-row-note lem-row-fallback" }).setAttribute("data-for", cfg.id);
    // Nur wo ein Schlüssel gesendet würde und die Adresse ungesichert zu einem fremden Rechner geht (http, nicht diese Maschine).
    if (cfg.secretId && cfg.provider !== "apple-shortcuts" && needsInsecureHttpOptIn(cfg.url)) {
      new Setting(host).setName(t("row.insecure")).setDesc(t("row.insecureDesc")).addToggle((tg) => {
        tg.setValue(cfg.allowInsecureHttp === true);
        tg.toggleEl.setAttribute("aria-label", t("row.insecure"));
        tg.onChange((on) => { void save((e) => { if (on) e.allowInsecureHttp = true; else delete e.allowInsecureHttp; }); });
      });
      if (cfg.allowInsecureHttp !== true) host.createDiv({ cls: "lem-row-warn", text: t("row.insecureBlocked") });
    }
    if (cfg.provider === "apple-shortcuts") this.renderAppleShortcut(host, cfg, save);
    if (cfg.provider === "anthropic") host.createDiv({ cls: "lem-row-note", text: t("ep.anthropicDesc") });
    const warn = host.createDiv({ cls: "lem-row-warn" });
    warn.setAttribute("data-for", cfg.id);
    this.syncCapWarning(host, cfg.id);
    this.syncFallbackNote(host, cfg.id);
    const embed = host.createDiv({ cls: "lem-row-embed" });
    embed.setAttribute("data-for", cfg.id);
    this.syncEmbeddingNote(host, cfg.id);
  }

  /** Kurzbefehl-Name, Timeout und der Probelauf-Knopf (Spec § Baustein 2) — Johannes' iPhone-
   *  Abnahme-Vehikel für den LLM-Weg. Nur für `provider === "apple-shortcuts"` gerendert; die
   *  URL-/Token-Zeile des Kit-Editors bleibt sichtbar, ist für diesen Provider aber bedeutungslos
   *  (kein HTTP-Ziel) — die Notiz weist das aus, statt es stillschweigend stehen zu lassen. */
  private renderAppleShortcut(host: HTMLElement, cfg: ManagedEndpoint, save: (mutate: (e: ManagedEndpoint) => void) => Promise<void>): void {
    host.createDiv({ cls: "lem-row-note", text: t("ep.appleDesc") });
    new Setting(host).setName(t("ep.appleShortcutName")).setDesc(t("ep.appleShortcutNameDesc")).addText((tx) => {
      tx.setValue(cfg.shortcut?.name ?? DEFAULT_SHORTCUT_NAME);
      tx.inputEl.setAttribute("aria-label", t("ep.appleShortcutName"));
      tx.inputEl.addEventListener("blur", () => {
        const name = tx.getValue().trim() || DEFAULT_SHORTCUT_NAME;
        void save((e) => { e.shortcut = { name, timeoutMs: e.shortcut?.timeoutMs ?? DEFAULT_SHORTCUT_TIMEOUT_MS }; });
      });
    });
    new Setting(host).setName(t("ep.appleTimeout")).addText((tx) => {
      tx.setValue(String(Math.round((cfg.shortcut?.timeoutMs ?? DEFAULT_SHORTCUT_TIMEOUT_MS) / 1000)));
      tx.inputEl.type = "number";
      tx.inputEl.setAttribute("aria-label", t("ep.appleTimeout"));
      tx.inputEl.addEventListener("blur", () => {
        const seconds = Number(tx.getValue());
        const timeoutMs = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : DEFAULT_SHORTCUT_TIMEOUT_MS;
        void save((e) => { e.shortcut = { name: e.shortcut?.name ?? DEFAULT_SHORTCUT_NAME, timeoutMs }; });
      });
    });
    new Setting(host).setName(t("ep.appleProbe")).setDesc(t("ep.appleProbeDesc")).addButton((btn) => {
      btn.setButtonText(t("ep.appleProbe"));
      btn.buttonEl.setAttribute("aria-label", t("ep.appleProbe"));
      btn.onClick(() => { void this.runAppleProbe(cfg, btn); });
    });
  }

  private async runAppleProbe(cfg: ManagedEndpoint, btn: ButtonComponent): Promise<void> {
    const shortcut = cfg.shortcut ?? { name: DEFAULT_SHORTCUT_NAME, timeoutMs: DEFAULT_SHORTCUT_TIMEOUT_MS };
    btn.setDisabled(true);
    btn.setButtonText(t("ep.appleProbeRunning"));
    try {
      const r = await this.ctl.shortcutsBridge.run({ shortcut: shortcut.name, input: t("ep.appleProbePrompt"), timeoutMs: shortcut.timeoutMs });
      if (r.ok) new Notice(t("ep.appleProbeOk", r.result.slice(0, 200)), 10000);
      else new Notice(t("ep.appleProbeFailed", r.reason, r.message), 10000);
    } finally {
      btn.setDisabled(false);
      btn.setButtonText(t("ep.appleProbe"));
    }
  }

  private syncCapWarning(host: HTMLElement, id: string): void {
    const e = this.ctl.settings.endpoints.find((x) => x.id === id);
    // querySelectorAll statt querySelector + Klasse-only-Selektor: der Obsidian-Mock
    // (tests/vendor/kit/obsidian-mock.ts) kennt weder ersteres noch ein Attribut-Selektor-Suffix
    // an einer Klasse — Filterung nach data-for deshalb hier in JS, nicht im Selektor.
    const warn = Array.from(host.querySelectorAll<HTMLElement>(".lem-row-warn")).find((w) => w.getAttribute("data-for") === id);
    if (!warn) return;
    const imageChat = e !== undefined && (e.provider === "a1111" || e.provider === "comfy") && e.capabilities.includes("chat");
    warn.setText(e && e.capabilities.length === 0 ? t("row.noCapability") : imageChat ? t("row.imageChat") : "");
  }

  /** Unter einem gesperrten Endpunkt steht, ob er trotzdem noch von selbst benutzt wird (er ist für eine Fähigkeit der erste) — sonst hielte man den Haken
   *  für ein Verbot. */
  private syncFallbackNote(host: HTMLElement, id: string): void {
    const note = Array.from(host.querySelectorAll<HTMLElement>(".lem-row-fallback")).find((w) => w.getAttribute("data-for") === id);
    if (!note) return;
    const eps = this.ctl.settings.endpoints;
    const index = eps.findIndex((x) => x.id === id);
    const e = eps[index];
    if (!e || e.neverFallback !== true) { note.setText(""); return; }
    const still = e.capabilities.filter((c) => !standsInBlocked(eps, index, c));
    note.setText(still.length > 0 ? t("row.fallbackStillUsed", still.map((c) => t(`cap.${c}`)).join(", ")) : t("row.fallbackNever"));
  }

  /** Ob ein Endpunkt der erste ist, hängt an den Zeilen darüber: nach einer Änderung an einer Zeile alle Hinweise neu. */
  private syncFallbackNotes(): void {
    for (const e of this.ctl.settings.endpoints) this.syncFallbackNote(this.containerEl, e.id);
  }

  /** Hinweis unter den Fähigkeiten, wenn `embedding` an einem Modell hängt, das der Server als Chat-Modell nennt (rot), oder wenn sich
   *  das nicht prüfen lässt (gelb). Der Modelltyp kommt vom Server (Kit `fetchModelKind`), nie aus dem Namen; die Antwort holt der Tab
   *  im Hintergrund und zeichnet nur diese Zeile nach. */
  private syncEmbeddingNote(host: HTMLElement, id: string): void {
    const note = Array.from(host.querySelectorAll<HTMLElement>(".lem-row-embed")).find((w) => w.getAttribute("data-for") === id);
    if (!note) return;
    const show = (text: string, level: "" | "is-mismatch" | "is-unverified"): void => {
      note.setText(text);
      note.removeClass("is-mismatch");
      note.removeClass("is-unverified");
      if (level) note.addClass(level);
    };
    const e = this.ctl.settings.endpoints.find((x) => x.id === id);
    if (!e || embeddingVerdict(e, "unknown") === "none") { show("", ""); return; }
    if (!modelKindAskable(e)) { show(t("row.embeddingNoModel"), "is-unverified"); return; }
    const key = `${normalizeEndpoint(e.url)}|${e.provider}|${e.model ?? ""}`;
    const known = this.embeddingKinds.get(key);
    if (known && (known.kind !== "unknown" || Date.now() - known.at < 60_000)) {
      const verdict = embeddingVerdict(e, known.kind);
      if (verdict === "mismatch") show(t("row.embeddingOnChat", e.model ?? ""), "is-mismatch");
      else if (verdict === "unverified") show(t("row.embeddingUnverified", e.model ?? ""), "is-unverified");
      else show("", "");
      return;
    }
    show("", "");
    if (this.embeddingAsking.has(key)) return;
    this.embeddingAsking.add(key);
    const m = materialize(e, this.ctl.token);
    const ask: Promise<ModelKind> = "error" in m ? Promise.resolve("unknown") : loadModelKind(m.config, e.provider).catch((): ModelKind => "unknown");
    void ask.then((kind) => {
      this.embeddingAsking.delete(key);
      this.embeddingKinds.set(key, { kind, at: Date.now() });
      if (note.isConnected !== false) this.syncEmbeddingNote(host, id);
    });
  }

  /** Modelltabelle (Familie, Alias) und Backend je Endpunkt — bewusst NICHT in `renderExtra`
   *  (dort zählt der Kit-Editor die Fähigkeiten-/Protokoll-Zeilen; eine zusätzliche Dropdown
   *  dort verschöbe deren Form). Eigene Gruppe, ein Block je Endpunkt. */
  private renderModelsAndBackend(setting: Setting): void {
    const host = settingBodyHost(setting);
    for (const ep of this.ctl.settings.endpoints) {
      new Setting(host).setName(ep.label).setHeading().setClass("lem-model-head");
      // apple-shortcuts hat weder eine Sampling-Familie (FamilyId ist an code-kits
      // Request-Tuning-Vertrag gekoppelt, den dieser Provider nicht bedient — keine
      // Sampling-Parameter, kein HTTP-Backend) noch eine per HTTP erkennbare Backend-Software.
      // Statt der beiden Blöcke: die Modellzeile mit Anzeige-Familie aus den Kit-Daten, darunter
      // der Grenzen-Text (Kontext, Streaming, Tools) als Ergänzung.
      if (ep.provider === "apple-shortcuts") { this.renderAppleModels(host, ep); continue; }
      this.renderModels(host, ep);
      this.renderBackend(host, ep);
    }
  }

  private renderAppleModels(host: HTMLElement, ep: ManagedEndpoint): void {
    for (const row of modelRows([], ep.models)) {
      const setting = new Setting(host).setName(row.id);
      if (row.displayFamily) setting.setDesc(MODEL_FAMILIES[row.displayFamily].label);
    }
    host.createDiv({ cls: "lem-row-note", text: t("ep.appleModelDesc") });
  }

  private renderModels(host: HTMLElement, cfg: ManagedEndpoint): void {
    const listHost = host.createDiv({ cls: "lem-models-list" });
    const draw = (listed: string[]): void => {
      listHost.empty();
      const current = this.ctl.settings.endpoints.find((e) => e.id === cfg.id) ?? cfg;
      for (const row of modelRows(listed, current.models)) this.renderModelRow(listHost, current, row);
    };
    draw([]);
    void this.ctl.api.models(cfg.id).then((r) => { if (Array.isArray(r)) draw(r); });
  }

  /** Profile: je Profil ein aufklappbarer Block mit seinen Werten (leer = Vorgabe der Familie oder Aufgabe), darunter „Neues Profil“. Zugewiesen wird an der Modellzeile. */
  private renderProfiles(setting: Setting): void {
    const host = settingBodyHost(setting);
    const profiles = this.ctl.settings.profiles;
    if (profiles.length === 0) host.createDiv({ cls: "lem-row-note", text: t("profiles.none") });
    for (const profile of profiles) this.renderProfile(host, profile);
    new Setting(host).addButton((btn) => {
      btn.setButtonText(t("profiles.new"));
      btn.onClick(() => { void this.newProfile(); });
    });
  }

  private async newProfile(): Promise<void> {
    const name = await promptText(this.app, { title: t("profiles.newTitle"), okLabel: t("profiles.create"), cancelLabel: t("profiles.cancel") });
    if (name === null || name.trim() === "") return;
    const id = await this.own(() => this.ctl.createProfile(name));
    this.profileCollapsed.set(id, false);
    this.refreshUi();
  }

  private profileName(p: Pick<AssignedModelProfile, "name">): string {
    return p.name || t("profiles.unnamed");
  }

  private renderProfile(host: HTMLElement, profile: AssignedModelProfile): void {
    const storage = {
      getCollapsed: (key: string) => this.profileCollapsed.get(key),
      setCollapsed: (key: string, collapsed: boolean) => { this.profileCollapsed.set(key, collapsed); },
    };
    const count = profile.models.length;
    const title = count === 1 ? t("profiles.titleOne", this.profileName(profile)) : t("profiles.titleMany", this.profileName(profile), String(count));
    const body = collapsibleSection(host, { title, key: profile.id, storage });
    const save = (mutate: (p: AssignedModelProfile) => void): Promise<void> => this.own(() => this.ctl.updateProfile(profile.id, mutate));
    const texts = resolveLlmConnectionStrings({ lang: getLang() === "de" ? "de" : "en" }).request;

    new Setting(body).setName(t("profiles.name")).addText((tx) => {
      tx.setValue(profile.name);
      tx.inputEl.setAttribute("aria-label", t("profiles.name"));
      tx.inputEl.addEventListener("blur", () => {
        const name = tx.getValue().trim();
        if (name === profile.name) return;
        void save((p) => { p.name = name; }).then(() => this.refreshUi());
      });
    });
    body.createDiv({ cls: "lem-row-note", text: t("profiles.emptyHint") });
    for (const ep of this.ctl.settings.endpoints) {
      if (!profile.models.some((id) => id === ep.model || ep.models?.some((m) => m.id === id))) continue;
      const unsent = this.unsentLabels(profile, ep.backend, null);
      // Ohne Backend proben manche Plugins selbst und senden den Wert doch: dann nicht behaupten, er gehe nie hinaus.
      if (unsent.length > 0) body.createDiv({ cls: "lem-row-note", text: t(ep.backend ? "profiles.unsent" : "profiles.unsentAuto", ep.label, unsent.join(", ")) });
    }
    for (const field of PROFILE_SAMPLING_FIELDS) {
      const range = rangeFor(field);
      this.openNumbers.push(applyNumberSetting(new Setting(body), {
        name: t(`profiles.${field}`), value: () => this.ctl.settings.profiles.find((p) => p.id === profile.id)?.[field],
        min: range.min, max: range.max, integer: range.int,
        onChange: (v) => save((p) => { p[field] = v; }),
        onClear: () => save((p) => { delete p[field]; }),
      }));
    }
    new Setting(body).setName(t("profiles.thinking")).setDesc(t("profiles.thinkingDesc")).addDropdown((d) => {
      d.addOption("", t("profiles.thinkingDefault"));
      for (const level of THINKING_LEVELS) d.addOption(level, texts.level(level));
      d.selectEl.setAttribute("aria-label", t("profiles.thinking"));
      d.setValue(profile.thinking ?? "");
      d.onChange((v) => { void save((p) => { if (v) p.thinking = v as ThinkingLevel; else delete p.thinking; }); });
    });
    for (const field of ["contextWindow", "maxTokens"] as const) {
      this.openNumbers.push(applyNumberSetting(new Setting(body), {
        name: t(`profiles.${field}`), desc: t(`profiles.${field}Desc`), value: () => this.ctl.settings.profiles.find((p) => p.id === profile.id)?.[field],
        min: 1, integer: true,
        onChange: (v) => save((p) => { p[field] = v; }),
        onClear: () => save((p) => { delete p[field]; }),
      }));
    }
    const byMode = collapsibleSection(body, { title: t("profiles.byMode"), key: `${profile.id}:modes`, storage });
    const range = rangeFor("temperature");
    for (const mode of MODE_IDS) {
      this.openNumbers.push(applyNumberSetting(new Setting(byMode), {
        name: texts.modeHeading(mode), value: () => this.ctl.settings.profiles.find((p) => p.id === profile.id)?.temperatureByMode?.[mode],
        min: range.min, max: range.max,
        onChange: (v) => save((p) => { p.temperatureByMode = { ...p.temperatureByMode, [mode]: v }; }),
        onClear: () => save((p) => {
          const { [mode]: _gone, ...rest } = p.temperatureByMode ?? {};
          if (Object.keys(rest).length > 0) p.temperatureByMode = rest; else delete p.temperatureByMode;
        }),
      }));
    }
    new Setting(body).setName(t("profiles.models")).setDesc(count > 0 ? profile.models.join(", ") : t("profiles.modelsNone")).addButton((btn) => {
      btn.setButtonText(t("profiles.delete"));
      btn.onClick(() => { void this.deleteProfile(profile.id); });
    });
  }

  private async deleteProfile(id: string): Promise<void> {
    const profile = this.ctl.settings.profiles.find((p) => p.id === id);
    if (!profile) return;
    const ok = await confirmAction(this.app, {
      title: t("profiles.deleteTitle"), message: t("profiles.deleteMessage", this.profileName(profile), String(profile.models.length)),
      confirmLabel: t("profiles.deleteConfirm"), cancelLabel: t("profiles.cancel"),
    });
    if (!ok) return;
    await this.own(() => this.ctl.deleteProfile(id));
    this.refreshUi();
  }

  /** Namen der im Profil gesetzten Werte, die an diesen Endpunkt nicht hinausgehen; die Auskunft gibt der Auflöser der Anfrage selbst. */
  private unsentLabels(profile: AssignedModelProfile, backend: BackendId | undefined, family: FamilyId | null): string[] {
    const { explain } = resolveRequestParams({ family, mode: "agent", backend: backend ?? "unknown", thinking: "off", profile });
    return PROFILE_SAMPLING_FIELDS.filter((f) => {
      const set = profile[f] !== undefined || (f === "temperature" && Object.keys(profile.temperatureByMode ?? {}).length > 0);
      const state = explain.find((row) => row.field === f)?.state;
      return set && (state === "not-sent-unsupported" || state === "not-sent-ignored");
    }).map((f) => t(`profiles.${f}`));
  }

  private renderModelRow(host: HTMLElement, cfg: ManagedEndpoint, row: ModelRow): void {
    const save = async (patch: { family?: FamilyId | null; aliasOf?: string | null; visionChoice?: "yes" | "no" | null }): Promise<void> => {
      const target = this.ctl.settings.endpoints.find((e) => e.id === cfg.id);
      if (!target) return;
      const updated = setModelMeta(target, row.id, patch);
      if (updated.models) target.models = updated.models; else delete target.models;
      await this.own(() => this.ctl.saveSettings());
    };
    const setting = new Setting(host).setName(row.id);
    const assigned = this.ctl.settings.profiles.find((p) => p.models.includes(row.id));
    const unsent = assigned ? this.unsentLabels(assigned, cfg.backend, row.family ?? row.suggested ?? null) : [];
    if (unsent.length > 0) setting.setDesc(t(cfg.backend ? "models.profileUnsent" : "models.profileUnsentAuto", unsent.join(", ")));
    setting.addDropdown((d) => {
      d.addOption("", row.suggested ? t("models.familySuggested", FAMILIES[row.suggested].label) : t("models.familyAuto"));
      for (const f of FAMILY_IDS) d.addOption(f, FAMILIES[f].label);
      d.selectEl.setAttribute("aria-label", t("models.family"));
      d.setValue(row.family ?? "");
      d.onChange((v) => { void save({ family: v ? (v as FamilyId) : null }); });
    });
    if (this.ctl.settings.profiles.length > 0) {
      setting.addDropdown((d) => {
        d.addOption("", t("models.profileNone"));
        for (const p of this.ctl.settings.profiles) d.addOption(p.id, this.profileName(p));
        d.selectEl.setAttribute("aria-label", t("models.profile"));
        d.setValue(this.ctl.settings.profiles.find((p) => p.models.includes(row.id))?.id ?? "");
        // Die Zuordnung gilt für den Modellnamen über alle Endpunkte: neu zeichnen, damit Zähler und gleichnamige Zeilen nachziehen.
        d.onChange((v) => { void this.own(() => this.ctl.assignProfile(row.id, v || null)).then(() => this.refreshUi()); });
      });
    }
    setting.addDropdown((d) => {
      d.addOption("", t("models.visionAuto"));
      d.addOption("yes", t("models.visionYes"));
      d.addOption("no", t("models.visionNo"));
      d.selectEl.setAttribute("aria-label", t("models.vision"));
      d.setValue(row.visionChoice ?? "");
      d.onChange((v) => { void save({ visionChoice: v === "yes" || v === "no" ? v : null }); });
    });
    setting.addText((tx) => {
      tx.setValue(row.aliasOf ?? "");
      tx.setPlaceholder(t("models.aliasOfPlaceholder"));
      tx.inputEl.setAttribute("aria-label", t("models.aliasOfDesc"));
      tx.inputEl.addEventListener("blur", () => { void save({ aliasOf: tx.getValue().trim() || null }); });
    });
  }

  private renderBackend(host: HTMLElement, cfg: ManagedEndpoint): void {
    new Setting(host).setName(t("backend.name")).setDesc(t("backend.desc")).addDropdown((d) => {
      d.addOption("", t("models.familyAuto"));
      for (const b of BACKEND_IDS) d.addOption(b, BACKENDS[b].label);
      d.selectEl.setAttribute("aria-label", t("backend.name"));
      d.setValue(cfg.backend ?? "");
      d.onChange((v) => { void this.saveBackend(cfg.id, v ? (v as BackendId) : null); });
    }).addButton((btn) => {
      btn.setButtonText(t("backend.detect"));
      btn.onClick(() => { void this.detectBackend(cfg); });
    });
  }

  private async saveBackend(id: string, backend: BackendId | null): Promise<void> {
    const target = this.ctl.settings.endpoints.find((e) => e.id === id);
    if (!target) return;
    if (backend) target.backend = backend; else delete target.backend;
    await this.own(() => this.ctl.saveSettings());
    // Die Hinweise an Modellzeile und Profil hängen am Backend.
    this.refreshUi();
  }

  /** `capabilityFetch` fragt nur `/api/config`, `/api/show`, `/api/v1/models`, `/api/v0/models`
   *  — reine GET/HEAD-artige Lesevorgänge, kein JIT-Load eines Modells (Auftragsregel 12). */
  private async detectBackend(cfg: ManagedEndpoint): Promise<void> {
    let auth: Record<string, string>;
    try { auth = authHeaders(this.ctl.withToken(cfg).apiKey, { url: cfg.url, allowInsecureHttp: cfg.allowInsecureHttp }); } catch (e) {
      if (!(e instanceof EndpointInsecureError)) throw e;
      new Notice(t("backend.unknown"));
      return;
    }
    const r = await probeEndpoint((req) => capabilityFetch({ ...req, headers: { ...auth, ...req.headers } }), probeBaseUrl(cfg.url), cfg.model ?? "");
    if (r.backend === "unknown") { new Notice(t("backend.unknown")); return; }
    new Notice(t("backend.detected", BACKENDS[r.backend].label));
    await this.saveBackend(cfg.id, r.backend);
  }

  /** Schlüsselbund-Status als sichtbarer Text — bewusst als render-Hatch mit eigenem DOM-Knoten
   *  (statt nur `setDesc`): eine reine Deklaration ohne Zusatz-DOM trägt in der Obsidian-API
   *  ihren Text zwar sichtbar, ist aber für diesen Consumer nicht von einer Setting-Beschreibung
   *  zu unterscheiden, sobald mehrere Status-Zeilen (Endpunkte, Konsumenten) danebenstehen. */
  private renderKeychainStatus(setting: Setting): void {
    const host = settingBodyHost(setting);
    host.createDiv({ cls: "lem-keychain-status", text: this.ctl.keychain ? t("set.keychainOk") : t("set.keychainMissing") });
    this.renderOrphans(host);
  }

  /** Verwaiste Schlüsselbund-Einträge: nur zählen und auf Knopfdruck (mit Bestätigung) entfernen,
   *  nie automatisch (Entscheidung Johannes 2026-10-15). Ohne Treffer keine Zeile. */
  private renderOrphans(host: HTMLElement): void {
    const count = this.ctl.orphanSecrets().length;
    if (count === 0) return;
    new Setting(host)
      .setName(count === 1 ? t("set.orphansOne") : t("set.orphansMany", String(count)))
      .setDesc(t("set.orphansDesc"))
      .addButton((b) => b.setButtonText(t("set.orphansClean")).onClick(async () => {
        const n = this.ctl.orphanSecrets().length;
        if (n === 0) { this.refreshUi(); return; }
        const ok = await confirmAction(this.app, {
          title: t("set.orphansConfirmTitle"), message: t("set.orphansConfirm", String(n)),
          confirmLabel: t("set.orphansDelete"), cancelLabel: t("set.orphansCancel"),
        });
        if (!ok) return;
        new Notice(t("notice.orphansCleaned", String(this.ctl.cleanOrphanSecrets())));
        this.refreshUi();
      }));
  }

  private renderConsumers(setting: Setting): void {
    const host = settingBodyHost(setting);
    const records = this.ctl.handle.callers();
    if (records.length === 0) { host.createDiv({ cls: "lem-consumers-empty", text: t("set.consumersEmpty") }); return; }
    for (const r of [...records].reverse()) {
      const when = new Date(r.at).toLocaleTimeString();
      new Setting(host).setName(t("set.consumerRow", r.caller, r.capability ? t(`cap.${r.capability}`) : "—")).setDesc(when);
    }
  }
}
