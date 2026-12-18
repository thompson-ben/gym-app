-- Next-session targets on by default for new workout entries, and two more "How did you hear
-- about Setmodo?" answers to match the ad channels.
--
-- Until now targets were opt-in per entry (migration 8), so new users never saw the feature
-- that tells them what to lift next. From here, a NEW workout entry (from a starter split, the
-- workout editor, a shared split or a plan) gets targets switched on with an increment that
-- suits its equipment and the person's unit. Entries that can't progress automatically
-- (bodyweight, added weight, timed, bands, or no rep range) stay off, as before.
--
-- Existing entries are not changed: anyone who already has a split keeps exactly what they
-- had. Duplicating a split or workout still copies its settings as they are.
--
-- Additive: a column default, one helper, one insert trigger and a wider answer list. Safe to
-- run before or after the matching app deploy.

alter table public.template_exercises alter column progression_enabled set default true;

comment on column public.template_exercises.progression_enabled is
  'Next-session targets for this workout entry. On by default for new entries that can progress (migration 47).';
comment on column public.template_exercises.progression_increment_kg is
  'Weight added once every working set reaches the top of the rep range. Defaulted from the equipment on insert; the person can change it.';

-- The usual next step up for a piece of equipment, in kg, in the person's unit.
create or replace function public.default_progression_increment_kg(p_equipment text, p_unit text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_unit = 'lb' then round((case p_equipment
      when 'machine' then 10
      when 'cable' then 10
      when 'kettlebell' then 10
      else 5 end) * 0.45359237, 2)
    else (case p_equipment
      when 'machine' then 5
      when 'cable' then 5
      when 'kettlebell' then 4
      else 2.5 end)
  end;
$$;

create or replace function public.template_exercise_target_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text;
  v_equipment text;
  v_unit text;
begin
  -- Only fills in what the insert left open: copies that carry an increment keep it.
  if not new.progression_enabled or new.progression_increment_kg is not null then
    return new;
  end if;
  select e.tracking_mode, e.equipment into v_mode, v_equipment from public.exercises e where e.id = new.exercise_id;
  if v_mode is distinct from 'weight_reps' or v_equipment in ('bodyweight', 'band')
     or new.rep_min is null or new.rep_max is null then
    new.progression_enabled := false;
    return new;
  end if;
  select p.weight_unit into v_unit from public.profiles p where p.id = new.user_id;
  new.progression_increment_kg := public.default_progression_increment_kg(v_equipment, coalesce(v_unit, 'kg'));
  return new;
end;
$$;

revoke execute on function public.template_exercise_target_defaults() from public, anon, authenticated;

drop trigger if exists template_exercises_target_defaults on public.template_exercises;
create trigger template_exercises_target_defaults before insert on public.template_exercises
  for each row execute function public.template_exercise_target_defaults();

-- "How did you hear about Setmodo?": App Store search and YouTube, to match the ad test.
create or replace function public.survey_answer_ok(p_question text, p_answer text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_answer = 'skipped' and p_question <> 'cancel_reason' or p_answer = any (case p_question
    when 'heard_from' then array['instagram', 'facebook', 'tiktok', 'app_store', 'youtube', 'friend', 'search', 'other']
    when 'trial_pulse' then array['bad', 'ok', 'great']
    when 'trial_exit' then array['too_expensive', 'not_training', 'missing_feature', 'other_app', 'just_looking', 'other']
    when 'first_blocker' then array['no_gym_yet', 'not_sure_how', 'missing_feature', 'other_app', 'just_looking', 'other']
    -- Stripe's cancellation_details.feedback values.
    when 'cancel_reason' then array['customer_service', 'low_quality', 'missing_features', 'other', 'switched_service', 'too_complex', 'too_expensive', 'unused']
    else array[]::text[]
  end);
$$;
