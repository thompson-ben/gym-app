/**
 * How long a workout really lasted, and the calories it burned (pure, unit-tested). Used for the
 * duration shown after a workout and for what's saved to Apple Health (native-health.ts).
 *
 * The time between tapping Start and tapping Finish isn't the workout: people open it in the car
 * park, and forget to tap Finish for an hour. So it runs from shortly before the first ticked set
 * to shortly after the last one.
 */

import { isCardio, isTimed, isUnloaded, isAddedWeight, type SessionDoc, type TrackingMode } from "./types";

/** If the workout was left open, it ends this long after the last ticked set. */
export const HEALTH_END_GRACE_MS = 5 * 60_000;
/** Time before the first ticked set that still counts (a warm-up, setting up). */
export const START_GRACE_MS = 10 * 60_000;
const MIN_MS = 60_000;

type WindowDoc = Pick<SessionDoc, "started_at" | "exercises">;

function tickTimes(doc: Pick<SessionDoc, "exercises">): number[] {
  return doc.exercises
    .flatMap((e) => e.sets)
    .flatMap((s) => (s.completed_at ? [Date.parse(s.completed_at)] : []))
    .filter(Number.isFinite);
}

/** When each ticked set began: a cardio set is ticked at the end of its time, so it began that long before. */
function setStartTimes(doc: Pick<SessionDoc, "exercises">): number[] {
  return doc.exercises
    .flatMap((e) => e.sets.map((s) => ({ s, cardio: isCardio(e.tracking_mode) })))
    .flatMap(({ s, cardio }) => (s.completed_at ? [Date.parse(s.completed_at) - (cardio ? Math.max(0, s.reps ?? 0) * 1000 : 0)] : []))
    .filter(Number.isFinite);
}

/**
 * The real span of a workout finished at `endAt`: from Start (or 10 minutes before the first ticked
 * set, if Start was tapped earlier than that) to `endAt` (or 5 minutes after the last ticked set, if
 * Finish was tapped later than that). Null without a ticked set.
 */
export function workoutWindow(doc: WindowDoc, endAt: Date): { start: number; end: number } | null {
  const started = Date.parse(doc.started_at);
  if (!Number.isFinite(started)) return null;
  const ticked = tickTimes(doc);
  if (!ticked.length) return null;
  const start = Math.max(started, Math.min(...setStartTimes(doc)) - START_GRACE_MS);
  const end = Math.min(endAt.getTime(), Math.max(...ticked) + HEALTH_END_GRACE_MS);
  return { start, end: Math.max(end, start + MIN_MS) };
}

/**
 * The start and end to save in Health for a workout finished now, or null when it shouldn't be
 * saved: past workouts logged later (their times aren't real) and workouts with no ticked set.
 */
export function healthWorkoutWindow(doc: Pick<SessionDoc, "started_at" | "is_backdated" | "exercises">, now: Date = new Date()): { start: number; end: number } | null {
  if (doc.is_backdated) return null;
  return workoutWindow(doc, now);
}

/** Workout length in whole minutes for a finished workout, or null when it isn't meaningful. */
export function workoutMinutes(doc: Pick<SessionDoc, "started_at" | "completed_at" | "is_backdated" | "exercises">): number | null {
  if (doc.is_backdated || !doc.completed_at) return null;
  const w = workoutWindow(doc, new Date(doc.completed_at));
  if (!w) return null;
  const minutes = Math.round((w.end - w.start) / 60_000);
  return minutes >= 5 && minutes <= 360 ? minutes : null;
}

/**
 * Active calories (above resting) for lifting, from the sets actually done:
 *  - Time working: each ticked set counts the time since the one before it, up to 4 minutes
 *    (a set plus normal rest). A longer break, or forgetting to tap Finish, adds nothing. That time
 *    burns about 3.5 kcal per kg of body weight per hour (3.5 METs above rest).
 *  - Work done: the weight moved, reps × load × about half a metre, at about 25% muscle efficiency.
 *    Bodyweight moves count about 70% of body weight.
 * A typical 50-minute session of 15 sets at 80 kg comes to roughly 240 kcal. An estimate,
 * labelled as one in the app.
 *
 * Cardio sets count on their own: the calories the machine showed when they were entered, else
 * their time at about 6 METs above rest (steady, hard-ish effort). Their time isn't counted again
 * as lifting time.
 */
export const CARDIO_ACTIVE_MET = 6;
export const STRENGTH_ACTIVE_MET = 3.5;
export const SET_CREDIT_CAP_MS = 4 * 60_000;
const LIFT_METRES = 0.5;
const MUSCLE_EFFICIENCY = 0.25;
const BODYWEIGHT_SHARE = 0.7;

function loadKg(mode: TrackingMode, weightKg: number | null, bodyKg: number): number {
  const w = weightKg === null ? 0 : Math.max(0, Number(weightKg) || 0);
  if (isUnloaded(mode)) return BODYWEIGHT_SHARE * bodyKg;
  if (isAddedWeight(mode)) return BODYWEIGHT_SHARE * bodyKg + w;
  return w;
}

/** Estimated active kcal for a workout, or 0 without a sensible body weight or any ticked set. */
export function estimateActiveKcal(doc: Pick<SessionDoc, "exercises">, window_: { start: number; end: number }, bodyKg: number | null | undefined): number {
  const machineKcal = doc.exercises
    .filter((e) => e.tracking_mode === "cardio_calories")
    .flatMap((e) => e.sets)
    .reduce((n, s) => n + (s.completed_at && s.weight_kg !== null ? Math.max(0, Number(s.weight_kg) || 0) : 0), 0);
  // Without a sensible body weight only what a machine counted can be saved.
  if (!bodyKg || !Number.isFinite(bodyKg) || bodyKg < 30 || bodyKg > 300) return Math.round(machineKcal);
  const sets = doc.exercises
    .flatMap((e) => e.sets.map((s) => ({ mode: e.tracking_mode, s, t: s.completed_at ? Date.parse(s.completed_at) : NaN })))
    .filter((x) => Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t);
  let prev = window_.start;
  let activeMs = 0;
  let joules = 0;
  let cardioKcal = machineKcal;
  for (const { mode, s, t } of sets) {
    if (isCardio(mode)) {
      if (mode !== "cardio_calories" || s.weight_kg === null) cardioKcal += (CARDIO_ACTIVE_MET * bodyKg * Math.min(5 * 3600, Math.max(0, s.reps ?? 0))) / 3600;
      prev = Math.max(prev, t);
      continue;
    }
    activeMs += Math.min(SET_CREDIT_CAP_MS, Math.max(0, t - prev));
    prev = Math.max(prev, t);
    // Timed holds move nothing; their time is already counted above.
    if (!isTimed(mode)) joules += (loadKg(mode, s.weight_kg, bodyKg) * Math.max(0, s.reps ?? 0) * 9.81 * LIFT_METRES) / MUSCLE_EFFICIENCY;
  }
  const hours = Math.min(activeMs, 4 * 3_600_000) / 3_600_000;
  return Math.round(STRENGTH_ACTIVE_MET * bodyKg * hours + joules / 4184 + cardioKcal);
}
