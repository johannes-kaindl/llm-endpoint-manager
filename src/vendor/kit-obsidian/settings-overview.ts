// vendored from obsidian-kit@0.171.0, src/obsidian/settings-overview.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** settings-overview — die ganze Einstellungsseite aus benannten Bereichen (Einstellungs-Angleichung Runde 1, 2026-12-05).
 *
 *  Vertrag: `settingsOverviewDefinitions({ help, areas, lang?, layout? }) → SettingDefinitionItem[]`, das Ergebnis von `getSettingDefinitions()` im Ganzen.
 *  - **Hilfe-Zeile immer zuerst** (UI-STANDARD § 8). `help` sind `HelpSettingForOptions` (`{ repo }`, erbt `lang` der Übersicht) oder fertige `HelpSettingOptions`.
 *  - **Reihenfolge:** zuerst die Fachbereiche (`kind: "fach"`, Name vom Plugin) in Plugin-Reihenfolge, dann fest **Ablage · Darstellung · Verbindung · Erweitert** (`storage`, `appearance`, `connection`,
 *    `advanced`), egal in welcher Reihenfolge sie kamen. Die Namen der festen Bereiche kommen aus dem Kit (EN/DE) und sind je Plugin nicht überschreibbar (Spec: Texte im Kit).
 *  - **Beschreibung eines Bereichs** (Runde 3, E4): die ersten drei Einstellungsnamen, dann „…“. Eine Zeile zählt mit ihrem Namen, eine Gruppe oder Liste mit Überschrift mit ihrer Überschrift, eine Gruppe ohne Überschrift
 *    mit ihren Zeilen, eine Seite mit ihrem Namen; namenlose und im Augenblick unsichtbare Zeilen zählen nicht. Ein Bereich ohne benannte Zeile hat keine Beschreibung.
 *  - **Doppelte feste Art** wird zusammengeführt: Zeilen in Eingabereihenfolge; warnt einer der Teile, warnt der Bereich, und der Kurzwert kommt vom ersten warnenden
 *    Teil, der einen hat (sonst vom ersten mit Kurzwert). Fachbereiche werden nie zusammengeführt.
 *  - **Ein Bereich ohne Zeilen erscheint nicht.** Ein Bereich, dessen Zeilen alle unsichtbar sind, wird unsichtbar (`visible` als Funktion, bei jedem Zeichnen ausgewertet).
 *
 *  **Gestalten ab der Schwelle** (`SettingsLayout`; mit `layout` ist die Vorgabe `jump`):
 *  - `jump` — Menü mit Sprungmarken: Gruppe „Übersicht“ mit einer Zeile je Bereich (Name, Beschreibung, Warnzeichen, Kurzwert, Pfeil), darunter alle Bereiche als Abschnitte, jede Bereichsüberschrift mit „Zurück zur Übersicht“.
 *    Klick, Tippen, Enter oder Leertaste springt; nach dem Sprung wird die verdeckte Höhe (am Handy die schwebende Kopfleiste) nachgemessen und zurückgerollt, und der Fokus steht auf der Bereichsüberschrift. Bei nur einem Bereich
 *    gibt es kein Menü, seine Zeilen stehen, wie sie kamen.
 *  - `pages` — je Bereich eine Unterseite.  - `single` — alle Bereiche als Abschnitte, ohne Menü (der Aufbau unter der Schwelle).
 *  Mit `layout` steht am Ende des Bereichs Darstellung die Zeile „Aufbau der Einstellungen“ (der Bereich entsteht notfalls); der Wert des Settings Assistant (`settingsLayout`) gilt vor dem eigenen und sperrt die Zeile.
 *  Ohne `layout` bleibt es bei Unterseiten ohne Zeile (Übergang für Träger, die noch nicht nachgezogen sind: ein Menü ohne Schalter nähme die Unterseiten). Unter der Schwelle gibt es weder Menü noch Zeile.
 *
 *  **Zählregel** (Schwelle {@link SETTINGS_PAGE_THRESHOLD}, kein Parameter): gezählt werden alle deklarierten Blatt-Zeilen aller Bereiche (control, render, action, leer), **unabhängig von `visible`**, damit die Gestalt nicht
 *  beim Umschalten einer Einstellung wechselt. Grenzfälle: eine Gruppe zählt ihre Zeilen (auch verschachtelt), sie selbst nichts; eine verschachtelte Seite mit `items` zählt deren Zeilen; eine Seite mit `page`-Factory zählt
 *  als eine Zeile (ihr Inhalt ist nicht deklariert); eine Liste (`type: "list"`) zählt als **eine** Zeile, auch leer, damit die Gestalt nicht beim Hinzufügen eines Eintrags kippt; eine namenlose Erklärzeile zählt wie jede
 *  Zeile; die Hilfe-Zeile zählt nicht. Ein Bereich „hat Zeilen“, wenn diese Zahl größer 0 ist (eine leere Liste zählt, eine leere Gruppe nicht).
 *
 *  **Als Unterseite** (`pages`) je Bereich `type: "page"`: `name`, `desc`, `displayValue`, `status`, `items` unverändert.
 *
 *  **Darunter** (und in `single` und `jump`) Abschnitte (Obsidians Gruppen). Hat das Plugin nur **einen** Bereich, stehen seine Zeilen, wie sie kamen, ohne Überschrift. Sonst trägt jeder Bereich seine Überschrift **genau einmal oben**.
 *  Gruppen dürfen keine Gruppen enthalten, deshalb wird der Bereich zerlegt: lose Zeilen (und Seiten) bilden Abschnitte; eine Gruppe ohne Überschrift, `cls`, `search` und `extraButtons` geht darin auf (ihr `visible` wandert an
 *  jede Zeile); jede andere Gruppe und jede Liste bleibt ein eigener Block mit ihrer Überschrift. Die Bereichsüberschrift sitzt am ersten Block: bei Zeilen ihr Abschnitt; besteht der Bereich nur aus einem Block, ersetzt sie
 *  dessen eigene Überschrift; beginnt er mit einem Block, der selbst eine Überschrift oder ein eigenes `visible` hat, und folgt mehr, steht davor ein Kopfabschnitt, in dem die Überschrift allein steht (ohne Warnung keine Zeile). Grenze: sind alle losen
 *  Zeilen des ersten Abschnitts unsichtbar, spätere Blöcke aber sichtbar, bleibt die Überschrift über einem leeren Abschnitt stehen.
 *
 *  **Warnung unter der Schwelle** (der Weg aus Befehl oder Meldung muss auch ohne Unterseite zu sehen sein): hat ein Bereich `status`, bekommt er als erste Zeile eine Hinweiszeile mit Warnsymbol nach UI-STANDARD § 8
 *  Status-Indikator (`status-indicator`), der Kurzwert steht in der Beschreibung; sie steht nur, solange der Status warnt (beim Neuzeichnen gelesen: eine unsichtbare erste Zeile ließe Obsidian die Trennlinie über der folgenden zeichnen, gemessen 1.15.1; wer den Status ändert, ohne `setControlValue`, ruft `refreshSettingsTab(tab)`). Vor einer Liste (Zeilen-Index!) und im Kopfabschnitt steht sie in einem eigenen Abschnitt, der ohne
 *  Warnung nur die Überschrift trägt. Konsumenten kopieren `STATUS_INDICATOR_CSS` und {@link SETTINGS_OVERVIEW_CSS}.
 *
 *  **Aktualität:** Obsidian liest `displayValue`/`status` nach `update()` neu (gemessen 1.15.1: `update()` auf einer Unterseite bleibt dort, deklarative Felder behalten Fokus und ungespeicherten Text, Felder in
 *  `render`-Hatches werden neu gebaut). {@link installSettingsOverviewRefresh} ruft es nach `setControlValue`, aber nur bei geändertem Kurzwert, Status oder (ab der Schwelle) geänderter Beschreibung; mit `owner` auch bei Änderung des gemeinsamen Werts `settingsLayout`. **Änderungen aus `render`-Hatches** (Verbindungstest,
 *  Endpunkt-Liste, Knöpfe) sieht diese Hülle nicht: dort ruft der Aufrufer selbst `refreshSettingsTab(tab)`. Dasselbe gilt für Änderungen an der Zeilenmenge (Zeilen, die dazukommen oder wegfallen).
 *
 *  **Kein Sprung auf eine Unterseite:** Obsidian hat dafür keine öffentliche API. Befehle und Meldungen öffnen mit `openPluginSettings(app, manifest.id)` den Tab; den Weg zeigt das Warnzeichen. */
import { Notice, setIcon } from "obsidian";
import type {
  App, Component, ExtraButtonComponent, PluginSettingTab, Setting, SettingDefinitionGroup, SettingDefinitionItem, SettingDefinitionList, SettingDefinitionPage, SettingDefinitionRender, SettingGroupItem,
} from "obsidian";
import { errorMessage } from "../kit/error-message";
import { cleanSharedValue, SETTINGS_LAYOUTS, type SettingsLayout } from "../kit/shared-settings";
import { helpSettingDefinition, helpSettingDefinitionFor, type HelpSettingForOptions, type HelpSettingOptions } from "./help-setting";
import { bindUnit, installUpdateOnShow, refreshSettingsTab } from "./settings_walker";
import { readSharedSetting, watchSharedSetting } from "./shared-settings";
import { buildStatus, paintStatus } from "./status-indicator";

/** Ab so vielen Zeilen bekommt jeder Bereich eine Unterseite. Konstante des Kits, kein Parameter je Plugin. */
export const SETTINGS_PAGE_THRESHOLD = 20;

export type SettingsFixedAreaKind = "storage" | "appearance" | "connection" | "advanced";
const FIXED_ORDER: readonly SettingsFixedAreaKind[] = ["storage", "appearance", "connection", "advanced"];

interface SettingsAreaBase {
  /** Die Zeilen des Bereichs; Gruppen, Listen und Seiten sind erlaubt. Die Liste ist bewusst nicht an die Schlüssel des Plugins gebunden (Kit-Zeilen tragen `string`). Handgeschriebene Zeilen
   *  bindet der Verbraucher selbst: `items: [ … ] satisfies SettingDefinitionItem<keyof PluginSettings>[]`, dann bricht ein Tippfehler im `key` den Build, auch in einer Gruppe. */
  items: readonly SettingDefinitionItem[];
  /** Kurzwert am Eintrag der Unterseite (unter der Schwelle: in der Warnzeile). */
  displayValue?: string | (() => string);
  /** `"warning"`, wenn der Bereich Aufmerksamkeit braucht (etwa „nicht eingerichtet“). */
  status?: "warning" | null | (() => "warning" | null);
}

/** Ein Fachbereich des Plugins (eigener Name) oder einer der vier festen Bereiche (Name und Beschreibung aus dem Kit, nicht je Plugin). */
export type SettingsArea = SettingsAreaBase & (
  | { kind: "fach"; name: string; /** @deprecated Wird seit Runde 3 nicht mehr gezeigt: die Beschreibung kommt aus den Einstellungsnamen. */ desc?: string }
  | { kind: SettingsFixedAreaKind }
);

export interface SettingsOverviewTexts {
  storageName: string; /** @deprecated unbenutzt seit Runde 3 */ storageDesc: string;
  appearanceName: string; /** @deprecated unbenutzt seit Runde 3 */ appearanceDesc: string;
  connectionName: string; /** @deprecated unbenutzt seit Runde 3 */ connectionDesc: string;
  advancedName: string; /** @deprecated unbenutzt seit Runde 3 */ advancedDesc: string;
  /** Beschriftung der Warnzeile unter der Schwelle und des Warnzeichens im Menü. */
  warning: string;
  /** Überschrift des Menüs. */
  overview: string;
  /** Tooltip des Knopfs an jeder Bereichsüberschrift. */
  back: string;
  layoutName: string; layoutDesc: string;
  layoutJump: string; layoutPages: string; layoutSingle: string;
  /** Beschreibung der Zeile, wenn der Wert im Settings Assistant gesetzt ist. */
  layoutShared: string;
  /** Meldung nach gescheitertem Speichern; `{message}`. */
  saveFailed: string;
}

export const SETTINGS_OVERVIEW_TEXTS_EN: SettingsOverviewTexts = {
  storageName: "Storage", storageDesc: "Folders and file names",
  appearanceName: "Appearance", appearanceDesc: "Sidebar, status bar and look",
  connectionName: "Connection", connectionDesc: "Server, model and access",
  advancedName: "Advanced", advancedDesc: "Rarely needed",
  warning: "Needs attention",
  overview: "Overview",
  back: "Back to overview",
  layoutName: "Settings layout", layoutDesc: "How this settings page is arranged.",
  layoutJump: "Jump menu", layoutPages: "Subpages", layoutSingle: "Single page",
  layoutShared: "Managed in the Settings Assistant plugin (shared values).",
  saveFailed: "Could not save: {message}",
};

export const SETTINGS_OVERVIEW_TEXTS_DE: SettingsOverviewTexts = {
  storageName: "Ablage", storageDesc: "Ordner und Dateinamen",
  appearanceName: "Darstellung", appearanceDesc: "Seitenleiste, Statusleiste und Aussehen",
  connectionName: "Verbindung", connectionDesc: "Server, Modell und Zugang",
  advancedName: "Erweitert", advancedDesc: "Selten gebraucht",
  warning: "Braucht Aufmerksamkeit",
  overview: "Übersicht",
  back: "Zurück zur Übersicht",
  layoutName: "Aufbau der Einstellungen", layoutDesc: "So ist diese Einstellungsseite gegliedert.",
  layoutJump: "Menü mit Sprungmarken", layoutPages: "Unterseiten", layoutSingle: "Alles auf einer Seite",
  layoutShared: "Wird im Plugin Settings Assistant verwaltet (gemeinsame Werte).",
  saveFailed: "Speichern fehlgeschlagen: {message}",
};

export type SettingsOverviewTextsOverride = Partial<SettingsOverviewTexts> & { lang?: "en" | "de" };

/** Die Texte von `lang` (Vorgabe Englisch), die angegebenen Felder ersetzt. */
export function resolveSettingsOverviewTexts(override?: SettingsOverviewTextsOverride): SettingsOverviewTexts {
  const base = override?.lang === "de" ? SETTINGS_OVERVIEW_TEXTS_DE : SETTINGS_OVERVIEW_TEXTS_EN;
  if (!override) return base;
  const { lang: _lang, ...fields } = override;
  return { ...base, ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<SettingsOverviewTexts>) };
}

export interface SettingsOverviewOptions {
  help: HelpSettingForOptions | HelpSettingOptions;
  areas: readonly SettingsArea[];
  /** Sprache der Kit-Texte (feste Bereiche, Warnzeile, Hilfe-Zeile aus `repo`); Vorgabe Englisch. */
  lang?: "en" | "de";
  /** Schalter „Aufbau der Einstellungen“ (ab der Schwelle), Vorgabe `jump`. Ohne Angabe: Unterseiten, ohne Zeile. */
  layout?: SettingsLayoutOption;
}

export interface SettingsLayoutOption {
  /** Der eigene Tab: liefert `app` für den gemeinsamen Wert und wird nach einer Wahl neu gezeichnet. */
  tab: PluginSettingTab & { update?: () => void; app: App };
  /** Der eigene gespeicherte Wert; ein fehlender oder unbrauchbarer gilt als `jump`. */
  value: () => string | undefined;
  onChange: (value: SettingsLayout) => void | Promise<void>;
}

type Visible = boolean | (() => boolean) | undefined;
const isVisible = (v: Visible): boolean => (typeof v === "function" ? v() : v !== false);

const asGroup = (item: SettingDefinitionItem): SettingDefinitionGroup | SettingDefinitionList | null =>
  "type" in item && (item.type === "group" || item.type === "list") ? item : null;

function rowCount(item: SettingDefinitionItem): number {
  if (!("type" in item)) return 1;
  if (item.type === "list") return 1;
  if (item.type === "page") return item.items ? countRows(item.items) : 1;
  return countRows(item.items ?? []);
}
const countRows = (items: readonly SettingDefinitionItem[]): number => items.reduce((n, item) => n + rowCount(item), 0);

/** Ist die Zeile (oder der Block) im Augenblick zu sehen? Gruppen und Seiten brauchen mindestens eine sichtbare Zeile, eine Liste steht auch leer da. */
function isShown(item: SettingDefinitionItem): boolean {
  if (!isVisible(item.visible)) return false;
  if (!("type" in item) || item.type === "list") return true;
  if (item.type === "page") return item.items ? item.items.some(isShown) : true;
  return (item.items ?? []).some(isShown);
}

/** Ein Bereich nach dem Ordnen und Zusammenführen. */
interface Area {
  id: string;
  name: string;
  items: SettingDefinitionItem[];
  displayValue: SettingsAreaBase["displayValue"];
  status: SettingsAreaBase["status"];
}

const warns = (a: Pick<SettingsAreaBase, "status">): boolean => (typeof a.status === "function" ? a.status() : a.status) === "warning";
const shortValue = (a: Pick<SettingsAreaBase, "displayValue">): string => (typeof a.displayValue === "function" ? a.displayValue() : a.displayValue ?? "");
const hasValue = (a: SettingsAreaBase): boolean => a.displayValue !== undefined;

/** Regler zeigen ihren Wert mit gebundener Einheit (`bindUnit`): am Handy bricht „20 mm“ sonst in zwei Zeilen. Rekursiv durch Gruppen und Seiten mit `items`; die Eingabe bleibt unverändert. */
function bindSliderUnits(item: SettingDefinitionItem): SettingDefinitionItem {
  if (!("type" in item)) {
    const control = "control" in item ? item.control : undefined;
    if (control?.type === "slider" && typeof control.displayFormat === "function") {
      const fmt = control.displayFormat;
      return { ...item, control: { ...control, displayFormat: (v: number): string => bindUnit(fmt(v)) } } as SettingDefinitionItem;
    }
    return item;
  }
  if ((item.type === "group" || item.type === "page") && item.items) return { ...item, items: item.items.map(bindSliderUnits) } as SettingDefinitionItem;
  return item;
}

function merge(id: string, name: string, parts: readonly SettingsArea[]): Area {
  const items = parts.flatMap((p) => p.items).map(bindSliderUnits);
  const [only] = parts;
  if (parts.length === 1 && only !== undefined) return { id, name, items, displayValue: only.displayValue, status: only.status };
  const statusParts = parts.filter((p) => p.status !== undefined);
  const valueParts = parts.filter(hasValue);
  return {
    id, name, items,
    status: statusParts.length === 0 ? undefined : () => (statusParts.some(warns) ? "warning" : null),
    displayValue: valueParts.length === 0 ? undefined : () => shortValue(valueParts.find(warns) ?? valueParts[0] ?? {}),
  };
}

/** Fachbereiche in Plugin-Reihenfolge, dann die festen in {@link FIXED_ORDER}; nur Bereiche mit Zeilen. */
function arrange(areas: readonly SettingsArea[], texts: SettingsOverviewTexts): Area[] {
  const out: Area[] = [];
  for (const a of areas) if (a.kind === "fach") out.push(merge(`fach:${a.name}`, a.name, [a]));
  for (const kind of FIXED_ORDER) {
    const parts = areas.filter((a) => a.kind === kind);
    if (parts.length === 0) continue;
    out.push(merge(kind, texts[`${kind}Name`], parts));
  }
  return out.filter((a) => countRows(a.items) > 0);
}

const isPaged = (areas: readonly Area[]): boolean => areas.reduce((n, a) => n + countRows(a.items), 0) >= SETTINGS_PAGE_THRESHOLD;

/** Eine Erklärzeile (Text ohne Bedienelement, etwa ein Hinweis unter einem Feld) ist keine Einstellung: sie kommt und geht mit dem Wert und gehört nicht in die Beschreibung. */
const isExplanation = (item: SettingDefinitionItem): boolean => {
  const row = item as { type?: unknown; desc?: unknown; control?: unknown; render?: unknown; action?: unknown };
  return row.type === undefined && Boolean(row.desc) && !row.control && !row.render && !row.action;
};

/** Die Namen, die ein Bereich im Augenblick zeigt (Regel im Kopfkommentar, E4). */
function shownNames(items: readonly SettingDefinitionItem[]): string[] {
  return items.filter(isShown).flatMap((item) => {
    const group = asGroup(item);
    if (group !== null) return group.heading ? [group.heading] : shownNames(group.items ?? []);
    const name = (item as { name?: unknown }).name;
    return typeof name === "string" && name !== "" && !isExplanation(item) ? [name] : [];
  });
}

const DESCRIBED = 3;
function describe(area: Area): string {
  const names = shownNames(area.items);
  return names.slice(0, DESCRIBED).join(", ") + (names.length > DESCRIBED ? ", …" : "");
}

function page(area: Area): SettingDefinitionPage {
  const desc = describe(area);
  return {
    type: "page", name: area.name, ...(desc !== "" ? { desc } : {}), items: area.items,
    visible: () => area.items.some(isShown),
    ...(area.displayValue !== undefined ? { displayValue: area.displayValue } : {}),
    ...(area.status !== undefined ? { status: area.status } : {}),
  };
}

function warningRow(area: Area, texts: SettingsOverviewTexts): SettingDefinitionRender {
  return {
    name: "",
    searchable: false,
    visible: () => warns(area),
    render: (setting) => {
      setting.setName("").setDesc(shortValue(area));
      setting.settingEl.addClass("okit-overview-warning");
      paintStatus(buildStatus(setting.nameEl), "warning", texts.warning);
      // Obsidian verwendet das Element beim Neuzeichnen für eine andere Zeile; ohne Aufräumen trüge die die Klasse weiter (gesehen 1.15.1).
      return () => { setting.settingEl.removeClass("okit-overview-warning"); };
    },
  };
}

// ── Sprung (Gestalt `jump`) ──────────────────────────────────────────────────────────────────────────────────────

/** Rollt das Ziel nicht frei (Verdeckung über dem Deckel), bleibt es bei `scrollIntoView`. Gemessen 1.15.1: am Handy verdeckt die schwebende Kopfleiste 44 px, am Rechner nichts. */
const COVER_LIMIT = 200;
const COVER_GAP = 8;
/** Obergrenze für die Wege nach oben: ein Einstellungs-Tab liegt nie so tief, und eine Attrappe (Einstellungs-Inventur) kann Eltern ohne Ende liefern. */
const ANCESTOR_LIMIT = 64;

/** Das erste Element unter einem Vorfahren von `from`, das zu `selector` passt: der Weg durch den Tab ohne Obsidian-Interna. */
function findUp(from: HTMLElement, selector: string): HTMLElement | null {
  for (let root = from.parentElement, n = 0; root && n < ANCESTOR_LIMIT; root = root.parentElement, n++) {
    const hit = root.querySelector<HTMLElement>(selector);
    if (hit) return hit;
  }
  return null;
}

/** Der rollende Vorfahr (in Obsidian der Inhalt des Einstellungs-Tabs). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  const view = (el.ownerDocument as Document | null)?.defaultView; // das Fake-DOM der Tests hat kein Dokument
  for (let e = el.parentElement, n = 0; e && n < ANCESTOR_LIMIT; e = e.parentElement, n++) {
    if (e.scrollHeight > e.clientHeight && /(auto|scroll)/.test(view?.getComputedStyle(e).overflowY ?? "")) return e;
  }
  return null;
}

/** Stellt `target` an den Anfang und rollt um das zurück, was dort darüber liegt. */
function reveal(target: HTMLElement): void {
  target.scrollIntoView({ block: "start" });
  const head = target.querySelector<HTMLElement>(".setting-item-heading") ?? target;
  const rect = head.getBoundingClientRect();
  let covered = 0;
  for (; covered < COVER_LIMIT; covered += 4) {
    const hit = head.ownerDocument.elementFromPoint(rect.left + 12, rect.top + 2 + covered);
    if (hit !== null && target.contains(hit)) break;
  }
  if (covered > 0 && covered < COVER_LIMIT) scrollParent(target)?.scrollBy({ top: -(covered + COVER_GAP) });
}

const areaClass = (index: number): string => `okit-overview-a${index}`;
const jumpClass = (index: number): string => `okit-overview-jump-${index}`;

function jumpTo(from: HTMLElement, index: number): void {
  const target = findUp(from, `.${areaClass(index)}`);
  if (target === null) return;
  reveal(target);
  const head = target.querySelector<HTMLElement>(".setting-item-heading") ?? target;
  head.setAttribute("tabindex", "-1");
  head.focus({ preventScroll: true });
}

function backToMenu(from: HTMLElement, index: number): void {
  const menu = findUp(from, ".okit-overview-menu");
  if (menu === null) return;
  reveal(menu);
  menu.querySelector<HTMLElement>(`.${jumpClass(index)}`)?.focus({ preventScroll: true });
}

function menuRow(area: Area, index: number, texts: SettingsOverviewTexts): SettingDefinitionRender {
  const desc = describe(area);
  return {
    name: area.name,
    ...(desc !== "" ? { desc } : {}),
    searchable: false,
    visible: () => area.items.some(isShown),
    render: (setting) => {
      const el = setting.settingEl;
      setting.setName(area.name).setDesc(desc);
      el.addClass("okit-overview-jump");
      el.addClass(jumpClass(index));
      el.setAttribute("role", "link");
      el.setAttribute("tabindex", "0");
      const extras: HTMLElement[] = [];
      // Reihenfolge wie am Unterseiten-Eintrag von Obsidian: Kurzwert, Warnzeichen, Pfeil. Der Text zum Zeichen bleibt für Vorlesehilfen (CSS blendet ihn nur aus).
      const value = shortValue(area);
      if (value !== "") extras.push(setting.controlEl.createSpan({ cls: "okit-overview-value", text: value }));
      if (warns(area)) {
        const mark = setting.controlEl.createSpan();
        paintStatus(buildStatus(mark), "warning", texts.warning);
        extras.push(mark);
      }
      const chevron = setting.controlEl.createSpan({ cls: "okit-overview-chevron" });
      setIcon(chevron, "chevron-down");
      extras.push(chevron);
      const click = (): void => { jumpTo(el, index); };
      const key = (e: KeyboardEvent): void => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        jumpTo(el, index);
      };
      el.addEventListener("click", click);
      el.addEventListener("keydown", key);
      // Obsidian verwendet das Element beim Neuzeichnen für eine andere Zeile (siehe Warnzeile): alles wieder abnehmen.
      return () => {
        el.removeEventListener("click", click);
        el.removeEventListener("keydown", key);
        el.removeClass("okit-overview-jump");
        el.removeClass(jumpClass(index));
        el.removeAttribute("role");
        el.removeAttribute("tabindex");
        for (const x of extras) x.remove();
      };
    },
  };
}

/** Sprungziel und Rückweg am ersten Block eines Bereichs. */
function asTarget(block: SettingDefinitionItem, index: number, texts: SettingsOverviewTexts): SettingDefinitionItem {
  const group = asGroup(block);
  if (group === null) return block;
  const back = (button: ExtraButtonComponent): void => {
    button.setIcon("arrow-up").setTooltip(texts.back).onClick(() => { backToMenu(button.extraSettingsEl, index); });
  };
  return { ...group, cls: [group.cls, areaClass(index)].filter(Boolean).join(" "), extraButtons: [...(group.extraButtons ?? []), back] };
}

// ── Gestalt ──────────────────────────────────────────────────────────────────────────────────────────────────────

function effectiveLayout(o: SettingsLayoutOption | undefined): { value: SettingsLayout; shared: boolean } {
  if (o === undefined) return { value: "pages", shared: false };
  const read = readSharedSetting(o.tab.app, "settingsLayout", o.value() ?? "");
  return { value: (read.value || "jump") as SettingsLayout, shared: read.shared };
}

/** Zeichnet nach einem Wechsel der Gestalt neu. Steht der Nutzer auf einer Unterseite, die es danach nicht mehr gibt, bliebe sie leer (gemessen an 1.15.1); deshalb vorher zur Wurzel des Tabs.
 *  `openTab` und `pageStack` gehören nicht zur öffentlichen API: fehlen sie, bleibt es beim Neuzeichnen. */
function redrawShape(tab: PluginSettingTab & { update?: () => void; app: App }): void {
  const setting = (tab.app as unknown as { setting?: { activeTab?: unknown; pageStack?: unknown; openTab?: unknown } } | undefined)?.setting;
  if (setting !== undefined && setting.activeTab === tab && Array.isArray(setting.pageStack) && setting.pageStack.length > 0 && typeof setting.openTab === "function") {
    (setting.openTab as (t: unknown) => void).call(setting, tab);
  }
  refreshSettingsTab(tab);
}

function layoutRow(o: SettingsLayoutOption, texts: SettingsOverviewTexts): SettingDefinitionRender {
  const describeRow = (shared: boolean): string => (shared ? texts.layoutShared : texts.layoutDesc);
  const labels: Record<SettingsLayout, string> = { jump: texts.layoutJump, pages: texts.layoutPages, single: texts.layoutSingle };
  const draw = (setting: Setting): void => {
    const now = effectiveLayout(o);
    setting.setName(texts.layoutName).setDesc(describeRow(now.shared));
    setting.addDropdown((d) => {
      for (const value of SETTINGS_LAYOUTS) d.addOption(value, labels[value]);
      d.setValue(now.value);
      d.selectEl.setAttribute("aria-label", texts.layoutName);
      if (now.shared) { d.setDisabled(true); return; }
      d.onChange((v) => {
        const value = cleanSharedValue("settingsLayout", v) as SettingsLayout | null;
        if (value === null) return;
        const scroller = scrollParent(setting.settingEl);
        // Die Seite hat danach eine andere Gestalt: neu zeichnen und oben beginnen.
        const redraw = (): void => {
          redrawShape(o.tab);
          if (scroller !== null) scroller.scrollTop = 0;
        };
        const failed = (e: unknown): void => { new Notice(texts.saveFailed.replace("{message}", () => errorMessage(e))); redraw(); };
        try { void Promise.resolve(o.onChange(value)).then(redraw, failed); } catch (e) { failed(e); }
      });
    });
  };
  return { name: texts.layoutName, desc: describeRow(effectiveLayout(o).shared), render: draw };
}

type Block = { run: SettingGroupItem[] } | { own: SettingDefinitionGroup | SettingDefinitionList };

/** Eine Gruppe, die nichts Eigenes trägt als ihre Zeilen (und höchstens `visible`): sie darf im Abschnitt aufgehen. */
const isPlainGroup = (g: SettingDefinitionGroup | SettingDefinitionList): boolean =>
  g.type === "group" && g.heading === undefined && g.cls === undefined && g.search === undefined && g.extraButtons === undefined;

function inherit(row: SettingGroupItem, outer: Visible): SettingGroupItem {
  if (outer === undefined) return row;
  const own: Visible = row.visible;
  return { ...row, visible: () => isVisible(outer) && isVisible(own) };
}

function blocks(items: readonly SettingDefinitionItem[]): Block[] {
  const out: Block[] = [];
  const addRows = (rows: SettingGroupItem[]): void => {
    const last = out[out.length - 1];
    if (last !== undefined && "run" in last) last.run.push(...rows);
    else if (rows.length > 0) out.push({ run: [...rows] });
  };
  for (const item of items) {
    const group = asGroup(item);
    if (group === null) addRows([item as SettingGroupItem]);
    else if (isPlainGroup(group)) addRows((group.items ?? []).map((row) => inherit(row, group.visible)));
    else out.push({ own: group });
  }
  return out;
}

/** Ein Abschnitt aus losen Zeilen oder ein eigener Block ohne Bereichsüberschrift. */
function plainBlock(block: Block): SettingDefinitionItem {
  if ("run" in block) return { type: "group", items: block.run, visible: () => block.run.some(isShown) };
  const own = block.own;
  return own.type === "group" ? { ...own, visible: () => isShown(own) } : own;
}

/** Die Blöcke eines Bereichs mit Überschrift: sie sitzt genau einmal am ersten Block. */
function section(area: Area, texts: SettingsOverviewTexts): SettingDefinitionItem[] {
  const [first, ...rest] = blocks(area.items);
  if (first === undefined) return [];
  const areaShown = (): boolean => area.items.some(isShown);
  // Die Warnzeile steht nur, solange der Bereich warnt: eine unsichtbare erste Zeile ließe Obsidian die Trennlinie über der folgenden zeichnen (gemessen 1.15.1, pilot/w45-uebersicht.ts).
  const warning = warns(area) ? [warningRow(area, texts)] : [];
  const tail = rest.map(plainBlock);
  if ("run" in first) return [{ type: "group", heading: area.name, items: [...warning, ...first.run], visible: areaShown }, ...tail];

  const own = first.own;
  const alone = rest.length === 0;
  // Die Überschrift darf an den Block selbst, wenn nichts an ihm sie verdrängt oder allein verstecken könnte und keine Warnzeile in eine Liste müsste (deren Indizes zählen).
  const carries = (alone || (own.heading === undefined && own.visible === undefined)) && (area.status === undefined || own.type === "group");
  if (carries) {
    const headed = { ...own, heading: area.name, visible: areaShown };
    if (warning.length > 0) headed.items = [...warning, ...(own.items ?? [])];
    return [headed, ...tail];
  }
  // Die Überschrift steht allein (Obsidian 1.15.1 zeichnet sie auch ohne Zeilen, die Karte ist 0 px hoch): eine Beschreibungszeile wiederholte nur die Gruppennamen darunter.
  const lead: SettingDefinitionGroup = { type: "group", heading: area.name, items: warning, visible: areaShown };
  const follower = alone ? { ...own, heading: undefined } : own;
  return [lead, plainBlock({ own: follower }), ...tail];
}

/** Obsidians Einstellungssuche ruft `name.toLowerCase()` an jeder Blattzeile: eine Zeile ohne `name` lässt jede Suche werfen, auch nach Kern-Einstellungen (gemessen 1.15.1 an local-image-generator 0.27.0).
 *  Der Typ verlangt `name`, ein Träger mit lockerem Objekt liefert ihn trotzdem nicht. Eine namenlose Erklärzeile nur mit `desc` bekommt außerdem ein `render`: Obsidian zeichnet eine Zeile nur
 *  mit `name`, `render`, `control` oder `action` (gelesen im Programm 1.15.1), mit leerem Namen also nie. Eine benannte Zeile ohne die drei zeichnet es selbst. Kopiert wird nur, was sich ändert; alle übrigen Definitionen bleiben dieselben Objekte. */
function named(item: SettingDefinitionItem): SettingDefinitionItem {
  const def = item as { type?: string; name?: unknown; items?: SettingDefinitionItem[] };
  if (Array.isArray(def.items)) {
    const items = def.items.map(named);
    return items.some((child, i) => child !== def.items?.[i]) ? ({ ...item, items } as SettingDefinitionItem) : item;
  }
  if (def.type !== undefined) return item;
  const row = item as { desc?: string | DocumentFragment; control?: unknown; render?: unknown; action?: unknown };
  const name = typeof def.name === "string" ? def.name : "";
  const desc = row.desc;
  if (name === "" && desc && !row.control && !row.render && !row.action) {
    return { ...item, name, render: (setting: Setting) => { setting.setName(name).setDesc(desc); } } as SettingDefinitionItem;
  }
  return typeof def.name === "string" ? item : { ...item, name };
}

/** Die ganze Einstellungsseite: Hilfe-Zeile, dann Unterseiten (ab {@link SETTINGS_PAGE_THRESHOLD} Zeilen) oder Abschnitte. Rein aus den Angaben gebaut, bei jedem `getSettingDefinitions()` neu aufzurufen. */
export function settingsOverviewDefinitions(opts: SettingsOverviewOptions): SettingDefinitionItem[] {
  return pageDefinitions(opts).map(named);
}

function pageDefinitions(opts: SettingsOverviewOptions): SettingDefinitionItem[] {
  const texts = resolveSettingsOverviewTexts({ lang: opts.lang });
  const help = "repo" in opts.help ? helpSettingDefinitionFor({ ...opts.help, lang: opts.help.lang ?? opts.lang }) : helpSettingDefinition(opts.help);
  let areas = arrange(opts.areas, texts);
  const large = isPaged(areas);
  // Die Schalter-Zeile zählt nicht mit und kommt erst danach dazu, als letzte Zeile der Darstellung. Bei nur einem Bereich gibt es nichts zu gliedern: kein Schalter, kein Menü.
  if (large && opts.layout !== undefined && areas.length > 1) areas = arrange([...opts.areas, { kind: "appearance", items: [layoutRow(opts.layout, texts)] }], texts);
  const layout = large ? effectiveLayout(opts.layout).value : "single";
  if (layout === "pages") return [help, ...areas.map(page)];
  const [single] = areas;
  if (areas.length === 1 && single !== undefined) return [help, ...(warns(single) ? [warningRow(single, texts)] : []), ...single.items];
  if (layout === "single") return [help, ...areas.flatMap((a) => section(a, texts))];
  const menu: SettingDefinitionGroup = { type: "group", heading: texts.overview, cls: "okit-overview-menu", items: areas.map((a, i) => menuRow(a, i, texts)) };
  return [help, menu, ...areas.flatMap((a, i) => section(a, texts).map((block, n) => (n === 0 ? asTarget(block, i, texts) : block)))];
}

/** Was von den Bereichen gerade zu sehen ist: ab der Schwelle Kurzwert, Status und Beschreibung jedes Eintrags (Menü oder Unterseite), darunter nur die stehenden Warnzeilen. */
function visibleState(areas: readonly SettingsArea[]): string {
  const arranged = arrange(areas, SETTINGS_OVERVIEW_TEXTS_EN);
  const paged = isPaged(arranged);
  return JSON.stringify(arranged.map((a) => {
    const warning = warns(a);
    return [a.id, warning, paged || warning ? shortValue(a) : "", paged ? describe(a) : ""];
  }));
}

type SetControlValue = (key: string, value: unknown) => void | Promise<void>;
type RefreshableTab = PluginSettingTab & { setControlValue?: SetControlValue };
const installed = new WeakMap<object, { areas: () => readonly SettingsArea[]; remove: () => void }>();
const watching = new WeakSet<object>();

/** Hält Kurzwert, Warnzeichen und Warnzeile aktuell: umhüllt `tab.setControlValue` einmal und ruft nach dem Speichern `refreshSettingsTab(tab)`, **nur wenn sich Sichtbares geändert hat** (kein Neuzeichnen je Tastendruck
 *  ohne Änderung). `areas` liefert die Bereiche zum aktuellen Stand, dieselbe Funktion, aus der `getSettingDefinitions()` sie nimmt; sie wird je Speichern zweimal gelesen (vorher, nachher) und soll nur lesen.
 *  Ein asynchrones `setControlValue` wird abgewartet; wirft oder verwirft es, bleibt es werfend, und die Anzeige folgt trotzdem dem Stand im Speicher. Ein zweiter Aufruf auf demselben Tab umhüllt nicht noch einmal
 *  (er tauscht nur `areas`). Die Rückgabe stellt die ursprüngliche Methode wieder her. Im Konstruktor des Tabs aufrufen. Ein Tab ohne `setControlValue` bleibt unberührt.
 *  Änderungen aus `render`-Hatches meldet der Aufrufer selbst mit `refreshSettingsTab(tab)`.
 *  Mit `owner` (das Plugin) folgt der Tab dem gemeinsamen Wert `settingsLayout` des Settings Assistant: er zeichnet neu, wenn sich der Wert ändert, und liest die Definitionen bei jedem Öffnen neu
 *  (der Assistant kann nach diesem Plugin laden oder ohne `layout-change` abgeschaltet werden). Beides endet mit `owner`. */
export function installSettingsOverviewRefresh(tab: PluginSettingTab, areas: () => readonly SettingsArea[], owner?: Component): () => void {
  const self = tab as RefreshableTab;
  if (owner !== undefined && !watching.has(tab)) {
    watching.add(tab);
    const shown = tab as PluginSettingTab & { app: App; update?: () => void };
    watchSharedSetting(shown.app, owner, "settingsLayout", () => { redrawShape(shown); });
    owner.register(installUpdateOnShow(shown));
  }
  const known = installed.get(tab);
  if (known !== undefined) {
    known.areas = areas;
    return known.remove;
  }
  // Reflect.get: der Store-Lint (unbound-method) meldet den direkten Zugriff auf die Methode des Tabs; wir rufen sie unten mit `.call(tab, …)`.
  const original = Reflect.get(self, "setControlValue") as SetControlValue | undefined;
  if (typeof original !== "function") return () => {};
  const hadOwn = Object.prototype.hasOwnProperty.call(self, "setControlValue");
  const entry = { areas, remove: (): void => {} };
  const wrapper: SetControlValue = (key, value) => {
    const before = visibleState(entry.areas());
    const follow = (): void => { if (visibleState(entry.areas()) !== before) refreshSettingsTab(tab); };
    let result: void | Promise<void>;
    try {
      result = original.call(tab, key, value);
    } catch (e) {
      follow();
      throw e;
    }
    if (result instanceof Promise) return result.then(follow, (e: unknown) => { follow(); throw e; });
    follow();
    return result;
  };
  self.setControlValue = wrapper;
  entry.remove = (): void => {
    installed.delete(tab);
    if (self.setControlValue !== wrapper) return;
    if (hadOwn) self.setControlValue = original;
    else delete (self as { setControlValue?: SetControlValue }).setControlValue;
  };
  installed.set(tab, entry);
  return entry.remove;
}

/** Styles der Warnzeile unter der Schwelle (dazu `STATUS_INDICATOR_CSS`): der Status steht an der Stelle des Zeilennamens und hat dessen Schrift. Dazu die Zeilen des Menüs: am Handy bleibt der Pfeil rechts statt unter dem Text.
 *  Konsumenten kopieren die Konstante wortgleich in ihre `styles.css`. */
export const SETTINGS_OVERVIEW_CSS = `
.okit-overview-warning .okit-status { font-size: var(--font-ui-medium); color: var(--text-normal); }
.okit-overview-jump { cursor: var(--cursor-link); }
.okit-overview-jump:focus-visible { box-shadow: 0 0 0 2px var(--background-modifier-border-focus); border-radius: var(--radius-s); }
.okit-overview-jump .setting-item-control { flex: 0 0 auto; gap: var(--size-4-2); }
.okit-overview-value { color: var(--text-muted); font-size: var(--font-ui-small); max-width: 9em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.okit-overview-chevron { display: flex; color: var(--text-muted); }
.okit-overview-jump .okit-status-label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; white-space: nowrap; }
.setting-item.okit-overview-jump { align-items: center; }
.is-phone .modal .setting-item.okit-overview-jump { flex-direction: row; align-items: center; }
.is-phone .modal .setting-item.okit-overview-jump .setting-item-info { flex: 1 1 0; min-width: 0; }
.is-phone .modal .setting-item.okit-overview-jump .setting-item-control { width: auto; justify-content: flex-end; }
`;
