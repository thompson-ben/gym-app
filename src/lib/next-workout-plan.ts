/**
 * "When's your next workout?": asked on Train before a first workout. The answer is one moment
 * (profiles.next_workout_at, migration 46). In the iOS app it becomes one local notification at
 * that time; by email, the first-workout email waits for the morning of that day. Pure; unit-tested.
 */

export const NEXT_WORKOUT_REMINDER_ID = 4320;

/** Remembers "Skip" on this device so Train stops asking (read on the server). */
export const PLAN_SKIP_COOKIE = "sm_plan_skip";

export type PlanTime = { value: string; label: string };

/** Times people actually train: before work, lunch, after work, evening. */
export const PLAN_TIMES: readonly PlanTime[] = [
  { value: "07:00", label: "Morning" },
  { value: "12:30", label: "Lunchtime" },
  { value: "17:30", label: "After work" },
  { value: "19:30", label: "Evening" },
];

export type PlanDay = { offset: number; label: string };

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Today, Tomorrow, then the next five weekdays by name. */
export function planDays(now: Date): PlanDay[] {
  return Array.from({ length: 7 }, (_, offset) => {
    if (offset === 0) return { offset, label: "Today" };
    if (offset === 1) return { offset, label: "Tomorrow" };
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return { offset, label: WEEKDAY[d.getDay()] };
  });
}

/** The moment, in the device's own time zone; null when it has already passed. */
export function planMoment(now: Date, offset: number, time: string): Date | null {
  const [h, m] = time.split(":").map(Number);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, h, m, 0, 0);
  return at.getTime() > now.getTime() ? at : null;
}

/** "7am", "12:30pm". */
export function clockLabel(at: Date): string {
  const h = at.getHours();
  const m = at.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/** "today at 5:30pm", "tomorrow at 7am", "Thursday at 7:30pm", in the device's time zone. */
export function planLabel(at: Date, now: Date): string {
  const day = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  const when = day === 0 ? "today" : day === 1 ? "tomorrow" : WEEKDAY[at.getDay()];
  return `${when} at ${clockLabel(at)}`;
}

/** A stored plan still worth reminding about: in the future, and not more than 8 days out. */
export function upcomingPlan(iso: string | null | undefined, now: Date): Date | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const ahead = at.getTime() - now.getTime();
  return ahead > 0 && ahead < 8 * 86_400_000 ? at : null;
}

export function nextWorkoutNotification(at: Date, workoutName: string | null) {
  return {
    id: NEXT_WORKOUT_REMINDER_ID,
    title: "Time to train 💪",
    body: workoutName
      ? `${workoutName} is ready, with every set laid out. Open Setmodo and tap Start.`
      : "Your workout is ready. Open Setmodo and tap Start.",
    at,
  };
}
