import { COMPANY_LINE, FOUNDER_NAME } from "../company";
import { esc } from "./layout";

export type LapsedData = {
  displayName: string | null;
  /** Workouts they finished in the app. */
  workouts: number;
  lastWorkoutAt: string;
  /** Whether they can still log (trial running, paid or founder). */
  hasAccess: boolean;
  siteUrl: string;
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** "a workout", "6 workouts". */
function workoutCount(n: number) {
  return n === 1 ? "a workout" : `${n} workouts`;
}

/**
 * Someone trained and then stopped (last workout 10–45 days ago): one plain, personal email from
 * the founder asking what could have been better. Like the week-one check-in it has no banner or
 * button, and replies go to the contact address.
 */
export function lapsedEmail(d: LapsedData, now = new Date()) {
  const first = d.displayName?.trim().split(/\s+/)[0] || null;
  const days = Math.max(1, Math.round((now.getTime() - new Date(d.lastWorkoutAt).getTime()) / 86_400_000));
  const weeks = Math.round(days / 7);
  const ago = days < 14 ? `${days} days` : `${weeks} weeks`;

  const paras = [
    first ? `Hi ${first},` : "Hi,",
    `I’m ${FOUNDER_NAME}, I built Setmodo. You logged ${workoutCount(d.workouts)} with it, and I noticed it’s been about ${ago} since the last one.`,
    "Anything I could have done better? I’m a one-person team and I read every reply, so even a single line helps. For example:",
    null, // the list
    d.hasAccess
      ? "And if life just got busy, no problem. Your history and numbers are all still there, so your next workout picks up where you left off."
      : "And if life just got busy, no problem. Your history and numbers are all still there if you come back.",
  ];
  const reasons = ["Life got busy", "Something was annoying or missing", "The price", "I switched to something else"];

  const subject = "Anything I could have done better?";
  const pStyle = "margin:0 0 14px;font-size:16px;line-height:24px;color:#16191b;";
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px 16px;background-color:#ffffff;font-family:${FONT};">
<div style="max-width:520px;">
${paras
  .map((t) =>
    t === null
      ? `<ul style="margin:0 0 14px;padding-left:20px;font-size:16px;line-height:24px;color:#16191b;">${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`
      : `<p style="${pStyle}">${esc(t)}</p>`,
  )
  .join("\n")}
<p style="${pStyle}">${esc(FOUNDER_NAME)}<br>Founder, Setmodo<br><a href="${esc(d.siteUrl)}/train" style="color:#16191b;">${esc(d.siteUrl.replace(/^https?:\/\//, ""))}</a></p>
<p style="margin:24px 0 0;font-size:12px;line-height:18px;color:#8a9095;">${esc(COMPANY_LINE)}</p>
</div>
</body>
</html>`;
  const text = [...paras.map((t) => (t === null ? reasons.map((r) => `- ${r}`).join("\n") : t)), `${FOUNDER_NAME}\nFounder, Setmodo\n${d.siteUrl}/train`].join("\n\n");
  return { subject, html, text };
}
