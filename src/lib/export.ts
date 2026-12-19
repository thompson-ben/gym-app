import { isCardio, isTimed, isUnloaded, type SetType, type TrackingMode } from "./types";
import { formatWeightValue, type WeightUnit } from "./units";

/** One completed workout as loaded for export (names are the session's own snapshot). */
export type ExportSession = {
  id: string;
  performed_at: string;
  workout: string;
  split: string | null;
  backdated: boolean;
  notes: string | null;
  exercises: {
    exercise_id: string;
    name: string;
    tracking_mode: TrackingMode;
    position: number;
    skipped: boolean;
    notes: string | null;
    sets: { position: number; set_type: SetType; weight_kg: number | null; reps: number | null; completed_at: string | null }[];
  }[];
};

/**
 * Column names. The weight column is named after the unit it is in (weight_kg / weight_lb).
 * Timed exercises (holds) leave reps empty and fill seconds. Cardio fills seconds plus calories
 * or distance_km (what the machine showed), and leaves weight and reps empty.
 */
export const csvHeader = (unit: WeightUnit) => [
  "date",
  "time",
  "workout",
  "split",
  "exercise",
  "set_number",
  "set_type",
  `weight_${unit}`,
  "reps",
  "weight_meaning",
  "logged_afterwards",
  "session_id",
  "seconds",
  "calories",
  "distance_km",
];

/**
 * Quotes a CSV field when needed and neutralises spreadsheet formulas: user-entered names
 * starting with = + - @ would otherwise run as formulas when opened in Excel or Sheets.
 */
export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const MEANING: Record<TrackingMode, string> = {
  weight_reps: "load",
  added_weight_reps: "added to bodyweight",
  bodyweight_reps: "",
  duration: "",
  added_weight_duration: "added to bodyweight",
  cardio_calories: "",
  cardio_distance: "",
};

/** Local date and time (yyyy-mm-dd, hh:mm) of a timestamp in a time zone. */
function localParts(iso: string, timeZone: string): [string, string] {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return [`${g("year")}-${g("month")}-${g("day")}`, `${g("hour")}:${g("minute")}`];
}

/**
 * One row per completed set, oldest workout first, sets in the order logged. Working sets are
 * numbered 1, 2, 3…; warm-ups are numbered separately. Unconfirmed sets are never exported.
 * Weights are written in the user's unit (pounds rounded to 0.01 lb).
 */
export function sessionsToCsv(sessions: ExportSession[], timeZone: string, unit: WeightUnit = "kg"): string {
  const lines = [csvHeader(unit).join(",")];
  for (const s of [...sessions].sort((a, b) => a.performed_at.localeCompare(b.performed_at))) {
    const [date, time] = localParts(s.performed_at, timeZone);
    for (const e of [...s.exercises].sort((a, b) => a.position - b.position)) {
      const counters: Record<SetType, number> = { working: 0, warmup: 0 };
      for (const set of [...e.sets].sort((a, b) => a.position - b.position)) {
        if (!set.completed_at || set.reps === null) continue;
        const n = ++counters[set.set_type];
        lines.push(
          [
            date,
            time,
            s.workout,
            s.split,
            e.name,
            n,
            set.set_type === "warmup" ? "warm-up" : "working",
            isUnloaded(e.tracking_mode) || isCardio(e.tracking_mode) ? null : Number(formatWeightValue(set.weight_kg ?? 0, unit)),
            isTimed(e.tracking_mode) ? null : set.reps,
            MEANING[e.tracking_mode],
            s.backdated ? "yes" : "no",
            s.id,
            isTimed(e.tracking_mode) ? set.reps : null,
            e.tracking_mode === "cardio_calories" ? set.weight_kg : null,
            e.tracking_mode === "cardio_distance" ? set.weight_kg : null,
          ]
            .map(csvField)
            .join(","),
        );
      }
    }
  }
  // Excel needs a byte-order mark to read UTF-8 (e.g. "×", accented names) correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}
