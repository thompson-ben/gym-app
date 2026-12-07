-- Fewer emails to people who haven't trained yet: the "your workout is ready" email on their
-- chosen training days now goes at most twice (was four times). iPhone app users also get the
-- training-day notification, and everyone still gets the day-1 nudge and the founder's
-- week-one check-in, so four extra emails was too many.
--
-- Replaces training_day_reminders_due (only the limit changes: < 4 → < 2).

create or replace function public.training_day_reminders_due(p_secret text)
returns table (user_id uuid, email text, display_name text, training_days smallint[], split_name text, workout_name text, reminders_sent smallint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today smallint := extract(isodow from now() at time zone 'Europe/London')::smallint;
begin
  perform public.assert_billing_secret(p_secret);
  return query
  select u.id, u.email::text, p.display_name, p.training_days, w.split_name, w.workout_name, m.training_reminders_sent
  from auth.users u
  join public.memberships m on m.user_id = u.id
  join public.profiles p on p.id = u.id
  left join lateral public.waiting_workout(u.id) w on true
  where v_today = any(p.training_days)
    and p.reminder_emails
    and u.email_confirmed_at is not null
    and u.created_at <= now() - interval '12 hours'
    and m.training_reminders_sent < 2
    and (m.training_reminder_last_at is null or m.training_reminder_last_at < now() - interval '20 hours')
    -- Not on the morning the one-off "first workout" email went out.
    and (m.first_workout_nudged_at is null or m.first_workout_nudged_at < now() - interval '20 hours')
    and public.membership_allows_logging(u.id)
    and u.id not in (select a.user_id from public.admins a)
    and u.id not in (select x.user_id from public.analytics_excluded_users x)
    and not public.has_trained(u.id)
  order by u.created_at
  limit 200;
end;
$$;
