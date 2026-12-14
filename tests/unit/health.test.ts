import { describe, expect, it } from "vitest";
import { healthWorkoutWindow } from "@/lib/health";

const set = (completed_at: string | null) => ({ completed_at }) as never;
const doc = (started_at: string, ticks: (string | null)[], is_backdated = false) =>
  ({ started_at, is_backdated, exercises: [{ sets: ticks.map(set) }] }) as never;

describe("Apple Health workout window", () => {
  const now = new Date("2026-11-18T06:40:00Z");

  it("runs from the start to now when finished straight after the last set", () => {
    const w = healthWorkoutWindow(doc("2026-11-18T05:55:00Z", ["2026-11-18T06:00:00Z", "2026-11-18T06:38:00Z"]), now);
    expect(w).toEqual({ start: Date.parse("2026-11-18T05:55:00Z"), end: now.getTime() });
  });

  it("starts at most 10 minutes before the first set", () => {
    const w = healthWorkoutWindow(doc("2026-11-18T05:35:00Z", ["2026-11-18T06:00:00Z", "2026-11-18T06:38:00Z"]), now);
    expect(w!.start).toBe(Date.parse("2026-11-18T05:50:00Z"));
  });

  it("ends 5 minutes after the last set when the workout was left open", () => {
    const w = healthWorkoutWindow(doc("2026-11-18T05:35:00Z", ["2026-11-18T06:10:00Z"]), new Date("2026-11-18T09:00:00Z"));
    expect(w!.end).toBe(Date.parse("2026-11-18T06:15:00Z"));
  });

  it("skips past workouts logged later and workouts with no ticked set", () => {
    expect(healthWorkoutWindow(doc("2026-11-10T05:35:00Z", ["2026-11-18T06:38:00Z"], true), now)).toBeNull();
    expect(healthWorkoutWindow(doc("2026-11-18T05:35:00Z", [null, null]), now)).toBeNull();
  });

  it("is at least a minute long", () => {
    const w = healthWorkoutWindow(doc("2026-11-18T06:39:50Z", ["2026-11-18T06:39:55Z"]), now);
    expect(w!.end - w!.start).toBe(60_000);
  });
});

describe("workout length", () => {
  it("ignores a long gap before the first set and a late Finish tap", async () => {
    const { workoutMinutes, workoutWindow } = await import("@/lib/health");
    // Started at 17:00 in the car park, first set 17:20, last set 18:05, Finish tapped at 18:44.
    const d = { ...(doc("2026-11-18T17:00:00Z", ["2026-11-18T17:20:00Z", "2026-11-18T18:05:00Z"]) as object), completed_at: "2026-11-18T18:44:00Z", is_backdated: false } as never;
    expect(workoutWindow(d, new Date("2026-11-18T18:44:00Z"))).toEqual({ start: Date.parse("2026-11-18T17:10:00Z"), end: Date.parse("2026-11-18T18:10:00Z") });
    expect(workoutMinutes(d)).toBe(60);
    expect(workoutMinutes({ ...(d as object), is_backdated: true } as never)).toBeNull();
  });
});

describe("estimated calories for Apple Health", () => {
  const ex = (mode: string, sets: [string, number | null, number][]) => ({ tracking_mode: mode, sets: sets.map(([t, w, r]) => ({ completed_at: t, weight_kg: w, reps: r })) });
  const at = (min: number) => new Date(Date.parse("2026-11-18T17:00:00Z") + min * 60_000).toISOString();
  const win = { start: Date.parse("2026-11-18T17:00:00Z"), end: Date.parse("2026-11-18T19:00:00Z") };

  it("counts the time of each set (up to 4 minutes) and the weight moved, not breaks", async () => {
    const { estimateActiveKcal } = await import("@/lib/health");
    // 15 sets of 50 kg × 8, 3 minutes apart, at 80 kg body weight: 45 minutes ≈ 210 kcal + ≈ 28 kcal of lifting.
    const steady = { exercises: [ex("weight_reps", Array.from({ length: 15 }, (_, i) => [at(3 + i * 3), 50, 8] as [string, number, number]))] } as never;
    expect(estimateActiveKcal(steady, win, 80)).toBe(238);
    // The same sets with a 10-minute break in the middle: the break counts 4 minutes, not 10.
    const withBreak = { exercises: [ex("weight_reps", Array.from({ length: 15 }, (_, i) => [at(3 + i * 3 + (i >= 8 ? 7 : 0)), 50, 8] as [string, number, number]))] } as never;
    expect(estimateActiveKcal(withBreak, win, 80)).toBe(238 + 5);
    // Heavier sets burn more.
    const heavy = { exercises: [ex("weight_reps", Array.from({ length: 15 }, (_, i) => [at(3 + i * 3), 100, 8] as [string, number, number]))] } as never;
    expect(estimateActiveKcal(heavy, win, 80)).toBeGreaterThan(estimateActiveKcal(steady, win, 80) + 20);
  });

  it("counts body weight for bodyweight moves, only time for timed holds, and 0 without a body weight or sets", async () => {
    const { estimateActiveKcal } = await import("@/lib/health");
    const pullups = { exercises: [ex("bodyweight_reps", [[at(3), null, 10]])] } as never;
    const plank = { exercises: [ex("duration", [[at(3), null, 60]])] } as never;
    expect(estimateActiveKcal(pullups, win, 80)).toBe(Math.round(3.5 * 80 * (3 / 60) + (0.7 * 80 * 10 * 9.81 * 0.5) / 0.25 / 4184));
    expect(estimateActiveKcal(plank, win, 80)).toBe(Math.round(3.5 * 80 * (3 / 60)));
    expect(estimateActiveKcal(pullups, win, null)).toBe(0);
    expect(estimateActiveKcal(pullups, win, 12)).toBe(0);
    expect(estimateActiveKcal({ exercises: [ex("weight_reps", [])] } as never, win, 80)).toBe(0);
  });
});
