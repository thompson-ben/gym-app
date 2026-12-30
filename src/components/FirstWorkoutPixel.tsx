"use client";

import { useEffect } from "react";
import { pixelFirstWorkout } from "@/lib/pixel";

/** Sends Meta's FirstWorkout event on the summary of someone's first finished workout. */
export function FirstWorkoutPixel() {
  useEffect(() => pixelFirstWorkout(), []);
  return null;
}
