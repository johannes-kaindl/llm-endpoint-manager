// vendored from code-kit@0.109.0, src/ts/pure/is-record.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Is a value an object you may read fields from? Two predicates, one question each:
 *
 *  - **`isRecord(v)` — the wide one, the default.** `typeof v === "object"`, not `null`, not an array. It judges the output of `JSON.parse`, a settings file,
 *    an API response, a message from a worker: data that never carries a foreign prototype, so there is nothing to gain from asking for one. A `Map`, a
 *    `Date`, a class instance, a boxed primitive, a typed array and an object made by `Object.create(null)` all count; so does an object from another realm
 *    (a popout window, an iframe), because it asks no prototype. Functions do not count (`typeof` says `"function"`).
 *  - **`hasPlainPrototype(v)` — the narrow one.** `isRecord` plus: the prototype is `Object.prototype` or `null`. For code that REBUILDS an object field by
 *    field (a deep clone, a merge) and must not turn a `Date` or a `Map` into an empty `{}`: what fails here is passed on untouched. Arrays fail on their own
 *    (their prototype is `Array.prototype`). **Limit:** an object literal from another realm fails too, its `Object.prototype` is a different object; a
 *    caller that receives objects across windows uses `isRecord`.
 *
 *  Which one: `isRecord` unless you are about to copy the object's own keys into a new `{}` and the copy must mean the same thing. No third predicate: a
 *  caller that wants "object or array" writes `typeof v === "object" && v !== null` and says so.
 *
 *  **Proxy:** a proxy counts as what it wraps (`Array.isArray` sees through it; `hasPlainPrototype` runs the `getPrototypeOf` trap). A REVOKED proxy throws a
 *  `TypeError` from `Array.isArray` in both predicates; no carrier receives one, and catching it would hide a caller's bug.
 *
 *  Origin (Welle 39, ck39b, order K16): `isPlainObject` of `settings_schema.ts:72` (this repo, wide in spite of its name, which lodash uses for the narrow
 *  test) and 16 private definitions under five names in the plugins and both kits, nine different bodies (`naehte_suche.py --rumpf isRecord`, 2026-12-01).
 *  Six bodies are this `isRecord` in other spellings (code-kit `anthropic-wire.ts:39`, `capabilities.ts:85`, `sampling-profiles.ts:715`, finance-ledger
 *  `core/config/konten.ts:177`, obsidian-kit `pure/tool-provider.ts:117` …). Three leave arrays in (audio-interface `core/piper-phonemes.ts:43`, obsidian-kit
 *  `obsidian/lab-client.ts:71`, shadow-tree `obsidian/sync-exclude.ts:18`): drift, each then reads named fields an array does not have. Two test the
 *  prototype (code-kit `chat-history.ts:274`, `frontmatter-field.ts:44`) and `settings_schema`'s private `isRebuildable` does: that is `hasPlainPrototype`.
 *  `settings_schema` keeps exporting `isPlainObject` as an alias of `isRecord`, so the twelve plugins that vendored it in Welle 38 keep their behaviour. */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** {@link isRecord} plus a prototype of `Object.prototype` or `null`: an object literal, `JSON.parse` output or `Object.create(null)`, never a `Date`, `Map`,
 *  class instance or an object from another realm. For rebuilding an object key by key; see the module head for when to use which. */
export function hasPlainPrototype(v: unknown): v is Record<string, unknown> {
  if (!isRecord(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
