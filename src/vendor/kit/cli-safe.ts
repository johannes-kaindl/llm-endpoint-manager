// vendored from code-kit@0.145.0, src/ts/pure/cli-safe.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// New in code-kit (Welle 48, A12), from settings-assistant `core/cli-view.ts` (`cliSafeValue`, `cliHiddenName`) and
// llm-endpoint-manager `core/cli-view.ts` (`cliSafe`) in obsidian-kit `src/apps/`. What an answer that leaves the app (CLI,
// plugin API, log) may show of a stored value. Stricter than a settings screen: a field with a secret name is LEFT OUT, not
// blanked, because the CLI contract refuses any text under such a name (`cli-contract` `cliSecretPaths`).
//
// Limit: names and text patterns. A secret under a harmless name without a known shape stays (e.g. in the path of an address
// under `url`). A NUMBER goes only under a hidden name that is no counter (`password`, `apiKey`; not `tokenCount`). In
// `cliSafeValue` with `broad` the broad list counts too (`pin`, `pass`); `cliSafe` knows the narrow names only.

import { cliSecretName } from "./cli-contract";
import { SECRET_REDACT_RULES, isSecretValue, redactFields, redactKeysInValue, redactText, redactUrlCredentials, type Json } from "./redact";

const EXTRA_WORDS: readonly string[] = ["passwd", "passphrase", "pwd", "bearer", "webhook", "webhooks", "jwt", "dsn", "pat", "otp", "totp"];
const ALONE: readonly string[] = ["key", "keys", "pin", "pass", "salt"];
const GLUED = /(?:private|access|signing|encryption|master|client|license|ssh|gpg)[_-]?keys?/i;
/** A name that `redactText` has already rewritten (an earlier layer replaced it before it arrived here). */
const REWRITTEN_NAME = /\[redacted(?:-[a-z-]+)?\]/;

/** Does the field name say that its value must not appear? `broad` adds names that are too common to hide everywhere
 *  (`key`, `passphrase`, `webhook`, `privatekey` …); switch it off where `key` means something else (a hotkey file). */
export function cliHiddenName(name: string, broad: boolean): boolean {
  if (cliSecretName(name)) return true;
  if (!broad) return false;
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w !== "");
  return words.some((w) => EXTRA_WORDS.includes(w)) || (words.length === 1 && ALONE.includes(words[0] ?? "")) || GLUED.test(name);
}

/** A text without keys (the kit's secret patterns) and without credentials in addresses. */
export function cliSafeText(text: string): string {
  return redactUrlCredentials(redactText(text, SECRET_REDACT_RULES).text);
}

const carries = (v: unknown): boolean => (typeof v === "string" ? v.length > 0 : typeof v === "object" && v !== null);

/** Words that make a number under a secret name a counter or a time (`tokenCount`, `passwordMinLength`). */
const COUNTER_WORDS: readonly string[] = ["count", "max", "min", "limit", "length", "len", "size", "budget", "num", "total", "used", "left", "remaining", "age", "ttl", "days", "seconds", "ms", "at", "expires", "expiry", "version", "iterations", "rounds"];
const secretNumber = (name: string, v: unknown, broad = false): boolean =>
  typeof v === "number" && cliHiddenName(name, broad) && !name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).some((w) => COUNTER_WORDS.includes(w));

export interface CliSafeView {
  value: Json;
  /** Dotted paths that were left out or rewritten; never a value. */
  withheld: string[];
}

export interface CliSafeValueOptions {
  /** See {@link cliHiddenName}. Default `true` (hide more). */
  broad?: boolean;
}

/** A copy of a JSON value that may be shown: hidden fields are left out (with their whole subtree), so is a field whose NAME is
 *  a secret; so is a NUMBER under a hidden name of the chosen width that is no counter (`pin`, `pass` with `broad`); other texts are rewritten by {@link cliSafeText}. A parsed key `__proto__` stays data. The input is not changed.
 *  A cycle or a nesting deeper than the stack throws: nothing is shown. */
export function cliSafeValue(value: Json, opts: CliSafeValueOptions = {}): CliSafeView {
  const broad = opts.broad ?? true;
  const withheld: string[] = [];
  const walk = (v: Json, path: string[]): Json => {
    if (typeof v === "string") {
      const safe = cliSafeText(v);
      if (safe !== v) withheld.push(path.join("."));
      return safe;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, [...path, String(i)]));
    if (typeof v !== "object" || v === null) return v;
    const out: { [k: string]: Json } = {};
    for (const [k, x] of Object.entries(v)) {
      const name = cliSafeText(k);
      // A name that is itself a secret (a map keyed by token) goes with its content.
      if (name !== k || REWRITTEN_NAME.test(k) || isSecretValue(k, x) || (cliHiddenName(k, broad) && carries(x)) || secretNumber(k, x, broad)) {
        withheld.push([...path, name].join("."));
        continue;
      }
      // defineProperty, not assignment: a parsed key "__proto__" stays data and sets no prototype.
      Object.defineProperty(out, k, { value: walk(x, [...path, k]), enumerable: true, writable: true, configurable: true });
    }
    return out;
  };
  return { value: walk(value, []), withheld };
}

/** The last net over a whole answer: first the values the app knows to be secret (tokens, credentials taken out of addresses),
 *  then the fields with secret names (blanked) and the key patterns in every text, also in what a server or another plugin sent.
 *  Known values first: a pattern that hits only part of one would leave the rest. Values under 8 characters are not recognised
 *  (`redactKeys`). The result is a JSON copy. @throws on a value without a JSON form: nothing is shown. */
export function cliSafe<T>(value: T, secrets: readonly (string | undefined)[]): T {
  const named = redactFields(redactKeysInValue(value as unknown as Json, secrets), { text: SECRET_REDACT_RULES }).value;
  return finish(named) as unknown as T;
}

/** What the field pass leaves: credentials in addresses inside texts, and numbers under secret names. */
function finish(v: Json): Json {
  if (typeof v === "string") return redactUrlCredentials(v);
  if (Array.isArray(v)) return v.map(finish);
  if (typeof v !== "object" || v === null) return v;
  const out: { [k: string]: Json } = {};
  for (const [k, x] of Object.entries(v)) {
    Object.defineProperty(out, k, { value: secretNumber(k, x) ? "[redacted]" : finish(x), enumerable: true, writable: true, configurable: true });
  }
  return out;
}
