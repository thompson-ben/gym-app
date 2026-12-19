import { isCardio, isTimed, type Exercise, type TrackingMode } from "./types";

export const EXERCISE_COLUMNS =
  "id, owner_id, slug, name, variant, primary_muscle, equipment, tracking_mode, aliases, origin_exercise_id, archived_at";

export function exerciseLabel(e: Pick<Exercise, "name" | "variant">): string {
  return e.variant ? `${e.name} · ${e.variant}` : e.name;
}

const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Search by name, variant, aliases, muscle and equipment. Every query word must match. */
export function searchExercises(list: Exercise[], query: string, muscle: string | null): Exercise[] {
  const words = normalise(query).split(" ").filter(Boolean);
  return list.filter((e) => {
    if (muscle && e.primary_muscle !== muscle) return false;
    if (!words.length) return true;
    const haystack = normalise([e.name, e.variant ?? "", ...e.aliases, e.primary_muscle, e.equipment].join(" "));
    return words.every((w) => haystack.includes(w));
  });
}

/**
 * Exercises whose names look similar. Used only to *suggest* existing exercises (for example
 * before creating a duplicate custom exercise); never to merge anything automatically.
 */
export function similarExercises(list: Exercise[], name: string): Exercise[] {
  const target = normalise(name);
  if (target.length < 3) return [];
  const words = target.split(" ").filter((w) => w.length > 2);
  return list
    .filter((e) => {
      const n = normalise(e.name);
      return n === target || n.includes(target) || target.includes(n) || (words.length > 0 && words.every((w) => n.includes(w)));
    })
    .slice(0, 5);
}

/** Starting plan for an exercise added to a workout: 10–20 minutes of cardio, 10–20 s holds, else 8–12 reps. */
export function defaultRange(mode: TrackingMode): { rep_min: number; rep_max: number } {
  if (isCardio(mode)) return { rep_min: 600, rep_max: 1200 };
  return isTimed(mode) ? { rep_min: 10, rep_max: 20 } : { rep_min: 8, rep_max: 12 };
}

/** Whether a planned range has to be reset when an exercise is swapped for one tracked differently. */
export function rangeKind(mode: TrackingMode): "cardio" | "hold" | "reps" {
  return isCardio(mode) ? "cardio" : isTimed(mode) ? "hold" : "reps";
}

/**
 * How the planned range is edited: cardio in whole minutes (stored as seconds, up to 60), holds
 * in seconds (up to 3600), everything else in reps (up to 100).
 */
export function rangeEditor(mode: TrackingMode) {
  const kind = rangeKind(mode);
  if (kind === "cardio")
    return { kind, factor: 60, max: 60, legend: "Time (minutes)", unit: "min", what: "minutes", placeholders: ["10", "20"], error: "Minutes must be whole numbers from 1 to 60." };
  if (kind === "hold")
    return { kind, factor: 1, max: 3600, legend: "Hold time (seconds)", unit: "s", what: "seconds", placeholders: ["10", "20"], error: "Seconds must be whole numbers from 1 to 3600." };
  return { kind, factor: 1, max: 100, legend: "Rep range", unit: null, what: "reps", placeholders: ["8", "12"], error: "Reps must be whole numbers from 1 to 100." };
}
