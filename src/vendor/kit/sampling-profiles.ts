// vendored from code-kit@0.152.0, src/ts/pure/sampling-profiles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Request profiles for local and hosted LLM backends: which sampling values, which
 *  reasoning_effort and which minimum token budget a plugin sends, per model family × mode,
 *  and which of those fields a backend actually honours.
 *
 *  Every value carries its source and whether it was measured. The tables are data, not
 *  policy: a plugin picks the mode, the user may override per mode × family, and the
 *  explanation returned by `resolveRequestParams` is what the settings UI shows.
 *
 *  Sources (full references in the design spec, obsidian-kit cockpit, 2026-09-23):
 *  - llm-setup `docs/reference/setup.md` (LM Studio 0.4.24+1, MLX 1.11.0, measured 2026-09-18..23)
 *  - verdigado/llm-configs `docs/reference/basismodelle.md`, `openwebui-api.md`
 *    (Open WebUI 0.11.3, measured 2026-09-15..22)
 *  - model cards as named per value. */

import { reasoningHappened } from "./reasoning";
import { stripThinkBlocks } from "./think-splitter";
import { isRecord } from "./is-record";

export const FAMILY_IDS = ["qwen4", "qwen3.8", "qwen3.6", "gemma4", "gpt-oss", "claude"] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];
/** Override key: a known family, or "unknown" for models the kit cannot place. */
export type FamilyKey = FamilyId | "unknown";

export const MODE_IDS = ["agent", "structured", "transform", "grounded", "companion", "creative", "complete"] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const BACKEND_IDS = ["lmstudio", "openwebui", "ollama", "openai", "anthropic", "unknown"] as const;
export type BackendId = (typeof BACKEND_IDS)[number];

/** Order matters: it is the distance {@link resolveThinkingLevel} clamps a stored level by. `xhigh` and `max` are Claude's two
 *  levels above `high` (0.39.0); every local family carries the value and the reserve of `high` there and never offers them.
 *  `minimal` (0.65.0) sits between `off` and `low` and is offered by gpt-oss alone, whose `off` cannot be turned off and is sent
 *  as `minimal`: it is the name of that state. Every other family carries the value and the reserve of `low` there and never offers it. */
export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

/** Sampling fields a family supplies (temperature comes from the mode). */
export type FamilyField = "top_p" | "top_k" | "min_p" | "presence_penalty";
export type FieldId = "temperature" | FamilyField | "reasoning_effort" | "max_tokens" | "seed";
/** Display and explanation order. */
export const FIELD_ORDER: readonly FieldId[] = [
  "temperature", "top_p", "top_k", "min_p", "presence_penalty", "reasoning_effort", "max_tokens", "seed",
];

export type Evidence = "measured" | "unmeasured";
/** effective = measured to work · accepted = accepted, effect unproven ·
 *  ignored = measured to have no effect · unsupported = backend does not know it / unmeasured. */
export type FieldSupport = "effective" | "accepted" | "ignored" | "unsupported";

export interface Sourced<V> { value: V; source: string; evidence: Evidence }

export interface FamilyProfile {
  label: string;
  /** Values while the model thinks (level !== "off"). */
  thinking: Partial<Record<FamilyField, Sourced<number>>>;
  /** Values with thinking off. */
  noThinking: Partial<Record<FamilyField, Sourced<number>>>;
  effort: Record<ThinkingLevel, Sourced<string>>;
  /** False when no reasoning_effort value switches thinking off (gpt-oss). */
  canTurnOff: boolean;
  /** Lower bound for temperature while thinking (vendor warns against greedy decoding). */
  thinkingTemperatureFloor?: Sourced<number>;
  /** Minimum max_tokens per level so thinking cannot eat the whole budget. */
  reserve: Record<ThinkingLevel, Sourced<number>>;
  /** Where one backend changes what the family does with the thinking level — measured per cell (family × backend),
   *  never guessed for the others. Read through {@link familyThinking}, not directly. */
  byBackend?: Partial<Record<BackendId, BackendThinking>>;
  /** Fields the family's API refuses on EVERY backend (a 400, not a no-op), so no mode, override or backend table can
   *  make them go out. The value is the reason; the source says where it was read. */
  unsupportedFields?: Partial<Record<FieldId, Sourced<string>>>;
}

/** What a backend changes for one family. A level or the whole `canTurnOff` that is not named stays the family's. */
export interface BackendThinking {
  canTurnOff?: boolean;
  effort?: Partial<Record<ThinkingLevel, Sourced<string>>>;
  reserve?: Partial<Record<ThinkingLevel, Sourced<number>>>;
  /** What one mode changes on top of this backend: for a request shape that was measured to behave differently. */
  byMode?: Partial<Record<ModeId, Omit<BackendThinking, "byMode">>>;
}

export interface ModeProfile { temperature: Sourced<number>; thinking: ThinkingLevel }
export interface BackendProfile {
  label: string;
  fields: Record<FieldId, FieldSupport>;
  /** Why a field is not sent on this backend, where the table has a reason of its own (`seed`). The explain row of a field the backend
   *  does not take or ignores carries it as `source`; a reason the FAMILY gives (`unsupportedFields`) goes first. */
  fieldNotes?: Partial<Record<FieldId, string>>;
  source: string;
  /** Name of the request key `reasoning_effort` is sent under when the backend calls it something else
   *  (`effort` on Anthropic). The explain row keeps the field name `reasoning_effort`. A FLAT key: the native Messages API
   *  wants it nested as `output_config.effort`, which the transport builds. */
  effortParam?: string;
  /** The effort values the backend takes. A value outside the list (`none` from a qwen mapping or an override) is not sent. */
  effortValues?: readonly string[];
}

const m = (value: number, source: string): Sourced<number> => ({ value, source, evidence: "measured" });
const u = (value: number, source: string): Sourced<number> => ({ value, source, evidence: "unmeasured" });
const ms = (value: string, source: string): Sourced<string> => ({ value, source, evidence: "measured" });
const us = (value: string, source: string): Sourced<string> => ({ value, source, evidence: "unmeasured" });

const CLAUDE_SAMPLING = "Anthropic docs (claude-api skill 2026-10-06; OpenAI compatibility page 2026-10-16): temperature, top_p, top_k removed on Claude Fable 5/5.1, Opus 5.5/5/4.8/4.7, non-default values refused on Sonnet 5.5 and Haiku 5.5; compatibility layer: temperature below 1 and top_p other than 0.99 return 400 on Claude 4.7 and newer";
const CLAUDE_REFUSED = "HTTP 400 on Claude 4.7 and newer; also withheld for Opus 4.6, Sonnet 4.6 and Opus 4.5, which accept it: the family decides, not the model";
const CLAUDE_EFFORT = "Anthropic docs (effort page and claude-api skill, 2026-10-26; effort page retrieved again 2026-10-27): output_config.effort low/medium/high/xhigh/max, sent by the transport (anthropic-wire) when GET /v1/models reports effort.supported; which model takes which level: CLAUDE_MODEL_LEVELS";
const CLAUDE_OFF = "Anthropic docs (effort page and claude-api skill, 2026-10-26): off is the lowest effort because our transport never sends thinking disabled; the API itself takes disabled up to effort high on Haiku 5.5 and Opus 5 and between_tools on Sonnet 5.5, returns 400 for it on Opus 5.5, and thinking is always on on Fable 5/5.1";
const CLAUDE_RESERVE = "Anthropic docs (claude-api skill 2026-10-06): max_tokens includes the adaptive thinking, default ~16000; conservative, unmeasured. For xhigh and max the reserve is 64000, see below";
const CLAUDE_RESERVE_TOP = "Anthropic docs (effort page, retrieved 2026-10-27, https://platform.claude.com/docs/en/build-with-claude/effort): at xhigh or max set a large max_tokens, \"starting at 64k tokens and tuning from there is a reasonable default\" (Opus 5, 4.8, 4.7); unmeasured. Below the output limit of every model that was read (128K; the models with 64K have neither xhigh nor max), but a non-streaming request with a large max_tokens can run into the request time limit (HTTP 504), which is why the wire layer keeps 16000 for non-streaming";
const cn = (value: string, source: string): Sourced<string> => ({ value, source, evidence: "unmeasured" });
const NOT_OFFERED = "not offered (thinkingLevels): same as high";
/** The four levels a local family has, completed with `xhigh` and `max` as copies of `high` and `minimal` as a copy of `low`
 *  (`thinkingLevels` never offers them there, but the records stay complete for `familyThinking` and its callers). A family that
 *  does offer `minimal` (gpt-oss) passes its own. */
function withAbove<V>(base: Record<"off" | "low" | "medium" | "high", Sourced<V>> & { minimal?: Sourced<V> }): Record<ThinkingLevel, Sourced<V>> {
  const above = (): Sourced<V> => ({ value: base.high.value, source: NOT_OFFERED, evidence: "unmeasured" });
  const minimal: Sourced<V> = base.minimal ?? { value: base.low.value, source: "not offered (thinkingLevels): same as low", evidence: "unmeasured" };
  return { ...base, minimal, xhigh: above(), max: above() };
}
const QWEN4_CARD = "model card Qwen/Qwen4-35B-A3B, revision 849378c (llm-setup research/qwen4, 2026-12-05)";
const QWEN4_GENERIC = "not measured: the generic value, thinking fields stay at the default for this family (decision 2026-12-11)";
const QWEN4_LMS = "llm-setup 2026-12-04/06, qwen4-35b-a3b on LM Studio (GGUF): none gives 0 reasoning tokens; the template maps medium to its default high and minimal to low";
const QWEN38_CARD = "model card Qwen/Qwen3.8-27B (retrieved 2026-09-20)";
const QWEN36_CARD = "model card Qwen/Qwen3.6-35B-A3B, section Best Practices (retrieved 2026-12-30)";
const QWEN_GREEDY = "Qwen docs quickstart (Qwen3): no greedy decoding while thinking; transferred, supported by harness night run 2026-09-19";
const HARNESS = "llm-benchmark-harness night run 2026-09-19, max reasoning tokens per level, rounded up";
const GEMMA_LMS = "kitcc-w22 2026-10-14, google/gemma-4-e4b on LM Studio (one model size): none ignored, thought in content; low/minimal/medium/high/no field think into reasoning_content; google/gemma-4-e2b writes the thought into content at none as well (kit round W40 2026-12-02)";
const GEMMA_LMS_COMPLETE = "kit round W50 2026-12-24, google/gemma-4-e4b and -31b on LM Studio, short continuations with a stop and 40 tokens: none 5/5 with text and no reasoning, low 2/5 and 0/5; chat, long answers and e2b unmeasured";
const LMS_EFFORT = "llm-setup 2026-09-18, reasoning tokens none 0 / low 226 / medium 251 / xhigh 930";
const QWEN36_LMS = "koda-w30 2026-11-03 (one run per level) and kit round 2026-11-14 (three runs per level, one longer question, no tool), qwen/qwen3.6-35b-a3b on LM Studio (MLX 4bit), characters of reasoning_content: none 0/0/0 · low 14132/9673/11649 · medium 4864/7613/4667 · high 8338/16423/5656";
const QWEN36_LMS_OFF = `${QWEN36_LMS}; none switches thinking off (0 characters in 3 of 3 runs)`;
const QWEN36_TOKENS = "kit round W40 2026-12-02, qwen/qwen3.6-35b-a3b on LM Studio, one arithmetic question, usage.completion_tokens per run";
const QWEN36_LOOP = "in single runs qwen3.6 on LM Studio never reaches the answer (thinking loop), no reserve catches that";
const QWEN36_RESERVE_LOW = `${QWEN36_TOKENS}: 10097/5598/3691/1438/32768, the last one ended after 884 s with finish_reason length and no answer; 12288 covers every run that ended with an answer; ${QWEN36_LOOP}`;
const QWEN36_RESERVE_MEDIUM = `${QWEN36_TOKENS}: 5514/7743 (two runs, both with an answer); 12288 covers both; ${QWEN36_LOOP}`;
const QWEN36_RESERVE_HIGH = `transferred from qwen3.8; ${QWEN36_TOKENS}: one run used all of max_tokens 16384 without an answer (389 s), 32768 itself not run; ${QWEN36_LOOP}`;
const QWEN36_LMS_LEVEL = `${QWEN36_LMS}; the word is accepted and the model thinks, but the length shows no order low < medium < high (effect of the level on length unproven; measured on LM Studio only, one model size)`;

export const FAMILIES: Record<FamilyId, FamilyProfile> = {
  qwen4: {
    label: "Qwen 4",
    thinking: { top_p: u(0.95, QWEN4_CARD), top_k: u(20, QWEN4_CARD), min_p: u(0, QWEN4_CARD) },
    noThinking: {
      top_p: u(0.8, QWEN4_CARD), top_k: u(20, QWEN4_CARD), min_p: u(0, QWEN4_CARD),
      presence_penalty: u(1.5, QWEN4_CARD),
    },
    effort: withAbove({
      off: ms("none", QWEN4_LMS), low: us("low", QWEN4_LMS), medium: us("medium", QWEN4_LMS), high: us("high", QWEN4_LMS),
    }),
    canTurnOff: true,
    thinkingTemperatureFloor: u(0.6, QWEN_GREEDY),
    reserve: withAbove({ off: u(0, "no thinking"), low: u(0, QWEN4_GENERIC), medium: u(0, QWEN4_GENERIC), high: u(0, QWEN4_GENERIC) }),
  },
  "qwen3.8": {
    label: "Qwen 3.8",
    thinking: { top_p: u(0.95, QWEN38_CARD), top_k: u(20, QWEN38_CARD), min_p: u(0, QWEN38_CARD) },
    noThinking: {
      top_p: u(0.8, QWEN38_CARD), top_k: u(20, QWEN38_CARD), min_p: u(0, QWEN38_CARD),
      presence_penalty: u(1.5, QWEN38_CARD),
    },
    effort: withAbove({
      off: ms("none", LMS_EFFORT), low: ms("low", LMS_EFFORT),
      medium: ms("medium", LMS_EFFORT), high: ms("xhigh", LMS_EFFORT),
    }),
    canTurnOff: true,
    thinkingTemperatureFloor: u(0.6, QWEN_GREEDY),
    reserve: withAbove({ off: u(0, "no thinking"), low: u(1024, HARNESS), medium: u(2048, HARNESS), high: u(32768, HARNESS) }),
  },
  "qwen3.6": {
    label: "Qwen 3.6",
    // The card names presence_penalty 1.5 for general thinking tasks and 0.0 for precise coding; the family values hold for every
    // mode (the agent's too), so thinking sends none, which leaves the server at 0.
    thinking: { top_p: u(0.95, QWEN36_CARD), top_k: u(20, QWEN36_CARD), min_p: u(0, QWEN36_CARD) },
    noThinking: {
      top_p: u(0.8, QWEN36_CARD), top_k: u(20, QWEN36_CARD), min_p: u(0, QWEN36_CARD),
      presence_penalty: u(1.5, QWEN36_CARD),
    },
    effort: withAbove({
      off: ms("none", QWEN36_LMS_OFF), low: ms("low", QWEN36_LMS_LEVEL),
      medium: ms("medium", QWEN36_LMS_LEVEL), high: ms("high", QWEN36_LMS_LEVEL),
    }),
    canTurnOff: true,
    thinkingTemperatureFloor: u(0.6, QWEN_GREEDY),
    reserve: withAbove({ off: u(0, "no thinking"), low: m(12288, QWEN36_RESERVE_LOW), medium: m(12288, QWEN36_RESERVE_MEDIUM), high: u(32768, QWEN36_RESERVE_HIGH) }),
  },
  gemma4: {
    label: "Gemma 4",
    thinking: { top_p: u(0.95, "Gemma 4 model card (llm-configs 2026-09-17)"), top_k: u(64, "Gemma 4 model card (llm-configs 2026-09-17)") },
    noThinking: { top_p: u(0.95, "Gemma 4 model card (llm-configs 2026-09-17)"), top_k: u(64, "Gemma 4 model card (llm-configs 2026-09-17)") },
    effort: withAbove({
      off: ms("none", "llm-configs 2026-09-17, verdigado-think: 583 -> 0 reasoning chars"),
      low: us("low", "unmeasured"), medium: us("medium", "unmeasured"), high: us("high", "unmeasured"),
    }),
    canTurnOff: true,
    reserve: withAbove({ off: u(0, "no thinking"), low: u(1024, "unmeasured, conservative"), medium: u(2048, "unmeasured, conservative"), high: u(8192, "unmeasured, conservative") }),
    byBackend: {
      lmstudio: {
        canTurnOff: false,
        effort: { off: ms("low", GEMMA_LMS) },
        reserve: { off: u(1024, "thinks at the level of low when off (" + GEMMA_LMS + "); reserve of low") },
        byMode: { complete: { canTurnOff: true, effort: { off: ms("none", GEMMA_LMS_COMPLETE) }, reserve: { off: m(0, GEMMA_LMS_COMPLETE) } } },
      },
    },
  },
  "gpt-oss": {
    label: "gpt-oss",
    thinking: { top_p: u(1.0, "openai/gpt-oss repo (llm-configs 2026-09-17)") },
    noThinking: { top_p: u(1.0, "openai/gpt-oss repo (llm-configs 2026-09-17)") },
    effort: withAbove({
      off: ms("minimal", "llm-configs, verdigado-pro: none 187 / low 55 / minimal 41 reasoning chars"),
      minimal: ms("minimal", "llm-configs, verdigado-pro: none 187 / low 55 / minimal 41 reasoning chars (measured on verdigado-pro only; LM Studio and direct Ollama unmeasured)"),
      low: ms("low", "llm-configs, verdigado-pro: 55 reasoning chars"),
      medium: us("medium", "unmeasured"), high: us("high", "unmeasured"),
    }),
    canTurnOff: false,
    reserve: withAbove({
      off: m(256, "llm-configs: max_tokens 40 left content empty, 60 answered; 256 as margin"),
      minimal: m(256, "llm-configs: max_tokens 40 left content empty, 60 answered; 256 as margin (the reserve of the off request, which minimal now names)"),
      low: u(1024, "unmeasured"), medium: u(2048, "unmeasured"), high: u(8192, "unmeasured"),
    }),
  },
  claude: {
    label: "Claude",
    thinking: {},
    noThinking: {},
    effort: {
      off: us("low", CLAUDE_OFF), minimal: us("low", CLAUDE_OFF), low: us("low", CLAUDE_EFFORT),
      medium: us("medium", CLAUDE_EFFORT), high: us("high", CLAUDE_EFFORT),
      xhigh: us("xhigh", CLAUDE_EFFORT), max: us("max", CLAUDE_EFFORT),
    },
    canTurnOff: false,
    reserve: {
      off: u(2048, CLAUDE_RESERVE), minimal: u(2048, CLAUDE_RESERVE), low: u(2048, CLAUDE_RESERVE), medium: u(4096, CLAUDE_RESERVE), high: u(16000, CLAUDE_RESERVE),
      xhigh: u(64000, CLAUDE_RESERVE_TOP), max: u(64000, CLAUDE_RESERVE_TOP),
    },
    unsupportedFields: {
      temperature: cn(CLAUDE_REFUSED, CLAUDE_SAMPLING),
      top_p: cn(CLAUDE_REFUSED, CLAUDE_SAMPLING),
      top_k: cn(CLAUDE_REFUSED, CLAUDE_SAMPLING),
      min_p: cn("not a Claude parameter", CLAUDE_SAMPLING),
      presence_penalty: cn("not a Claude parameter (ignored by the compatibility layer)", CLAUDE_SAMPLING),
    },
  },
};

const RECO = "llm-configs plugin-parameter-empfehlungen (derived, not measured)";
export const MODES: Record<ModeId, ModeProfile> = {
  agent: { temperature: u(0.2, RECO), thinking: "low" },
  structured: { temperature: u(0.1, RECO), thinking: "off" },
  transform: { temperature: u(0.2, RECO), thinking: "off" },
  grounded: { temperature: u(0.4, RECO), thinking: "off" },
  companion: { temperature: u(0.7, RECO), thinking: "off" },
  creative: { temperature: u(0.7, RECO), thinking: "medium" },
  complete: { temperature: u(0.2, RECO), thinking: "off" },
};

const STANDARD_ONLY: Record<FieldId, FieldSupport> = {
  temperature: "accepted", top_p: "accepted", top_k: "unsupported", min_p: "unsupported",
  presence_penalty: "unsupported", reasoning_effort: "accepted", max_tokens: "accepted", seed: "unsupported",
};
const SEED_UNMEASURED = "seed: not measured on this backend, so not sent (the table holds `unsupported` for what it has not measured)";

export const BACKENDS: Record<BackendId, BackendProfile> = {
  lmstudio: {
    label: "LM Studio",
    fields: {
      temperature: "effective", top_p: "effective", top_k: "effective", min_p: "effective",
      presence_penalty: "ignored", reasoning_effort: "effective", max_tokens: "effective",
      // Measured 2026-11-18 on LM Studio at localhost:1234 with the model that was loaded (qwen2.5-coder-7b, /api/v0/models state loaded; nothing was
      // loaded or unloaded): POST /v1/chat/completions, temperature 1, max_tokens 40, stream false, two prompts. The same request with `seed: 42` twice
      // gave two DIFFERENT texts on both prompts (0 of 2 equal), `seed: 43` another again. The field is accepted and has no effect, so `ignored`. One
      // model and the chat completions endpoint only; a model or a runtime that honours it would change this row. `seed: 0` is in range and unmeasured.
      seed: "ignored",
    },
    fieldNotes: { seed: "measured 2026-11-18 on LM Studio (qwen2.5-coder-7b, /v1/chat/completions, temperature 1, max_tokens 40): the same request with seed 42 twice gave different texts on two prompts, so the seed has no effect and is not sent" },
    source: "llm-setup setup.md § Sampling, § Penalty-Felder, § top_k/top_p/min_p (6f75737, qwen3.8 only)",
  },
  openwebui: {
    label: "Open WebUI",
    fields: {
      temperature: "effective", top_p: "effective", top_k: "accepted", min_p: "accepted",
      presence_penalty: "accepted", reasoning_effort: "effective", max_tokens: "effective",
      // Measured by focus-crew on the LGS AI (Open WebUI), source `llm-configs docs/reference/openwebui-api.md`, as reported in the inbox note "Vault Crews
      // — Anforderungen aus focus-crew" (2026-11-17): `seed` takes effect. Not re-measured here. `seed: 0` is in range and unmeasured there.
      seed: "effective",
    },
    source: "llm-configs openwebui-api.md § Welche Parameter ankommen (Open WebUI 0.11.3, 2026-09-17)",
  },
  anthropic: {
    label: "Anthropic",
    fields: {
      temperature: "unsupported", top_p: "unsupported", top_k: "unsupported", min_p: "unsupported",
      presence_penalty: "unsupported", reasoning_effort: "accepted", max_tokens: "accepted", seed: "unsupported",
    },
    fieldNotes: { seed: "the Anthropic Messages API has no seed parameter; anthropic-wire passes only max_tokens, stop and effort on" },
    source: "Anthropic docs (claude-api skill 2026-10-06): no sampling fields (400 on Claude 4.7 and newer), depth through output_config.effort, max_tokens required and includes the thinking; the obsidian-kit transport sends output_config.effort (the wire layer is anthropic-wire, in this library since 0.38.0); levels per model: CLAUDE_MODEL_LEVELS",
    effortParam: "effort",
    effortValues: ["low", "medium", "high", "xhigh", "max"],
  },
  ollama: { label: "Ollama", fields: STANDARD_ONLY, fieldNotes: { seed: SEED_UNMEASURED }, source: "unmeasured: standard fields only" },
  openai: { label: "OpenAI", fields: STANDARD_ONLY, fieldNotes: { seed: SEED_UNMEASURED }, source: "unmeasured: standard fields only" },
  unknown: { label: "unknown", fields: STANDARD_ONLY, fieldNotes: { seed: SEED_UNMEASURED }, source: "unknown backend: standard fields only" },
};

export const FAMILY_PATTERNS: readonly [RegExp, FamilyId][] = [
  [/qwen4/i, "qwen4"],
  [/qwen3\.8/i, "qwen3.8"],
  [/qwen3\.6/i, "qwen3.6"],
  [/gemma[-_]?4/i, "gemma4"],
  [/gpt-oss/i, "gpt-oss"],
  // The models with an effort parameter, which is the dropdown (`thinkingLevels`) and what `resolveRequestParams` sends from one
  // table: fable, mythos, opus 4.5/4.6/4.7/4.8/5…, sonnet 4.6 and 5…, haiku 5…. Unplaced stay Sonnet 4.5, Haiku 4.5 and Opus 4.1
  // (no effort), `claude-3-…`, the order distills write (`Claude-4.6-Opus`) and names that only start with the word
  // (`claude-forge`). Last on purpose: a local distill that carries both names (`qwen3.6-claude-opus-distill`) is the family of
  // its weights. A new generation needs a line here, in `CLAUDE_MODEL_LEVELS`, and a test.
  // **Cost of placing 4.6 and Opus 4.5 (0.39.0):** `unsupportedFields` is a property of the family, not of the model, so the kit now
  // withholds `temperature`, `top_p` and `top_k` from these three on EVERY backend, also where Anthropic still accepts them (Open
  // WebUI: the compatibility layer answers 400 only from 4.7 on). Only the 400 of 4.7 and newer is a refusal; for 4.6 and 4.5 it is
  // a loss of sampling the kit chooses. A per-model condition would be a second kind of rule (model × field); it waits for a user it hits.
  [/claude-fable/i, "claude"],
  [/claude-mythos/i, "claude"],
  [/claude-opus-5/i, "claude"],
  [/claude-opus-4-[5678]/i, "claude"],
  [/claude-sonnet-4-6/i, "claude"],
  [/claude-sonnet-5/i, "claude"],
  [/claude-haiku-5/i, "claude"],
];

/** Model family as SHOWN (label, origin), decoupled from the tuning key. `FamilyId` keys
 *  `FAMILIES` and demands a full sampling profile per entry; a model without sampling
 *  parameters (Apple Intelligence via Shortcuts) has none. `sampling` names the tuning family
 *  the model maps to, or `null` when sampling does not apply. `apple-fm` never enters
 *  `FAMILY_IDS`. Context size, streaming, tool calls and vision stay with the endpoint manager
 *  (`Capability`), not here. */
export const MODEL_FAMILY_IDS = [...FAMILY_IDS, "apple-fm"] as const;
export type ModelFamilyId = (typeof MODEL_FAMILY_IDS)[number];
export interface ModelFamilyInfo { label: string; sampling: FamilyId | null }

export const MODEL_FAMILIES: Record<ModelFamilyId, ModelFamilyInfo> = {
  "qwen4": { label: FAMILIES["qwen4"].label, sampling: "qwen4" },
  "qwen3.8": { label: FAMILIES["qwen3.8"].label, sampling: "qwen3.8" },
  "qwen3.6": { label: FAMILIES["qwen3.6"].label, sampling: "qwen3.6" },
  "gemma4": { label: FAMILIES["gemma4"].label, sampling: "gemma4" },
  "gpt-oss": { label: FAMILIES["gpt-oss"].label, sampling: "gpt-oss" },
  "claude": { label: FAMILIES["claude"].label, sampling: "claude" },
  "apple-fm": { label: "Apple Foundation Models", sampling: null },
};

/** The sampling-profile family for a display family, or `null` (no sampling parameters). */
export function samplingFamilyOf(id: ModelFamilyId): FamilyId | null {
  return MODEL_FAMILIES[id]?.sampling ?? null;
}

/** Best guess from a model id. Aliases such as `verdigado-pro` return null on purpose:
 *  the family of an alias is configured in llm-endpoint-manager, not guessed. */
export function familyFromName(model: string): FamilyId | null {
  for (const [re, id] of FAMILY_PATTERNS) if (re.test(model)) return id;
  return null;
}

/** An id only counts if the table holds it itself: `constructor` and `__proto__` are keys of every object. A table is
 *  always older than the newest manager, so an id it does not know is a case, not an error (found by claude-w23: the
 *  backend `anthropic` against a copy that had not heard of it threw a TypeError out of `resolveRequestParams`). */
const isKnownFamily = (f: unknown): f is FamilyId => typeof f === "string" && Object.hasOwn(FAMILIES, f);
const isKnownBackend = (b: unknown): b is BackendId => typeof b === "string" && Object.hasOwn(BACKENDS, b);
/** An id as text for `unrecognised`, whatever it is (`String()` throws for a null-prototype object or a throwing `toString`). */
const idText = (v: unknown): string => (typeof v === "string" ? v : Object.prototype.toString.call(v));
const UNKNOWN_SRC = "family not in this table: generic values";
const UNKNOWN_EFFORT: Record<ThinkingLevel, Sourced<string>> = {
  off: us("none", UNKNOWN_SRC), minimal: us("low", UNKNOWN_SRC), low: us("low", UNKNOWN_SRC), medium: us("medium", UNKNOWN_SRC), high: us("high", UNKNOWN_SRC),
  xhigh: us("high", UNKNOWN_SRC), max: us("high", UNKNOWN_SRC),
};
const UNKNOWN_RESERVE: Record<ThinkingLevel, Sourced<number>> = {
  off: u(0, UNKNOWN_SRC), minimal: u(0, UNKNOWN_SRC), low: u(0, UNKNOWN_SRC), medium: u(0, UNKNOWN_SRC), high: u(0, UNKNOWN_SRC), xhigh: u(0, UNKNOWN_SRC), max: u(0, UNKNOWN_SRC),
};

/** The thinking table of a family on one backend: the family's own, with what that backend changes laid over it
 *  (gemma 4 on LM Studio: `none` is ignored, so `off` is `low` and `canTurnOff` is false; in mode `complete` it can be
 *  turned off). `backend` absent = the family as such, `mode` absent = no mode-specific change. A new top-level object, but the `Sourced` entries are the tables' own (and the generic table of an unknown
 *  family is shared): read, do not change them. */
export function familyThinking(family: FamilyId, backend: BackendId | undefined, mode?: ModeId): {
  effort: Record<ThinkingLevel, Sourced<string>>;
  canTurnOff: boolean;
  reserve: Record<ThinkingLevel, Sourced<number>>;
} {
  // An id this table does not know (a newer manager than this copy): the generic table, can be turned off as far as we know.
  if (!isKnownFamily(family)) return { effort: UNKNOWN_EFFORT, canTurnOff: true, reserve: UNKNOWN_RESERVE };
  const fam = FAMILIES[family];
  const over = backend !== undefined && isKnownBackend(backend) ? fam.byBackend?.[backend] : undefined;
  const inMode = mode === undefined ? undefined : over?.byMode?.[mode];
  return {
    effort: { ...fam.effort, ...over?.effort, ...inMode?.effort },
    canTurnOff: inMode?.canTurnOff ?? over?.canTurnOff ?? fam.canTurnOff,
    reserve: { ...fam.reserve, ...over?.reserve, ...inMode?.reserve },
  };
}

/** One line of the Claude table: which effort levels a model takes and which one the API runs when none is sent. Read from the
 *  Anthropic documentation, one `source` per line (page and day). `off` is never on a list: for Claude it is the lowest level, not a
 *  state of its own (`canTurnOff` false). `defaultLevel` is the default OF THE API (what runs when `effort` is omitted), not what the
 *  kit sends: the kit sends the level of the mode (`thinkingFor`). `maxOutput` is the model's synchronous output limit in tokens, or
 *  `null` where neither a model page was read nor the API lists the model (the two Mythos rows). */
export interface ClaudeModelLevels {
  pattern: RegExp;
  levels: readonly ThinkingLevel[];
  defaultLevel: ThinkingLevel | null;
  maxOutput: number | null;
  source: string;
  evidence: Evidence;
}

const EFFORT_PAGE = "https://platform.claude.com/docs/en/build-with-claude/effort";
const OVERVIEW_PAGE = "https://platform.claude.com/docs/en/models/overview";
const modelPage = (slug: string): string => `https://platform.claude.com/docs/en/models/${slug}/overview`;
const API_MEASURED = "GET /v1/models (https://api.anthropic.com/v1/models) 2026-10-27: capabilities.effort.<level>.supported and max_tokens agree with this row (14 of 14 models of the key)";
/** `measured`: the levels and `max_tokens` of the row agree with `GET /v1/models` (day and call in the source); the two Mythos rows are
 *  not listed by the API and stay `unmeasured`. `defaultLevel` is never in the API response, it stays read from the documentation. */
const claudeRow = (
  pattern: RegExp, levels: readonly ThinkingLevel[], defaultLevel: ThinkingLevel | null, maxOutput: number | null, read: string, measured = true,
): ClaudeModelLevels => ({
  pattern, levels, defaultLevel, maxOutput,
  source: `Anthropic docs, retrieved 2026-10-27: ${read}${measured ? `; ${API_MEASURED}` : ""}`,
  evidence: measured ? "measured" : "unmeasured",
});
const L5: readonly ThinkingLevel[] = ["low", "medium", "high", "xhigh", "max"];
const L4_MAX: readonly ThinkingLevel[] = ["low", "medium", "high", "max"];
const L3: readonly ThinkingLevel[] = ["low", "medium", "high"];

/** The effort levels per Claude model, ordered: the more specific pattern first, because a pattern is not anchored
 *  (`claude-opus-5` also matches `claude-opus-5-5`). The patterns stay in the portable subset of {@link FAMILY_PATTERNS}. Used by
 *  {@link thinkingLevels} for the family `claude` on the backend `anthropic` only. */
export const CLAUDE_MODEL_LEVELS: readonly ClaudeModelLevels[] = [
  claudeRow(/claude-mythos-preview/i, ["low", "medium", "high", "max"], "high", null,
    `${EFFORT_PAGE}: max available, xhigh not; default high. No model page read, output limit unmeasured; not listed by GET /v1/models`, false),
  claudeRow(/claude-fable/i, L5, "high", 128000, `${EFFORT_PAGE}: all five levels on Fable 5 and 5.1, default high; ${OVERVIEW_PAGE}: Fable 5.1 128K`),
  claudeRow(/claude-mythos/i, L5, "high", null,
    `${EFFORT_PAGE}: all five levels on Mythos 5 and 5.1, default high; no model page read, output limit unmeasured; not listed by GET /v1/models`, false),
  claudeRow(/claude-opus-5-5/i, L5, "medium", 128000, `${EFFORT_PAGE}: all five levels, default medium; ${OVERVIEW_PAGE}: 128K output`),
  claudeRow(/claude-opus-5/i, L5, "high", 128000, `${EFFORT_PAGE}: all five levels, default high, 64k max_tokens suggested at xhigh and max`),
  claudeRow(/claude-opus-4-[78]/i, L5, "high", 128000,
    `${EFFORT_PAGE}: all five levels on Opus 4.7 and 4.8, default high; ${modelPage("opus-4-8")}: 4.8 128K`),
  claudeRow(/claude-sonnet-5/i, L5, "high", 128000,
    `${EFFORT_PAGE}: all five levels on Sonnet 5 and 5.5, default high; ${OVERVIEW_PAGE}: Sonnet 5.5 128K`),
  claudeRow(/claude-haiku-5/i, L5, "medium", 128000, `${EFFORT_PAGE}: all five levels, default medium; ${OVERVIEW_PAGE}: Haiku 5.5 128K output`),
  claudeRow(/claude-opus-4-6/i, L4_MAX, "high", 128000, `${EFFORT_PAGE}: max available, xhigh not; ${modelPage("opus-4-6")}: 128K output, default high`),
  claudeRow(/claude-sonnet-4-6/i, L4_MAX, "high", 128000,
    `${EFFORT_PAGE}: max available, xhigh not (the page recommends medium, the API default is high); ${modelPage("sonnet-4-6")}: 128K output, default high`),
  claudeRow(/claude-opus-4-5/i, L3, "high", 64000,
    `${EFFORT_PAGE}: listed as claude-opus-4-5-20251101 without xhigh and max; ${modelPage("opus-4-5")}: 64K output, default high`),
  claudeRow(/claude-haiku-4-5/i, [], null, 64000, `${EFFORT_PAGE}: not in the list of models with effort; ${modelPage("haiku-4-5")}: default effort not supported, 64K output`),
  claudeRow(/claude-sonnet-4-5/i, [], null, 64000, `${EFFORT_PAGE}: not in the list of models with effort`),
];

/** What a Claude model that is in no row gets (an alias of the endpoint manager, a model that came after this table): the levels all
 *  documented effort models share, with the API default of nearly all of them. */
const CLAUDE_OTHER: Pick<ClaudeModelLevels, "levels" | "defaultLevel"> = { levels: L3, defaultLevel: "high" };

/** The effort levels a dropdown offers for a model, and the default of the model (`null` where there is none to name).
 *
 *  - Family `claude` on the backend `anthropic`: the row of {@link CLAUDE_MODEL_LEVELS} for `model`, else low, medium, high. The
 *    Claude lines apply to the family only, not to the backend alone: `resolveRequestParams` sends no `effort` for an unplaced model
 *    (`claude-3-5-sonnet`), so a list for it would offer levels that never go out.
 *  - Family `claude` on any other backend (Open WebUI, OpenAI-compatible): none, the compatibility layer ignores `reasoning_effort`.
 *  - A local family: `off` where {@link familyThinking} says it can be turned off, then low, medium, high; never xhigh or max;
 *    where it cannot be turned off and `off` is sent as `minimal` (gpt-oss, 0.65.0): `minimal` instead of `off`; no default (`null`: the kit sends the level of the mode there, there is no model default to name).
 *  - No family: the generic table on LM Studio and Open WebUI (off, low, medium, high), none on a strict backend (`support()`).
 *
 *  Nothing here imports `capabilities.ts` (that module imports this one): the table patterns are the recognition. */
export function thinkingLevels(
  family: FamilyId | null, backend: BackendId, model?: string, mode?: ModeId,
): { levels: readonly ThinkingLevel[]; defaultLevel: ThinkingLevel | null } {
  const none = { levels: [] as readonly ThinkingLevel[], defaultLevel: null };
  if (family === null) return backend === "lmstudio" || backend === "openwebui" ? { levels: GENERIC_LEVELS, defaultLevel: null } : none;
  if (!isKnownFamily(family)) return none;
  if (family === "claude") {
    if (backend !== "anthropic") return none;
    const row = model === undefined ? undefined : CLAUDE_MODEL_LEVELS.find((r) => r.pattern.test(model));
    const { levels, defaultLevel } = row ?? CLAUDE_OTHER;
    return { levels, defaultLevel };
  }
  const { canTurnOff, effort } = familyThinking(family, backend, mode);
  if (canTurnOff) return { levels: LOCAL_LEVELS, defaultLevel: null };
  // A family that cannot be turned off and sends `minimal` for `off` (gpt-oss): that state gets its own name, the lowest level.
  return { levels: effort.off.value === "minimal" ? MINIMAL_LEVELS : LOCAL_LEVELS.slice(1), defaultLevel: null };
}
const LOCAL_LEVELS: readonly ThinkingLevel[] = ["off", "low", "medium", "high"];
const MINIMAL_LEVELS: readonly ThinkingLevel[] = ["minimal", "low", "medium", "high"];
const GENERIC_LEVELS = LOCAL_LEVELS;

const isLevelValue = (v: unknown): v is ThinkingLevel => typeof v === "string" && (THINKING_LEVELS as readonly string[]).includes(v);

/** A stored level mapped onto the list of the chosen model, for the dropdown on a model change. The ONE clamp function: there is no
 *  second `clampThinkingLevel`.
 *
 *  `stored` is the level of the mode in operation, `thinkingFor(request, mode)`, never the raw `request.thinking[mode]`: this function
 *  knows no mode. Missing and not-a-level (a hand edit, an older copy) count the same: "the caller knows no choice".
 *  - empty list (nothing is sent for this model): a valid `stored` comes back unchanged, else `off`.
 *  - `stored` on the list: unchanged.
 *  - `stored` missing, invalid, or `off` on a list without `off` (for Claude, `off` is no state of its own and a stored `off` means
 *    "no own choice", decided by Johannes 2026-10-27): the model's `defaultLevel`, or the lowest level of the list where there is none.
 *  - any other level not on the list: the nearest one by distance in {@link THINKING_LEVELS}, a tie goes to the LOWER (cheaper) one
 *    (`xhigh` between `high` and `max` on Opus 4.6 becomes `high`). */
export function resolveThinkingLevel(
  stored: ThinkingLevel | undefined, family: FamilyId | null, backend: BackendId, model?: string, mode?: ModeId,
): ThinkingLevel {
  const { levels, defaultLevel } = thinkingLevels(family, backend, model, mode);
  const given = isLevelValue(stored) ? stored : undefined;
  if (levels.length === 0) return given ?? "off";
  if (given !== undefined && levels.includes(given)) return given;
  if (given === undefined || given === "off") return defaultLevel ?? levels[0] ?? "off";
  const at = THINKING_LEVELS.indexOf(given);
  let best = levels[0] ?? "off";
  for (const l of levels) {
    const d = Math.abs(THINKING_LEVELS.indexOf(l) - at);
    const bd = Math.abs(THINKING_LEVELS.indexOf(best) - at);
    if (d < bd) best = l;   // `levels` runs low to high, so on a tie the first (lower) one stays
  }
  return best;
}

/** The values a user sets for one model (0.150.0), assigned to it in the endpoint manager. A missing value means "the default": the
 *  family table, the mode or the plugin's own general setting. Ranking per field: the plugin's own value for this model
 *  (`overrides`, a thinking level chosen for it) over the profile, the profile over everything else. Build one from untrusted data
 *  with `sanitizeModelProfile` (`model-profiles`). */
export interface ModelProfile {
  id: string;
  name: string;
  temperature?: number;
  /** A temperature for one mode; the other modes take `temperature`. */
  temperatureByMode?: Partial<Record<ModeId, number>>;
  top_p?: number;
  top_k?: number;
  min_p?: number;
  presence_penalty?: number;
  /** Not applied in mode `complete` ({@link profileThinking}). */
  thinking?: ThinkingLevel;
  /** Tokens the plugin may fill. Not a request field: a plugin that budgets its context reads it. */
  contextWindow?: number;
  /** Answer length. Replaces the plugin's budget, never in mode `complete`. */
  maxTokens?: number;
}

/** Mode `complete` (inline completion) is short and without thinking by design: a profile's `thinking` and `maxTokens` are meant
 *  for answers, not for ghost text, so they do not apply there. */
const PROFILE_EXEMPT: ModeId = "complete";

/** The profile's thinking level for `mode`, or `undefined` (none set, not a level, or mode `complete`). */
export function profileThinking(profile: ModelProfile | null | undefined, mode: ModeId): ThinkingLevel | undefined {
  if (!profile || mode === PROFILE_EXEMPT) return undefined;
  return isLevel(profile.thinking) ? profile.thinking : undefined;
}

export interface ResolveInput {
  family: FamilyId | null;
  mode: ModeId;
  backend: BackendId;
  thinking: ThinkingLevel;
  /** The model id (0.39.0, optional). With it the level is first mapped onto the list of that model by {@link resolveThinkingLevel}:
   *  `max` on Opus 4.5 goes out as `high`, a stored `off` on a Claude model becomes the model's default. Without it the level goes
   *  out as given, as before: on a local family `xhigh` and `max` are then the value of `high`. */
  model?: string;
  /** Whether the request is streamed (0.66.0, optional). `false` = a full completion in one answer: the reserve of `xhigh` and `max` is then
   *  the one of `high` (Claude: 16000, not 64000), because a non-streaming request with a large `max_tokens` runs into the request time
   *  limit (HTTP 504; the SDK refuses it above ~21 000). Absent or `true` = as before. Has no effect on a family whose `xhigh` and `max`
   *  reserve is already the one of `high` (every local family). */
  stream?: boolean;
  /** The plugin's budget. Absent = max_tokens is not sent. */
  maxTokens?: number;
  /** Already selected for this mode × family, already validated. */
  overrides?: Partial<Record<FieldId, number | string>>;
  /** The profile of the model (0.150.0). Sits below `overrides` and above family and mode; a value outside its range is ignored.
   *  `thinking` above is NOT derived from it: resolve the level with {@link thinkingFor} first. */
  profile?: ModelProfile | null;
}
export type FieldState =
  | "sent-effective" | "sent-unproven" | "not-sent-ignored" | "not-sent-unsupported"
  | "not-sent-unknown-family" | "not-sent-no-value";
/** `profile`: from the model's {@link ModelProfile}; the row's `source` is the profile's name. */
export type FieldOrigin = "mode" | "family" | "override" | "reserve" | "plugin" | "profile";
export type FieldNote = "raised-to-reserve" | "raised-to-thinking-floor" | "below-thinking-floor" | "off-not-possible" | "override-below-backend-min";
export interface FieldExplain {
  field: FieldId;
  /** Set on EVERY row when the request named a backend and/or a family this table does not know: the row was decided as
   *  `unknown` for these (see {@link ResolvedRequest.unrecognised} for the ids). */
  fallback?: ("backend" | "family")[];
  value?: number | string;
  state: FieldState;
  origin?: FieldOrigin;
  source?: string;
  evidence?: Evidence;
  note?: FieldNote;
}
export interface ResolvedRequest {
  params: Record<string, number | string>;
  explain: FieldExplain[];
  /** The ids the table does not know, as they were passed — present only then. They were treated as `unknown`
   *  (backend: standard fields only; family: no family values), no exception. */
  unrecognised?: { backend?: string; family?: string };
}

export const GENERIC_EFFORT: Record<ThinkingLevel, string> = { off: "none", minimal: "low", low: "low", medium: "medium", high: "high", xhigh: "high", max: "high" };
export const FAMILY_FIELDS: readonly FamilyField[] = ["top_p", "top_k", "min_p", "presence_penalty"];

interface Candidate { value: number | string; origin: FieldOrigin; source?: string; evidence?: Evidence; note?: FieldNote }

function support(backend: BackendId, field: FieldId, familyKnown: boolean): FieldSupport {
  // reasoning_effort to a strict backend with an unknown model risks HTTP 400 (non-reasoning model).
  if (field === "reasoning_effort" && !familyKnown && backend !== "lmstudio" && backend !== "openwebui") return "unsupported";
  return BACKENDS[backend].fields[field];
}

export function resolveRequestParams(rawInput: ResolveInput): ResolvedRequest {
  const unrecognised: { backend?: string; family?: string } = {};
  const backendKnown = isKnownBackend(rawInput.backend);
  if (!backendKnown) unrecognised.backend = idText(rawInput.backend);
  const familyKnown = !rawInput.family || isKnownFamily(rawInput.family);
  if (!familyKnown) unrecognised.family = idText(rawInput.family);
  const backend: BackendId = backendKnown ? rawInput.backend : "unknown";
  const family: FamilyId | null = familyKnown ? (rawInput.family ?? null) : null;
  // With a model, the stored level is clamped to that model's list first; every later step (floor, effort, reserve) sees the clamped one.
  const thinking = rawInput.model === undefined ? rawInput.thinking : resolveThinkingLevel(rawInput.thinking, family, backend, rawInput.model, rawInput.mode);
  const input: ResolveInput = { ...rawInput, backend, family, thinking };
  const fallback: ("backend" | "family")[] = [...(backendKnown ? [] : ["backend" as const]), ...(familyKnown ? [] : ["family" as const])];
  const fam = input.family ? FAMILIES[input.family] : null;
  const think = input.family ? familyThinking(input.family, input.backend, input.mode) : null;
  const thinkingOn = input.thinking !== "off";
  const ov = input.overrides ?? {};
  const candidates = new Map<FieldId, Candidate | "unknown-family" | "no-value">();

  // 1. temperature: mode, floor while thinking, override wins
  const mode = MODES[input.mode];
  const floor = thinkingOn ? fam?.thinkingTemperatureFloor : undefined;
  const profile = input.profile ?? null;
  // A profile value, checked against the global range (the profile comes from another plugin's API); `undefined` = not set.
  const fromProfile = (field: Exclude<FieldId, "reasoning_effort">, raw: unknown): number | undefined => {
    const v = validateOverride(field, raw);
    return typeof v === "number" ? v : undefined;
  };
  const profileTemperature = profile ? (fromProfile("temperature", profile.temperatureByMode?.[input.mode]) ?? fromProfile("temperature", profile.temperature)) : undefined;
  if (typeof ov.temperature === "number") {
    const c: Candidate = { value: ov.temperature, origin: "override" };
    if (floor && ov.temperature < floor.value) c.note = "below-thinking-floor";
    candidates.set("temperature", c);
  } else if (profile && profileTemperature !== undefined) {
    const c: Candidate = { value: profileTemperature, origin: "profile", source: profile.name };
    if (floor && profileTemperature < floor.value) c.note = "below-thinking-floor";
    candidates.set("temperature", c);
  } else if (floor && mode.temperature.value < floor.value) {
    candidates.set("temperature", { value: floor.value, origin: "family", source: floor.source, evidence: floor.evidence, note: "raised-to-thinking-floor" });
  } else {
    candidates.set("temperature", { value: mode.temperature.value, origin: "mode", source: mode.temperature.source, evidence: mode.temperature.evidence });
  }

  // 2. family sampling fields. An override below the minimum this BACKEND takes (`RANGES[f].minByBackend`: top_p on LM Studio and Ollama) is not
  //    sent, the same as a value out of range at load time (`sanitizeRequestSettings` drops it): the field falls back to the family value, and the
  //    row says so (`override-below-backend-min`), also where there is no family value to fall back to.
  const overrideNotes = new Map<FieldId, FieldNote>();
  for (const f of FAMILY_FIELDS) {
    const o = ov[f];
    if (typeof o === "number") {
      if (!belowBackendMin(f, o, input.backend)) { candidates.set(f, { value: o, origin: "override" }); continue; }
      overrideNotes.set(f, "override-below-backend-min");
    }
    const p = profile ? fromProfile(f, profile[f]) : undefined;
    if (profile && p !== undefined && !belowBackendMin(f, p, input.backend)) { candidates.set(f, { value: p, origin: "profile", source: profile.name }); continue; }
    if (!fam) { candidates.set(f, "unknown-family"); continue; }
    const s = (thinkingOn ? fam.thinking : fam.noThinking)[f];
    candidates.set(f, s ? { value: s.value, origin: "family", source: s.source, evidence: s.evidence } : "no-value");
  }

  // 3. reasoning_effort
  if (typeof ov.reasoning_effort === "string") {
    candidates.set("reasoning_effort", { value: ov.reasoning_effort, origin: "override" });
  } else if (think) {
    const e = think.effort[input.thinking];
    const c: Candidate = { value: e.value, origin: "family", source: e.source, evidence: e.evidence };
    if (input.thinking === "off" && !think.canTurnOff) c.note = "off-not-possible";
    candidates.set("reasoning_effort", c);
  } else {
    candidates.set("reasoning_effort", { value: GENERIC_EFFORT[input.thinking], origin: "mode" });
  }

  // 4. max_tokens: override, else the profile's answer length (not in mode `complete`), else the plugin budget; raised to the family's reserve
  const profileMax = profile && input.mode !== PROFILE_EXEMPT ? fromProfile("max_tokens", profile.maxTokens) : undefined;
  const base = typeof ov.max_tokens === "number" ? ov.max_tokens : (profileMax ?? input.maxTokens);
  if (base === undefined) {
    candidates.set("max_tokens", "no-value");
  } else {
    const unstreamedTop = input.stream === false && (input.thinking === "xhigh" || input.thinking === "max");
    const reserve = think?.reserve[unstreamedTop ? "high" : input.thinking];
    if (reserve && base < reserve.value) {
      const source = unstreamedTop ? `${reserve.source}; non-streaming: the reserve of high instead of that of ${input.thinking}, a large max_tokens runs into the request time limit` : reserve.source;
      candidates.set("max_tokens", { value: reserve.value, origin: "reserve", source, evidence: reserve.evidence, note: "raised-to-reserve" });
    } else if (profile && typeof ov.max_tokens !== "number" && profileMax !== undefined) {
      candidates.set("max_tokens", { value: base, origin: "profile", source: profile.name });
    } else {
      candidates.set("max_tokens", { value: base, origin: typeof ov.max_tokens === "number" ? "override" : "plugin" });
    }
  }

  // 5. seed: only from an override (no profile, family or mode default exists for it), so an unset seed is "no value" and never reaches `params`
  candidates.set("seed", typeof ov.seed === "number" ? { value: ov.seed, origin: "override" } : "no-value");

  // 6. backend filter
  const params: Record<string, number | string> = {};
  const explain: FieldExplain[] = [];
  for (const field of FIELD_ORDER) {
    const c = candidates.get(field);
    const refused = fam?.unsupportedFields?.[field];
    if (c === undefined || c === "no-value") {
      // A field the family refuses is reported as refused even where the table holds no value for it.
      const empty: FieldExplain = refused ? { field, state: "not-sent-unsupported", source: refused.source, evidence: refused.evidence } : { field, state: "not-sent-no-value" };
      const dropped = overrideNotes.get(field);
      if (dropped !== undefined) empty.note = dropped;
      explain.push(empty);
      continue;
    }
    if (c === "unknown-family") {
      const row: FieldExplain = { field, state: "not-sent-unknown-family" };
      const dropped = overrideNotes.get(field);
      if (dropped !== undefined) row.note = dropped;
      explain.push(row);
      continue;
    }
    const effortValues = field === "reasoning_effort" ? BACKENDS[input.backend].effortValues : undefined;
    const outOfList = effortValues !== undefined && !effortValues.includes(String(c.value));
    const s = refused || outOfList ? "unsupported" : support(input.backend, field, fam !== null);
    const row: FieldExplain = { field, value: c.value, origin: c.origin, state: "sent-effective" };
    if (c.source !== undefined) row.source = c.source;
    if (c.evidence !== undefined) row.evidence = c.evidence;
    if (c.note !== undefined) row.note = c.note;
    else if (overrideNotes.has(field)) row.note = overrideNotes.get(field);
    if (s === "ignored" || s === "unsupported") {
      row.state = s === "ignored" ? "not-sent-ignored" : "not-sent-unsupported";
      delete row.value;
      // The reason the family refuses the field replaces the source of the value that was not sent; without one, the backend's own reason for the field.
      const backendNote = BACKENDS[input.backend].fieldNotes?.[field];
      if (refused) { row.source = refused.source; row.evidence = refused.evidence; } else if (backendNote !== undefined) { row.source = backendNote; }
    } else {
      row.state = s === "effective" ? "sent-effective" : "sent-unproven";
      params[field === "reasoning_effort" ? (BACKENDS[input.backend].effortParam ?? field) : field] = c.value;
    }
    explain.push(row);
  }
  if (fallback.length > 0) {
    for (const row of explain) row.fallback = fallback;
    return { params, explain, unrecognised };
  }
  return { params, explain };
}

export interface RequestSettings {
  overrides: Partial<Record<ModeId, Partial<Record<FamilyKey, Partial<Record<FieldId, number | string>>>>>>;
  thinking: Partial<Record<ModeId, ThinkingLevel>>;
  /** Level the chat toggle switches to when turned on. */
  lastOnLevel: Partial<Record<ModeId, ThinkingLevel>>;
  levelPickerInChat: boolean;
  /** A level chosen for ONE model (0.150.0), keyed by the model name on the wire. Written only where the model's profile sets a
   *  level: the choice would otherwise be swallowed by the profile. Absent while empty. */
  thinkingByModel?: Record<string, Partial<Record<ModeId, ThinkingLevel>>>;
}
export const DEFAULT_REQUEST_SETTINGS: RequestSettings = { overrides: {}, thinking: {}, lastOnLevel: {}, levelPickerInChat: false };

/** The range of a numeric field. `minByBackend` raises `min` on the backends it names (see {@link rangeFor}). */
export interface FieldRange { min: number; max: number; int: boolean; minByBackend?: Partial<Record<BackendId, number>> }
export const RANGES: Record<Exclude<FieldId, "reasoning_effort">, FieldRange> = {
  temperature: { min: 0, max: 2, int: false },
  // The global minimum is 0.01 (0.01 takes effect on the LGS AI, measured by focus-crew, Open WebUI; the inbox note "Vault Crews — Anforderungen aus
  // focus-crew", 2026-11-17). On LM Studio, top_p <= 0.05 yields garbage (measured, llm-setup 6f75737), so the minimum stays 0.1 there; Ollama runs the same
  // llama.cpp sampler and gets the same bound, UNMEASURED. Anthropic takes no top_p at all (`unsupportedFields`). Read the range through `rangeFor`.
  top_p: { min: 0.01, max: 1, int: false, minByBackend: { lmstudio: 0.1, ollama: 0.1 } },
  top_k: { min: 1, max: Number.MAX_SAFE_INTEGER, int: true },
  min_p: { min: 0, max: 1, int: false },
  presence_penalty: { min: 0, max: 2, int: false },
  max_tokens: { min: 1, max: Number.MAX_SAFE_INTEGER, int: true },
  // From an override only, an integer from 0 (`seed: 0` is in range and unmeasured on every backend; a negative or fractional seed is dropped). The upper
  // bound is the largest integer a JSON number carries exactly.
  seed: { min: 0, max: Number.MAX_SAFE_INTEGER, int: true },
};

/** The range of `field` on `backend`: `RANGES[field]` with `min` raised by `minByBackend[backend]`. Without a backend (or one that raises nothing) it is the
 *  global range. An id the table does not hold counts as no backend (no exception). */
export function rangeFor(field: Exclude<FieldId, "reasoning_effort">, backend?: string): { min: number; max: number; int: boolean } {
  const r = RANGES[field];
  const by = r.minByBackend;
  const raised = backend !== undefined && by !== undefined && Object.prototype.hasOwnProperty.call(by, backend) ? by[backend as BackendId] : undefined;
  return { min: raised !== undefined && raised > r.min ? raised : r.min, max: r.max, int: r.int };
}

/** `true` when `value` is in the GLOBAL range of `field` but under the minimum this backend takes. */
function belowBackendMin(field: Exclude<FieldId, "reasoning_effort">, value: number, backend: string): boolean {
  return value < rangeFor(field, backend).min && value >= RANGES[field].min;
}
export const EFFORT_VALUES = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);

/** The value if it is valid for `field`, else `null`. Without `backend` the GLOBAL range counts (what a stored setting is checked against: it is kept per
 *  mode × family, not per backend); with one, the minimum of that backend counts too. `resolveRequestParams` applies the backend minimum itself. */
export function validateOverride(field: FieldId, raw: unknown, backend?: string): number | string | null {
  if (field === "reasoning_effort") return typeof raw === "string" && EFFORT_VALUES.has(raw) ? raw : null;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const r = rangeFor(field, backend);
  if (raw < r.min || raw > r.max) return null;
  if (r.int && !Number.isInteger(raw)) return null;
  return raw;
}

const isMode = (k: string): k is ModeId => (MODE_IDS as readonly string[]).includes(k);
const isFamilyKey = (k: string): k is FamilyKey => k === "unknown" || (FAMILY_IDS as readonly string[]).includes(k);
const isField = (k: string): k is FieldId => (FIELD_ORDER as readonly string[]).includes(k);
const isLevel = (v: unknown): v is ThinkingLevel => typeof v === "string" && (THINKING_LEVELS as readonly string[]).includes(v);

function levelMap(raw: unknown, path: string, dropped: string[]): Partial<Record<ModeId, ThinkingLevel>> {
  const out: Partial<Record<ModeId, ThinkingLevel>> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (isMode(k) && isLevel(v)) out[k] = v; else dropped.push(`${path}.${k}`);
  }
  return out;
}

/** Validates the plugin's `request` block field by field. Invalid values fall back to the
 *  profile and are reported in `dropped` (sorted) — never silently discarded (CORE-DATA-01). */
export function sanitizeRequestSettings(raw: unknown): { settings: RequestSettings; dropped: string[] } {
  const dropped: string[] = [];
  // Frische Objekte, nie DEFAULT_REQUEST_SETTINGS selbst: der Aufrufer mutiert das Ergebnis.
  if (!isRecord(raw)) return { settings: { overrides: {}, thinking: {}, lastOnLevel: {}, levelPickerInChat: false }, dropped };
  const overrides: RequestSettings["overrides"] = {};
  if (isRecord(raw.overrides)) {
    for (const [mode, byFam] of Object.entries(raw.overrides)) {
      if (!isMode(mode) || !isRecord(byFam)) { dropped.push(`overrides.${mode}`); continue; }
      for (const [fam, fields] of Object.entries(byFam)) {
        if (!isFamilyKey(fam) || !isRecord(fields)) { dropped.push(`overrides.${mode}.${fam}`); continue; }
        const kept: Partial<Record<FieldId, number | string>> = {};
        for (const [field, value] of Object.entries(fields)) {
          const ok = isField(field) ? validateOverride(field, value) : null;
          if (ok === null || !isField(field)) dropped.push(`overrides.${mode}.${fam}.${field}`); else kept[field] = ok;
        }
        if (Object.keys(kept).length > 0) (overrides[mode] ??= {})[fam] = kept;
      }
    }
  }
  const thinking = levelMap(raw.thinking, "thinking", dropped);
  const lastOnLevel = levelMap(raw.lastOnLevel, "lastOnLevel", dropped);
  let levelPickerInChat = false;
  if (typeof raw.levelPickerInChat === "boolean") levelPickerInChat = raw.levelPickerInChat;
  else if (raw.levelPickerInChat !== undefined) dropped.push("levelPickerInChat");
  // Model names are the user's data, so the map has no prototype keys to collide with (`fromEntries` defines own properties).
  const byModel: [string, Partial<Record<ModeId, ThinkingLevel>>][] = [];
  if (isRecord(raw.thinkingByModel)) {
    for (const [model, levels] of Object.entries(raw.thinkingByModel)) {
      const kept = levelMap(levels, `thinkingByModel.${model}`, dropped);
      if (!isRecord(levels)) dropped.push(`thinkingByModel.${model}`);
      else if (Object.keys(kept).length > 0) byModel.push([model, kept]);
    }
  }
  // Sorted, not in input key order: a port in another language (Lua) cannot see that order, and the list is only shown.
  dropped.sort();
  return { settings: { overrides, thinking, lastOnLevel, levelPickerInChat, ...(byModel.length > 0 ? { thinkingByModel: Object.fromEntries(byModel) } : {}) }, dropped };
}

/** What `loadRequestSettings` returns: the validated block, and the paths of stored values that failed
 *  validation. The caller REPORTS `dropped` (Notice, `console.warn`) — a silent reset would hide that
 *  the user's value is gone (CORE-DATA-01). */
export interface RequestLoadResult { request: RequestSettings; dropped: string[] }

/** One legacy migration of a plugin: reads its OLD field(s) out of the whole stored data (`raw`, the
 *  object `loadData()` returned) and writes the result into `request`. It must not touch `raw` — the
 *  caller deletes the legacy field itself, or the old value would come back with the next merge. */
export type LegacyRequestMigration = (raw: Record<string, unknown>, request: RequestSettings) => void;

/** The rule every plugin with a pre-profile "suppress thinking" switch wrote on its own (six copies, from
 *  lingotuner `0061e2a`): fold the old switch into `request.thinking[mode]` — **once, and only while
 *  nothing is stored there**. `true` (the old default, "no thinking") becomes `"off"`; `false` (thinking
 *  ran) becomes {@link onLevelFor} the mode, so nothing changes for an existing user. A level that is
 *  already stored WINS over the legacy value, so a second load of a saved block moves nothing. Anything
 *  that is not a boolean (absent field, a string from a hand-edited file) is no switch and changes
 *  nothing.
 *
 *  The switch's polarity is the caller's: a field that was an ON switch (yijing-oracle's
 *  `llm.requestThinking`) passes the negation. */
export function foldLegacyThinking(request: RequestSettings, mode: ModeId, suppressed: unknown): void {
  if (typeof suppressed !== "boolean" || request.thinking[mode] !== undefined) return;
  request.thinking[mode] = suppressed ? "off" : onLevelFor(request, mode);
}

/** Loads the `request` block out of the whole stored plugin data: {@link sanitizeRequestSettings} on
 *  `raw.request`, then each plugin's legacy `migrations` in order (each sees what the one before wrote).
 *  `raw` is the data as stored — anything that is not an object counts as empty, and a migration gets
 *  an object, never `null`. The result is a fresh block every time (the caller mutates it). */
export function loadRequestSettings(raw: unknown, migrations: readonly LegacyRequestMigration[] = []): RequestLoadResult {
  const data = isRecord(raw) ? raw : {};
  const { settings: request, dropped } = sanitizeRequestSettings(data.request);
  for (const migrate of migrations) migrate(data, request);
  return { request, dropped };
}

/** The model a request goes to, as far as the level depends on it (0.150.0). */
export interface ThinkingContext {
  profile?: ModelProfile | null;
  /** The model name on the wire. */
  model?: string;
}
const ownLevel = (s: RequestSettings, mode: ModeId, model: string | undefined): ThinkingLevel | undefined =>
  model && s.thinkingByModel && Object.hasOwn(s.thinkingByModel, model) ? s.thinkingByModel[model]?.[mode] : undefined;

/** The level of `mode`: the one chosen for this model, else the profile's, else the plugin's level for the mode, else the mode's
 *  default. Without `ctx` it is the plugin's level or the default, as before. */
export function thinkingFor(s: RequestSettings, mode: ModeId, ctx: ThinkingContext = {}): ThinkingLevel {
  return ownLevel(s, mode, ctx.model) ?? profileThinking(ctx.profile, mode) ?? s.thinking[mode] ?? MODES[mode].thinking;
}
export function onLevelFor(s: RequestSettings, mode: ModeId): ThinkingLevel {
  const stored = s.lastOnLevel[mode];
  if (stored && stored !== "off") return stored;
  return MODES[mode].thinking !== "off" ? MODES[mode].thinking : "low";
}

/** The settings with the thinking level of ONE mode set — the write behind the model row, the settings dropdown and the chat toggle.
 *  `thinking[mode]` becomes `level`; for any level other than `"off"` it is also remembered as `lastOnLevel[mode]`, the level
 *  {@link onLevelFor} gives back when the toggle is switched on again. `"off"` leaves the remembered level alone (that is the whole
 *  point of remembering it).
 *
 *  Returns a NEW object and writes nothing into `request`; the parts it does not change (`overrides`, `levelPickerInChat`, a field a
 *  newer version added) are carried over by reference, as neurovim-obsidian and settings-assistant did. The caller saves. An unknown
 *  `mode` or `level` (a dropdown value cast to the type, a hand-edited file) writes nothing and gives `request` back — the SAME object,
 *  so the caller can tell; `sanitizeRequestSettings` would drop such a value on the next load anyway.
 *
 *  Origin: three copies of one rule (read 2026-10-25) — neurovim-obsidian `llm/cipherRequest.ts` (`setCipherThinking`),
 *  settings-assistant `main.ts` (`setChatThinking`) and obsidian-kit `obsidian/request-section.ts:219`; yijing-oracle needs it too.
 *  The first two build a new object with flat copies, as here. **obsidian-kit's differs in one respect:** it deep-clones the whole
 *  settings first and writes into the clone, so its result shares nothing with the input; its other handlers write into that clone
 *  (`overrides`) afterwards, which is why. The values written are the same in all three (differential test). */
export function withThinkingLevel(request: RequestSettings, mode: ModeId, level: ThinkingLevel, ctx: ThinkingContext = {}): RequestSettings {
  if (!(MODE_IDS as readonly string[]).includes(mode) || !(THINKING_LEVELS as readonly string[]).includes(level)) return request;
  const { model } = ctx;
  const others = Object.entries(request.thinkingByModel ?? {}).filter(([name]) => name !== model);
  const mine: Partial<Record<ModeId, ThinkingLevel>> = { ...(model && request.thinkingByModel && Object.hasOwn(request.thinkingByModel, model) ? request.thinkingByModel[model] : {}) };
  // The profile sets a level for this model: the choice belongs to the model, the plugin's general level stays. Otherwise it is
  // the general level as before, and an older per-model choice of this mode goes (it would shadow the new one).
  // Choosing the profile's own level stores nothing: the model follows its profile again (the only way back to it).
  const fromProfile = profileThinking(ctx.profile, mode);
  const perModel = model !== undefined && model !== "" && fromProfile !== undefined;
  const next: RequestSettings = perModel ? { ...request } : { ...request, thinking: { ...request.thinking, [mode]: level } };
  if (perModel && level !== fromProfile) mine[mode] = level; else delete mine[mode];
  if (model && (perModel || request.thinkingByModel !== undefined)) {
    const all = Object.fromEntries(Object.keys(mine).length > 0 ? [...others, [model, mine] as const] : others);
    if (Object.keys(all).length > 0) next.thinkingByModel = all; else delete next.thinkingByModel;
  }
  if (level !== "off") next.lastOnLevel = { ...request.lastOnLevel, [mode]: level };
  return next;
}

/** What the settings UI can be told went differently from what the profile asked for.
 *  - `thinking-despite-off`: the answer holds a thought although thinking was off (and the family can be turned off).
 *  - `empty-by-budget`: no text, the thinking ate the token budget (`finish_reason` `length`).
 *  - `family-mismatch` / `family-detected`: the answering model is not the configured family / names a family nobody configured.
 *  - `rejected`: HTTP 400, `detail` is the server's text.
 *  - `override-dropped` (0.28.1): the transport left out a per-call fixed value because the backend refuses it (transmute's
 *    `temperature: 0` on Claude); `affectsResult: false`, `detail` = the dropped field names ({@link overrideDroppedDeviation}).
 *    Only a request knows this: {@link checkResponse} never returns it, the transport reports it. */
export const DEVIATION_KINDS = ["thinking-despite-off", "empty-by-budget", "family-mismatch", "family-detected", "rejected", "override-dropped"] as const;
export type DeviationKind = (typeof DEVIATION_KINDS)[number];
export interface Deviation { kind: DeviationKind; affectsResult: boolean; detail?: string }

/** The `override-dropped` deviation for the fields a transport left out of a request, or `null` if it left out none. `detail` lists
 *  each name once, the profile's fields in {@link FIELD_ORDER}, any other name after them in the order given. */
export function overrideDroppedDeviation(fields: readonly string[]): Deviation | null {
  const given = new Set(fields);
  const known = FIELD_ORDER.filter((f) => given.has(f));
  const other = [...given].filter((f) => !(FIELD_ORDER as readonly string[]).includes(f));
  const names = [...known, ...other];
  return names.length === 0 ? null : { kind: "override-dropped", affectsResult: false, detail: names.join(", ") };
}
export interface ResponseFacts {
  status: number;
  errorText?: string;
  finishReason?: string | null;
  content: string;
  reasoning?: string;
  responseModel?: string;
}

/** Structural view of what a chat client returns (obsidian-kit `ChatResult` fits it); code-kit
 *  knows no client, so only the fields the facts need are named. */
export type ChatOutcome =
  | { ok: true; content: string; reasoning: string; finishReason?: string; model?: string; truncated?: boolean }
  | { ok: false; kind: string; detail: string; partial: string; reasoning: string; status?: number; body?: string };

/** The facts `checkResponse` needs, from a chat outcome — one build rule instead of seven copies
 *  (vault-rag, slide-deck, image-to-markdown, neurovim, settings-assistant, kuro, yijing).
 *  `null` when no server answer exists (abort, network error, timeout, stall): the check has
 *  nothing to say there. `truncated` (a 200 that stopped at the limit without text) is a 200 with
 *  finish_reason `length`; `http` and `overflow` carry the status (0 if unknown) and
 *  `errorText = body ?? detail`. */
export function responseFactsOf(r: ChatOutcome): ResponseFacts | null {
  if (r.ok) {
    return {
      status: 200, finishReason: r.finishReason ?? null, content: r.content, reasoning: r.reasoning,
      ...(r.model !== undefined ? { responseModel: r.model } : {}),
    };
  }
  switch (r.kind) {
    case "truncated":
      return { status: 200, finishReason: "length", content: r.partial, reasoning: r.reasoning };
    case "http":
    case "overflow":
      return { status: r.status ?? 0, errorText: r.body ?? r.detail, content: "", reasoning: r.reasoning };
    default:
      return null;
  }
}

/** What a caller does with a response that hit the token limit without any text (reasoning models:
 *  the thinking ate the budget). `"error"`: the outcome stays an error, as the chat client returns
 *  it. `"result"`: it becomes an ok outcome with finish_reason `length`, which a format check can
 *  turn into its own retry or message (slide-deck, image-to-markdown, vault-rag, lingotuner). */
export type TruncatedPolicy = "error" | "result";

export function mapTruncated<R extends ChatOutcome>(r: R, policy: TruncatedPolicy): R | Extract<ChatOutcome, { ok: true }> {
  if (policy === "error" || r.ok || r.kind !== "truncated") return r;
  return { ok: true, content: r.partial, reasoning: r.reasoning, finishReason: "length", truncated: true };
}

/** Whether a response ended at the token limit: the finish reason is exactly `length` (what the OpenAI-style APIs send, and what the
 *  Anthropic wire writes for `max_tokens`, see `mapTruncated`). One test for the callers that checked `finishReason === "length"` each
 *  on its own (image-to-markdown, koda-agent, slide-deck, obsidian-kit chat-client, vault-rag). No case folding: `LENGTH` is not `length`. */
export function isTruncated(finishReason: string | null | undefined): boolean {
  return finishReason === "length";
}

/** Deviations between what the profile asked for and what came back. No retry logic here:
 *  a silent retry would hide exactly what the settings UI is meant to show. */
export function checkResponse(ctx: { family: FamilyId | null; thinking: ThinkingLevel; backend?: BackendId }, r: ResponseFacts): Deviation[] {
  if (r.status === 400) return [{ kind: "rejected", affectsResult: true, detail: r.errorText ?? "" }];
  const out: Deviation[] = [];
  const seen = r.responseModel ? familyFromName(r.responseModel) : null;
  // gemma 4 writes its thought into `content` as `…<channel|>` when `none` is ignored; that is read for the family only.
  const channel = (ctx.family ?? seen) === "gemma4";
  const thought = reasoningHappened(r.content, r.reasoning, { channel });
  // Per backend: gemma 4 on LM Studio cannot be turned off, its thought under `off` is the request, not a deviation.
  const canTurnOff = ctx.family ? familyThinking(ctx.family, ctx.backend).canTurnOff : true;
  if (ctx.thinking === "off" && canTurnOff && thought) out.push({ kind: "thinking-despite-off", affectsResult: false });
  const visible = stripThinkBlocks(r.content, { channel }).trim();
  if (visible === "" && thought && r.finishReason === "length") out.push({ kind: "empty-by-budget", affectsResult: true });
  if (seen && ctx.family && seen !== ctx.family) out.push({ kind: "family-mismatch", affectsResult: true, detail: seen });
  if (seen && !ctx.family) out.push({ kind: "family-detected", affectsResult: true, detail: seen });
  return out;
}
