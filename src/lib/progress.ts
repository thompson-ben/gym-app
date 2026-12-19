import { formatCardioSet, formatClock } from "./format";
import { isAddedWeight, isCardio, isTimed, isUnloaded, type PreviousSet, type TrackingMode } from "./types";
import { formatWeightValue, toUnit, type WeightUnit } from "./units";

export type HistorySession = {
  session_id: string;
  completed_at: string;
  template_name: string;
  split_name: string | null;
  split_id: string | null;
  sets: PreviousSet[];
};

export type ProgressPoint = {
  sessionId: string;
  date: string;
  /** Heaviest load of a completed working set (or most reps for reps-only exercises). */
  value: number;
  /** Reps of that set (the heaviest set with the most reps when loads tie). */
  reps: number;
  workout: string;
};

/**
 * One point per session: the heaviest completed *working* set. Warm-ups are ignored. When
 * several sets share the top load, the one with the most reps is reported. This is a load
 * metric only; it does not claim that a heavier set is a better performance.
 */
export function heaviestSetPerSession(history: HistorySession[], mode: TrackingMode): ProgressPoint[] {
  const points: ProgressPoint[] = [];
  for (const s of history) {
    const working = s.sets.filter((x) => x.set_type === "working");
    if (!working.length) continue;
    const metric = (x: PreviousSet) => (isUnloaded(mode) ? x.reps : (x.weight_kg ?? 0));
    const best = working.reduce((a, b) => (metric(b) > metric(a) || (metric(b) === metric(a) && b.reps > a.reps) ? b : a));
    points.push({ sessionId: s.session_id, date: s.completed_at, value: metric(best), reps: best.reps, workout: s.template_name });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Chart metrics
// ---------------------------------------------------------------------------

export type Metric = "e1rm" | "volume" | "heaviest" | "reps";

/**
 * Estimated one-rep max (Epley): weight × (1 + reps / 30). A single is its own 1RM.
 * Reasonably accurate up to ~12 reps; an estimate, never a recorded result.
 */
export function estimate1RM(weight: number, reps: number): number {
  if (reps <= 1) return weight;
  return weight * (1 + reps / 30);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export type MetricInfo = { id: Metric; label: string; title: string; unit: string; description: string };

/** Metrics that are meaningful for a tracking mode, default first. */
export function metricsFor(mode: TrackingMode, unit: WeightUnit = "kg"): MetricInfo[] {
  if (isCardio(mode)) {
    const km = mode === "cardio_distance";
    return [
      km
        ? { id: "heaviest", label: "Distance", title: "Distance per session", unit: "km", description: "Distance added up over the session’s working sets, from what you entered off the machine." }
        : { id: "heaviest", label: "Calories", title: "Calories per session", unit: "cal", description: "Calories added up over the session’s working sets, as the machine counted them." },
      { id: "reps", label: "Total time", title: "Total time per session", unit: "min", description: "Time added up over all working sets in the session, in minutes." },
    ];
  }
  if (mode === "weight_reps") {
    return [
      {
        id: "e1rm",
        label: "Est. 1RM",
        title: "Estimated 1RM per session",
        unit,
        description:
          "An estimate from each session’s best working set of 12 reps or fewer, so sets in different rep ranges can be compared. Not a tested max.",
      },
      {
        id: "volume",
        label: "Volume",
        title: "Session volume",
        unit,
        description: "Weight × reps added up over all working sets in the session. Measures total work done, not strength.",
      },
      {
        id: "heaviest",
        label: "Heaviest",
        title: "Heaviest working set per session",
        unit,
        description: "Top weight lifted in a working set, regardless of reps.",
      },
    ];
  }
  const timed = isTimed(mode);
  const heaviest: MetricInfo =
    mode === "duration"
      ? { id: "heaviest", label: "Longest hold", title: "Longest hold per session", unit: "s", description: "The longest hold in a single working set, in seconds." }
      : mode === "bodyweight_reps"
      ? { id: "heaviest", label: "Best set", title: "Most reps in a working set", unit: "reps", description: "The most reps completed in a single working set." }
      : {
          id: "heaviest",
          label: "Heaviest",
          title: "Most added weight in a working set",
          unit: `${unit} added`,
          description: "Top load added to bodyweight in a working set. Bodyweight itself is not tracked, so no 1RM estimate is shown.",
        };
  return [
    heaviest,
    timed
      ? { id: "reps", label: "Total time", title: "Total time per session", unit: "s", description: "Seconds held, added up over all working sets in the session." }
      : { id: "reps", label: "Total reps", title: "Total reps per session", unit: "reps", description: "Reps added up over all working sets in the session." },
  ];
}

export type SeriesPoint = {
  sessionId: string;
  date: string;
  value: number;
  /** The set(s) behind the value, in the user's own numbers, e.g. "30 kg × 12". */
  detail: string;
  workout: string;
};

const setText = (mode: TrackingMode, s: PreviousSet, unit: WeightUnit) => {
  if (isCardio(mode)) return formatCardioSet(mode, s.weight_kg, s.reps);
  const amount = isTimed(mode) ? `${s.reps} s` : `${s.reps}`;
  if (isUnloaded(mode)) return isTimed(mode) ? amount : `${s.reps} reps`;
  return `${isAddedWeight(mode) ? "+" : ""}${formatWeightValue(s.weight_kg ?? 0, unit)} ${unit} × ${amount}`;
};

/** One point per session for the chosen metric, oldest first, in the user's unit. Warm-ups never count. */
export function progressSeries(history: HistorySession[], mode: TrackingMode, metric: Metric, unit: WeightUnit = "kg"): SeriesPoint[] {
  const w = (kg: number) => round1(toUnit(kg, unit));
  const points: SeriesPoint[] = [];
  for (const s of history) {
    const working = s.sets.filter((x) => x.set_type === "working");
    if (!working.length) continue;
    const base = { sessionId: s.session_id, date: s.completed_at, workout: s.template_name };
    if (isCardio(mode)) {
      const sets = `${working.length} working ${working.length === 1 ? "set" : "sets"}`;
      const seconds = working.reduce((n, x) => n + x.reps, 0);
      if (metric === "reps") {
        points.push({ ...base, value: round1(seconds / 60), detail: `${formatClock(seconds)} over ${sets}` });
        continue;
      }
      // Calories or km as entered (never converted); sessions with none entered are left out.
      const counted = working.filter((x) => x.weight_kg !== null);
      if (!counted.length) continue;
      const total = Math.round(counted.reduce((n, x) => n + (x.weight_kg ?? 0), 0) * 100) / 100;
      points.push({ ...base, value: total, detail: `${formatClock(seconds)} over ${sets}` });
      continue;
    }
    if (metric === "e1rm" && mode === "weight_reps") {
      const best = bestSet(working.filter(eligibleForE1RM), mode);
      if (!best) continue;
      points.push({ ...base, value: w(estimate1RM(best.weight_kg ?? 0, best.reps)), detail: setText(mode, best, unit) });
    } else if (metric === "volume" && mode === "weight_reps") {
      const total = working.reduce((n, x) => n + (x.weight_kg ?? 0) * x.reps, 0);
      points.push({ ...base, value: w(total), detail: `${working.length} working ${working.length === 1 ? "set" : "sets"}` });
    } else if (metric === "reps") {
      const total = working.reduce((n, x) => n + x.reps, 0);
      points.push({ ...base, value: total, detail: `${working.length} working ${working.length === 1 ? "set" : "sets"}` });
    } else {
      const [p] = heaviestSetPerSession([s], mode);
      const top = working.find((x) => (isUnloaded(mode) ? x.reps : (x.weight_kg ?? 0)) === p.value && x.reps === p.reps)!;
      points.push({ ...base, value: isUnloaded(mode) ? p.value : Math.round(toUnit(p.value, unit) * 100) / 100, detail: setText(mode, top, unit) });
    }
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

/** Sets with more reps than this are not used for 1RM estimates (Epley overestimates them). */
export const E1RM_REP_LIMIT = 12;

const eligibleForE1RM = (x: PreviousSet) => x.reps >= 1 && x.reps <= E1RM_REP_LIMIT && (x.weight_kg ?? 0) > 0;

/**
 * Strength score of a set, used to pick a "best set":
 * - weight × reps: estimated 1RM for sets of 1–12 reps; sets above 12 reps only win when no
 *   set in range exists, and then by load (score below every eligible set).
 * - reps only / time only: most reps or longest hold.
 * - added weight: most added load, then most reps (or seconds).
 */
export function setScore(mode: TrackingMode, x: PreviousSet): number {
  if (mode === "weight_reps") {
    if (eligibleForE1RM(x)) return 1e6 + estimate1RM(x.weight_kg ?? 0, x.reps);
    return (x.weight_kg ?? 0) * 1000 + x.reps;
  }
  if (isUnloaded(mode)) return x.reps;
  // Cardio: most calories or distance, then the longest time.
  if (isCardio(mode)) return (x.weight_kg ?? 0) * 100_000 + x.reps;
  return (x.weight_kg ?? 0) * 1000 + x.reps;
}

/** The strongest working set (first one wins a tie). */
export function bestSet(sets: PreviousSet[], mode: TrackingMode): PreviousSet | null {
  const working = sets.filter((x) => x.set_type === "working");
  if (!working.length) return null;
  return working.reduce((a, b) => (setScore(mode, b) > setScore(mode, a) ? b : a));
}

/** Best set across all sessions shown, with where it happened, for the summary line. */
export function bestSetOverall(history: HistorySession[], mode: TrackingMode, unit: WeightUnit = "kg") {
  let best: { set: PreviousSet; date: string; workout: string; e1rm: number | null } | null = null;
  for (const s of history) {
    const top = bestSet(s.sets, mode);
    if (!top) continue;
    const candidate = { set: top, date: s.completed_at, workout: s.template_name, e1rm: mode === "weight_reps" && eligibleForE1RM(top) ? round1(toUnit(estimate1RM(top.weight_kg ?? 0, top.reps), unit)) : null };
    if (!best || setScore(mode, top) > setScore(mode, best.set)) best = candidate;
  }
  return best && { ...best, text: setText(mode, best.set, unit) };
}

/** Estimated 1RM of a session's best eligible working set (loaded lifts, 1–12 reps), else null. */
export function sessionE1RM(sets: PreviousSet[], unit: WeightUnit = "kg"): number | null {
  const top = bestSet(sets.filter(eligibleForE1RM), "weight_reps");
  return top ? round1(toUnit(estimate1RM(top.weight_kg ?? 0, top.reps), unit)) : null;
}
