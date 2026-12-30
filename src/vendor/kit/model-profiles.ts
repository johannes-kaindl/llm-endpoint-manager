// vendored from code-kit@0.152.0, src/ts/pure/model-profiles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Model profiles as stored data: reading them from an untrusted source and finding the one of a model. The values and their
 *  ranking live in `sampling-profiles` ({@link ModelProfile}, `resolveRequestParams`, `thinkingFor`); the profiles themselves are
 *  owned by the Obsidian plugin llm-endpoint-manager, which assigns them by model name.
 *
 *  Origin: written here from the first use (spec `2026-12-30-modellprofile-spec`, obsidian-plugins cockpit). */

import { isRecord } from "./is-record";
import { MODE_IDS, THINKING_LEVELS, validateOverride, type ModelProfile, type ModeId, type ThinkingLevel } from "./sampling-profiles";


/** A profile together with the models it is assigned to. */
export type AssignedModelProfile = ModelProfile & { models: string[] };

/** The numeric fields of a profile that are request fields, with their names in {@link validateOverride}. */
export const PROFILE_SAMPLING_FIELDS = ["temperature", "top_p", "top_k", "min_p", "presence_penalty"] as const;

const positiveInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isLevel = (v: unknown): v is ThinkingLevel => typeof v === "string" && (THINKING_LEVELS as readonly string[]).includes(v);

/** One stored profile, field by field. `profile` is `null` without a string `id`. A value that is out of range or of the wrong
 *  type is left out and named in `dropped`, never silently replaced (the caller reports it). Unknown keys are not carried over. */
export function sanitizeModelProfile(raw: unknown): { profile: AssignedModelProfile | null; dropped: string[] } {
  const dropped: string[] = [];
  if (!isRecord(raw) || typeof raw.id !== "string" || raw.id === "") return { profile: null, dropped };
  const profile: AssignedModelProfile = { id: raw.id, name: typeof raw.name === "string" ? raw.name.trim() : "", models: [] };
  for (const field of PROFILE_SAMPLING_FIELDS) {
    if (raw[field] === undefined) continue;
    const v = validateOverride(field, raw[field]);
    if (typeof v === "number") profile[field] = v; else dropped.push(field);
  }
  if (raw.temperatureByMode !== undefined) {
    const byMode: Partial<Record<ModeId, number>> = {};
    if (isRecord(raw.temperatureByMode)) {
      for (const [mode, value] of Object.entries(raw.temperatureByMode)) {
        const v = validateOverride("temperature", value);
        if (typeof v === "number" && (MODE_IDS as readonly string[]).includes(mode)) byMode[mode as ModeId] = v;
        else dropped.push(`temperatureByMode.${mode}`);
      }
    } else dropped.push("temperatureByMode");
    if (Object.keys(byMode).length > 0) profile.temperatureByMode = byMode;
  }
  if (raw.thinking !== undefined) {
    if (isLevel(raw.thinking)) profile.thinking = raw.thinking; else dropped.push("thinking");
  }
  for (const field of ["contextWindow", "maxTokens"] as const) {
    const v = raw[field];
    if (v === undefined) continue;
    if (positiveInt(v)) profile[field] = v; else dropped.push(field);
  }
  if (Array.isArray(raw.models)) {
    for (const m of raw.models) if (typeof m === "string" && m !== "" && !profile.models.includes(m)) profile.models.push(m);
  } else if (raw.models !== undefined) dropped.push("models");
  return { profile, dropped };
}

/** The profile of a model: the first of `names` that any profile lists (pass the chosen name first, then the name on the wire, so
 *  an alias with a profile of its own wins over its target). The result carries no `models`. */
export function findModelProfile(profiles: readonly AssignedModelProfile[], ...names: (string | undefined)[]): ModelProfile | null {
  for (const name of names) {
    if (!name) continue;
    const hit = profiles.find((p) => p.models.includes(name));
    if (hit) {
      const { models: _models, ...values } = hit;
      return values;
    }
  }
  return null;
}

/** `profiles` with `model` assigned to the profile `profileId` and removed from every other one (`null`: assigned to none). A model
 *  has at most one profile. Returns new objects; the input is not changed. */
export function assignModelProfile(profiles: readonly AssignedModelProfile[], model: string, profileId: string | null): AssignedModelProfile[] {
  return profiles.map((p) => {
    const rest = p.models.filter((m) => m !== model);
    return { ...p, models: p.id === profileId && model !== "" ? [...rest, model] : rest };
  });
}

/** The values of a profile: everything but its identity. */
export type ModelProfileValues = Omit<ModelProfile, "id" | "name">;

/** Takes values the user has now (a plugin's general settings) into the profile of `model`, on the user's explicit request.
 *  A model without a profile gets a new one (`id`, `name`) with these values. A model that has one keeps every value the
 *  profile already sets; only unset ones are filled — a profile is shared by every plugin and by every model it lists, so
 *  nothing is overwritten. `filled` names what was written (empty: nothing to do, `profiles` unchanged). Invalid values are
 *  left out. The input is not changed. */
export function adoptProfileValues(
  profiles: readonly AssignedModelProfile[], model: string, values: ModelProfileValues, fresh: { id: string; name: string },
): { profiles: AssignedModelProfile[]; profile: ModelProfile | null; filled: (keyof ModelProfileValues)[] } {
  const unchanged = { profiles: [...profiles], profile: findModelProfile(profiles, model), filled: [] };
  if (model === "") return unchanged;
  const clean = sanitizeModelProfile({ ...values, id: fresh.id, name: fresh.name }).profile;
  if (!clean) return unchanged;
  const { id: _id, name: _name, models: _models, ...offered } = clean;
  const current = profiles.find((p) => p.models.includes(model));
  const filled = (Object.keys(offered) as (keyof ModelProfileValues)[]).filter((k) => current?.[k] === undefined);
  if (filled.length === 0) return unchanged;
  const added: Partial<ModelProfileValues> = Object.fromEntries(filled.map((k) => [k, offered[k]]));
  const next: AssignedModelProfile = current ? { ...current, ...added } : { ...fresh, ...added, models: [model] };
  return { profiles: current ? profiles.map((p) => (p === current ? next : p)) : [...profiles, next], profile: findModelProfile([next], model), filled };
}

/** Which value a context window comes from: the model's profile, the plugin's own setting, or the window the server has loaded. */
export type ContextWindowSource = "profile" | "setting" | "measured";

/** The context window a plugin may fill: the profile's value, else the plugin's general `setting`, and never more than
 *  `measured` (what the server reports, `effectiveContext` of `model-context`; `null` or absent: it says nothing). The measured
 *  window is a ceiling, not a replacement: a smaller profile or setting stays. Nothing is stored. `from` tells the interface
 *  which value applies. */
export function contextWindowFor(
  profile: ModelProfile | null | undefined, setting: number, measured?: number | null,
): { tokens: number; from: ContextWindowSource } {
  const own = profile?.contextWindow;
  const wanted = positiveInt(own) ? { tokens: own, from: "profile" as const } : { tokens: setting, from: "setting" as const };
  return positiveInt(measured) && measured < wanted.tokens ? { tokens: measured, from: "measured" } : wanted;
}
