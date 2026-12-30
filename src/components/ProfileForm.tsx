"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { membershipState, type MembershipRow } from "@/lib/billing/membership";
import type { ReferralStatus } from "@/lib/referral";
import { PLANS } from "@/lib/billing/plans";
import { formatDate, formatDuration } from "@/lib/format";
import { clearUser, hasUnsyncedChanges, listRecords } from "@/lib/session/store";
import { appleAuthorizationCode } from "@/lib/native-apple";
import { isNativeApp } from "@/lib/native";
import { isAppleRelayEmail } from "@/lib/auth-providers";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { isWeightUnit, type WeightUnit } from "@/lib/units";
import { ExportLink } from "./ExportLink";
import { ImportHistoryRow, NotesImportRow } from "./ImportHistory";
import { APPLE_SUBSCRIPTIONS_URL, ManageSubscription } from "./billing/ManageSubscription";
import { InviteCard } from "./billing/InviteCard";
import { FeedbackRow } from "./FeedbackButton";
import { IconChevronRight } from "./icons";
import { InstallRow } from "./InstallPrompt";
import { ShowTipsAgainRow } from "./PageTip";
import { ReminderNotificationsRow, TrainingDaysRow } from "./TrainingDays";
import { AppleHealthRow } from "./AppleHealthRow";
import { Button, ErrorNote, Field, Input, SectionTitle, Sheet, Toggle, cx, inputClass } from "./ui";

type Profile = { display_name: string | null; default_rest_seconds: number; auto_start_rest: boolean; weight_unit: string; reminder_emails?: boolean };
type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string; retry: () => void };

/**
 * Preferences save as soon as they change, each with its own visible status, so nothing
 * depends on finding a Save button (which the bottom navigation used to cover) and a failed
 * save is never silent.
 */
type Membership = MembershipRow;

const MEMBERSHIP_LABEL: Record<NonNullable<Membership>["status"], string> = {
  founder: "Founding member",
  trial: "Free trial",
  paid: "Member",
  lapsed: "Membership ended",
};

export function ProfileForm({
  userId,
  email,
  profile,
  membership,
  referral = null,
  isAdmin = false,
  reminderEmails = null,
  trainingDays,
  support,
  native = false,
}: {
  userId: string;
  email: string | null;
  profile: Profile;
  membership: Membership;
  referral?: ReferralStatus | null;
  isAdmin?: boolean;
  /** Null until migration 25: the switch is hidden. */
  reminderEmails?: boolean | null;
  /** Undefined until migration 26: the row is hidden. Null: not chosen yet. */
  trainingDays?: number[] | null;
  /** Undefined until migration 30: Help & support links to email instead. */
  support?: { unread: number; adminOpen: number | null };
  /** Running in the iOS app (from the request, so server and browser render the same). */
  native?: boolean;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [savedName, setSavedName] = useState(profile.display_name ?? "");
  const [rest, setRest] = useState(profile.default_rest_seconds);
  const [autoRest, setAutoRest] = useState(profile.auto_start_rest);
  const [reminders, setReminders] = useState(reminderEmails ?? true);
  const [unit, setUnit] = useState<WeightUnit>(isWeightUnit(profile.weight_unit) ? profile.weight_unit : "kg");
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteAccount() {
    if (deleteText.trim().toUpperCase() !== "DELETE") return setDeleteError("Type DELETE to confirm.");
    setDeleteBusy(true);
    setDeleteError(null);
    const supabase = supabaseBrowser();
    // An account made with Sign in with Apple is also disconnected from Apple (App Store rules).
    // Apple's sheet confirms it; if that fails for another reason the account is still deleted.
    if (isNativeApp()) {
      const { data } = await supabase.auth.getUser();
      if (data.user?.identities?.some((i) => i.provider === "apple")) {
        const code = await appleAuthorizationCode();
        if (code === "cancelled") {
          setDeleteBusy(false);
          return setDeleteError("Confirm with Apple to delete your account. Nothing was deleted.");
        }
        if (code) {
          await fetch("/api/account/apple-revoke", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => undefined);
        }
      }
    }
    // Stop a website (Stripe) subscription first, so nobody is charged for an account that no
    // longer exists. Only Apple can cancel an App Store one; the sheet says so.
    if (membership?.status === "paid" && membership.billing_source !== "apple") {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      if (!res.ok) {
        setDeleteBusy(false);
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        return setDeleteError(json.error ?? "Couldn’t cancel your subscription. Nothing was deleted; please try again.");
      }
    }
    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      setDeleteBusy(false);
      return setDeleteError(friendlyError(error, "Your account could not be deleted. Nothing was removed; please try again."));
    }
    // The account no longer exists: drop the local session and any workout data on this device.
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    clearUser(window.localStorage, userId);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/sign-in?deleted=1");
  }

  async function save(field: string, patch: Partial<Profile>, revert: () => void) {
    setStatus((s) => ({ ...s, [field]: { kind: "saving" } }));
    const { error } = await supabaseBrowser().from("profiles").upsert({ id: userId, ...patch }, { onConflict: "id" });
    if (error) {
      revert();
      setStatus((s) => ({ ...s, [field]: { kind: "error", message: friendlyError(error, "Not saved."), retry: () => void save(field, patch, revert) } }));
      return false;
    }
    setStatus((s) => ({ ...s, [field]: { kind: "saved" } }));
    router.refresh();
    return true;
  }

  async function saveName(e?: React.FormEvent) {
    e?.preventDefault();
    const next = displayName.trim();
    if (next === savedName) return;
    const before = savedName;
    if (await save("name", { display_name: next || null }, () => setDisplayName(before))) setSavedName(next);
  }

  async function signOut(force = false) {
    const unsynced = listRecords(window.localStorage, userId).filter(hasUnsyncedChanges);
    if (unsynced.length && !force) return setConfirmSignOut(true);
    setBusy(true);
    await supabaseBrowser().auth.signOut();
    // Local workout data is removed so the next person on this device cannot see it.
    clearUser(window.localStorage, userId);
    // A full page load drops all in-memory state of the previous account.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/sign-in");
  }

  const appleRelay = isAppleRelayEmail(email);
  const initial = (savedName || (appleRelay ? "" : email) || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="space-y-8">
      <section aria-label="Account" className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xl font-semibold">
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{savedName || "No display name"}</p>
          <p className="truncate text-sm text-muted">{appleRelay ? "Signed in with Apple" : email}</p>
          {membership ? (
            <p className="mt-1 inline-flex rounded-full border border-accent-text/40 px-2 py-0.5 text-xs font-medium text-accent-text">
              {MEMBERSHIP_LABEL[membership.status]}
            </p>
          ) : null}
        </div>
      </section>

      <section>
        <SectionTitle>Workout preferences</SectionTitle>
        <div className="divide-y divide-line rounded-3xl border border-line bg-surface">
          {native ? <AppleHealthRow unit={unit} /> : null}
          <form onSubmit={saveName} className="px-4 py-3">
            <label htmlFor="display-name" className="block text-sm font-medium text-muted">Display name (optional)</label>
            <div className="mt-1.5 flex gap-2">
              <Input
                id="display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                onBlur={() => void saveName()}
                maxLength={60}
                placeholder="Your name"
                aria-describedby="display-name-status"
              />
              {displayName.trim() !== savedName ? <Button type="submit" variant="secondary">Save</Button> : null}
            </div>
            <StatusLine id="display-name-status" status={status.name} hint="Only you see this. Setmodo has no public profiles." />
          </form>
          <div className="px-4 py-3">
            <label htmlFor="default-rest" className="block text-sm font-medium text-muted">Default rest</label>
            <select
              id="default-rest"
              aria-describedby="rest-status"
              className={cx(inputClass, "mt-1.5")}
              value={rest}
              onChange={(e) => {
                const before = rest;
                const next = Number(e.target.value);
                setRest(next);
                void save("rest", { default_rest_seconds: next }, () => setRest(before));
              }}
            >
              {[45, 60, 90, 120, 150, 180, 240, 300].map((s) => <option key={s} value={s}>{formatDuration(s)}</option>)}
            </select>
            <StatusLine id="rest-status" status={status.rest} hint="Used when an exercise has no rest target." />
          </div>
          <div className="px-4 py-2">
            <Toggle
              label="Auto-start rest timer"
              description="Starts the rest timer when you confirm a set."
              checked={autoRest}
              onChange={(v) => {
                setAutoRest(v);
                void save("auto", { auto_start_rest: v }, () => setAutoRest(!v));
              }}
            />
            <StatusLine status={status.auto} />
          </div>
          <div className="px-4 py-3">
            <p id="weight-unit-label" className="text-sm font-medium text-muted">Weight unit</p>
            <div role="radiogroup" aria-labelledby="weight-unit-label" className="mt-1.5 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
              {(["kg", "lb"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unit === u}
                  onClick={() => {
                    if (u === unit) return;
                    const before = unit;
                    setUnit(u);
                    void save("unit", { weight_unit: u }, () => setUnit(before));
                  }}
                  className={cx(
                    "h-11 rounded-xl text-sm font-medium transition-colors",
                    unit === u ? "bg-accent text-accent-ink" : "text-muted hover:text-fg",
                  )}
                >
                  {u === "kg" ? "Kilograms (kg)" : "Pounds (lb)"}
                </button>
              ))}
            </div>
            <StatusLine status={status.unit} hint="For entering and showing weights. Switching converts everything you have logged; nothing is lost." />
          </div>
        </div>
      </section>

      {membership ? <MembershipSection membership={membership} referral={referral} native={native} /> : null}

      <section>
        <SectionTitle>Account</SectionTitle>
        <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          {appleRelay ? (
            <div className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-muted">Email</span>
                <span>Hidden by Apple</span>
              </div>
              <p className="mt-1 text-sm text-muted">You chose Hide My Email, so our emails reach you through Apple’s private relay.</p>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-medium text-muted">Email</span>
              <span className="min-w-0 truncate">{email}</span>
            </div>
          )}
          {reminderEmails !== null ? (
            <div className="px-4 py-2">
              <Toggle
                label="Reminder emails"
                description="Occasional emails about getting started and your free trial. Account emails, like password resets, always arrive."
                checked={reminders}
                onChange={(v) => {
                  setReminders(v);
                  void save("reminders", { reminder_emails: v }, () => setReminders(!v));
                }}
              />
              <StatusLine status={status.reminders} />
            </div>
          ) : null}
          {trainingDays !== undefined ? <TrainingDaysRow userId={userId} initial={trainingDays} /> : null}
          {trainingDays !== undefined && native ? <ReminderNotificationsRow userId={userId} /> : null}
          <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="flex min-h-13 items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Change password</span>
              <span className="block text-sm text-muted">We email you a secure link to choose a new one.</span>
            </span>
            <IconChevronRight className="shrink-0 text-faint" />
          </Link>
          <button type="button" onClick={() => signOut()} disabled={busy} className="flex min-h-13 w-full items-center px-4 py-3 text-left font-medium text-danger hover:bg-surface-2/50 disabled:opacity-50">
            Sign out
          </button>
        </div>
      </section>

      <section>
        <SectionTitle>App</SectionTitle>
        <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          {isAdmin ? (
            <Link href="/admin" className="flex min-h-13 items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Admin dashboard</span>
                <span className="block text-sm text-muted">Visits, sign-ups, campaigns and feature use</span>
              </span>
              <IconChevronRight className="shrink-0 text-faint" />
            </Link>
          ) : null}
          {isAdmin && support?.adminOpen != null ? (
            <Link href="/admin/support" className="flex min-h-13 items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Support inbox</span>
                <span className="block text-sm text-muted">{support.adminOpen ? `${support.adminOpen} waiting for a reply` : "Nothing waiting for a reply"}</span>
              </span>
              {support.adminOpen ? <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink tabular">{support.adminOpen}</span> : null}
              <IconChevronRight className="shrink-0 text-faint" />
            </Link>
          ) : null}
          <Link href="/profile/support" className="flex min-h-13 items-center gap-3 px-4 py-3 hover:bg-surface-2/50">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Help & support</span>
              <span className="block text-sm text-muted">{support?.unread ? <span className="font-medium text-accent-text">{support.unread === 1 ? "You have a new reply" : `${support.unread} new replies`}</span> : "Common questions, or message us"}</span>
            </span>
            {support?.unread ? <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" /> : null}
            <IconChevronRight className="shrink-0 text-faint" />
          </Link>
          <InstallRow />
          <FeedbackRow />
          <ShowTipsAgainRow />
        </div>
      </section>

      <section>
        <SectionTitle>Your data</SectionTitle>
        <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          <ExportLink href="/api/export?format=csv" fallbackName="setmodo-export.csv" className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-2/50">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Export as spreadsheet</span>
              <span className="block text-sm text-muted">Every completed set as a CSV file. Opens in Excel or Google Sheets.</span>
            </span>
            <IconChevronRight className="shrink-0 text-faint" />
          </ExportLink>
          <ExportLink href="/api/export?format=json" fallbackName="setmodo-export.json" className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-2/50">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Export everything</span>
              <span className="block text-sm text-muted">Splits, workouts, history and settings as a JSON file.</span>
            </span>
            <IconChevronRight className="shrink-0 text-faint" />
          </ExportLink>
          <NotesImportRow unit={unit} />
          <ImportHistoryRow unit={unit} />
          <button
            type="button"
            onClick={() => {
              setDeleteText("");
              setDeleteError(null);
              setDeleting(true);
            }}
            className="flex min-h-13 w-full flex-col items-start justify-center px-4 py-3 text-left hover:bg-surface-2/50"
          >
            <span className="font-medium text-danger">Delete account</span>
            <span className="text-sm text-muted">Permanently removes your account and all your data.</span>
          </button>
        </div>
      </section>

      <section>
        <SectionTitle>Privacy</SectionTitle>
        <p className="rounded-3xl border border-line bg-surface p-4 text-sm text-muted">
          Your splits, workouts and history are private to your account. Sharing a split shares only its structure and targets, never your weights, reps or history.
          <span className="mt-2 block">
            <Link href="/privacy" className="text-accent-text underline underline-offset-4">Privacy notice</Link>
            {" · "}
            <Link href="/terms" className="text-accent-text underline underline-offset-4">Terms of use</Link>
          </span>
        </p>
      </section>

      <Sheet
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete your account?"
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" size="lg" className="flex-1" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="danger" size="lg" className="flex-1" busy={deleteBusy} disabled={deleteText.trim().toUpperCase() !== "DELETE"} onClick={deleteAccount}>
              Delete forever
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-muted">
            This permanently deletes your account, splits, workouts, exercise history and settings. It cannot be undone. Share links you created
            stop working; friends’ copies of your splits are theirs and are not affected.
          </p>
          {membership?.status === "paid" && membership.billing_source === "apple" ? (
            <p className="rounded-2xl border border-warn/40 px-4 py-3 text-sm">
              <span className="font-semibold">Cancel your subscription with Apple too.</span>{" "}
              <span className="text-muted">Deleting your account doesn’t stop your App Store subscription.</span>{" "}
              <a href={APPLE_SUBSCRIPTIONS_URL} target="_blank" rel="noopener" className="font-medium text-accent-text underline underline-offset-4">Manage subscriptions</a>
            </p>
          ) : null}
          <p className="text-sm text-muted">
            Want a copy first?{" "}
            <ExportLink href="/api/export?format=csv" fallbackName="setmodo-export.csv" className="text-accent-text underline underline-offset-4">Export as spreadsheet</ExportLink>
          </p>
          <Field label="Type DELETE to confirm">
            {(id) => <Input id={id} value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" autoCapitalize="characters" />}
          </Field>
          <ErrorNote>{deleteError}</ErrorNote>
        </div>
      </Sheet>

      <Sheet
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Unsynced workout data"
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" size="lg" className="flex-1" onClick={() => setConfirmSignOut(false)}>Stay signed in</Button>
            <Button variant="danger" size="lg" className="flex-1" onClick={() => signOut(true)}>Sign out anyway</Button>
          </div>
        }
      >
        <p className="text-muted">Some workout changes on this device have not reached the server yet. Signing out removes them from this device. Reconnect and open your workout to sync first.</p>
      </Sheet>
    </div>
  );
}

function StatusLine({ status, hint, id }: { status?: Status; hint?: string; id?: string }) {
  if (status?.kind === "error") {
    return (
      <p id={id} role="alert" className="mt-1.5 text-sm text-danger">
        {status.message}{" "}
        <button type="button" onClick={status.retry} className="font-medium underline underline-offset-4">Try again</button>
      </p>
    );
  }
  const text = status?.kind === "saving" ? "Saving…" : status?.kind === "saved" ? "Saved" : hint;
  return text ? (
    <p id={id} aria-live="polite" className={cx("mt-1.5 text-sm", status?.kind === "saved" ? "text-accent-text" : "text-faint")}>
      {text}
    </p>
  ) : null;
}

function MembershipSection({ membership, referral, native }: { membership: NonNullable<Membership>; referral: ReferralStatus | null; native: boolean }) {
  const state = membershipState(membership);
  // App Store prices are set in App Store Connect (and local currency), so they aren't quoted for Apple plans.
  const apple = membership.billing_source === "apple";
  const line =
    state.kind === "free"
      ? state.early
        ? "Early access: free for now. When paid membership launches you’ll get a 14-day free trial, and nothing you’ve logged changes."
        : "Free access. Nothing to pay."
      : state.kind === "trial"
        ? `Free trial: ${state.daysLeft === 1 ? "last day" : `${state.daysLeft} days left`} (ends ${formatDate(state.endsAt, undefined, { year: undefined })}).`
        : state.kind === "trial_ended"
          ? "Your free trial has ended. Your history is safe; choose a plan to keep logging."
          : state.kind === "lapsed"
            ? "Your membership has ended. Your history is safe; choose a plan to keep logging."
            : `${state.plan ? (apple ? `${PLANS[state.plan].label} plan. ` : `${PLANS[state.plan].label} plan, ${PLANS[state.plan].price}/${PLANS[state.plan].per}. `) : ""}${
                state.renewsAt ? `${state.canceling ? "Ends" : "Renews"} ${formatDate(state.renewsAt, undefined, { year: "numeric" })}.` : ""
              }${state.billingIssue ? (apple ? " Your last payment didn’t go through: please update your payment method with Apple." : " Your last payment didn’t go through: please update your card.") : ""}`;
  return (
    <section>
      <SectionTitle>Membership</SectionTitle>
      <div className="rounded-3xl border border-line bg-surface p-4">
        <p className="text-[15px]">{line}</p>
        {state.kind === "paid" ? (
          <div className="mt-3"><ManageSubscription source={membership.billing_source} native={native} /></div>
        ) : state.kind !== "free" ? (
          <Link href="/upgrade" className="mt-3 inline-flex h-11 items-center rounded-2xl bg-accent px-4 font-semibold text-accent-ink">See plans</Link>
        ) : null}
      </div>
      {state.kind === "trial" && referral ? <InviteCard status={referral} /> : null}
    </section>
  );
}
