// vendored from obsidian-kit@0.159.2, src/apps/llm-endpoint-manager/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** LLM Endpoint Manager als App im Kit: Endpunkte, Modell-Listen, Erreichbarkeit und Tokens (Schlüsselbund), Einstellungs-Tab und Plugin-API v1.
 *  Das Plugin im Repo trägt nur Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountLlmEndpointManager`) und `styles.css` (Store-Artefakt aus `ENDPOINT_LIST_CSS` und `LLM_ENDPOINT_MANAGER_CSS` aus `css.ts`; die Konstante wird bewusst nicht über diesen Index exportiert, sie gehört nicht ins Bundle).
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/llm-endpoint-manager/` über `tools/kit-sync` nach `src/vendor/kit-app/llm-endpoint-manager/`.
 *  Der Vertrag nach außen ist unverändert `LlmEndpointManagerApi` aus `pure/endpoint-source`. */
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { LLM_ENDPOINT_MANAGER_STRINGS } from "./strings";
import { EndpointManagerController, type ApiHostPlugin } from "./obsidian/controller";

export { LLM_ENDPOINT_MANAGER_STRINGS, LLM_ENDPOINT_MANAGER_STRINGS_EN, LLM_ENDPOINT_MANAGER_STRINGS_DE } from "./strings";
export { EndpointManagerController, type ApiHostPlugin } from "./obsidian/controller";
export type { ManagerApi } from "./core/api-types";

/** Registriert Texte, lädt die Einstellungen, hängt `plugin.api` an und meldet den Einstellungs-Tab an.
 *  Rückgabe ist der Controller (Zustand und Abläufe) für Verdrahtungstest und GUI-Smoke. Aufrufort: `onload`. */
export async function mountLlmEndpointManager(plugin: ApiHostPlugin): Promise<EndpointManagerController> {
  initPluginLanguage({ strings: LLM_ENDPOINT_MANAGER_STRINGS });
  const controller = new EndpointManagerController(plugin);
  // Obsidian ruft die Methode am Plugin, wenn `data.json` von außen geschrieben wurde. Sie hängt schon VOR dem Laden dran: `loadData` merkt sich die Änderungszeit
  // der Datei nur dann, sonst gälte bis zum ersten eigenen Speichern auch eine ältere Datei als Änderung. Bis das Laden fertig ist, tut sie nichts.
  let geladen = false;
  Object.defineProperty(plugin, "onExternalSettingsChange", { value: () => (geladen ? controller.reloadSettings() : Promise.resolve()), configurable: true });
  await controller.load();
  geladen = true;
  return controller;
}
