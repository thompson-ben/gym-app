"use client";

import { CONTACT_EMAIL, FOUNDER_NAME } from "@/lib/company";
import { useState } from "react";
import { trackDetail } from "@/lib/track";
import type { WeightUnit } from "@/lib/units";
import { ImportSheet } from "./ImportHistory";
import { LogPastWorkoutButton } from "./StartWorkoutButton";
import { Button, cx } from "./ui";

/**
 * Before a first workout: bring in the most recent sessions (pasted from Notes, or logged from
 * memory), so the first workout here already has last time's numbers beside every set.
 */
export function LogLastSessionCard({ workouts, unit, className }: { workouts: { id: string; name: string }[]; unit: WeightUnit; className?: string }) {
  const [pasting, setPasting] = useState(false);
  return (
    <section aria-labelledby="log-last-title" className={cx("rounded-3xl border border-line bg-surface p-4", className)}>
      <h2 id="log-last-title" className="font-semibold">Logging in Notes?</h2>
      <p className="mt-1 text-sm text-muted">
        Paste your last few workouts and Setmodo picks up where you left off: last time’s numbers beside every set, and it tells you when to add weight.
      </p>
      <Button
        variant="secondary"
        size="md"
        className="mt-3 w-full"
        onClick={() => {
          trackDetail("cta_click", "paste_from_notes");
          setPasting(true);
        }}
      >
        Paste from Notes
      </Button>
      <div className="mt-2" onClickCapture={() => trackDetail("cta_click", "log_last_session")}>
        <LogPastWorkoutButton workouts={workouts} variant="ghost" size="md" label="Or log your last session from memory" className="w-full" />
      </div>
      <ImportSheet open={pasting} onClose={() => setPasting(false)} unit={unit} from="notes" />
    </section>
  );
}

const SETUP_BODY = `Hi ${FOUNDER_NAME},

Here's my programme (screenshot attached, or typed below):



I train __ days a week.
`;

/** "Rather I set it up?": an email to the founder with a screenshot of their current programme. */
export function SetupHelp({ className }: { className?: string }) {
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Set up my Setmodo split")}&body=${encodeURIComponent(SETUP_BODY)}`;
  return (
    <p className={cx("rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted", className)}>
      <span className="font-medium text-fg">Rather I set it up?</span> Send me your programme (a screenshot of your Notes is fine) and I’ll build it
      for you, usually the same day. {FOUNDER_NAME}{" "}
      <a href={href} onClick={() => trackDetail("cta_click", "setup_help")} className="font-medium text-accent-text underline underline-offset-4">
        Send my programme
      </a>
    </p>
  );
}
