-- Lighter on purpose: flag an exercise in a workout as deliberately lighter (curls after a heavy
-- back day, a tired day, coming back from a niggle), so it doesn't count as the new normal.
--
-- session_exercises.lighter_on_purpose is set from the logger or the finished workout with
-- set_lighter_on_purpose (sync_session never writes it, like superset_next). A flagged entry:
-- - never becomes the basis for the next target (progression_candidates skips it);
-- - isn't "last time" in the logger: previous_performance returns the most recent normal
--   performance, plus `lighter` (the newer lighter day, if any) so the logger can say so.
-- History, records and charts still include it: it really happened.
--
-- Additive: one boolean column (default false), one new function, three replaced. Run in the
-- Supabase SQL Editor before merging the PR.

alter table public.session_exercises add column if not exists lighter_on_purpose boolean not null default false;

create or replace function public.session_document(p_session_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', ws.id,
    'status', ws.status,
    'revision', ws.revision,
    'split_id', ws.split_id,
    'template_id', ws.template_id,
    'split_name', ws.split_name,
    'template_name', ws.template_name,
    'started_at', ws.started_at,
    'completed_at', ws.completed_at,
    'is_backdated', ws.is_backdated,
    'notes', ws.notes,
    'exercises', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', se.id,
        'exercise_id', se.exercise_id,
        'template_exercise_id', se.template_exercise_id,
        'position', se.position,
        'exercise_name', se.exercise_name,
        'tracking_mode', e.tracking_mode,
        'target_sets', se.target_sets,
        'rep_min', se.rep_min,
        'rep_max', se.rep_max,
        'rest_seconds', se.rest_seconds,
        'template_notes', se.template_notes,
        'notes', se.notes,
        'skipped', se.skipped,
        'superset_next', se.superset_next,
        'lighter_on_purpose', se.lighter_on_purpose,
        'sets', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', ss.id,
            'position', ss.position,
            'set_type', ss.set_type,
            'weight_kg', ss.weight_kg,
            'reps', ss.reps,
            'completed_at', ss.completed_at
          ) order by ss.position, ss.created_at)
          from public.session_sets ss where ss.session_exercise_id = se.id
        ), '[]'::jsonb)
      ) order by se.position, se.created_at)
      from public.session_exercises se
      join public.exercises e on e.id = se.exercise_id
      where se.session_id = ws.id
    ), '[]'::jsonb)
  )
  from public.workout_sessions ws
  where ws.id = p_session_id and ws.user_id = auth.uid();
$$;

create or replace function public.progression_candidates(
  p_exercise_ids uuid[],
  p_before timestamptz default null,
  p_limit integer default 6
)
returns table (
  exercise_id uuid,
  session_exercise_id uuid,
  template_exercise_id uuid,
  session_id uuid,
  completed_at timestamptz,
  template_name text,
  target_sets smallint,
  rep_min smallint,
  rep_max smallint,
  sets jsonb
)
language sql
stable
set search_path = ''
as $$
  select c.exercise_id, c.id, c.template_exercise_id, c.session_id, c.completed_at, c.template_name,
         c.target_sets, c.rep_min, c.rep_max, c.sets
  from (
    select se.exercise_id, se.id, se.template_exercise_id, ws.id as session_id, ws.completed_at,
           ws.template_name, se.target_sets, se.rep_min, se.rep_max,
           (
             select jsonb_agg(jsonb_build_object('set_type', ss.set_type, 'weight_kg', ss.weight_kg, 'reps', ss.reps)
                              order by ss.position, ss.created_at)
             from public.session_sets ss
             where ss.session_exercise_id = se.id and ss.completed_at is not null
           ) as sets,
           row_number() over (partition by se.exercise_id order by ws.completed_at desc, se.position desc) as rn
    from public.session_exercises se
    join public.workout_sessions ws on ws.id = se.session_id
    where se.user_id = auth.uid()
      and ws.user_id = auth.uid()
      and ws.status = 'completed'
      and not se.skipped
      -- A lighter day on purpose never sets the next target (migration 51).
      and not se.lighter_on_purpose
      and se.exercise_id = any (p_exercise_ids)
      and (p_before is null or ws.completed_at < p_before)
      and exists (select 1 from public.session_sets ss where ss.session_exercise_id = se.id and ss.completed_at is not null)
  ) c
  where c.rn <= least(greatest(coalesce(p_limit, 6), 1), 20)
  order by c.exercise_id, c.completed_at desc;
$$;

create or replace function public.set_lighter_on_purpose(p_session_exercise_id uuid, p_lighter boolean)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.session_exercises se
  set lighter_on_purpose = coalesce(p_lighter, false)
  where se.id = p_session_exercise_id
    and se.user_id = auth.uid()
    and exists (
      select 1 from public.workout_sessions ws
      where ws.id = se.session_id and ws.user_id = auth.uid() and ws.status <> 'discarded'
    );
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return coalesce(p_lighter, false);
end;
$$;

-- New column in the result, so the function is dropped and recreated.
drop function if exists public.previous_performance(uuid[], timestamptz);
create function public.previous_performance(
  p_exercise_ids uuid[],
  p_before timestamptz default null
)
returns table (
  exercise_id uuid,
  session_id uuid,
  completed_at timestamptz,
  template_name text,
  split_name text,
  sets jsonb,
  lighter jsonb
)
language sql
stable
set search_path = ''
as $$
  with done as (
    -- Every completed performance of the requested exercises, newest first.
    select se.exercise_id, ws.id as session_id, ws.completed_at, ws.template_name, ws.split_name,
      bool_and(se.lighter_on_purpose) as lighter_on_purpose,
      (
        select jsonb_agg(jsonb_build_object(
          'set_type', ss.set_type, 'weight_kg', ss.weight_kg, 'reps', ss.reps
        ) order by se2.position, ss.position, ss.created_at)
        from public.session_exercises se2
        join public.session_sets ss on ss.session_exercise_id = se2.id
        where se2.session_id = ws.id and se2.exercise_id = se.exercise_id
          and ss.completed_at is not null
      ) as sets
    from public.session_exercises se
    join public.workout_sessions ws on ws.id = se.session_id
    where se.user_id = auth.uid()
      and ws.user_id = auth.uid()
      and ws.status = 'completed'
      and se.exercise_id = any (p_exercise_ids)
      and (p_before is null or ws.completed_at < p_before)
      and exists (
        select 1 from public.session_sets ss
        where ss.session_exercise_id = se.id and ss.completed_at is not null
      )
    group by se.exercise_id, ws.id, ws.completed_at, ws.template_name, ws.split_name
  ),
  latest as (
    select distinct on (d.exercise_id) d.*
    from done d
    order by d.exercise_id, d.completed_at desc, d.session_id
  ),
  normal as (
    select distinct on (d.exercise_id) d.*
    from done d
    where not d.lighter_on_purpose
    order by d.exercise_id, d.completed_at desc, d.session_id
  )
  -- The most recent normal performance; if there's none yet, the lighter one itself.
  select coalesce(n.exercise_id, l.exercise_id),
    coalesce(n.session_id, l.session_id),
    coalesce(n.completed_at, l.completed_at),
    coalesce(n.template_name, l.template_name),
    coalesce(n.split_name, l.split_name),
    coalesce(n.sets, l.sets),
    case when l.lighter_on_purpose then jsonb_build_object(
      'session_id', l.session_id, 'completed_at', l.completed_at,
      'template_name', l.template_name, 'sets', l.sets,
      'only', n.session_id is null
    ) end
  from latest l
  left join normal n on n.exercise_id = l.exercise_id;
$$;

revoke execute on function public.previous_performance(uuid[], timestamptz) from public, anon;
revoke execute on function public.set_lighter_on_purpose(uuid, boolean) from public, anon;
grant execute on function public.previous_performance(uuid[], timestamptz) to authenticated;
grant execute on function public.set_lighter_on_purpose(uuid, boolean) to authenticated;
