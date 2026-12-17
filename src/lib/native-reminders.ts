/**
 * Schedules the training-day notifications on the phone (iOS app only; does nothing in a browser).
 * Called when the app opens, when training days change, and from Profile. Reads the member's
 * training days and active split, then replaces whatever was scheduled before.
 */

import { isNativeApp } from "./native";
import { supabaseBrowser } from "./supabase/client";
import { NEXT_WORKOUT_REMINDER_ID, nextWorkoutNotification, upcomingPlan } from "./next-workout-plan";
import { REMINDER_IDS, parseReminderPrefs, reminderNotifications, type ReminderPrefs } from "./training-reminders";

const PREFS_KEY = "sm-training-reminders";

/** The stored preferences as saved (a JSON string), or "" when none or storage is unavailable. */
export function readReminderPrefsRaw(): string {
  try {
    return window.localStorage.getItem(PREFS_KEY) ?? "";
  } catch {
    return "";
  }
}

export function loadReminderPrefs(): ReminderPrefs {
  return parseReminderPrefs(readReminderPrefsRaw());
}

export function saveReminderPrefs(prefs: ReminderPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: today's choice still applies */
  }
}

export type SyncResult = "scheduled" | "none" | "denied" | "unavailable";

/**
 * Reschedules from the account. With `ask`, asks for notification permission the first time
 * (only after the member chose days or turned reminders on); without it, never prompts.
 */
export async function syncTrainingReminders(userId: string, { ask = false }: { ask?: boolean } = {}): Promise<SyncResult> {
  if (!isNativeApp()) return "unavailable";
  try {
    const supabase = supabaseBrowser();
    const [profile, period] = await Promise.all([
      supabase.from("profiles").select("training_days").eq("id", userId).maybeSingle(),
      supabase.from("split_active_periods").select("splits(name)").is("ended_at", null).maybeSingle(),
    ]);
    // Offline or the column missing: leave whatever is scheduled as it is.
    if (profile.error) return "unavailable";
    const days = (profile.data as { training_days: number[] | null } | null)?.training_days ?? [];
    const splitName = (period.data?.splits as unknown as { name: string } | null)?.name ?? null;
    const notifications = reminderNotifications(days, loadReminderPrefs(), splitName);

    // Imported here and never returned from an async function: a Capacitor plugin answers to
    // every property, including "then", so awaiting the plugin object itself hangs.
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: REMINDER_IDS.map((id) => ({ id })) });
    if (!notifications.length) return "none";

    let { display } = await LocalNotifications.checkPermissions();
    if (ask && (display === "prompt" || display === "prompt-with-rationale")) ({ display } = await LocalNotifications.requestPermissions());
    if (display !== "granted") return "denied";
    await LocalNotifications.schedule({
      notifications: notifications.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        schedule: { on: { weekday: n.weekday, hour: n.hour, minute: n.minute }, allowWhileIdle: true },
        threadIdentifier: "training-day",
      })),
    });
    return "scheduled";
  } catch {
    /* plugin missing (an older app build) or refused */
    return "unavailable";
  }
}

/**
 * The one-off "time to train" notification for the next workout they planned (migration 46).
 * Replaces any earlier one; none once that time has passed or they've trained since planning.
 */
export async function syncNextWorkoutReminder(userId: string, { ask = false }: { ask?: boolean } = {}): Promise<SyncResult> {
  if (!isNativeApp()) return "unavailable";
  try {
    const supabase = supabaseBrowser();
    const [profile, period] = await Promise.all([
      supabase.from("profiles").select("next_workout_at").eq("id", userId).maybeSingle(),
      supabase.from("split_active_periods").select("splits(workout_templates(name, position))").is("ended_at", null).maybeSingle(),
    ]);
    // Offline or before migration 46: leave whatever is scheduled as it is.
    if (profile.error) return "unavailable";
    const now = new Date();
    let at = upcomingPlan((profile.data as { next_workout_at: string | null } | null)?.next_workout_at, now);
    if (at) {
      // Already trained since the plan was made (e.g. went earlier than planned): no reminder.
      const since = new Date(at.getTime() - 12 * 3_600_000).toISOString();
      const done = await supabase.from("workout_sessions").select("id", { count: "exact", head: true }).eq("status", "completed").gte("completed_at", since);
      if ((done.count ?? 0) > 0) at = null;
    }
    const templates = (period.data?.splits as unknown as { workout_templates: { name: string; position: number }[] } | null)?.workout_templates ?? [];
    const first = [...templates].sort((a, b) => a.position - b.position)[0]?.name ?? null;

    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: NEXT_WORKOUT_REMINDER_ID }] });
    if (!at) return "none";
    let { display } = await LocalNotifications.checkPermissions();
    if (ask && (display === "prompt" || display === "prompt-with-rationale")) ({ display } = await LocalNotifications.requestPermissions());
    if (display !== "granted") return "denied";
    const n = nextWorkoutNotification(at, first);
    await LocalNotifications.schedule({
      notifications: [{ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true }, threadIdentifier: "next-workout" }],
    });
    return "scheduled";
  } catch {
    return "unavailable";
  }
}

/** Their first set is ticked: the "time to train" reminder has done its job. */
export async function cancelNextWorkoutReminder(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: NEXT_WORKOUT_REMINDER_ID }] });
  } catch {
    /* plugin missing */
  }
}
