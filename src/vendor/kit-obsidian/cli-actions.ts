// vendored from obsidian-kit@0.173.0, src/obsidian/cli-actions.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** cli-actions — binds a plugin's actions to the Obsidian CLI (`Plugin.registerCliHandler`, Obsidian 1.12.2) under the contract of code-kit
 *  `pure/cli-contract`. A plugin describes its actions and hands them over once in `onload`; this module registers `<plugin-id>:status` and one
 *  command per action, checks what the CLI handed to the handler, resolves `path=`, `file=` and `folder=`, catches whatever the action throws
 *  and answers as readable text or, with `format=json`, as the envelope. The handler is a thin translator: an action calls the same function as
 *  the palette command, it does not carry the logic a second time.
 *
 *  What a plugin can rely on:
 *  - **An app without the API registers nothing and the plugin loads all the same.** `registerCliActions` never throws: not without
 *    `registerCliHandler`, not for a description the contract forbids, not when the app refuses a command name.
 *  - **Descriptions that contradict the contract are refused as a whole.** No action is registered then; `<plugin-id>:status` answers `failed`
 *    and names every defect, the same list comes back in `defects`, and one `console.error` says so. A plugin's own test asserts
 *    `expect(registered.defects).toEqual([])`.
 *  - **A dry run cannot write.** A writing action carries two functions, `preview` and `run`. With `dry-run` only `preview` is called.
 *  - **A writing action is called with a resolved scope or not at all.** Without one of its scope parameters the answer is `usage`; a `file=`
 *    name that fits more than one file is `usage` for a writing action (the design: an ambiguous name is an error there).
 *  - **No answer leaves outside the contract.** Unknown parameter: `usage`, never dropped. A thrown `CliActionError` keeps its code; anything
 *    else is `failed`, and for a writing action in a real run with `effect: "unknown"`. An outcome that contradicts the description (a reading
 *    action with an effect), a change without paths or text under a field named like a secret leaves as `failed`, not as a success.
 *  - With `format=json` the answer is the envelope and nothing else, on one line (`obsidian-shell run` reads the whole output as one object).
 *
 *  - **What the app guards, the CLI guards the same way, and the description says which guard it is.** `review: true` (the app promises a
 *    review before it writes): `run` is never called from the CLI; a real run calls `preview` and answers `needs-review` with it.
 *    `confirm: "delete" | "overwrite"` (the app asks a plain safety question): `run` is called only when the call carries the switch of that
 *    name; without it `preview` is called and the answer is `refused` with the preview. A preview that finds nothing to do is answered as
 *    `unchanged` in both cases. Where a review is promised case by case, the action has neither field: its `run` writes exactly the cases
 *    the app writes without asking and names the others in `needsReview`.
 *  - **The status command checks itself.** The state a plugin shows there is its positive list of settings and switches: short values only
 *    (true or false, a number, one line of text), and it has to show the place of every action that names one (`writesTo`). A status that
 *    breaks this answers `failed` and says why.
 *
 *  - **A run that outlasts a call is started, not awaited.** An action described with `runs` answers `started` at once; the status command
 *    shows under the named state key whether the run is under way, and lists the command that cancels it. `run` starts the work and returns;
 *    a second start while one is under way is the plugin's `refused`. With `runs.last` the description also names the state key under which the
 *    status shows how the last run ended: one of `ok`, `incomplete`, `failed`, `cancelled`, `never` (`CLI_RUN_OUTCOMES` of the contract). The status
 *    command holds that word on every call: another word there, an empty text or no value makes the status `failed`.
 *
 *  - **What trails behind a run counts as the run.** A plugin that reacts to its own writes (an automatic that renames, relinks or reindexes
 *    seconds later) keeps that reaction inside the scope the call named: "writes nothing outside the scope" holds for what follows the answer
 *    as well. This module cannot see it; the plugin's own test does (found at filename-sanitizer: after a `folder=` run its automatic renamed
 *    the folder itself). What Obsidian does as a consequence (it rewrites links after a rename) is said in the action's description and
 *    counted in `data.linked_from` (the contract fixes the name). Not meant: what the plugin's automatic would do anyway on a change by
 *    anyone (a note Obsidian rewrote while it updated links reaches it as a modification like any other), and standing background work an
 *    action only releases (`stateOnly` with `writesTo`).
 *
 *  - **An answer is held against the vault where it names something.** After a real run every path under `created` and `changed` has to be
 *    in the vault and every path under `deleted` gone; else the answer is `failed`. So an action that deletes while it says `changed` is
 *    caught at the path it names. And an action names only what something named: for one without `writesTo`, called without a value
 *    parameter of its own, every path lies in the scope (a file scope also holds the file under a new name in its folder). A value names
 *    no file to delete: a deleted path lies in the scope whatever the call carried. A path that nothing named is `failed`, in the dry run as well. What an action does without naming it, no check here sees:
 *    that is what the run against a throwaway vault is for.
 *
 *  - **The root folder is the whole vault.** `folder=/` on an action that does not offer `all` is `usage`.
 *
 *  - **An action that releases background work names where it writes.** For `stateOnly` with `writesTo` this module puts the place into the
 *    answer (`data.writes_to` with `place` and `description`, one line in the text form), so that a caller knows without the status command.
 *
 *  - **The status command lists what is registered.** An action whose name the app refused is a defect and is not listed.
 *
 *  Measured at the real CLI (Obsidian 1.16.0, a second instance, line cli-shell on 2026-12-04) and built in accordingly:
 *  - Parameters arrive as text, a switch without a value as `"true"`; the CLI adds no key of its own ({@link CLI_HOST_KEYS} stays empty).
 *  - An unknown parameter reaches the handler, and so does `vault=` behind the command, where it selects nothing: both are `usage` here.
 *  - A parameter declared to the CLI as required is refused by the CLI itself when it is missing, in two lines outside the contract and
 *    also under `format=json`. So nothing is declared as required (`flagsFor`): the description says "(required)", this module checks, and
 *    the answer is the envelope.
 *  - The CLI waits for an asynchronous handler and runs two calls side by side. Measured up to 300 s with no limit of its own (line cli-shell-2,
 *    the window of the instance visible and in front); a hidden window and anything beyond 300 s are not measured.
 *  - What a handler throws arrives as one line `Error: <text>`, and a returned text that starts so is not told apart from it. No handler of
 *    this module throws, and a success in text form never starts with `Error:` (the contract's `cliText`). The exit code of the CLI for an
 *    error is not measured: nothing here relies on it.
 *  - A second registration of a name throws in the plugin; `registerCliActions` catches it and reports it as a defect.
 *
 *  New in the kit (2026-12-04, line cli-vertrag). No plugin carried a CLI binding before; the shape comes from the approved design and is formed
 *  at filename-sanitizer, epub-exporter and vault-retrieval. Proven at the real CLI on 2026-12-04 (Obsidian 1.16.0, a second instance, a
 *  throwaway vault per run): the three plugins, and the guards `confirm: "delete"` and `review: true` at the guest plugin `pilot/cli-proof`.
 *  The test bench `obsidian-shell plugin-check` proves a plugin's status command and help; that a writing action does what its answer says
 *  is proven only by a run that compares the vault before and after each call (the plan next to the guest plugin shows the form). */

import { TFile, TFolder, normalizePath, type App, type Plugin } from "obsidian";
import { settingsGate, type SettingsGate } from "./external-settings";
import {
  CLI_PARAM, CliActionError, checkCliParams, cliAnswer, cliAnswerOptionsFor, cliCommandName, cliErrorAnswer, cliErrorEnvelope, cliErrorOf, cliFailureExtra, cliGuard,
  cliGuardError, cliOkEnvelope, cliParamsFor, cliStatusOutcome, cliStatusSpec, validateCliActions, validateCliStatus,
  type CliActionSpec, type CliError, type CliErrorExtra, type CliFormat, type CliOutcome, type CliParamsCheck, type CliScope,
} from "../kit/cli-contract";

/** Keys the CLI itself puts into a handler's parameters and this module must not judge. Measured at Obsidian 1.16.0: it adds none. */
export const CLI_HOST_KEYS: readonly string[] = [];

/** What the caller pointed an action at, resolved against the vault. */
export type CliTarget =
  | { kind: "file"; file: TFile; /** Which parameter named it. */ by: "path" | "file" }
  | { kind: "folder"; folder: TFolder }
  | { kind: "all" };

/** One call of an action, checked and resolved. */
export interface CliCall {
  app: App;
  /** The full command name, `<plugin-id>:<action>`. */
  command: string;
  /** The scope the caller gave. `null` only for an action that may be called without one (it then says in its answer what it referred to). */
  target: CliTarget | null;
  /** The action's own value parameters that were given. */
  values: Readonly<Record<string, string>>;
  /** The action's own switches, each `true` or `false`. */
  flags: Readonly<Record<string, boolean>>;
  format: CliFormat;
  /** `true` when the caller gave `dry-run`. A preview that has an effect in the app (a notice, a waiting state) skips it then. */
  dryRun?: boolean;
}

export type CliRun = (call: CliCall) => CliOutcome | Promise<CliOutcome>;

/** An action that only reads. Its outcome says `effect: "none"`. */
export interface CliReadAction extends CliActionSpec {
  writes: false;
  run: CliRun;
}

/** An action that writes, to the vault or (with `stateOnly`) to the plugin's own state. */
export interface CliWriteAction extends CliActionSpec {
  writes: true;
  dryRun: true;
  /** What `run` would do, without writing: the outcome carries the would-be `effect` (`unchanged` when there is nothing to do) and `paths`.
   *  Also what a guarded action answers with when it may not run (`review`, or `confirm` without its switch). */
  preview: CliRun;
  /** Does it. Never called with `dry-run`, never for an action with `review: true`, and for one with `confirm` only when the call carries
   *  the switch. */
  run: CliRun;
}

export type CliAction = CliReadAction | CliWriteAction;

export interface CliActionsOptions {
  /** The state the plugin shows on purpose in the status command: its positive list of settings and switches ("index ready", the export
   *  folder). Short values only: true or false, a number, one line of text. Never a secret, never text from notes or from a model. Every
   *  action with `writesTo` names a key of it. */
  state?: () => Record<string, unknown>;
  /** Replaces the message of every exception that is no `CliActionError` (the app, a library, a bug, also while `path=`/`file=` is resolved)
   *  with this fixed text: such a message can carry a path, an address or content that the command line should not pass on. The original
   *  goes to the console. Without it the message of the exception is the answer. */
  foreignErrorMessage?: string;
}

export interface CliRegistration {
  /** `false` on an app without `registerCliHandler` (below 1.12.2): nothing was registered. */
  available: boolean;
  /** The command names that were registered, the status command first. */
  commands: string[];
  /** What kept actions from being registered, one sentence each; empty when everything is bound. */
  defects: string[];
}

type CliFlagMap = Record<string, { value?: string; description: string; required?: boolean }>;
type CliHandlerFn = (params: Record<string, string>) => Promise<string>;
type CliRegisterFn = (command: string, description: string, flags: CliFlagMap | null, handler: CliHandlerFn) => void;
type CliParamsOk = Extract<CliParamsCheck, { ok: true }>;

/** The files with the name of `file`, unless `given` is its exact vault path (with or without the extension). */
function filesNamedLike(app: App, file: TFile, given: string): TFile[] {
  const exact = normalizePath(given);
  if (exact === file.path || `${exact}.${file.extension}` === file.path) return [file];
  return app.vault.getFiles().filter((f) => f.name === file.name);
}

/**
 * Resolves the scope a caller gave against the vault. `path=` is an exact path to a file, `file=` a name resolved like a wikilink
 * (`metadataCache.getFirstLinkpathDest` from the vault root, as the core CLI does), `folder=` an exact path to a folder (`/` is the root).
 * Throws a `CliActionError`: `not-found` when nothing or the wrong kind is there, and for `ambiguousIsError` (writing actions) `usage` when the
 * `file=` name fits more than one file. `null` stays `null`.
 */
export function resolveCliTarget(app: App, scope: CliScope | null, ambiguousIsError = false): CliTarget | null {
  if (scope === null) return null;
  if (scope.kind === "all") return { kind: "all" };
  const given = scope.value;
  if (scope.kind === "folder") {
    const path = normalizePath(given);
    const found = path === "/" || path === "" ? app.vault.getRoot() : app.vault.getAbstractFileByPath(path);
    if (found instanceof TFolder) return { kind: "folder", folder: found };
    const what = found instanceof TFile ? `"${given}" is a file, not a folder` : `no folder at "${given}"`;
    throw new CliActionError("not-found", what, `${CLI_PARAM.folder}= takes the path of a folder from the vault root.`);
  }
  if (scope.kind === "path") {
    const found = app.vault.getAbstractFileByPath(normalizePath(given));
    if (found instanceof TFile) return { kind: "file", file: found, by: "path" };
    const what = found instanceof TFolder ? `"${given}" is a folder, not a file` : `no file at "${given}"`;
    throw new CliActionError("not-found", what, `${CLI_PARAM.path}= takes the exact path from the vault root, with the file extension.`);
  }
  const file = app.metadataCache.getFirstLinkpathDest(given, "");
  if (!(file instanceof TFile)) {
    throw new CliActionError("not-found", `no file named "${given}"`, `${CLI_PARAM.file}= resolves a name like a wikilink; ${CLI_PARAM.path}= takes an exact path.`);
  }
  if (ambiguousIsError) {
    const same = filesNamedLike(app, file, given);
    if (same.length > 1) {
      const shown = same.slice(0, 5).map((f) => f.path).join(", ");
      throw new CliActionError("usage", `"${given}" fits ${same.length} files`, `A writing action needs exactly one: give it with ${CLI_PARAM.path}= (${shown}${same.length > 5 ? ", …" : ""}).`);
    }
  }
  return { kind: "file", file, by: "file" };
}

/** Does a vault path lie in the scope? A folder scope holds what is inside the folder, at any depth, not the folder itself. */
export function cliInScope(target: CliTarget, path: string): boolean {
  if (target.kind === "all") return true;
  if (target.kind === "file") return target.file.path === path;
  return target.folder.isRoot() || path.startsWith(`${target.folder.path}/`);
}

/** The files of a scope: the one file, the files below a folder, or every file of the vault (notes and attachments alike). */
export function cliScopeFiles(app: App, target: CliTarget): TFile[] {
  if (target.kind === "file") return [target.file];
  return app.vault.getFiles().filter((f) => cliInScope(target, f.path));
}

/** `file`, if it is a Markdown note; else a `CliActionError` `usage`. */
export function cliMarkdownFile(file: TFile): TFile {
  if (file.extension === "md") return file;
  throw new CliActionError("usage", `${file.path} is not a Markdown note`, "Give a note (.md).");
}

/** The one Markdown note an action works on. Throws a `CliActionError` `usage` when the call names none, a folder, or a file that is no note. */
export function cliTargetNote(call: Pick<CliCall, "target">): TFile {
  if (call.target?.kind !== "file") throw new CliActionError("usage", "this action needs one note", "Give path= or file=.");
  return cliMarkdownFile(call.target.file);
}

export interface CliTargetFileOptions {
  /** What the action needs, with its article: "an SVG file", "a JSON file", "a file". */
  noun: string;
  /** Allowed extensions without the dot, compared without regard to case. */
  extensions?: readonly string[];
  /** A check of your own (audio: a predicate over the path); it counts beside `extensions`. */
  accepts?: (file: TFile) => boolean;
  /** The hint of the refusal when the file is of another kind. */
  hint?: string;
}

/** The one file of a kind an action works on, the counterpart of {@link cliTargetNote}. Throws a `CliActionError` `usage` when the call names none,
 *  a folder, or a file that `extensions` or `accepts` turns down. With neither of the two every file counts.
 *  Carriers (read 2026-12-13): json-editor, svg-studio, audio-interface, image-to-markdown, three-d-codeblocks; svg-studio is the form followed.
 *  @example cliTargetFile(call, { noun: "an SVG file", extensions: ["svg"], hint: "Give a .svg file." }) */
export function cliTargetFile(call: Pick<CliCall, "target">, options: CliTargetFileOptions): TFile {
  const { noun, extensions, accepts, hint } = options;
  if (call.target?.kind !== "file") throw new CliActionError("usage", `this action needs one ${noun.replace(/^an? /, "")}`, "Give path= or file=.");
  const { file } = call.target;
  const extension = file.extension.toLowerCase();
  if ((extensions !== undefined && !extensions.some((e) => e.toLowerCase() === extension)) || accepts?.(file) === false) {
    throw new CliActionError("usage", `${file.path} is not ${noun}`, hint);
  }
  return file;
}

/** How an answer names what it referred to: the path of the file, `folder <path>`, or `the whole vault`. */
export function cliTargetLabel(target: CliTarget): string {
  if (target.kind === "all") return "the whole vault";
  if (target.kind === "file") return target.file.path;
  return target.folder.isRoot() ? "the whole vault" : `folder ${target.folder.path}`;
}

/** What the CLI handed over, as text. Measured: every value is a string, a switch is `"true"`. A `true` or a number (a later CLI, a test) is
 *  taken as its text, so the check below judges it instead of dropping it. */
function textParams(params: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof params !== "object" || params === null) return out;
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    out[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return out;
}

/** The flags as the CLI's help shows them. Nothing is declared as required: the CLI would then refuse a call without the parameter itself,
 *  before the handler, in two lines that are no envelope (measured). The help says "(required)", the check is `checkCliParams`. */
function flagsFor(spec: CliActionSpec): CliFlagMap {
  const flags: CliFlagMap = {};
  for (const p of cliParamsFor(spec)) {
    flags[p.name] = { description: p.required ? `${p.description} (required)` : p.description, ...(p.value === undefined ? {} : { value: p.value }) };
  }
  return flags;
}

function describeDefects(id: unknown, actions: readonly CliAction[], hasState: boolean): string[] {
  try {
    const defects = validateCliActions(typeof id === "string" ? id : "", actions);
    for (const action of actions) {
      const fns = action as unknown as { name?: unknown; writes?: unknown; run?: unknown; preview?: unknown; writesTo?: unknown; runs?: unknown };
      const label = `action "${String(fns.name)}"`;
      if (typeof fns.run !== "function") defects.push(`${label} has no run function`);
      if (fns.writes === true && typeof fns.preview !== "function") defects.push(`${label} writes but has no preview function for its dry run`);
      if (fns.writesTo !== undefined && !hasState) defects.push(`${label} names where it writes, but the plugin shows no state in its status`);
      if (fns.runs !== undefined && !hasState) defects.push(`${label} starts a run, but the plugin shows no state in its status`);
    }
    return defects;
  } catch (e) {
    return [`the action descriptions cannot be read: ${cliErrorOf(e).message}`];
  }
}

/** An answer carries text from files the plugin did not write. A control character in it (all but line break and tab) would reach the terminal and
 *  could clear the screen or cover earlier lines: the text form shows a replacement character, JSON escapes it, so its data stay the same. */
function forTerminal(answer: string, format: CliFormat): string {
  return answer.replace(/\p{Cc}/gu, (c) => {
    if (c === "\n" || c === "\t") return c;
    return format === "json" ? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}` : "\uFFFD";
  });
}

/** How an error leaves a handler. Under `created`, `changed` and `deleted` the contract asks for paths. A failed run that claims such an effect
 *  and names none: a state-only action has no file to name, its envelope says `state_only`, as its successes do; any other action did not say
 *  where it wrote, so the effect is `unknown`. */
function errorAnswer(spec: CliActionSpec, command: string, error: CliError, format: CliFormat, extra: CliErrorExtra): string {
  if (extra.effect === undefined || (extra.paths ?? []).length > 0) return cliErrorAnswer(command, error, format, extra);
  if (spec.writes && spec.stateOnly === true) {
    return format === "json" ? JSON.stringify({ ...cliErrorEnvelope(command, error, extra), state_only: true }) : cliErrorAnswer(command, error, format, extra);
  }
  const claimsWrite = extra.effect === "created" || extra.effect === "changed" || extra.effect === "deleted";
  return cliErrorAnswer(command, error, format, claimsWrite ? { ...extra, effect: "unknown" } : extra);
}

/** A real run of an action that may not run: only its preview is called. Nothing to do is an ordinary `unchanged`; anything else leaves as
 *  `needs-review` (a promised review) or `refused` (the confirm switch is missing), with the preview next to it. */
async function guarded(command: string, action: CliWriteAction, call: CliCall, named: (outcome: CliOutcome) => CliOutcome): Promise<CliOutcome> {
  const preview = named(await action.preview(call));
  if (preview.effect === "unchanged" && (preview.needsReview ?? []).length === 0) return preview;
  const { error, extra } = cliGuardError(command, action, preview);
  throw new CliActionError(error.code, error.message, error.hint, extra);
}

/** `saveData` does not throw when the write fails: a run that saved the settings is held against `data.json`, so it never answers a success for a setting that is gone at the next start. */
async function heldAgainstFile(gate: SettingsGate | undefined, since: number, command: string, outcome: CliOutcome): Promise<void> {
  if (gate === undefined) return;
  const held = await gate.kept(since);
  if (held === "kept") return;
  // What the run already changed stays in the answer, so nobody runs a creating command twice.
  throw new CliActionError(
    "failed",
    held === "lost" ? `"${command}" ran, but data.json does not hold the new settings` : `"${command}" ran, but data.json cannot be read, so the new settings are not confirmed`,
    "Check free space and write protection of the plugin folder. The answer names what the run already changed.",
    { effect: outcome.effect, paths: outcome.paths },
  );
}

/** `folder=/` is the whole vault: an action that does not offer `all` does not take it through the folder either. */
function refuseWholeVault(action: CliActionSpec, target: CliTarget | null): void {
  if (target?.kind === "folder" && target.folder.isRoot() && !(action.scope ?? []).includes("all")) {
    throw new CliActionError("usage", "the root folder is the whole vault, and this action does not take the whole vault", `Name a folder below the root with ${CLI_PARAM.folder}=.`);
  }
}

/** A path in the answer that nothing named: not what the scope holds, although neither the description (`writesTo`) nor a value parameter of
 *  the call could have named another place. A file scope also holds the file under a new name in its folder (a rename in place). A deleted
 *  path has to lie in the scope whatever the call carried. `null` when every path is accounted for. */
function unnamedPath(action: CliWriteAction, target: CliTarget | null, values: Readonly<Record<string, string>>, outcome: CliOutcome): string | null {
  if (target === null || action.writesTo !== undefined) return null;
  const deleted = outcome.effect === "deleted";
  if (!deleted && Object.keys(values).length > 0) return null;
  const folderOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  for (const raw of outcome.paths ?? []) {
    const path = normalizePath(raw);
    if (cliInScope(target, path)) continue;
    if (!deleted && target.kind === "file" && folderOf(path) === folderOf(target.file.path)) continue;
    return raw;
  }
  return null;
}

/** After a real run: what the answer names is held against the vault. Under `created` and `changed` every path is there, under `deleted`
 *  none is. The adapter is asked first, because it sees what was written past Obsidian's file list (`adapter.writeBinary`) before the list
 *  does; a path the adapter does not report but Obsidian's list knows counts as there. A net, not the proof: where the adapter cannot say
 *  (no `exists`, a throw) and the list knows nothing, the path is passed over. */
async function heldAgainstVault(app: App, command: string, outcome: CliOutcome): Promise<void> {
  const gone = outcome.effect === "deleted";
  if (!gone && outcome.effect !== "created" && outcome.effect !== "changed") return;
  const adapter = app.vault.adapter as unknown as { exists?: (path: string) => Promise<unknown> } | undefined;
  for (const raw of outcome.paths ?? []) {
    const path = normalizePath(raw);
    let onDisk: unknown;
    let listed = false;
    try {
      onDisk = typeof adapter?.exists === "function" ? await adapter.exists(path) : undefined;
    } catch {
      onDisk = undefined;
    }
    try {
      listed = app.vault.getAbstractFileByPath(path) !== null;
    } catch {
      listed = false;
    }
    if (gone && (onDisk === true || (typeof onDisk !== "boolean" && listed))) {
      throw new CliActionError("failed", `"${command}" says it deleted ${raw}, which is still in the vault`);
    }
    if (!gone && onDisk === false && !listed) {
      throw new CliActionError("failed", `"${command}" says ${outcome.effect} and names ${raw}, which is not in the vault after the run`, "An action that deletes answers deleted and carries the delete guard.");
    }
  }
}

/** An action on plugin state that releases background work which writes in the vault (`stateOnly` with `writesTo`): the answer names the
 *  place too, in `data.writes_to` and as one line of the text form. Nothing released (`unchanged`), nothing named. */
function withReleasedPlace(action: CliWriteAction, state: CliActionsOptions["state"], outcome: CliOutcome): CliOutcome {
  if (action.stateOnly !== true || action.writesTo === undefined || outcome.effect === "unchanged") return outcome;
  let shown: unknown;
  try {
    shown = state?.()[action.writesTo.state];
  } catch {
    shown = undefined;
  }
  const place = typeof shown === "string" ? shown : shown === undefined || shown === null ? "" : JSON.stringify(shown);
  const description = action.writesTo.description;
  return {
    ...outcome,
    details: [...(outcome.details ?? []), `Work this releases goes on in the background and writes in the vault${place === "" ? "" : ` under ${place}`}: ${description}`],
    data: { ...(outcome.data ?? {}), writes_to: { place, description } },
  };
}

/**
 * Registers a plugin's actions at the CLI: `<plugin-id>:status` first, then `<plugin-id>:<name>` per action. Call it once in `onload`; the app
 * removes the handlers with the plugin. Never throws (see the module head): the result says what happened.
 */
export function registerCliActions(plugin: Plugin, actions: readonly CliAction[], options: CliActionsOptions = {}): CliRegistration {
  const id: string = plugin.manifest.id;
  const defects = describeDefects(id, actions, typeof options.state === "function");
  const register: unknown = (plugin as unknown as { registerCliHandler?: unknown }).registerCliHandler;
  if (typeof register !== "function") return { available: false, commands: [], defects };
  const commands: string[] = [];
  const refused = [...defects];
  /** Actions whose name the app refused: a defect, and not listed by the status command. */
  const unbound = new Set<string>();

  type Produce = (check: CliParamsOk, command: string, previewOnly: () => void) => CliOutcome | Promise<CliOutcome>;
  const bind = (spec: CliActionSpec, produce: Produce): void => {
    const command = cliCommandName(id, spec.name);
    const answer = async (params: unknown): Promise<{ text: string; format: CliFormat }> => {
      let format: CliFormat = "text";
      // Nothing was asked to write: a dry run, or a guarded real run that calls nothing but the preview. A failure then claims no effect.
      let harmless = false;
      try {
        const check = checkCliParams(command, spec, textParams(params), { ignore: CLI_HOST_KEYS });
        format = check.format;
        if (!check.ok) return { text: cliErrorAnswer(command, check.error, format), format };
        harmless = check.dryRun;
        return { text: cliAnswer(command, await produce(check, command, () => { harmless = true; }), format, cliAnswerOptionsFor(spec, check.dryRun)), format };
      } catch (thrown) {
        let e: unknown = thrown;
        if (options.foreignErrorMessage !== undefined && !(thrown instanceof CliActionError)) {
          console.error(`[${id}] CLI: ${command} failed`, thrown);
          e = new Error(options.foreignErrorMessage);
        }
        const error = cliErrorOf(e);
        try {
          return { text: errorAnswer(spec, command, error, format, cliFailureExtra(spec, harmless, e)), format };
        } catch {
          // what the error carried could not be written as JSON; the error itself always can
          return { text: errorAnswer(spec, command, error, format, spec.writes && !harmless && error.code === "failed" ? { effect: "unknown" } : {}), format };
        }
      }
    };
    const handler: CliHandlerFn = async (params) => {
      const { text, format } = await answer(params);
      return forTerminal(text, format);
    };
    try {
      (register as CliRegisterFn).call(plugin, command, spec.description, flagsFor(spec), handler);
      commands.push(command);
    } catch (e) {
      defects.push(`${command}: the app refused the registration: ${cliErrorOf(e).message}`);
      unbound.add(spec.name);
    }
  };

  bind(cliStatusSpec(), (_check, command) => {
    if (refused.length > 0) {
      throw new CliActionError("failed", `the actions of this plugin contradict the contract and were not registered: ${refused.join("; ")}`);
    }
    const outcome = cliStatusOutcome(id, plugin.manifest.version, actions.filter((a) => !unbound.has(a.name)), options.state?.());
    // An envelope that is no success already says why (a secret in the state); the status rules are asked only of a success.
    const env = cliOkEnvelope(command, outcome);
    const wrong = env.ok ? validateCliStatus(env) : [];
    if (wrong.length > 0) throw new CliActionError("failed", `the status of this plugin contradicts the contract: ${wrong.join("; ")}`);
    return outcome;
  });
  if (refused.length === 0) {
    for (const action of actions) {
      bind(action, async (check, command, previewOnly) => {
        const target = resolveCliTarget(plugin.app, check.scope, action.writes);
        refuseWholeVault(action, target);
        const call: CliCall = { app: plugin.app, command, target, values: check.values, flags: check.flags, format: check.format, dryRun: check.dryRun };
        if (!action.writes) return action.run(call);
        const named = (outcome: CliOutcome): CliOutcome => {
          const stray = unnamedPath(action, target, check.values, outcome);
          if (stray !== null) {
            throw new CliActionError("failed", `"${command}" names ${stray}, which nothing in the call or in the description of the action named`, "An action writes what its scope holds, or says where else with writesTo.");
          }
          return withReleasedPlace(action, options.state, outcome);
        };
        if (check.dryRun) return named(await action.preview(call));
        if (cliGuard(action, check.confirmed) === null) {
          const gate = settingsGate(plugin);
          const saved = gate?.calls() ?? 0;
          const outcome = await action.run(call);
          await heldAgainstVault(plugin.app, command, outcome);
          await heldAgainstFile(gate, saved, command, outcome);
          return named(outcome);
        }
        previewOnly();
        return guarded(command, action, call, named);
      });
    }
  }
  if (defects.length > 0) console.error(`[${id}] CLI: ${defects.join("; ")}`);
  return { available: true, commands, defects };
}
