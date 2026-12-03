// vendored from obsidian-kit@0.117.0, src/apps/llm-endpoint-manager/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Notice, type App, type Plugin } from "obsidian";
import { t } from "../../../kit/i18n";
import { MemorySecretStore, type SecretStore } from "../../../kit/secrets";
import { obsidianSecretStore, secretStorageAvailable } from "../../../kit-obsidian/secrets";
import { createShortcutsBridge, type ShortcutsBridge } from "../../../kit-obsidian/shortcuts-bridge";
import { createManagerApi, type ManagerApiHandle } from "../core/api";
import { LLM_ENDPOINT_MANAGER_PLUGIN_ID, type ManagerApi } from "../core/api-types";
import { orphanSecretIds } from "../core/list-ops";
import { configuredModelNames, loadSettings, newId, secretIdOf, toPersisted, type ManagedEndpoint, type ManagerSettings } from "../core/model";
import { dropEmbeddingOnChatModels } from "../core/embedding-check";
import { materialize } from "../core/reachability";
import { PROBE_TIMEOUT_MS, listModels, loadLmStudioModelKind, probeReachable } from "./http";
import { LlmEndpointManagerSettingTab } from "./settings-tab";

/** Das Plugin-Objekt trägt die öffentliche Schnittstelle als Eigenschaft `api`. */
export type ApiHostPlugin = Plugin & { api?: ManagerApi };

/** Zustand und Abläufe des Managers; `mountLlmEndpointManager` legt ihn an, die Plugin-Klasse im Repo ruft nur das. */
export class EndpointManagerController {
  settings: ManagerSettings = { version: 1, endpoints: [] };
  secrets: SecretStore = new MemorySecretStore();
  keychain = false;
  handle!: ManagerApiHandle;
  api!: ManagerApi;
  shortcutsBridge!: ShortcutsBridge;

  constructor(readonly plugin: ApiHostPlugin) {}

  get app(): App { return this.plugin.app; }

  /** Aufrufort: `mountLlmEndpointManager` (in `onload`). */
  async load(): Promise<void> {
    this.settings = loadSettings(await this.plugin.loadData());
    // Konvention der Brücke (Spec § Baustein 1): `<plugin-id>-shortcut`, einmal je Plugin
    // registriert — der Probelauf-Knopf im Settings-Tab ist der einzige Aufrufer.
    this.shortcutsBridge = createShortcutsBridge(this.plugin, { protocolAction: `${LLM_ENDPOINT_MANAGER_PLUGIN_ID}-shortcut` });
    this.keychain = secretStorageAvailable(this.app);
    this.secrets = this.keychain ? obsidianSecretStore(this.app) : new MemorySecretStore();
    this.handle = createManagerApi({
      settings: () => this.settings,
      replaceSettings: async (next) => { this.settings = next; await this.saveSettings(); },
      secrets: this.secrets,
      probe: (m, provider) => probeReachable(m.config, provider),
      listModels: (m, provider) => listModels(m.config, provider, PROBE_TIMEOUT_MS, configuredModelNames(m.ep)),
      now: () => Date.now(),
      mint: newId,
    });
    // Sofort setzen: sobald das Plugin-Objekt in app.plugins.plugins auftaucht, soll `api` da sein.
    // Sofort auch am Plugin-Objekt: Nachbar-Plugins lesen `app.plugins.plugins["llm-endpoint-manager"].api`.
    this.api = this.handle.api;
    this.plugin.api = this.api;
    this.plugin.addSettingTab(new LlmEndpointManagerSettingTab(this.app, this.plugin, this));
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
    const token = (sid: string): string | null => this.secrets.get(sid);
    const r = await dropEmbeddingOnChatModels(this.settings.endpoints, (ep) => {
      const m = materialize(ep, token);
      return "error" in m ? Promise.resolve("unknown") : loadLmStudioModelKind(m.config, ep.provider);
    });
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
  }

  /** Der EINZIGE Weg nach data.json — über toPersisted, nie mit apiKey. */
  async saveSettings(): Promise<void> {
    this.settings = toPersisted(this.settings);
    await this.plugin.saveData(this.settings);
    this.handle.notifyChanged();
  }

  async setSecret(ep: ManagedEndpoint, value: string): Promise<void> {
    const sid = secretIdOf(ep.id);
    try {
      this.secrets.set(sid, value);
    } catch {
      new Notice(t("notice.secretFailed"), 8000);
      throw new Error("secret-not-persisted");
    }
    const target = this.settings.endpoints.find((e) => e.id === ep.id);
    if (target) target.secretId = sid;
    this.handle.invalidateUrl(ep.url);
    await this.saveSettings();
  }

  async clearSecret(ep: ManagedEndpoint): Promise<void> {
    const target = this.settings.endpoints.find((e) => e.id === ep.id);
    if (target?.secretId) this.secrets.delete(target.secretId);
    if (target) delete target.secretId;
    this.handle.invalidateUrl(ep.url);
    await this.saveSettings();
  }

  /** Gemeinsamer Teil jedes Entfernens (UI-Liste und `removeEndpoint`): das Token geht mit, die
   *  Zwischenspeicher der URL werden geleert. Die Liste selbst ändert der Aufrufer. */
  forgetEndpoint(ep: ManagedEndpoint): void {
    if (ep.secretId) this.secrets.delete(ep.secretId);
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
    for (const id of ids) this.secrets.delete(id);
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
