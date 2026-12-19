"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { defaultRange, exerciseLabel, rangeEditor, rangeKind } from "@/lib/exercises";
import { formatDuration, formatTarget, humanize } from "@/lib/format";
import { supersetLabels } from "@/lib/supersets";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { isTimed, type Exercise } from "@/lib/types";
import { formatWeight, INCREMENT_RANGE, formatWeightValue, parseIncrement, type WeightUnit } from "@/lib/units";
import { ExercisePicker } from "../ExercisePicker";
import { IconArrowDown, IconArrowUp, IconEdit, IconLink, IconMinus, IconPlus, IconSwap, IconTrash } from "../icons";
import { cx } from "../styles";
import { Button, ErrorNote, Field, IconButton, Input, PageHeader, Sheet, Toggle, inputClass } from "../ui";

export type Entry = {
  id: string;
  position: number;
  target_sets: number;
  rep_min: number | null;
  rep_max: number | null;
  rest_seconds: number | null;
  notes: string | null;
  progression_enabled: boolean;
  progression_increment_kg: number | null;
  /** Done back to back with the next exercise (migration 29). */
  superset_next: boolean;
  exercise: Exercise;
};

const REST_OPTIONS = [null, 45, 60, 90, 120, 150, 180, 240, 300];

export function TemplateBuilder({
  splitId,
  splitName,
  template,
  initialEntries,
  defaultRest,
  unit,
}: {
  splitId: string;
  splitName: string;
  template: { id: string; name: string };
  initialEntries: Entry[];
  defaultRest: number;
  unit: WeightUnit;
}) {
  const router = useRouter();
  const supabase = supabaseBrowser();
  const [entries, setEntries] = useState(initialEntries);
  const [name, setName] = useState(template.name);
  const [renaming, setRenaming] = useState(false);
  const [picker, setPicker] = useState<{ replace?: string } | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const labels = supersetLabels(entries);

  async function run<T>(op: PromiseLike<{ error: { message: string } | null; data?: T | null }>, fallback?: () => void) {
    setSaving(true);
    const { error, data } = await op;
    setSaving(false);
    if (error) {
      setError(friendlyError(error));
      fallback?.();
      return null;
    }
    setError(null);
    return data ?? true;
  }

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await run(supabase.from("workout_templates").update({ name: name.trim() }).eq("id", template.id));
    if (ok) {
      setRenaming(false);
      router.refresh();
    }
  }

  async function pick(exercise: Exercise) {
    if (picker?.replace) {
      const id = picker.replace;
      const before = entries;
      // Reps, seconds and minutes of cardio don't carry over: swapping between them starts from the default range.
      const old = entries.find((e) => e.id === id);
      const reset = old && rangeKind(old.exercise.tracking_mode) !== rangeKind(exercise.tracking_mode) ? defaultRange(exercise.tracking_mode) : {};
      setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...reset, exercise } : e)));
      await run(supabase.from("template_exercises").update({ exercise_id: exercise.id, ...reset }).eq("id", id), () => setEntries(before));
      return;
    }
    const data = await run<Entry>(
      supabase
        .from("template_exercises")
        .insert({
          template_id: template.id,
          exercise_id: exercise.id,
          position: entries.length,
          target_sets: 2,
          // Cardio starts at 10–20 minutes, holds at 10–20 seconds, other exercises at 8–12 reps.
          ...defaultRange(exercise.tracking_mode),
        })
        .select("id, position, target_sets, rep_min, rep_max, rest_seconds, notes, progression_enabled, progression_increment_kg, superset_next")
        .single(),
    );
    if (data && data !== true) setEntries((list) => [...list, { ...(data as Entry), exercise }]);
  }

  async function update(
    id: string,
    patch: Partial<Pick<Entry, "target_sets" | "rep_min" | "rep_max" | "rest_seconds" | "notes" | "progression_enabled" | "progression_increment_kg" | "superset_next">>,
  ) {
    const before = entries;
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    await run(supabase.from("template_exercises").update(patch).eq("id", id), () => setEntries(before));
  }

  async function move(index: number, direction: -1 | 1) {
    const list = [...entries];
    const j = index + direction;
    [list[index], list[j]] = [list[j], list[index]];
    const before = entries;
    setEntries(list);
    setSaving(true);
    const results = await Promise.all(list.map((e, position) => supabase.from("template_exercises").update({ position }).eq("id", e.id)));
    setSaving(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      setError(friendlyError(failed.error));
      setEntries(before);
    }
  }

  async function remove(id: string) {
    const before = entries;
    setEntries((list) => list.filter((e) => e.id !== id));
    await run(supabase.from("template_exercises").delete().eq("id", id), () => setEntries(before));
  }

  return (
    <>
      <PageHeader
        back={{ href: `/splits/${splitId}`, label: splitName }}
        eyebrow={splitName}
        title={
          <button type="button" onClick={() => setRenaming(true)} className="group inline-flex items-center gap-2 text-left">
            {name}
            <IconEdit size={18} className="text-faint group-hover:text-muted" />
            <span className="sr-only">Rename workout</span>
          </button>
        }
        action={<span className="text-xs text-faint" role="status">{saving ? "Saving…" : "Changes save automatically"}</span>}
      />
      <p className="-mt-3 mb-5 text-sm text-muted">Edits apply to future sessions. Workouts already logged keep what they were.</p>
      <ErrorNote>{error}</ErrorNote>

      <ol className="mt-3 space-y-3">
        {entries.map((entry, i) => {
          const dupes = entries.filter((e) => e.exercise.id === entry.exercise.id).length > 1;
          const label = labels[i];
          const linked = entry.superset_next && i < entries.length - 1;
          return (
            <li
              key={entry.id}
              className={cx("rounded-3xl border bg-surface p-4", label ? "border-accent-text/50" : "border-line", linked && "relative")}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {label ? <p className="mb-1 text-xs font-semibold tracking-[0.12em] text-accent-text uppercase">Superset {label}</p> : null}
                  <h3 className="font-semibold">{exerciseLabel(entry.exercise)}</h3>
                  <p className="text-sm text-muted">
                    {humanize(entry.exercise.primary_muscle)} · {humanize(entry.exercise.equipment)}
                    {entry.exercise.owner_id ? " · custom" : ""}
                    {dupes ? " · appears more than once" : ""}
                  </p>
                </div>
                <div className="-mt-1 -mr-2 flex">
                  <IconButton label={`Move ${entry.exercise.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><IconArrowUp size={18} /></IconButton>
                  <IconButton label={`Move ${entry.exercise.name} down`} disabled={i === entries.length - 1} onClick={() => move(i, 1)}><IconArrowDown size={18} /></IconButton>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-2xl bg-surface-2" role="group" aria-label="Working sets">
                  <IconButton label="Fewer sets" disabled={entry.target_sets <= 1} onClick={() => update(entry.id, { target_sets: entry.target_sets - 1 })}><IconMinus size={16} /></IconButton>
                  <span className="min-w-14 text-center text-sm tabular" aria-live="polite">{entry.target_sets} {entry.target_sets === 1 ? "set" : "sets"}</span>
                  <IconButton label="More sets" disabled={entry.target_sets >= 20} onClick={() => update(entry.id, { target_sets: entry.target_sets + 1 })}><IconPlus size={16} /></IconButton>
                </div>
                <button type="button" onClick={() => setEditing(entry)} className="h-11 rounded-2xl bg-surface-2 px-4 text-sm tabular hover:bg-surface-3">
                  {formatTarget(null, entry.rep_min, entry.rep_max, entry.exercise.tracking_mode) || (isTimed(entry.exercise.tracking_mode) ? "Set time" : "Set reps")}
                </button>
                <button type="button" onClick={() => setEditing(entry)} className="h-11 rounded-2xl bg-surface-2 px-4 text-sm text-muted hover:bg-surface-3">
                  Rest {formatDuration(entry.rest_seconds ?? defaultRest)}{entry.rest_seconds ? "" : " (default)"}
                </button>
                {entry.progression_enabled ? (
                  <button type="button" onClick={() => setEditing(entry)} className="h-11 rounded-2xl border border-accent-text/40 px-3 text-sm text-accent-text hover:bg-surface-2">
                    Targets on{entry.progression_increment_kg ? ` · +${formatWeight(Number(entry.progression_increment_kg), unit)}` : ""}
                  </button>
                ) : null}
              </div>
              {entry.notes ? <p className="mt-3 text-sm text-muted italic">{entry.notes}</p> : null}

              <div className="mt-2 -mb-1 flex flex-wrap gap-1">
                <Button size="sm" variant="quiet" onClick={() => setEditing(entry)}><IconEdit size={15} /> Targets & notes</Button>
                <Button size="sm" variant="quiet" onClick={() => setPicker({ replace: entry.id })}><IconSwap size={15} /> Replace</Button>
                {i < entries.length - 1 ? (
                  <Button
                    size="sm"
                    variant="quiet"
                    className={linked ? "text-accent-text" : undefined}
                    aria-pressed={linked}
                    onClick={() => update(entry.id, { superset_next: !linked })}
                  >
                    <IconLink size={15} /> {linked ? "In a superset with next" : "Superset with next"}
                  </Button>
                ) : null}
                <Button size="sm" variant="quiet" className="text-danger hover:text-danger" onClick={() => remove(entry.id)}><IconTrash size={15} /> Remove</Button>
              </div>
            </li>
          );
        })}
      </ol>

      {entries.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line px-6 py-8 text-center text-muted">No exercises yet. Add the first one below.</div>
      ) : null}

      <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => setPicker({})}>
        <IconPlus size={18} /> Add exercise
      </Button>

      <ExercisePicker open={picker !== null} onClose={() => setPicker(null)} onPick={pick} title={picker?.replace ? "Replace exercise" : "Add exercise"} />

      <Sheet open={renaming} onClose={() => setRenaming(false)} title="Rename workout">
        <form onSubmit={rename} className="space-y-4 pb-2">
          <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus />}</Field>
          <Button type="submit" variant="primary" size="lg" className="w-full" busy={saving}>Save</Button>
        </form>
      </Sheet>

      {editing ? (
        <TargetsSheet
          key={editing.id}
          entry={editing}
          defaultRest={defaultRest}
          unit={unit}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            await update(editing.id, patch);
            setEditing(null);
          }}
        />
      ) : null}
    </>
  );
}

function TargetsSheet({
  entry,
  defaultRest,
  unit,
  onClose,
  onSave,
}: {
  entry: Entry;
  defaultRest: number;
  unit: WeightUnit;
  onClose: () => void;
  onSave: (patch: Partial<Entry>) => Promise<void>;
}) {
  const ed = rangeEditor(entry.exercise.tracking_mode);
  const shown = (n: number | null) => (n === null ? "" : String(Math.max(1, Math.round(n / ed.factor))));
  const [min, setMin] = useState(shown(entry.rep_min));
  const [max, setMax] = useState(shown(entry.rep_max));
  const [rest, setRest] = useState<number | null>(entry.rest_seconds);
  const [notes, setNotes] = useState(entry.notes ?? "");
  const [progress, setProgress] = useState(entry.progression_enabled);
  const [increment, setIncrement] = useState(entry.progression_increment_kg === null ? "" : formatWeightValue(Number(entry.progression_increment_kg), unit));
  const [error, setError] = useState<string | null>(null);
  const canProgress = entry.exercise.tracking_mode === "weight_reps";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const rmin = min ? Number(min) : null;
    const rmax = max ? Number(max) : null;
    const stored = (n: number | null) => (n === null ? null : n * ed.factor);
    const valid = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= ed.max);
    if (!valid(rmin) || !valid(rmax)) return setError(ed.error);
    if (rmin !== null && rmax !== null && rmin > rmax) return setError("The minimum cannot exceed the maximum.");
    const parsed = parseIncrement(increment, unit);
    const inc = "kg" in parsed ? parsed.kg : null;
    if (progress) {
      if (rmin === null || rmax === null) return setError("Targets need a rep range with a minimum and a maximum.");
      if ("error" in parsed) return setError(parsed.error);
      if (inc === null) return setError(`Choose a weight increment between ${INCREMENT_RANGE[unit].min} and ${INCREMENT_RANGE[unit].max} ${unit}.`);
    }
    void onSave({
      rep_min: stored(rmin),
      rep_max: stored(rmax),
      rest_seconds: rest,
      notes: notes.trim() || null,
      progression_enabled: progress && canProgress,
      progression_increment_kg: inc,
    });
  }

  return (
    <Sheet open onClose={onClose} title={exerciseLabel(entry.exercise)}>
      <form onSubmit={submit} className="space-y-4 pb-2">
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">{ed.legend}</legend>
          <div className="flex items-center gap-3">
            <Input aria-label={`Minimum ${ed.what}`} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} placeholder={ed.placeholders[0]} className="text-center" />
            <span className="text-muted">to</span>
            <Input aria-label={`Maximum ${ed.what}`} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder={ed.placeholders[1]} className="text-center" />
            {ed.unit ? <span className="text-muted">{ed.unit}</span> : null}
          </div>
          {ed.kind !== "reps" ? <p className="mt-1.5 text-xs text-faint">For one fixed time, enter it twice, e.g. {ed.kind === "cardio" ? "20 to 20" : "15 to 15"}.</p> : null}
        </fieldset>
        <Field label="Rest between sets">
          {(id) => (
            <select id={id} className={inputClass} value={rest ?? ""} onChange={(e) => setRest(e.target.value ? Number(e.target.value) : null)}>
              {REST_OPTIONS.map((r) => (
                <option key={r ?? "default"} value={r ?? ""}>{r ? formatDuration(r) : `Default (${formatDuration(defaultRest)})`}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Notes (optional)" hint="Shown when you log this exercise, e.g. seat height or tempo.">
          {(id, d) => (
            <textarea id={id} aria-describedby={d} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} className={cx(inputClass, "h-auto py-3")} />
          )}
        </Field>
        <fieldset className="rounded-2xl border border-line p-3">
          <legend className="px-1 text-sm font-medium text-muted">Next-session targets (optional)</legend>
          {canProgress ? (
            <>
              <Toggle
                checked={progress}
                onChange={setProgress}
                label="Suggest targets"
                description="When every working set reaches the top of the rep range, the next target adds your increment. Otherwise it keeps the weight and aims for more reps."
              />
              {progress ? (
                <Field
                  label={`Weight increment (${unit})`}
                  hint={unit === "lb" ? "What you add when you move up, e.g. 5 for a barbell or the next pin on a stack." : "What you add when you move up, e.g. 2.5 for a barbell or the next pin on a stack."}
                >
                  {(id, d) => (
                    <Input id={id} aria-describedby={d} inputMode="decimal" value={increment} onChange={(e) => setIncrement(e.target.value.replace(/[^\d.,]/g, ""))} placeholder={INCREMENT_RANGE[unit].example} />
                  )}
                </Field>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">Available for weight × reps exercises. Bodyweight, added-weight and timed exercises are not progressed automatically.</p>
          )}
        </fieldset>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" variant="primary" size="lg" className="w-full">Save</Button>
      </form>
    </Sheet>
  );
}
