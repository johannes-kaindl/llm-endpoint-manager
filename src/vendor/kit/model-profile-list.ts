// vendored from obsidian-kit@0.173.0, src/pure/model-profile-list.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/**
 * The stored list of model profiles (code-kit `model-profiles`), read from data.json or from a device store.
 */
import { sanitizeModelProfile, type AssignedModelProfile } from "./model-profiles";

/** Gespeicherte Profile lesen: jedes über code-kit `sanitizeModelProfile`, eine `id` nur einmal, ein Modell nur beim ersten Profil, das es nennt. Ein ungültiger Wert fällt weg und wird `onDropped` genannt (`Profil.feld`). */
export function readModelProfiles(items: unknown[], onDropped?: (what: string) => void): AssignedModelProfile[] {
  const out: AssignedModelProfile[] = [];
  const ids = new Set<string>();
  const taken = new Set<string>();
  for (const item of items) {
    const { profile, dropped } = sanitizeModelProfile(item);
    if (!profile || ids.has(profile.id)) continue;
    ids.add(profile.id);
    profile.models = profile.models.filter((m) => !taken.has(m));
    for (const m of profile.models) taken.add(m);
    for (const field of dropped) onDropped?.(`${profile.name || profile.id}: ${field}`);
    out.push(profile);
  }
  return out;
}
