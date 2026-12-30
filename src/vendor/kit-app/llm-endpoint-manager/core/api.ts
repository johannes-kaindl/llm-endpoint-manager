// vendored from obsidian-kit@0.173.0, src/apps/llm-endpoint-manager/core/api.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { createSignal } from "../../../kit/typed-emitter";
import { adoptProfileValues, findModelProfile } from "../../../kit/model-profiles";
import { createModelListCache } from "../../../kit/model-list-cache";
import { redactKeys } from "../../../kit/redact";
import { errorMessage } from "../../../kit/error-message";
import type { SecretStore } from "../../../kit/secrets";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import { normalizeEndpoint } from "../../../kit/endpoint";
import { LLM_ENDPOINT_MANAGER_API_VERSION, type ApiEndpoint, type ApiError, type EndpointTransport, type ImportResult, type ManagerApi, type ModelListStatus, type ResolvedEndpoint } from "./api-types";
import { byTransport } from "./list-ops";
import { withVision } from "./model-rows";
import { byCapability, importEndpoints } from "./list-ops";
import { blockedAutomatic, newlyBlockedAutomatic, type BlockedAuto } from "./reachability";
import { toPersisted, type Capability, type ManagedEndpoint, type ManagerSettings, type Provider } from "./model";
import { createReachabilityCache, materializable, materialize, resolveFirst, type Materialized, type ReachabilityCache, type TokenLookup } from "./reachability";

/** Das Kit-Gegenstück (`resolveEndpointSource`, `embedding-connection`) reicht `transports` auch an `materialize` durch; die vendorte
 *  Schnittstellenzeile nennt nur `caller`. */
type MaterializeOpts = { caller?: string; transports?: EndpointTransport[] };

export interface CallerRecord { caller: string; capability?: Capability; at: number }
const CALLER_RING = 50;

export interface ApiDeps {
  /** Meldet dem Nutzer, dass ein gesperrter Eintrag durch eine Änderung jetzt von selbst benutzt wird (`newlyBlockedAutomatic`). */
  blockedNowAutomatic?(entries: BlockedAuto[]): void;
  settings(): ManagerSettings;
  /** Schreibt den neuen Zustand (Import). Der Aufrufer persistiert; die API mutiert nichts still. */
  replaceSettings(next: ManagerSettings): Promise<void>;
  secrets: SecretStore;
  /** Darf das Token unter dieser Kennung an diese Adresse? Ohne Angabe ja. */
  mayUse?(secretId: string, url: string): boolean;
  /** Ein Token wurde für diese Adresse gespeichert. */
  secretEntered?(secretId: string, url: string): void;
  probe(m: Materialized, provider: Provider): Promise<boolean>;
  listModels(m: Materialized, provider: Provider): Promise<string[]>;
  now(): number;
  mint(): string;
}

export interface ManagerApiHandle {
  api: ManagerApi;
  callers(): CallerRecord[];
  notifyChanged(): void;
  reachability: ReachabilityCache;
  /** Bei jeder Mutation eines Eintrags rufen (URL, Token, enabled, Entfernen). */
  invalidateUrl(url: string): void;
}

function toApiEndpoint(e: ManagedEndpoint, hasSecret: (secretId: string, url: string) => boolean): ApiEndpoint {
  const out: ApiEndpoint = {
    id: e.id, label: e.label, url: e.url, provider: e.provider, capabilities: [...e.capabilities],
    enabled: e.enabled, hasSecret: e.secretId !== undefined && hasSecret(e.secretId, e.url),
  };
  if (e.model) out.defaultModel = e.model;
  if (e.backend) out.backend = e.backend;
  if (e.models) out.models = withVision(e.models);
  if (e.transport) out.transport = e.transport;
  if (e.shortcut) out.shortcut = e.shortcut;
  if (e.allowInsecureHttp === true) out.allowInsecureHttp = true;
  if (e.neverFallback === true) out.neverFallback = true;
  return out;
}

/** `message` ist Anzeige, nicht tragend (Vertrag `ApiError`): wer verzweigt, liest `error`. Ein Eintrag, den der Aufrufer wegen seines Transports nicht sehen darf, liest sich wie eine unbekannte ID. */
const notFound = (): ApiError => ({ error: "not-found", message: "no endpoint with this id for this caller" });

function toResolved(m: Materialized): ResolvedEndpoint {
  const out: ResolvedEndpoint = { id: m.ep.id, label: m.ep.label, config: m.config };
  if (m.ep.model) out.defaultModel = m.ep.model;
  if (m.ep.backend) out.backend = m.ep.backend;
  if (m.ep.models) out.models = withVision(m.ep.models);
  if (m.ep.transport) out.transport = m.ep.transport;
  if (m.ep.shortcut) out.shortcut = m.ep.shortcut;
  return out;
}

export function createManagerApi(deps: ApiDeps): ManagerApiHandle {
  const reachability = createReachabilityCache(() => deps.now());
  const models = createModelListCache();
  const changed = createSignal();
  const callers: CallerRecord[] = [];
  const mayUse = (sid: string, url: string): boolean => deps.mayUse?.(sid, url) ?? true;
  const token: TokenLookup = (sid, url) => (mayUse(sid, url) ? deps.secrets.get(sid) : null);
  const hasSecret = (sid: string, url: string): boolean => mayUse(sid, url) && deps.secrets.has(sid);
  const record = (caller: string | undefined, capability?: Capability): void => {
    if (!caller) return;
    callers.push({ caller, capability, at: deps.now() });
    if (callers.length > CALLER_RING) callers.splice(0, callers.length - CALLER_RING);
  };
  const safeProbe = (m: Materialized): Promise<boolean> => deps.probe(m, m.ep.provider).catch(() => false);
  const find = (id: string): ManagedEndpoint | undefined => deps.settings().endpoints.find((e) => e.id === id);
  const notifyChanged = (): void => { changed.emit(); };

  const api: ManagerApi = {
    version: LLM_ENDPOINT_MANAGER_API_VERSION,
    list(filter) { return byTransport(byCapability(deps.settings().endpoints, filter?.capability), filter?.transports).map((e) => toApiEndpoint(e, hasSecret)); },
    get(id) { const e = find(id); return e ? toApiEndpoint(e, hasSecret) : null; },
    async resolve(capability, opts) {
      record(opts?.caller, capability);
      const r = await resolveFirst(deps.settings().endpoints, capability, reachability, safeProbe, token, opts?.transports, opts?.substitute);
      return "error" in r ? r : toResolved(r);
    },
    async materialize(id, opts?: MaterializeOpts) {
      record(opts?.caller);
      const e = find(id);
      // Ein Endpunkt, den der Aufrufer nicht sprechen will (oder dessen Transport er nie angefordert hat), ist für ihn nicht da.
      if (!e || !materializable(e, opts?.transports)) return notFound();
      const m = materialize(e, token);
      return await Promise.resolve("error" in m ? m : toResolved(m));
    },
    async modelList(id, opts) {
      const e = find(id);
      if (!e) return notFound();
      const m = materialize(e, token);
      if ("error" in m) return m;
      const key = normalizeEndpoint(e.url);
      if (opts?.force) { models.invalidate(key); reachability.invalidate(e.url); }
      const r = await models.load(key, {
        listModels: () => deps.listModels(m, e.provider).catch(() => []),
        probe: () => safeProbe(m).then((reachable) => ({ reachable })),
      });
      return { models: [...r.models].sort(), reachable: r.reachable } satisfies ModelListStatus;
    },
    async models(id, opts) {
      const r = await api.modelList(id, opts);
      return "error" in r ? r : r.models;
    },
    async importEndpoints(eps: EndpointConfig[], capability) {
      const before = blockedAutomatic(deps.settings().endpoints, token);
      const out = importEndpoints(deps.settings().endpoints, eps, capability, () => deps.mint(), hasSecret);
      // Auch bei gescheitertem Schlüsselbund melden: die Liste ist dann schon gespeichert.
      const tell = (): void => {
        const fresh = newlyBlockedAutomatic(before, blockedAutomatic(deps.settings().endpoints, token));
        if (fresh.length > 0) deps.blockedNowAutomatic?.(fresh);
      };
      // Reihenfolge bewusst: erst die Settings persistieren (secretId-Zuordnung steht damit fest),
      // DANN die Secrets schreiben — scheitert das Secret-Schreiben, verweist trotzdem kein Eintrag
      // auf ein Token, das nie im Schlüsselbund landete (umgekehrt wäre ein Secret verwaist, wenn
      // replaceSettings scheitert). `obsidianSecretStore.set` wirft absichtlich bei einem Schlüsselbund,
      // der den Wert nicht persistiert; ein Konsument, der laut Vertrag "error" in result statt
      // try/catch prüft, darf das nie als unbehandelte Rejection sehen.
      // Profile und die Marken einmaliger Bereinigungen gehören zum Bestand und überleben den Import (sonst liefe die Bereinigung beim nächsten Start erneut).
      await deps.replaceSettings(toPersisted({ ...deps.settings(), endpoints: out.endpoints }));
      for (const e of out.endpoints) { reachability.invalidate(e.url); models.invalidate(normalizeEndpoint(e.url)); }
      // Erst NACH dem Secret-Schreiben melden: ein synchroner „changed“-Listener, der sofort
      // `list()`/`get()` ruft, soll `hasSecret` des gerade importierten Endpunkts schon sehen.
      try {
        for (const s of out.secrets) { deps.secrets.set(s.secretId, s.value); deps.secretEntered?.(s.secretId, s.url); }
      } catch (err) {
        notifyChanged();
        tell();
        // Der Grund kommt aus einem fremden Wurf und könnte den Wert wiederholen: Tokens maskieren.
        const reason = redactKeys(errorMessage(err), out.secrets.map((s) => s.value));
        return { error: "secret-missing", message: `the token could not be written to the keychain: ${reason}` } satisfies ApiError;
      }
      notifyChanged();
      tell();
      return out.result satisfies ImportResult;
    },
    profileFor(model) { return findModelProfile(deps.settings().profiles, model); },
    async adoptProfile(model, values) {
      const r = adoptProfileValues(deps.settings().profiles, model, values, { id: deps.mint(), name: model });
      if (!r.profile) return { error: "not-found", message: "nothing to take over for this model" } satisfies ApiError;
      if (r.filled.length > 0) {
        await deps.replaceSettings(toPersisted({ ...deps.settings(), profiles: r.profiles }));
        notifyChanged();
      }
      return { profile: r.profile, filled: r.filled };
    },
    on(_event, cb) { return changed.on(() => { cb(); }); },
  };

  return {
    api,
    callers: () => [...callers],
    notifyChanged,
    reachability,
    invalidateUrl: (url) => { reachability.invalidate(url); models.invalidate(normalizeEndpoint(url)); },
  };
}

export type { ApiError };
