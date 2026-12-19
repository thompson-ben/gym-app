-- Announcements that also extend free trials (for example, the "what's new" email of Dec 2026).
--
-- announcement_extend_trials() gives everyone on a trial, including trials that already ended
-- without paying, p_days more days: from today for an ended trial, on top of the days left for
-- one still running. Each account is extended at most once per announcement (recorded in
-- announcement_trial_extensions), so the send job can run several times safely. The trial
-- reminder is reset so the usual "your trial ends" email comes again before the new end.
-- Paying members, founders, free access, admins and test accounts are left alone.
--
-- announcement_recipients_with_trial() is announcement_recipients() plus the new trial end (and
-- whether the trial had ended), so the email can say so. Behind the billing secret, like the
-- other email functions.
--
-- Additive: one table and two functions.

create table if not exists public.announcement_trial_extensions (
  announcement text not null check (char_length(announcement) between 1 and 60),
  user_id uuid not null references auth.users (id) on delete cascade,
  previous_ends_at timestamptz not null,
  trial_ends_at timestamptz not null,
  extended_at timestamptz not null default now(),
  primary key (announcement, user_id)
);

alter table public.announcement_trial_extensions enable row level security;
revoke all on public.announcement_trial_extensions from anon, authenticated;

create or replace function public.announcement_extend_trials(p_secret text, p_announcement text, p_days integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_billing_secret(p_secret);
  if p_days is null or p_days < 1 or p_days > 60 then
    raise exception 'invalid_days';
  end if;
  with due as (
    select m.user_id, m.trial_ends_at
    from public.memberships m
    where m.status = 'trial'
      and m.trial_ends_at is not null
      and not m.free_access
      and m.user_id not in (select a.user_id from public.admins a)
      and m.user_id not in (select x.user_id from public.analytics_excluded_users x)
      and not exists (select 1 from public.announcement_trial_extensions t where t.announcement = p_announcement and t.user_id = m.user_id)
    for update of m skip locked
  ),
  extended as (
    update public.memberships m set
      trial_ends_at = greatest(m.trial_ends_at, now()) + make_interval(days => p_days),
      trial_reminder_sent_at = null
    from due
    where m.user_id = due.user_id
    returning m.user_id, due.trial_ends_at as previous_ends_at, m.trial_ends_at
  )
  insert into public.announcement_trial_extensions (announcement, user_id, previous_ends_at, trial_ends_at)
  select p_announcement, e.user_id, e.previous_ends_at, e.trial_ends_at from extended e
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Who still needs this announcement (as announcement_recipients), with their extended trial if any.
create or replace function public.announcement_recipients_with_trial(p_secret text, p_announcement text, p_limit integer default 200)
returns table (user_id uuid, email text, display_name text, trial_ends_at timestamptz, trial_had_ended boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_billing_secret(p_secret);
  return query
    select u.id, u.email::text, p.display_name, t.trial_ends_at, t.previous_ends_at <= t.extended_at
    from auth.users u
    join public.profiles p on p.id = u.id
    left join public.announcement_trial_extensions t on t.announcement = p_announcement and t.user_id = u.id
    where u.email is not null
      and p.reminder_emails
      and not exists (select 1 from public.announcement_sends s where s.announcement = p_announcement and s.user_id = u.id)
    order by u.created_at
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

revoke execute on function public.announcement_extend_trials(text, text, integer), public.announcement_recipients_with_trial(text, text, integer) from public, anon, authenticated;
grant execute on function public.announcement_extend_trials(text, text, integer), public.announcement_recipients_with_trial(text, text, integer) to anon, authenticated;
