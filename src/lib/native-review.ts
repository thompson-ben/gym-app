/**
 * Asking happy lifters to rate the iOS app on the App Store, from app 1.4. The native side is the
 * AppReview plugin in ios/App/App/SceneDelegate.swift, which shows Apple's own rating sheet
 * (Apple decides whether it actually appears, and shows it at most 3 times a year). We only ask
 * straight after a finished workout, from the 5th one on, and rarely after that. App builds
 * without the plugin (before 1.4) and the website ignore all of this.
 */

import { isNativeApp } from "./native";

/** Finished workouts before the first ask: people who've stuck with it. */
export const FIRST_ASK_AT = 5;
/** Later asks need this many more finished workouts and this many days since the last ask. */
export const MORE_WORKOUTS = 30;
export const MIN_DAYS_BETWEEN = 120;

export type LastAsk = { at: number; count: number } | null;

/** Whether to ask now, after finishing a workout that brought the total to `completed` (pure, unit-tested). */
export function shouldAskForReview(completed: number, last: LastAsk, now: number): boolean {
  if (!Number.isFinite(completed) || completed < FIRST_ASK_AT) return false;
  if (!last) return true;
  return completed >= last.count + MORE_WORKOUTS && now - last.at >= MIN_DAYS_BETWEEN * 86_400_000;
}

const KEY = "setmodo:review-asked";

/** Reads the last ask saved on this device (pure apart from the storage passed in). */
export function readLastAsk(storage: Pick<Storage, "getItem">): LastAsk {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "null") as unknown;
    if (v && typeof v === "object" && Number.isFinite((v as { at: unknown }).at) && Number.isFinite((v as { count: unknown }).count)) {
      return { at: (v as { at: number }).at, count: (v as { count: number }).count };
    }
  } catch {
    /* ignore a damaged value */
  }
  return null;
}

type AppReviewPlugin = { request(): Promise<{ requested: boolean }> };

/** In the iOS app: asks iOS to show the App Store rating sheet, if it's time. Never throws. */
export async function maybeAskForReview(completed: number): Promise<void> {
  if (!isNativeApp()) return;
  const storage = window.localStorage;
  if (!shouldAskForReview(completed, readLastAsk(storage), Date.now())) return;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    // Kept in an object: a Capacitor plugin answers to "then", so awaiting it directly hangs.
    const plugin = { p: registerPlugin<AppReviewPlugin>("AppReview") };
    const { requested } = await plugin.p.request();
    if (requested) storage.setItem(KEY, JSON.stringify({ at: Date.now(), count: completed }));
  } catch {
    /* an app build before 1.4 */
  }
}
