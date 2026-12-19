import { describe, expect, it } from "vitest";
import { defaultRange, rangeEditor, rangeKind } from "@/lib/exercises";
import { sessionsToCsv } from "@/lib/export";
import { formatClock, formatSet, formatTarget, repColumn, weightLabel } from "@/lib/format";
import { estimateActiveKcal, workoutWindow } from "@/lib/health";
import { topOfRangeLastTime, topOfRangeNow } from "@/lib/progression";
import { bestSet, metricsFor, progressSeries, type HistorySession } from "@/lib/progress";
import { compareWithPrevious, recordsFor } from "@/lib/records";
import { addSet, ensurePlannedSets, updateSet, validateCompletion } from "@/lib/session/doc";
import { isAddedWeight, isCardio, isTimed, isUnloaded, type PreviousSet, type SessionDoc, type SessionExercise } from "@/lib/types";
import { parseCardioAmount, parseClock } from "@/lib/validation";

const w = (seconds: number, amount: number | null = null): PreviousSet => ({ set_type: "working", weight_kg: amount, reps: seconds });

describe("cardio: time in the reps fields, calories or km in the weight field", () => {
  it("classifies the modes", () => {
    expect([isCardio("cardio_calories"), isCardio("cardio_distance"), isCardio("duration")]).toEqual([true, true, false]);
    // Reps hold seconds, there is an amount box, and it is never a load.
    expect([isTimed("cardio_calories"), isUnloaded("cardio_calories"), isAddedWeight("cardio_distance")]).toEqual([true, false, false]);
  });

  it("reads times as minutes, minutes:seconds or hours:minutes:seconds", () => {
    expect(parseClock("12")).toBe(720);
    expect(parseClock("12:30")).toBe(750);
    expect(parseClock("0:45")).toBe(45);
    expect(parseClock("12.30")).toBe(750);
    expect(parseClock("1:05:00")).toBe(3900);
    expect(parseClock("")).toBeNull();
    for (const bad of ["0", "12:75", "abc", "6:00:00", "1:2"]) expect(parseClock(bad)).toBeNaN();
    expect([formatClock(750), formatClock(45), formatClock(3900)]).toEqual(["12:30", "0:45", "1:05:00"]);
  });

  it("reads calories as whole numbers and distance in km", () => {
    expect(parseCardioAmount("142", "cal")).toBe(142);
    expect(parseCardioAmount("14.5", "cal")).toBeNaN();
    expect(parseCardioAmount("2,45", "km")).toBe(2.45);
    expect(parseCardioAmount("2.456", "km")).toBeNaN();
    expect(parseCardioAmount("", "km")).toBeNull();
  });

  it("shows sets as time and what the machine showed, never in pounds", () => {
    expect(formatSet("cardio_calories", 142, 750, "lb")).toBe("12:30 · 142 cal");
    expect(formatSet("cardio_distance", 2.5, 1200, "lb")).toBe("20:00 · 2.5 km");
    expect(formatSet("cardio_calories", null, 20)).toBe("0:20");
    expect([repColumn("cardio_calories"), weightLabel("cardio_calories", "lb"), weightLabel("cardio_distance")]).toEqual(["Time", "cal", "km"]);
    expect(formatTarget(1, 600, 1200, "cardio_calories")).toBe("1 × 10–20 min");
    expect(formatTarget(null, 1200, 1200, "cardio_distance")).toBe("20 min");
    expect(formatTarget(8, 20, 30, "cardio_calories")).toBe("8 × 0:20–0:30");
  });

  it("needs a time to confirm a set; the amount is optional", () => {
    const ex = { tracking_mode: "cardio_calories" } as SessionExercise;
    const set = (reps: number | null, weight: number | null = null) => ({ id: "s", position: 0, set_type: "working" as const, weight_kg: weight, reps, completed_at: null });
    expect(validateCompletion(ex, set(600))).toEqual({ weight: null });
    expect(validateCompletion(ex, set(600, 142))).toEqual({ weight: 142 });
    expect(validateCompletion(ex, set(null, 142))).toEqual({ error: "reps_required" });
  });

  it("never prefills or copies down calories, as they are results", () => {
    const entry: SessionExercise = {
      id: "e", exercise_id: "bike", template_exercise_id: null, position: 0, exercise_name: "Assault Bike", tracking_mode: "cardio_calories",
      target_sets: 2, rep_min: 20, rep_max: 20, rest_seconds: null, template_notes: null, notes: null, skipped: false, sets: [],
    };
    const doc = { id: "d", exercises: [entry] } as unknown as SessionDoc;
    let n = 0;
    const id = () => `s${n++}`;
    const previous = { bike: { exercise_id: "bike", session_id: "x", completed_at: "", template_name: "", split_name: null, sets: [w(20, 15), w(20, 14)] } };
    const planned = ensurePlannedSets(doc, previous, id);
    expect(planned.exercises[0].sets.map((s) => s.weight_kg)).toEqual([null, null]);
    const typed = updateSet(planned, "e", "s0", { weight_kg: 16 });
    expect(typed.exercises[0].sets.map((s) => s.weight_kg)).toEqual([16, null]);
    expect(addSet(typed, "e", "working", previous, id).exercises[0].sets.at(-1)?.weight_kg).toBeNull();
  });

  it("doesn't nudge to go heavier", () => {
    const plan = { targetSets: 1, repMin: 600, repMax: 1200 };
    expect(topOfRangeLastTime("cardio_calories", plan, [w(1200, 150)])).toBeNull();
    expect(topOfRangeNow("cardio_distance", plan, [{ ...w(1200, 3), completed_at: "x" }])).toBe(false);
  });

  it("records most calories, furthest and longest, and compares like for like", () => {
    const cur = { sessionId: "b", performedAt: "2026-12-20", sets: [w(600, 150)] };
    const hist = [{ sessionId: "a", performedAt: "2026-12-13", sets: [w(540, 130)] }, cur];
    expect(recordsFor("cardio_calories", cur, hist)).toEqual([
      { kind: "heaviest", label: "Most calories in a set", detail: "150 cal (previous best 130 cal)" },
      { kind: "most_reps", label: "Longest set", detail: "10:00 (previous best 9:00)" },
    ]);
    expect(compareWithPrevious("cardio_calories", cur.sets, hist[0].sets)).toBe("20 cal more in total");
    expect(compareWithPrevious("cardio_distance", [w(1500, 5)], [w(1500, 4.6)])).toBe("0.4 km further in total");
    // Without calories both times, compare the time.
    expect(compareWithPrevious("cardio_calories", [w(600)], [w(540, 130)])).toBe("1:00 longer in total");
  });

  it("charts calories or distance and total time, and picks the best set", () => {
    expect(metricsFor("cardio_calories").map((m) => [m.label, m.unit])).toEqual([["Calories", "cal"], ["Total time", "min"]]);
    expect(metricsFor("cardio_distance", "lb").map((m) => m.unit)).toEqual(["km", "min"]);
    const history: HistorySession[] = [
      { session_id: "a", completed_at: "2026-12-13", template_name: "Cardio", split_name: null, split_id: null, sets: [w(20, 15), w(20, 14), w(20)] },
      { session_id: "b", completed_at: "2026-12-14", template_name: "Cardio", split_name: null, split_id: null, sets: [w(600)] },
    ];
    expect(progressSeries(history, "cardio_calories", "heaviest", "lb")).toEqual([
      { sessionId: "a", date: "2026-12-13", workout: "Cardio", value: 29, detail: "1:00 over 3 working sets" },
    ]);
    expect(progressSeries(history, "cardio_calories", "reps").map((p) => p.value)).toEqual([1, 10]);
    expect(bestSet([w(1200, 100), w(600, 120)], "cardio_calories")).toEqual(w(600, 120));
  });

  it("uses the machine's calories for Apple Health, else estimates from the time", () => {
    const at = (min: number) => new Date(Date.parse("2026-11-18T17:00:00Z") + min * 60_000).toISOString();
    const ex = (mode: string, sets: [string, number | null, number][]) => ({ tracking_mode: mode, sets: sets.map(([t, wt, r]) => ({ completed_at: t, weight_kg: wt, reps: r })) });
    const win = { start: Date.parse("2026-11-18T17:00:00Z"), end: Date.parse("2026-11-18T18:00:00Z") };
    const bike = { exercises: [ex("cardio_calories", [[at(10), 150, 600]])] } as never;
    expect(estimateActiveKcal(bike, win, 80)).toBe(150);
    expect(estimateActiveKcal(bike, win, null)).toBe(150);
    const run = { exercises: [ex("cardio_distance", [[at(30), 5, 1800]])] } as never;
    expect(estimateActiveKcal(run, win, 80)).toBe(Math.round(6 * 80 * 0.5));
    // A 30-minute run ticked at 17:30 started at 17:00, so the workout window starts then (less the grace).
    const doc = { started_at: "2026-11-18T16:00:00Z", exercises: [ex("cardio_distance", [[at(30), 5, 1800]])] } as never;
    expect(workoutWindow(doc, new Date("2026-11-18T19:00:00Z"))?.start).toBe(Date.parse("2026-11-18T16:50:00Z"));
  });

  it("plans cardio in minutes", () => {
    expect(defaultRange("cardio_calories")).toEqual({ rep_min: 600, rep_max: 1200 });
    expect(defaultRange("duration")).toEqual({ rep_min: 10, rep_max: 20 });
    expect([rangeKind("cardio_distance"), rangeKind("added_weight_duration"), rangeKind("weight_reps")]).toEqual(["cardio", "hold", "reps"]);
    expect(rangeEditor("cardio_calories")).toMatchObject({ factor: 60, max: 60, unit: "min" });
  });

  it("exports time in seconds plus calories or km in their own columns", () => {
    const csv = sessionsToCsv(
      [{
        id: "s1", performed_at: "2026-12-19T09:00:00Z", workout: "Cardio", split: null, notes: null, backdated: false,
        exercises: [
          { exercise_id: "x1", skipped: false, notes: null, name: "Assault Bike", position: 0, tracking_mode: "cardio_calories", sets: [{ position: 0, set_type: "working", weight_kg: 150, reps: 600, completed_at: "x" }] },
          { exercise_id: "x2", skipped: false, notes: null, name: "Treadmill", position: 1, tracking_mode: "cardio_distance", sets: [{ position: 0, set_type: "working", weight_kg: 5, reps: 1800, completed_at: "x" }] },
        ],
      }],
      "Europe/London",
      "lb",
    );
    expect(csv.trim().split("\r\n").slice(1)).toEqual([
      "2026-12-19,09:00,Cardio,,Assault Bike,1,working,,,,no,s1,600,150,",
      "2026-12-19,09:00,Cardio,,Treadmill,1,working,,,,no,s1,1800,,5",
    ]);
  });
});
