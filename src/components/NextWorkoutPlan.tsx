"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { syncNextWorkoutReminder } from "@/lib/native-reminders";
import { PLAN_SKIP_COOKIE, PLAN_TIMES, clockLabel, planDays, planLabel, planMoment, upcomingPlan } from "@/lib/next-workout-plan";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { Button, ErrorNote, cx } from "./ui";

const noop = () => () => {};
/** Today's date on this device, without rendering a different "now" on the server. */
function useNow(): Date | null {
  const ms = useSyncExternalStore(noop, () => Math.floor(Date.now() / 60_000) * 60_000, () => 0);
  return ms ? new Date(ms) : null;
}

/**
 * Train, before a first workout: "When's your next workout?" One tap for the day, one for the
 * time. In the iOS app it sets a notification for then; otherwise the first-workout email waits
 * for that morning. Once planned, it shrinks to one line with Change.
 */
export function NextWorkoutPlan({
  userId,
  planned,
  workoutName,
  native = false,
  className,
}: {
  userId: string;
  /** profiles.next_workout_at. */
  planned: string | null;
  workoutName: string | null;
  native?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Shown straight away, before the refreshed page brings the saved value back.
  const [savedAt, setSavedAt] = useState<string | null>(null);
  if (!now) return null;

  const upcoming = upcomingPlan(savedAt ?? planned, now);
  if (upcoming && !editing) {
    return (
      <p className={cx("flex items-center gap-2 px-1 text-sm text-muted", className)}>
        <span className="min-w-0 flex-1">
          {notice ?? (
            <>
              Next workout: <span className="font-medium text-fg">{planLabel(upcoming, now)}</span>
            </>
          )}
        </span>
        <button type="button" onClick={() => { setEditing(true); setNotice(null); }} className="shrink-0 text-accent-text underline-offset-4 hover:underline">
          Change
        </button>
      </p>
    );
  }

  const at = day !== null && time ? planMoment(now, day, time) : null;

  async function save() {
    if (!at) return;
    if (!navigator.onLine) return setError("You’re offline. Try again when you’re back online.");
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().from("profiles").upsert({ id: userId, next_workout_at: at.toISOString() }, { onConflict: "id" });
    if (error) {
      setBusy(false);
      return setError(friendlyError(error, "Not saved. Please try again."));
    }
    const label = planLabel(at, new Date());
    let line = `Planned for ${label}.`;
    if (native) {
      const r = await syncNextWorkoutReminder(userId, { ask: true });
      line += r === "scheduled" ? " We’ll send a notification then." : r === "denied" ? " Turn on notifications for Setmodo in Settings to get a reminder." : "";
    } else if (day && day > 0) {
      line += " We’ll email you that morning.";
    }
    setBusy(false);
    setSavedAt(at.toISOString());
    setEditing(false);
    setNotice(line);
    router.refresh();
  }

  function skip() {
    document.cookie = `${PLAN_SKIP_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    setEditing(false);
    router.refresh();
  }

  const days = planDays(now);
  return (
    <section aria-labelledby="next-workout-title" className={cx("rounded-3xl border border-line bg-surface p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <h2 id="next-workout-title" className="font-semibold">When’s your next workout?</h2>
        {!upcoming ? (
          <button type="button" onClick={skip} disabled={busy} className="shrink-0 text-sm text-muted underline-offset-4 hover:underline">
            Skip
          </button>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted">
        {native ? "We’ll send a reminder then" : "We’ll remind you that morning"}
        {workoutName ? `, with ${workoutName} ready to go.` : "."}
      </p>
      <div role="group" aria-label="Day" className="mt-3 flex flex-wrap gap-1.5">
        {days.map((d) => (
          <Chip key={d.offset} on={day === d.offset} onClick={() => setDay(d.offset)} disabled={busy}>
            {d.label}
          </Chip>
        ))}
      </div>
      <div role="group" aria-label="Time" className="mt-2 grid grid-cols-2 gap-1.5">
        {PLAN_TIMES.map((t) => {
          const passed = day === 0 && !planMoment(now, 0, t.value);
          const sample = planMoment(now, 1, t.value)!;
          return (
            <Chip key={t.value} on={time === t.value} onClick={() => setTime(t.value)} disabled={busy || passed}>
              {t.label} <span className="font-normal text-muted">{clockLabel(sample)}</span>
            </Chip>
          );
        })}
      </div>
      <Button variant="primary" size="md" className="mt-3 w-full" busy={busy} disabled={!at} onClick={save}>
        {at ? `Remind me ${planLabel(at, now)}` : day === 0 && time ? "That time has passed" : "Pick a day and time"}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}

function Chip({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "h-10 rounded-xl border px-3 text-sm transition disabled:opacity-40",
        on ? "border-accent-text bg-accent-soft font-semibold text-fg" : "border-line text-fg/90 hover:bg-surface-2/60",
      )}
    >
      {children}
    </button>
  );
}
