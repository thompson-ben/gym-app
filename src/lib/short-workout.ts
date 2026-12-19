import { isTimed, type TrackingMode } from "./types";

/**
 * "Short on time?": a shorter version of today's workout that still counts as that workout.
 *
 * The rule is deliberately simple and predictable, so people can see what will happen:
 * - Exercises are taken in the workout's order (main lifts usually come first).
 * - The first exercise (or superset) keeps all its sets.
 * - Each following one is cut to at most 2 sets, and kept while it fits the time.
 * - Everything after the first one that doesn't fit is dropped. Supersets stay together.
 *
 * Time is an estimate: per set, the work (about 40 seconds, or the hold for timed exercises)
 * plus rest, and a minute to change between exercises.
 */

export type ShortEntry = {
  id: string;
  name: string;
  trackingMode: TrackingMode;
  targetSets: number;
  repMax: number | null;
  restSeconds: number | null;
  supersetNext: boolean;
};

export type ShortKept = { id: string; name: string; sets: number; fromSets: number };
export type ShortPlan = {
  fullMinutes: number;
  shortMinutes: number;
  kept: ShortKept[];
  dropped: string[];
  /** True when the whole workout already fits: nothing to cut. */
  fits: boolean;
};

export const SHORT_OPTIONS = [20, 30, 45] as const;
const WORK_SECONDS = 40;
const CHANGE_SECONDS = 60;
const SHORT_SETS = 2;

const workSeconds = (e: ShortEntry) => (isTimed(e.trackingMode) ? Math.max(10, e.repMax ?? 30) : WORK_SECONDS);

/** Consecutive entries joined by superset_next form one block. */
export function blocks(entries: ShortEntry[]): ShortEntry[][] {
  const out: ShortEntry[][] = [];
  let current: ShortEntry[] = [];
  for (const e of entries) {
    current.push(e);
    if (!e.supersetNext) {
      out.push(current);
      current = [];
    }
  }
  if (current.length) out.push(current);
  return out;
}

/** Seconds for one block at a given number of rounds (sets). */
export function blockSeconds(block: ShortEntry[], sets: number, defaultRest: number): number {
  const work = block.reduce((s, e) => s + workSeconds(e), 0);
  // In a superset the rest comes once per round, after the last exercise.
  const rest = block[block.length - 1].restSeconds ?? defaultRest;
  return sets * (work + rest) + CHANGE_SECONDS * block.length;
}

const roundsOf = (block: ShortEntry[]) => Math.max(...block.map((e) => e.targetSets));
const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

export function shortPlan(entries: ShortEntry[], minutes: number, defaultRest = 120): ShortPlan {
  const all = blocks(entries);
  const fullSeconds = all.reduce((s, b) => s + blockSeconds(b, roundsOf(b), defaultRest), 0);
  if (!all.length || fullSeconds <= minutes * 60) {
    return {
      fullMinutes: toMinutes(fullSeconds),
      shortMinutes: toMinutes(fullSeconds),
      kept: entries.map((e) => ({ id: e.id, name: e.name, sets: e.targetSets, fromSets: e.targetSets })),
      dropped: [],
      fits: true,
    };
  }
  const kept: ShortKept[] = [];
  const dropped: string[] = [];
  let used = 0;
  let stopped = false;
  all.forEach((block, i) => {
    const rounds = i === 0 ? roundsOf(block) : Math.min(SHORT_SETS, roundsOf(block));
    const cost = blockSeconds(block, rounds, defaultRest);
    if (!stopped && (i === 0 || used + cost <= minutes * 60)) {
      used += cost;
      for (const e of block) kept.push({ id: e.id, name: e.name, sets: Math.min(e.targetSets, rounds), fromSets: e.targetSets });
    } else {
      stopped = true;
      for (const e of block) dropped.push(e.name);
    }
  });
  return { fullMinutes: toMinutes(fullSeconds), shortMinutes: toMinutes(used), kept, dropped, fits: false };
}
