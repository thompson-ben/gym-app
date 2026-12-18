import { describe, expect, it } from "vitest";
import { blockSeconds, blocks, shortPlan, type ShortEntry } from "@/lib/short-workout";

const e = (id: string, o: Partial<ShortEntry> = {}): ShortEntry => ({
  id, name: id, trackingMode: "weight_reps", targetSets: 3, repMax: 10, restSeconds: 120, supersetNext: false, ...o,
});

// Five exercises × 3 sets × (40 s + 120 s) + 5 × 60 s = 45 minutes.
const push = [e("Bench"), e("Overhead press"), e("Incline DB press"), e("Lateral raise"), e("Triceps pushdown")];

describe("shortPlan", () => {
  it("estimates the full workout", () => {
    expect(shortPlan(push, 60)).toMatchObject({ fullMinutes: 45, fits: true, dropped: [] });
  });

  it("keeps the first lift in full, cuts the next to 2 sets and drops the rest", () => {
    const p = shortPlan(push, 20);
    expect(p.fits).toBe(false);
    // Bench 3 × 160 + 60 = 540 s; each 2-set lift 2 × 160 + 60 = 380 s. 20 min = 1200 s.
    expect(p.kept).toEqual([
      { id: "Bench", name: "Bench", sets: 3, fromSets: 3 },
      { id: "Overhead press", name: "Overhead press", sets: 2, fromSets: 3 },
    ]);
    expect(p.dropped).toEqual(["Incline DB press", "Lateral raise", "Triceps pushdown"]);
    expect(p.shortMinutes).toBe(15);
  });

  it("30 minutes keeps more, in order, and never skips ahead", () => {
    const p = shortPlan(push, 30);
    expect(p.kept.map((k) => k.id)).toEqual(["Bench", "Overhead press", "Incline DB press", "Lateral raise"]);
    expect(p.dropped).toEqual(["Triceps pushdown"]);
    expect(p.shortMinutes).toBeLessThanOrEqual(30);
  });

  it("always keeps the first exercise, even if it alone runs over", () => {
    const p = shortPlan([e("Squat", { targetSets: 6, restSeconds: 240 }), e("Leg curl")], 20);
    expect(p.kept).toEqual([{ id: "Squat", name: "Squat", sets: 6, fromSets: 6 }]);
    expect(p.dropped).toEqual(["Leg curl"]);
  });

  it("keeps supersets together", () => {
    const list = [e("Bench"), e("Curl", { supersetNext: true }), e("Pushdown"), e("Fly")];
    expect(blocks(list).map((b) => b.map((x) => x.id))).toEqual([["Bench"], ["Curl", "Pushdown"], ["Fly"]]);
    const p = shortPlan(list, 20);
    expect(p.kept.map((k) => [k.id, k.sets])).toEqual([["Bench", 3], ["Curl", 2], ["Pushdown", 2]]);
    expect(p.dropped).toEqual(["Fly"]);
  });

  it("uses the hold time for timed exercises and the default rest when none is set", () => {
    expect(blockSeconds([e("Plank", { trackingMode: "duration", repMax: 60, restSeconds: null })], 2, 90)).toBe(2 * (60 + 90) + 60);
  });

  it("never adds sets to an exercise planned with fewer than 2", () => {
    const p = shortPlan([e("Deadlift", { targetSets: 1 }), e("Row", { targetSets: 1 }), ...push], 10);
    expect(p.kept.find((k) => k.id === "Row")?.sets ?? 1).toBe(1);
  });
});
