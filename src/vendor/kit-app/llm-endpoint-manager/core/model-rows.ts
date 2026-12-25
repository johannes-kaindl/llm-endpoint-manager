// vendored from obsidian-kit@0.171.0, src/apps/llm-endpoint-manager/core/model-rows.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { familyFromName, type FamilyId, type ModelFamilyId } from "../../../kit/sampling-profiles";
import type { ApiModelInfo } from "../../../kit/endpoint-source";
import type { ManagedEndpoint, StoredModel } from "./model";
import { modelTraits } from "../../../kit/capabilities";

export interface ModelRow { id: string; family?: FamilyId; displayFamily?: ModelFamilyId; suggested: FamilyId | null; aliasOf?: string; visionChoice?: "yes" | "no" }

export function modelRows(listed: string[], stored: StoredModel[] | undefined): ModelRow[] {
  const out: ModelRow[] = [];
  const seen = new Set<string>();
  const push = (id: string, info?: StoredModel): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const row: ModelRow = { id, suggested: info?.family ? null : familyFromName(id) };
    if (info?.family) row.family = info.family;
    if (info?.displayFamily) row.displayFamily = info.displayFamily;
    if (info?.aliasOf) row.aliasOf = info.aliasOf;
    if (info?.visionChoice) row.visionChoice = info.visionChoice;
    out.push(row);
  };
  for (const s of stored ?? []) push(s.id, s);
  for (const id of listed) push(id);
  return out;
}

/** Die Tabelle, wie die API sie herausgibt: je Zeile `vision` aus Familie und Alias (code-kit `modelTraits`). Familie wie `describeModel`:
 *  die der Zeile des Alias-Ziels vor der eigenen. Beim Namen zählt zuerst das Alias-Ziel (das wird gesendet), sagt es nichts, der eigene.
 *  Gibt neue Zeilen zurück; die abgeleitete `vision` wird nie gespeichert (gespeichert ist nur die Wahl des Nutzers, siehe `setModelMeta`). */
export function withVision(models: readonly StoredModel[]): ApiModelInfo[] {
  return models.map((m) => {
    const sent = m.aliasOf || m.id;
    const target = sent === m.id ? m : models.find((x) => x.id === sent);
    const family = target?.family ?? m.family ?? target?.displayFamily ?? m.displayFamily;
    // Die Wahl des Nutzers gewinnt: die eigene Zeile vor der des Alias-Ziels.
    const chosen = m.visionChoice ?? target?.visionChoice;
    let vision = chosen ?? modelTraits(sent, family).vision;
    if (vision === "unknown" && sent !== m.id) vision = modelTraits(m.id, family).vision;
    const { visionChoice: _stored, ...info } = m;
    void _stored;
    return { ...info, vision };
  });
}

export function setModelMeta(
  ep: ManagedEndpoint, id: string, patch: { family?: FamilyId | null; aliasOf?: string | null; visionChoice?: "yes" | "no" | null },
): ManagedEndpoint {
  const rows = (ep.models ?? []).map((m) => ({ ...m }));
  let row = rows.find((m) => m.id === id);
  if (!row) { row = { id }; rows.push(row); }
  if (patch.family === null) delete row.family; else if (patch.family) row.family = patch.family;
  if (patch.visionChoice === null) delete row.visionChoice; else if (patch.visionChoice) row.visionChoice = patch.visionChoice;
  if (patch.aliasOf === null) delete row.aliasOf;
  else if (patch.aliasOf !== undefined) {
    const a = patch.aliasOf.trim();
    if (a && a !== id) row.aliasOf = a; else delete row.aliasOf;
  }
  const kept = rows.filter((m) => m.family !== undefined || m.displayFamily !== undefined || m.aliasOf !== undefined || m.visionChoice !== undefined);
  const { models: _old, ...rest } = ep;
  void _old;
  return kept.length ? { ...rest, models: kept } : rest;
}
