import { describe, expect, it } from "vitest";
import { finishReminderAt, restAlertAt } from "@/lib/native-alerts";

describe("rest-over alert", () => {
  it("fires when the rest ends, and not at all without a rest or once the workout is closed", () => {
    const timer = { startedAt: 1_000_000, duration: 90 };
    expect(restAlertAt(timer, false)).toBe(1_090_000);
    expect(restAlertAt({ ...timer, duration: 105 }, false)).toBe(1_105_000);
    expect(restAlertAt(null, false)).toBeNull();
    expect(restAlertAt(timer, true)).toBeNull();
  });
});

describe("finish reminder", () => {
  it("is two hours after the last ticked set, and not at all with nothing ticked or once closed", () => {
    const exercises = [
      { sets: [{ completed_at: "2026-12-12T10:00:00Z" }, { completed_at: null }] },
      { sets: [{ completed_at: "2026-12-12T10:20:00Z" }] },
      { sets: [] },
    ];
    expect(finishReminderAt(exercises, false)).toBe(Date.parse("2026-12-12T12:20:00Z"));
    expect(finishReminderAt(exercises, true)).toBeNull();
    expect(finishReminderAt([{ sets: [{ completed_at: null }] }], false)).toBeNull();
  });
});
