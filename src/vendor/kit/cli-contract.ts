// vendored from code-kit@0.131.0, src/ts/pure/cli-contract.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// cli-contract — the contract for plugin commands at the Obsidian CLI: command names, the reserved parameters, the envelope a
// command answers with under `format=json`, the text form, the error codes, the status command, and the checks that hold a
// plugin to all of it. Platform-neutral: nothing here imports `obsidian`. The helper that calls `registerCliHandler` lives in
// obsidian-kit and is built on this module; a plugin only describes its actions.
//
// A Python sibling (`src/py/cli_contract.py`) carries the two validators and answers with the SAME sentences. Both suites run
// the vectors `validateCliEnvelope` and `validateCliStatus` in `src/conformance/` (fixture rule, AGENTS.md).
//
// New in code-kit (2026-12-04, line cli-vertrag, stage 2 of obsidian-shell). No plugin carried this before: the shape comes from
// the approved design and was formed at three plugins (filename-sanitizer, epub-exporter, vault-retrieval) and at a fixture for
// the two guards they do not carry. Frozen as contract 1 on 2026-12-04; the draft said `contract: 0` and is no valid answer.
// How it grows: a new optional field needs no new number (a checker passes over fields it does not know). The lists of effects,
// error codes and run outcomes are closed, so that a typo is a finding; they grow only together with the number, as do the
// reserved parameter names and the guards. A plugin answers with the number of the module it carries. A checker judges every answer
// whose number is not above its own by its own rules, and says of a higher number only that it is too old (a test bench
// reports that as not measured, never as passed or failed).
//
// What a READER of an answer may rely on. Contract 1 freezes the core: `contract`, `ok`, `command`, `effect`, `paths`, `data`
// and `error` with `code`, `message` and `hint`, and what they mean. A higher number means growth of the closed lists and
// nothing else. So at any number a reader relies on `ok`, `command`, `paths` and `error.message`; an error code it does not
// know it treats like `failed`, an effect it does not know as "effect unknown, see `paths`", and a run outcome it does not
// know (the value under the key `runs.last` names) as "outcome unknown": never as `ok`, and not as `never`. Whether a run is
// under way is said by the key `runs.state` alone. Where an action's `runs` names no `last`, the contract does not say how
// its run ended: a run that is no longer under way is not thereby a success. A break of the core is not part of this count:
// it would be a new contract with a design of its own.
//
//   number | what came with it
//   1      | the frozen form (2026-12-04). Effects: none, created, changed, deleted, unchanged, unknown, started. Error codes:
//          | usage, not-found, refused, needs-review, failed. Reserved parameters: format, path, file, folder, all, dry-run;
//          | vault belongs before the command. Guards: review, confirm delete, confirm overwrite. Runs with state and cancel.
//          | Added 2026-12-04, without a new number: the optional runs.last with the list of run outcomes: ok,
//          | incomplete, failed, cancelled, never. The list is closed from this addition on although the number stays 1:
//          | a checker at the state of 0.102.0 does not know it and passes over the field.
//
// The rules a reader should know before the code:
//  - `ok: true` means the action ran. It does not mean anything changed; `effect` says what happened in the vault, honestly.
//  - `paths` lists the vault files the action itself created, changed or deleted before it answered: all of them and only
//    those (empty for `none`, `unchanged` and `started`). A log the plugin keeps as a vault file is one of them. What follows
//    from the action without being its own write is not, and is named another way:
//    - Renaming or moving through Obsidian makes Obsidian rewrite links in other notes (the user's setting). The description
//      says that this happens, and the answer says how far it reaches under the fixed name `data.linked_from`: the number of
//      notes that link to what was (in a dry run: would be) renamed or moved; the text form says it in one sentence. It is a
//      lower bound: where the new name meets a file of the same name, Obsidian also lengthens the links to that file.
//    - An action that releases work the plugin does in the background (indexing goes on once a pause is lifted) says so in
//      its description and names in the answer what is waiting. If that work writes in the vault, the action names the
//      place with `writesTo`, and the answer itself names it too, so that a caller knows without asking the status command
//      where writing goes on after the call: under the fixed name `data.writes_to` (`place`, the value the status command
//      shows under the key, and `description`), and as one sentence in the text form. The Obsidian helper sets both.
//  - A dry run writes nothing, so its `effect` is `none`; what the real run would do stands in `planned`.
//  - An action that only writes the plugin's own state (a setting, a value kept per device, a log outside the vault) touches
//    no vault file in the call: it needs no scope, keeps its dry run, and answers with `state_only: true` and no paths. A
//    log that is a vault file is a vault write: its path stands in `paths`, and the action names the place (`writesTo`).
//    `state_only` speaks of the call, not of what the plugin does afterwards: an action that releases background work which
//    writes in the vault carries `writesTo` next to `stateOnly`, and the status command shows both.
//  - **Where the app promises a review before it writes, the CLI does not write** (`review: true` in the description): the
//    action is offered as its preview, and a real run answers `needs-review`. Where the promise holds case by case, the
//    action writes exactly the cases the app writes without asking and names the others in `needs_review`; if every case
//    would ask, the answer is the error `needs-review`. A dry run of such an action is an ordinary answer either way:
//    `planned` says what the run would write, `needs_review` what it would leave to the app (if that is every case,
//    `planned.effect` is `unchanged`).
//  - **Where the app asks a plain safety question, the call has to name the destructive part** (`confirm: "delete"` or
//    `"overwrite"` in the description, the switch of that name on the call). Without the switch the answer is `refused`
//    with the preview. There is no general `yes`, and the dry run stays. An action that deletes in the vault (the trash
//    included) carries `confirm: "delete"` even where the app does not ask: at the CLI nobody sees what goes. What holds
//    that here: an answer with `effect: "deleted"` from a vault action that carries neither it nor `review` leaves as
//    `failed`, and an action that deletes among other things answers `deleted`, not `changed`. That an action which deletes
//    says so is beyond this module: the Obsidian helper checks the paths an answer names against the vault, and what an
//    action does not name only a run against a throwaway vault shows. `confirm` belongs to the action, not to a value of a
//    parameter: a destructive variant (move instead of copy) is an action of its own.
//  - **An action that outlasts a call is offered as a run** (`runs` in the description): the call starts it and answers at
//    once with `effect: "started"` and no paths, the status command shows under the named key whether a run is under way
//    (true or false; next to it, as short values, how far it is and how the last one ended: `runs.last`, below), and an
//    action of its own cancels it: a run without one is not offered. A second start while one runs is `refused`. The dry
//    run says what the run would do and plans `started`.
//  - **How the last run ended has a fixed set of words** where the description names the key for it (`runs.last`,
//    optional, a key of its own next to the one of `runs.state`). The status command shows under it one of
//    {@link CLI_RUN_OUTCOMES}. It speaks of the last run that ENDED: while one is under way it still shows the one before,
//    and a call that starts no run (a refusal, a dry run, nothing to do) leaves it as it was.
//    - `ok`: the run reached its end and nothing it set out to do is missing.
//    - `incomplete`: the run reached its end and kept what it got done, but a part of what it set out to do is missing
//      (single items that failed, also when they wait for a later try).
//    - `failed`: an error broke the run off, whatever it had written by then, or it reached its end with nothing done
//      because everything it tried failed.
//    - `cancelled`: the run stopped because it was asked to (the cancel action, or the same in the app), whatever it had
//      done by then; a request that came too late to stop it leaves the outcome the run had.
//    - `never`: no run has ended that the plugin still knows of (a plugin that keeps the outcome in memory only says
//      `never` again after a reload).
//  - An action that writes somewhere its scope does not name (an export folder from the settings) says so in its
//    description (`writesTo`), the status command shows the current place, and the answer carries the paths.
//  - An answer is held to the action's description: an action described as reading that reports an effect, or a writing one
//    that reports `none`, leaves as `failed`. A writing action that fails in a real run answers `effect: "unknown"` unless it
//    says itself what it left behind; the refusals `usage`, `not-found`, `refused` and `needs-review` come before any write.
//    Nothing here can see the vault. That an answer tells the truth about it (a reading action that writes, a preview that
//    writes, a path outside the scope) is checked by the Obsidian helper where the answer gives it something to check, and
//    proven only by a run against a throwaway vault that compares the vault before and after each call.
//  - A reserved name carries its meaning and nothing else. A destination (where something is moved or written to) is not a
//    scope and gets a name of its own (`to=`), never `folder=` or `path=`.
//  - The text form is the plugin's own sentences: the summary says what was written, or would be, and where. Effect and
//    paths stand in the envelope; a caller that acts on them asks with `format=json`.
//  - No action answers with a secret, and none opens a service to the outside (a new token, a server switched on): such
//    functions stay in the app. The status command may say whether a service runs; it never prints a token. That holds for a
//    secret that rides along in a harmless result too (an endpoint with its key): the handler leaves the field out and says
//    only whether one is set. A net behind the rule, not the rule: an answer whose `data` holds text under a field named like
//    a secret, at any depth, leaves as `failed` ({@link cliSecretPaths}). The net reads the names in `data` and nothing
//    else: `summary`, `details`, `needs_review` and the message of an error are the plugin's own sentences.
//  - No action takes a secret as a parameter: a command line is logged and shown, and there is no other safe way in. Setting
//    a token stays in the app; deleting one is an ordinary action. An action that only moves a secret inside the machine
//    (from the key ring into a request of its own) is not out for that: the rule is about what an answer and a command line
//    carry.
//  - Plain text a plugin exists to protect counts as a secret: no parameter carries it. And a function tied to a promise about
//    a person's own act (nothing is downloaded before you click, a recording you announced) stays in the app.
//  - A field whose value is `null` counts as absent (a port to a language without `undefined` cannot tell the two apart).
//  - Unknown fields are tolerated: a later contract may add optional ones.
//
// What the measurement at the real CLI fixed (obsidian-shell, 2026-12-04, Obsidian 1.16.0, in a second instance):
//  - Every parameter arrives as text, a switch as the text `true`. The reserved names all reach the handler.
//  - An unknown parameter reaches the handler too, so the check here refuses it (`usage`) and never drops it. `vault=` after
//    the command is such a parameter and selects nothing; the hint says that it belongs in front of the command. No action
//    may take a parameter of that name.
//  - Nothing is declared to the CLI as required. For a parameter declared so, the CLI answers a missing one itself, in two
//    lines of text and outside this contract, even under `format=json`. The check here answers `usage` in the form that was
//    asked for; the description of the parameter and the status command say that it is required.
//  - The CLI waits for an asynchronous handler (measured up to 60 s, nothing beyond). A handler returns text, always.
//  - The CLI reports an error a handler threw as one line that starts with `Error: `, and a returned text that starts so is
//    not told apart from it. So the text form of a success never starts with it ({@link cliText}).
//
// Conventions the code cannot hold a plugin to (set while forming, from the action inventory of 36 plugins):
//  - `refused` is the answer when the action is not available right now: a run is already under way, the window is hidden and
//    the action needs it, the configured destination is a dialog (the share sheet), the target has nothing to act on (an empty
//    note). A scope in which nothing needs doing is no error: `ok: true`, `effect: "unchanged"`.
//  - A file moved to the trash is `deleted`, with its path.
//  - An action whose write happens later (after a quiet period) writes at once when called from the CLI, or answers
//    `effect: "unknown"` and says so.
//  - A conflict the app would resolve by asking is `needs-review`; nothing is skipped silently, what was left stands in
//    `needs_review`.
//  - Names: an output format is `as=` (`format` is reserved), a setting that is on or off is `state=on|off`, a destination is
//    `to=`, a source `from=`, an entry of the plugin's own state `id=`.
//  - The status command reads and nothing else: no network check, no model call. Its `state` holds short values only; a count
//    of user data is a number, and text from a model or from notes does not belong there.
//  - A list of the plugin's own entries (drafts, jobs, chats; not vault notes, whose paths are the answer) names identifier
//    and date by default; titles and text come only when the caller asks for them with a switch of the action. `limit=` caps
//    a list and has a default.
//  - Text from a model leaves an action the way the app would store it (the same cleaning), never raw. A draft the app shows
//    for a review before it keeps it stays in the app: the CLI action is the preview.
import { isCalendarDay } from "./iso-date";
import { isRecord } from "./is-record";
import { summarizeList } from "./list-summary";
import { withTimeout, type TimeoutTimers } from "./timeout";
import { validateInput } from "./validate-input";

/** The contract number an envelope of this module carries. `1` is the frozen form of 2026-12-04; `0` was the draft. It rises when
 *  one of the closed lists grows (effects, error codes, run outcomes, reserved parameter names, guards). */
export const CLI_CONTRACT = 1;

/** The reserved parameter names, the same in every plugin, modelled on the core CLI. A name is a constant here and nowhere
 *  else: should the CLI turn out to consume one itself, it gets its substitute in this table before the contract freezes. */
export const CLI_PARAM = {
  /** `format=json` answers with the envelope; without it (or with `format=text`) the answer is readable text. */
  format: "format",
  /** Target file (a note or an attachment) as an exact path from the vault root. */
  path: "path",
  /** Target file, resolved like a wikilink. For a writing action a name that fits more than one file is an error. */
  file: "file",
  /** Scope: a folder with its subfolders. */
  folder: "folder",
  /** Switch. Scope: the whole vault. */
  all: "all",
  /** Switch. Shows what would happen and writes nothing. Every writing action carries it. */
  dryRun: "dry-run",
  /** Switch. Names the destructive part of an action that deletes ({@link CliActionSpec.confirm}). */
  delete: "delete",
  /** Switch. Names the destructive part of an action that overwrites what is there. */
  overwrite: "overwrite",
} as const;

/** `vault=<name>` belongs to the CLI: in front of the command it selects the vault. After the command it reaches the handler
 *  as an ordinary parameter and selects nothing (measured 2026-12-04), so no action takes a parameter of this name and a call
 *  that carries it is told where it belongs. */
export const CLI_VAULT_PARAM = "vault";

/** The ways an action can be pointed at something, in the order they are listed in help and usage. */
export const CLI_SCOPE_KINDS = ["path", "file", "folder", "all"] as const;
export type CliScopeKind = (typeof CLI_SCOPE_KINDS)[number];

/** What happened in the vault. `none`: the action only reads. `unchanged`: a writing action found nothing to do.
 *  `unknown`: the action cannot tell. `started`: a run was started that goes on after this answer; what it changes is not in
 *  this answer, the status command shows the run ({@link CliActionSpec.runs}). If more than one of `created`, `changed`,
 *  `deleted` applies, the answer is `deleted` as soon as a file is gone from the vault (the delete guard then holds),
 *  otherwise `changed`. */
export const CLI_EFFECTS = ["none", "created", "changed", "deleted", "unchanged", "unknown", "started"] as const;
export type CliEffect = (typeof CLI_EFFECTS)[number];

/** `usage`: a parameter is missing, unknown or invalid. `not-found`: the target does not exist. `refused`: the action is not
 *  available in the current state. `needs-review`: the action demands a check in the app's UI. `failed`: everything else. */
export const CLI_ERROR_CODES = ["usage", "not-found", "refused", "needs-review", "failed"] as const;
export type CliErrorCode = (typeof CLI_ERROR_CODES)[number];

/** How the last run ended, as the status command shows it under the key {@link CliActionSpec.runs} names as `last`. `ok`:
 *  reached its end, nothing missing. `incomplete`: reached its end, a part is missing. `failed`: broke off on an error, or
 *  everything it tried failed. `cancelled`: stopped because it was asked to. `never`: no run has ended that the plugin
 *  still knows of. The module head says when each applies. */
export const CLI_RUN_OUTCOMES = ["ok", "incomplete", "failed", "cancelled", "never"] as const;
export type CliRunOutcome = (typeof CLI_RUN_OUTCOMES)[number];

/** The action name of the status command every bound plugin has (`<plugin-id>:status`). A plugin cannot describe it itself. */
export const CLI_STATUS_ACTION = "status";

/** What a call has to name before an action runs that the app guards with a safety question. The switch has the same name.
 *  Two on purpose: something is gone afterwards (`delete`), or something that is there gets new content (`overwrite`). */
export const CLI_CONFIRM_KINDS = ["delete", "overwrite"] as const;
export type CliConfirmKind = (typeof CLI_CONFIRM_KINDS)[number];

/** The values of the `format` flag, in the order the flag lists them (`json|text`). The app reads each entry of that list as a short form of
 *  `format=` too: a call `text=x` or `json` without `format=` is turned into `format=text` / `format=json` and the parameter never reaches
 *  the handler (measured 2026-12-04, Obsidian 1.16.0, obsidian-shell `docs/messungen/2026-12-04-parameter-names.md`). So no action
 *  takes a parameter of one of these names. */
export const CLI_FORMATS = ["json", "text"] as const;
export type CliFormat = (typeof CLI_FORMATS)[number];

export interface CliError {
  code: CliErrorCode;
  /** What went wrong, in one sentence. */
  message: string;
  /** What to do instead. */
  hint?: string;
}

/** What the real run of a dry run would do. */
export interface CliPlanned {
  effect: "created" | "changed" | "deleted" | "unchanged" | "started";
  paths: string[];
}

export interface CliOkEnvelope {
  contract: number;
  ok: true;
  /** `<plugin-id>:<action>`. */
  command: string;
  effect: CliEffect;
  paths: string[];
  data: Record<string, unknown>;
  dry_run?: true;
  planned?: CliPlanned;
  /** The action wrote (or would write) the plugin's own state only; `paths` is empty. */
  state_only?: true;
  /** What the action left alone because the app would ask before writing it (paths, or the plugin's name for a case). */
  needs_review?: string[];
}

export interface CliErrorEnvelope {
  contract: number;
  ok: false;
  command: string;
  error: CliError;
  /** Set only when a failed run may have left something behind. */
  effect?: CliEffect;
  paths?: string[];
  /** What an error has to show, e.g. the preview next to `needs-review`. */
  data?: Record<string, unknown>;
  needs_review?: string[];
}

/** What may stand next to the error in a failure envelope. */
export interface CliErrorExtra {
  effect?: CliEffect;
  paths?: readonly string[];
  data?: Record<string, unknown>;
  needsReview?: readonly string[];
}

export interface CliAnswerOptions {
  /** The outcome is a preview: nothing was written. */
  dryRun?: boolean;
  /** The action writes plugin state only ({@link CliActionSpec.stateOnly}). */
  stateOnly?: boolean;
  /** What the action's description says ({@link CliActionSpec.writes}). When given, the outcome is held to it: an action
   *  described as reading answers `none`, one described as writing never does (nothing to do is `unchanged`). */
  writes?: boolean;
  /** The action carries `confirm: "delete"` or is offered as a preview only (`review`). When given as `false`, an outcome
   *  that deletes in the vault is outside the contract: a delete at the CLI names itself. */
  guardsDelete?: boolean;
  /** The action is described as starting a run ({@link CliActionSpec.runs}). When given, the outcome is held to it: only such
   *  an action answers `started`, and it answers nothing else but `unchanged` (there was nothing to do). */
  runs?: boolean;
}

export type CliEnvelope = CliOkEnvelope | CliErrorEnvelope;

/** One parameter of an action. Without `value` it is a switch. */
export interface CliParamSpec {
  name: string;
  description: string;
  /** Placeholder shown in help (`<text>`). Omit for a switch. */
  value?: string;
  required?: boolean;
}

/** The describable part of an action: everything the contract judges, nothing that runs. */
export interface CliActionSpec {
  /** Lowercase letters, digits and hyphens; the command is `<plugin-id>:<name>`. */
  name: string;
  description: string;
  /** Does the action change the vault? A writing action needs a scope and a dry run. */
  writes: boolean;
  /** The action can show what it would do without writing. Required for a writing action. */
  dryRun?: boolean;
  /** The action writes the plugin's own state only (a setting, a log outside the vault): the call touches no vault file, so no scope
   *  is demanded. It still writes, so it still needs a dry run. If it releases background work that writes in the vault, it names
   *  the place with {@link writesTo}. */
  stateOnly?: boolean;
  /** The app promises a review before it does what this action does (a diff, a list to tick). Then the CLI never writes: the
   *  action is its preview, and a real run answers `needs-review` with it. */
  review?: boolean;
  /** The app asks a plain safety question before it does what this action does. The call then has to carry the switch of this
   *  name; without it the answer is `refused` with the preview. Not for a promised review: that is {@link review}. */
  confirm?: CliConfirmKind;
  /** Where the action writes when that is not what its scope names: a place the user fixed in the settings or in a vault file
   *  ("the export folder of the settings"). `state` is the key under which the status command shows the current place. An
   *  action that writes to the vault takes a scope or names this. Next to {@link stateOnly} it names where the work writes that
   *  the action releases. */
  writesTo?: { description: string; state: string };
  /** The action starts a run that outlasts the call (a rebuild that takes minutes). It answers at once with `effect: "started"`;
   *  `state` is the key under which the status command shows whether a run is under way (true or false), `cancel` the name of
   *  the action that stops it: a run that cannot be stopped is not offered. What the run writes is named by the scope or by
   *  {@link writesTo}. `last`, optional, is a second key: under it the status command shows how the last run ended, one of
   *  {@link CLI_RUN_OUTCOMES}. */
  runs?: { state: string; cancel: string; last?: string };
  /** Which of the reserved scope parameters the action takes. An action that writes to the vault demands exactly one of them
   *  on every call (when it offers any); any other action may be called without and then says in its answer what it referred to. */
  scope?: readonly CliScopeKind[];
  /** The action's own parameters. The reserved ones are added by {@link cliParamsFor}. */
  params?: readonly CliParamSpec[];
}

/** What an action hands back. For a dry run `effect` and `paths` say what the real run WOULD do. */
export interface CliOutcome {
  /** One line: what happened and what it referred to. */
  summary: string;
  /** Further lines of the text form. */
  details?: readonly string[];
  effect: CliEffect;
  paths?: readonly string[];
  data?: Record<string, unknown>;
  /** What the action left alone because the app would ask first. Shown in both answer forms. */
  needsReview?: readonly string[];
}

export type CliScope = { kind: "path" | "file" | "folder"; value: string } | { kind: "all" };

export type CliParamsCheck =
  | {
      ok: true;
      format: CliFormat;
      dryRun: boolean;
      /** The call carried the switch the action's {@link CliActionSpec.confirm} names; `false` for an action without one. */
      confirmed: boolean;
      /** The scope the caller gave, `null` when a reading action was called without one. */
      scope: CliScope | null;
      /** The action's own value parameters that were given. */
      values: Record<string, string>;
      /** The action's own switches, each one `true` or `false`. */
      flags: Record<string, boolean>;
    }
  | { ok: false; format: CliFormat; error: CliError };

const ID = "[A-Za-z0-9][A-Za-z0-9_-]*";
const NAME = "[a-z][a-z0-9-]*";
const ID_RE = new RegExp(`^${ID}$`);
const NAME_RE = new RegExp(`^${NAME}$`);
const COMMAND_RE = new RegExp(`^${ID}:${NAME}$`);

const WRITTEN: readonly string[] = ["created", "changed", "deleted"];
const PLANNED: readonly string[] = ["created", "changed", "deleted", "unchanged", "started"];
/** Effects that name no file: nothing was written before the answer. */
const PATHLESS: readonly string[] = ["none", "unchanged", "started"];
const EFFECTS: readonly string[] = CLI_EFFECTS;
const CODES: readonly string[] = CLI_ERROR_CODES;
const SCOPES: readonly string[] = CLI_SCOPE_KINDS;
const RESERVED: readonly string[] = Object.values(CLI_PARAM);
const CONFIRMS: readonly string[] = CLI_CONFIRM_KINDS;
const RUN_OUTCOMES: readonly string[] = CLI_RUN_OUTCOMES;
const STATE_KEY_RE = /^[a-z][a-z0-9_]*$/;
const STATE_TEXT_MAX = 200;
const own = (o: Record<string, unknown>, key: string): unknown => (Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined);
const short = (v: unknown): boolean =>
  absent(v) || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) ||
  (typeof v === "string" && Array.from(v).length <= STATE_TEXT_MAX && !/[\r\n]/.test(v));

const absent = (v: unknown): v is null | undefined => v === null || v === undefined;
const filled = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const oneLine = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, " ").trim();

const SECRET_WORDS: readonly string[] = [
  "token", "apikey", "apikeys", "secret", "secrets", "password", "passwords", "passwd", "passphrase", "passphrases", "credential", "credentials",
  "cookie", "cookies", "auth", "authorization", "bearer",
];
const SECRET_KEY_KINDS: readonly string[] = ["api", "private", "access", "secret", "signing", "encryption"];
/** `tokens` alone counts tokens (a usage figure); behind one of these words it is a list of secrets. */
const SECRET_TOKEN_KINDS: readonly string[] = [...SECRET_KEY_KINDS, "refresh", "session"];

/**
 * Does a field or parameter name say that its value is a secret? Read by words, not by substring: `apiKey`, `api_key`,
 * `apiKeys`, `access-token`, `access_tokens`, `Authorization`, `password` and `secrets` do; `tokens` (a count), `tokenizer`,
 * `author`, `keyword` and a bare `key` or `keys` do not.
 * A name is all this sees: a secret under a harmless name passes.
 */
export function cliSecretName(name: string): boolean {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w !== "");
  return words.some((w, i) => {
    if (SECRET_WORDS.includes(w)) return true;
    const before = i > 0 ? (words[i - 1] ?? "") : "";
    if (w === "key" || w === "keys") return SECRET_KEY_KINDS.includes(before);
    return w === "tokens" && SECRET_TOKEN_KINDS.includes(before);
  });
}

/**
 * The places in an answer's `data` that look like a secret, as dotted paths (`endpoints.0.apiKey`, `endpoints.0.apiKey.value`):
 * every text, at any depth, under a field named like a secret ({@link cliSecretName}); a secret wrapped in an object or a
 * list is still one. `true`, a number and an empty text are no secret, so
 * `tokenSet: true` and `token: ""` pass. The builders refuse an answer with such a place; the value is never repeated.
 */
export function cliSecretPaths(data: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown, path: string[], named: boolean): void => {
    if (typeof v === "string") {
      if (named && v.length > 0) found.push(path.join("."));
      return;
    }
    if (typeof v !== "object" || v === null || seen.has(v) || path.length > 24) return;
    seen.add(v);
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, String(i)], named));
    else for (const [k, x] of Object.entries(v)) walk(x, [...path, k], named || cliSecretName(k));
  };
  walk(data, [], false);
  return found;
}

/** The full command name of an action. */
export function cliCommandName(pluginId: string, action: string): string {
  return `${pluginId}:${action}`;
}

// ── validating an answer ────────────────────────────────────────────────────────────────────────────────────────────────

function effectDefects(v: Record<string, unknown>, required: boolean, d: string[]): void {
  const effect = v.effect;
  const paths = v.paths;
  let known: string | null = null;
  if (absent(effect)) {
    if (required) d.push("effect is missing");
  } else if (typeof effect !== "string") d.push("effect is not a string");
  else if (!EFFECTS.includes(effect)) d.push(`effect "${effect}" is not one of ${EFFECTS.join(", ")}`);
  else known = effect;
  let count = -1;
  if (absent(paths)) {
    if (required || !absent(effect)) d.push("paths is missing");
  } else if (!Array.isArray(paths)) d.push("paths is not a list");
  else if (!paths.every(filled)) d.push("paths holds something that is not a non-empty string");
  else count = paths.length;
  if (absent(effect) && !absent(paths) && !required) d.push("paths is set without effect");
  if (known !== null && count >= 0) {
    if (v.state_only === true) {
      if (count > 0) d.push("paths names files although state_only is true");
    } else {
      if (WRITTEN.includes(known) && count === 0) d.push(`paths is empty although effect is "${known}"`);
      if (PATHLESS.includes(known) && count > 0) d.push(`paths names files although effect is "${known}"`);
    }
  }
  if (v.dry_run === true && known !== null && known !== "none") {
    d.push(`effect is "${known}" although dry_run is true; a dry run writes nothing`);
  }
}

function plannedDefects(v: Record<string, unknown>, d: string[]): void {
  const planned = v.planned;
  if (absent(planned)) {
    if (v.ok === true && v.dry_run === true) d.push("planned is missing although dry_run is true");
    return;
  }
  if (v.dry_run !== true) {
    d.push("planned is set without dry_run");
    return;
  }
  if (!isRecord(planned)) {
    d.push("planned is not an object");
    return;
  }
  const effect = planned.effect;
  const paths = planned.paths;
  let known: string | null = null;
  if (typeof effect !== "string" || !PLANNED.includes(effect)) d.push(`planned.effect is not one of ${PLANNED.join(", ")}`);
  else known = effect;
  let count = -1;
  if (!Array.isArray(paths)) d.push("planned.paths is not a list");
  else if (!paths.every(filled)) d.push("planned.paths holds something that is not a non-empty string");
  else count = paths.length;
  if (known !== null && count >= 0) {
    if (v.state_only === true) {
      if (count > 0) d.push("planned.paths names files although state_only is true");
    } else {
      if (!PATHLESS.includes(known) && count === 0) d.push(`planned.paths is empty although planned.effect is "${known}"`);
      if (PATHLESS.includes(known) && count > 0) d.push(`planned.paths names files although planned.effect is "${known}"`);
    }
  }
}

/**
 * Judges one answer of a plugin command against the contract. An empty list means the value is a valid envelope; otherwise
 * each entry is one defect as a sentence. The sentences are part of the conformance vectors: `validate_envelope` in
 * `src/py/cli_contract.py` returns the same ones in the same order.
 */
export function validateCliEnvelope(value: unknown): string[] {
  if (!isRecord(value)) return ["the answer is not a JSON object"];
  const d: string[] = [];
  const contract = value.contract;
  if (absent(contract)) d.push("contract is missing");
  else if (!whole(contract) || contract < 1) d.push("contract is not a whole number from 1 up");
  // An answer of a later contract may use what this validator does not know: it says that it is too old, and nothing else.
  else if (contract > CLI_CONTRACT) return [`contract is newer than this validator knows (up to ${CLI_CONTRACT}): update the validator`];
  const ok = value.ok;
  if (typeof ok !== "boolean") d.push("ok is not true or false");
  const command = value.command;
  if (typeof command !== "string") d.push("command is not a string");
  else if (!COMMAND_RE.test(command)) d.push(`command "${command}" does not follow <plugin-id>:<action>`);
  if (!absent(value.dry_run) && typeof value.dry_run !== "boolean") d.push("dry_run is not true or false");
  if (!absent(value.state_only) && typeof value.state_only !== "boolean") d.push("state_only is not true or false");
  const held = value.needs_review;
  if (!absent(held) && !(Array.isArray(held) && held.every(filled))) d.push("needs_review is not a list of non-empty strings");
  if (ok === true) {
    if (!absent(value.error)) d.push("error is set although ok is true");
    effectDefects(value, true, d);
    plannedDefects(value, d);
    if (absent(value.data)) d.push("data is missing");
    else if (!isRecord(value.data)) d.push("data is not an object");
  } else if (ok === false) {
    const error = value.error;
    if (absent(error)) d.push("error is missing although ok is false");
    else if (!isRecord(error)) d.push("error is not an object");
    else {
      const code = error.code;
      if (typeof code !== "string") d.push("error.code is not a string");
      else if (!CODES.includes(code)) d.push(`error.code "${code}" is not one of ${CODES.join(", ")}`);
      if (!filled(error.message)) d.push("error.message is not a non-empty string");
      if (!absent(error.hint) && !filled(error.hint)) d.push("error.hint is not a non-empty string");
    }
    effectDefects(value, false, d);
    plannedDefects(value, d);
    if (!absent(value.data) && !isRecord(value.data)) d.push("data is not an object");
  }
  return d;
}

function statusParamDefects(label: string, params: unknown[], writes: unknown, noScope: boolean, confirm: string | null, d: string[]): void {
  const names: string[] = [];
  params.forEach((p, j) => {
    if (!isRecord(p)) {
      d.push(`${label}: params[${j}] is not an object`);
      return;
    }
    const name = p.name;
    if (typeof name !== "string" || !NAME_RE.test(name)) {
      d.push(`${label}: params[${j}].name is not a parameter name`);
      return;
    }
    if (names.includes(name)) d.push(`${label}: parameter "${name}" is listed twice`);
    names.push(name);
    if (!filled(p.description)) d.push(`${label}: parameter "${name}" has no description`);
    if (typeof p.required !== "boolean") d.push(`${label}: parameter "${name}": required is not true or false`);
    if (!absent(p.value) && !filled(p.value)) d.push(`${label}: parameter "${name}": value is not a non-empty string`);
  });
  if (!names.includes(CLI_PARAM.format)) d.push(`${label}: parameter "${CLI_PARAM.format}" is missing`);
  if (writes === true) {
    if (!names.includes(CLI_PARAM.dryRun)) d.push(`${label}: writes but has no "${CLI_PARAM.dryRun}" switch`);
    const scopeNames = CLI_SCOPE_KINDS.map((k) => CLI_PARAM[k]);
    if (!noScope && !scopeNames.some((n) => names.includes(n))) d.push(`${label}: writes but takes no scope (${scopeNames.join(", ")})`);
    if (confirm !== null && !names.includes(confirm)) d.push(`${label}: confirm names the switch "${confirm}", which the parameters do not list`);
  }
}

/**
 * Judges the answer of `<plugin-id>:status format=json`: a valid envelope first, then the self-description in `data`
 * (plugin id and version, contract number, the list of actions with their parameters, an optional small `state`). The list
 * names every command of the plugin, the status command included, so a test bench can compare it with the CLI's help.
 * A writing action must list the dry-run switch, the switch its `confirm` names, and at least one scope parameter unless it
 * says `state_only: true` or names where it writes (`writes_to`, whose `state` key `data.state` has to show). An action that
 * starts a run names the key under which `data.state` says true or false, and a cancel command the list holds; if it names
 * `runs.last`, `data.state` shows one of {@link CLI_RUN_OUTCOMES} under that key. `data.state`
 * holds short values only. Same sentences as `validate_status` in `src/py/cli_contract.py`.
 */
export function validateCliStatus(value: unknown): string[] {
  const defects = validateCliEnvelope(value);
  if (defects.length > 0 || !isRecord(value)) return defects;
  if (value.ok !== true) return ["status answered with an error"];
  const command = String(value.command);
  const suffix = `:${CLI_STATUS_ACTION}`;
  if (!command.endsWith(suffix)) return [`command "${command}" is not a status command`];
  const id = command.slice(0, command.length - suffix.length);
  const d: string[] = [];
  if (value.effect !== "none") d.push("status has an effect other than none; it only reads");
  const data = value.data;
  if (!isRecord(data)) return d;
  const plugin = data.plugin;
  if (!isRecord(plugin)) d.push("data.plugin is not an object");
  else {
    if (plugin.id !== id) d.push(`data.plugin.id is not "${id}"`);
    if (!filled(plugin.version)) d.push("data.plugin.version is not a non-empty string");
  }
  if (data.contract !== value.contract) d.push("data.contract differs from contract");
  const actions = data.actions;
  if (!Array.isArray(actions)) d.push("data.actions is not a list");
  else {
    const names: string[] = [];
    const cancels: [label: string, cancel: string][] = [];
    actions.forEach((a: unknown, i) => {
      if (!isRecord(a)) {
        d.push(`data.actions[${i}] is not an object`);
        return;
      }
      const name = a.name;
      let label = `data.actions[${i}]`;
      if (typeof name !== "string" || !COMMAND_RE.test(name) || !name.startsWith(`${id}:`)) {
        d.push(`${label}.name is not a command of this plugin`);
      } else {
        label = name;
        if (names.includes(name)) d.push(`action "${name}" is listed twice`);
        names.push(name);
      }
      if (!filled(a.description)) d.push(`${label}: description is missing`);
      if (typeof a.writes !== "boolean") d.push(`${label}: writes is not true or false`);
      if (!absent(a.state_only) && typeof a.state_only !== "boolean") d.push(`${label}: state_only is not true or false`);
      else if (a.state_only === true && a.writes !== true) d.push(`${label}: state_only is set although writes is not true`);
      if (!absent(a.review) && typeof a.review !== "boolean") d.push(`${label}: review is not true or false`);
      else if (a.review === true && a.writes !== true) d.push(`${label}: review is set although writes is not true`);
      let confirm: string | null = null;
      if (!absent(a.confirm)) {
        if (typeof a.confirm !== "string" || !CONFIRMS.includes(a.confirm)) d.push(`${label}: confirm is not one of ${CONFIRMS.join(", ")}`);
        else if (a.writes !== true) d.push(`${label}: confirm is set although writes is not true`);
        else if (a.review === true) d.push(`${label}: review and confirm are both set`);
        else confirm = a.confirm;
      }
      const place = a.writes_to;
      let placed = false;
      if (!absent(place)) {
        if (!isRecord(place) || !filled(place.description) || !filled(place.state)) d.push(`${label}: writes_to is not an object with description and state`);
        else if (a.writes !== true) d.push(`${label}: writes_to is set although writes is not true`);
        else {
          placed = true;
          if (!isRecord(data.state) || absent(own(data.state, place.state))) d.push(`${label}: writes_to names the state "${place.state}", which data.state does not show`);
        }
      }
      const runs = a.runs;
      if (!absent(runs)) {
        if (!isRecord(runs) || !filled(runs.state) || !filled(runs.cancel)) d.push(`${label}: runs is not an object with state and cancel`);
        else if (a.writes !== true) d.push(`${label}: runs is set although writes is not true`);
        else {
          if (!isRecord(data.state) || typeof own(data.state, runs.state) !== "boolean") d.push(`${label}: runs names the state "${runs.state}", which data.state does not show as true or false`);
          const last = runs.last;
          if (!absent(last)) {
            if (!filled(last)) d.push(`${label}: runs.last is not a non-empty string`);
            else {
              const outcome = isRecord(data.state) ? own(data.state, last) : undefined;
              if (typeof outcome !== "string" || !RUN_OUTCOMES.includes(outcome)) d.push(`${label}: runs.last names the state "${last}", which data.state does not show as one of ${RUN_OUTCOMES.join(", ")}`);
            }
          }
          if (filled(runs.cancel)) cancels.push([label, runs.cancel]);
        }
      }
      if (!Array.isArray(a.params)) d.push(`${label}: params is not a list`);
      else statusParamDefects(label, a.params, a.writes, a.state_only === true || placed, confirm, d);
    });
    for (const [label, cancel] of cancels) if (!names.includes(cancel)) d.push(`${label}: runs names the cancel command "${cancel}", which data.actions does not list`);
    if (!names.includes(command)) d.push(`data.actions does not list "${command}"`);
  }
  if (!absent(data.state) && !isRecord(data.state)) d.push("data.state is not an object");
  else if (isRecord(data.state) && !Object.values(data.state).every(short)) {
    d.push(`data.state holds a value that is not short (true or false, a number, or one line of text up to ${STATE_TEXT_MAX} characters)`);
  }
  return d;
}

// ── describing actions ──────────────────────────────────────────────────────────────────────────────────────────────────

const RESERVED_SPEC: Record<keyof typeof CLI_PARAM, { value?: string; description: string }> = {
  format: { value: CLI_FORMATS.join("|"), description: "Answer as a JSON envelope (json) or as readable text (text, the default)." },
  path: { value: "<vault-path>", description: "Target: one file, as an exact path from the vault root." },
  file: { value: "<name>", description: "Target: one file, resolved like a wikilink." },
  folder: { value: "<vault-path>", description: "Scope: a folder with its subfolders." },
  all: { description: "Scope: the whole vault." },
  dryRun: { description: "Show what would happen and write nothing." },
  delete: { description: "Confirm that this deletes. Without it the answer is the preview." },
  overwrite: { description: "Confirm that this overwrites what is there. Without it the answer is the preview." },
};

const reserved = (key: keyof typeof CLI_PARAM): CliParamSpec & { required: boolean } => {
  const text = RESERVED_SPEC[key];
  return { name: CLI_PARAM[key], description: text.description, required: false, ...(text.value === undefined ? {} : { value: text.value }) };
};

const confirmOf = (spec: CliActionSpec): CliConfirmKind | undefined =>
  spec.writes && spec.review !== true && typeof spec.confirm === "string" && CONFIRMS.includes(spec.confirm) ? spec.confirm : undefined;

/** Every parameter a command takes, in the order help shows them: the action's own, then its scope parameters, then the
 *  switch its `confirm` names, then the dry-run switch (writing actions), then `format`. `required` is always set. */
export function cliParamsFor(spec: CliActionSpec): (CliParamSpec & { required: boolean })[] {
  const mine = (spec.params ?? []).map((p) => ({ ...p, required: p.required === true }));
  const scope = CLI_SCOPE_KINDS.filter((k) => (spec.scope ?? []).includes(k)).map((k) => reserved(k));
  const confirm = confirmOf(spec);
  return [...mine, ...scope, ...(confirm === undefined ? [] : [reserved(confirm)]), ...(spec.writes ? [reserved("dryRun")] : []), reserved("format")];
}

/** The spec of the status command. It reads, takes no scope and no parameter of its own. */
export function cliStatusSpec(): CliActionSpec {
  return { name: CLI_STATUS_ACTION, description: "List this plugin's CLI actions, the contract number and its state.", writes: false };
}

/**
 * What contradicts the contract in a plugin's action descriptions, one sentence per defect; an empty list means the
 * actions may be registered. Refused: a name outside lowercase letters, digits and hyphens, the name `status`, a missing
 * description, a writing action without a dry run, an action that writes to the vault without a scope and without naming
 * where it writes, a dry run, `stateOnly`, `review`, `confirm`, `writesTo` or `runs` on an action that does not write, a run
 * without its state key or with a cancel action that is not described, a `runs.last` that is no state key or names the key
 * of `runs.state`, `review` and
 * `confirm` together, a `confirm` outside the list, and an own parameter that is unnamed, undescribed, listed twice, takes a
 * reserved name or would take a secret as its value ({@link cliSecretName}).
 */
export function validateCliActions(pluginId: string, specs: readonly CliActionSpec[]): string[] {
  const d: string[] = [];
  if (typeof pluginId !== "string" || !ID_RE.test(pluginId)) d.push("the plugin id is not usable as a command prefix");
  const seen: string[] = [];
  const cancels: [label: string, own: string, cancel: string][] = [];
  for (const s of specs) {
    const label = `action "${String(s.name)}"`;
    if (typeof s.name !== "string" || !NAME_RE.test(s.name)) d.push(`${label}: the name is not lowercase letters, digits and hyphens`);
    else if (s.name === CLI_STATUS_ACTION) d.push(`${label}: the name is reserved for the status command`);
    if (seen.includes(s.name)) d.push(`${label} is described twice`);
    seen.push(s.name);
    if (typeof s.description !== "string" || s.description.trim() === "") d.push(`${label} has no description`);
    const scope: readonly string[] = s.scope ?? [];
    scope.forEach((k, i) => {
      if (!SCOPES.includes(k)) d.push(`${label}: scope "${k}" is not one of ${SCOPES.join(", ")}`);
      else if (scope.indexOf(k) !== i) d.push(`${label}: scope "${k}" is listed twice`);
    });
    if (s.writes === true && s.dryRun !== true) d.push(`${label} writes but has no dry run`);
    const place: unknown = s.writesTo;
    if (s.writes === true && s.stateOnly !== true && scope.length === 0 && place === undefined) d.push(`${label} writes but takes no scope`);
    if (place !== undefined) {
      if (s.writes !== true) d.push(`${label} names where it writes but does not write`);
      if (!isRecord(place) || !filled(place.description) || typeof place.state !== "string" || !STATE_KEY_RE.test(place.state)) {
        d.push(`${label}: writesTo needs a description and the state key that shows the place`);
      }
    }
    if (s.review !== undefined && typeof s.review !== "boolean") d.push(`${label}: review is not true or false`);
    else if (s.review === true && s.writes !== true) d.push(`${label} is marked for a review in the app but does not write`);
    if (s.confirm !== undefined) {
      if (typeof s.confirm !== "string" || !CONFIRMS.includes(s.confirm)) d.push(`${label}: confirm "${String(s.confirm)}" is not one of ${CONFIRMS.join(", ")}`);
      else if (s.writes !== true) d.push(`${label} asks for "${s.confirm}" but does not write`);
      else if (s.review === true) d.push(`${label}: review and confirm are both set; a promised review needs no switch, it never runs`);
    }
    const runs: unknown = s.runs;
    if (runs !== undefined) {
      if (s.writes !== true) d.push(`${label} starts a run but does not write`);
      if (!isRecord(runs) || typeof runs.state !== "string" || !STATE_KEY_RE.test(runs.state) || typeof runs.cancel !== "string" || !NAME_RE.test(runs.cancel)) {
        d.push(`${label}: runs needs the state key that shows the run and the name of the action that cancels it`);
      } else cancels.push([label, String(s.name), runs.cancel]);
      if (isRecord(runs) && runs.last !== undefined) {
        if (typeof runs.last !== "string" || !STATE_KEY_RE.test(runs.last)) d.push(`${label}: runs.last is not a state key that can show how the last run ended`);
        else if (runs.last === runs.state) d.push(`${label}: runs.last names the same state key as runs.state; how the last run ended needs a key of its own`);
      }
    }
    if (s.writes !== true && s.dryRun === true) d.push(`${label} has a dry run but does not write`);
    if (s.writes !== true && s.stateOnly === true) d.push(`${label} is marked as writing plugin state but does not write`);
    const names: string[] = [];
    for (const p of s.params ?? []) {
      const pl = `${label}: parameter "${String(p.name)}"`;
      if (typeof p.name !== "string" || !NAME_RE.test(p.name)) d.push(`${pl}: the name is not lowercase letters, digits and hyphens`);
      else if (RESERVED.includes(p.name)) d.push(`${pl} is reserved by the contract`);
      else if (p.name === CLI_VAULT_PARAM) d.push(`${pl} belongs to the CLI, which selects the vault with it in front of the command`);
      else if ((CLI_FORMATS as readonly string[]).includes(p.name)) d.push(`${pl} is read by the CLI as a short form of ${CLI_PARAM.format}= and never reaches the action`);
      if (names.includes(p.name)) d.push(`${pl} is listed twice`);
      names.push(p.name);
      if (typeof p.description !== "string" || p.description.trim() === "") d.push(`${pl} has no description`);
      if (p.value !== undefined && !filled(p.value)) d.push(`${pl}: value is not a non-empty string`);
      if (p.value !== undefined && typeof p.name === "string" && cliSecretName(p.name)) d.push(`${pl} would take a secret on the command line`);
    }
  }
  for (const [label, self, cancel] of cancels) {
    if (cancel === self || !specs.some((x) => x.name === cancel)) d.push(`${label}: runs names the cancel action "${cancel}", which is not another described action`);
  }
  return d;
}

/** One usage line for a command: required parameters bare, optional ones in brackets, alternatives with `|`. */
export function cliUsage(command: string, spec: CliActionSpec): string {
  const show = (p: CliParamSpec): string => (p.value === undefined ? p.name : `${p.name}=${p.value}`);
  const parts: string[] = [];
  for (const p of spec.params ?? []) parts.push(p.required === true ? show(p) : `[${show(p)}]`);
  const scope = CLI_SCOPE_KINDS.filter((k) => (spec.scope ?? []).includes(k)).map((k) => show(reserved(k)));
  if (scope.length > 0) {
    // A writing action that offers a scope demands one, also when it names a further place it writes to.
    const alt = scope.join(" | ");
    parts.push(spec.writes && spec.stateOnly !== true ? (scope.length > 1 ? `(${alt})` : alt) : `[${alt}]`);
  }
  const confirm = confirmOf(spec);
  if (confirm !== undefined) parts.push(`[${CLI_PARAM[confirm]}]`);
  if (spec.writes) parts.push(`[${CLI_PARAM.dryRun}]`);
  parts.push(`[${CLI_PARAM.format}=json]`);
  return `Usage: ${command} ${parts.join(" ")}`;
}

// ── checking a call ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Checks what the CLI handed to a handler against the description of the action. `given` is the CLI's parameter object:
 * every value a string, a switch arrives as `"true"`. Refused with `usage`: an unknown parameter (never dropped silently), a
 * missing or empty required parameter, a value on a switch, a `format` other than `json` or `text`, more than one scope, and
 * an action that writes to the vault without one of the scopes it offers. `opts.ignore` names keys the CLI itself adds and the handler must not judge.
 *
 * The result always carries `format`, also on a refusal, so the caller can answer in the form that was asked for.
 */
export function checkCliParams(
  command: string,
  spec: CliActionSpec,
  given: Readonly<Record<string, string>>,
  opts: { ignore?: readonly string[] } = {},
): CliParamsCheck {
  const asked = given[CLI_PARAM.format];
  const format: CliFormat = asked === "json" ? "json" : "text";
  const fail = (message: string, lead = ""): CliParamsCheck => ({ ok: false, format, error: { code: "usage", message, hint: `${lead}${cliUsage(command, spec)}` } });
  if (asked !== undefined && asked !== "json" && asked !== "text") return fail(`${CLI_PARAM.format} "${asked}" is not json or text`);

  const declared = cliParamsFor(spec);
  const known = declared.map((p) => p.name);
  const ignore = opts.ignore ?? [];
  const unknown = Object.keys(given).filter((k) => !known.includes(k) && !ignore.includes(k)).sort();
  if (unknown.length > 0) {
    const misplaced = unknown.includes(CLI_VAULT_PARAM) ? `${CLI_VAULT_PARAM}=<name> selects the vault only in front of the command; after it, it is an unknown parameter. ` : "";
    return fail(`unknown parameter${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}`, misplaced);
  }

  const scopeNames: string[] = CLI_SCOPE_KINDS.map((k) => CLI_PARAM[k]);
  const values: Record<string, string> = {};
  const flags: Record<string, boolean> = {};
  for (const p of declared) {
    const raw = given[p.name];
    if (p.value === undefined) {
      if (raw !== undefined && raw !== "true") return fail(`"${p.name}" is a switch and takes no value`);
      flags[p.name] = raw === "true";
    } else if (raw === undefined) {
      if (p.required) return fail(`parameter "${p.name}" is missing`);
    } else if (raw === "" && (p.required || scopeNames.includes(p.name))) return fail(`parameter "${p.name}" is empty`);
    else values[p.name] = raw;
  }

  const offered = CLI_SCOPE_KINDS.filter((k) => (spec.scope ?? []).includes(k));
  const used = offered.filter((k) => (k === "all" ? flags[CLI_PARAM.all] === true : values[CLI_PARAM[k]] !== undefined));
  const offeredNames = offered.map((k) => CLI_PARAM[k]);
  if (used.length > 1) return fail(`give only one of ${offeredNames.join(", ")}`);
  if (spec.writes && spec.stateOnly !== true && used.length === 0 && (offered.length > 0 || spec.writesTo === undefined)) {
    return fail(`"${command}" writes and needs a scope: ${offeredNames.join(" or ")}`);
  }
  const kind = used[0];
  const scope: CliScope | null = kind === undefined ? null : kind === "all" ? { kind } : { kind, value: values[CLI_PARAM[kind]] ?? "" };

  const dryRun = flags[CLI_PARAM.dryRun] === true;
  const confirm = confirmOf(spec);
  const confirmed = confirm !== undefined && flags[CLI_PARAM[confirm]] === true;
  for (const name of RESERVED) {
    delete values[name];
    delete flags[name];
  }
  return { ok: true, format, dryRun, confirmed, scope, values, flags };
}

// ── answering ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An error an action throws to answer with a code of the contract (`throw new CliActionError("not-found", "…", "…")`). */
export class CliActionError extends Error {
  readonly code: CliErrorCode;
  readonly hint: string | undefined;
  /** What stands next to the error in the envelope: the preview of a `needs-review`, what a failed run left behind. */
  readonly extra: CliErrorExtra;

  constructor(code: CliErrorCode, message: string, hint?: string, extra: CliErrorExtra = {}) {
    super(message);
    this.name = "CliActionError";
    this.code = code;
    this.hint = hint;
    this.extra = extra;
  }
}

/** Options of {@link cliSealed} and {@link cliSealedSync}. */
export interface CliSealedOptions {
  /** Sees every foreign error before it is replaced: to log it (the answer never carries it), or to map the error kinds of
   *  the plugin to sentences of its own by RETURNING a {@link CliActionError}. Anything else it returns is ignored; what it
   *  throws is sealed like the error itself, unless that is a {@link CliActionError}. Synchronous: what an `async` function
   *  resolves to is ignored, and its rejection is swallowed. */
  onForeign?: (error: unknown) => CliActionError | void;
}

const isThenable = (v: unknown): v is PromiseLike<unknown> =>
  ((typeof v === "object" && v !== null) || typeof v === "function") && typeof (v as { then?: unknown }).then === "function";

/** What leaves instead of `error`. `instanceof` on purpose, not the shape test of {@link cliErrorOf}: a foreign error that
 *  happens to carry a `code` such as `refused` would otherwise take its message out with it. */
function sealedError(error: unknown, message: string, hint: string | undefined, opts: CliSealedOptions): CliActionError {
  if (error instanceof CliActionError) return error;
  try {
    const own: unknown = opts.onForeign?.(error);
    if (own instanceof CliActionError) return own;
    if (isThenable(own)) own.then(undefined, () => undefined);
  } catch (e) {
    if (e instanceof CliActionError) return e;
  }
  return new CliActionError("failed", message, hint);
}

/**
 * Runs `work` and lets only sentences of the plugin leave it: a {@link CliActionError} passes unchanged, everything else that
 * is thrown is replaced as a whole by `failed` with `message` and `hint` (no `cause`, no part of the old message). For the
 * frame of an action that handles secrets or note text, where {@link cliErrorOf} would carry the thrown message out.
 *
 * It seals what is THROWN, nothing else: a result, and the message of an own `CliActionError` (a plugin that puts foreign text
 * or a key into one masks it itself), go out as they are.
 */
export async function cliSealed<T>(work: () => T | Promise<T>, message: string, hint?: string, opts: CliSealedOptions = {}): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw sealedError(e, message, hint, opts);
  }
}

/** {@link cliSealed} for a synchronous reader, the state callback of the status command. Should `work` return a promise all the
 *  same, the promise that comes back is sealed like the throw, so that its rejection does not pass by. */
export function cliSealedSync<T>(work: () => T, message: string, hint?: string, opts: CliSealedOptions = {}): T {
  try {
    const value = work();
    if (!isThenable(value)) return value;
    return value.then(undefined, (e: unknown) => {
      throw sealedError(e, message, hint, opts);
    }) as T;
  } catch (e) {
    throw sealedError(e, message, hint, opts);
  }
}

/** The {@link CliErrorExtra} a thrown value carries, read by shape like {@link cliErrorOf}; `{}` for everything else. */
export function cliErrorExtraOf(e: unknown): CliErrorExtra {
  if (!(e instanceof Error)) return {};
  const c = e as Error & { code?: unknown; extra?: unknown };
  if (typeof c.code !== "string" || !CODES.includes(c.code) || !isRecord(c.extra)) return {};
  const x = c.extra;
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(filled);
  return {
    ...(typeof x.effect === "string" && EFFECTS.includes(x.effect) ? { effect: x.effect as CliEffect } : {}),
    ...(strings(x.paths) ? { paths: x.paths } : {}),
    ...(isRecord(x.data) ? { data: x.data } : {}),
    ...(strings(x.needsReview) ? { needsReview: x.needsReview } : {}),
  };
}

/**
 * Turns whatever an action threw into an error of the contract. Read by shape, not by `instanceof` (a vendored copy of this
 * module in another bundle has its own class): an `Error` whose `code` is one of the contract's codes keeps code and hint;
 * everything else is `failed` with the thrown message. **The message goes out as it is** — an action that handles secrets
 * catches its own errors and says what failed in its own words.
 */
export function cliErrorOf(e: unknown): CliError {
  const fallback = "the action failed without a message";
  if (e instanceof Error) {
    const c = e as Error & { code?: unknown; hint?: unknown };
    const message = oneLine(e.message) || fallback;
    if (typeof c.code === "string" && CODES.includes(c.code)) {
      return { code: c.code as CliErrorCode, message, ...(filled(c.hint) ? { hint: c.hint } : {}) };
    }
    return { code: "failed", message };
  }
  return { code: "failed", message: (typeof e === "string" && oneLine(e)) || fallback };
}

/**
 * A number an action takes as a parameter (`limit=`), from the checked values of a call: the fallback when the parameter was not
 * given, otherwise the given text as a number. Anything but a plain decimal number in the range (a word, an empty value, a
 * fraction where `whole` is asked, the `true` of a parameter given without a value) throws the `usage` error of the contract.
 */
export function cliNumberParam(
  values: Readonly<Record<string, string>>,
  name: string,
  o: { fallback: number; min?: number; max?: number; whole?: boolean },
): number {
  const raw = own(values, name);
  if (raw === undefined) return o.fallback;
  const text = typeof raw === "string" ? raw : "";
  const n = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
  if (Number.isFinite(n) && (o.whole !== true || Number.isInteger(n)) && (o.min === undefined || n >= o.min) && (o.max === undefined || n <= o.max)) return n;
  const kind = o.whole === true ? "a whole number" : "a number";
  const range = o.min !== undefined && o.max !== undefined ? ` from ${o.min} to ${o.max}` : o.min !== undefined ? ` from ${o.min} up` : o.max !== undefined ? ` up to ${o.max}` : "";
  throw new CliActionError("usage", `parameter "${name}" has to be ${kind}${range}, got "${oneLine(text).slice(0, 40)}"`);
}

// ── parameter and answer helpers ────────────────────────────────────────────────────────────────────────────────────────
// Lifted out of the CLI files of the obsidian-kit apps (Welle 47), where each carried its own copy with its own wording.

/** "1 note", "3 notes": a count in the English sentence of an answer. `many` for a plural that is not `one` plus "s". */
export function cliCount(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The cap of a list: what an action puts into its `params`, and the reader of that parameter. */
export interface CliLimit {
  readonly param: CliParamSpec;
  /** The cap of a call: the fallback when the parameter was not given; anything but a whole number in the range is `usage`. */
  read(values: Readonly<Record<string, string>>): number;
}

/**
 * `limit=` from one declaration, so that the help and the reader cannot say two things. `what` is what is capped, in the
 * plural ("notes", "rows, the newest ones"); without `max` there is no upper bound. `name` for a second cap of one action
 * (`months=`).
 */
export function cliLimit(what: string, o: { fallback: number; max?: number; name?: string }): CliLimit {
  const { fallback, max, name = "limit" } = o;
  const range = max === undefined ? `default ${fallback}` : `1 to ${max}, default ${fallback}`;
  const bounds = { fallback, min: 1, whole: true, ...(max === undefined ? {} : { max }) };
  return {
    param: { name, value: "<n>", description: `At most this many ${what} (${range}).` },
    read: (values) => cliNumberParam(values, name, bounds),
  };
}

/** A list cut to its cap, with what an answer says about the cut. */
export interface CliShown<T> {
  /** The first `limit` items: for `details` and `data`. */
  shown: T[];
  total: number;
  /** For `data.truncated`. */
  truncated: boolean;
  /** The line that says what was left out, or no line: spread it into `details`. */
  more: string[];
}

/**
 * Cuts a list for an answer: "3 more not shown (limit=20)". `max` names the upper bound of `limit=`, `narrow` the parameters
 * that make the list smaller, `older` says "older" for a list that starts at its newest end. The cut is
 * {@link summarizeList}.
 */
export function cliShown<T>(items: readonly T[], limit: number, o: { max?: number; narrow?: string; older?: boolean } = {}): CliShown<T> {
  const { shown, rest } = summarizeList(items, limit);
  const bound = o.max === undefined ? "" : `, at most ${o.max}`;
  const narrow = o.narrow === undefined ? "" : `; narrow with ${o.narrow}`;
  const more = rest === 0 ? [] : [`${rest} ${o.older === true ? "older" : "more"} not shown (limit=${limit}${bound}${narrow})`];
  return { shown, total: items.length, truncated: rest > 0, more };
}

/** Options of {@link cliTextParam} and {@link cliRequiredParam}. */
export interface CliTextOptions {
  /** What to do instead, when the value is refused. */
  hint?: string;
  /** Give the value with its white space (content of a file, a JSON value). A blank value is refused either way. */
  raw?: boolean;
}

const given = (values: Readonly<Record<string, string>>, name: string): string | undefined => {
  const raw = own(values, name);
  return raw === undefined ? undefined : typeof raw === "string" ? raw : "";
};

function textOf(text: string, name: string, raw: boolean | undefined, hint: string | undefined): string {
  if (text.trim() === "") throw new CliActionError("usage", `parameter "${name}" is empty`, hint);
  return raw === true ? text : text.trim();
}

/**
 * A text an action takes as an optional parameter: `undefined` when it was not given, otherwise the trimmed text. Given but
 * blank is `usage`: {@link checkCliParams} refuses that only for a required parameter, and a filter that is silently not
 * applied answers for more than was asked.
 */
export function cliTextParam(values: Readonly<Record<string, string>>, name: string, o: CliTextOptions = {}): string | undefined {
  const text = given(values, name);
  return text === undefined ? undefined : textOf(text, name, o.raw, o.hint ?? "Give it a value or leave it out.");
}

/** {@link cliTextParam} for a parameter the action cannot do without: missing or blank is `usage`. */
export function cliRequiredParam(values: Readonly<Record<string, string>>, name: string, o: CliTextOptions = {}): string {
  const text = given(values, name);
  if (text === undefined) throw new CliActionError("usage", `parameter "${name}" is missing`, o.hint);
  return textOf(text, name, o.raw, o.hint);
}

/** Options of the choice readers. */
export interface CliChoiceOptions {
  /** Read `3m` as the choice `3M`; the answer is always the listed spelling. */
  ignoreCase?: boolean;
  /** What to do instead, when the value is refused. */
  hint?: string;
}

function choiceOf<T extends string>(text: string, choices: readonly T[], ignoreCase: boolean | undefined): T | undefined {
  const same = ignoreCase === true ? (c: string): boolean => c.toLowerCase() === text.toLowerCase() : (c: string): boolean => c === text;
  return choices.find(same);
}

const got = (text: string): string => `got "${oneLine(text).slice(0, 40)}"`;

/**
 * A choice an action takes as a parameter (`mode=title`), from the checked values of a call: the fallback when the parameter was not
 * given (without a fallback: `undefined`), otherwise the given text, which has to be exactly one of `choices` (case as written,
 * unless `ignoreCase`). Anything else (another word, an empty value, the `true` of a parameter given without a value) throws the
 * `usage` error of the contract and lists the choices.
 */
export function cliChoiceParam<T extends string>(values: Readonly<Record<string, string>>, name: string, choices: readonly T[], fallback: T, o?: CliChoiceOptions): T;
export function cliChoiceParam<T extends string>(values: Readonly<Record<string, string>>, name: string, choices: readonly T[], fallback?: T, o?: CliChoiceOptions): T | undefined;
export function cliChoiceParam<T extends string>(values: Readonly<Record<string, string>>, name: string, choices: readonly T[], fallback?: T, o: CliChoiceOptions = {}): T | undefined {
  const text = given(values, name);
  if (text === undefined) return fallback;
  const hit = choiceOf(text, choices, o.ignoreCase);
  if (hit !== undefined) return hit;
  throw new CliActionError("usage", `parameter "${name}" has to be one of ${choices.join(", ")}, ${got(text)}`, o.hint);
}

/** {@link cliChoiceParam} for a parameter the action cannot do without. */
export function cliRequiredChoiceParam<T extends string>(values: Readonly<Record<string, string>>, name: string, choices: readonly T[], o: CliChoiceOptions = {}): T {
  const hit = cliChoiceParam(values, name, choices, undefined, o);
  if (hit === undefined) throw new CliActionError("usage", `parameter "${name}" is missing`, o.hint);
  return hit;
}

/**
 * Several choices in one parameter (`transports=http,shortcuts`): `undefined` when it was not given, otherwise each named
 * choice once, in the order given. A part that is no choice, an empty one included, is `usage`.
 */
export function cliChoiceListParam<T extends string>(values: Readonly<Record<string, string>>, name: string, choices: readonly T[], o: CliChoiceOptions = {}): T[] | undefined {
  const text = given(values, name);
  if (text === undefined) return undefined;
  const picked = text.split(",").map((part) => {
    const hit = choiceOf(part.trim(), choices, o.ignoreCase);
    if (hit !== undefined) return hit;
    throw new CliActionError("usage", `parameter "${name}" has to be a comma-separated list of ${choices.join(", ")}, ${got(part.trim())}`, o.hint);
  });
  return [...new Set(picked)];
}

/**
 * A day an action takes as a parameter (`from=2026-09-01`): `undefined` when it was not given, otherwise the text, which has to be
 * a day of the calendar ({@link isCalendarDay}: 2026-02-30 is none). `time` also allows a date with a time of day and no offset
 * (`2026-09-01T10:00`), the `date-time` rule of {@link validateInput}.
 */
export function cliDateParam(values: Readonly<Record<string, string>>, name: string, o: { time?: boolean; hint?: string } = {}): string | undefined {
  const text = cliTextParam(values, name, o.hint === undefined ? {} : { hint: o.hint });
  if (text === undefined || isCalendarDay(text)) return text;
  if (o.time === true && validateInput({ type: "object", properties: { v: { type: "string", format: "date-time" } } }, { v: text }).ok) return text;
  const form = o.time === true ? "YYYY-MM-DD or YYYY-MM-DDTHH:MM" : "YYYY-MM-DD";
  throw new CliActionError("usage", `parameter "${name}" has to be a date as ${form}, ${got(text)}`, o.hint);
}

/** How long an action waits before it answers with an error: the CLI waits for a handler, and a call that hangs says nothing.
 *  Measured 2026-12-22 (Obsidian 1.15.1, macOS, second instance, handlers of 90, 180, 250 and 330 s called at once): each call got
 *  its answer after its own wait, exit 0, so the CLI did not give up first. The limit of a caller around the CLI is not covered. */
export const CLI_DEADLINE_MS = 240_000;

/** Options of {@link cliWithDeadline}. */
export interface CliDeadlineOptions {
  /** What is waited for, as the start of the sentence: "the export of Note.md". */
  what: string;
  timers: TimeoutTimers;
  /** Default {@link CLI_DEADLINE_MS}; less for a mere look at a server. */
  ms?: number;
  /** What became of the work, after a semicolon: "nothing was written". */
  note?: string;
  hint?: string;
  /** What stands next to the error in the envelope (`effect`), when the action knows it. */
  extra?: CliErrorExtra;
}

/**
 * Runs `work` with a deadline. At the deadline the signal is aborted, the late result is dropped and `failed` is thrown. The signal
 * is an offer: work that cannot be stopped (`requestUrl`) ignores it and runs on. What `work` throws passes unchanged; wrap in
 * {@link cliSealed} where a foreign message must not leave. The wait is {@link withTimeout}.
 */
export async function cliWithDeadline<T>(work: (signal: AbortSignal) => T | Promise<T>, o: CliDeadlineOptions): Promise<T> {
  const ms = o.ms ?? CLI_DEADLINE_MS;
  const controller = new AbortController();
  const result = await withTimeout((async () => work(controller.signal))(), ms, o.timers);
  if (!result.timedOut) return result.value;
  controller.abort();
  const note = o.note === undefined ? "" : `; ${o.note}`;
  throw new CliActionError("failed", `${o.what} did not finish within ${ms / 1000} s${note}`, o.hint, o.extra);
}

/** A text of someone else's making (a model name, a folder from the settings) as a value the status command may show: one line,
 *  at most 200 characters, the rest cut and marked with `…`. The plugin's own short values need none of this. */
export function cliStateText(text: string): string {
  const chars = Array.from(text.replace(/\s*[\r\n]+\s*/g, " ").trim());
  return chars.length <= STATE_TEXT_MAX ? chars.join("") : `${chars.slice(0, STATE_TEXT_MAX - 1).join("")}…`;
}

/** The options that hold an answer to the description of its action ({@link cliOkEnvelope}, {@link cliAnswer}). */
export function cliAnswerOptionsFor(spec: CliActionSpec, dryRun: boolean): CliAnswerOptions {
  return { dryRun, writes: spec.writes, stateOnly: spec.writes && spec.stateOnly === true, guardsDelete: spec.review === true || confirmOf(spec) === "delete", runs: spec.writes && spec.runs !== undefined };
}

/**
 * What stands next to the error when an action threw: what the error carries itself ({@link cliErrorExtraOf}), and for a
 * writing action that failed in a real run `effect: "unknown"`, because it may have left something behind. Not added when
 * the action said what it left (`extra.effect`), in a dry run, for a reading action, and for the refusals that come before
 * any write (`usage`, `not-found`, `refused`, `needs-review`).
 */
export function cliFailureExtra(spec: CliActionSpec, dryRun: boolean, e: unknown): CliErrorExtra {
  const extra = cliErrorExtraOf(e);
  if (!spec.writes || dryRun || extra.effect !== undefined || cliErrorOf(e).code !== "failed") return extra;
  return { ...extra, effect: "unknown" };
}

/** Which guard keeps a real run of this action from writing: `review` (always), `confirm` (until the call names the switch),
 *  or none. A dry run needs no guard. */
export function cliGuard(spec: CliActionSpec, confirmed: boolean): "review" | "confirm" | null {
  if (!spec.writes) return null;
  if (spec.review === true) return "review";
  return confirmOf(spec) !== undefined && !confirmed ? "confirm" : null;
}

/**
 * What a guarded action answers to a real run it may not do ({@link cliGuard}): `needs-review` for a promised review,
 * `refused` for a missing confirm switch, each with the preview next to it (what it would do in `data.planned`, its summary
 * in the message; for a review the files in `needs_review`). Only the preview ran. A preview that found nothing to do needs
 * no guard: the caller answers it as an ordinary `unchanged`.
 */
export function cliGuardError(command: string, spec: CliActionSpec, preview: CliOutcome): { error: CliError; extra: CliErrorExtra } {
  const paths = [...(preview.paths ?? [])];
  const data = { ...(preview.data ?? {}), planned: { effect: preview.effect, paths } };
  const would = oneLine(preview.summary);
  if (spec.review === true) {
    const left = [...paths, ...(preview.needsReview ?? [])];
    return {
      error: {
        code: "needs-review",
        message: `the app promises a review before "${command}" writes, so the CLI only shows what it would do: ${would}`,
        hint: `Apply it in the app. With ${CLI_PARAM.dryRun} the preview comes as an ordinary answer.`,
      },
      extra: { data, ...(left.length > 0 ? { needsReview: left } : {}) },
    };
  }
  const name = confirmOf(spec) ?? "its confirm switch";
  return {
    error: {
      code: "refused",
      message: `"${command}" runs only with the switch ${name}; it would do this: ${would}`,
      hint: `Add ${name} to run it, or ${CLI_PARAM.dryRun} to get the preview as an ordinary answer.`,
    },
    extra: { data, ...(preview.needsReview !== undefined && preview.needsReview.length > 0 ? { needsReview: preview.needsReview } : {}) },
  };
}

/** The envelope of a failure. `extra.effect` is given only when the failed run may have left something behind. */
export function cliErrorEnvelope(command: string, error: CliError, extra: CliErrorExtra = {}): CliErrorEnvelope {
  const clean: CliError = { code: error.code, message: error.message, ...(filled(error.hint) ? { hint: error.hint } : {}) };
  const env: CliErrorEnvelope = { contract: CLI_CONTRACT, ok: false, command, error: clean };
  if (extra.effect !== undefined) {
    env.effect = extra.effect;
    env.paths = [...(extra.paths ?? [])];
  }
  if (extra.needsReview !== undefined && extra.needsReview.length > 0) env.needs_review = [...extra.needsReview];
  if (extra.data !== undefined) {
    // The error stands either way; what looks like a secret next to it is withheld, and the hint says so.
    const secrets = cliSecretPaths(extra.data);
    if (secrets.length === 0) env.data = extra.data;
    else env.error.hint = `${clean.hint === undefined ? "" : `${clean.hint} `}(data withheld: ${secrets.map((p) => `data.${p}`).join(", ")} looks like a secret)`;
  }
  return env;
}

/**
 * The envelope of an action that ran. With `dryRun` the outcome is what the real run would do: the envelope then says
 * `effect: "none"`, `dry_run: true` and carries the outcome under `planned`. **An outcome the contract does not allow never
 * leaves as a success** (a change without paths, paths on a reading answer or next to `stateOnly`, a dry run that plans
 * nothing a run could do, text under a field named like a secret, with `opts.writes` an effect that contradicts the
 * action's description, with `opts.guardsDelete: false` a delete in the vault, and with `opts.runs` a `started` from an
 * action that names no run or anything but `started` and `unchanged` from one that does): the answer becomes `failed` and names
 * the defect, with `effect: "unknown"` unless it was a dry run or an action described as reading that claimed no effect.
 */
export function cliOkEnvelope(command: string, outcome: CliOutcome, opts: CliAnswerOptions = {}): CliEnvelope {
  const dryRun = opts.dryRun === true;
  const paths = [...(outcome.paths ?? [])];
  const head = { contract: CLI_CONTRACT, ok: true as const, command };
  const tail = {
    ...(opts.stateOnly === true ? { state_only: true as const } : {}),
    ...(outcome.needsReview !== undefined && outcome.needsReview.length > 0 ? { needs_review: [...outcome.needsReview] } : {}),
    data: outcome.data ?? {},
  };
  const env: CliOkEnvelope = dryRun
    ? { ...head, effect: "none", paths: [], dry_run: true, planned: { effect: outcome.effect as CliPlanned["effect"], paths }, ...tail }
    : { ...head, effect: outcome.effect, paths, ...tail };
  const defects = validateCliEnvelope(env);
  if (opts.writes === false && dryRun) defects.push("the action is described as reading and has no dry run");
  else if (opts.writes === false && outcome.effect !== "none") defects.push(`the action is described as reading but answered with effect "${outcome.effect}"`);
  else if (opts.writes === true && !dryRun && outcome.effect === "none") defects.push('the action is described as writing but answered with effect "none"; nothing to do is "unchanged"');
  if (opts.guardsDelete === false && opts.stateOnly !== true && outcome.effect === "deleted") defects.push(`the action deletes in the vault but its description does not ask for "${CLI_PARAM.delete}"`);
  if (opts.runs === false && outcome.effect === "started") defects.push('the action answered "started" but its description names no run');
  if (opts.runs === true && outcome.effect !== "started" && outcome.effect !== "unchanged" && outcome.effect !== "none") {
    defects.push(`the action is described as starting a run but answered with effect "${outcome.effect}"; it answers "started", or "unchanged" when there is nothing to do`);
  }
  for (const p of cliSecretPaths(tail.data)) defects.push(`data.${p} looks like a secret; an answer never carries one, it says only whether one is set`);
  if (defects.length === 0) return env;
  const error: CliError = { code: "failed", message: `the action answered outside the contract: ${defects.join("; ")}` };
  const harmless = dryRun || (opts.writes === false && outcome.effect === "none");
  return cliErrorEnvelope(command, error, harmless ? {} : { effect: "unknown" });
}

/** The text form of an error: one line that starts with `Error: `, like the core CLI. */
export function cliErrorText(error: CliError): string {
  const hint = filled(error.hint) ? ` ${oneLine(error.hint)}` : "";
  return `Error: ${oneLine(error.message)} (${error.code})${hint}`;
}

/** The text form of an outcome: the summary as the first line (marked for a dry run), then the details, then one line per
 *  case the action left for a review in the app. No colour codes. The first line never starts with `Error:` (it gets `OK: `
 *  in front: the CLI reports a thrown error that way and a caller could not tell the two apart) and is never empty. */
export function cliText(outcome: CliOutcome, dryRun = false): string {
  const summary = oneLine(outcome.summary);
  // The CLI reports a thrown error as a line that starts with `Error: `; a success that began so would be read as one.
  const first = `${dryRun ? "(dry run, nothing written) " : ""}${summary === "" ? "(no summary)" : summary}`;
  const lines = [/^error:/i.test(first) ? `OK: ${first}` : first];
  for (const line of outcome.details ?? []) if (oneLine(line) !== "") lines.push(oneLine(line));
  for (const item of outcome.needsReview ?? []) lines.push(`needs a review in the app: ${oneLine(item)}`);
  return lines.join("\n");
}

/** The one way an action's outcome leaves a handler: judged once, then rendered as text or as the envelope. */
export function cliAnswer(command: string, outcome: CliOutcome, format: CliFormat, opts: CliAnswerOptions = {}): string {
  const env = cliOkEnvelope(command, outcome, opts);
  if (!env.ok) return format === "json" ? JSON.stringify(env) : cliErrorText(env.error);
  return format === "json" ? JSON.stringify(env) : cliText(outcome, opts.dryRun === true);
}

/** The one way an error leaves a handler. The text form is the one line; what `extra` holds shows in the envelope only. */
export function cliErrorAnswer(command: string, error: CliError, format: CliFormat, extra: CliErrorExtra = {}): string {
  return format === "json" ? JSON.stringify(cliErrorEnvelope(command, error, extra)) : cliErrorText(error);
}

// ── the status command ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface CliStatusAction {
  /** The full command name. */
  name: string;
  description: string;
  writes: boolean;
  /** Set when the action writes the plugin's own state only. */
  state_only?: true;
  /** The app promises a review first: the command is the preview, a real run answers `needs-review`. */
  review?: true;
  /** The switch a real run has to carry. */
  confirm?: CliConfirmKind;
  /** Where the action writes besides what its scope names, and the key in `state` that shows the place. */
  writes_to?: { description: string; state: string };
  /** The action starts a run: the key in `state` that says whether one is under way, the full command that cancels it,
   *  and, if the plugin names it, the key in `state` that shows how the last run ended. */
  runs?: { state: string; cancel: string; last?: string };
  params: (CliParamSpec & { required: boolean })[];
}

export interface CliStatusData {
  plugin: { id: string; version: string };
  contract: number;
  actions: CliStatusAction[];
  /** A small state the plugin names on purpose ("index ready"). Never a secret. */
  state?: Record<string, unknown>;
}

/** The outcome of `<plugin-id>:status`: the plugin, the contract number, every command (status first) and the state. */
export function cliStatusOutcome(
  pluginId: string,
  version: string,
  specs: readonly CliActionSpec[],
  state?: Record<string, unknown>,
): CliOutcome {
  const actions: CliStatusAction[] = [cliStatusSpec(), ...specs].map((s) => ({
    name: cliCommandName(pluginId, s.name),
    description: s.description,
    writes: s.writes,
    ...(s.writes && s.stateOnly === true ? { state_only: true as const } : {}),
    ...(s.writes && s.review === true ? { review: true as const } : {}),
    ...(confirmOf(s) === undefined ? {} : { confirm: confirmOf(s) }),
    ...(s.writes && s.writesTo !== undefined ? { writes_to: { description: s.writesTo.description, state: s.writesTo.state } } : {}),
    ...(s.writes && s.runs !== undefined ? { runs: { state: s.runs.state, cancel: cliCommandName(pluginId, s.runs.cancel), ...(s.runs.last === undefined ? {} : { last: s.runs.last }) } } : {}),
    params: cliParamsFor(s),
  }));
  const data: CliStatusData = { plugin: { id: pluginId, version }, contract: CLI_CONTRACT, actions, ...(state === undefined ? {} : { state }) };
  const mark = (a: CliStatusAction): string => {
    if (!a.writes) return "";
    const guard = a.review === true ? "; preview only, the app reviews first" : a.confirm === undefined ? "" : `; needs ${a.confirm}`;
    const outcome = a.runs?.last === undefined ? "" : `, last outcome ${a.runs.last}`;
    const run = a.runs === undefined ? "" : `; starts a run, state ${a.runs.state}${outcome}, cancel with ${a.runs.cancel}`;
    return ` (${a.state_only === true ? "writes plugin state" : "writes"}${run}${guard})`;
  };
  const details = actions.map((a) => `${a.name}${mark(a)}: ${a.description}`);
  for (const [k, v] of Object.entries(state ?? {})) details.push(`state ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
  return {
    summary: `${pluginId} ${version}: ${actions.length} command${actions.length === 1 ? "" : "s"}, contract ${CLI_CONTRACT}`,
    details,
    effect: "none",
    data: { ...data },
  };
}
