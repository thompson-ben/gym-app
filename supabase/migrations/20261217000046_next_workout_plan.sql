-- "When's your next workout?" (asked on Train before a first workout). The answer is one moment.
-- In the iOS app it becomes a notification at that time (scheduled on the phone). By email, the
-- one-off "first workout" email waits for the morning of that day instead of going the morning
-- after sign-up, and mentions the time they picked.

alter table public.profiles add column if not exists next_workout_at timestamptz;

-- The return type gains next_workout_at, so the function is dropped and created again.
drop function if exists public.first_workout_nudges_due(text);

create function public.first_workout_nudges_due(p_secret text)
returns table (user_id uuid, email text, display_name text, trial_ends_at timestamptz, split_name text, workout_name text, next_workout_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  perform public.assert_billing_secret(p_secret);
  return query
  select u.id, u.email::text, p.display_name,
    case when m.status = 'trial' then m.trial_ends_at end,
    s.name,
    -- The first workout (with exercises) of their active split.
    (select wt.name from public.workout_templates wt
      where wt.split_id = s.id and exists (select 1 from public.template_exercises te where te.template_id = wt.id)
      order by wt.position, wt.created_at limit 1),
    p.next_workout_at
  from auth.users u
  join public.memberships m on m.user_id = u.id
  left join public.profiles p on p.id = u.id
  left join public.split_active_periods ap on ap.user_id = u.id and ap.ended_at is null
  left join public.splits s on s.id = ap.split_id
  where u.email_confirmed_at is not null
    and m.first_workout_nudged_at is null
    and u.id not in (select a.user_id from public.admins a)
    and u.id not in (select x.user_id from public.analytics_excluded_users x)
    and not public.has_trained(u.id)
    and (
      -- They planned a workout for today: this morning, whenever they signed up (within 10 days).
      ((p.next_workout_at at time zone 'Europe/London')::date = v_today
        and u.created_at > now() - interval '10 days')
      or
      -- Otherwise as before (18–72 hours after sign-up), unless the day they planned is still ahead.
      (u.created_at <= now() - interval '18 hours'
        and u.created_at > now() - interval '72 hours'
        and (p.next_workout_at is null or (p.next_workout_at at time zone 'Europe/London')::date < v_today))
    )
  -- Oldest first, so nobody ages out of the window while waiting.
  order by u.created_at
  limit 200;
end;
$$;

revoke execute on function public.first_workout_nudges_due(text) from public, anon, authenticated;
-- Called by the daily job without a user session; it checks the billing secret.
grant execute on function public.first_workout_nudges_due(text) to anon, authenticated;
