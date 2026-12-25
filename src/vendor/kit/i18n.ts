// vendored from code-kit@0.148.1, src/ts/pure/i18n.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// i18n-Engine (EN/DE) — pure (kein obsidian-/DOM-Import, PROF-OBS-03/04).
// Implementiert PROF-OBS-07 (_docs/docs/obsidian-i18n.md). Die Strings sind plugin-eigen
// und werden via defineStrings() injiziert; die Sprach-Detektion lebt in der obsidian-Schicht
// und ruft setLang() einmalig beim onload (vor addCommand/addRibbonIcon/addSettingTab).
export type Lang = "en" | "de";
type Dict = Record<string, string>;

let currentLang: Lang = "en";
let strings: Record<Lang, Dict> = { en: {}, de: {} };

/** Wählt die Sprache aus einem rohen Locale-String (z.B. von obsidian.getLanguage()). */
export function pickLang(raw?: string | null): Lang {
  return raw && raw.toLowerCase().startsWith("de") ? "de" : "en";
}

export function setLang(lang: Lang): void { currentLang = lang; }
export function getLang(): Lang { return currentLang; }

/** Runs `work` with the language set to `lang` and puts the former language back, also when `work` throws; returns what `work` returns.
 *  For SYNCHRONOUS work only: the language is one value for the whole plugin, so an `await` inside `work` would let other code read the
 *  switched language, and the language is already back when the promise settles. Origin (Welle 48, A14): `inEnglish` of the CLI of
 *  hypertext-exporter and three-d-codeblocks (machine answers are English whatever the interface language is). */
export function withLang<T>(lang: Lang, work: () => T): T {
  const before = currentLang;
  currentLang = lang;
  try {
    return work();
  } finally {
    currentLang = before;
  }
}

/** Registriert die Plugin-eigenen UI-Strings. Einmalig vor dem ersten t() (typisch im onload).
 *  EN ist kanonisch und universeller Fallback. */
export function defineStrings(dicts: Record<Lang, Dict>): void { strings = dicts; }

/** Values for named placeholders: `t("key", { name: "Ada", count: 3 })` fills `{name}` and `{count}`. */
export type I18nVars = Readonly<Record<string, string | number>>;

const NAMED = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Übersetzt key in der aktuellen Sprache; Fallback currentLang → en → key. {0},{1}… aus args.
 *  @example t("view.cardHead", 3, 7, "foo") // "Image 3/7 · foo" (bei passendem Dict)
 *
 *  Named placeholders (Welle 38, order K11 of the plugin line; model: kuro-gamification `src/i18n/index.ts`, 45 texts with names):
 *  `t(key, vars)` with ONE object fills `{name}`, where a name is `[A-Za-z_][A-Za-z0-9_]*`. Rules:
 *  - a name that is not an OWN key of `vars` stays as `{name}`, as a missing `{0}` does; `{constructor}`, `{__proto__}` and the
 *    other prototype members are never values;
 *  - a number is written with `String()`; a name used twice is filled twice;
 *  - ONE pass over the text: a value that itself holds `{x}` is not filled again (kuro's `split`/`join` per name did that);
 *  - with an object, `{0}` stays; with positions, `{name}` stays. An object together with positions in one call is a type error
 *    (the overloads); at run time a leading object wins and the rest is ignored.
 *  A call with positions behaves character for character as before (tested against the old function). */
export function t(key: string, vars: I18nVars): string;
export function t(key: string, ...args: (string | number)[]): string;
export function t(key: string, ...args: (string | number | I18nVars)[]): string {
  return fill(lookup(key) ?? key, args);
}

/** The text of `key`: current language, then English; `undefined` when neither dictionary has it as an OWN key. Before Welle 39 the lookup read
 *  through the prototype, so `t("toString")` found `Object.prototype.toString` and threw `raw.replace is not a function`; now such a key is
 *  missing like any other. One function for `t` and `tOr`, so both agree on what "missing" means. */
function lookup(key: string): string | undefined {
  const cur = strings[currentLang];
  const own = hasOwn(cur, key) ? cur[key] : undefined;
  if (own !== undefined) return own;
  return hasOwn(strings.en, key) ? strings.en[key] : undefined;
}

function fill(raw: string, args: (string | number | I18nVars)[]): string {
  const first = args[0];
  if (typeof first === "object" && first !== null) {
    return raw.replace(NAMED, (m, name: string) => {
      if (!hasOwn(first, name)) return m;
      const v: string | number | undefined = first[name];
      return v === undefined ? m : typeof v === "number" ? String(v) : v;
    });
  }
  // positional: the overloads allow no object here; the body is the one of 0.91.1, unchanged
  const positional = args as (string | number)[];
  return raw.replace(/\{(\d+)\}/g, (_m, i) => {
    const v = positional[Number(i)];
    return v === undefined ? `{${i}}` : String(v);
  });
}

/** `t` with a fallback text for a key that is missing: `tOr(key, fallback, ...args)` and `tOr(key, fallback, vars)`, the same overloads as `t`.
 *  - **Missing** means what it means for `t`: neither the current language nor English has `key` as an own key (`t` would return the key itself).
 *    Then the result is `fallback`, **verbatim**: it is not filled with `args` or `vars`. The carriers pass an English text that is already
 *    formatted (mailstone's plan summary holds a file name, which may contain `{0}`), and filling it again would change it.
 *  - Present: exactly `t(key, ...args)`, placeholders by the rules of `t` (positional or named, one pass).
 *  - A present key whose text is EMPTY is present: the result is `""`, not the fallback.
 *  Origin (Welle 39, ck39b, order K18): `trOrFallback` in calendar-notes `src/obsidian/command-i18n.ts:19` and mailstone
 *  `src/obsidian/command-i18n.ts:8`, both `const tr = t(key, ...args); return tr === key ? fallback : tr`. Difference, on purpose: they tested
 *  the RESULT against the key, so a text equal to its key (or one that becomes equal after filling) also gave the fallback; this asks the
 *  dictionary, as `t` does for its own fallback chain. */
export function tOr(key: string, fallback: string, vars: I18nVars): string;
export function tOr(key: string, fallback: string, ...args: (string | number)[]): string;
export function tOr(key: string, fallback: string, ...args: (string | number | I18nVars)[]): string {
  const raw = lookup(key);
  return raw === undefined ? fallback : fill(raw, args);
}

/** Count form: `<base>.one` for exactly 1, else `<base>.many`; `{0}` is the number, further positions follow from `rest` (`tn("notice.repaired", 3, "x")` fills
 *  `notice.repaired.many` with `{0}` = 3, `{1}` = "x"). `0`, `2`, `-1`, `1.5` and `NaN` are `many`: the two forms are English and German, which only
 *  tell 1 from the rest. A language with more forms needs more keys, not another rule here. A missing `<base>.one` or `<base>.many` is missing like any key
 *  (`t` falls back to English, then to the key text itself: the caller sees `notice.repaired.many`).
 *  Origin (Welle 45, k1): `tn` of obsidian-kit `apps/filename-sanitizer/strings.ts:267`, `apps/shadow-tree/strings.ts:120`, `apps/docs-mirror/strings.ts:263`
 *  (typed, see {@link typedI18n}) and `apps/settings-assistant/core/plural.ts:4` (took `n` only). Four carriers, one rule; the output is the same on every input
 *  (positions are filled by `String()` whether the number arrives as a number or as a string). */
export function tn(base: string, n: number, ...rest: (string | number)[]): string {
  return t(`${base}.${n === 1 ? "one" : "many"}`, n, ...rest);
}

/** The base of every key that has a `.one` form: `"a.one" | "a.many" | "b"` → `"a"`. */
export type PluralBase<K extends string> = K extends `${infer B}.one` ? B : never;

/** `t` and `tn` that take only the keys of one string table, so a typo is a compile error: `const { t, tn } = typedI18n<keyof typeof STRINGS_EN>()`.
 *  No state of its own: both go through the one dictionary `defineStrings` set. `tn` takes only a base that has a `.one` key in `K`.
 *  Origin (Welle 45, k1): the typed `t` and `tn` of obsidian-kit `apps/docs-mirror/strings.ts:257`; at run time this is `{ t, tn }` of this module. */
export function typedI18n<K extends string>(): {
  t: (key: K, ...args: (string | number)[]) => string;
  tn: (base: PluralBase<K>, n: number, ...rest: (string | number)[]) => string;
} {
  return { t: (key, ...args) => t(key, ...args), tn: (base, n, ...rest) => tn(base, n, ...rest) };
}
