// vendored from obsidian-kit@0.173.0, src/testing/obsidian-mock.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Self-contained Obsidian test double for obsidian-kit.
// - Zero external imports (NOT from "obsidian", NOT from "vitest").
// - Consumed via vitest `resolve.alias` as a drop-in for `import ... from "obsidian"`,
//   so every stub is a named top-level export.
// - Also exposes `createObsidianMock(overrides?)` which returns the full superset
//   ({ ...defaults, ...overrides }) for programmatic use.
// Superset-Merge der 5 Plugin-Mocks (img-to-md, vault-rag, json_viewer, kuro, presentation).
// Mock-Code ist bewusst lose typisiert; src/testing/** ist in eslint von no-unsafe-*/any ausgenommen.

// ---------------------------------------------------------------------------
// Internal spy helper (replaces vitest's `vi.fn` so this file stays dep-free).
// ---------------------------------------------------------------------------
/** Spy ohne vitest. Seit 0.61.0 so weit vi-kompatibel, wie Konsumenten-Tests ihn brauchen: `vi.mocked(x).mockReset()`/`…Once`,
 *  und die vitest-Matcher (`toHaveBeenCalledTimes` …) erkennen ihn (`_isMockFunction`, `getMockName`). `mock.results` hält
 *  weiter die rohen Rückgabewerte (nicht vitests `{ type, value }`). */
export interface MockFn {
  (...args: any[]): any;
  mock: { calls: any[][]; results: any[] };
  _isMockFunction: true;
  getMockName(): string;
  mockName(name: string): MockFn;
  mockImplementation(impl: (...args: any[]) => any): MockFn;
  mockImplementationOnce(impl: (...args: any[]) => any): MockFn;
  mockReturnValue(value: any): MockFn;
  mockReturnValueOnce(value: any): MockFn;
  mockResolvedValue(value: any): MockFn;
  mockResolvedValueOnce(value: any): MockFn;
  mockRejectedValue(value: any): MockFn;
  mockRejectedValueOnce(value: any): MockFn;
  /** Räumt nur die Aufrufe ab; Implementierung und Once-Warteschlange bleiben. */
  mockClear(): MockFn;
  /** Räumt Aufrufe, Once-Warteschlange und gesetzte Implementierung ab und stellt die Grundimplementierung (das Argument von `fn`) wieder her. */
  mockReset(): MockFn;
  /** Wie `mockReset` (es gibt kein Original, das wiederherzustellen wäre). */
  mockRestore(): MockFn;
}

function fn(impl?: (...args: any[]) => any): MockFn {
  let implementation = impl;
  let name = "vi.fn()";
  const once: Array<(...args: any[]) => any> = [];
  const spy = ((...args: any[]) => {
    spy.mock.calls.push(args);
    const run = once.length > 0 ? once.shift() : implementation;
    const result = run ? run(...args) : undefined;
    spy.mock.results.push(result);
    return result;
  }) as MockFn;
  spy.mock = { calls: [], results: [] };
  spy._isMockFunction = true;
  spy.getMockName = () => name;
  spy.mockName = (n) => { name = n; return spy; };
  spy.mockImplementation = (i) => { implementation = i; return spy; };
  spy.mockImplementationOnce = (i) => { once.push(i); return spy; };
  spy.mockReturnValue = (v) => { implementation = () => v; return spy; };
  spy.mockReturnValueOnce = (v) => { once.push(() => v); return spy; };
  spy.mockResolvedValue = (v) => { implementation = () => Promise.resolve(v); return spy; };
  spy.mockResolvedValueOnce = (v) => { once.push(() => Promise.resolve(v)); return spy; };
  spy.mockRejectedValue = (v) => { implementation = () => Promise.reject(v); return spy; };
  spy.mockRejectedValueOnce = (v) => { once.push(() => Promise.reject(v)); return spy; };
  spy.mockClear = () => { spy.mock.calls = []; spy.mock.results = []; return spy; };
  spy.mockReset = () => { spy.mockClear(); once.length = 0; implementation = impl; return spy; };
  spy.mockRestore = () => spy.mockReset();
  return spy;
}

// ---------------------------------------------------------------------------
// Fake DOM element. Superset of the helpers used across the five plugins.
// className-string model (image-to-markdown / vault-rag) + additive
// classList/classes/firstChild affordances (kuro-gamification).
// ---------------------------------------------------------------------------
/** Minimaler Selektor-Abgleich für `querySelectorAll` unten: Tag-Name (`input`) oder
 *  einfache Klasse (`.foo`). Bewusst KEIN CSS-Parser — nur so viel, wie die Kit-Module
 *  brauchen (die Endpunkt-Liste sperrt ihre Zeilen über `"input, button, select"`). */
function matchesSimpleSelector(node: any, selector: string): boolean {
  const s = selector.trim();
  if (!s) return false;
  if (s.startsWith(".")) return node?.hasClass?.(s.slice(1)) === true;
  return String(node?.tagName ?? "").toLowerCase() === s.toLowerCase();
}

/** `tagName` ist ein Parameter, weil die Komponenten-Konstruktoren unten echte Tags brauchen:
 *  `Setting.addText` liefert im echten Obsidian ein `<input>`, `addDropdown` ein `<select>`,
 *  `addButton` ein `<button>`. Ein pauschales `DIV` machte jedes
 *  `querySelectorAll("input, button, select")` blind — die Endpunkt-Liste sperrt ihre Zeilen
 *  genau so. */
export function makeFakeEl(tagName = "DIV"): any {
  const children: any[] = [];
  const attrs: Record<string, string> = {};
  const listeners: Record<string, Array<(...args: any[]) => void>> = {};
  let ownText = "";
  let parent: any = null;

  const style: Record<string, any> = {
    setProperty(prop: string, value: string) { style[prop] = value; },
    removeProperty(prop: string) { delete style[prop]; },
  };

  const makeChild = (tag: string, o?: any): any => {
    const c = makeFakeEl();
    c.tagName = tag.toUpperCase();
    if (o?.cls) c.className = Array.isArray(o.cls) ? o.cls.join(" ") : String(o.cls);
    if (o?.text != null) c.textContent = String(o.text);
    if (o?.attr) for (const k of Object.keys(o.attr)) c.setAttribute(k, String(o.attr[k]));
    c.parentElement = el;
    children.push(c);
    return c;
  };

  const el: any = {
    children,
    /** Wie ein Knoten ohne Dokument. Der Wächter aus code-kit (`emptiedForObjects`, ab 0.122.0) liest `ownerDocument.defaultView` und wirft bei `undefined`. */
    ownerDocument: null,
    style,
    dataset: {} as Record<string, string>,
    className: "",
    tagName: String(tagName ?? "DIV").toUpperCase(),
    _listeners: listeners,

    empty() { children.length = 0; ownText = ""; },
    /** Wie `Element.attachShadow` (0.160.0): ein eigener Knoten, dessen Text nicht in `textContent` des Elements zählt. */
    shadowRoot: null as any,
    attachShadow() { el.shadowRoot = makeFakeEl("#SHADOW-ROOT"); return el.shadowRoot; },
    detach() {},
    /** Hängt sich beim Elternknoten aus, wie im echten DOM. Nötig für Kit-Module, die
     *  Zusatz-DOM in-place wieder wegnehmen (Drittanbieter-Icon der Endpunkt-Liste). */
    remove() { parent?.removeChild?.(el); },
    /** Zählt die Aufrufe (`__focusCount`, `__selectCount`, 0.80.0): ein Dialog, der den Fokus ins Feld setzt oder die Vorbelegung markiert, ist so prüfbar. */
    focus() { el.__focusCount = (el.__focusCount ?? 0) + 1; },
    select() { el.__selectCount = (el.__selectCount ?? 0) + 1; },
    setSelectionRange(start: number, end: number) { el.selectionStart = start; el.selectionEnd = end; },
    blur() {},
    /** Wie Obsidians `hide()`/`show()` (0.85.0): setzt und löscht `style.display`, damit ein Test das Ausblenden sieht. */
    hide() { style.display = "none"; },
    show() { style.display = ""; },

    createEl: (tag: string, o?: any) => makeChild(tag, o),
    createDiv: (o?: any) => makeChild("div", o),
    createSpan: (o?: any) => makeChild("span", o),
    /** ANHÄNGEN, nicht verschieben: anders als im echten DOM bleibt ein bereits woanders
     *  hängender Knoten zusätzlich bei seinem alten Elternknoten stehen. Bewusst nicht
     *  repariert — Kit-Module hängen nur frische Knoten an. Folge für Tests: eine Aussage
     *  über die Reihenfolge der Kinder ist nur dort belastbar, wo kein Knoten umgehängt
     *  wurde (der Modell-Picker hängt seine Komponenten aus `controlEl` in den Slot um). */
    appendChild: (c: any) => { if (c && typeof c === "object") c.parentElement = el; children.push(c); return c; },
    /** `ref === null` haengt ans Ende an, wie im echten DOM; ein schon vorhandenes Kind wird verschoben (Welle 36, k9u). Fehlt `ref` im eigenen
     *  Kinder-Array, wird ebenfalls ans Ende angehaengt statt zu werfen (Fake-Element
     *  ist tolerant, kein Spezifikations-Double). */
    insertBefore: (c: any, ref: any) => {
      if (c && typeof c === "object") c.parentElement = el;
      // Ein Knoten, der schon ein Kind dieses Elements ist, wird umgehängt, nicht verdoppelt (wie im echten DOM; `appendChild` bleibt bewusst beim Anhängen).
      if (c === ref) return c;
      const alt = children.indexOf(c);
      if (alt >= 0) children.splice(alt, 1);
      const i = ref === null || ref === undefined ? -1 : children.indexOf(ref);
      if (i < 0) children.push(c); else children.splice(i, 0, c);
      return c;
    },
    removeChild: (c: any) => {
      const i = children.indexOf(c);
      if (i >= 0) children.splice(i, 1);
      if (c && typeof c === "object" && c.parentElement === el) c.parentElement = null;
      return c;
    },
    replaceChildren: (...nodes: any[]) => { children.length = 0; children.push(...nodes); },

    setText: (t: string) => { ownText = String(t ?? ""); },
    appendText: (t: string) => { ownText += String(t ?? ""); },

    addClass: (...cls: string[]) => {
      const s = el.className.split(" ").filter(Boolean);
      for (const c of cls) if (!s.includes(c)) s.push(c);
      el.className = s.join(" ");
    },
    removeClass: (...cls: string[]) => {
      el.className = el.className.split(" ").filter((x: string) => x && !cls.includes(x)).join(" ");
    },
    /** Wie Obsidians `removeClasses(string[])`: eine LISTE, keine Einzelargumente (slide-deck, Welle 19). */
    removeClasses: (cls: string[]) => el.removeClass(...cls),
    toggleClass: (cls: string, on?: boolean) => {
      const parts = el.className.split(" ").filter(Boolean).filter((p: string) => p !== cls);
      const shouldAdd = on === undefined ? !el.className.split(" ").includes(cls) : on;
      if (shouldAdd) parts.push(cls);
      el.className = parts.join(" ");
    },
    hasClass: (c: string) => el.className.split(" ").includes(c),

    setAttribute: (k: string, v: string) => { attrs[k] = String(v); },
    setAttr: (k: string, v: string) => { attrs[k] = String(v); },
    getAttribute: (k: string) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k: string) => { delete attrs[k]; },
    setCssStyles: (s: Record<string, any>) => { Object.assign(style, s); },
    setCssProps: (s: Record<string, any>) => { Object.assign(style, s); },

    /** Rekursive Nachfahren-Suche über kommagetrennte Tag-/Klassen-Selektoren.
     *  Gibt ein Array zurück (nicht NodeList) — es trägt `forEach`, mehr braucht der
     *  Aufrufer nicht. */
    querySelectorAll: (selector: string) => {
      const parts = String(selector ?? "").split(",").map((p) => p.trim()).filter(Boolean);
      const out: any[] = [];
      const walk = (node: any): void => {
        for (const c of node?.children ?? []) {
          if (parts.some((p) => matchesSimpleSelector(c, p))) out.push(c);
          walk(c);
        }
      };
      walk(el);
      return out;
    },

    /** Erster Treffer von `querySelectorAll` in Dokumentreihenfolge, sonst `null` (health-vitals, Welle 19). */
    querySelector: (selector: string) => el.querySelectorAll(selector)[0] ?? null,

    addEventListener: (event: string, cb: (...a: any[]) => void) => { (listeners[event] ??= []).push(cb); },
    removeEventListener: (event: string, cb: (...a: any[]) => void) => {
      const arr = listeners[event];
      if (arr) { const i = arr.indexOf(cb); if (i >= 0) arr.splice(i, 1); }
    },
    dispatchEvent: (evt: any) => { (listeners[evt?.type] ?? []).forEach((cb) => cb(evt)); return true; },
    /** Löst die Click-Handler mit einem Minimal-Ereignis aus (`preventDefault`/`stopPropagation`, 0.63.0): Kit-Module,
     *  die einen Klick abfangen (Kopier-Knopf im `<summary>` des Denkblocks), rufen beides ohne Prüfung auf. */
    click: () => {
      const evt = { type: "click", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
      (listeners["click"] ?? []).forEach((cb) => cb(evt));
    },

    // Permissive guard stub (markdown-presentation): refine per test if needed.
    instanceOf: (_type: any) => true,
  };

  Object.defineProperty(el, "classList", {
    value: {
      add: (...c: string[]) => el.addClass(...c),
      remove: (...c: string[]) => el.removeClass(...c),
      toggle: (c: string, force?: boolean) => el.toggleClass(c, force),
      contains: (c: string) => el.hasClass(c),
    },
    enumerable: false,
  });
  // Nicht enumerierbar: ein Elternzeiger als normale Eigenschaft machte jeden Fake-Knoten
  // zyklisch und damit in `toEqual`-Vergleichen unlesbar.
  Object.defineProperty(el, "parentElement", {
    get: () => parent,
    set: (p: any) => { parent = p ?? null; },
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(el, "parentNode", { get: () => parent, enumerable: false, configurable: true });
  Object.defineProperty(el, "classes", {
    get: () => new Set(el.className.split(" ").filter(Boolean)),
    enumerable: false,
  });
  // textContent aggregates own text + children, like the real DOM.
  Object.defineProperty(el, "textContent", {
    get: () => ownText + children.map((c: any) => c.textContent ?? "").join(""),
    set: (v: string) => { ownText = String(v ?? ""); },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(el, "innerText", {
    get: () => el.textContent,
    set: (v: string) => { ownText = String(v ?? ""); },
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(el, "firstChild", { get: () => children[0] ?? null, enumerable: false });
  Object.defineProperty(el, "firstElementChild", { get: () => children[0] ?? null, enumerable: false });
  Object.defineProperty(el, "lastChild", { get: () => children[children.length - 1] ?? null, enumerable: false });

  return el;
}

// ---------------------------------------------------------------------------
// Chainable Setting components (node-safe; no real DOM).
// ---------------------------------------------------------------------------
export class TextComponent {
  inputEl: any = makeFakeEl("INPUT");
  protected _value = "";
  onChangeCB: ((v: string) => any) | null = null;
  placeholder = "";
  disabled = false;
  constructor() {
    this.inputEl.__component = this;
  }
  getValue(): string { return this._value; }
  setValue(v: string): this { this._value = String(v ?? ""); return this; }
  setPlaceholder(p: string): this { this.placeholder = String(p ?? ""); return this; }
  setDisabled(d: boolean): this { this.disabled = Boolean(d); return this; }
  onChange(cb: (v: string) => any): this { this.onChangeCB = cb; return this; }
}
export class TextAreaComponent extends TextComponent {
  constructor() { super(); this.inputEl.tagName = "TEXTAREA"; }
}
export class SearchComponent extends TextComponent {
  clearButtonEl: any = makeFakeEl();   // im echten Obsidian ein div.search-input-clear-button
}
export class ToggleComponent {
  toggleEl: any = makeFakeEl();        // im echten Obsidian ein div.checkbox-container
  protected _value = false;
  onChangeCB: ((v: boolean) => any) | null = null;
  constructor() {
    this.toggleEl.__component = this;
  }
  getValue(): boolean { return this._value; }
  setValue(v: boolean): this { this._value = Boolean(v); return this; }
  setDisabled(_d: boolean): this { return this; }
  setTooltip(_t: string): this { return this; }
  onChange(cb: (v: boolean) => any): this { this.onChangeCB = cb; return this; }
}
export class DropdownComponent {
  selectEl: any = makeFakeEl("SELECT");
  options: Record<string, string> = {};
  protected _value = "";
  onChangeCB: ((v: string) => any) | null = null;
  constructor(containerEl?: any) {
    this.selectEl.__component = this;
    if (containerEl?.appendChild) containerEl.appendChild(this.selectEl);
  }
  addOption(value: string, display: string): this { this.options[value] = display; return this; }
  addOptions(options: Record<string, string>): this { Object.assign(this.options, options); return this; }
  getValue(): string { return this._value; }
  setValue(v: string): this { this._value = String(v ?? ""); return this; }
  setDisabled(d: boolean): this { this.selectEl.disabled = Boolean(d); return this; }   // wie Obsidian: das `<select>` trägt `disabled`
  onChange(cb: (v: string) => any): this { this.onChangeCB = cb; return this; }
}
export class SliderComponent {
  sliderEl: any = makeFakeEl("INPUT");   // im echten Obsidian ein input[type=range]
  protected _value = 0;
  limits: [number, number, number] = [0, 100, 1];
  onChangeCB: ((v: number) => any) | null = null;
  constructor() {
    this.sliderEl.__component = this;
  }
  setLimits(min: number, max: number, step: number): this { this.limits = [min, max, step]; return this; }
  getValue(): number { return this._value; }
  setValue(v: number): this { this._value = Number(v); return this; }
  setDynamicTooltip(): this { return this; }
  /** Aufgezeichnet (Welle 42): ab Obsidian 1.13 steht der Wert neben dem Regler, die Beschriftung kommt aus dieser Funktion. */
  displayFormat: ((v: number) => string) | null = null;
  setDisplayFormat(f: (v: number) => string): this { this.displayFormat = f; return this; }
  setDisabled(_d: boolean): this { return this; }
  onChange(cb: (v: number) => any): this { this.onChangeCB = cb; return this; }
}
export class ButtonComponent {
  buttonEl: any = makeFakeEl("BUTTON");
  clickCB: (() => any) | null = null;
  textValue = "";
  /** Zuletzt gesetzter Tooltip-Text — aufgezeichnet statt verworfen, damit Konsumenten
   *  belegen können, WAS an einem Knopf hängt (der echte Obsidian schreibt ihn ins DOM). */
  tooltip = "";
  ctaSet = false;
  warningSet = false;
  destructiveSet = false;
  constructor(containerEl?: any) {
    if (containerEl?.appendChild) containerEl.appendChild(this.buttonEl);
    this.buttonEl.__component = this;
  }
  setButtonText(t: string): this { this.textValue = String(t ?? ""); return this; }
  /** Aufgezeichnet (Welle 42): ein Zustands-Knopf (Geheimnis zeigen) trägt den Zustand im Zeichen. */
  iconName = "";
  setIcon(i: string): this { this.iconName = String(i ?? ""); return this; }
  setClass(_c: string): this { return this; }
  setCta(): this { this.ctaSet = true; return this; }
  /** @deprecated ab Obsidian 1.13 — Pendant zur echten API, damit Konsumenten den Feature-Check testen können. */
  setWarning(): this { this.warningSet = true; return this; }
  /** Seit Obsidian 1.13. */
  setDestructive(): this { this.destructiveSet = true; return this; }
  setTooltip(t: string): this { this.tooltip = String(t ?? ""); return this; }
  /** Aufgezeichnet (0.110.0): die Systemprompt-Zeile sperrt „Mitgelieferten Prompt bearbeiten“ bei eigenem Text. */
  disabled = false;
  setDisabled(d: boolean): this { this.disabled = Boolean(d); return this; }
  onClick(cb: () => any): this { this.clickCB = cb; return this; }
}
export class ExtraButtonComponent {
  extraSettingsEl: any = makeFakeEl();   // im echten Obsidian ein div.clickable-icon (kennt kein `disabled`)
  clickCB: (() => any) | null = null;
  /** Icon- und Tooltip-Wert werden aufgezeichnet, nicht verworfen: an einem Icon-Knopf ist
   *  der Tooltip der EINZIGE Text, und Kit-Module setzen dort Zusammensetzungen
   *  („<Hinweis> · <Knopf>", s. renderModelPicker). Ohne Aufzeichnung ist das ungetestet. */
  iconName = "";
  tooltip = "";
  setIcon(i: string): this { this.iconName = String(i ?? ""); return this; }
  setTooltip(t: string): this { this.tooltip = String(t ?? ""); return this; }
  setDisabled(_d: boolean): this { return this; }
  onClick(cb: () => any): this { this.clickCB = cb; return this; }
}

// ---------------------------------------------------------------------------
// File-system stubs.
// ---------------------------------------------------------------------------
export class TFile {
  path: string;
  name: string;
  basename: string;
  extension: string;
  stat: { ctime: number; mtime: number; size: number } = { ctime: 0, mtime: 0, size: 0 };
  vault: any = null;
  parent: any = null;
  constructor(path = "", extension?: string) {
    this.path = path;
    const base = path.split("/").pop() ?? path;
    this.name = base;
    const dot = base.lastIndexOf(".");
    this.basename = dot > 0 ? base.slice(0, dot) : base;
    this.extension = extension ?? (dot > 0 ? base.slice(dot + 1) : "md");
  }
}
export class TFolder {
  path: string;
  name: string;
  children: any[] = [];
  parent: any = null;
  vault: any = null;
  constructor(path = "") { this.path = path; this.name = path.split("/").pop() ?? path; }
  isRoot(): boolean { return this.path === "" || this.path === "/"; }
}
export class TAbstractFile {
  path = "";
  name = "";
  vault: any = null;
  parent: any = null;
}

// ---------------------------------------------------------------------------
// Keymap scope (json_viewer).
// ---------------------------------------------------------------------------
export class Scope {
  keys: Array<{ modifiers: string[] | null; key: string | null; handler: any }> = [];
  constructor(public parent?: Scope) {}
  register(modifiers: string[] | null, key: string | null, handler: any): any {
    this.keys.push({ modifiers, key, handler });
    return handler;
  }
  unregister(_handler: any): void {}
}

// ---------------------------------------------------------------------------
// Notice (json_viewer's instrumented superset).
// ---------------------------------------------------------------------------
export class Notice {
  static instances: Notice[] = [];
  noticeEl: any = makeFakeEl();
  constructor(public message: any = "", public timeout?: number) { Notice.instances.push(this); }
  setMessage(message: any): this { this.message = message; return this; }
  hide(): void {}
}

// ---------------------------------------------------------------------------
// Plugin (5/5 superset).
// ---------------------------------------------------------------------------
export class Plugin {
  app: any;
  manifest: any;
  views: Record<string, any> = {};
  commands: any[] = [];
  settingTabs: any[] = [];
  postprocessors: Record<string, any> = {};
  /** `data.json` als Text, `null`: keine Datei. Wie Obsidian 1.16.2: `loadData` liefert jedes Mal ein neues Objekt, `null` ohne Datei und `undefined` (ohne Wurf), wenn der Text kein JSON ist
   *  (halb geschrieben, leer, Konfliktmarken). Ein Test setzt hier die beschädigte Datei. */
  dataFile: string | null = null;
  /** Dasselbe als Objekt; ältere Tests setzen und lesen es so. */
  private get storedData(): any { return this.dataFile === null ? null : JSON.parse(this.dataFile); }
  private set storedData(data: any) { this.dataFile = data === null ? null : JSON.stringify(data, undefined, 2); }
  constructor(app?: any, manifest?: any) {
    this.app = app ?? {};
    this.manifest = manifest ?? { id: "mock-plugin", name: "Mock Plugin", version: "1.0.0" };
  }
  onload(): void {}
  onunload(): void {}
  async loadData(): Promise<any> {
    if (this.dataFile === null) return null;
    try { return JSON.parse(this.dataFile); } catch { return undefined; }
  }
  /** `true`: jedes Speichern geht still verloren, wie in Obsidian 1.16.2 bei einem Schreibfehler (`writeJson` fängt ihn, `saveData` endet ohne Fehler, `data.json` bleibt wie vorher). */
  dropSaves = false;
  async saveData(data: any): Promise<void> { if (!this.dropSaves) this.dataFile = JSON.stringify(data, undefined, 2); }
  addCommand(cmd: any): any { this.commands.push(cmd); return cmd; }
  removeCommand(id: string): void { this.commands = this.commands.filter((cmd) => cmd.id !== id); }
  addRibbonIcon(_icon: string, _title: string, _cb: any): any { return makeFakeEl(); }
  addStatusBarItem(): any { return makeFakeEl(); }
  /** Wie Obsidian 1.15.1: der Tab steht danach auch unter `plugin.settingTab`. Eine reine Getter-Eigenschaft dort liesse `onload` abbrechen (calendar-notes, Welle 42). */
  addSettingTab(tab: any): void { this.settingTabs.push(tab); (this as any).settingTab = tab; }
  registerView(type: string, factory: any): void { this.views[type] = factory; }
  /** Angemeldete Bases-Ansichten nach Typ (Obsidian ≥ 1.10); ein Test ruft die `factory` selbst. */
  basesViews: Record<string, any> = {};
  registerBasesView: any = (type: string, registration: any): boolean => { this.basesViews[type] = registration; return true; };
  registerExtensions(_ext: string[], _viewType: string): void {}
  registerMarkdownCodeBlockProcessor(lang: string, handler: any): any { this.postprocessors[lang] = handler; return handler; }
  registerMarkdownPostProcessor(handler: any): any { return handler; }
  /** Die angemeldeten CodeMirror-Erweiterungen, je Aufruf ein Eintrag (die Mock-App hat keinen Editor, der sie lädt). */
  editorExtensions: unknown[] = [];
  registerEditorExtension(extension: unknown): void { this.editorExtensions.push(extension); }
  registerEvent(_evt: any): void {}
  /** Abmelde-Rückrufe des Plugins (`Component.register`); ein Test ruft sie auf, um das Entladen nachzustellen. */
  registered: Array<() => unknown> = [];
  register(cb: () => unknown): void { this.registered.push(cb); }
  registerDomEvent(..._args: any[]): void {}
  registerInterval(id: number): number { return id; }
  // Weitere Methoden der Basisklasse `Component` (im echten Obsidian erbt `Plugin` sie; `class Component` steht weiter unten, daher hier nachgetragen, ohne Wirkung wie dort). `register` und `registered` stehen darüber.
  addChild<T>(child: T): T { return child; }
  load(): void {}
  unload(): void {}
  /** CLI-Handler nach Befehlsname (`registerCliHandler`, Obsidian ≥ 1.12.2). Ein Test ruft sie mit {@link runCli} auf. Wer eine App ohne
   *  die API nachstellt (unter 1.12.2), setzt die Methode am Exemplar auf `undefined`. */
  cliHandlers: Record<string, { description: string; flags: Record<string, { value?: string; description: string; required?: boolean }> | null; handler: (params: Record<string, string>) => string | Promise<string> }> = {};
  /** Wie Obsidian: ein schon angemeldeter Befehlsname wirft, im gemessenen Wortlaut (Obsidian 1.16.0, Linie cli-shell 2026-12-04). */
  registerCliHandler(command: string, description: string, flags: any, handler: any): void {
    if (Object.prototype.hasOwnProperty.call(this.cliHandlers, command)) throw new Error(`Command "${command}" is already registered as a handler.`);
    this.cliHandlers[command] = { description, flags: flags ?? null, handler };
  }
  __protocolHandlers: Record<string, (params: Record<string, string>) => void> = {};
  registerObsidianProtocolHandler(action: string, handler: (params: Record<string, string>) => any): void {
    this.__protocolHandlers[action] = handler;
  }
}

export class PluginSettingTab {
  app: any;
  plugin: any;
  containerEl: any = makeFakeEl();
  constructor(app?: any, plugin?: any) { this.app = app; this.plugin = plugin; }
  /** Wie an Obsidian 1.15.1 gemessen (Pilot `settings-ohne-display`): `update()` liest `getSettingDefinitions()` neu nach `settingItems`; bei nichtleerer Liste ruft der Host `display()` nie.
   *  Gezeichnet wird im Mock nichts: ein Test, der die Seite sehen will, zeichnet die Definitionen selbst (etwa mit `renderSettingDefinitions` ins Fake-DOM). */
  settingItems: any[] = [];
  update(): void { const defs = (this as any).getSettingDefinitions?.(); this.settingItems = Array.isArray(defs) ? defs : []; }
  refreshDomState(): void {}
  /** Nur die Signatur des echten Typs (deprecated seit 1.13); der Host ruft sie bei Definitionen nicht. */
  display(): void {}
  hide(): void {}
}

/** Basis einer Unterseite (`page`-Fabrik eines Einstellungs-Tabs, seit 1.13). Der Mock zeichnet nichts: ein Test ruft `display()` selbst und liest `containerEl`. */
export class SettingPage {
  rootEl: any = makeFakeEl();
  titlebarEl: any = makeFakeEl();
  containerEl: any = makeFakeEl();
  title = "";
  display(): void {}
  hide(): void {}
}

// ---------------------------------------------------------------------------
// Setting: chainable; every add* INVOKES its callback with a chainable
// component (powerful superset over kuro/markdown which skipped the call).
// ---------------------------------------------------------------------------
export class Setting {
  static __last: Setting | null = null;
  settingEl: any;
  /** Der Control-Teilbaum der Zeile (im echten Obsidian `.setting-item-control`).
   *  Kit-Module zeichnen dort Zusatz-DOM neben die `add*`-Komponenten — die Endpunkt-Liste
   *  etwa Status-Icon, Rollenzeile, Warn-/Drittanbieter-Icon und den Modell-Slot. */
  controlEl: any;
  /** Beschreibungsbereich der Zeile (im echten Obsidian `.setting-item-description`); Zusatz-DOM unter der Beschreibung, etwa ein Hinweis, der Form und Text trägt. */
  descEl: any;
  /** Textbereich der Zeile (`.setting-item-info`) und darin der Name (`.setting-item-name`): Kit-Module zeichnen dort einen Status neben den Namen und
   *  unterscheiden einen Klick auf den Text von einem Klick auf einen Knopf. `setName` bleibt ein reiner Merker (`nameValue`). */
  infoEl: any;
  nameEl: any;
  components: any[] = [];
  nameValue = "";
  descValue = "";
  constructor(public containerEl: any) {
    this.settingEl = containerEl?.createDiv ? containerEl.createDiv({ cls: "setting-item" }) : makeFakeEl();
    this.settingEl.__setting = this;
    // Fallback für minimale Container-Doubles in Bestandstests (`{ createDiv: () => ({}) }`):
    // deren settingEl kann selbst kein createDiv — controlEl bleibt dann losgelöst, statt zu werfen.
    this.controlEl = this.settingEl?.createDiv
      ? this.settingEl.createDiv({ cls: "setting-item-control" })
      : makeFakeEl();
    this.descEl = makeFakeEl();   // losgelöst wie im Fallback oben: kein Kind von settingEl, damit Tests, die dessen Kinder zählen, unberührt bleiben
    this.infoEl = makeFakeEl();   // ebenso losgelöst aus der Kinderliste, kennt aber seinen Elternknoten
    this.nameEl = makeFakeEl();
    this.infoEl.appendChild(this.nameEl);
    this.infoEl.appendChild(this.descEl);
    this.infoEl.parentElement = this.settingEl;
    Setting.__last = this;
  }
  /** Wie im echten Obsidian landen die `add*`-Elemente in controlEl, nicht direkt in
   *  settingEl — sonst stünde das Zusatz-DOM (controlEl) neben statt zwischen ihnen. */
  private attach(el: any): void {
    if (el?.appendChild && this.controlEl?.appendChild) this.controlEl.appendChild(el);
  }
  setName(name: any): this { this.nameValue = String(name ?? ""); return this; }
  setDesc(desc: any): this { this.descValue = String(desc ?? ""); return this; }
  setHeading(): this { return this; }
  setClass(_c: string): this { return this; }
  setTooltip(_t: string): this { return this; }
  setDisabled(_d: boolean): this { return this; }
  addText(cb: (c: TextComponent) => any): this { const c = new TextComponent(); this.components.push(c); this.attach(c.inputEl); cb(c); return this; }
  addTextArea(cb: (c: TextAreaComponent) => any): this { const c = new TextAreaComponent(); this.components.push(c); this.attach(c.inputEl); cb(c); return this; }
  addSearch(cb: (c: SearchComponent) => any): this { const c = new SearchComponent(); this.components.push(c); this.attach(c.inputEl); cb(c); return this; }
  addToggle(cb: (c: ToggleComponent) => any): this { const c = new ToggleComponent(); this.components.push(c); this.attach(c.toggleEl); cb(c); return this; }
  addDropdown(cb: (c: DropdownComponent) => any): this { const c = new DropdownComponent(); this.components.push(c); this.attach(c.selectEl); cb(c); return this; }
  addSlider(cb: (c: SliderComponent) => any): this { const c = new SliderComponent(); this.components.push(c); this.attach(c.sliderEl); cb(c); return this; }
  addButton(cb: (c: ButtonComponent) => any): this { const c = new ButtonComponent(); this.components.push(c); this.attach(c.buttonEl); cb(c); return this; }
  addExtraButton(cb: (c: ExtraButtonComponent) => any): this { const c = new ExtraButtonComponent(); this.components.push(c); this.attach(c.extraSettingsEl); cb(c); return this; }
  addMomentFormat(cb: (c: TextComponent) => any): this { const c = new TextComponent(); this.components.push(c); this.attach(c.inputEl); cb(c); return this; }
}

// ---------------------------------------------------------------------------
// Editor double.
// ---------------------------------------------------------------------------
/** Ein kleiner, ehrlicher Editor auf echtem Text: Zeilen, Cursor und Auswahl sind
 *  ausgerechnet, keine Konstanten. Adapter, die `lineCount()`/`getLine()`/`getSelection()`
 *  lesen, messen damit ihre eigene Rechnung statt der des Doubles.
 *
 *  Cursor-Vokabel wie in Obsidian: gespeichert sind `anchor` (wo die Auswahl begann) und
 *  `head` (wo sie endet); `from`/`to` sind daraus sortiert, `getCursor()` ohne Argument
 *  liefert den Kopf. */
export function makeFakeEditor(initial = ""): any {
  let value = initial;
  let anchor = { line: 0, ch: 0 };
  let head = { line: 0, ch: 0 };
  const lines = () => value.split("\n");
  const posToOffset = (pos: any) => {
    const ls = lines();
    const line = Math.max(0, Math.min(pos?.line ?? 0, ls.length - 1));
    let off = 0;
    for (let i = 0; i < line; i++) off += (ls[i] ?? "").length + 1;
    return off + Math.max(0, Math.min(pos?.ch ?? 0, (ls[line] ?? "").length));
  };
  const offsetToPos = (offset: number) => {
    const ls = lines();
    let rest = Math.max(0, Math.min(offset, value.length));
    for (let i = 0; i < ls.length; i++) {
      const len = (ls[i] ?? "").length;
      if (rest <= len) return { line: i, ch: rest };
      rest -= len + 1;
    }
    return { line: ls.length - 1, ch: (ls[ls.length - 1] ?? "").length };
  };
  const sortiert = () => (posToOffset(anchor) <= posToOffset(head) ? [anchor, head] : [head, anchor]);
  return {
    getValue: () => value,
    setValue: (v: string) => { value = v; anchor = { line: 0, ch: 0 }; head = { line: 0, ch: 0 }; },
    lineCount: () => lines().length,
    lastLine: () => lines().length - 1,
    getLine: (n: number) => lines()[n] ?? "",
    getCursor: (which?: string) => {
      const [von, bis] = sortiert();
      if (which === "anchor") return { ...anchor };
      if (which === "from") return { ...(von as any) };
      if (which === "to") return { ...(bis as any) };
      return { ...head };
    },
    setCursor: (pos: any, ch?: number) => {
      const p = typeof pos === "number" ? { line: pos, ch: ch ?? 0 } : { ...pos };
      anchor = p; head = { ...p };
    },
    setSelection: (von: any, bis?: any) => { anchor = { ...von }; head = { ...(bis ?? von) }; },
    somethingSelected: () => posToOffset(anchor) !== posToOffset(head),
    getSelection: () => {
      const [von, bis] = sortiert();
      return value.slice(posToOffset(von), posToOffset(bis));
    },
    getRange: (von: any, bis: any) => value.slice(posToOffset(von), posToOffset(bis)),
    replaceSelection: (text: string) => {
      const [von, bis] = sortiert();
      const a = posToOffset(von);
      value = value.slice(0, a) + text + value.slice(posToOffset(bis));
      const ende = offsetToPos(a + text.length);
      anchor = { ...ende }; head = { ...ende };
    },
    replaceRange: (text: string, von: any, bis?: any) => {
      const a = posToOffset(von);
      const b = bis === undefined ? a : posToOffset(bis);
      value = value.slice(0, Math.min(a, b)) + text + value.slice(Math.max(a, b));
    },
    posToOffset,
    offsetToPos,
    focus: () => {},
    refresh: () => {},
  };
}

// ---------------------------------------------------------------------------
// Views & modals.
// ---------------------------------------------------------------------------
export class ItemView {
  app: any;
  leaf: any;
  contentEl: any = makeFakeEl();
  containerEl: any = makeFakeEl();
  constructor(leaf?: any) { this.leaf = leaf; this.app = leaf?.app ?? {}; }
  getViewType(): string { return "mock-view"; }
  getDisplayText(): string { return ""; }
  getIcon(): string { return "document"; }
  onOpen(): Promise<void> { return Promise.resolve(); }
  onClose(): Promise<void> { return Promise.resolve(); }
  registerEvent(_evt: any): void {}
  addAction(_icon: string, _title: string, _cb: any): any { return makeFakeEl(); }
}

/** Ansicht MIT Datei. In Obsidian die Basis jeder Notiz-Ansicht; Adapter, die Tabs
 *  einsammeln, pruefen genau darauf (`view instanceof FileView && view.file !== null`),
 *  weil eine Ansicht ohne Datei keine Notiz ist. */
export class FileView extends ItemView {
  file: any = null;
  allowNoFile = false;
  getViewType(): string { return "file-view"; }
  async onLoadFile(_file: any): Promise<void> {}
  async onUnloadFile(_file: any): Promise<void> {}
}

// DOKUMENTIERTE ABWEICHUNG von der echten Hierarchie: dort ist
// `MarkdownView extends TextFileView`. Hier haengen beide direkt unter FileView, weil
// TextFileViews `addAction`-Override eine Mock-Erweiterung fuer Kopfzeilen-Tests ist und
// kein Obsidian-Verhalten — sie unter MarkdownView zu ziehen, aenderte stillschweigend
// das Verhalten in jedem Consumer, der MarkdownView.addAction() misst. Der Vertrag, auf
// den Adapter pruefen (`instanceof FileView`, `.file`), stimmt in beiden Formen.
export class MarkdownView extends FileView {
  editor: any = makeFakeEditor();
  getMode(): string { return "source"; }
  getViewType(): string { return "markdown"; }
  setViewData(text: string, _clear: boolean): void { this.editor.setValue?.(text); }
  requestSave(): void {}
}

/** Laden, Speichern und Schließen wie Obsidian 1.16.2 (`app.js`): `data` ist vor dem ersten Laden `null`; `save` schreibt nur,
 *  wenn sich der Text gegenüber dem geladenen geändert hat, und `save(true)` räumt danach auf; `onClose` entlädt die Datei
 *  und speichert dabei. Der BOM-Abzug beim Lesen ist Sache des Vaults, den der Test stellt. */
export class TextFileView extends FileView {
  data: string = null as unknown as string;
  lastSavedData: string | null = null;
  async loadFile(file: any): Promise<boolean> {
    const old = this.file;
    if (old === file) return false;
    if (old) await this.onUnloadFile(old);
    this.file = null;
    if (!file) return true;
    this.file = file;
    try {
      await this.onLoadFile(file);
    } catch {
      this.file = null;
      return true;
    }
    return true;
  }
  override async onLoadFile(file: any): Promise<void> {
    const text: string = await this.app.vault.read(file);
    if (file !== this.file) return;
    this.lastSavedData = text;
    this.data = text;
    this.setViewData(text, true);
  }
  override async onUnloadFile(_file: any): Promise<void> { await this.save(true); }
  private saveQueue: Promise<void> = Promise.resolve();
  /** Wie Obsidian nacheinander; ein gescheitertes Schreiben gilt nicht als gespeichert, eine gelöschte Datei wird nicht geschrieben. */
  save(clear?: boolean): Promise<void> {
    const run = this.saveQueue.then(() => this.saveNow(clear));
    this.saveQueue = run.catch(() => undefined);
    return run;
  }
  private async saveNow(clear?: boolean): Promise<void> {
    const file = this.file;
    if (!file || (file as { deleted?: boolean }).deleted) return;
    const data = this.getViewData();
    if (this.lastSavedData === null || this.lastSavedData === data) return;
    this.data = data;
    const before = this.lastSavedData;
    this.lastSavedData = data;
    try {
      await this.app.vault.modify(file, data);
    } catch (e) {
      this.lastSavedData = before;
      throw e;
    }
    if (clear) {
      this.data = null as unknown as string;
      this.lastSavedData = null;
      this.clear();
    }
  }
  async onClose(): Promise<void> { await this.loadFile(null); }
  actionsEl: any = makeFakeEl();
  saveCount = 0;
  addAction(icon: string, title: string, cb: (e?: any) => void): any {
    const btn = makeFakeEl();
    btn.setAttribute("aria-label", title);
    btn.dataset.icon = icon;
    btn.addEventListener("click", (e: any) => cb(e));
    this.actionsEl.appendChild(btn);
    return btn;
  }
  getViewData(): string { return this.data; }
  setViewData(data: string, _clear: boolean): void { this.data = data; }
  clear(): void { this.data = ""; }
  requestSave(): void { this.saveCount += 1; }
}

export class Modal {
  static __last: Modal | null = null;
  app: any;
  contentEl: any = makeFakeEl();
  titleEl: any = makeFakeEl();
  modalEl: any = makeFakeEl();
  scope: any = new Scope();
  constructor(app?: any) { this.app = app; Modal.__last = this; }
  open(): void { this.onOpen(); }
  close(): void { this.onClose(); }
  onOpen(): void {}
  onClose(): void {}
  setTitle(_t: string): this { return this; }
  setContent(_c: any): this { return this; }
}

export class WorkspaceLeaf {
  view: any = null;
  app: any = {};
  /** Der Knoten, unter dem dieses Leaf haengt — vom Test gesetzt (z.B. auf
   *  `app.workspace.leftSplit`). Ohne parent wurzelt ein Leaf in sich selbst. */
  parent: any = null;
  /** Der zuletzt gesetzte View-State. Hier steht bei restaurierten, noch nicht besuchten
   *  Tabs der Dateipfad (`state.file`) — sie sind DeferredViews ohne `view.file`. */
  __state: any = {};
  async setViewState(state: any): Promise<void> {
    if (state?.type) this.view = { ...(this.view ?? {}), type: state.type };
    this.__state = { ...(state ?? {}) };
  }
  getViewState(): any { return { ...this.__state }; }
  /** Wurzel der parent-Kette. Adapter unterscheiden damit Tabs (wurzeln im `rootSplit`)
   *  von Seitenleisten-Ansichten (wurzeln im `leftSplit`/`rightSplit`). */
  getRoot(): any {
    let node: any = this.parent;
    if (!node) return this;
    while (node.parent) node = node.parent;
    return node;
  }
  async openFile(_file: any): Promise<void> {}
  setEphemeralState(_state: any): void {}
  getDisplayText(): string { return ""; }
  detach(): void {}
}

// ---------------------------------------------------------------------------
// vault-rag extensions.
// ---------------------------------------------------------------------------
export abstract class AbstractInputSuggest<T> {
  constructor(protected app: any, protected inputEl: any) {
    if (this.inputEl) this.inputEl.__folderSuggestAttached = true;
  }
  abstract getSuggestions(query: string): T[] | Promise<T[]>;
  abstract renderSuggestion(value: T, el: any): void;
  selectSuggestion(_value: T, _evt?: any): void { this.close(); }
  setValue(v: string): void { if (this.inputEl) this.inputEl.value = v; }
  getValue(): string { return this.inputEl?.value ?? ""; }
  onSelect(_cb: (value: T, evt?: any) => any): this { return this; }
  open(): void {}
  close(): void {}
}

export class FuzzySuggestModal<T> {
  app: any;
  inputEl: { value: string } = { value: "" };
  // Test affordance: last constructed instance, so a test can drive choose/close.
  static __instance: any = null;
  constructor(app?: any) {
    this.app = app;
    (this.constructor as any).__instance = this;
    FuzzySuggestModal.__instance = this;
  }
  setPlaceholder(_s: string): this { return this; }
  setInstructions(_i: any): this { return this; }
  getItems(): T[] { return []; }
  getItemText(item: T): string { return String(item); }
  onChooseItem(_item: T, _evt?: any): void {}
  renderSuggestion(_item: any, _el: any): void {}
  open(): void {}
  close(): void {}
  onOpen(): void {}
  onClose(): void {}
  // Test affordances (not in real Obsidian): simulate choose / dismiss.
  __choose(item: T): void { this.onChooseItem(item); }
  __close(): void { this.onClose(); }
}

/** `SuggestModal<T>` (slide-deck, Welle 19): im echten Obsidian ein Modal mit Eingabefeld und Vorschlagsliste. Ohne die Klasse
 *  bricht ein Import, der von ihr erbt, mit „Class extends value undefined“. Anders als `FuzzySuggestModal` (hier ohne Modal-Basis)
 *  erbt sie von `Modal`; `open()`/`close()` tun nichts, wie in der Hand-Kopie, aus der sie stammt. */
export class SuggestModal<T> extends Modal {
  /** Mit `dispatchEvent` (Chat-Verlauf, 0.73.0): der Dialog zeichnet seine Liste über ein `input`-Ereignis des Feldes neu; der Stub merkt sich die Typen in `__events`. */
  inputEl: { value: string; dispatchEvent(e: { type: string }): boolean } = {
    value: "",
    dispatchEvent: (e) => { this.__events.push(e.type); return true; },
  };
  /** Wie im echten Obsidian: 100 Zeilen, `0` hebt die Kappung auf. Der Stub kappt nichts, ein Test liest den Wert. */
  limit = 100;
  emptyStateText = "No results found.";
  resultContainerEl: any = makeFakeEl();
  /** Letzte gebaute Instanz, damit ein Test sie erreicht, wenn das Plugin sie selbst baut. */
  static __instance: any = null;
  /** Typen der Ereignisse, die der Dialog am Eingabefeld ausgelöst hat. */
  __events: string[] = [];
  /** Zuletzt gesetzte Anweisungszeile (`setInstructions`). */
  __instructions: Array<{ command: string; purpose: string }> = [];
  /** Das „markierte“ Element für `selectActiveSuggestion`; der Test setzt es (der Stub zeichnet keine Liste). */
  __active: T | undefined = undefined;
  constructor(app?: any) {
    super(app);
    (this.constructor as any).__instance = this;
    SuggestModal.__instance = this;
  }
  setPlaceholder(_s: string): this { return this; }
  setInstructions(i: Array<{ command: string; purpose: string }>): this { this.__instructions = i; return this; }
  getSuggestions(_query: string): T[] | Promise<T[]> { return []; }
  renderSuggestion(_value: T, _el: any): void {}
  /** Wie Obsidian (Programmtext 1.15.0): die Wahl SCHLIESST den Dialog und ruft dann `onChooseSuggestion`. */
  selectSuggestion(value: T, evt: any): void { this.close(); this.onChooseSuggestion(value, evt); }
  selectActiveSuggestion(evt: any): void { if (this.__active !== undefined) this.selectSuggestion(this.__active, evt); }
  onChooseSuggestion(_value: T, _evt?: any): void {}
  open(): void {}
  close(): void {}
  onOpen(): void {}
  onClose(): void {}
}

// ---------------------------------------------------------------------------
// Menus (json_viewer).
// ---------------------------------------------------------------------------
export class MenuItem {
  titleText = "";
  iconName = "";
  disabled = false;
  warning = false;
  checked = false;
  section = "";
  clickHandler: (() => void) | null = null;
  submenu: Menu | null = null;
  setTitle(t: string): this { this.titleText = String(t); return this; }
  setIcon(i: string): this { this.iconName = i; return this; }
  setDisabled(d: boolean): this { this.disabled = d; return this; }
  setWarning(w: boolean): this { this.warning = w; return this; }
  setChecked(c: boolean): this { this.checked = c; return this; }
  setSection(s: string): this { this.section = s; return this; }
  onClick(cb: () => void): this { this.clickHandler = cb; return this; }
  setSubmenu(): Menu { this.submenu = new Menu(); return this.submenu; }
}
export class Menu {
  static instances: Menu[] = [];
  items: MenuItem[] = [];
  separatorCount = 0;
  shown = false;
  constructor() { Menu.instances.push(this); }
  addItem(cb: (item: MenuItem) => void): this { const item = new MenuItem(); cb(item); this.items.push(item); return this; }
  addSeparator(): this { this.separatorCount += 1; return this; }
  showAtMouseEvent(_e: any): this { this.shown = true; return this; }
  showAtPosition(_p: any): this { this.shown = true; return this; }
  hide(): this { this.shown = false; return this; }
  onHide(_cb: () => void): this { return this; }
}

// ---------------------------------------------------------------------------
// Free functions & consts.
// ---------------------------------------------------------------------------
/** Wie Obsidian: Titel einer Fuzzy-Zeile mit hervorgehobenen Treffern. Der Stub setzt nur den Text. */
export function renderResults(el: any, text: string, _result: unknown, _offset?: number): void {
  el.setText(text);
}

export function setIcon(el: any, iconId: string): void {
  if (!el) return;
  if (el.dataset) el.dataset.icon = iconId;
  el.setAttribute?.("data-icon", iconId);
}
/** Das echte Obsidian schreibt `aria-label` (gemessen an 1.15.1); `data-tooltip` ist eine Zutat des Mocks, die bestehende Tests lesen. */
export function setTooltip(el: any, tooltip: string): void {
  el.setAttribute?.("aria-label", tooltip);
  el.setAttribute?.("data-tooltip", tooltip);
}
let mockLanguage = "en";
/** Die Sprache, die `getLanguage()` liefert (Standard `en`); ohne Argument oder mit leerem Text zurück auf `en`. Für Konsumenten, die die Obsidian-Sprache lesen
 *  (`detectLang`, Seeding in der Oberflächensprache) und ihre deutschen Zweige prüfen. Nach dem Test zurücksetzen (`afterEach(() => __setMockLanguage())`). */
export function __setMockLanguage(lang?: string): void { mockLanguage = lang === undefined || lang === "" ? "en" : lang; }
export function getLanguage(): string { return mockLanguage; }

/** `Keymap.isModEvent` nach Obsidians Regel (Welle 38, `open-note`): Mittelklick oder Mod (Strg/Cmd) → `"tab"`, Mod+Alt → `"split"`, Mod+Alt+Umschalt → `"window"`, sonst `false`. */
export class Keymap {
  static isModEvent(evt?: any): "tab" | "split" | "window" | boolean {
    if (!evt) return false;
    if (evt.button === 1) return "tab";
    const mod = Boolean(evt.ctrlKey || evt.metaKey);
    if (!mod) return false;
    if (evt.altKey && evt.shiftKey) return "window";
    if (evt.altKey) return "split";
    return "tab";
  }
}
/** `parseLinktext` wie Obsidian: der Unterpfad beginnt am ersten `#` und behält es (`"A#B"` → `{ path: "A", subpath: "#B" }`). */
export function parseLinktext(linktext: string): { path: string; subpath: string } {
  const i = linktext.indexOf("#");
  return i < 0 ? { path: linktext, subpath: "" } : { path: linktext.slice(0, i), subpath: linktext.slice(i) };
}

// ---------------------------------------------------------------------------
// Welle 19: Zusätze aus den Hand-Kopien (calendar-notes, health-vitals/vault-rag).
// ---------------------------------------------------------------------------
// Der Mock hat keine Importe (er wird einzeln vendort), darum liest er den Block selbst: dieselbe zeilenweise Regel wie `locateFrontmatter` (src/pure/frontmatter.ts), gemessen an Obsidian
// (`pilot/frontmatter-leser.ts`, Tabelle im Kopf von frontmatter.ts): öffnender Zaun genau `---` in Zeile 1, schließend die ERSTE Zeile, die genau `---` ist (`---x` und `---` mit Leerraum dahinter nicht), zwei Zaunzeilen nacheinander sind ein
// leerer Block, das Dateiende darf die schließende Zeile beenden. `tests/frontmatter-leser.test.ts` hält beide Leser auf denselben Dokumenten gleich. Nicht gebaut: YAML lesen.
function mockLocateFrontmatter(content: string): { from: number; raw: string; bodyFrom: number } | null {
  const first = /^---\r?\n/.exec(content);
  if (!first) return null;
  const from = first[0].length;
  let pos = from;
  for (;;) {
    const nl = content.indexOf("\n", pos);
    const lineEnd = nl === -1 ? content.length : nl;
    const line = content.slice(pos, content[lineEnd - 1] === "\r" && lineEnd > pos ? lineEnd - 1 : lineEnd);
    if (/^---$/.test(line)) {
      const bodyFrom = nl === -1 ? content.length : nl + 1;
      return { from, raw: pos === from ? "" : content.slice(from, pos - (content[pos - 2] === "\r" ? 2 : 1)), bodyFrom };
    }
    if (nl === -1) return null;
    pos = nl + 1;
  }
}

/** Wie Obsidian (gelesen an 1.16.2): `#^block`, `#Überschrift`, `#Ober#Unter`; Fußnoten fehlen hier. `null`, wenn der Teil nicht im Zwischenspeicher steht. */
export function resolveSubpath(cache: any, subpath: string): any {
  const parts = subpath.split("#").filter((p) => p !== "");
  const [first = ""] = parts;
  if (parts.length === 1 && first.startsWith("^")) {
    const id = first.slice(1).toLowerCase();
    const block = Object.entries(cache?.blocks ?? {}).find(([key]) => key.toLowerCase() === id)?.[1] as any;
    if (block === undefined) return null;
    const list = (cache.listItems ?? []).find((l: any) => l.id?.toLowerCase() === id) ?? null;
    return { type: "block", block, list, start: block.position.start, end: block.position.end };
  }
  const plain = (t: string): string => t.replace(/[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  let level = 0;
  let current: any = null;
  let next: any = null;
  let at = 0;
  for (const heading of cache?.headings ?? []) {
    if (current !== null && heading.level <= level) { next = heading; break; }
    if (current === null && heading.level > level && plain(heading.heading) === plain(parts[at] ?? "")) {
      at++;
      level = heading.level;
      if (at === parts.length) current = heading;
    }
  }
  return current === null ? null : { type: "heading", current, next, start: current.position.start, end: next?.position.start ?? null };
}

/** `getFrontMatterInfo(content)` (calendar-notes, Welle 19): Nachbildung nach `obsidian.d.ts`. Erkennt nur den einfachen
 *  `---\n…\n---`-Block am Dateianfang, ohne YAML zu lesen — gebraucht werden die Offsets (`contentStart` = Beginn des Rumpfes).
 *  Grenzen: `frontmatter` ist der Text ohne die Begrenzer und ohne das Zeilenende davor (die echte Funktion liefert es mit, gemessen 1.15.1: `to` liegt dort eins höher);
 *  `exists` und `contentStart` stimmen mit der echten Funktion überein (leerer Block = Block, schließende Zeile genau `---`, 0.79.2).
 *  `from`/`to` zählen die Zeichen des Blocktextes im Original, auch bei CRLF (die Hand-Kopie rechnete `from` mit 4 fest). */
export function getFrontMatterInfo(content: string): { exists: boolean; frontmatter: string; from: number; to: number; contentStart: number } {
  const span = mockLocateFrontmatter(content);
  if (!span) return { exists: false, frontmatter: "", from: 0, to: 0, contentStart: 0 };
  return { exists: true, frontmatter: span.raw, from: span.from, to: span.from + span.raw.length, contentStart: span.bodyFrom };
}

/** `loadMathJax()`: lädt nichts. `window.MathJax` stellt ein Test selbst; ohne es verhält sich der Code wie bei einem Obsidian, in dem MathJax fehlt. */
export function loadMathJax(): Promise<void> { return Promise.resolve(); }

/** `parseYaml(yaml)`: liest **nur JSON** (eine Teilmenge von YAML), ein leerer Text ist `null`. Der Mock bringt keinen YAML-Leser mit (er wird ohne
 *  Abhängigkeiten vendored); anderes YAML wirft mit Nennung des Mocks. Ein Test, der echtes YAML braucht, stellt `parseYaml` selbst (`vi.mock`). */
export function parseYaml(yaml: string): any {
  if (yaml.trim() === "") return null;
  try {
    return JSON.parse(yaml);
  } catch {
    throw new Error("obsidian-mock parseYaml reads JSON only: mock parseYaml in the test for other YAML");
  }
}

/** `stringifyYaml(value)`: das Gegenstück zu `parseYaml` hier, also **JSON** in einer Zeile mit Zeilenende (Obsidian schreibt eine Zeile je Schlüssel). Damit laufen Schreibwege über
 *  `editFrontmatter` gegen den Mock; ein Test, der die Form des YAML prüft, stellt beide selbst (`vi.mock`). */
export function stringifyYaml(value: unknown): string {
  return `${JSON.stringify(value)}\n`;
}

/** `SecretComponent` (Obsidian 1.11.1; calendar-notes, Welle 19): ein VERWEIS auf einen Schlüsselbund-Eintrag, kein Passwortfeld.
 *  `setValue` nimmt die Secret-ID, der Rückruf liefert wieder die ID des im Dialog gewählten Eintrags, nie dessen Wert; das X löst
 *  die Verknüpfung und ruft mit `null` zurück. `choose(id)` ist die Testhilfe für die Wahl im Dialog, `instances` sammelt jede Instanz,
 *  weil `new SecretComponent(...)` tief im Rendern passiert und von außen sonst nicht erreichbar ist. */
export class SecretComponent {
  static instances: SecretComponent[] = [];
  settingKey = "";
  disabled = false;
  private changeCallback: ((id: string | null) => unknown) | null = null;
  constructor(public app: unknown, public containerEl: unknown) { SecretComponent.instances.push(this); }
  setValue(id: string | null): this { this.settingKey = id ?? ""; return this; }
  onChange(cb: (id: string | null) => unknown): this { this.changeCallback = cb; return this; }
  setDisabled(d: boolean): this { this.disabled = d; return this; }
  /** Testhilfe (nicht in Obsidian): der Nutzer wählt im Schlüsselbund-Dialog einen Eintrag, oder löst per X (`null`). */
  choose(id: string | null): void { this.setValue(id); this.changeCallback?.(id); }
}

/** Der Dateiteil eines Links, ohne Überschrift oder Block (`Notiz#Kapitel` → `Notiz`). */
export function getLinkpath(linktext: string): string {
  return (linktext.split("#")[0] ?? "").replace(/\u00a0/g, " ").trim();
}

/** Desktop-Adapter des Vaults (health-vitals, vault-rag, Welle 19): Plugins prüfen `adapter instanceof FileSystemAdapter`, bevor sie
 *  `getBasePath()` lesen. `makeFakeApp().vault.adapter` ist KEINE Instanz davon (bestehende Tests hängen daran); wer den Desktop-Pfad
 *  testet, setzt `app.vault.adapter = new FileSystemAdapter("/vault")`. */
export class FileSystemAdapter {
  constructor(private basePath = "/fake") {}
  getBasePath(): string { return this.basePath; }
}
export function normalizePath(path: string): string {
  const out = String(path)
    .replace(/\\/g, "/")
    .replace(/\/{2,}/g, "/")
    .replace(/^\/+/, "")   // seit 0.61.1 wie Obsidian: „/a“ → „a“ (vorher blieb der führende Schrägstrich)
    .replace(/^\.\//, "")
    .replace(/\/$/, "")
    .trim()
    .normalize("NFC"); // wie Obsidian
  return out === "" ? "/" : out;
}
export function setCssStyles(el: any, styles: Record<string, any>): void {
  if (el?.style) Object.assign(el.style, styles);
}
export function debounce<T extends (...args: any[]) => any>(fnToDebounce: T, _timeout?: number, _resetTimer?: boolean): T & { run(): void; cancel(): void } {
  // Ohne Wartezeit: ruft sofort; `run` und `cancel` haben nichts Wartendes, wie ein echter `Debouncer` ohne offenen Zeitgeber.
  return Object.assign(((...args: Parameters<T>) => fnToDebounce(...args)) as unknown as T, { run() {}, cancel() {} });
}

/** Die laufende Obsidian-Version des Doubles: der Floor der Plugins. */
export const apiVersion = "1.16.2";

export const Platform = {
  isMobile: false,
  isPhone: false,
  isTablet: false,
  isDesktop: true,
  isDesktopApp: true,
  isMobileApp: false,
  isMacOS: true,
  isWin: false,
  isLinux: false,
  isIosApp: false,
  isAndroidApp: false,
};

export const requestUrl: MockFn = fn((..._args: any[]) => Promise.resolve({
  status: 200,
  headers: {},
  text: "",
  json: {} as any,
  arrayBuffer: new ArrayBuffer(0),
}));

// ---------------------------------------------------------------------------
// Fake App (image-to-markdown / vault-rag superset; spies via internal `fn`).
// ---------------------------------------------------------------------------
/** `CSSStyleSheet` gibt es in der Node-Umgebung nicht — der Stub hält den zuletzt gesetzten Text (vault-crews, Welle 19). */
export class MockSheet {
  css = "";
  replaceSync(css: string): void { this.css = css; }
}

/** Ruft einen über `registerCliHandler` angemeldeten Befehl auf, wie es das CLI tut: Parameter als Text, ein Schalter als `"true"`.
 *  Wirft, wenn der Befehl nicht angemeldet ist, und nennt die angemeldeten (ein Tippfehler im Test soll nicht wie eine leere Antwort aussehen).
 *  Wie das echte CLI (gemessen an Obsidian 1.16.0): Fehlt ein Parameter, den die Anmeldung als Pflicht gemeldet hat, antwortet das CLI selbst
 *  mit zwei Zeilen und ruft den Handler nicht (`Error: Missing required parameter: …` und `Usage: …`), auch mit `format=json`. */
export async function runCli(plugin: any, command: string, params: Record<string, string> = {}): Promise<string> {
  type Flags = Record<string, { value?: string; required?: boolean }> | null;
  const handlers: Record<string, { flags?: Flags; handler: (p: Record<string, string>) => string | Promise<string> }> = plugin?.cliHandlers ?? {};
  const entry = Object.prototype.hasOwnProperty.call(handlers, command) ? handlers[command] : undefined;
  if (entry === undefined) throw new Error(`runCli: "${command}" ist nicht angemeldet (angemeldet: ${Object.keys(handlers).join(", ") || "nichts"})`);
  const flags = Object.entries(entry.flags ?? {});
  const shown = (name: string, value?: string): string => (value === undefined ? name : `${name}=${value}`);
  const missing = flags.find(([name, f]) => f.required === true && !Object.prototype.hasOwnProperty.call(params, name));
  if (missing !== undefined) {
    const usage = flags.map(([name, f]) => (f.required === true ? shown(name, f.value) : `[${shown(name, f.value)}]`)).join(" ");
    return `Error: Missing required parameter: ${shown(missing[0], missing[1].value)}\nUsage: ${command}${usage === "" ? "" : ` ${usage}`}`;
  }
  const passed = { ...params };
  // Kurzform von `format=` (gemessen an 1.16.0): mit dem Schalter `format=json|text` und ohne `format=` nimmt das CLI `json` (zuerst) oder `text` selbst; der Wert geht verloren.
  if (entry.flags?.["format"]?.value === "json|text" && passed["format"] === undefined) {
    const short = ["json", "text"].find((name) => passed[name] !== undefined);
    if (short !== undefined) { delete passed[short]; passed["format"] = short; }
  }
  return await entry.handler(passed);
}

export function makeFakeApp(): any {
  // Der Workspace haelt eine Selbstreferenz, damit `iterateAllLeaves` ueber die vom Test
  // registrierten Leaves laufen kann (`workspace.__leaves`).
  const workspace: any = {};
  // Dasselbe für den Vault: `getFileByPath`/`getFolderByPath` schlagen zur Aufrufzeit über `vault.getAbstractFileByPath` nach (K8, Welle 38).
  const vault: any = {};
  return {
    // Schlüsselbund-Double (Obsidian ≥ 1.11.4): Map statt Keychain. Die ID-Regel der echten
    // API („lowercase alphanumeric with optional dashes", setSecret wirft sonst) wird
    // nachgebildet, damit ein Test einen falschen Präfix findet, bevor es der Nutzer tut.
    secretStorage: (() => {
      const secrets = new Map<string, string>();
      return {
        __secrets: secrets,
        getSecret: (id: string): string | null => secrets.get(id) ?? null,
        setSecret: (id: string, value: string): void => {
          if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`invalid secret id: ${id}`);
          secrets.set(id, value);
        },
      };
    })(),
    vault: Object.assign(vault, {
      adapter: {
        read: fn().mockResolvedValue(""),
        readBinary: fn().mockResolvedValue(new ArrayBuffer(0)),
        write: fn().mockResolvedValue(undefined),
        writeBinary: fn().mockResolvedValue(undefined),
        mkdir: fn().mockResolvedValue(undefined),
        exists: fn().mockResolvedValue(true),
        stat: fn().mockResolvedValue({ mtime: 0 }),
      },
      getName: fn().mockReturnValue("mock-vault"),
      getAbstractFileByPath: fn().mockReturnValue(null),
      /** Die Wurzel des Vaults, je App ein Exemplar (`isRoot()` ist wahr). */
      getRoot: fn().mockReturnValue(new TFolder("/")),
      getFiles: fn().mockReturnValue([]),
      getMarkdownFiles: fn().mockReturnValue([]),
      getAllFolders: fn().mockReturnValue([]),
      read: fn().mockResolvedValue(""),
      cachedRead: fn().mockResolvedValue(""),
      create: fn().mockResolvedValue(new TFile()),
      modify: fn().mockResolvedValue(undefined),
      on: fn().mockReturnValue({ id: "mock-event" }),
      /** Obsidian ≥ 1.5.7. Vorgabe: `getAbstractFileByPath` zur Aufrufzeit, nur eine `TFile` zählt — ein Test, der `getAbstractFileByPath` mockt oder ersetzt, trägt weiter
       *  (vault-crews `src/obsidian/vault-port.ts`, Bestellung K8). */
      getFileByPath: fn((path: string) => { const f = vault.getAbstractFileByPath(path); return f instanceof TFile ? f : null; }),
      /** Obsidian ≥ 1.5.7. Wie `getFileByPath`, nur ein `TFolder` zählt. */
      getFolderByPath: fn((path: string) => { const f = vault.getAbstractFileByPath(path); return f instanceof TFolder ? f : null; }),
    }),
    workspace: Object.assign(workspace, {
      /** Das Element des Hauptfensters; sein `ownerDocument` ist im Mock das Dokument, das der Test als `activeDocument` stubbt (`openDocuments`). */
      containerEl: Object.defineProperty({}, "ownerDocument", { enumerable: true, get: () => (globalThis as { activeDocument?: unknown }).activeDocument ?? (globalThis as { document?: unknown }).document }),
      /** Liest die angemeldeten Editor-Erweiterungen neu; die Mock-App hat keinen Editor. */
      updateOptions: fn(),
      getActiveFile: fn().mockReturnValue(null),
      getActiveViewOfType: fn().mockReturnValue(null),
      getLeavesOfType: fn().mockReturnValue([]),
      getRightLeaf: fn().mockReturnValue({ setViewState: fn() }),
      getLeftLeaf: fn().mockReturnValue({ setViewState: fn() }),
      getLeaf: fn().mockReturnValue(new WorkspaceLeaf()),
      // Die drei Wurzeln, an denen `WorkspaceLeaf.getRoot()` endet. Eigene Marker-Objekte,
      // damit ein Test sie unterscheiden kann — im Mock haengt kein Baum daran.
      // `doc`: das Dokument des Hauptfensters, wie `installFolderHide` es liest (`adoptedStyleSheets`, `defaultView.CSSStyleSheet`).
      // Je App neu gebaut, damit kein Test das Array des nächsten sieht.
      rootSplit: { __split: "root", doc: { adoptedStyleSheets: [] as any[], defaultView: { CSSStyleSheet: MockSheet } } },
      leftSplit: { __split: "left" },
      rightSplit: { __split: "right" },
      /** Vom Test registrierte Leaves; Grundlage von `iterateAllLeaves`. */
      __leaves: [] as any[],
      iterateAllLeaves: fn((cb: any) => { for (const leaf of workspace.__leaves) cb(leaf); }),
      // Bewusst leer per Default: "zuletzt benutzt" ist eine Nutzungshistorie, die das
      // Double nicht hat. Der Test setzt den aktiven Leaf selbst (`mockReturnValue`),
      // statt dass der Mock eine Reihenfolge erfindet.
      getMostRecentLeaf: fn().mockReturnValue(null),
      on: fn(),
      off: fn(),
      offref: fn(),
      revealLeaf: fn(),
      onLayoutReady: fn((cb: any) => { if (typeof cb === "function") cb(); }),
    }),
    metadataCache: {
      getFileCache: fn().mockReturnValue(null),
      getFirstLinkpathDest: fn().mockReturnValue(null),
      on: fn(),
      // In Obsidian immer da, in einem leeren Vault leer.
      resolvedLinks: {},
      unresolvedLinks: {},
    },
    fileManager: {
      processFrontMatter: fn().mockResolvedValue(undefined),
      generateMarkdownLink: fn().mockReturnValue(""),
    },
    keymap: {},
  };
}

/** Konstruierbares App-Double (`new App()`), z.B. fuer Consumer-Tests, die eine
 *  echte App-Instanz statt eines rohen `makeFakeApp()`-Objekts erwarten (etwa
 *  Signaturen, die `App` als Klassentyp durchreichen). Traegt dieselbe Form
 *  wie `makeFakeApp()` -- keine zweite Wahrheit, nur eine konstruierbare Huelle. */
export class App {
  vault: any;
  workspace: any;
  metadataCache: any;
  fileManager: any;
  keymap: any;
  constructor() {
    Object.assign(this, makeFakeApp());
  }
}

// ---------------------------------------------------------------------------
// Weitere benannte Exporte: Typen ohne Laufzeit-Stub (`PluginManifest`) und die Klassen/Objekte, die `defaultStubs` unten trägt.
// ---------------------------------------------------------------------------
/** Lebensdauer-Anker für `MarkdownRenderer.render`; im Mock ohne Wirkung. Die `register*`-Methoden und `addChild` (seit 0.61.1) liegen wie in
 *  Obsidian auf der Basisklasse und tun nichts; ein Test, der Abmeldung prüft, überschreibt sie. */
export class Component {
  load(): void {}
  unload(): void {}
  register(_cb: () => unknown): void {}
  registerEvent(_ref: unknown): void {}
  registerDomEvent(..._args: unknown[]): void {}
  registerInterval(id: number): number { return id; }
  addChild<T>(child: T): T { return child; }
}

/** Basisklasse eines Codeblock-Kindes (`registerMarkdownCodeBlockProcessor`). Seit 0.61.1 im Kit-Mock; vorher trugen health-vitals und
 *  3d-codeblocks eigene Stubs. */
export class MarkdownRenderChild extends Component {
  containerEl: any;
  constructor(containerEl: any) {
    super();
    this.containerEl = containerEl;
  }
  onload(): void {}
  onunload(): void {}
}

const MOMENT_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MOMENT_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
const dayOfYear = (d: Date): number => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
/** ISO-Woche (Montag als Wochenbeginn, Woche 1 enthält den 4. Januar), wie `moment` `W`/`WW`. */
function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
const ordinal = (n: number): string => {
  const r = n % 100;
  if (r >= 11 && r <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
};
/** Tokens von `moment`, die dieser Mock NICHT nachbildet: ein Format mit einem von ihnen wirft, statt still etwas Falsches zu liefern. */
const MOMENT_UNSUPPORTED = /^(?:Mo|DDDo|do|w[ow]?|Wo|Qo|N{1,5}|y{1,4}o?|YYYYY|YYYYYY|gg(?:ggg?)?|GG(?:GGG?)?|e|E|kk?|S{1,9}|x|X|zz?|ZZ?|L{1,4}|l{1,4}|LT|LTS|lt|lts)$/;
const MOMENT_TOKEN_RE = /\[[^\[]*\]|Mo|MM?M?M?|DDDo|Do|DD?D?D?|ddd?d?|do?|w[ow]?|Wo|WW?|Qo|Q|N{1,5}|YYYYYY|YYYYY|YYYY|YY|y{1,4}o?|gg(?:ggg?)?|GG(?:GGG?)?|e|E|a|A|hh?|HH?|kk?|mm?|ss?|S{1,9}|x|X|zz?|ZZ?|LTS|LT|L{1,4}|lts|lt|l{1,4}/g;
function momentFormat(d: Date, fmt: string): string {
  const h12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  return fmt.replace(MOMENT_TOKEN_RE, (tok: string): string => {
    if (tok.startsWith("[")) return tok.slice(1, -1);
    if (MOMENT_UNSUPPORTED.test(tok)) throw new Error(`moment-Mock: Token "${tok}" wird nicht nachgebildet; das echte Paket nehmen oder moment im eigenen Mock überschreiben`);
    switch (tok) {
      case "YYYY": return pad(d.getFullYear(), 4);
      case "YY": return pad(d.getFullYear() % 100);
      case "Q": return String(Math.ceil((d.getMonth() + 1) / 3));
      case "MMMM": return MOMENT_MONTHS[d.getMonth()] ?? "";
      case "MMM": return (MOMENT_MONTHS[d.getMonth()] ?? "").slice(0, 3);
      case "MM": return pad(d.getMonth() + 1);
      case "M": return String(d.getMonth() + 1);
      case "WW": return pad(isoWeek(d));
      case "W": return String(isoWeek(d));
      case "DDDD": return pad(dayOfYear(d), 3);
      case "DDD": return String(dayOfYear(d));
      case "DD": return pad(d.getDate());
      case "D": return String(d.getDate());
      case "Do": return ordinal(d.getDate());
      case "dddd": return MOMENT_DAYS[d.getDay()] ?? "";
      case "ddd": return (MOMENT_DAYS[d.getDay()] ?? "").slice(0, 3);
      case "dd": return (MOMENT_DAYS[d.getDay()] ?? "").slice(0, 2);
      case "d": return String(d.getDay());
      case "HH": return pad(d.getHours());
      case "H": return String(d.getHours());
      case "hh": return pad(h12);
      case "h": return String(h12);
      case "mm": return pad(d.getMinutes());
      case "m": return String(d.getMinutes());
      case "ss": return pad(d.getSeconds());
      case "s": return String(d.getSeconds());
      case "A": return d.getHours() < 12 ? "AM" : "PM";
      case "a": return d.getHours() < 12 ? "am" : "pm";
      default: return tok;
    }
  });
}

/** Teilmenge von Obsidians `moment` (englisch, Ortszeit): `moment(date?).format(fmt)` mit `YYYY YY Q MMMM MMM MM M WW W DDDD DDD DD D Do dddd ddd dd d
 *  HH H hh h mm m ss s A a` und `[Literal]` — genug für das Datumsformat der Daily Notes. **Ein Token, das der Mock nicht kennt (`w`, `gggg`, `x`, `LL` …),
 *  wirft** statt es roh durchzureichen: still falsche Ausgabe ließe einen Test den Mock prüfen statt den Prüfling. Die unterstützten Tokens sind in
 *  `tests/daily-notes.test.ts` gegen das echte Paket gemessen. Wer mehr braucht, überschreibt `moment` im eigenen `tests/__mocks__/obsidian.ts`
 *  (das echte Paket kommt mit `obsidian` ins `node_modules`; der Mock selbst bleibt ohne externe Importe). `moment.locale()` liefert `"en"`. */
export function moment(input?: Date | number | string, format?: string, strict?: boolean): { format(fmt?: string): string; toDate(): Date; valueOf(): number; isValid(): boolean } {
  // Die Parse-Form `moment(text, format, strict)` (kuro-gamification `VaultReader`) kennt der Mock nicht: ein stilles `new Date(text)` ließe
  // einen Test den Mock prüfen statt den Prüfling. Wer parst, überschreibt `moment` im eigenen Mock (echtes Paket).
  if (format !== undefined) throw new Error(`obsidian-mock: moment(${JSON.stringify(input)}, ${JSON.stringify(format)}, ${String(strict)}) parst nicht nach — moment im eigenen Mock überschreiben.`);
  const d = input === undefined ? new Date() : new Date(input);
  return {
    format: (fmt = "YYYY-MM-DDTHH:mm:ss") => momentFormat(d, fmt),
    toDate: () => new Date(d.getTime()),
    valueOf: () => d.getTime(),
    isValid: () => !Number.isNaN(d.getTime()),
  };
}
moment.locale = (_name?: string): string => "en";

type MockPostProcessor = ((el: any, ctx: any) => unknown) & { sortOrder?: number };
const postProcessors: MockPostProcessor[] = [];
/** Nachbearbeiter gelten wie in Obsidian für die ganze App und laufen nach `sortOrder`; `MarkdownRenderer.render` ruft sie noch im Aufruf (gelesen an 1.16.2). */
export const MarkdownPreviewRenderer = {
  postProcessors,
  registerPostProcessor(fn: MockPostProcessor, sortOrder?: number): void {
    fn.sortOrder = sortOrder;
    postProcessors.push(fn);
    postProcessors.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  },
  unregisterPostProcessor(fn: MockPostProcessor): void {
    const at = postProcessors.indexOf(fn);
    if (at >= 0) postProcessors.splice(at, 1);
  },
};

/** `render` schreibt den Markdown als Text ins Element (kein Parser im Mock) und ruft die Nachbearbeiter; Tests ersetzen `render`. */
export const MarkdownRenderer = {
  render: ((_app: unknown, markdown: string, el: any, sourcePath: string, _component: unknown): Promise<void> => {
    el.textContent = markdown;
    const ctx = { sourcePath, frontmatter: undefined, containerEl: el, promises: [], addChild: () => undefined, getSectionInfo: () => null };
    return Promise.all(postProcessors.map((fn) => fn(el, ctx))).then(() => undefined);
  }) as (app: unknown, markdown: string, el: any, sourcePath: string, component: unknown) => Promise<void>,
};

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  minAppVersion?: string;
  author?: string;
  description?: string;
}
export interface MarkdownPostProcessorContext {
  docId?: string;
  sourcePath: string;
  getSectionInfo(el: any): { lineStart: number; lineEnd: number; text: string } | null;
  [key: string]: any;
}

// ---------------------------------------------------------------------------
// Factory: the full superset as defaults, with shallow override merge.
// `defaultStubs` is assembled from the top-level definitions above, so the
// named exports and the factory defaults can never drift apart.
// ---------------------------------------------------------------------------
export const defaultStubs = {
  // Lebensdauer-Anker und Markdown-Renderer (seit 0.61.1 hier, vorher nur benannte Exporte)
  Component,
  MarkdownRenderer,
  MarkdownPreviewRenderer,
  // base (>=4/5)
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  setIcon,
  setTooltip,
  App,
  // common (3/5)
  ItemView,
  Modal,
  WorkspaceLeaf,
  normalizePath,
  makeFakeEl,
  makeFakeApp,
  // 2/5
  TFolder,
  Platform,
  requestUrl,
  // plugin-specific extensions
  TAbstractFile,
  FileView,
  MarkdownView,
  TextFileView,
  makeFakeEditor,
  Scope,
  AbstractInputSuggest,
  FuzzySuggestModal,
  SuggestModal,
  SecretComponent,
  FileSystemAdapter,
  getFrontMatterInfo,
  loadMathJax,
  parseYaml,
  stringifyYaml,
  Menu,
  MenuItem,
  TextComponent,
  TextAreaComponent,
  SearchComponent,
  ToggleComponent,
  DropdownComponent,
  SliderComponent,
  ButtonComponent,
  ExtraButtonComponent,
  getLanguage,
  Keymap,
  parseLinktext,
  setCssStyles,
  debounce,
  // seit 0.61.1
  moment,
  MarkdownRenderChild,
};

export type MockStubs = typeof defaultStubs;

export function createObsidianMock(overrides: Partial<MockStubs> = {}): MockStubs {
  return { ...defaultStubs, ...overrides };
}

// ---------------------------------------------------------------------------
// Bases (Obsidian ≥ 1.10): leere Hüllen, damit `class … extends BasesView` auf Modulebene lädt. Was eine Ansicht mit Obsidians Daten macht, zeigt nur das echte Obsidian.
// ---------------------------------------------------------------------------
export class BasesView {
  constructor(public readonly controller?: unknown) {}
}
export class NullValue {}
