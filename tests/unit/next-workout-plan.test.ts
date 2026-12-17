import { describe, expect, it } from "vitest";
import { clockLabel, nextWorkoutNotification, planDays, planLabel, planMoment, upcomingPlan } from "@/lib/next-workout-plan";

// A Wednesday, 3pm local time.
const now = new Date(2026, 11, 16, 15, 0);

describe("next workout plan", () => {
  it("offers today, tomorrow and the next five days by name", () => {
    expect(planDays(now).map((d) => d.label)).toEqual(["Today", "Tomorrow", "Friday", "Saturday", "Sunday", "Monday", "Tuesday"]);
  });

  it("turns a day and time into a moment, and refuses one that has passed", () => {
    expect(planMoment(now, 0, "07:00")).toBeNull();
    expect(planMoment(now, 0, "17:30")).toEqual(new Date(2026, 11, 16, 17, 30));
    expect(planMoment(now, 1, "07:00")).toEqual(new Date(2026, 11, 17, 7, 0));
  });

  it("describes it the way people say it", () => {
    expect(planLabel(new Date(2026, 11, 16, 17, 30), now)).toBe("today at 5:30pm");
    expect(planLabel(new Date(2026, 11, 17, 7, 0), now)).toBe("tomorrow at 7am");
    expect(planLabel(new Date(2026, 11, 18, 12, 30), now)).toBe("Friday at 12:30pm");
    expect(clockLabel(new Date(2026, 11, 18, 0, 0))).toBe("12am");
  });

  it("only keeps a plan that is still ahead and within 8 days", () => {
    expect(upcomingPlan(null, now)).toBeNull();
    expect(upcomingPlan("nonsense", now)).toBeNull();
    expect(upcomingPlan(new Date(2026, 11, 16, 14, 0).toISOString(), now)).toBeNull();
    expect(upcomingPlan(new Date(2026, 11, 30).toISOString(), now)).toBeNull();
    expect(upcomingPlan(new Date(2026, 11, 17, 7, 0).toISOString(), now)).toEqual(new Date(2026, 11, 17, 7, 0));
  });

  it("names the waiting workout in the reminder", () => {
    const at = new Date(2026, 11, 17, 7, 0);
    expect(nextWorkoutNotification(at, "Full Body A").body).toContain("Full Body A is ready");
    expect(nextWorkoutNotification(at, null).body).toBe("Your workout is ready. Open Setmodo and tap Start.");
  });
});
