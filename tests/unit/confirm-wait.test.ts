import { describe, expect, it } from "vitest";
import { CONFIRM_MIN_GAP_MS, backToAppAfterConfirm, confirmAttemptResult, confirmRetryDelay } from "@/lib/confirm-wait";

const APP_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NotchLiftApp/1";
const SAFARI_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

describe("confirmRetryDelay", () => {
  it("tries every 20 s for 10 minutes, then every minute, then stops after an hour", () => {
    expect(confirmRetryDelay(0)).toBe(20_000);
    expect(confirmRetryDelay(9 * 60_000)).toBe(20_000);
    expect(confirmRetryDelay(10 * 60_000)).toBe(60_000);
    expect(confirmRetryDelay(59 * 60_000)).toBe(60_000);
    expect(confirmRetryDelay(60 * 60_000)).toBeNull();
  });

  it("stays well under the auth service's 30 sign-ins per 5 minutes on the timer, with returns at least 5 s apart", () => {
    expect((5 * 60_000) / 20_000).toBeLessThanOrEqual(15);
    expect(CONFIRM_MIN_GAP_MS).toBeGreaterThanOrEqual(5_000);
  });
});

describe("confirmAttemptResult", () => {
  it("signs in once there's no error", () => {
    expect(confirmAttemptResult(null)).toBe("signed_in");
    expect(confirmAttemptResult(undefined)).toBe("signed_in");
  });

  it("keeps waiting while the email isn't confirmed, or after a passing error", () => {
    expect(confirmAttemptResult({ message: "Email not confirmed", code: "email_not_confirmed" })).toBe("waiting");
    expect(confirmAttemptResult({ message: "Email not confirmed" })).toBe("waiting");
    expect(confirmAttemptResult({ message: "Request rate limit reached", code: "over_request_rate_limit" })).toBe("waiting");
    expect(confirmAttemptResult({ message: "Failed to fetch" })).toBe("waiting");
  });

  it("stops if the password no longer works (never retries a wrong password)", () => {
    expect(confirmAttemptResult({ message: "Invalid login credentials", code: "invalid_credentials" })).toBe("stop");
    expect(confirmAttemptResult({ message: "Invalid login credentials" })).toBe("stop");
  });
});

describe("backToAppAfterConfirm", () => {
  it("sends app sign-ups whose link opened in Safari back to the app", () => {
    expect(backToAppAfterConfirm({ type: "email", signupPlatform: "ios_app", userAgent: SAFARI_UA })).toBe(true);
    expect(backToAppAfterConfirm({ type: "signup", signupPlatform: "ios_app", userAgent: SAFARI_UA })).toBe(true);
  });

  it("carries on as before for web sign-ups, links opened inside the app, and other link types", () => {
    expect(backToAppAfterConfirm({ type: "email", signupPlatform: "web", userAgent: SAFARI_UA })).toBe(false);
    expect(backToAppAfterConfirm({ type: "email", signupPlatform: undefined, userAgent: SAFARI_UA })).toBe(false);
    expect(backToAppAfterConfirm({ type: "email", signupPlatform: "ios_app", userAgent: APP_UA })).toBe(false);
    expect(backToAppAfterConfirm({ type: "email_change", signupPlatform: "ios_app", userAgent: SAFARI_UA })).toBe(false);
    expect(backToAppAfterConfirm({ type: "email", signupPlatform: "ios_app", userAgent: null })).toBe(true);
  });
});
