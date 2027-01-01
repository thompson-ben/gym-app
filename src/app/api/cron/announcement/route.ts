import { NextResponse } from "next/server";
import { billingSecret } from "@/lib/billing/server";
import { appStoreLaunchEmail } from "@/lib/emails/app-store-launch";
import { lockScreenTimerEmail } from "@/lib/emails/lock-screen-timer";
import { WHATS_NEW_TRIAL_DAYS, whatsNewEmail } from "@/lib/emails/whats-new";
import { emailConfigured, sendEmail } from "@/lib/emails/send";
import { unsubscribeOneClickUrl, unsubscribePageUrl } from "@/lib/emails/unsubscribe";
import { FOUNDER_NAME } from "@/lib/company";
import { SITE_URL } from "@/lib/site";
import { supabaseAnon } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Recipient = { user_id: string; email: string; display_name: string | null; trial_ends_at?: string | null; trial_had_ended?: boolean | null };
type Announcement = {
  build: (row: Recipient) => { subject: string; html: string; text: string };
  /** Days added to every free trial (migration 50) before the emails go out. */
  extendTrialDays?: number;
};

/** One-off announcements this route can send, by id (?id=…). */
const ANNOUNCEMENTS: Record<string, Announcement> = {
  "app-store-launch": { build: (row) => appStoreLaunchEmail({ displayName: row.display_name, siteUrl: SITE_URL }) },
  "whats-new-2026-12": {
    extendTrialDays: WHATS_NEW_TRIAL_DAYS,
    build: (row) =>
      whatsNewEmail({ displayName: row.display_name, siteUrl: SITE_URL, trialEndsAt: row.trial_ends_at ?? null, trialHadEnded: row.trial_had_ended === true }),
  },
  "lock-screen-timer-2027-01": { build: (row) => lockScreenTimerEmail({ displayName: row.display_name, siteUrl: SITE_URL }) },
};

/**
 * Sends a one-off announcement to every member who hasn't had it yet and hasn't turned emails
 * off (migration 39), with an unsubscribe link. Some also add days to every free trial first
 * (migration 50). Each person gets it once, so a scheduled job can
 * call this again safely. Called with "Authorization: Bearer <CRON_SECRET>".
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 32 || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const announcement = Object.hasOwn(ANNOUNCEMENTS, id) ? ANNOUNCEMENTS[id] : null;
  if (!announcement) return NextResponse.json({ error: "unknown announcement" }, { status: 400 });
  const secret = billingSecret();
  if (!secret || !emailConfigured()) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const db = supabaseAnon();
  if (announcement.extendTrialDays) {
    // Idempotent: each trial is extended once per announcement, however often this runs.
    const { error: extendError } = await db.rpc("announcement_extend_trials", { p_secret: secret, p_announcement: id, p_days: announcement.extendTrialDays });
    if (extendError) return NextResponse.json({ error: "extend failed" }, { status: 500 });
  }
  // The trial-extending announcements also need each person's new trial end. 80 a call keeps
  // a run (with the pause between sends) inside the time limit.
  const { data, error } = announcement.extendTrialDays
    ? await db.rpc("announcement_recipients_with_trial", { p_secret: secret, p_announcement: id, p_limit: 80 })
    : await db.rpc("announcement_recipients", { p_secret: secret, p_announcement: id, p_limit: 200 });
  if (error) return NextResponse.json({ error: "query failed" }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const row of (data ?? []) as Recipient[]) {
    const msg = announcement.build(row);
    const links = { pageUrl: unsubscribePageUrl(SITE_URL, row.user_id, secret), oneClickUrl: unsubscribeOneClickUrl(SITE_URL, row.user_id, secret) };
    if (await sendEmail(row.email, msg, links, { fromName: `${FOUNDER_NAME} from Setmodo` })) {
      await db.rpc("mark_announcement_sent", { p_secret: secret, p_announcement: id, p_user: row.user_id });
      sent++;
    } else {
      failed++;
    }
    // Resend allows a few requests a second.
    await new Promise((r) => setTimeout(r, 250));
  }
  return NextResponse.json({ ok: true, sent, failed });
}
