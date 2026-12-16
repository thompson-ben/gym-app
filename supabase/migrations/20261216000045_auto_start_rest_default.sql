-- The rest timer starts by itself when a set is ticked, unless the member turns it off
-- (Profile, or the workout's ⋯ menu). New accounts get it on; so do existing accounts that
-- have not finished a workout yet, since they have not really chosen.
alter table public.profiles alter column auto_start_rest set default true;

update public.profiles p
set auto_start_rest = true
where p.auto_start_rest = false
  and not exists (
    select 1 from public.workout_sessions w
    where w.user_id = p.id and w.status = 'completed'
  );
