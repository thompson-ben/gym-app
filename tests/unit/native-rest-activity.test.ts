import { describe, expect, it } from "vitest";
import { nextSetLabel, restActivityState } from "@/lib/native-rest-activity";
import type { SessionExercise, SessionSet } from "@/lib/types";

const set = (position: number, done: boolean, set_type: SessionSet["set_type"] = "working"): SessionSet => ({
  id: `s${position}`,
  position,
  set_type,
  weight_kg: 60,
  reps: 8,
  completed_at: done ? "2026-12-21T10:00:00Z" : null,
});
const exercise = (exercise_name: string, sets: SessionSet[], skipped = false) => ({ exercise_name, sets, skipped }) as unknown as SessionExercise;

describe("lock-screen rest countdown", () => {
  const doc = { template_name: "Push", exercises: [exercise("Bench Press", [set(1, true), set(2, true), set(3, false)])] };

  it("counts down to the end of the rest and names the next set", () => {
    expect(restActivityState({ startedAt: 1_000_000, duration: 90 }, false, doc)).toEqual({
      startedAt: 1_000_000,
      endsAt: 1_090_000,
      workoutName: "Push",
      next: "Bench Press · set 3",
    });
  });

  it("shows nothing without a rest or once the workout is closed", () => {
    expect(restActivityState(null, false, doc)).toBeNull();
    expect(restActivityState({ startedAt: 1_000_000, duration: 90 }, true, doc)).toBeNull();
  });

  it("skips finished and skipped exercises, and numbers warm-ups separately", () => {
    expect(
      nextSetLabel({
        exercises: [
          exercise("Bench Press", [set(1, true), set(2, true)]),
          exercise("Dips", [set(1, false)], true),
          exercise("Shoulder Press", [set(1, true, "warmup"), set(2, false, "warmup"), set(3, false)]),
        ],
      }),
    ).toBe("Shoulder Press · warm-up set 2");
    expect(nextSetLabel({ exercises: [exercise("Bench Press", [set(1, true)])] })).toBe("Last set done");
  });
});
