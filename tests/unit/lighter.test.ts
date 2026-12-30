import { describe, expect, it } from "vitest";
import { canBeLighter, looksLighter, topWorkingWeight } from "@/lib/lighter";
import { setLighterOnPurpose } from "@/lib/session/doc";
import type { SessionDoc } from "@/lib/types";

const done = (weight_kg: number | null, set_type = "working") => ({ set_type, weight_kg, completed_at: "2026-12-30T08:00:00Z" });
const open = (weight_kg: number | null) => ({ set_type: "working", weight_kg, completed_at: null });
const prev = (weight_kg: number | null, set_type: "working" | "warmup" = "working") => ({ set_type, weight_kg });

describe("lighter on purpose", () => {
  it("only applies to loaded exercises", () => {
    expect(canBeLighter("weight_reps")).toBe(true);
    expect(canBeLighter("added_weight_reps")).toBe(true);
    expect(canBeLighter("bodyweight_reps")).toBe(false);
    expect(canBeLighter("duration")).toBe(false);
    expect(canBeLighter("cardio_calories")).toBe(false);
  });

  it("takes the heaviest confirmed working set, ignoring warm-ups and unconfirmed sets", () => {
    expect(topWorkingWeight([done(20, "warmup"), done(12.5), done(14), open(30)])).toBe(14);
    expect(topWorkingWeight([prev(12.5), prev(15)])).toBe(15);
    expect(topWorkingWeight([open(12)])).toBeNull();
    expect(topWorkingWeight(undefined)).toBeNull();
  });

  it("suggests it when today's working sets are all lighter than last time", () => {
    expect(looksLighter("weight_reps", [done(10), done(10)], [prev(12.5), prev(12.5)])).toBe(true);
    expect(looksLighter("weight_reps", [done(10), done(12.5)], [prev(12.5)])).toBe(false);
    expect(looksLighter("weight_reps", [done(15)], [prev(12.5)])).toBe(false);
  });

  it("doesn't suggest it before a set is confirmed, without history, or for bodyweight", () => {
    expect(looksLighter("weight_reps", [open(10)], [prev(12.5)])).toBe(false);
    expect(looksLighter("weight_reps", [done(10)], undefined)).toBe(false);
    expect(looksLighter("weight_reps", [done(10)], [prev(30, "warmup")])).toBe(false);
    expect(looksLighter("bodyweight_reps", [done(0)], [prev(0)])).toBe(false);
  });

  it("flags one exercise in the workout", () => {
    const doc = { exercises: [{ id: "a", lighter_on_purpose: false }, { id: "b" }] } as unknown as SessionDoc;
    const next = setLighterOnPurpose(doc, "a", true);
    expect(next.exercises[0].lighter_on_purpose).toBe(true);
    expect(next.exercises[1].lighter_on_purpose).toBeUndefined();
    expect(setLighterOnPurpose(next, "a", false).exercises[0].lighter_on_purpose).toBe(false);
  });
});
