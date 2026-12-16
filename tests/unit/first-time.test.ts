import { describe, expect, it } from "vitest";
import { startingHint } from "@/lib/first-time";

describe("first-time exercise hint", () => {
  it("suggests a starting weight from the top of the rep range", () => {
    expect(startingHint("weight_reps", 10)).toContain("about 10 times");
    expect(startingHint("weight_reps", null)).toContain("about 12 times");
  });
  it("talks about reps or seconds when there is no weight to pick", () => {
    expect(startingHint("bodyweight_reps", 12)).toContain("as many good reps");
    expect(startingHint("duration", null)).toContain("seconds");
  });
});
