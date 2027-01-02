-- The dashboard's "Started a workout" and "Ticked a set" now leave out imported workouts (a
-- Strong or Hevy file, or Paste from Notes), like "First workout" does since migration 52. Before,
-- a new member who pasted their Notes log counted as having started a workout and ticked a set
-- without training in Setmodo. admin_engagement is otherwise identical to migration 28.
--
-- Safe to run more than once. Run in the Supabase SQL Editor before merging the PR.

create or replace function public.admin_engagement(p_days integer default 30, p_include text[] default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := date_trunc('day', now()) - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365) - 1);
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return (
    with ev as (
      select name, coalesce(nullif(path, ''), '/') as path, detail
      from public.analytics_events
      where created_at >= v_since and name in ('visit', 'cta_click', 'scroll_depth', 'signup_started', 'consent', 'demo_progress')
    ),
    -- Same people as the dashboard's funnel: accounts created in the range, minus the excluded ones.
    cohort as (
      select u.id from auth.users u
      where u.created_at >= v_since
        and u.id not in (select user_id from public.admin_excluded_users(p_include))
    )
    select jsonb_build_object(
      'visits_by_page', coalesce((
        select jsonb_object_agg(path, n) from (select path, count(*) as n from ev where name = 'visit' group by path) v
      ), '{}'::jsonb),
      'clicks', coalesce((
        select jsonb_agg(jsonb_build_object('path', path, 'detail', detail, 'count', n) order by n desc, path, detail)
        from (select path, coalesce(detail, 'other') as detail, count(*) as n from ev where name = 'cta_click' group by 1, 2) c
      ), '[]'::jsonb),
      'scroll', coalesce((
        select jsonb_agg(jsonb_build_object('path', path, 'detail', detail, 'count', n) order by path, n desc)
        from (select path, detail, count(*) as n from ev where name = 'scroll_depth' and detail is not null group by 1, 2) s
      ), '[]'::jsonb),
      'signup_started', (select count(*) from ev where name = 'signup_started'),
      'consent_accepted', (select count(*) from ev where name = 'consent' and detail = 'accepted'),
      'consent_declined', (select count(*) from ev where name = 'consent' and detail = 'declined'),
      'demo_three_sets', (select count(*) from ev where name = 'demo_progress' and detail = 'three_sets'),
      'demo_finished', (select count(*) from ev where name = 'demo_progress' and detail = 'finished'),
      'started_workout', (select count(*) from cohort c where exists (select 1 from public.workout_sessions ws where ws.user_id = c.id and ws.import_key is null)),
      'logged_a_set', (select count(*) from cohort c where exists (
        select 1 from public.session_sets ss
        join public.session_exercises se on se.id = ss.session_exercise_id and se.user_id = ss.user_id
        join public.workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
        where ss.user_id = c.id and ss.completed_at is not null and ws.import_key is null
      ))
    )
  );
end;
$$;

revoke execute on function public.admin_engagement(integer, text[]) from public, anon;
grant execute on function public.admin_engagement(integer, text[]) to authenticated;
