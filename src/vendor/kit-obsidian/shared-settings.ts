// vendored from obsidian-kit@0.171.0, src/obsidian/shared-settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App, Component } from "obsidian";
import { cleanSharedValue, isSharedSettingsProvider, SHARED_SETTINGS_PROVIDER_ID, type SharedSettingKey, type SharedSettingsProvider } from "../kit/shared-settings";
import { readPluginApi } from "./plugin-api";

/** Gemeinsame Werte lesen (`pure/shared-settings` ist der Vertrag, Anbieter ist das Plugin `settings-assistant`).
 *
 *  **Das Plugin läuft allein:** fehlt der Anbieter (nicht installiert, abgeschaltet, alte Fassung ohne `getShared`) oder ist der Wert dort nicht gesetzt, gilt die eigene
 *  Einstellung. {@link SharedValue.shared} sagt der Oberfläche, ob das eigene Feld wirkt („verwaltet im Settings Assistant“).
 *
 *  **Frisch bei jedem Aufruf** (`readPluginApi`): ein später geladener Anbieter zählt beim nächsten Lesen. {@link watchSharedSetting} bemerkt ihn beim nächsten `layout-change`
 *  (Obsidian hat kein öffentliches Ereignis für „Plugin geladen“); gemessen im Pilot `theme-source`, Welle 42. */

export interface SharedValue {
  value: string;
  /** `true`: der Wert kommt vom Anbieter, die eigene Einstellung wirkt nicht. */
  shared: boolean;
}

function provider(app: App): SharedSettingsProvider | null {
  return readPluginApi(app, SHARED_SETTINGS_PROVIDER_ID, isSharedSettingsProvider);
}

/** Der geltende Wert: der gemeinsame, sonst `local`. Beide werden geprüft (`cleanSharedValue`), ein unbrauchbarer Wert zählt als nicht gesetzt. */
export function readSharedSetting(app: App, key: SharedSettingKey, local: string): SharedValue {
  let shared: string | null = null;
  try {
    shared = cleanSharedValue(key, provider(app)?.getShared(key));
  } catch { /* ein werfender Anbieter ist wie keiner */ }
  return shared !== null ? { value: shared, shared: true } : { value: cleanSharedValue(key, local) ?? "", shared: false };
}

/** Ruft `onChange`, wenn sich der gemeinsame Wert ändert; abgemeldet mit `owner`. Kommt der Anbieter erst später, wird er neu geladen (Update) oder abgeschaltet, hängt sich die
 *  Wache beim nächsten `layout-change` um und meldet, wenn der Wert damit ein anderer ist. Beim Start wird nichts gemeldet. */
export function watchSharedSetting(app: App, owner: Component, key: SharedSettingKey, onChange: () => void): void {
  let gone = false;
  let attached: SharedSettingsProvider | null = null;
  let detach: (() => void) | null = null;
  let seen: string | null = null;
  const current = (): string | null => {
    try {
      return cleanSharedValue(key, provider(app)?.getShared(key));
    } catch { return null; /* ein werfender Anbieter ist wie keiner */ }
  };
  const drop = (): void => {
    try { detach?.(); } catch { /* der alte Anbieter ist weg */ }
    detach = null;
  };
  const attach = (next: SharedSettingsProvider | null): void => {
    drop();
    attached = next;
    try {
      detach = next?.onSharedChange(key, () => {
        if (gone) return;
        seen = current();
        onChange();
      }) ?? null;
    } catch { /* ein werfender Anbieter ist wie keiner */ }
  };
  owner.register(() => { gone = true; drop(); });
  app.workspace.onLayoutReady(() => {
    if (gone) return;
    attach(provider(app));
    seen = current();
    owner.registerEvent(app.workspace.on("layout-change", () => {
      if (gone) return;
      const next = provider(app);
      if (next === attached) return;
      attach(next);
      const value = current();
      if (value === seen) return;
      seen = value;
      onChange();
    }));
  });
}
