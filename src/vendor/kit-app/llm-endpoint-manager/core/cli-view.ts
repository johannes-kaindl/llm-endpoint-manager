// vendored from obsidian-kit@0.161.0, src/apps/llm-endpoint-manager/core/cli-view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Was die Antworten am Obsidian-CLI von der Endpunkt-Liste zeigen, ohne `obsidian`: Einträge ohne Token (Adressen kürzt `pure/redact`), die neue
 *  Reihenfolge eines „Zuerst verwenden“. Kein Wert aus dem Schlüsselbund und keine Adresse mit Zugangsdaten verlässt die App über eine Antwort. */
import { moveEndpointToFront } from "../../../kit/endpoint_config";
import { publicLabel, publicUrl } from "../../../kit/redact";
import type { ApiEndpoint, EndpointTransport } from "./api-types";
import type { ManagedEndpoint } from "./model";

/** Alle Transporte: ohne `transports=` zeigt das CLI jede Zeile, wie der Einstellungs-Tab (die API für Nachbar-Plugins gibt ohne Angabe nur `http`). */
export const CLI_TRANSPORTS = ["http", "shortcuts", "anthropic"] as const satisfies readonly EndpointTransport[];

/** Ein Eintrag der Liste in der Antwort. `position` ist der Platz in der ganzen Liste (1 = höchste Priorität). */
export function endpointItem(e: ApiEndpoint, position: number, secretMissing: boolean): Record<string, unknown> {
  const address = publicUrl(e.url);
  return {
    position, id: e.id, label: publicLabel(e.label), url: address.url, ...(address.trimmed ? { url_trimmed: true } : {}),
    provider: e.provider, transport: e.transport ?? "http", capabilities: [...e.capabilities], enabled: e.enabled,
    has_secret: e.hasSecret, secret_missing: secretMissing,
    ...(e.neverFallback ? { never_fallback: true } : {}),
    ...(e.defaultModel ? { default_model: e.defaultModel } : {}),
    ...(e.backend ? { backend: e.backend } : {}),
    ...(e.models ? { models: e.models.map((m) => ({ id: m.id, ...(m.family ? { family: m.family } : {}), ...(m.displayFamily ? { display_family: m.displayFamily } : {}), ...(m.aliasOf ? { alias_of: m.aliasOf } : {}), ...(m.vision ? { vision: m.vision } : {}) })) } : {}),
    ...(e.shortcut ? { shortcut: { name: e.shortcut.name, timeout_ms: e.shortcut.timeoutMs } } : {}),
  };
}

export interface FrontPlan {
  /** Bisheriger Platz, ab 0. */
  index: number;
  next: ManagedEndpoint[];
}

/** Was „Zuerst verwenden“ aus der Liste macht (dieselbe Funktion wie der Knopf des Listen-Editors); `null` ohne Eintrag mit dieser Kennung. */
export function planMoveToFront(eps: ManagedEndpoint[], id: string): FrontPlan | null {
  const index = eps.findIndex((e) => e.id === id);
  if (index < 0) return null;
  return { index, next: moveEndpointToFront(eps, index) as ManagedEndpoint[] };
}
