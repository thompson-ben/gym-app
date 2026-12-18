/**
 * Help & support: the FAQ, topics and the shape of support threads (migration 30). Pure;
 * unit-tested. Threads are read and written through the support_* SQL functions.
 */

export const SUPPORT_TOPICS = [
  { value: "logging", label: "Logging workouts" },
  { value: "account", label: "Account & sign-in" },
  { value: "billing", label: "Trial & payments" },
  { value: "bug", label: "Something’s broken" },
  { value: "other", label: "Something else" },
] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number]["value"];
export type SupportStatus = "open" | "answered" | "closed";

export const SUBJECT_MAX = 120;
export const BODY_MAX = 4000;

export type SupportMessage = { id: string; author: "user" | "support"; admin_name: string | null; body: string; created_at: string };
export type SupportThread = {
  id: string;
  topic: SupportTopic;
  subject: string;
  status: SupportStatus;
  created_at: string;
  last_user_at: string;
  last_support_at: string | null;
  user_seen_at: string;
  messages: SupportMessage[];
};
/** The admin view adds who it's from and where they were. */
export type AdminSupportThread = SupportThread & {
  email: string;
  display_name: string | null;
  joined_at: string;
  membership: string | null;
  page: string | null;
  app_version: string | null;
  user_agent: string | null;
};
export type AdminSupportList = {
  counts: Record<SupportStatus, number>;
  threads: { id: string; topic: SupportTopic; subject: string; status: SupportStatus; created_at: string; last_at: string; email: string; display_name: string | null; messages: number; preview: string }[];
};

export const topicLabel = (t: string) => SUPPORT_TOPICS.find((x) => x.value === t)?.label ?? "Something else";

/** What the member sees for each status. */
export const STATUS_LABEL: Record<SupportStatus, string> = { open: "Waiting for reply", answered: "Replied", closed: "Closed" };
/** What admins see. */
export const ADMIN_STATUS_LABEL: Record<SupportStatus, string> = { open: "Needs reply", answered: "Answered", closed: "Closed" };

/** Whether the member has a reply they haven't opened. */
export function hasUnread(t: Pick<SupportThread, "last_support_at" | "user_seen_at">): boolean {
  return Boolean(t.last_support_at && t.last_support_at > t.user_seen_at);
}

/** Who wrote a message, as the member sees it. */
export function authorLabel(m: Pick<SupportMessage, "author" | "admin_name">, you = "You"): string {
  if (m.author === "user") return you;
  return m.admin_name ? `${m.admin_name.trim().split(/\s+/)[0]} from Setmodo` : "Setmodo support";
}

/** A friendly message for the errors the support functions raise, or null when there isn't one. */
export function supportError(message: string | undefined): string | null {
  if (!message) return null;
  if (message.includes("too_many_messages")) return "You’ve sent a lot of messages today. Please wait for a reply, or email us.";
  if (message.includes("invalid_message")) return "Add a subject and a message (up to 4,000 characters).";
  if (message.includes("thread_not_found")) return "That conversation couldn’t be found.";
  if (message.includes("not_admin")) return "Only admins can do this.";
  return null;
}

/** Checks a new message before sending. Returns an error to show, or null. */
export function validateMessage(subject: string | null, body: string): string | null {
  if (subject !== null && !subject.trim()) return "Add a short subject.";
  if (subject !== null && subject.trim().length > SUBJECT_MAX) return `Keep the subject under ${SUBJECT_MAX} characters.`;
  if (!body.trim()) return "Write your message first.";
  if (body.trim().length > BODY_MAX) return `Keep it under ${BODY_MAX.toLocaleString("en-GB")} characters.`;
  return null;
}

/** `id` lets a link open that answer: /profile/support?faq=<id>. */
export type FaqItem = { q: string; a: string; id?: string };
export type FaqGroup = { title: string; items: FaqItem[] };

export const SUPPORT_FAQ: FaqGroup[] = [
  {
    title: "Getting started",
    items: [
      { q: "How do I add Setmodo to my home screen?", a: "On iPhone, open setmodo.com in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap ⋮, then Install app (or Add to Home screen). It then opens full screen like any other app." },
      { q: "How do I start a workout?", a: "Open Train. Your next workout from your active split is at the top: tap Start. To train without a plan, use Quick workout. Already trained today? Use Log past workout, top right." },
      { q: "Can I change my split or exercises later?", a: "Yes, any time, in Splits. Changes apply to future workouts; workouts you’ve already logged keep what they were. Every exercise keeps its history when you change split." },
    ],
  },
  {
    title: "Logging",
    items: [
      { q: "Does it work without signal?", a: "Yes. Every set saves on your phone the moment you tick it, and syncs when you’re back online. Keep the app open until it shows Saved before you delete it or clear your browser data." },
      { q: "How do targets work?", a: "New workouts suggest a target for each weighted exercise once you’ve done it once. Tap Adjust on a target to change the weight increment or switch targets off (or do it in the workout editor). When every working set reaches the top of your rep range, your next target adds weight (your chosen increment). Otherwise it keeps the weight and aims for more reps." },
      { q: "How do I log a superset?", a: "In the workout editor, tap Superset with next on the first exercise. During the workout they’re grouped as A1, A2, and the rest timer starts only after a set of each." },
      { q: "I made a mistake in a workout I’ve finished. Can I fix it?", a: "Yes. Open it from History and tap Edit. Records and progress update to match." },
      { q: "Can I switch between kg and lb?", a: "Yes, in Profile → Weight unit. Everything converts exactly, and you can switch back any time." },
    ],
  },
  {
    title: "Apple Health",
    items: [
      {
        id: "apple-health",
        q: "How do I save workouts to Apple Health?",
        a: "In the iPhone app, go to Profile → Workout preferences and turn on Save workouts to Apple Health, then allow Workouts (and Active Energy for calories). Each finished workout then appears in Health and Fitness as Traditional Strength Training. Setmodo only saves workouts; it never reads your Health data.",
      },
      {
        id: "calories",
        q: "How are calories and workout time worked out?",
        a: "Time: from when you start the workout to when you tap Finish, but never more than 5 minutes after your last ticked set, so time spent chatting, showering or forgetting to tap Finish doesn’t count. Past workouts logged later aren’t saved to Health. Calories: an estimate of the extra energy used lifting weights, about 3.5 kcal per kg of body weight per hour of training. For example, a 55-minute session at 80 kg is about 257 kcal. Real numbers vary with how hard you train, so treat it as a guide.",
      },
      {
        id: "apple-watch",
        q: "I wear an Apple Watch. Should I turn calories off?",
        a: "Yes, if you also record your gym sessions as a workout on your Watch. Your Watch already measures calories from your heart rate, so Setmodo’s estimate would count them twice. Turn off Include estimated calories in Profile; your workouts still save to Health.",
      },
      {
        id: "health-missing",
        q: "My workout isn’t showing in Health, or shows no calories.",
        a: "Check Setmodo is allowed: Health app → your profile picture → Apps → Setmodo, and turn on Workouts and Active Energy. For calories, also add your body weight in Profile. Only workouts finished in the iPhone app (version 1.3 or later) are saved.",
      },
    ],
  },
  {
    title: "Account & payments",
    items: [
      { q: "I didn’t get the confirmation or reset email.", a: "Check your junk or spam folder, and Promotions in Gmail. Emails come from hello@setmodo.com. If it still isn’t there after a few minutes, send us a message below." },
      { q: "What happens when my trial ends?", a: "You can keep viewing your history, progress and records, and export them, but you’ll need a plan to log new workouts. Nothing is deleted." },
      { q: "How do I cancel or change my plan?", a: "Profile → Manage subscription. Cancelling stops future payments, and you keep access until the end of the period you’ve paid for." },
      { q: "How do I export or delete my data?", a: "Profile → Your data: export everything as a spreadsheet or JSON, or delete your account. Deleting removes your workouts and history permanently." },
    ],
  },
];
