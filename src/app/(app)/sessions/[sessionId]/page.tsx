import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SessionView, type SessionInsights } from "@/components/SessionView";
import { FirstWorkoutPixel } from "@/components/FirstWorkoutPixel";
import { ReviewRequest } from "@/components/ReviewRequest";
import { SurveyCard } from "@/components/SurveyCard";
import { TrialNudge } from "@/components/billing/TrialNudge";
import { MEMBERSHIP_COLUMNS, membershipState, type MembershipRow } from "@/lib/billing/membership";
import { workoutMinutes } from "@/lib/health";
import { isNativeRequest } from "@/lib/native-server";
import type { HistorySession } from "@/lib/progress";
import { compareWithPrevious, recordsFor } from "@/lib/records";
import { requireUser, viewerTimeZone, viewerUnit } from "@/lib/supabase/server";
import { surveyFor } from "@/lib/surveys";
import { loadTargets } from "@/lib/targets";
import type { GroupDoc } from "@/lib/group";
import type { SessionDoc } from "@/lib/types";
import type { WeightUnit } from "@/lib/units";

export const metadata: Metadata = { title: "Workout" };

export default async function SessionPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ finished?: string }> }) {
  const { sessionId } = await params;
  const { finished } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("session_document", { p_session_id: sessionId });
  if (error) throw error;
  if (!data) notFound();
  const doc = data as SessionDoc;
  if (doc.status === "in_progress") redirect(`/workout/${sessionId}`);
  if (doc.status === "discarded") notFound();

  const justFinished = finished === "1";
  const [timeZone, unit, together, survey, membership] = await Promise.all([
    viewerTimeZone(),
    viewerUnit(),
    togetherFor(supabase, doc.id),
    // Mid-trial "how's it going?", only straight after finishing (migration 19).
    justFinished ? supabase.rpc("my_survey_prompts").then(({ data, error }) => (error ? null : surveyFor("finished", (data as string[] | null) ?? []))) : null,
    justFinished ? supabase.from("memberships").select(MEMBERSHIP_COLUMNS).maybeSingle().then(({ data }) => membershipState(data as MembershipRow)) : null,
  ]);
  const insights = await insightsFor(supabase, doc, unit);
  // Straight after the first workout of a free trial: a gentle "here's what it costs" (not a block).
  const trialNudge =
    justFinished && insights.firstWorkout && membership?.kind === "trial" ? (
      <TrialNudge state={membership} when="first" native={await isNativeRequest()} timeZone={timeZone} className="mb-4" />
    ) : null;
  // In the iOS app, from the 5th finished workout: maybe Apple's rating sheet (not over a survey).
  const askForReview = justFinished && !survey && typeof insights.completedWorkouts === "number" && (await isNativeRequest());
  return (
    <>
      {justFinished && insights.firstWorkout ? <FirstWorkoutPixel /> : null}
      {askForReview ? <ReviewRequest completed={insights.completedWorkouts as number} /> : null}
      <SessionView
      doc={doc}
      timeZone={timeZone}
      unit={unit}
      together={together}
      justFinished={justFinished}
      insights={insights}
      survey={survey ? <SurveyCard question={survey} className="mb-4" /> : null}
      trialNudge={trialNudge}
      />
    </>
  );
}

/** The group a workout was done with, if any, and who else was in it. */
async function togetherFor(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], sessionId: string) {
  const { data } = await supabase.from("workout_sessions").select("group_workout_id").eq("id", sessionId).maybeSingle();
  const groupId = (data as { group_workout_id?: string | null } | null)?.group_workout_id;
  if (!groupId) return null;
  const { data: group } = await supabase.rpc("group_workout_document", { p_group_id: groupId });
  // Left or removed since: the workout is still theirs, the group just isn't shown.
  if (!group) return null;
  return { groupId, names: (group as GroupDoc).members.filter((m) => !m.is_me).map((m) => m.display_name) };
}

/**
 * Records, like-for-like changes and next targets, all derived from current history so they
 * stay correct after any workout is edited, re-dated or deleted.
 */
async function insightsFor(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], doc: SessionDoc, unit: WeightUnit): Promise<SessionInsights> {
  const performed = [...new Map(doc.exercises.filter((e) => e.sets.some((s) => s.set_type === "working")).map((e) => [e.exercise_id, e])).values()];
  const [histories, others, targets] = await Promise.all([
    Promise.all(performed.map((e) => supabase.rpc("exercise_history", { p_exercise_id: e.exercise_id }))),
    // Imported workouts (Strong, Hevy, Notes) don't count: "first workout" means the first trained here.
    supabase.from("workout_sessions").select("id", { count: "exact", head: true }).eq("status", "completed").is("import_key", null).neq("id", doc.id),
    loadTargets(
      supabase,
      doc.exercises.map((e) => ({ key: e.id, exerciseId: e.exercise_id, entryId: e.template_exercise_id, mode: e.tracking_mode, targetSets: e.target_sets, repMin: e.rep_min, repMax: e.rep_max })),
      null,
      unit,
    ),
  ]);
  const byExercise: SessionInsights["byExercise"] = {};
  performed.forEach((e, i) => {
    const res = histories[i];
    if (res.error) return;
    const history = (res.data as HistorySession[]).map((h) => ({
      sessionId: h.session_id,
      performedAt: h.completed_at,
      sets: h.sets.map((s) => ({ ...s, weight_kg: s.weight_kg === null ? null : Number(s.weight_kg) })),
    }));
    const current = history.find((h) => h.sessionId === doc.id);
    if (!current) return;
    const previous = history.filter((h) => h.performedAt < current.performedAt).sort((a, b) => b.performedAt.localeCompare(a.performedAt))[0];
    byExercise[e.exercise_id] = {
      records: recordsFor(e.tracking_mode, current, history, unit),
      change: compareWithPrevious(e.tracking_mode, current.sets, previous?.sets, unit),
      previousSets: previous?.sets,
    };
  });
  // Next targets are shown only where this workout is the performance they build on.
  const next = Object.fromEntries(Object.entries(targets).filter(([, t]) => t?.target?.basis.sessionId === doc.id));
  return {
    byExercise,
    nextTargets: next,
    firstWorkout: !others.error && (others.count ?? 0) === 0,
    completedWorkouts: others.error || others.count === null ? null : others.count + 1,
    durationMinutes: workoutMinutes(doc),
  };
}
