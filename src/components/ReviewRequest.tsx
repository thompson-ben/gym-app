"use client";

import { useEffect } from "react";
import { maybeAskForReview } from "@/lib/native-review";

/** After a finished workout in the iOS app: maybe asks for an App Store rating (see native-review.ts). */
export function ReviewRequest({ completed }: { completed: number }) {
  useEffect(() => {
    // A moment after the summary appears, so they see their workout first.
    const id = window.setTimeout(() => void maybeAskForReview(completed), 2500);
    return () => window.clearTimeout(id);
  }, [completed]);
  return null;
}
