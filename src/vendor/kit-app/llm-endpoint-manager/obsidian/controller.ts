// vendored from obsidian-kit@0.172.0, src/apps/llm-endpoint-manager/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Notice, type App, type Plugin } from "obsidian";
import { t } from "../../../kit/i18n";
import { MemorySecretStore, type SecretStore } from "../../../kit/secrets";
import { obsidianSecretStore, secretStorageAvailable } from "../../../kit-obsidian/secrets";
import { keyServers, type KeyServers } from "../../../kit-obsidian/key-servers";
import { createShortcutsBridge, type ShortcutsBridge } from "../../../kit-obsidian/shortcuts-bridge";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { createManagerApi, type ManagerApiHandle } from "../core/api";
import { blockedAutomatic, newlyBlockedAutomatic, type BlockedAuto } from "../core/reachability";
import { LLM_ENDPOINT_MANAGER_PLUGIN_ID, type ManagerApi } from "../core/api-types";
import { orphanSecretIds } from "../core/list-ops";
import { configuredModelNames, loadSettings, newId, secretIdOf, toPersisted, type ManagedEndpoint, type ManagerSettings } from "../core/model";
import { readModelProfiles } from "../../../kit/model-profile-list";
import { assignModelProfile, type AssignedModelProfile } from "../../../kit/model-profiles";
import { isRecord } from "../../../kit/is-record";
import { createDeviceStore, type DeviceValue } from "../../../kit-obsidian/device-store";
import { planMoveToFront } from "../core/cli-view";
import { dropEmbeddingOnChatModels } from "../core/embedding-check";
import { materialize, type TokenLookup } from "../core/reachability";
import { registerLlmEndpointManagerCli } from "./cli";
import { PROBE_TIMEOUT_MS, clientFor, listModels, loadLmStudioModelKind, probeReachable } from "./http";
import { LlmEndpointManagerSettingTab } from "./settings-tab";

/** Das Plugin-Objekt trägt die öffentliche Schnittstelle als Eigenschaft `api`. */
export type ApiHostPlugin = Plugin & { api?: ManagerApi };

/** Eine vorhandene Datei ohne den Schlüssel `profiles`: geschrieben von einer Fassung, die ihn nicht kennt. */
function lostProfiles(raw: unknown): boolean {
  return isRecord(raw) && !Array.isArray(raw.profiles);
}

/** Zustand und Abläufe des Managers; `mountLlmEndpointManager` legt ihn an, die Plugin-Klasse im Repo ruft nur das. */
export class EndpointManagerController {
  settings: ManagerSettings = { version: 1, endpoints: [], profiles: [] };
  secrets: SecretStore = new MemorySecretStore();
  /** Für welche Server die Token auf diesem Gerät gelten (gesetzt beim Laden). */
  private keyServers!: KeyServers;
  keychain = false;
  handle!: ManagerApiHandle;
  api!: ManagerApi;
  shortcutsBridge!: ShortcutsBridge;
  /** Ergebnis der Anmeldung am Obsidian-CLI (`available: false` auf einer App ohne die API). */
  cli!: CliRegistration;

  private settingTab: LlmEndpointManagerSettingTab | null = null;
  private profileBackup!: DeviceValue<AssignedModelProfile[]>;
  /** Kennt dieses Gerät die Profile? Erst dann schreibt es den Schlüssel: ein Gerät, das von einer älteren Fassung kommt, hat weder
   *  Schlüssel noch Kopie, und sein leeres `profiles` gälte auf den anderen als „alle gelöscht“. */
  private profilesKnown = false;

  constructor(readonly plugin: ApiHostPlugin) {}

  get app(): App { return this.plugin.app; }

  /** Aufrufort: `mountLlmEndpointManager` (in `onload`). */
  async load(): Promise<void> {
    // Kopie der Profile auf diesem Gerät (nie synchronisiert): eine ältere Fassung des Managers kennt `profiles` nicht und lässt sie beim Speichern weg.
    this.profileBackup = createDeviceStore(this.app, LLM_ENDPOINT_MANAGER_PLUGIN_ID).value<AssignedModelProfile[]>("profiles", {
      fallback: [],
      parse: (raw) => (Array.isArray(raw) ? readModelProfiles(raw) : undefined),
      store: (profiles) => profiles,
    });
    const raw: unknown = await this.plugin.loadData();
    const dropped: string[] = [];
    this.settings = loadSettings(raw, newId, (what) => { dropped.push(what); });
    if (dropped.length > 0) new Notice(t("notice.profileValuesDropped", dropped.join(", ")), 20000);
    const restore = lostProfiles(raw) ? this.profileBackup.get() : [];
    // Der Stand der Datei ist die Kopie, sonst bringt eine ältere Fassung beim nächsten Schreiben Gelöschtes zurück oder nimmt alles mit.
    if (isRecord(raw) && !lostProfiles(raw)) {
      this.profilesKnown = true;
      this.profileBackup.set(this.settings.profiles);
    }
    // Konvention der Brücke (Spec § Baustein 1): `<plugin-id>-shortcut`, einmal je Plugin
    // registriert — der Probelauf-Knopf im Settings-Tab ist der einzige Aufrufer.
    this.shortcutsBridge = createShortcutsBridge(this.plugin, { protocolAction: `${LLM_ENDPOINT_MANAGER_PLUGIN_ID}-shortcut` });
    this.keychain = secretStorageAvailable(this.app);
    this.secrets = this.keychain ? obsidianSecretStore(this.app) : new MemorySecretStore();
    this.keyServers = keyServers(this.app, LLM_ENDPOINT_MANAGER_PLUGIN_ID);
    // Vor jeder Änderung an einer Adresse: Vorhandene Token gelten für die Server, die jetzt dastehen.
    this.adoptKeyServers();
    this.handle = createManagerApi({
      settings: () => this.settings,
      replaceSettings: async (next) => { this.settings = next; await this.saveSettings(); },
      secrets: this.secrets,
      mayUse: (sid, url) => this.keyServers.heldFor({ url, secretId: sid }) === null,
      secretEntered: (sid, url) => { this.keyServers.entered(sid, url); },
      probe: (m, provider) => probeReachable(m.config, provider),
      listModels: (m, provider) => listModels(m.config, provider, PROBE_TIMEOUT_MS, configuredModelNames(m.ep)),
      now: () => Date.now(),
      mint: newId,
      blockedNowAutomatic: (entries) => { this.tellBlocked(entries); },
    });
    // Sofort setzen: sobald das Plugin-Objekt in app.plugins.plugins auftaucht, soll `api` da sein.
    // Sofort auch am Plugin-Objekt: Nachbar-Plugins lesen `app.plugins.plugins["llm-endpoint-manager"].api`.
    this.api = this.handle.api;
    this.plugin.api = this.api;
    if (restore.length > 0) await this.restoreProfiles(restore);
    this.settingTab = new LlmEndpointManagerSettingTab(this.app, this.plugin, this);
    this.plugin.addSettingTab(this.settingTab);
    this.cli = registerLlmEndpointManagerCli(this.plugin, this);
    // Bestand bereinigen, ohne den Start zu halten: erst wenn das Layout steht, dann im Hintergrund.
    this.app.workspace.onLayoutReady(() => { void this.dropEmbeddingOnChatModels(); });
  }

  /** Einmal je Bestand (Marke `migrations.embeddingOnChatModels` in data.json): `embedding` an einer LM-Studio-Zeile, deren Modell der Server
   *  ausdrücklich als Chat-Modell nennt, ausschalten und es sagen (Welle 33, Altlast des LM-Studio-Presets). Mit Marke läuft nichts mehr:
   *  wer `embedding` danach bewusst wieder anhakt, behält es; der Editor-Hinweis bleibt. Die Marke kommt erst, wenn jede gefragte Zeile
   *  geantwortet hat (ein schlafender LM Studio beim ersten Start heißt „noch nicht gelaufen"). Greift nur zu, wenn die Zeile bei der
   *  Rückkehr der Antwort noch dasselbe Modell trägt. */
  private async dropEmbeddingOnChatModels(): Promise<void> {
    if (this.settings.migrations?.embeddingOnChatModels) return;
    const { token } = this;
    const r = await dropEmbeddingOnChatModels(this.settings.endpoints, (ep) => {
      const m = materialize(ep, token);
      return "error" in m ? Promise.resolve("unknown") : loadLmStudioModelKind(m.config, ep.provider);
    });
    const before = blockedAutomatic(this.settings.endpoints, token);
    const done: string[] = [];
    for (const after of r.endpoints) {
      const live = this.settings.endpoints.find((e) => e.id === after.id);
      if (!live || live.model !== after.model || !live.capabilities.includes("embedding") || after.capabilities.includes("embedding")) continue;
      live.capabilities = live.capabilities.filter((c) => c !== "embedding");
      this.handle.invalidateUrl(live.url);
      done.push(live.label);
    }
    if (!r.complete && done.length === 0) return;
    if (r.complete) this.settings.migrations = { ...this.settings.migrations, embeddingOnChatModels: true };
    await this.saveSettings();
    if (done.length > 0) new Notice(t("notice.embeddingDropped", done.join(", ")), 20000);
    this.tellBlocked(newlyBlockedAutomatic(before, blockedAutomatic(this.settings.endpoints, token)));
  }

  /** Ein gesperrter Eintrag, der durch eine nicht selbst vorgenommene Änderung jetzt von selbst benutzt wird. */
  private tellBlocked(entries: BlockedAuto[]): void {
    for (const e of entries) new Notice(t("notice.blockedNowAutomatic", e.label, t(`cap.${e.capability}`)), 20000);
  }

  /** Vorhandene Token gelten für die Server, die jetzt dastehen. Auch eine Zeile, der ein anderes Gerät die Kennung genommen hat, zählt mit dem Token, das hier unter ihrer `id` liegt. */
  private adoptKeyServers(): void {
    this.keyServers.adopt(this.settings.endpoints.map((e) => {
      if (e.secretId) return e;
      const sid = secretIdOf(e.id);
      return this.secrets.has(sid) ? { url: e.url, secretId: sid } : e;
    }));
  }

  /** `data.json` wurde von außen geschrieben (Kit `external-settings` liest, sonst überschreibt der nächste Speichervorgang die fremde Änderung,
   *  gemessen 2026-12-13, Obsidian 1.15.1). Eine Datei ohne Endpunktliste ändert nichts; gleicher Inhalt meldet nichts, sonst zeichnete der Tab mitten in einer Eingabe neu. */
  reloadSettings(raw: Record<string, unknown>): void {
    if (!Array.isArray(raw.endpoints)) return;
    const before = this.settings;
    const next = loadSettings(raw);
    // Ohne den Schlüssel `profiles` hat eine ältere Fassung geschrieben: die Profile bleiben und werden zurückgeschrieben.
    const restore = lostProfiles(raw) && before.profiles.length > 0;
    if (restore) next.profiles = before.profiles;
    // Die Marke einer einmaligen Bereinigung geht nie verloren (sonst liefe sie beim nächsten Start erneut).
    if (before.migrations) next.migrations = { ...before.migrations, ...next.migrations };
    if (!lostProfiles(raw)) this.profilesKnown = true;
    // Beide Seiten durch denselben Leser, damit die Reihenfolge der Schlüssel nicht als Änderung zählt.
    if (JSON.stringify(loadSettings(toPersisted(before))) === JSON.stringify(next)) {
      if (restore) void this.restoreProfiles(before.profiles);
      return;
    }
    this.settings = next;
    // Eine Zeile, die erst jetzt ankommt, bekommt ihren Vermerk sofort; vorhandene Vermerke ändert das nicht.
    this.adoptKeyServers();
    for (const e of [...before.endpoints, ...next.endpoints]) this.handle.invalidateUrl(e.url);
    if (restore) void this.restoreProfiles(next.profiles);
    else {
      if (this.profilesKnown) this.profileBackup.set(next.profiles);
      this.handle.notifyChanged();
    }
    this.settingTab?.update();
  }

  /** Der EINZIGE Weg nach data.json — über toPersisted, nie mit apiKey. */
  async saveSettings(): Promise<void> {
    this.settings = toPersisted(this.settings);
    if (this.settings.profiles.length > 0) this.profilesKnown = true;
    const { profiles, ...rest } = this.settings;
    await this.plugin.saveData(this.profilesKnown ? this.settings : rest);
    if (this.profilesKnown) this.profileBackup.set(profiles);
    this.handle.notifyChanged();
  }

  private async restoreProfiles(profiles: AssignedModelProfile[]): Promise<void> {
    this.settings.profiles = profiles;
    await this.saveSettings();
    new Notice(t("notice.profilesRestored"), 20000);
  }

  /** Ein neues, leeres Profil; Rückgabe ist seine `id`. */
  async createProfile(name: string): Promise<string> {
    const id = newId();
    this.settings.profiles.push({ id, name: name.trim(), models: [] });
    await this.saveSettings();
    return id;
  }

  /** Ändert ein Profil am gespeicherten Stand; ein inzwischen gelöschtes ändert nichts. */
  async updateProfile(id: string, mutate: (p: AssignedModelProfile) => void): Promise<void> {
    const target = this.settings.profiles.find((p) => p.id === id);
    if (!target) return;
    mutate(target);
    await this.saveSettings();
  }

  async deleteProfile(id: string): Promise<void> {
    this.settings.profiles = this.settings.profiles.filter((p) => p.id !== id);
    await this.saveSettings();
  }

  /** `null`: dem Modell ist kein Profil zugewiesen (es gelten die Vorgaben der Familie). */
  async assignProfile(model: string, id: string | null): Promise<void> {
    this.settings.profiles = assignModelProfile(this.settings.profiles, model, id);
    await this.saveSettings();
  }

  async setSecret(ep: ManagedEndpoint, value: string): Promise<void> {
    const sid = secretIdOf(ep.id);
    try {
      this.secrets.set(sid, value);
    } catch {
      new Notice(t("notice.secretFailed"), 8000);
      throw new Error("secret-not-persisted");
    }
    this.keyServers.entered(sid, ep.url);
    const target = this.settings.endpoints.find((e) => e.id === ep.id);
    if (target) target.secretId = sid;
    this.handle.invalidateUrl(ep.url);
    await this.saveSettings();
  }

  /** Der gespeicherte Endpunkt trägt nie ein `apiKey` (`toPersisted`); die Zeilen-Prüfung und die
   *  Modell-Liste brauchen es aber, sonst antwortet ein Bearer-geschützter Server mit 401 und
   *  die Zeile meldet „nicht erreichbar", obwohl der Token stimmt. Bewusst nicht `materialize()`:
   *  das verwirft deaktivierte Einträge und Einträge ohne Token, die Zeile soll sie trotzdem prüfen. */
  withToken(cfg: ManagedEndpoint): ManagedEndpoint {
    const token = cfg.secretId ? this.token(cfg.secretId, cfg.url) : null;
    return token ? { ...cfg, apiKey: token } : cfg;
  }

  /** Das Token für eine Adresse; `null`, wenn es fehlt oder hier für einen anderen Server eingegeben wurde. Jede Stelle, die ein Token sendet oder weitergibt, liest es hierüber. */
  readonly token: TokenLookup = (sid, url) => (this.keyServers.heldFor({ url, secretId: sid }) === null ? this.secrets.get(sid) : null);

  /** Der Server, für den das Token dieses Eintrags hier liegt, wenn es nicht an seine Adresse geht. */
  heldFor(ep: ManagedEndpoint): string | null {
    return ep.secretId !== undefined && this.secrets.has(ep.secretId) ? this.keyServers.heldFor(ep) : null;
  }

  /** Die Person gibt das vorhandene Token für die Adresse des Eintrags frei. Andere Plugins erfahren davon. */
  allowTokenHere(ep: ManagedEndpoint): void {
    if (ep.secretId === undefined) return;
    this.keyServers.allow(ep.secretId, ep.url);
    this.handle.invalidateUrl(ep.url);
    this.handle.notifyChanged();
  }

  private dropToken(secretId: string): void {
    this.secrets.delete(secretId);
    this.keyServers.forget(secretId);
  }

  /** Prüfung und Modell-Liste einer Zeile, wie der Einstellungs-Tab und `llm-endpoint-manager:check` sie fragen. */
  clientOf(cfg: ManagedEndpoint): ReturnType<typeof clientFor> {
    return clientFor(this.withToken(cfg), cfg.provider ?? "openai", configuredModelNames(cfg));
  }

  /** „Zuerst verwenden“ ohne die Liste des Tabs: speichern, dann die Erreichbarkeit neu fragen lassen (wie der Knopf). `false`, wenn nichts zu tun war. */
  async moveToFront(id: string): Promise<boolean> {
    const plan = planMoveToFront(this.settings.endpoints, id);
    if (!plan || plan.index === 0) return false;
    this.settings.endpoints = plan.next;
    await this.saveSettings();
    this.handle.reachability.clear();
    return true;
  }

  async clearSecret(ep: ManagedEndpoint): Promise<void> {
    const target = this.settings.endpoints.find((e) => e.id === ep.id);
    if (target?.secretId) this.dropToken(target.secretId);
    if (target) delete target.secretId;
    this.handle.invalidateUrl(ep.url);
    await this.saveSettings();
  }

  /** Gemeinsamer Teil jedes Entfernens (UI-Liste und `removeEndpoint`): das Token geht mit, die
   *  Zwischenspeicher der URL werden geleert. Die Liste selbst ändert der Aufrufer. */
  forgetEndpoint(ep: ManagedEndpoint): void {
    if (ep.secretId) this.dropToken(ep.secretId);
    this.handle.invalidateUrl(ep.url);
  }

  /** Schlüsselbund-Einträge dieses Plugins ohne Endpunkt (mit Wert). `listSecrets` gibt es seit 1.11.4 als Teil
   *  der API; per Form geprüft, weil der Fallback-Store (ohne Schlüsselbund) keine Liste führt. */
  orphanSecrets(): string[] {
    if (!this.keychain) return [];
    const storage = (this.app as { secretStorage?: { listSecrets?: () => string[] } }).secretStorage;
    if (typeof storage?.listSecrets !== "function") return [];
    return orphanSecretIds(storage.listSecrets().filter((id) => this.secrets.has(id)), this.settings.endpoints);
  }

  /** Löscht die verwaisten Einträge; nur auf ausdrücklichen Knopfdruck (nie beim Start). */
  cleanOrphanSecrets(): number {
    const ids = this.orphanSecrets();
    for (const id of ids) this.dropToken(id);
    return ids.length;
  }

  async removeEndpoint(id: string): Promise<void> {
    const target = this.settings.endpoints.find((e) => e.id === id);
    if (!target) return;
    this.forgetEndpoint(target);
    this.settings.endpoints = this.settings.endpoints.filter((e) => e.id !== id);
    await this.saveSettings();
  }
}
