-- Workouts left open, and members who stopped training.
--
-- 1. Auto-finish. People train, tick their sets and walk out without tapping Finish. The
--    workout stays "in progress" for ever: it isn't in their history, isn't "last time" next
--    time, and the app greets them with an old workout to resume. The daily job now:
--      * finishes a workout left open with at least one ticked set, once nothing has changed on
--        it for 6 hours, exactly as Finish would (unticked sets removed, untouched exercises
--        marked skipped), timed to the last ticked set; and
--      * discards a workout left open with nothing ticked after 24 hours (someone looking around).
--    auto_finished_at records when this happened.
--
-- 2. The "nice first session" email (migration 41) also goes out the morning a first workout is
--    auto-finished (it says it was saved for them), even when the workout itself was days ago.
--
-- 3. One personal email from the founder to anyone who trained and then stopped: their last
--    workout was 10–45 days ago. Once per account.
--
-- Additive: two columns and four functions (one replaced).

alter table public.workout_sessions add column if not exists auto_finished_at timestamptz;
alter table public.memberships add column if not exists lapsed_emailed_at timestamptz;

create or replace function public.auto_finish_stale_sessions(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finished integer := 0;
  v_discarded integer := 0;
  v_rows integer;
  r record;
begin
  perform public.assert_billing_secret(p_secret);
  for r in
    select ws.id, ws.user_id, ws.is_backdated, ws.started_at,
      (select max(ss.completed_at)
        from public.session_exercises se
        join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
        where se.session_id = ws.id and se.user_id = ws.user_id) as last_tick
    from public.workout_sessions ws
    where ws.status = 'in_progress'
      and ws.updated_at < now() - interval '6 hours'
  loop
    if r.last_tick is not null and r.last_tick < now() - interval '6 hours' then
      -- What finish_session does, without the caller's revision (nobody is editing it).
      delete from public.session_sets ss
      using public.session_exercises se
      where se.id = ss.session_exercise_id and se.session_id = r.id and se.user_id = r.user_id and ss.completed_at is null;
      update public.session_exercises se set skipped = true
      where se.session_id = r.id and se.user_id = r.user_id
        and not exists (select 1 from public.session_sets ss where ss.session_exercise_id = se.id);
      update public.workout_sessions
      set status = 'completed',
          completed_at = case when r.is_backdated then r.started_at else greatest(r.started_at, r.last_tick) end,
          auto_finished_at = now(),
          revision = revision + 1
      where id = r.id and status = 'in_progress' and updated_at < now() - interval '6 hours';
      get diagnostics v_rows = row_count;
      v_finished := v_finished + v_rows;
    elsif r.last_tick is null and r.started_at < now() - interval '24 hours' then
      update public.workout_sessions
      set status = 'discarded', revision = revision + 1
      where id = r.id and status = 'in_progress' and updated_at < now() - interval '6 hours';
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        delete from public.session_exercises where session_id = r.id and user_id = r.user_id;
      end if;
      v_discarded := v_discarded + v_rows;
    end if;
  end loop;
  return jsonb_build_object('finished', v_finished, 'discarded', v_discarded);
end;
$$;

-- As in migration 41, plus: a first workout that was auto-finished counts from when it was
-- saved, so it's emailed the same morning; and the row says so (auto_saved).
drop function if exists public.first_session_emails_due(text);
create function public.first_session_emails_due(p_secret text)
returns table (
  user_id uuid, email text, display_name text, weight_unit text, trial_ends_at timestamptz,
  workout_name text, working_sets integer, exercises jsonb, auto_saved boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_billing_secret(p_secret);
  return query
  with firsts as (
    -- Each person's first finished workout with a confirmed working set.
    select distinct on (ws.user_id) ws.user_id, ws.id as session_id, ws.template_name, ws.completed_at, ws.auto_finished_at
    from public.workout_sessions ws
    where ws.status = 'completed'
      and exists (
        select 1 from public.session_exercises se
        join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
        where se.session_id = ws.id and se.user_id = ws.user_id and ss.completed_at is not null and ss.set_type = 'working'
      )
    order by ws.user_id, ws.completed_at
  )
  select u.id, u.email::text, p.display_name, coalesce(p.weight_unit, 'kg'),
    case when m.status = 'trial' then m.trial_ends_at end,
    f.template_name,
    (select count(*)::integer
      from public.session_exercises se
      join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
      where se.session_id = f.session_id and se.user_id = f.user_id and ss.completed_at is not null and ss.set_type = 'working'),
    -- The best working set of each exercise (heaviest, then most reps), in workout order, up to 6.
    coalesce((
      select jsonb_agg(jsonb_build_object('name', b.exercise_name, 'mode', b.tracking_mode, 'weight_kg', b.weight_kg, 'reps', b.reps) order by b.position)
      from (
        select distinct on (se.id) se.id, se.position, se.exercise_name, e.tracking_mode, ss.weight_kg, ss.reps
        from public.session_exercises se
        join public.exercises e on e.id = se.exercise_id
        join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
        where se.session_id = f.session_id and se.user_id = f.user_id and ss.completed_at is not null and ss.set_type = 'working'
        order by se.id, coalesce(ss.weight_kg, 0) desc, ss.reps desc
      ) b
      where b.position in (
        select x.position from public.session_exercises x
        where x.session_id = f.session_id and x.user_id = f.user_id
          and exists (select 1 from public.session_sets y where y.session_exercise_id = x.id and y.user_id = x.user_id and y.completed_at is not null and y.set_type = 'working')
        order by x.position limit 6
      )
    ), '[]'::jsonb),
    f.auto_finished_at is not null
  from firsts f
  join auth.users u on u.id = f.user_id
  join public.memberships m on m.user_id = u.id
  left join public.profiles p on p.id = u.id
  where (
      (f.auto_finished_at is null and f.completed_at <= now() - interval '8 hours' and f.completed_at > now() - interval '72 hours')
      or (f.auto_finished_at is not null and f.auto_finished_at > now() - interval '72 hours')
    )
    and u.email is not null
    and u.email_confirmed_at is not null
    and m.first_session_emailed_at is null
    and u.id not in (select a.user_id from public.admins a)
    and u.id not in (select x.user_id from public.analytics_excluded_users x)
  -- Oldest first, so nobody ages out of the window while waiting.
  order by coalesce(f.auto_finished_at, f.completed_at)
  limit 200;
end;
$$;

-- Trained at least once in the app (imported history doesn't count), and the last workout was
-- 10–45 days ago. has_access: whether they can still log (trial running, paid or founder).
create or replace function public.lapsed_emails_due(p_secret text)
returns table (user_id uuid, email text, display_name text, workouts integer, last_workout_at timestamptz, has_access boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_billing_secret(p_secret);
  return query
  with done as (
    select ws.user_id, count(*)::integer as workouts, max(ws.completed_at) as last_at
    from public.workout_sessions ws
    where ws.status = 'completed'
      and ws.import_key is null
      and exists (
        select 1 from public.session_exercises se
        join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
        where se.session_id = ws.id and se.user_id = ws.user_id and ss.completed_at is not null and ss.set_type = 'working'
      )
    group by ws.user_id
  )
  select u.id, u.email::text, p.display_name, d.workouts, d.last_at,
    (m.status in ('founder', 'paid') or (m.status = 'trial' and m.trial_ends_at > now()))
  from done d
  join auth.users u on u.id = d.user_id
  join public.memberships m on m.user_id = u.id
  left join public.profiles p on p.id = u.id
  where d.last_at <= now() - interval '10 days'
    and d.last_at > now() - interval '45 days'
    -- Not mid-workout right now.
    and not exists (select 1 from public.workout_sessions o where o.user_id = u.id and o.status = 'in_progress' and o.updated_at > now() - interval '10 days')
    and u.email is not null
    and u.email_confirmed_at is not null
    and m.lapsed_emailed_at is null
    -- Not straight after the first-workout email (an auto-saved first workout can be weeks old).
    and (m.first_session_emailed_at is null or m.first_session_emailed_at < now() - interval '7 days')
    and u.id not in (select a.user_id from public.admins a)
    and u.id not in (select x.user_id from public.analytics_excluded_users x)
  order by d.last_at
  limit 200;
end;
$$;

create or replace function public.mark_lapsed_emailed(p_secret text, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_billing_secret(p_secret);
  update public.memberships set lapsed_emailed_at = now() where user_id = p_user;
end;
$$;

revoke execute on function
  public.auto_finish_stale_sessions(text),
  public.first_session_emails_due(text),
  public.lapsed_emails_due(text),
  public.mark_lapsed_emailed(text, uuid)
from public, anon, authenticated;
grant execute on function
  public.auto_finish_stale_sessions(text),
  public.first_session_emails_due(text),
  public.lapsed_emails_due(text),
  public.mark_lapsed_emailed(text, uuid)
to anon, authenticated;
