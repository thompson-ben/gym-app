"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { validateCompletion, type CompleteError } from "@/lib/session/doc";
import { matchPrevious } from "@/lib/session/previous";
import { formatDate, formatSet, formatShortDate, formatTargetLong, repColumn, repUnit, weightLabel } from "@/lib/format";
import { formatWeight, type WeightUnit } from "@/lib/units";
import { formatTargetSets, targetMet, topOfRangeLastTime, topOfRangeNow } from "@/lib/progression";
import type { TargetInfo } from "@/lib/targets";
import { supabaseBrowser } from "@/lib/supabase/client";
import { startingHint } from "@/lib/first-time";
import { looksLighter, topWorkingWeight } from "@/lib/lighter";
import { isAddedWeight, isCardio, isTimed, isUnloaded, type PreviousPerformance, type SessionExercise, type SessionSet, type SetType } from "@/lib/types";
import { IconArrowUpRight, IconChevronDown, IconHistory, IconMinus, IconMore, IconPlus, IconSwap } from "../icons";
import { cx } from "../styles";
import { Button, IconButton, Spinner } from "../ui";
import { HoldTimer } from "./HoldTimer";
import { GRID_REPS_ONLY, GRID_WITH_WEIGHT, SetRow, type SetRowHandle } from "./SetRow";

type HistoryEntry = { session_id: string; completed_at: string; template_name: string; split_name: string | null; sets: PreviousPerformance["sets"] };

type Missing = "weight" | "reps" | "both" | null;

const COMPLETE_HINT: Record<CompleteError, string> = {
  reps_required: "Enter reps to confirm this set.",
  weight_required: "Enter a weight to confirm this set.",
  weight_and_reps_required: "Enter a weight and reps to confirm this set.",
  invalid: "Check the values for this set.",
};

export function ExerciseCard({
  entry,
  previous,
  timeZone,
  onSetChange,
  onComplete,
  onUncomplete,
  onAddSet,
  onRemoveSet,
  onOpenMenu,
  onOpenSetMenu,
  onUnskip,
  onToggleLighter,
  target,
  targetHidden,
  onHideTarget,
  onUseTarget,
  onSwap,
  onSetupTargets,
  unit,
  demo = false,
  supersetLabel = null,
}: {
  unit: WeightUnit;
  /** "A1", "A2"… when this exercise is part of a superset. */
  supersetLabel?: string | null;
  /** The signed-out demo (/try): example "last time" numbers, no links, menus, swaps or history. */
  demo?: boolean;
  /** Opens target settings for this entry; absent when targets are not available for it. */
  onSetupTargets?: () => void;
  target?: TargetInfo;
  targetHidden?: boolean;
  onHideTarget: () => void;
  onUseTarget: (weightKg: number) => void;
  onSwap: () => void;
  entry: SessionExercise;
  previous: PreviousPerformance | undefined;
  timeZone: string;
  onSetChange: (setId: string, patch: Partial<Pick<SessionSet, "weight_kg" | "reps">>) => void;
  onComplete: (setId: string) => void;
  onUncomplete: (setId: string) => void;
  onAddSet: (type: SetType) => void;
  onRemoveSet: (setId: string) => void;
  onOpenMenu: () => void;
  onOpenSetMenu: (set: SessionSet, ordinal: string) => void;
  onUnskip: () => void;
  /** Flags or unflags this exercise as lighter on purpose; absent in the demo. */
  onToggleLighter?: (lighter: boolean) => void;
}) {
  const [hint, setHint] = useState<{ setId: string; text: string; missing: Missing } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const rows = useRef(new Map<string, SetRowHandle>());
  const matched = matchPrevious(entry.sets, previous?.sets);
  const mode = entry.tracking_mode;
  const prescription = formatTargetLong(entry.target_sets, entry.rep_min, entry.rep_max, mode);
  const timed = isTimed(mode);
  const cardio = isCardio(mode);
  const done = entry.sets.filter((s) => s.completed_at).length;
  // An extra set beyond the plan can be removed in one tap while it is not confirmed (nothing
  // logged is lost). Any set can still be removed from its own menu (tap the set number).
  const lastSet = entry.sets.at(-1);
  const extra = entry.sets.filter((s) => s.set_type === "working").length > (entry.target_sets ?? 0);
  const removable = extra && entry.sets.length > 1 && lastSet && !lastSet.completed_at ? lastSet : null;
  const currentId = entry.sets.find((s) => !s.completed_at)?.id ?? null;
  const currentLabel = currentLabelFor(entry.sets, currentId);
  const shownTarget = target && target.exerciseId === entry.exercise_id && !targetHidden ? target : null;
  const unconfirmedWorking = entry.sets.filter((s) => s.set_type === "working" && !s.completed_at);
  const plan = { targetSets: entry.target_sets, repMin: entry.rep_min, repMax: entry.rep_max };
  const goal = shownTarget?.target ?? null;
  const targetsOn = Boolean(target && target.exerciseId === entry.exercise_id);
  // Without targets switched on, a factual nudge when last time reached the top of the range.
  const readyReps = !targetsOn ? topOfRangeLastTime(mode, plan, previous?.sets) : null;
  const hit: "target" | "top" | null = goal ? (targetMet(goal, entry.sets) ? "target" : null) : topOfRangeNow(mode, plan, entry.sets) ? "top" : null;
  // Celebrate the moment it happens (not when a finished exercise is reloaded).
  const [prevHit, setPrevHit] = useState(hit);
  const [celebrating, setCelebrating] = useState(false);
  if (hit !== prevHit) {
    setPrevHit(hit);
    if (hit && !prevHit) setCelebrating(true);
  }
  useEffect(() => {
    if (!celebrating) return;
    const t = setTimeout(() => setCelebrating(false), 3500);
    return () => clearTimeout(t);
  }, [celebrating]);
  let workingIndex = 0;
  let warmupIndex = 0;
  const lighter = Boolean(entry.lighter_on_purpose);
  const suggestLighter = !lighter && !demo && Boolean(onToggleLighter) && looksLighter(mode, entry.sets, previous?.sets);
  const lighterDay = previous?.lighter ?? null;
  const lighterTop = lighterDay ? topWorkingWeight(lighterDay.sets) : null;

  async function toggleHistory() {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (!next || history) return;
    setHistoryError(null);
    const { data, error } = await supabaseBrowser().rpc("exercise_history", { p_exercise_id: entry.exercise_id });
    if (error) setHistoryError(navigator.onLine ? "Could not load history." : "History needs a connection. Last session is shown in the Previous column.");
    else setHistory((data as HistoryEntry[]).slice(0, 6));
  }

  function tryComplete(set: SessionSet) {
    if (set.completed_at) {
      onUncomplete(set.id);
      setHint(null);
      return;
    }
    const result = validateCompletion(entry, set);
    if ("error" in result) {
      const text =
        cardio && result.error === "reps_required" ? "Enter your time to confirm this set, e.g. 12 for 12 minutes or 12:30."
        : cardio ? "Check the time and the number from the machine for this set."
        : timed && result.error === "reps_required" ? "Enter the seconds you held to confirm this set."
        : timed && result.error === "weight_and_reps_required" ? "Enter a weight and the seconds you held to confirm this set."
        : COMPLETE_HINT[result.error];
      const missing: Missing = result.error === "weight_and_reps_required" ? "both" : result.error === "weight_required" ? "weight" : result.error === "reps_required" ? "reps" : null;
      setHint({ setId: set.id, text, missing });
      const row = rows.current.get(set.id);
      if (result.error === "weight_required" || result.error === "weight_and_reps_required") row?.focusWeight();
      else row?.focusReps();
      return;
    }
    setHint(null);
    onComplete(set.id);
  }

  if (entry.skipped && done === 0) {
    return (
      <section aria-label={entry.exercise_name} className="flex items-center justify-between gap-3 rounded-3xl border border-dashed border-line px-4 py-3">
        <div className="min-w-0">
          <h3 className="truncate font-medium text-muted line-through decoration-faint">{entry.exercise_name}</h3>
          <p className="text-sm text-faint">Skipped this session</p>
        </div>
        <Button size="sm" variant="quiet" onClick={onUnskip}>Undo</Button>
      </section>
    );
  }

  return (
    <section
      aria-label={entry.exercise_name}
      className={cx(
        "relative rounded-3xl border bg-surface p-3 transition-colors min-[380px]:p-4 sm:p-5",
        hit ? "border-accent-text/60" : "border-line",
      )}
    >
      {celebrating ? <Burst /> : null}
      <header className="flex items-start justify-between gap-2 px-1">
        <div className="min-w-0 pt-0.5">
          <h3 className="text-[20px] leading-snug font-medium tracking-[-0.01em]">
            {supersetLabel ? (
              <span className="mr-2 inline-flex h-7 min-w-9 items-center justify-center rounded-lg bg-accent-soft px-1.5 align-[2px] text-sm font-semibold text-accent-text">
                <span className="sr-only">Superset </span>
                {supersetLabel}
              </span>
            ) : null}
            {entry.exercise_name}
          </h3>
          <p className="mt-0.5 text-[15px] text-muted">
            {prescription}
            {entry.skipped ? <span className="text-warn"> · Skipped</span> : null}
          </p>
          {previous && demo ? (
            <p className="mt-3 text-[15px] text-accent-text">Last time (example): {formatShortDate(previous.completed_at, timeZone)} · {previous.template_name}</p>
          ) : previous ? (
            <Link
              href={`/progress/${entry.exercise_id}`}
              className="mt-3 inline-flex items-center gap-1 text-[15px] text-accent-text underline-offset-4 hover:underline"
              aria-label={`Last performed ${formatDate(previous.completed_at, timeZone)} in ${previous.template_name}. Open full history`}
            >
              Last: {formatShortDate(previous.completed_at, timeZone)} · {previous.template_name}
              <IconArrowUpRight size={15} />
            </Link>
          ) : (
            <p className="mt-3 text-[15px] text-faint">
              {startingHint(mode, entry.rep_max)}
            </p>
          )}
        </div>
        {!demo ? (
          <IconButton label={`${entry.exercise_name} options`} onClick={onOpenMenu} className="-mt-1 -mr-2">
            <IconMore />
          </IconButton>
        ) : null}
      </header>

      {lighterDay && !demo ? (
        <p className="mx-1 mt-2 text-sm text-muted">
          {lighterDay.only
            ? `Last time (${formatShortDate(lighterDay.completed_at, timeZone)}) was a lighter day on purpose.`
            : `${formatShortDate(lighterDay.completed_at, timeZone)} was a lighter day${lighterTop !== null ? ` (${formatWeight(lighterTop, unit)})` : ""}, so this shows your usual numbers.`}
        </p>
      ) : null}

      {lighter && onToggleLighter ? (
        <div className="mx-1 mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm">
          <p>
            <span className="font-medium">Lighter on purpose</span>
            <span className="text-muted"> · won’t change your next target</span>
          </p>
          <button type="button" className="shrink-0 text-muted underline underline-offset-4" onClick={() => onToggleLighter(false)}>
            Undo
          </button>
        </div>
      ) : suggestLighter && onToggleLighter ? (
        <div className="mx-1 mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm">
          <p className="text-muted">Lighter than last time. On purpose?</p>
          <Button size="sm" variant="secondary" className="shrink-0" onClick={() => onToggleLighter(true)}>
            Yes, lighter day
          </Button>
        </div>
      ) : null}

      {readyReps ? (
        <div className="mx-1 mt-3 rounded-xl border border-accent-text/40 bg-accent-soft px-3 py-2.5 text-sm">
          <p>
            <span className="font-medium text-fg">{isUnloaded(mode) ? "Ready to progress." : "Ready to go heavier."}</span>{" "}
            <span className="text-muted">
              Last time every working set reached {readyReps} {repUnit(mode)}, the top of your range.
              {isUnloaded(mode) ? " Try holding longer or a harder progression." : ""}
            </span>
          </p>
          {onSetupTargets ? (
            <button type="button" onClick={onSetupTargets} className="mt-1 h-9 font-medium text-accent-text underline-offset-4 hover:underline">
              Suggest a target weight
            </button>
          ) : null}
        </div>
      ) : null}

      {shownTarget?.target ? (
        <div className="mx-1 mt-3 rounded-xl border border-dashed border-accent-text/50 px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <p>
              <span className="mr-2 text-xs font-semibold tracking-[0.12em] text-accent-text uppercase">Target</span>
              <span className="font-medium tabular">{formatTargetSets(shownTarget.target, unit)}</span>
            </p>
            <span className="flex shrink-0">
              {onSetupTargets ? (
                <button type="button" onClick={onSetupTargets} className="-my-2 h-10 px-1 text-sm text-muted hover:text-fg">Adjust</button>
              ) : null}
              <button type="button" onClick={onHideTarget} className="-my-2 h-10 px-1 text-sm text-muted hover:text-fg">Hide</button>
            </span>
          </div>
          <p className="mt-0.5 text-sm text-muted">
            {shownTarget.target.reason}
            {shownTarget.target.basis.sameEntry
              ? ""
              : ` Based on ${shownTarget.target.basis.workoutName}, ${formatShortDate(shownTarget.target.basis.completedAt, timeZone)}.`}
            {shownTarget.target.basis.provisional ? " First target from one session, so go with what feels right." : ""}
          </p>
          {unconfirmedWorking.some((s) => s.weight_kg !== shownTarget.target!.weightKg) ? (
            <Button size="sm" variant="ghost" className="-ml-2 mt-1 text-accent-text" onClick={() => onUseTarget(shownTarget.target!.weightKg)}>
              Use {formatWeight(shownTarget.target.weightKg, unit)} for remaining sets
            </Button>
          ) : null}
        </div>
      ) : shownTarget?.note ? (
        <p className="mx-1 mt-2 text-sm text-faint">
          No target: {shownTarget.note}{" "}
          <button type="button" onClick={onHideTarget} className="text-muted underline underline-offset-4">Hide</button>
        </p>
      ) : null}

      {entry.template_notes ? <p className="mx-1 mt-2 rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">{entry.template_notes}</p> : null}
      {entry.notes ? <p className="mx-1 mt-2 text-sm text-muted italic">Note: {entry.notes}</p> : null}

      <div className="mt-5">
        <div className={cx(isUnloaded(mode) ? GRID_REPS_ONLY : GRID_WITH_WEIGHT, "pb-2 text-[14px] font-medium text-muted")} aria-hidden="true">
          <span className="text-center">Set</span>
          <span className="text-center">Previous</span>
          {cardio ? <span className="text-center">{repColumn(mode)}</span> : null}
          {!isUnloaded(mode) ? <span className="text-center">{weightLabel(mode, unit)}</span> : null}
          {!cardio ? <span className="text-center">{repColumn(mode)}</span> : null}
          <span className="text-center">Done</span>
        </div>
        <div className="space-y-2">
          {entry.sets.map((set, i) => {
            const isWarmup = set.set_type === "warmup";
            const n = isWarmup ? ++warmupIndex : ++workingIndex;
            const ordinal = isWarmup ? `warm-up set ${n}` : `set ${n}`;
            return (
              <Fragment key={set.id}>
              <SetRow
                ref={(handle) => {
                  if (handle) rows.current.set(set.id, handle);
                  else rows.current.delete(set.id);
                }}
                set={set}
                label={isWarmup ? `W${n > 1 ? n : ""}` : String(n)}
                ordinal={ordinal}
                previous={matched[i]}
                mode={mode}
                exerciseName={entry.exercise_name}
                onChange={(patch) => onSetChange(set.id, patch)}
                onToggleDone={() => tryComplete(set)}
                onOpenMenu={() => onOpenSetMenu(set, ordinal)}
                state={set.completed_at ? "done" : set.id === currentId ? "current" : "upcoming"}
                unit={unit}
                missing={hint?.setId === set.id ? hint.missing : null}
              />
              {/* Right under the set it is about, not below the whole exercise. */}
              {hint?.setId === set.id ? <p role="alert" className="px-1 text-sm text-warn">{hint.text}</p> : null}
              </Fragment>
            );
          })}
        </div>
        <div aria-live="polite">
          {hit ? (
            <p className={cx("mt-3 flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm", celebrating && "sm-pop")}>
              <span aria-hidden="true" className="text-base leading-5">{hit === "target" ? "🎯" : "🔥"}</span>
              <span>
                <span className="font-semibold text-fg">{hit === "target" ? "Target hit!" : "Top of your range!"}</span>{" "}
                <span className="text-muted">
                  {hit === "target" && goal
                    ? `Every set at ${formatTargetSets(goal, unit)} or better.`
                    : `Every working set reached ${entry.rep_max} ${repUnit(mode)}. ${
                        isUnloaded(mode) ? "Time to hold longer or try a harder progression." : timed ? "Time to add weight next session." : "Time to go heavier next session."
                      }`}
                </span>
              </span>
            </p>
          ) : null}
        </div>
        {timed && !cardio && !entry.skipped ? (
          <HoldTimer
            exerciseName={entry.exercise_name}
            setLabel={currentLabel}
            target={{ min: entry.rep_min, max: entry.rep_max }}
            onStop={(seconds) => currentId && onSetChange(currentId, { reps: seconds })}
          />
        ) : null}
        {isAddedWeight(mode) ? <p className="mt-2 px-1 text-xs text-faint">+{unit} is load added to your bodyweight. Leave 0 for bodyweight only.</p> : null}
        {cardio ? (
          <p className="mt-2 px-1 text-xs text-faint">
            Time is minutes, e.g. 12 or 12:30. {mode === "cardio_distance" ? "Km" : "Cal"} is what the machine shows, if it shows it. For intervals, log each one as a set.
          </p>
        ) : null}
        {timed && !cardio ? <p className="mt-2 px-1 text-xs text-faint">Secs is how long you held each set. Use the timer or type it in, then tick to confirm.</p> : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="quiet" onClick={() => onAddSet("working")}>
            <IconPlus size={16} /> Add set
          </Button>
          {removable ? (
            <Button size="sm" variant="quiet" onClick={() => onRemoveSet(removable.id)} aria-label={`Remove the last set of ${entry.exercise_name}`}>
              <IconMinus size={16} /> Remove
            </Button>
          ) : null}
          {done === 0 && !demo ? (
            <Button size="sm" variant="quiet" onClick={onSwap} aria-label={`Swap ${entry.exercise_name} for another exercise this session`}>
              <IconSwap size={16} /> Swap
            </Button>
          ) : null}
        </div>
        {!demo ? (
          <Button size="sm" variant="quiet" onClick={toggleHistory} aria-expanded={historyOpen}>
            <IconHistory size={16} /> History
            <IconChevronDown size={16} className={cx("transition", historyOpen && "rotate-180")} />
          </Button>
        ) : null}
      </div>

      {historyOpen ? (
        <div className="mt-2 border-t border-line px-1 pt-3">
          {historyError ? <p className="text-sm text-muted">{historyError}</p> : null}
          {!history && !historyError ? <div className="flex justify-center py-3 text-muted"><Spinner /></div> : null}
          {history && history.length === 0 ? <p className="text-sm text-muted">No completed sessions for this exercise yet.</p> : null}
          {history && history.length > 0 ? (
            <ol className="space-y-3">
              {history.map((h) => (
                <li key={h.session_id}>
                  <p className="text-sm">
                    <span className="font-medium">{formatDate(h.completed_at, timeZone)}</span>{" "}
                    <span className="text-muted">· {h.template_name}{h.split_name ? ` · ${h.split_name}` : ""}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted tabular">
                    {h.sets.map((s, i) => (
                      <span key={i} className={cx("mr-3 inline-block", s.set_type === "warmup" && "text-faint")}>
                        {s.set_type === "warmup" ? "W " : ""}
                        {formatSet(mode, s.weight_kg, s.reps, unit)}
                      </span>
                    ))}
                  </p>
                </li>
              ))}
            </ol>
          ) : null}
          <Link href={`/progress/${entry.exercise_id}`} className="mt-3 inline-block text-sm font-medium text-accent-text">
            Full history and progress
          </Link>
        </div>
      ) : null}
    </section>
  );
}

/** "set 2" or "warm-up set 1" for the next set to do, numbered as in the list. */
function currentLabelFor(sets: SessionSet[], id: string | null): string | null {
  const set = sets.find((s) => s.id === id);
  if (!set) return null;
  const n = sets.filter((s) => s.set_type === set.set_type && s.position <= set.position).length;
  return set.set_type === "warmup" ? `warm-up set ${n}` : `set ${n}`;
}

/** A short, decorative burst when an exercise target is hit. Skipped with reduced motion. */
function Burst() {
  return (
    <span aria-hidden="true" className="sm-burst pointer-events-none absolute inset-x-0 top-1/2 flex justify-center">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} style={{ ["--a" as string]: `${i * 36}deg` }} className={cx("absolute h-2 w-2 rounded-full", i % 2 ? "bg-accent" : "bg-fg/70")} />
      ))}
    </span>
  );
}

