import { isAddedWeight, isCardio, isTimed, isUnloaded, type TrackingMode } from "./types";

/** First time on an exercise: what to put in the empty boxes. */
export function startingHint(mode: TrackingMode, repMax: number | null): string {
  if (isCardio(mode)) return "First time? Go at a steady pace you can keep up, then enter your time and what the machine shows.";
  if (isTimed(mode)) return "First time? Hold as long as you can with good form, then enter the seconds.";
  if (isUnloaded(mode) || isAddedWeight(mode)) return "First time? Do as many good reps as you can, then enter them.";
  return `First time? Pick a weight you could lift about ${repMax ?? 12} times with good form.`;
}
