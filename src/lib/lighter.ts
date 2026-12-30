/**
 * "Lighter on purpose": an exercise done deliberately lighter (curls after a heavy back day, a
 * tired day), flagged so it doesn't become the new normal (migration 51). A flagged
 * performance never sets the next target, and the logger's "last time" shows the most recent
 * normal performance instead, with a note about the lighter day. History keeps it.
 * Pure, unit-tested.
 */

import type { TrackingMode } from "./types";

/** Only loaded exercises can be lighter: weight × reps and added weight × reps. */
export const canBeLighter = (mode: TrackingMode) => mode === "weight_reps" || mode === "added_weight_reps";

type SetLike = { set_type: string; weight_kg: number | null; completed_at?: string | null };

/** The heaviest working set's weight (only confirmed sets when they carry completed_at). */
export function topWorkingWeight(sets: SetLike[] | undefined): number | null {
  let top: number | null = null;
  for (const s of sets ?? []) {
    if (s.set_type !== "working" || s.completed_at === null || s.weight_kg === null || !Number.isFinite(s.weight_kg)) continue;
    if (top === null || s.weight_kg > top) top = s.weight_kg;
  }
  return top;
}

/**
 * Whether to suggest "Lighter on purpose?": at least one confirmed working set, and every one
 * of them lighter than the heaviest working set last time.
 */
export function looksLighter(mode: TrackingMode, sets: SetLike[], previous: SetLike[] | undefined): boolean {
  if (!canBeLighter(mode)) return false;
  const now = topWorkingWeight(sets);
  const before = topWorkingWeight(previous);
  return now !== null && before !== null && before > 0 && now < before;
}
