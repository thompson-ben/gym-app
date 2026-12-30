import { describe, expect, it } from "vitest";
import { FIRST_ASK_AT, MIN_DAYS_BETWEEN, MORE_WORKOUTS, readLastAsk, shouldAskForReview } from "@/lib/native-review";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 30);

describe("App Store rating prompt", () => {
  it("waits until the 5th finished workout", () => {
    expect(shouldAskForReview(1, null, now)).toBe(false);
    expect(shouldAskForReview(FIRST_ASK_AT - 1, null, now)).toBe(false);
    expect(shouldAskForReview(FIRST_ASK_AT, null, now)).toBe(true);
    expect(shouldAskForReview(12, null, now)).toBe(true);
  });

  it("asks again only after many more workouts and a long gap", () => {
    const last = { at: now - 10 * DAY, count: 5 };
    expect(shouldAskForReview(6, last, now)).toBe(false);
    expect(shouldAskForReview(5 + MORE_WORKOUTS, last, now)).toBe(false);
    const old = { at: now - MIN_DAYS_BETWEEN * DAY, count: 5 };
    expect(shouldAskForReview(5 + MORE_WORKOUTS - 1, old, now)).toBe(false);
    expect(shouldAskForReview(5 + MORE_WORKOUTS, old, now)).toBe(true);
  });

  it("ignores a bad count", () => {
    expect(shouldAskForReview(Number.NaN, null, now)).toBe(false);
  });

  it("reads the last ask, ignoring damaged values", () => {
    const store = (v: string | null) => ({ getItem: () => v });
    expect(readLastAsk(store(null))).toBeNull();
    expect(readLastAsk(store("{bad"))).toBeNull();
    expect(readLastAsk(store('{"at":"x","count":5}'))).toBeNull();
    expect(readLastAsk(store('{"at":1,"count":5}'))).toEqual({ at: 1, count: 5 });
  });
});
