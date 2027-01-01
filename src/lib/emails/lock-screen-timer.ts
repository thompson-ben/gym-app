import { APP_STORE_URL } from "../site";
import { emailLayout, esc, p } from "./layout";

const POINTS: { title: string; detail: string }[] = [
  {
    title: "Rest without unlocking your phone",
    detail:
      "When you tick a set, the countdown appears on your lock screen: time left, a progress bar and your next set, like “Bench Press · set 3”. On iPhone 14 Pro and newer, it’s in the Dynamic Island too.",
  },
  {
    title: "Works with no signal",
    detail: "Your iPhone counts down by itself, so it keeps going in the basement gym with no signal. When the rest is over it says “Rest over” and the usual alert sounds.",
  },
  { title: "Gone when you’re done", detail: "Stop the timer or finish your workout and it disappears." },
];

const GET_IT =
  "To get it: update Setmodo from the App Store (version 1.4, needs iOS 16.2 or newer). The first time the timer starts, your iPhone asks to “Allow Live Activities from Setmodo”. Tap Allow.";

/** Sent once to every member (who hasn't turned emails off) when iOS 1.4 put the rest timer on the lock screen (Jan 2027). */
export function lockScreenTimerEmail(d: { displayName: string | null; siteUrl: string }) {
  const first = d.displayName?.trim().split(/\s+/)[0] ?? null;
  const subject = "Your rest timer, now on your lock screen";
  const preheader = "See your rest countdown and next set without unlocking your iPhone.";
  const intro = "Quick one: the Setmodo iPhone app has just been updated, and your rest timer now lives on your lock screen.";
  const notIphone = "Not on iPhone? The rest timer still works in Setmodo in any browser, on any phone.";

  const list = `<ul style="margin:0 0 14px;padding-left:20px;font-size:16px;line-height:24px;color:#16191b;">
${POINTS.map((f) => `<li style="margin:0 0 8px;"><strong>${esc(f.title)}</strong><br>${esc(f.detail)}</li>`).join("\n")}
</ul>`;

  const html = emailLayout({
    title: subject,
    preheader,
    heading: "Your rest timer, on your lock screen",
    body: p(first ? `Hi ${esc(first)},` : "Hi,") + p(esc(intro)) + list + p(`<strong>To get it:</strong> ${esc(GET_IT.replace(/^To get it: /, ""))}`),
    button: { label: "Update in the App Store", href: APP_STORE_URL },
    after:
      `<p style="margin:20px 0 0;font-size:15px;line-height:22px;color:#16191b;">Not on iPhone? The rest timer still works in <a href="${esc(d.siteUrl)}" style="color:#16191b;">Setmodo</a> in any browser, on any phone.</p>` +
      `<p style="margin:20px 0 0;padding-top:20px;border-top:1px solid #e0e3df;font-size:15px;line-height:22px;color:#16191b;">If there’s anything you’d like Setmodo to do, just reply. I read every message.<br><br>Ben<br><span style="color:#6b7176;">Founder, Setmodo</span></p>`,
    footer: "You’re receiving this because you have a Setmodo account.",
  });

  const text = [
    first ? `Hi ${first},` : "Hi,",
    intro,
    POINTS.map((f) => `- ${f.title}\n  ${f.detail}`).join("\n\n"),
    GET_IT,
    `Update in the App Store: ${APP_STORE_URL}`,
    `${notIphone} ${d.siteUrl}`,
    "If there’s anything you’d like Setmodo to do, just reply. I read every message.\n\nBen\nFounder, Setmodo",
  ].join("\n\n");
  return { subject, html, text };
}
