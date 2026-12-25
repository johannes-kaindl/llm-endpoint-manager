// vendored from code-kit@0.148.1, src/ts/pure/read-value.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Read one value of unknown origin (settings file, frontmatter, API answer, command argument) as the type you expect.
 *  No reader converts: `1` is not a string and `"true"` is not a boolean (`tryParseJson` is the one that parses). For conversion see `scalarToString`
 *  (`string-list`) and `parseNumeric` (`num`); for objects and lists see `is-record` and `string-list`.
 *
 *  Origin (Welle 47): about thirty private `str` / `isStr` / `bool` helpers in the obsidian-kit apps. Under the one name
 *  `str` stood four contracts (`undefined`, `""`, `null` or a fallback on a miss; with and without trimming). Here the
 *  miss value is an argument and trimming is part of the name:
 *  - `str(v)` → `string | undefined`: `stringOr(v, undefined)`; → `""`: `stringOr(v, "")`;
 *  - non-empty or nothing: {@link nonEmptyUntrimmed}, trimmed: {@link nonEmptyTrimmed}; add `?? fallback` for another miss value.
 *  Pure, no I/O. */

export function isString(v: unknown): v is string {
  return typeof v === "string";
}

/** A number that can be calculated with: not `NaN`, not `±Infinity`. */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** `v` if it is a string (also an empty one, untrimmed), else `fallback`. */
export function stringOr<F>(v: unknown, fallback: F): string | F {
  return typeof v === "string" ? v : fallback;
}

/** `v` unchanged if it is a string with at least one character, else `undefined`. */
export function nonEmptyUntrimmed(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

/** `v.trim()` if `v` is a string and something is left, else `undefined`. */
export function nonEmptyTrimmed(v: unknown): string | undefined {
  return typeof v === "string" ? v.trim() || undefined : undefined;
}

/** `v` if it is a boolean, else `fallback`. */
export function boolOr<F>(v: unknown, fallback: F): boolean | F {
  return typeof v === "boolean" ? v : fallback;
}

/** The parsed value of a JSON text, `undefined` for broken text and for anything that is not a string (a missing storage entry). JSON has no `undefined`,
 *  so the miss cannot be mistaken for a value; the shape of the result is yours to check. */
export function tryParseJson(v: unknown): unknown {
  if (typeof v !== "string") return undefined;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return undefined;
  }
}
