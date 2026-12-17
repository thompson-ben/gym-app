import Link from "next/link";
import { REFUND_DAYS, deferredChargeAt } from "@/lib/billing/charge";
import type { MembershipState } from "@/lib/billing/membership";
import { YEARLY_PER_MONTH } from "@/lib/billing/plans";
import { formatDate } from "@/lib/format";
import { buttonClass, cx } from "../styles";

type Trial = Extract<MembershipState, { kind: "trial" }>;

/**
 * A gentle nudge towards a plan during the free trial: straight after the first workout
 * ("first"), and on Train in the last few days ("ending"). In the iOS app prices come from
 * the App Store and Apple charges on subscribing, so neither is quoted.
 */
export function TrialNudge({ state, when, native, timeZone, className }: { state: Trial; when: "first" | "ending"; native: boolean; timeZone: string; className?: string }) {
  const day = (iso: string) => formatDate(iso, timeZone, { weekday: "short", year: undefined });
  const deferTo = native ? null : deferredChargeAt(state);
  const left = state.daysLeft === 1 ? "Last day" : `${state.daysLeft} days left`;
  const title = when === "first" ? `Great start. ${state.daysLeft === 1 ? "It’s the last day" : `You’ve got ${state.daysLeft} days left`} of your free trial.` : `${left} of your free trial`;
  const body = native
    ? `Choose a plan any time before ${day(state.endsAt)} to keep logging new workouts. Your history stays either way.`
    : deferTo
      ? `Plans from ${YEARLY_PER_MONTH} a month. Subscribe now and you won’t be charged until ${day(deferTo)}, with a ${REFUND_DAYS}-day money-back guarantee.`
      : `Plans from ${YEARLY_PER_MONTH} a month, with a ${REFUND_DAYS}-day money-back guarantee. Choose one to keep logging after ${day(state.endsAt)}.`;
  return (
    <section
      aria-label="Your free trial"
      className={cx("rounded-3xl p-5", when === "ending" ? "border border-accent-text/40 bg-accent-soft" : "border border-line bg-surface", className)}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
      <Link href="/upgrade" className={buttonClass(when === "ending" ? "primary" : "secondary", "md", "mt-4")}>
        See plans
      </Link>
    </section>
  );
}
