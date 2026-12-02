// vendored from obsidian-kit@0.116.0, src/obsidian/help-setting.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Setting } from "obsidian";
import type { SettingDefinitionRender } from "obsidian";

/** UI-STANDARD §8 „Hilfe-Zeile (Settings)": erste Setting-Zeile des Tabs, „Open documentation"
 *  auf den Doku-Index und ein `bug`-Knopf auf die GitHub-Issues. Native `Setting`, kein CSS,
 *  keine Überschrift. Die Texte sind die Kit-Fassungen EN/DE (`HELP_SETTING_TEXTS_EN/DE`); seit
 *  Welle 39 (K17) wählt `helpSettingDefinitionFor({ repo, lang })` bzw. `buildHelpSettingFor` sie
 *  nach der Sprache, das Plugin trägt keine eigenen Schlüssel mehr. */
export interface HelpSettingTexts {
  name: string;
  desc: string;
  /** Beschriftung des Text-Knopfs. */
  openDocs: string;
  /** Tooltip des Icon-Knopfs — dort der einzige zugängliche Name. */
  reportIssue: string;
}

export interface HelpSettingOptions {
  docsUrl: string;
  issuesUrl: string;
  texts: HelpSettingTexts;
  /** Testbarkeit; Default `window.open(url, "_blank", "noopener,noreferrer")`. */
  open?: (url: string) => void;
}

export const HELP_SETTING_TEXTS_EN: HelpSettingTexts = {
  name: "Help",
  desc: "Getting started, how-tos and troubleshooting",
  openDocs: "Open documentation",
  reportIssue: "Report an issue",
};

export const HELP_SETTING_TEXTS_DE: HelpSettingTexts = {
  name: "Hilfe",
  desc: "Erste Schritte, Anleitungen und Fehlersuche",
  openDocs: "Dokumentation öffnen",
  reportIssue: "Problem melden",
};

/** Doku-Index und Issues eines Plugins auf GitHub. Muster von `docs_index.url` in
 *  `_docs/readme/readme-spec.json` (`…/blob/main/docs/README.md`, `{repo}` = Repo-Name). */
export function githubHelpUrls(repo: string, owner = "johannes-kaindl"): { docsUrl: string; issuesUrl: string } {
  const base = `https://github.com/${owner}/${repo}`;
  return { docsUrl: `${base}/blob/main/docs/README.md`, issuesUrl: `${base}/issues` };
}

function openExternal(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

function applyHelpButtons(setting: Setting, opts: HelpSettingOptions): Setting {
  const open = opts.open ?? openExternal;
  return setting
    .addButton((btn) => btn.setButtonText(opts.texts.openDocs).onClick(() => { open(opts.docsUrl); }))
    .addExtraButton((btn) =>
      btn.setIcon("bug").setTooltip(opts.texts.reportIssue).onClick(() => { open(opts.issuesUrl); }),
    );
}

/** Für Orte ohne deklarative Definitionen (Modal, Panel, alter Floor): die Zeile als erste Setting. Ein Einstellungs-Tab (Floor 1.15.1, ohne `display()`)
 *  nimmt `helpSettingDefinition` als erstes Element von `getSettingDefinitions()`. */
export function buildHelpSetting(containerEl: HTMLElement, opts: HelpSettingOptions): Setting {
  return applyHelpButtons(new Setting(containerEl).setName(opts.texts.name).setDesc(opts.texts.desc), opts);
}

/** Dieselbe Zeile als deklarative Definition (Render-Hatch, `SettingDefinitionRender`): trägt im
 *  nativen 1.13-Host wie im Fallback `renderSettingDefinitions`. Name und Beschreibung setzt der
 *  Hatch selbst noch einmal — idempotent, denn ob der Host sie vor `render` setzt, ist ungemessen. */
export function helpSettingDefinition(opts: HelpSettingOptions): SettingDefinitionRender {
  return {
    name: opts.texts.name,
    desc: opts.texts.desc,
    render: (setting) => {
      applyHelpButtons(setting.setName(opts.texts.name).setDesc(opts.texts.desc), opts);
    },
  };
}

/** Kit-Texte einer Sprache mit einzeln überschriebenen Feldern; Form wie `resolvePickNoteStrings` (Welle 39, K17). */
export type HelpSettingTextsOverride = Partial<HelpSettingTexts> & { lang?: "en" | "de" };

/** Die Texte von `lang` (Vorgabe Englisch), die angegebenen Felder ersetzt. */
export function resolveHelpSettingTexts(override?: HelpSettingTextsOverride): HelpSettingTexts {
  const base = override?.lang === "de" ? HELP_SETTING_TEXTS_DE : HELP_SETTING_TEXTS_EN;
  if (!override) return base;
  const { lang: _lang, ...fields } = override;
  return { ...base, ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<HelpSettingTexts>) };
}

/** Die Hilfe-Zeile aus dem Repo-Namen und der Sprache, ohne eigene Texte des Plugins (Welle 39, K17). Die vier Träger obsidian-paperize,
 *  local-image-generator, obsidian-letterhead und yijing-oracle führten je eine `help-row.ts` mit vier i18n-Schlüsseln je Sprache, Wortlaut gleich
 *  `HELP_SETTING_TEXTS_EN/DE` (gelesen in deren `src/i18n/strings.ts`); sieben weitere riefen `getLang() === "de" ? HELP_SETTING_TEXTS_DE : …_EN`. */
export interface HelpSettingForOptions {
  /** GitHub-Repo-Name, nicht die Plugin-ID (`obsidian-paperize`, nicht `paperize`). */
  repo: string;
  /** Sprache der Kit-Texte; Vorgabe Englisch. Das Plugin reicht seine Sprache durch (`getLang()`). */
  lang?: "en" | "de";
  /** GitHub-Konto; Vorgabe wie `githubHelpUrls`. */
  owner?: string;
  /** Einzelne Texte ersetzen (selten; die Zeile ist im Wortlaut verbindlich, UI-STANDARD §8). */
  texts?: Partial<HelpSettingTexts>;
  open?: (url: string) => void;
}

/** `HelpSettingOptions` aus Repo und Sprache, für `buildHelpSetting` und `helpSettingDefinition`. */
export function helpSettingOptionsFor(o: HelpSettingForOptions): HelpSettingOptions {
  return { ...githubHelpUrls(o.repo, o.owner), texts: resolveHelpSettingTexts({ ...o.texts, lang: o.lang }), open: o.open };
}

/** `helpSettingDefinition` aus Repo und Sprache: erstes Element von `getSettingDefinitions()`. */
export function helpSettingDefinitionFor(o: HelpSettingForOptions): SettingDefinitionRender {
  return helpSettingDefinition(helpSettingOptionsFor(o));
}

/** `buildHelpSetting` aus Repo und Sprache, für Orte ohne deklarative Definitionen (ein Einstellungs-Tab nimmt `helpSettingDefinitionFor`). */
export function buildHelpSettingFor(containerEl: HTMLElement, o: HelpSettingForOptions): Setting {
  return buildHelpSetting(containerEl, helpSettingOptionsFor(o));
}
