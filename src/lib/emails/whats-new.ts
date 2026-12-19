import { APP_STORE_URL } from "../site";
import { emailLayout, esc, p } from "./layout";

export type WhatsNewData = {
  displayName: string | null;
  siteUrl: string;
  /** The new end of their free trial when this email extended it, else null (paying, founders…). */
  trialEndsAt: string | null;
  /** Whether that trial had already ended before the extension. */
  trialHadEnded: boolean;
  timeZone?: string;
};

export const WHATS_NEW_TRIAL_DAYS = 14;

const FEATURES: { title: string; detail: string }[] = [
  { title: "Know exactly what to lift next", detail: "New workouts come with targets switched on. Hit the top of your rep range and Setmodo tells you when to add weight." },
  { title: "Short on time? Get the 30-minute version", detail: "Tap for a 20, 30 or 45-minute version of today’s workout. It keeps the big lifts and drops the extras." },
  { title: "Cardio", detail: "Log the assault bike, rower, treadmill and more: your time plus the calories or distance the machine shows." },
  { title: "Now on the App Store", detail: "The iPhone app has rest-timer alerts on your lock screen and saves workouts to Apple Health." },
  { title: "Bring your history", detail: "Moving from Strong or Hevy? Import your past workouts so last time is there from day one." },
];

/** "What's new" announcement (Dec 2026): the best recent features, plus 14 more trial days for anyone on a trial. */
export function whatsNewEmail(d: WhatsNewData) {
  const first = d.displayName?.trim().split(/\s+/)[0] ?? null;
  const trialDate = d.trialEndsAt
    ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: d.timeZone ?? "Europe/London" }).format(new Date(d.trialEndsAt))
    : null;
  const trialLine = trialDate
    ? d.trialHadEnded
      ? `Your free trial had ended, so I’ve reopened it: you’ve got ${WHATS_NEW_TRIAL_DAYS} more days to try all of this, until ${trialDate}. No card needed.`
      : `I’ve also added ${WHATS_NEW_TRIAL_DAYS} days to your free trial, so it now runs until ${trialDate}. No card needed.`
    : null;

  const subject = trialDate ? `What’s new in Setmodo (+${WHATS_NEW_TRIAL_DAYS} days free)` : "What’s new in Setmodo";
  const preheader = trialDate
    ? `${WHATS_NEW_TRIAL_DAYS} more days free, plus targets, 30-minute workouts and cardio.`
    : "Targets, 30-minute workouts, cardio and more.";
  const intro = "Setmodo has changed a lot in the last few weeks, so here’s a quick round-up of the best bits.";

  const list = `<ul style="margin:0 0 14px;padding-left:20px;font-size:16px;line-height:24px;color:#16191b;">
${FEATURES.map((f) => `<li style="margin:0 0 8px;"><strong>${esc(f.title)}</strong><br>${esc(f.detail)}</li>`).join("\n")}
</ul>`;
  const trialHtml = trialLine
    ? `<p style="margin:0 0 14px;padding:12px 14px;background-color:#f1fbd2;border-radius:10px;font-size:16px;line-height:24px;color:#16191b;"><strong>${esc(trialLine)}</strong></p>`
    : "";

  const html = emailLayout({
    title: subject,
    preheader,
    heading: "What’s new in Setmodo",
    body: p(first ? `Hi ${esc(first)},` : "Hi,") + p(esc(intro)) + trialHtml + list,
    button: { label: "Open Setmodo", href: d.siteUrl },
    after:
      `<p style="margin:20px 0 0;font-size:15px;line-height:22px;color:#16191b;">On iPhone? <a href="${esc(APP_STORE_URL)}" style="color:#16191b;">Get the app from the App Store</a> and sign in with the same account.</p>` +
      `<p style="margin:20px 0 0;padding-top:20px;border-top:1px solid #e0e3df;font-size:15px;line-height:22px;color:#16191b;">If there’s anything you’d like Setmodo to do, just reply. I read every message.<br><br>Ben<br><span style="color:#6b7176;">Founder, Setmodo</span></p>`,
    footer: "You’re receiving this because you have a Setmodo account.",
  });

  const text = [
    first ? `Hi ${first},` : "Hi,",
    intro,
    ...(trialLine ? [trialLine] : []),
    FEATURES.map((f) => `- ${f.title}\n  ${f.detail}`).join("\n\n"),
    `Open Setmodo: ${d.siteUrl}`,
    `On iPhone? Get the app from the App Store and sign in with the same account: ${APP_STORE_URL}`,
    "If there’s anything you’d like Setmodo to do, just reply. I read every message.\n\nBen\nFounder, Setmodo",
  ].join("\n\n");
  return { subject, html, text };
}
