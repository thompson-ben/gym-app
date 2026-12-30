"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  addExercise,
  addSet,
  applyTargetWeight,
  completeSet,
  moveExercise,
  removeExercise,
  removeSet,
  setExerciseNotes,
  setLighterOnPurpose,
  setSetType,
  setSkipped,
  substituteExercise,
  summarize,
  uncompleteSet,
  updateSet,
} from "@/lib/session/doc";
import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { hasUnsyncedChanges, removeRecord, type LocalRecord } from "@/lib/session/store";
import { adjustTimer, clockNow, startTimer } from "@/lib/timer";
import { estimateActiveKcal, healthWorkoutWindow } from "@/lib/health";
import { bodyKgRaw, caloriesEnabled, saveWorkoutToHealth } from "@/lib/native-health";
import { cancelFinishReminder, cancelRestAlert, finishReminderAt, restAlertAt, scheduleFinishReminder, scheduleRestAlert } from "@/lib/native-alerts";
import { endRestActivity, restActivityState, showRestActivity } from "@/lib/native-rest-activity";
import { supabaseBrowser } from "@/lib/supabase/client";
import { loadTargets } from "@/lib/targets";
import { friendlyError } from "@/lib/supabase/errors";
import { canBeLighter } from "@/lib/lighter";
import { isCardio, type Exercise, type PreviousPerformance, type SessionSet } from "@/lib/types";
import { ExercisePicker } from "../ExercisePicker";
import { cancelNextWorkoutReminder } from "@/lib/native-reminders";
import { PageTip } from "../PageTip";
import { WorkoutDateSheet } from "../WorkoutDateSheet";
import { IconAlert, IconChevronLeft, IconMore, IconPlus, IconTimer, IconX } from "../icons";
import { cx } from "../styles";
import { Button, ErrorNote, IconButton, Sheet, Toggle } from "../ui";
import { Wordmark } from "../Wordmark";
import { ExerciseCard } from "./ExerciseCard";
import { RestTimerBar } from "./RestTimer";
import { TargetSettingsSheet } from "./TargetSettingsSheet";
import { SyncBadge } from "./SyncBadge";
import { useSessionRecord } from "./useSessionRecord";
import { endsRound, nextInSuperset, supersetLabels, supersetRanges } from "@/lib/supersets";
import { trackDetail } from "@/lib/track";

type Picker = { mode: "add" } | { mode: "substitute"; entryId: string } | null;
type SetMenu = { entryId: string; set: SessionSet; ordinal: string } | null;

export default function Logger({ userId, initial, timeZone }: { userId: string; initial: LocalRecord; timeZone: string }) {
  const router = useRouter();
  const { record, recordRef, status, online, storageFailed, edit, patch, engine } = useSessionRecord(userId, initial);
  const doc = record.doc;
  const summary = useMemo(() => summarize(doc), [doc]);
  const allDone = summary.plannedSets > 0 && summary.completedSets >= summary.plannedSets;
  const hasPrevious = doc.exercises.some((e) => record.previous[e.exercise_id]);
  // An empty workout (e.g. a quick workout) opens straight into choosing exercises.
  const [picker, setPicker] = useState<Picker>(() =>
    initial.doc.exercises.length === 0 && initial.doc.status === "in_progress" ? { mode: "add" } : null,
  );
  const [exerciseMenu, setExerciseMenu] = useState<string | null>(null);
  const [setMenu, setSetMenu] = useState<SetMenu>(null);
  const [notesFor, setNotesFor] = useState<string | "session" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [notAtGymDismissed, setNotAtGymDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [lastRest, setLastRest] = useState(record.settings.defaultRestSeconds);
  const [targetsFor, setTargetsFor] = useState<string | null>(null);
  const newId = () => crypto.randomUUID();

  // Hide the bottom action bar while typing so the keyboard never covers inputs behind it.
  useEffect(() => {
    const onIn = (e: FocusEvent) => setInputFocused(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement);
    const onOut = () => setInputFocused(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  async function fetchPrevious(exerciseId: string) {
    if (!navigator.onLine || recordRef.current.previous[exerciseId]) return;
    const current = recordRef.current.doc;
    const { data } = await supabaseBrowser().rpc("previous_performance", {
      p_exercise_ids: [exerciseId],
      p_before: current.is_backdated ? current.started_at : null,
    });
    const row = (data as PreviousPerformance[] | null)?.[0];
    if (row) patch({ previous: { ...recordRef.current.previous, [exerciseId]: row } });
    return row;
  }

  /** Adds several exercises to this session, in the order they were chosen. */
  async function addExercises(exercises: Exercise[]) {
    setPicker(null);
    const fetched = await Promise.all(exercises.map((e) => fetchPrevious(e.id)));
    const previousMap = { ...recordRef.current.previous };
    exercises.forEach((e, i) => {
      const prev = fetched[i] ?? previousMap[e.id];
      if (prev) previousMap[e.id] = prev;
    });
    edit((d) => exercises.reduce((acc, e) => addExercise(acc, e, previousMap, newId), d));
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }), 50);
  }

  async function renameWorkout(name: string): Promise<string | null> {
    if (!navigator.onLine) return "Renaming needs a connection.";
    const { error } = await supabaseBrowser().rpc("rename_session", { p_session_id: doc.id, p_name: name });
    if (error) return friendlyError(error, "Could not rename the workout.");
    patch({ doc: { ...recordRef.current.doc, template_name: name.trim().slice(0, 60) } });
    setRenameOpen(false);
    return null;
  }

  async function pickExercise(exercise: Exercise) {
    const current = picker;
    setPicker(null);
    const prev = (await fetchPrevious(exercise.id)) ?? recordRef.current.previous[exercise.id];
    const previousMap = { ...recordRef.current.previous, ...(prev ? { [exercise.id]: prev } : {}) };
    if (current?.mode === "substitute") {
      let failed = false;
      edit((d) => {
        const r = substituteExercise(d, current.entryId, exercise, previousMap, newId);
        if ("error" in r) {
          failed = true;
          return d;
        }
        return r.doc;
      });
      if (failed) setNotice("This exercise already has confirmed sets. Add the new exercise instead, or undo those sets first.");
    } else {
      edit((d) => addExercise(d, exercise, previousMap, newId));
      setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }), 50);
    }
  }

  function startRest(seconds: number) {
    setLastRest(seconds);
    patch({ rest: startTimer(seconds, clockNow()) });
  }

  function complete(entryId: string, setId: string) {
    const entry = doc.exercises.find((e) => e.id === entryId);
    edit((d) => {
      const r = completeSet(d, entryId, setId, new Date());
      return "doc" in r ? r.doc : d;
    });
    const after = recordRef.current.doc;
    // The first ticked set: the "time to train" reminder (if any) has done its job.
    if (summary.completedSets === 0) void cancelNextWorkoutReminder();
    const rest = entry?.rest_seconds ?? record.settings.defaultRestSeconds;
    setLastRest(rest);
    // In a superset, rest only after the round, and go straight to the next exercise's set.
    if (record.settings.autoStartRest && endsRound(after, entryId)) startRest(rest);
    const next = nextInSuperset(after, entryId);
    if (next && next.entryId !== entryId) {
      setTimeout(() => document.querySelector(`[data-set-id="${next.setId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    }
  }

  const labels = supersetLabels(doc.exercises);
  const groups: ({ kind: "single"; index: number } | { kind: "superset"; from: number; to: number; letter: string })[] = [];
  const ranges = supersetRanges(doc.exercises);
  for (let i = 0; i < doc.exercises.length; i++) {
    const r = ranges.find(([a]) => a === i);
    if (r) {
      groups.push({ kind: "superset", from: r[0], to: r[1], letter: labels[i]!.slice(0, 1) });
      i = r[1];
    } else groups.push({ kind: "single", index: i });
  }

  function renderCard(i: number) {
    const entry = doc.exercises[i];
    return (
      <ExerciseCard
        key={entry.id}
        supersetLabel={labels[i]}
        entry={entry}
        previous={record.previous[entry.exercise_id]}
        timeZone={timeZone}
        onSetChange={(setId, p) => edit((d) => updateSet(d, entry.id, setId, p))}
        onComplete={(setId) => complete(entry.id, setId)}
        onUncomplete={(setId) => edit((d) => uncompleteSet(d, entry.id, setId))}
        onAddSet={(type) => edit((d) => addSet(d, entry.id, type, recordRef.current.previous, newId))}
        onRemoveSet={(setId) => edit((d) => removeSet(d, entry.id, setId))}
        onOpenMenu={() => setExerciseMenu(entry.id)}
        onOpenSetMenu={(set, ordinal) => setSetMenu({ entryId: entry.id, set, ordinal })}
        onUnskip={() => edit((d) => addSet(setSkipped(d, entry.id, false), entry.id, "working", recordRef.current.previous, newId))}
        target={record.targets?.[entry.id]}
        targetHidden={record.hiddenTargets?.includes(entry.id)}
        onHideTarget={() => patch({ hiddenTargets: [...(recordRef.current.hiddenTargets ?? []), entry.id] })}
        onUseTarget={(kg) => edit((d) => applyTargetWeight(d, entry.id, kg))}
        onSwap={() => setPicker({ mode: "substitute", entryId: entry.id })}
        onToggleLighter={(v) => void setLighter(entry.id, v)}
        unit={unit}
        onSetupTargets={entry.template_exercise_id && entry.tracking_mode === "weight_reps" ? () => setTargetsFor(entry.id) : undefined}
      />
    );
  }

  /** Lighter on purpose (migration 51): shown at once, saved straight to the server. */
  async function setLighter(exId: string, lighter: boolean) {
    setActionError(null);
    edit((d) => setLighterOnPurpose(d, exId, lighter));
    // A new exercise must reach the server before it can be flagged.
    await engine.current?.flush();
    const { error } = await supabaseBrowser().rpc("set_lighter_on_purpose", { p_session_exercise_id: exId, p_lighter: lighter });
    if (error) {
      edit((d) => setLighterOnPurpose(d, exId, !lighter));
      setActionError("Couldn’t save the lighter day. Check your connection and try again.");
    }
  }

  async function setAutoRest(value: boolean) {
    patch({ settings: { ...recordRef.current.settings, autoStartRest: value } });
    if (navigator.onLine) await supabaseBrowser().from("profiles").upsert({ id: userId, auto_start_rest: value }, { onConflict: "id" });
  }

  /** Moves this workout to the date it was actually performed and refreshes Previous for it. */
  async function changeDate(iso: string): Promise<string | null> {
    if (!navigator.onLine) return "Changing the date needs a connection.";
    if (!(await ownerSignedIn())) return "Sign in to the account that started this workout first.";
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.rpc("set_session_date", { p_session_id: doc.id, p_performed_at: iso });
    if (error) return friendlyError(error, "Could not change the date.");
    const ids = [...new Set(recordRef.current.doc.exercises.map((e) => e.exercise_id))];
    const prev = await supabase.rpc("previous_performance", { p_exercise_ids: ids, p_before: data.started_at });
    const previous = { ...recordRef.current.previous };
    if (!prev.error) {
      for (const id of ids) delete previous[id];
      for (const row of prev.data as PreviousPerformance[]) previous[row.exercise_id] = row;
    }
    patch({ doc: { ...recordRef.current.doc, started_at: data.started_at, is_backdated: true }, previous });
    setDateOpen(false);
    return null;
  }

  /** Finishing or discarding must only ever act as the account that owns this workout. */
  async function ownerSignedIn() {
    const { data } = await supabaseBrowser().auth.getSession();
    if (data.session?.user.id === userId) return true;
    setActionError("Sign in to the account that started this workout first. Your sets are kept on this device.");
    return false;
  }

  async function finish() {
    setBusy(true);
    setActionError(null);
    try {
      if (!(await ownerSignedIn())) return;
      const sync = engine.current;
      await sync?.flush();
      if (hasUnsyncedChanges(recordRef.current)) {
        setActionError(
          recordRef.current.conflict
            ? "Resolve the sync conflict first."
            : "Your latest sets have not reached the server yet. Check your connection; everything is kept on this device.",
        );
        return;
      }
      const supabase = supabaseBrowser();
      let { error } = await supabase.rpc("finish_session", { p_session_id: doc.id, p_expected_revision: recordRef.current.baseRevision });
      if (error?.message === "revision_mismatch") {
        await sync?.flush();
        ({ error } = await supabase.rpc("finish_session", { p_session_id: doc.id, p_expected_revision: recordRef.current.baseRevision }));
      }
      if (error) {
        setActionError(friendlyError(error, "Could not finish the workout. Your sets are safe; try again."));
        return;
      }
      sync?.stop();
      void cancelRestAlert();
      void endRestActivity();
      void cancelFinishReminder();
      // In the iOS app, when turned on in Profile: save it to Apple Health as strength training.
      const healthWindow = healthWorkoutWindow(recordRef.current.doc);
      if (healthWindow) {
        const kcal = caloriesEnabled() ? estimateActiveKcal(recordRef.current.doc, healthWindow, Number(bodyKgRaw()) || null) : 0;
        void saveWorkoutToHealth(doc.id, healthWindow, doc.template_name, kcal);
      }
      removeRecord(window.localStorage, userId, doc.id);
      router.replace(`/sessions/${doc.id}?finished=1`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  /** Discards the workout. savedForGym: an empty workout put aside until they're at the gym. */
  async function discard(savedForGym = false) {
    setBusy(true);
    setActionError(null);
    if (!(await ownerSignedIn())) {
      setBusy(false);
      return;
    }
    const { error } = await supabaseBrowser().rpc("discard_session", { p_session_id: doc.id });
    setBusy(false);
    if (error) {
      setActionError(friendlyError(error, "Could not discard the workout. Check your connection."));
      return;
    }
    engine.current?.stop();
    void cancelRestAlert();
    void endRestActivity();
    void cancelFinishReminder();
    removeRecord(window.localStorage, userId, doc.id);
    router.replace(savedForGym ? `/train?ready=${encodeURIComponent(doc.template_name)}` : "/train");
    router.refresh();
  }

  const menuEntry = doc.exercises.find((e) => e.id === exerciseMenu);
  const targetsEntry = doc.exercises.find((e) => e.id === targetsFor);
  const unit = record.settings.weightUnit ?? "kg";
  const notesEntry = notesFor && notesFor !== "session" ? doc.exercises.find((e) => e.id === notesFor) : null;
  const progress = summary.plannedSets ? summary.completedSets / summary.plannedSets : 0;
  const closed = status.kind === "closed";

  // In the iOS app, an alert when rest ends (sound, vibration, lock screen), moved or cancelled
  // whenever the rest changes or the workout closes.
  const restAt = restAlertAt(record.rest, closed);
  useEffect(() => {
    if (restAt) void scheduleRestAlert(restAt, doc.template_name);
    else void cancelRestAlert();
  }, [restAt, doc.template_name]);

  // In the iOS app (1.4+), the rest countdown on the lock screen and in the Dynamic Island.
  const live = restActivityState(record.rest, closed, doc);
  const liveKey = live ? `${live.startedAt}|${live.endsAt}|${live.workoutName}|${live.next}` : "";
  useEffect(() => {
    const state = liveKey ? restActivityState(recordRef.current.rest, false, recordRef.current.doc) : null;
    if (state) void showRestActivity(state);
    else void endRestActivity();
  }, [liveKey, recordRef]);

  // In the iOS app, "Forgot to tap Finish?" two hours after the last ticked set.
  const finishAt = finishReminderAt(doc.exercises, closed);
  useEffect(() => {
    if (finishAt) void scheduleFinishReminder(finishAt, doc.template_name);
    else void cancelFinishReminder();
  }, [finishAt, doc.template_name]);

  return (
    <div className={cx("mx-auto w-full max-w-xl px-4 sm:px-6", record.rest ? "pb-[calc(15rem+env(safe-area-inset-bottom))]" : "pb-[calc(11rem+env(safe-area-inset-bottom))]")}>
      <div className="sticky top-0 z-20 -mx-4 bg-bg px-4 pt-safe sm:-mx-6 sm:px-6">
        <div className="flex h-14 items-center justify-between gap-2">
          <Link href="/train" className="-ml-2 inline-flex h-11 items-center gap-0.5 rounded-2xl pr-2 pl-1 text-muted hover:text-fg" aria-label="Leave workout (it stays in progress)">
            <IconChevronLeft size={18} />
            <Wordmark size="md" className="text-fg" />
          </Link>
          <div className="flex items-center gap-1">
            <SyncBadge status={status} onRetry={() => engine.current?.flush()} signInHref={`/sign-in?next=${encodeURIComponent(`/workout/${doc.id}`)}`} />
            <IconButton label="Workout options" onClick={() => setMenuOpen(true)}>
              <IconMore />
            </IconButton>
          </div>
        </div>
      </div>

      <header className="pt-3 pb-4">
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">
          {doc.split_name ? `${doc.split_name} · ` : ""}Workout
        </p>
        <h1 className="mt-2 text-[30px] leading-[1.1] font-semibold tracking-[-0.03em]">{doc.template_name}</h1>
        <div className="mt-4 flex items-baseline justify-between gap-3 text-[15px] text-muted">
          <p>
            {doc.is_backdated
              ? `Past workout · ${formatDate(doc.started_at, timeZone, { weekday: "short", year: undefined })}, ${formatTime(doc.started_at, timeZone)}`
              : `In progress · started ${formatTime(doc.started_at, timeZone)}`}
          </p>
          <p className="shrink-0 tabular">
            <span className="text-fg">{summary.completedSets}</span> / {summary.plannedSets} sets
          </p>
        </div>
        <div
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3"
          role="progressbar"
          aria-label="Completed sets"
          aria-valuemin={0}
          aria-valuemax={summary.plannedSets}
          aria-valuenow={summary.completedSets}
        >
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>

      <div className="space-y-3">
        {doc.is_backdated ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-accent-text/30 bg-accent-soft px-4 py-3 text-sm">
            <p>
              Logging a past workout. It will be saved for{" "}
              <span className="font-medium">{formatDate(doc.started_at, timeZone, { weekday: "long" })}</span>.
            </p>
            <Button size="sm" variant="ghost" className="shrink-0" onClick={() => setDateOpen(true)}>Change</Button>
          </div>
        ) : null}
        {storageFailed ? (
          <Banner>This browser is not keeping a local copy (private mode or storage full). Stay online while logging so nothing is lost.</Banner>
        ) : null}
        {!online && status.kind !== "offline" ? <Banner tone="muted">You are offline. You can keep logging; sets stay on this device until you reconnect.</Banner> : null}
        {record.conflict ? (
          <div className="rounded-3xl border border-danger/40 bg-danger-soft p-4" role="alert">
            <p className="font-medium text-danger">This workout was also changed on another device or tab.</p>
            <p className="mt-1 text-sm text-muted">Choose which version to keep. The other one will be replaced.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => engine.current?.keepLocal()}>Keep this device’s version</Button>
              <Button variant="secondary" size="sm" onClick={() => engine.current?.useRemote()}>Use the other version</Button>
            </div>
          </div>
        ) : null}
        {closed ? (
          <div className="rounded-3xl border border-line bg-surface p-4" role="alert">
            <p className="font-medium">This workout was finished or discarded elsewhere.</p>
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => { removeRecord(window.localStorage, userId, doc.id); router.replace("/train"); }}>
              Back to Train
            </Button>
          </div>
        ) : null}
        {notice ? <Banner tone="muted" onDismiss={() => setNotice(null)}>{notice}</Banner> : null}
        {/* One short line each, so the first exercise is on screen when the workout opens. */}
        {!closed && doc.status === "in_progress" && !doc.is_backdated && doc.exercises.length > 0 && summary.completedSets === 0 && !notAtGymDismissed ? (
          <aside aria-label="Not at the gym yet?" className="flex items-center gap-1 rounded-2xl border border-line py-0.5 pr-1 pl-4 text-sm">
            <p className="min-w-0 flex-1 text-muted">Not at the gym yet?</p>
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0 text-accent-text"
              busy={busy}
              onClick={() => {
                trackDetail("cta_click", "save_for_gym", "/workout");
                void discard(true);
              }}
            >
              Save it for later
            </Button>
            <IconButton label="I’m at the gym" onClick={() => setNotAtGymDismissed(true)} className="shrink-0">
              <IconX size={18} />
            </IconButton>
          </aside>
        ) : null}

        {doc.exercises.length > 0 ? (
          <PageTip id="workout" title="Logging a set" compact>
            {doc.exercises.every((e) => isCardio(e.tracking_mode))
              ? "Enter your time and what the machine shows, then tick ✓."
              : hasPrevious
              ? "Last time’s weights are filled in. Add your reps, then tick ✓."
              : "Enter the weight and reps, then tick ✓ after each set."}
          </PageTip>
        ) : null}
        {groups.map((g) =>
          g.kind === "single" ? (
            renderCard(g.index)
          ) : (
            <section key={`superset-${g.from}`} aria-label={`Superset ${g.letter}`} className="space-y-3 rounded-[2rem] border-2 border-dashed border-accent-text/40 p-1.5">
              <p className="px-3 pt-2 text-xs font-semibold tracking-[0.12em] text-accent-text uppercase">Superset {g.letter} · back to back, rest after each round</p>
              {Array.from({ length: g.to - g.from + 1 }, (_, k) => renderCard(g.from + k))}
            </section>
          ),
        )}

        {doc.exercises.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line px-6 py-10 text-center text-muted">No exercises yet. Add the ones you are doing today.</div>
        ) : null}

        <Button variant="secondary" size="lg" className="w-full" onClick={() => setPicker({ mode: "add" })} disabled={closed}>
          <IconPlus size={18} /> Add exercise
        </Button>
        <p className="px-2 text-center text-xs text-faint">Changes here apply to this session only. Your workout template is not modified.</p>
      </div>

      {/* Bottom action area: rest timer and finish. Hidden while typing. */}
      <div className={cx("fixed inset-x-0 bottom-0 z-30 transition-transform duration-200", inputFocused && "translate-y-full")} aria-hidden={inputFocused || undefined}>
        <div className="mx-auto max-w-xl space-y-3 border-t border-line/70 bg-bg px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-lg sm:rounded-t-3xl sm:border-x sm:px-6">
          {record.rest ? (
            <RestTimerBar
              timer={record.rest}
              onStop={() => patch({ rest: null })}
              onAdjust={(delta) => patch({ rest: adjustTimer(recordRef.current.rest, delta, clockNow()) })}
              onRestart={() => startRest(record.rest?.duration ?? lastRest)}
            />
          ) : null}
          {allDone ? (
            <p role="status" className="text-center text-[15px]">
              <span className="font-semibold">All {summary.plannedSets} sets done.</span> <span className="text-muted">Finish to save your workout.</span>
            </p>
          ) : null}
          {/* One row: Finish, quiet until there is something to save (so it isn't the first thing a
              new user taps), with the rest timer beside it while no rest is running. */}
          <div className="flex gap-2">
            <Button
              variant={summary.completedSets > 0 ? "primary" : "secondary"}
              size="lg"
              className={cx("min-w-0 flex-1 text-[17px]", summary.completedSets === 0 && "bg-surface")}
              onClick={() => { setActionError(null); setFinishOpen(true); }}
              disabled={closed}
            >
              Finish workout
            </Button>
            {!record.rest ? (
              <Button variant="secondary" size="lg" className="shrink-0 bg-surface px-4" onClick={() => startRest(lastRest)} aria-label={`Start rest timer, ${lastRest} seconds`} disabled={closed}>
                <IconTimer size={18} /> {formatDuration(lastRest)}
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <ExercisePicker
        open={picker !== null}
        onClose={() => setPicker(null)}
        onPick={picker?.mode === "substitute" ? pickExercise : undefined}
        onPickMany={picker?.mode === "substitute" ? undefined : addExercises}
        title={picker?.mode === "substitute" ? "Substitute for this session" : doc.template_id ? "Add exercises to this session" : "Choose exercises"}
      />

      <Sheet open={menuEntry !== undefined} onClose={() => setExerciseMenu(null)} title={menuEntry?.exercise_name ?? ""}>
        {menuEntry ? (
          <MenuList
            items={[
              { label: "Add warm-up set", onClick: () => edit((d) => addSet(d, menuEntry.id, "warmup", recordRef.current.previous, newId)) },
              { label: menuEntry.notes ? "Edit note" : "Add note", onClick: () => setNotesFor(menuEntry.id) },
              { label: "Substitute exercise", hint: "For this session only", onClick: () => setPicker({ mode: "substitute", entryId: menuEntry.id }) },
              ...(menuEntry.template_exercise_id && menuEntry.tracking_mode === "weight_reps"
                ? [{ label: "Next-session targets", hint: record.targets?.[menuEntry.id] ? "On · change increment or turn off" : "Suggest a weight and reps to aim for", onClick: () => setTargetsFor(menuEntry.id) }]
                : []),
              ...(canBeLighter(menuEntry.tracking_mode)
                ? [
                    menuEntry.lighter_on_purpose
                      ? { label: "Not a lighter day", hint: "Counts towards your next target again", onClick: () => void setLighter(menuEntry.id, false) }
                      : { label: "Lighter on purpose", hint: "Won’t change your next target or “last time”", onClick: () => void setLighter(menuEntry.id, true) },
                  ]
                : []),
              menuEntry.skipped
                ? { label: "Unskip exercise", onClick: () => edit((d) => setSkipped(d, menuEntry.id, false)) }
                : { label: "Skip exercise", hint: "Unconfirmed sets are cleared", onClick: () => edit((d) => setSkipped(d, menuEntry.id, true)) },
              { label: "Move up", onClick: () => edit((d) => moveExercise(d, menuEntry.id, -1)), disabled: doc.exercises[0]?.id === menuEntry.id },
              { label: "Move down", onClick: () => edit((d) => moveExercise(d, menuEntry.id, 1)), disabled: doc.exercises.at(-1)?.id === menuEntry.id },
              {
                label: "Remove from this session",
                danger: true,
                disabled: menuEntry.sets.some((s) => s.completed_at),
                hint: menuEntry.sets.some((s) => s.completed_at) ? "Has confirmed sets. Undo them first." : undefined,
                onClick: () => edit((d) => removeExercise(d, menuEntry.id)),
              },
            ]}
            onDone={() => setExerciseMenu(null)}
          />
        ) : null}
      </Sheet>

      <Sheet open={setMenu !== null} onClose={() => setSetMenu(null)} title={setMenu ? capitalise(setMenu.ordinal) : ""}>
        {setMenu ? (
          <MenuList
            items={[
              setMenu.set.set_type === "working"
                ? { label: "Mark as warm-up set", onClick: () => edit((d) => setSetType(d, setMenu.entryId, setMenu.set.id, "warmup")) }
                : { label: "Mark as working set", onClick: () => edit((d) => setSetType(d, setMenu.entryId, setMenu.set.id, "working")) },
              { label: "Remove set", danger: true, onClick: () => edit((d) => removeSet(d, setMenu.entryId, setMenu.set.id)) },
            ]}
            onDone={() => setSetMenu(null)}
          />
        ) : null}
      </Sheet>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Workout">
        <div className="space-y-2">
          <Toggle
            label="Auto-start rest timer"
            description="Start the rest timer when you confirm a set."
            checked={record.settings.autoStartRest}
            onChange={setAutoRest}
          />
          <MenuList
            items={[
              { label: doc.notes ? "Edit workout note" : "Add workout note", onClick: () => setNotesFor("session") },
              { label: "Rename workout", onClick: () => setRenameOpen(true) },
              {
                label: "Change workout date",
                hint: doc.is_backdated ? undefined : "For a workout you did on an earlier day",
                onClick: () => setDateOpen(true),
              },
              { label: "Add exercise", onClick: () => setPicker({ mode: "add" }) },
              { label: "Discard workout", danger: true, onClick: () => setDiscardOpen(true) },
            ]}
            onDone={() => setMenuOpen(false)}
          />
        </div>
      </Sheet>

      <TargetSettingsSheet
        open={targetsEntry !== undefined}
        onClose={() => setTargetsFor(null)}
        exerciseName={targetsEntry?.exercise_name ?? ""}
        entryId={targetsEntry?.template_exercise_id ?? ""}
        hasRange={Boolean(targetsEntry?.rep_min && targetsEntry?.rep_max)}
        unit={unit}
        onSaved={async (enabled) => {
          const entry = targetsEntry;
          if (!entry) return;
          const rest = { ...recordRef.current.targets };
          delete rest[entry.id];
          if (!enabled) return patch({ targets: rest });
          const fresh = await loadTargets(
            supabaseBrowser(),
            [{ key: entry.id, exerciseId: entry.exercise_id, entryId: entry.template_exercise_id, mode: entry.tracking_mode, targetSets: entry.target_sets, repMin: entry.rep_min, repMax: entry.rep_max }],
            recordRef.current.doc.is_backdated ? recordRef.current.doc.started_at : null,
            unit,
          );
          patch({ targets: { ...rest, ...fresh }, hiddenTargets: (recordRef.current.hiddenTargets ?? []).filter((id) => id !== entry.id) });
        }}
      />

      <NameSheet
        key={renameOpen ? "rename-open" : "rename-closed"}
        open={renameOpen}
        initial={doc.template_name}
        onClose={() => setRenameOpen(false)}
        onSave={renameWorkout}
      />

      <WorkoutDateSheet
        open={dateOpen}
        onClose={() => setDateOpen(false)}
        title="Workout date"
        description="When did you do this workout? It will be saved for that date, and Previous will compare with the workout before it."
        initialIso={doc.started_at}
        confirmLabel="Save date"
        onConfirm={changeDate}
      />

      <NotesSheet
        key={notesFor ?? "none"}
        open={notesFor !== null}
        title={notesFor === "session" ? "Workout note" : `Note · ${notesEntry?.exercise_name ?? ""}`}
        initial={(notesFor === "session" ? doc.notes : notesEntry?.notes) ?? ""}
        onClose={() => setNotesFor(null)}
        onSave={(text) => {
          if (notesFor === "session") edit((d) => ({ ...d, notes: text || null }));
          else if (notesFor) edit((d) => setExerciseNotes(d, notesFor, text));
          setNotesFor(null);
        }}
      />

      <Sheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title={summary.completedSets ? "Finish workout?" : "No sets confirmed yet"}
        footer={
          summary.completedSets ? (
            <div className="flex gap-2">
              <Button variant="ghost" size="lg" className="flex-1" onClick={() => setFinishOpen(false)}>Keep logging</Button>
              <Button variant="primary" size="lg" className="flex-1" busy={busy} disabled={!online} onClick={finish}>Finish & save</Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="danger" size="lg" className="flex-1" onClick={() => { setFinishOpen(false); setDiscardOpen(true); }}>Discard</Button>
              <Button variant="primary" size="lg" className="flex-1" onClick={() => setFinishOpen(false)}>Continue</Button>
            </div>
          )
        }
      >
        {summary.completedSets ? (
          <div className="space-y-4">
            {doc.is_backdated ? (
              <p className="text-sm text-muted">
                Saved for <span className="text-fg">{formatDate(doc.started_at, timeZone, { weekday: "long" })}, {formatTime(doc.started_at, timeZone)}</span>
              </p>
            ) : null}
            <ul className="divide-y divide-line">
              {summary.exercises.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate">{e.name}</span>
                  <span className={cx("shrink-0 text-sm tabular", e.completed ? "text-accent-text" : "text-faint")}>
                    {e.completed ? `${e.completed} ${e.completed === 1 ? "set" : "sets"}` : e.skipped ? "Skipped" : "Not performed"}
                  </span>
                </li>
              ))}
            </ul>
            {summary.exercises.some((e) => e.unconfirmed && e.completed) || summary.exercises.some((e) => !e.completed && e.unconfirmed) ? (
              <p className="text-sm text-muted">
                Unconfirmed sets ({summary.exercises.reduce((n, e) => n + e.unconfirmed, 0)}) will not be saved. Only confirmed sets count as performed.
              </p>
            ) : null}
            {!online ? <p className="text-sm text-warn">You are offline. Everything is kept on this device; finish when you are back online.</p> : null}
            <ErrorNote>{actionError}</ErrorNote>
          </div>
        ) : (
          <p className="text-muted">
            A workout is saved only with at least one confirmed set. Prefilled weights do not count until you confirm them. Continue logging, or discard this workout.
          </p>
        )}
      </Sheet>

      <Sheet
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Discard this workout?"
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" size="lg" className="flex-1" onClick={() => setDiscardOpen(false)}>Cancel</Button>
            <Button variant="danger" size="lg" className="flex-1" busy={busy} onClick={() => void discard()}>Discard workout</Button>
          </div>
        }
      >
        <p className="text-muted">All sets logged in this session will be deleted. Your templates and past workouts are not affected.</p>
        {!online ? <p className="mt-3 text-sm text-warn">Discarding needs a connection.</p> : null}
        <div className="mt-3"><ErrorNote>{actionError}</ErrorNote></div>
      </Sheet>
    </div>
  );
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Banner({ children, tone = "warn", onDismiss }: { children: React.ReactNode; tone?: "warn" | "muted"; onDismiss?: () => void }) {
  return (
    <div role="status" className={cx("flex items-start gap-3 rounded-2xl px-4 py-3 text-sm", tone === "warn" ? "bg-danger-soft text-danger" : "bg-surface-2 text-muted")}>
      <IconAlert size={18} className="mt-0.5 shrink-0" />
      <p className="flex-1">{children}</p>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} className="font-medium text-fg">OK</button>
      ) : null}
    </div>
  );
}

type MenuItem = { label: string; hint?: string; danger?: boolean; disabled?: boolean; onClick: () => void };

function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.label}>
          <button
            type="button"
            disabled={item.disabled}
            onClick={() => {
              onDone();
              item.onClick();
            }}
            className={cx("flex min-h-13 w-full flex-col items-start justify-center py-2 text-left disabled:opacity-40", item.danger ? "text-danger" : "text-fg")}
          >
            <span className="font-medium">{item.label}</span>
            {item.hint ? <span className="text-sm text-muted">{item.hint}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function NotesSheet({ open, title, initial, onClose, onSave }: { open: boolean; title: string; initial: string; onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={<Button variant="primary" size="lg" className="w-full" onClick={() => onSave(text.trim())}>Save note</Button>}
    >
      <textarea
        aria-label={title}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={4}
        className="w-full rounded-2xl border border-line bg-surface-2 p-4 text-fg outline-none focus:ring-2 focus:ring-[var(--ring)]"
        placeholder="e.g. Seat position 4, felt strong"
      />
    </Sheet>
  );
}

function NameSheet({ open, initial, onClose, onSave }: { open: boolean; initial: string; onClose: () => void; onSave: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Rename workout">
      <form
        className="space-y-4 pb-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Give the workout a name.");
          setBusy(true);
          setError(await onSave(name));
          setBusy(false);
        }}
      >
        <input
          aria-label="Workout name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoFocus
          className="h-12 w-full rounded-2xl border border-line bg-field px-4 text-fg outline-none focus:ring-2 focus:ring-[var(--ring)]"
        />
        <p className="text-sm text-muted">Only this workout is renamed; your templates stay the same.</p>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save name</Button>
      </form>
    </Sheet>
  );
}
