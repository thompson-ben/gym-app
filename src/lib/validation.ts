import { maxWeightIn, type WeightUnit } from "./units";

export { MAX_WEIGHT_KG } from "./units";
export const MAX_REPS = 1000;

/**
 * Parses a weight field in the user's unit. Accepts "72.5" or "72,5". Returns the value in that
 * unit (convert with fromUnit before storing), null for empty, NaN for invalid.
 */
export function parseWeight(input: string, unit: WeightUnit = "kg"): number | null {
  const trimmed = input.trim().replace(",", ".");
  if (trimmed === "") return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 && value <= maxWeightIn(unit) ? value : Number.NaN;
}

/** Parses a reps field: whole numbers only. */
/** Longest hold, in seconds, for timed exercises (stored in the reps field). */
export const MAX_SECONDS = 3600;

export function parseReps(input: string, max: number = MAX_REPS): number | null {
  const trimmed = input.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,4}$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return value <= max ? value : Number.NaN;
}

export function isValidNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

/** Longest cardio set: 5 hours. */
export const MAX_CARDIO_SECONDS = 18_000;
export const MAX_CALORIES = 9999;
export const MAX_DISTANCE_KM = 999.99;

/**
 * Parses a cardio time. A plain number is minutes ("12" = 12:00); "12:30" is minutes and
 * seconds; "1:05:00" is hours, minutes and seconds. Returns seconds, null for empty, NaN for
 * invalid, zero or too long.
 */
export function parseClock(input: string): number | null {
  const trimmed = input.trim().replace(/[.,]/g, ":");
  if (trimmed === "") return null;
  let seconds: number;
  if (/^\d{1,3}$/.test(trimmed)) seconds = Number(trimmed) * 60;
  else if (/^\d{1,3}:[0-5]\d$/.test(trimmed)) {
    const [m, s] = trimmed.split(":").map(Number);
    seconds = m * 60 + s;
  } else if (/^\d:[0-5]\d:[0-5]\d$/.test(trimmed)) {
    const [h, m, s] = trimmed.split(":").map(Number);
    seconds = h * 3600 + m * 60 + s;
  } else return Number.NaN;
  return seconds >= 1 && seconds <= MAX_CARDIO_SECONDS ? seconds : Number.NaN;
}

/** Parses what a cardio machine showed: whole calories, or km with up to 2 decimals. */
export function parseCardioAmount(input: string, kind: "cal" | "km"): number | null {
  const trimmed = input.trim().replace(",", ".");
  if (trimmed === "") return null;
  if (kind === "cal") {
    if (!/^\d{1,4}$/.test(trimmed)) return Number.NaN;
    return Number(trimmed);
  }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return value <= MAX_DISTANCE_KM ? value : Number.NaN;
}
