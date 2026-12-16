"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { formatSet } from "@/lib/format";
import { formatWeightValue, fromUnit, type WeightUnit } from "@/lib/units";
import { isAddedWeight, isTimed, isUnloaded, type PreviousSet, type SessionSet, type TrackingMode } from "@/lib/types";
import { MAX_REPS, MAX_SECONDS, isValidNumber, parseReps, parseWeight } from "@/lib/validation";
import { IconCheck } from "../icons";
import { cx } from "../styles";

export type SetRowHandle = { focusWeight: () => void; focusReps: () => void };

type Props = {
  set: SessionSet;
  label: string;
  ordinal: string;
  previous: PreviousSet | null;
  mode: TrackingMode;
  exerciseName: string;
  onChange: (patch: Partial<Pick<SessionSet, "weight_kg" | "reps">>) => void;
  onToggleDone: () => void;
  onOpenMenu: () => void;
  /** Where this set is in the exercise: confirmed, the next one to do, or later. */
  state: "done" | "current" | "upcoming";
  /** Display and input unit; the set itself is always stored in kg. */
  unit: WeightUnit;
  /** After a failed tick: the boxes still needed, outlined until they are filled. */
  missing?: "weight" | "reps" | "both" | null;
};

export const GRID_WITH_WEIGHT =
  "grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_3.25rem_2.75rem] min-[380px]:grid-cols-[2rem_minmax(0,1fr)_4.5rem_4rem_3rem] items-center gap-1 min-[380px]:gap-2";
export const GRID_REPS_ONLY =
  "grid grid-cols-[1.5rem_minmax(0,1fr)_3.75rem_2.75rem] min-[380px]:grid-cols-[2rem_minmax(0,1fr)_4.5rem_3rem] items-center gap-1 min-[380px]:gap-2";

const numberInput =
  "h-12 w-full rounded-xl border bg-field text-center text-[18px] font-medium tabular text-fg outline-none transition placeholder:text-faint placeholder:font-normal focus:border-accent-text/70 focus:ring-2 focus:ring-[var(--ring)]";

/** Edits a numeric value while typing; only valid values reach the session document. */
function useNumberField(value: number | null, parse: (s: string) => number | null, format: (n: number | null) => string) {
  const [text, setText] = useState(format(value));
  const [focused, setFocused] = useState(false);
  const [lastValue, setLastValue] = useState(value);
  if (!focused && value !== lastValue) {
    setLastValue(value);
    setText(format(value));
  }
  const parsed = parse(text);
  const invalid = parsed !== null && !isValidNumber(parsed);
  return { text, setText, focused, setFocused, invalid, parsed };
}

export const SetRow = forwardRef<SetRowHandle, Props>(function SetRow(
  { set, label, ordinal, previous, mode, exerciseName, onChange, onToggleDone, onOpenMenu, state, unit, missing = null },
  ref,
) {
  const weightRef = useRef<HTMLInputElement>(null);
  const repsRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({
    focusWeight: () => weightRef.current?.focus(),
    focusReps: () => repsRef.current?.focus(),
  }));
  const done = Boolean(set.completed_at);
  const weight = useNumberField(set.weight_kg, (t) => parseWeight(t, unit), (n) => formatWeightValue(n, unit));
  const timed = isTimed(mode);
  const parseAmount = (t: string) => parseReps(t, timed ? MAX_SECONDS : MAX_REPS);
  const reps = useNumberField(set.reps, parseAmount, (n) => (n === null ? "" : String(n)));
  const [flash, setFlash] = useState(false);
  // A second tap within this window is treated as the same tap (no confirm-then-undo).
  const lastToggle = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 600);
    return () => clearTimeout(t);
  }, [flash]);

  const showWeight = !isUnloaded(mode);
  const setName = `${exerciseName}, ${ordinal}`;
  const needWeight = (missing === "weight" || missing === "both") && set.weight_kg === null;
  const needReps = (missing === "reps" || missing === "both") && (set.reps === null || set.reps < 1);

  return (
    <div
      className={cx(
        showWeight ? GRID_WITH_WEIGHT : GRID_REPS_ONLY,
        "-mx-1 rounded-2xl border px-1 py-1 transition-colors",
        done ? "border-transparent bg-accent-soft" : state === "current" ? "border-line bg-surface-2/60" : "border-transparent",
      )}
      role="group"
      data-set-id={set.id}
      aria-label={`${setName}${done ? ", completed" : state === "current" ? ", next to do" : ""}`}
      aria-current={state === "current" ? "step" : undefined}
    >
      <button
        type="button"
        onClick={onOpenMenu}
        className={cx(
          "h-12 rounded-xl text-[15px] tabular transition hover:bg-surface-2",
          set.set_type === "warmup" ? "font-medium text-warn" : done ? "font-semibold text-accent-text" : "text-fg/90",
        )}
        aria-label={`${ordinal} options`}
      >
        {state === "current" ? <span aria-hidden="true" className="mr-0.5 text-[11px] text-muted">▸</span> : null}
        {label}
      </button>
      <div className="min-w-0 truncate text-center text-[13px] text-fg/85 tabular min-[380px]:text-[14px]" aria-label={previous ? `Previous: ${formatSet(mode, previous.weight_kg, previous.reps, unit)}` : "No previous set"}>
        {previous ? formatSet(mode, previous.weight_kg, previous.reps, unit) : <span className="text-faint">—</span>}
      </div>
      {showWeight ? (
        <input
          ref={weightRef}
          inputMode="decimal"
          enterKeyHint="next"
          autoComplete="off"
          aria-label={`${setName} ${isAddedWeight(mode) ? `added weight in ${unit}` : `weight in ${unit}`}`}
          aria-invalid={weight.invalid || undefined}
          placeholder={isAddedWeight(mode) ? "0" : unit}
          value={weight.text}
          onFocus={(e) => { weight.setFocused(true); e.currentTarget.select(); }}
          onBlur={() => {
            weight.setFocused(false);
            if (weight.invalid) weight.setText(formatWeightValue(set.weight_kg, unit));
          }}
          onChange={(e) => {
            weight.setText(e.target.value);
            const v = parseWeight(e.target.value, unit);
            if (v === null || isValidNumber(v)) onChange({ weight_kg: v === null ? null : fromUnit(v, unit) });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              repsRef.current?.focus();
            }
          }}
          className={cx(numberInput, "scroll-my-28", weight.invalid ? "border-danger" : needWeight ? "border-warn" : "border-line")}
        />
      ) : null}
      <input
        ref={repsRef}
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={`${setName} ${timed ? "seconds" : "reps"}`}
        aria-invalid={reps.invalid || undefined}
        placeholder={previous ? String(previous.reps) : timed ? "secs" : "reps"}
        value={reps.text}
        onFocus={(e) => { reps.setFocused(true); e.currentTarget.select(); }}
        onBlur={() => {
          reps.setFocused(false);
          if (reps.invalid) reps.setText(set.reps === null ? "" : String(set.reps));
        }}
        onChange={(e) => {
          reps.setText(e.target.value);
          const v = parseAmount(e.target.value);
          if (v === null || isValidNumber(v)) onChange({ reps: v });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!done) onToggleDone();
            e.currentTarget.blur();
          }
        }}
        className={cx(numberInput, "scroll-my-28", reps.invalid ? "border-danger" : needReps ? "border-warn" : "border-line")}
      />
      <button
        type="button"
        onClick={(e) => {
          if (e.timeStamp - lastToggle.current < 400) return;
          lastToggle.current = e.timeStamp;
          if (!done) setFlash(true);
          onToggleDone();
        }}
        aria-pressed={done}
        aria-label={done ? `${setName} completed. Tap to undo` : `Confirm ${setName}`}
        className={cx(
          "flex h-12 w-full items-center justify-center rounded-xl border transition",
          done ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-fg/80 hover:border-muted hover:text-fg",
          flash && "scale-105",
        )}
      >
        <IconCheck size={20} strokeWidth={done ? 2.75 : 1.75} />
      </button>
    </div>
  );
});
