import type { MembershipState } from "./membership";

/**
 * Stripe Checkout only accepts a trial end at least 48 hours away. An hour's margin covers the
 * time between showing the page and the checkout call.
 */
const MIN_DEFER_MS = 49 * 3_600_000;

/** Days left in the trial when the Train screen starts nudging towards a plan (about day 12 of 14). */
export const TRIAL_NUDGE_DAYS = 3;

/** Money-back window, matching the terms ("within 14 days of your first payment"). */
export const REFUND_DAYS = 14;

/**
 * When someone subscribing on the website now would first be charged: at the end of their free
 * trial (ISO time) if it's far enough away, otherwise null, meaning straight away.
 */
export function deferredChargeAt(state: MembershipState, now: Date = new Date()): string | null {
  if (state.kind !== "trial") return null;
  return new Date(state.endsAt).getTime() - now.getTime() >= MIN_DEFER_MS ? state.endsAt : null;
}

/** The same, as the Unix time Stripe's subscription_data.trial_end takes. */
export function stripeTrialEnd(state: MembershipState, now: Date = new Date()): number | undefined {
  const at = deferredChargeAt(state, now);
  return at ? Math.floor(new Date(at).getTime() / 1000) : undefined;
}

/** Plan codes tracked on the paywall: which was picked, and which checkout was started. */
export type PaywallEvent = "paywall_trial" | "paywall_ended" | "paywall_app" | `plan_${"monthly" | "yearly"}` | `checkout_${"monthly" | "yearly"}` | `appstore_buy_${"monthly" | "yearly"}`;
