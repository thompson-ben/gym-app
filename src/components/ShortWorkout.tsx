"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { SHORT_OPTIONS, shortPlan, type ShortEntry } from "@/lib/short-workout";
import type { TrackingMode } from "@/lib/types";
import { Button, ErrorNote, Sheet, cx } from "./ui";

type Row = {
  id: string;
  target_sets: number;
  rep_max: number | null;
  rest_seconds: number | null;
  superset_next: boolean | null;
  exercise: { name: string; variant: string | null; tracking_mode: TrackingMode } | null;
};

/**
 * "Short on time?" beside Start: picks 20, 30 or 45 minutes, shows exactly what is kept and
 * dropped, then starts that version. It still counts as the same workout.
 */
export function ShortWorkoutButton({ templateId, workoutName, className }: { templateId: string; workoutName: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx("h-10 text-sm font-medium text-accent-text underline-offset-4 hover:underline", className)}>
        Short on time?
      </button>
      {open ? <ShortSheet templateId={templateId} workoutName={workoutName} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ShortSheet({ templateId, workoutName, onClose }: { templateId: string; workoutName: string; onClose: () => void }) {
  const router = useRouter();
  const [entries, setEntries] = useState<ShortEntry[] | null>(null);
  const [minutes, setMinutes] = useState<number>(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionId = useRef(crypto.randomUUID());

  useEffect(() => {
    let live = true;
    void supabaseBrowser()
      .from("template_exercises")
      .select("id, target_sets, rep_max, rest_seconds, superset_next, exercise:exercises(name, variant, tracking_mode)")
      .eq("template_id", templateId)
      .order("position")
      .order("created_at")
      .then(({ data, error }) => {
        if (!live) return;
        if (error) return setError(friendlyError(error, "Could not load this workout."));
        setEntries(
          (data as unknown as Row[])
            .filter((r) => r.exercise)
            .map((r) => ({
              id: r.id,
              name: r.exercise!.name + (r.exercise!.variant ? ` · ${r.exercise!.variant}` : ""),
              trackingMode: r.exercise!.tracking_mode,
              targetSets: r.target_sets,
              repMax: r.rep_max,
              restSeconds: r.rest_seconds,
              supersetNext: Boolean(r.superset_next),
            })),
        );
      });
    return () => {
      live = false;
    };
  }, [templateId]);

  const plan = entries?.length ? shortPlan(entries, minutes) : null;

  async function start() {
    if (!plan || busy) return;
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().rpc("start_short_session", {
      p_session_id: sessionId.current,
      p_template_id: templateId,
      p_minutes: minutes,
      p_keep: plan.kept.map((k) => ({ id: k.id, sets: k.sets })),
    });
    if (error) {
      if (error.message === "membership_required") return router.push("/upgrade?reason=trial_ended");
      setBusy(false);
      return setError(friendlyError(error, "Could not start the workout."));
    }
    router.push(`/workout/${sessionId.current}`);
  }

  return (
    <Sheet open onClose={onClose} title="Short on time?">
      <div className="space-y-4 pb-2">
        <p className="text-muted">Keep the main lifts, drop the extras. It still counts as {workoutName}.</p>
        <div role="radiogroup" aria-label="Time you have" className="grid grid-cols-3 gap-2">
          {SHORT_OPTIONS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={minutes === m}
              onClick={() => setMinutes(m)}
              className={cx(
                "h-12 rounded-2xl border text-[15px] font-medium",
                minutes === m ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface-2 text-fg hover:text-fg",
              )}
            >
              {m} min
            </button>
          ))}
        </div>

        {!entries && !error ? <p className="text-sm text-muted">Loading…</p> : null}
        {entries && !entries.length ? <p className="text-sm text-muted">This workout has no exercises yet.</p> : null}
        {plan ? (
          plan.fits ? (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm">
              Good news: the full workout takes about {plan.fullMinutes} minutes, so there’s nothing to cut.
            </p>
          ) : (
            <div className="rounded-2xl border border-line px-4 py-3 text-sm" aria-live="polite">
              <p className="font-medium">About {plan.shortMinutes} minutes (full workout about {plan.fullMinutes})</p>
              <ul className="mt-2 space-y-1">
                {plan.kept.map((k) => (
                  <li key={k.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">✓ {k.name}</span>
                    <span className="shrink-0 text-muted tabular">
                      {k.sets} {k.sets === 1 ? "set" : "sets"}{k.sets < k.fromSets ? ` (of ${k.fromSets})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {plan.dropped.length ? <p className="mt-2 text-muted">Dropped today: {plan.dropped.join(", ")}.</p> : null}
            </div>
          )
        ) : null}

        <ErrorNote>{error}</ErrorNote>
        <Button variant="primary" size="lg" className="w-full" busy={busy} disabled={!plan} onClick={plan?.fits ? onClose : start}>
          {plan?.fits ? "OK" : `Start ${minutes}-minute version`}
        </Button>
      </div>
    </Sheet>
  );
}
