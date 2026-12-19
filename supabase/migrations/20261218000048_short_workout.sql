-- "Short on time?": start a shorter version of a workout that still counts as that workout.
--
-- start_short_session() starts the session exactly as start_session() does (same checks, same
-- snapshot), then keeps only the chosen entries, each with at most the chosen number of sets.
-- The app works out which (src/lib/short-workout.ts). The session is logged against the same
-- workout, so the split's rotation moves on as normal. Next-session targets compare like with
-- like (same sets and rep range), so a cut-down exercise never changes a full one's target.
--
-- Additive: one column and one function.

alter table public.workout_sessions add column if not exists short_minutes smallint
  check (short_minutes is null or short_minutes between 5 and 180);

comment on column public.workout_sessions.short_minutes is
  'Set when the session was started as a shorter version ("Short on time?"), in minutes.';

create or replace function public.start_short_session(
  p_session_id uuid,
  p_template_id uuid,
  p_minutes integer,
  p_keep jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_ids uuid[];
  v_last uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- A retry of a start that already happened returns the session as it is.
  if exists (select 1 from public.workout_sessions where id = p_session_id and user_id = v_user) then
    return public.session_document(p_session_id);
  end if;
  if jsonb_typeof(p_keep) is distinct from 'array' or jsonb_array_length(p_keep) = 0 then
    raise exception 'invalid_short_plan' using errcode = '22023';
  end if;
  select array_agg((k ->> 'id')::uuid) into v_ids from jsonb_array_elements(p_keep) k;

  perform public.start_session(p_session_id, p_template_id, null);

  delete from public.session_exercises se
  where se.session_id = p_session_id and se.user_id = v_user
    and (se.template_exercise_id is null or not (se.template_exercise_id = any (v_ids)));

  update public.session_exercises se set
    target_sets = least(se.target_sets, greatest(1, (k ->> 'sets')::smallint))
  from jsonb_array_elements(p_keep) k
  where se.session_id = p_session_id and se.user_id = v_user
    and se.template_exercise_id = (k ->> 'id')::uuid
    and (k ->> 'sets') is not null;

  if not exists (select 1 from public.session_exercises where session_id = p_session_id) then
    raise exception 'invalid_short_plan' using errcode = '22023';
  end if;

  -- A superset can't continue past the last exercise kept.
  select se.id into v_last from public.session_exercises se
  where se.session_id = p_session_id order by se.position desc, se.id desc limit 1;
  update public.session_exercises set superset_next = false where id = v_last and superset_next;

  update public.workout_sessions set short_minutes = least(180, greatest(5, p_minutes))
  where id = p_session_id and user_id = v_user;

  return public.session_document(p_session_id);
end;
$$;

revoke execute on function public.start_short_session(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.start_short_session(uuid, uuid, integer, jsonb) to authenticated;
