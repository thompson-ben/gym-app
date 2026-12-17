import { describe, expect, it } from "vitest";
import { deferredChargeAt, stripeTrialEnd } from "@/lib/billing/charge";
import { membershipState } from "@/lib/billing/membership";

const now = new Date("2026-12-17T12:00:00Z");
const trial = (endsAt: string) => membershipState({ status: "trial", trial_ends_at: endsAt }, now);

describe("when a website subscriber is first charged", () => {
  it("waits until the trial ends when that's more than 49 hours away", () => {
    expect(deferredChargeAt(trial("2026-12-27T12:00:00Z"), now)).toBe("2026-12-27T12:00:00Z");
    expect(deferredChargeAt(trial("2026-12-19T13:00:00Z"), now)).toBe("2026-12-19T13:00:00Z");
    expect(stripeTrialEnd(trial("2026-12-27T12:00:00Z"), now)).toBe(Date.parse("2026-12-27T12:00:00Z") / 1000);
  });

  it("charges straight away near the end of the trial, after it, or without one", () => {
    expect(deferredChargeAt(trial("2026-12-19T12:59:00Z"), now)).toBeNull();
    expect(deferredChargeAt(trial("2026-12-17T11:00:00Z"), now)).toBeNull();
    expect(deferredChargeAt({ kind: "lapsed" }, now)).toBeNull();
    expect(deferredChargeAt({ kind: "free" }, now)).toBeNull();
    expect(stripeTrialEnd(trial("2026-12-18T12:00:00Z"), now)).toBeUndefined();
  });
});
