/**
 * The rest countdown on the iPhone lock screen and in the Dynamic Island (a Live Activity), in
 * the iOS app from 1.4. The native side is the RestActivity plugin in
 * ios/App/App/SceneDelegate.swift, and the lock-screen design is in ios/App/RestTimerWidget/.
 * iOS counts down by itself, so nothing has to run while the phone is locked; the app only
 * starts it, moves it when the rest changes (±15 s, restart) and ends it when the rest is
 * stopped or the workout closes. App builds without the plugin (before 1.4) ignore all of this.
 */

import { isNativeApp } from "./native";
import type { RestTimer } from "./timer";
import type { SessionDoc } from "./types";

export type RestActivityState = { startedAt: number; endsAt: number; workoutName: string; next: string };

/** What the lock screen should show, or null for nothing (pure, unit-tested). */
export function restActivityState(timer: RestTimer, closed: boolean, doc: Pick<SessionDoc, "template_name" | "exercises">): RestActivityState | null {
  if (!timer || closed) return null;
  const endsAt = timer.startedAt + timer.duration * 1000;
  if (endsAt <= timer.startedAt) return null;
  return { startedAt: timer.startedAt, endsAt, workoutName: doc.template_name || "Workout", next: nextSetLabel(doc) };
}

/**
 * "Bench Press · set 3" for the next set to do (the first unticked set of the first exercise
 * that isn't skipped), "Warm-up set 1" style for warm-ups, or "Last set done" when every set
 * is ticked.
 */
export function nextSetLabel(doc: Pick<SessionDoc, "exercises">): string {
  for (const e of doc.exercises) {
    if (e.skipped) continue;
    const sets = [...e.sets].sort((a, b) => a.position - b.position);
    const set = sets.find((s) => !s.completed_at);
    if (!set) continue;
    const n = sets.filter((s) => s.set_type === set.set_type && s.position <= set.position).length;
    return `${e.exercise_name} · ${set.set_type === "warmup" ? `warm-up set ${n}` : `set ${n}`}`;
  }
  return "Last set done";
}

type RestActivityPlugin = {
  show(opts: RestActivityState): Promise<{ shown: boolean }>;
  end(): Promise<void>;
};

// Wrapped in an object and never returned from an async function: a Capacitor plugin answers
// to every property, including "then", so awaiting the plugin object itself hangs.
let plugin: { p: RestActivityPlugin } | null = null;
async function activity(): Promise<{ p: RestActivityPlugin }> {
  if (!plugin) {
    const { registerPlugin } = await import("@capacitor/core");
    plugin = { p: registerPlugin<RestActivityPlugin>("RestActivity") };
  }
  return plugin;
}

/** Shows (or moves) the countdown on the lock screen. */
export async function showRestActivity(state: RestActivityState): Promise<void> {
  if (!isNativeApp()) return;
  // Already over, or about to be: nothing worth putting on the lock screen.
  if (state.endsAt - Date.now() < 2000) return;
  try {
    await (await activity()).p.show(state);
  } catch {
    /* an app build before 1.4, iOS before 16.2, or Live Activities turned off */
  }
}

/** Takes the countdown off the lock screen. */
export async function endRestActivity(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await (await activity()).p.end();
  } catch {
    /* nothing to end */
  }
}
