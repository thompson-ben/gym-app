import { APP_STORE_URL } from "../site";
import { appStoreNote, emailLayout, esc, p } from "./layout";

export type FirstWorkoutData = {
  displayName: string | null;
  /** Their active split and its first workout, when they've set one up. */
  splitName: string | null;
  workoutName: string | null;
  /** Null for accounts that aren't on a trial (e.g. free access). */
  trialEndsAt: string | null;
  siteUrl: string;
  /** When they said they'd train next (migration 46); the email goes that morning. */
  nextWorkoutAt?: string | null;
};

/** "5:30pm" in UK time, when the planned workout is today (UK date); otherwise null. */
export function plannedToday(iso: string | null | undefined, now = new Date()): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  if (day(at) !== day(now)) return null;
  const [h, m] = at.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/**
 * Sent once, the morning after sign-up, to people who haven't logged a workout yet. Says the
 * one next step: start the workout that's waiting, or pick a ready-made split.
 */
export function firstWorkoutEmail(d: FirstWorkoutData, now = new Date()) {
  const hi = d.displayName ? `Hi ${esc(d.displayName)},` : "Hi,";
  const ready = Boolean(d.splitName && d.workoutName);
  const days = d.trialEndsAt ? Math.max(1, Math.ceil((new Date(d.trialEndsAt).getTime() - now.getTime()) / 86_400_000)) : null;
  const trial = days ? ` Your free trial has <strong>${days} ${days === 1 ? "day" : "days"}</strong> left.` : "";
  const trialText = days ? ` Your free trial has ${days} ${days === 1 ? "day" : "days"} left.` : "";

  const time = ready ? plannedToday(d.nextWorkoutAt, now) : null;
  const subject = time ? `Today at ${time}: ${d.workoutName}` : ready ? `Your ${d.workoutName} workout is ready` : "Ready to train? Pick a split in 2 minutes";
  const step = time
    ? `You said you'd train today at <strong>${time}</strong>. Your <strong>${esc(d.workoutName!)}</strong> workout from ${esc(d.splitName!)} is ready: open Setmodo when you get to the gym and tap <strong>Start</strong>.`
    : ready
    ? `Your <strong>${esc(d.workoutName!)}</strong> workout from ${esc(d.splitName!)} is ready. Next time you're at the gym, open Setmodo and tap <strong>Start</strong>.`
    : `Pick a ready-made split (Full Body, Upper / Lower or Push / Pull / Legs), or build your own, and you're ready to train in about 2 minutes.`;
  const why = "After your first session, last time's numbers sit beside every set, so you always know what to beat. That's when Setmodo starts to earn its place.";
  const stepText = time
    ? `You said you'd train today at ${time}. Your ${d.workoutName} workout from ${d.splitName} is ready: open Setmodo when you get to the gym and tap Start.`
    : ready
    ? `Your ${d.workoutName} workout from ${d.splitName} is ready. Next time you're at the gym, open Setmodo and tap Start.`
    : "Pick a ready-made split (Full Body, Upper / Lower or Push / Pull / Legs), or build your own, and you're ready to train in about 2 minutes.";
  const link = `${d.siteUrl}/train`;

  const html = emailLayout({
    title: subject,
    preheader: ready ? "Open Setmodo at the gym and tap Start." : "Choose a ready-made split and you're set.",
    heading: time ? "Today's the day" : ready ? "Your first workout is waiting" : "Let's get your first workout in",
    body: p(hi) + p(step) + p(why + trial),
    button: { label: ready ? `Open ${d.workoutName}` : "Pick a split", href: link },
    after: appStoreNote(d.siteUrl, APP_STORE_URL),
    footer: "You're receiving this once because you signed up for Setmodo. We won't send another reminder like it.",
  });
  const text = `${d.displayName ? `Hi ${d.displayName},` : "Hi,"}\n\n${stepText}\n\n${why}${trialText}\n\n${link}\n\nOn iPhone? Get Setmodo on the App Store (same account, same history): ${APP_STORE_URL}\n\nWe won't send another reminder like this.`;
  return { subject, html, text };
}
