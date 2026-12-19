-- Cardio: machines such as an assault bike, rower or treadmill.
--
-- Two new tracking modes:
--   cardio_calories  time + the calories the machine showed (assault bike, ski erg, stair climber…)
--   cardio_distance  time + distance in km (treadmill, rower, a run)
--
-- As with timed holds (migration 20), the existing columns carry the values:
--   session_sets.reps                   the time of that set, in seconds (up to 5 hours)
--   session_sets.weight_kg              calories or km as entered; optional, never a load
--   template_exercises.rep_min/rep_max  the planned time in seconds (e.g. 600–1200 = 10–20 min)
-- so syncing, finishing, history, previous sets, sharing and export keep working unchanged.
--
-- Additive: two allowed modes, wider limits for cardio sets only (the old limits still apply to
-- everything else), the mode-change guard extended, and eight catalogue machines. Existing rows,
-- ids and history are unchanged. Calories are what the machine counted: Setmodo doesn't
-- calculate them here (the app only estimates calories for Apple Health when none were entered).

-- ---------------------------------------------------------------------------
-- Modes
-- ---------------------------------------------------------------------------

alter table public.exercises drop constraint if exists exercises_tracking_mode_check;
alter table public.exercises add constraint exercises_tracking_mode_check
  check (tracking_mode in ('weight_reps', 'bodyweight_reps', 'added_weight_reps', 'duration', 'added_weight_duration',
    'cardio_calories', 'cardio_distance'));

create or replace function public.is_cardio_mode(p_mode text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_mode in ('cardio_calories', 'cardio_distance');
$$;

-- "Reps fields hold seconds": now holds and cardio. Used by the rep-range check (ranges above
-- 100 allowed) and by the trial reminder's volume (weight × reps), which leaves both out.
create or replace function public.is_timed_mode(p_mode text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_mode in ('duration', 'added_weight_duration', 'cardio_calories', 'cardio_distance');
$$;

-- Once an exercise has logged sets it can't switch to a mode that reads them differently:
-- reps ↔ seconds (as before), and now also to or from cardio, or between calories and distance.
create or replace function public.guard_tracking_mode_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old text := case when public.is_cardio_mode(old.tracking_mode) then old.tracking_mode
    when public.is_timed_mode(old.tracking_mode) then 'seconds' else 'reps' end;
  v_new text := case when public.is_cardio_mode(new.tracking_mode) then new.tracking_mode
    when public.is_timed_mode(new.tracking_mode) then 'seconds' else 'reps' end;
begin
  if new.tracking_mode is distinct from old.tracking_mode
    and v_old <> v_new
    and exists (select 1 from public.session_exercises se where se.exercise_id = old.id) then
    raise exception 'tracking_mode_in_use' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Limits: a cardio set can last up to 5 hours and record up to 9999 calories (or 999.99 km).
-- Everything else keeps its limits (3600 s, 1000 reps, 1000 kg), now checked in the trigger.
-- ---------------------------------------------------------------------------

alter table public.session_sets drop constraint if exists session_sets_reps_check;
alter table public.session_sets add constraint session_sets_reps_check check (reps between 0 and 18000);
alter table public.session_sets drop constraint if exists session_sets_weight_kg_check;
alter table public.session_sets add constraint session_sets_weight_kg_check check (weight_kg between 0 and 9999.99);

-- Replaces migration 20's version, adding cardio: the amount is optional and never defaulted.
create or replace function public.validate_session_set()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mode text;
begin
  select e.tracking_mode into v_mode
  from public.session_exercises se
  join public.exercises e on e.id = se.exercise_id
  where se.id = new.session_exercise_id;

  if public.is_cardio_mode(v_mode) then
    if v_mode = 'cardio_distance' and new.weight_kg > 999.99 then
      raise exception 'distance_too_far' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.reps > 3600 or (new.reps > 1000 and not public.is_timed_mode(v_mode)) then
    raise exception 'reps_too_high' using errcode = '23514';
  end if;
  if new.weight_kg > 1000 then
    raise exception 'weight_too_high' using errcode = '23514';
  end if;
  if v_mode in ('bodyweight_reps', 'duration') then
    new.weight_kg := null;
  elsif new.completed_at is not null and new.weight_kg is null then
    if v_mode in ('added_weight_reps', 'added_weight_duration') then
      new.weight_kg := 0;
    else
      raise exception 'completed_set_requires_weight' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Catalogue: common cardio machines (ids derived from the slug, as in the catalogue migration)
-- ---------------------------------------------------------------------------

insert into public.exercises (id, slug, name, primary_muscle, equipment, tracking_mode, aliases)
select md5('splitmate.catalogue:' || v.slug)::uuid, v.slug, v.name, v.muscle, v.equipment, v.mode, v.aliases
from (values
  ('assault-bike', 'Assault Bike', 'full_body', 'machine', 'cardio_calories', array['air bike', 'airbike', 'echo bike', 'fan bike', 'airdyne', 'assault airbike']::text[]),
  ('ski-erg', 'Ski Erg', 'full_body', 'machine', 'cardio_calories', array['skierg', 'ski machine']::text[]),
  ('exercise-bike', 'Exercise Bike', 'quads', 'machine', 'cardio_calories', array['stationary bike', 'spin bike', 'bike', 'cycling', 'wattbike', 'watt bike', 'indoor cycling', 'spinning']::text[]),
  ('stair-climber', 'Stair Climber', 'glutes', 'machine', 'cardio_calories', array['stairmaster', 'stair master', 'stepper', 'stairs', 'step machine', 'stair machine', 'stair stepper']::text[]),
  ('cross-trainer', 'Cross Trainer', 'full_body', 'machine', 'cardio_calories', array['elliptical', 'elliptical trainer', 'cross-trainer']::text[]),
  ('rowing-machine', 'Rowing Machine', 'full_body', 'machine', 'cardio_distance', array['rower', 'rowing', 'erg', 'concept2', 'indoor rowing']::text[]),
  ('treadmill', 'Treadmill', 'quads', 'machine', 'cardio_distance', array['treadmill run', 'treadmill walk', 'incline walk']::text[]),
  ('run', 'Run', 'quads', 'other', 'cardio_distance', array['running', 'jog', 'jogging', 'outdoor run']::text[])
) as v (slug, name, muscle, equipment, mode, aliases)
on conflict (id) do nothing;
