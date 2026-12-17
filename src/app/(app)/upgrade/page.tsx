import type { Metadata } from "next";
import Link from "next/link";
import { AppStorePlanPicker } from "@/components/billing/AppStorePlanPicker";
import { ManageSubscription } from "@/components/billing/ManageSubscription";
import { PaywallView } from "@/components/billing/PaywallView";
import { PlanPicker } from "@/components/billing/PlanPicker";
import { IconCheck } from "@/components/icons";
import { buttonClass } from "@/components/styles";
import { SurveyCard } from "@/components/SurveyCard";
import { PageHeader } from "@/components/ui";
import { deferredChargeAt } from "@/lib/billing/charge";
import { MEMBERSHIP_COLUMNS, membershipState, type MembershipRow } from "@/lib/billing/membership";
import { isPlanId } from "@/lib/billing/plans";
import { paymentsConfigured } from "@/lib/billing/server";
import { formatDate } from "@/lib/format";
import { isNativeRequest } from "@/lib/native-server";
import { surveyFor } from "@/lib/surveys";
import { requireUser, viewerTimeZone } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a plan" };

const INCLUDED = [
  "Unlimited splits, workouts and history",
  "Targets that tell you when to add weight",
  "Records and progress charts for every lift",
  "Group workouts with friends",
  "Offline logging, kg or lb, export any time",
];

export default async function UpgradePage({ searchParams }: { searchParams: Promise<{ plan?: string; reason?: string }> }) {
  const { plan, reason } = await searchParams;
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("memberships").select(MEMBERSHIP_COLUMNS).maybeSingle();
  const state = membershipState(data as MembershipRow);
  const source = (data as MembershipRow)?.billing_source ?? null;
  // In the iOS app plans are bought with Apple (App Store rules); on the website, with Stripe.
  const native = await isNativeRequest();
  const timeZone = await viewerTimeZone();

  if (state.kind === "free" || state.kind === "paid") {
    return (
      <>
        <PageHeader title="Your membership" back={{ href: "/profile", label: "Profile" }} />
        <div className="rounded-3xl border border-line bg-surface p-5">
          <p className="font-semibold">{state.kind === "free" ? (state.early ? "You’re on early access." : "You have free access.") : "You’re a member. Thank you!"}</p>
          <p className="mt-1 text-sm text-muted">{state.kind === "free"
              ? state.early
                ? "Setmodo is free for you for now. When paid membership launches you’ll get a 14-day free trial first."
                : "There’s nothing to pay. Enjoy Setmodo."
              : source === "apple"
                ? "Change plan or cancel in your App Store account."
                : native
                  ? "Thanks for supporting Setmodo."
                  : "Change plan, update your card or cancel from Stripe’s billing page."}</p>
          {state.kind === "paid" ? <div className="mt-4"><ManageSubscription source={source} native={native} /></div> : <Link href="/train" className={buttonClass("primary", "md", "mt-4")}>Go to Train</Link>}
        </div>
      </>
    );
  }

  const ended = state.kind !== "trial" || reason === "trial_ended";
  const day = (iso: string) => formatDate(iso, timeZone, { weekday: "short" });
  // On the website, subscribing mid-trial saves the card and charges when the trial ends.
  const deferTo = native ? null : deferredChargeAt(state);
  const chargeNote = deferTo ? `You won’t be charged until ${day(deferTo)}, when your free trial ends.` : "You’ll be charged today.";
  // A trial that ended unpaid: ask once what stopped them (migration 19).
  const survey =
    state.kind === "trial_ended"
      ? await supabase.rpc("my_survey_prompts").then(({ data, error }) => (error ? null : surveyFor("ended", (data as string[] | null) ?? [])))
      : null;
  return (
    <>
      <PageHeader
        eyebrow={state.kind === "trial" ? `${state.daysLeft === 1 ? "Last day" : `${state.daysLeft} days left`} of your free trial` : "Membership"}
        title={ended ? "Keep training with Setmodo" : "Choose your plan"}
        back={{ href: "/train", label: "Train" }}
      />
      <PaywallView code={native ? "paywall_app" : ended ? "paywall_ended" : "paywall_trial"} />
      {ended ? (
        <p className="-mt-2 mb-5 text-muted">Your trial has ended. Everything you’ve logged is safe; choose a plan to keep logging new workouts.</p>
      ) : deferTo ? (
        <p className="-mt-2 mb-5 text-muted">Pick a plan now and keep going without a break. You keep the rest of your free trial.</p>
      ) : state.kind === "trial" && native ? (
        <p className="-mt-2 mb-5 text-muted">
          No rush: your free trial runs until {day(state.endsAt)}. Subscribing in the app starts your paid plan straight away.
        </p>
      ) : (
        <p className="-mt-2 mb-5 text-muted">Pick a plan now and keep going without a break when your trial ends.</p>
      )}
      {native ? (
        <AppStorePlanPicker userId={userId} initial={isPlanId(plan) ? plan : "yearly"} />
      ) : (
        <PlanPicker initial={isPlanId(plan) ? plan : "yearly"} available={paymentsConfigured()} chargeNote={chargeNote} deferred={Boolean(deferTo)} />
      )}
      <ul className="mt-8 space-y-2.5">
        {INCLUDED.map((x) => (
          <li key={x} className="flex gap-3">
            <IconCheck size={18} className="mt-0.5 shrink-0 text-accent-text" />
            <span className="text-fg/90">{x}</span>
          </li>
        ))}
      </ul>
      {survey ? <SurveyCard question={survey} className="mt-8" /> : null}
      {native ? null : (
        <p className="mt-8 mb-4 text-sm text-faint">
          Subscriptions renew automatically until cancelled. Cancel any time from Profile; you keep access until the end of the period you’ve paid for.
          See the <Link href="/terms" className="underline underline-offset-4">terms</Link>.
        </p>
      )}
    </>
  );
}
