import { isNativeAppUserAgent } from "@/lib/native";

/**
 * Waiting for an email confirmation (pure, unit-tested).
 *
 * In the iPhone app the confirmation link opens Safari, which signs in there, not in the app.
 * So while "Check your email" is showing, the form retries signing in with what was just typed,
 * and gets in as soon as the address is confirmed. Retries stay under the auth service's limit
 * of 30 sign-ins per 5 minutes per IP address (several people can share a gym's Wi-Fi).
 */

const MINUTE = 60_000;

/** How long to wait before the next automatic try, or null to stop trying on a timer. */
export function confirmRetryDelay(elapsedMs: number): number | null {
  if (elapsedMs < 10 * MINUTE) return 20_000;
  if (elapsedMs < 60 * MINUTE) return MINUTE;
  return null;
}

/** Tries prompted by returning to the app (or a tap) are at least this far apart. */
export const CONFIRM_MIN_GAP_MS = 5_000;

export type ConfirmAttempt = "signed_in" | "waiting" | "stop";

/**
 * What a sign-in try means: in, still waiting for the confirmation (or a passing error such as
 * a rate limit or no signal), or stop because the password is no longer right.
 */
export function confirmAttemptResult(error: { message?: string; code?: string } | null | undefined): ConfirmAttempt {
  if (!error) return "signed_in";
  if (error.code === "invalid_credentials" || error.message === "Invalid login credentials") return "stop";
  return "waiting";
}

/**
 * Whether a confirmation link opened outside the app, for an account made in the app, should
 * say "go back to the app" rather than carry on in the browser.
 */
export function backToAppAfterConfirm({
  type,
  signupPlatform,
  userAgent,
}: {
  type: string | null;
  signupPlatform: unknown;
  userAgent: string | null;
}): boolean {
  return (type === "email" || type === "signup") && signupPlatform === "ios_app" && !isNativeAppUserAgent(userAgent);
}
