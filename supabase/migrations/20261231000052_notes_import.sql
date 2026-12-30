-- Pasting workouts from the Notes app (or anywhere): the text is read in the browser
-- (src/lib/notes-import.ts) and sent to import_workouts like a Strong or Hevy export, with the
-- source 'notes'. The only change is allowing that source; the function is otherwise identical
-- to migration 38. Import keys start with the source, so a paste never collides with a file.
--
-- Activation is about training in Setmodo, so the dashboard's activation funnel and the daily
-- glance's "first workouts" no longer count imported workouts (they'd count a paste as a first
-- workout). Each function is otherwise identical to its last version (migrations 16 and 34).
--
-- Additive. Run in the Supabase SQL Editor before merging the PR.

create or replace function public.import_workouts(p_source text, p_exercises jsonb, p_sessions jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_map jsonb := '{}'::jsonb;
  v_ex jsonb;
  v_ex_id uuid;
  v_session jsonb;
  v_session_id uuid;
  v_at timestamptz;
  v_entry jsonb;
  v_entry_id uuid;
  v_set jsonb;
  v_pos integer;
  v_set_pos integer;
  v_imported integer := 0;
  v_skipped integer := 0;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_source not in ('strong', 'hevy', 'notes') then
    raise exception 'import_source_unknown' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_exercises, '[]')) <> 'array' or jsonb_typeof(coalesce(p_sessions, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_exercises, '[]')) > 300 or jsonb_array_length(coalesce(p_sessions, '[]')) > 100 then
    raise exception 'import_batch_too_large' using errcode = '22023';
  end if;

  for v_ex in select * from jsonb_array_elements(coalesce(p_exercises, '[]')) loop
    select id into v_ex_id from public.exercises
    where owner_id = v_user and archived_at is null and variant is null and lower(btrim(name)) = lower(btrim(v_ex ->> 'name'))
    order by created_at limit 1;
    if v_ex_id is null then
      insert into public.exercises (owner_id, name, primary_muscle, equipment, tracking_mode)
      values (v_user, btrim(v_ex ->> 'name'), v_ex ->> 'primary_muscle', v_ex ->> 'equipment', v_ex ->> 'tracking_mode')
      returning id into v_ex_id;
    end if;
    v_map := v_map || jsonb_build_object(v_ex ->> 'key', v_ex_id);
  end loop;

  for v_session in select * from jsonb_array_elements(coalesce(p_sessions, '[]')) loop
    v_at := (v_session ->> 'started_at')::timestamptz;
    perform public.assert_valid_workout_date(v_at);
    if jsonb_array_length(coalesce(v_session -> 'exercises', '[]')) > 60 then
      raise exception 'import_workout_too_large' using errcode = '22023';
    end if;

    v_session_id := null;
    insert into public.workout_sessions (user_id, template_name, status, started_at, completed_at, is_backdated, notes, import_key)
    values (
      v_user,
      coalesce(nullif(left(btrim(v_session ->> 'name'), 60), ''), 'Imported workout'),
      'completed', v_at, v_at, true,
      nullif(left(btrim(coalesce(v_session ->> 'notes', '')), 2000), ''),
      p_source || ':' || left(v_session ->> 'key', 180)
    )
    on conflict (user_id, import_key) where import_key is not null do nothing
    returning id into v_session_id;

    if v_session_id is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_imported := v_imported + 1;

    v_pos := 0;
    for v_entry in select * from jsonb_array_elements(coalesce(v_session -> 'exercises', '[]')) loop
      v_ex_id := coalesce((v_entry ->> 'exercise_id')::uuid, (v_map ->> (v_entry ->> 'exercise_key'))::uuid);
      if v_ex_id is null then
        raise exception 'import_exercise_missing' using errcode = '22023';
      end if;
      if jsonb_array_length(coalesce(v_entry -> 'sets', '[]')) > 100 then
        raise exception 'import_workout_too_large' using errcode = '22023';
      end if;

      v_entry_id := null;
      insert into public.session_exercises (user_id, session_id, exercise_id, position, exercise_name, notes, superset_next)
      select v_user, v_session_id, e.id, v_pos, left(e.name || coalesce(' · ' || e.variant, ''), 120),
        nullif(left(btrim(coalesce(v_entry ->> 'notes', '')), 1000), ''),
        coalesce((v_entry ->> 'superset_next')::boolean, false)
      from public.exercises e where e.id = v_ex_id
      returning id into v_entry_id;
      if v_entry_id is null then
        raise exception 'exercise_not_available' using errcode = '42501';
      end if;

      v_set_pos := 0;
      for v_set in select * from jsonb_array_elements(coalesce(v_entry -> 'sets', '[]')) loop
        insert into public.session_sets (user_id, session_exercise_id, position, set_type, weight_kg, reps, completed_at)
        values (
          v_user, v_entry_id, v_set_pos,
          case when v_set ->> 'set_type' = 'warmup' then 'warmup' else 'working' end,
          (v_set ->> 'weight_kg')::numeric, (v_set ->> 'reps')::integer, v_at
        );
        v_set_pos := v_set_pos + 1;
      end loop;
      if v_set_pos = 0 then
        update public.session_exercises set skipped = true where id = v_entry_id;
      end if;
      v_pos := v_pos + 1;
    end loop;
  end loop;

  return jsonb_build_object('imported', v_imported, 'skipped', v_skipped, 'exercises', v_map);
end;
$$;

revoke execute on function public.import_workouts(text, jsonb, jsonb) from public, anon;
grant execute on function public.import_workouts(text, jsonb, jsonb) to authenticated;

create or replace function public.admin_activation(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz;
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  v_since := date_trunc('day', now()) - make_interval(days => v_days - 1);

  with
  cohort as (
    select u.id, u.created_at, u.email_confirmed_at,
      public.source_label(a.utm_source, a.referrer_host, coalesce(a.from_meta_ad, false)) as source,
      coalesce(a.utm_campaign, '') as campaign
    from auth.users u
    left join public.user_attribution a on a.user_id = u.id
    where u.created_at >= v_since
      and u.id not in (select user_id from public.admins)
      and u.id not in (select user_id from public.analytics_excluded_users)
  ),
  -- Finished workouts with at least one confirmed working set.
  workouts as (
    select ws.user_id, ws.id, ws.created_at,
      (ws.created_at at time zone 'Europe/London')::date as day,
      min(ss.completed_at) as first_set_at
    from public.workout_sessions ws
    join public.session_exercises se on se.session_id = ws.id and se.user_id = ws.user_id
    join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
    where ws.user_id in (select id from cohort)
      and ws.status = 'completed' and ws.import_key is null
      and ss.completed_at is not null
      and ss.set_type = 'working'
    group by ws.user_id, ws.id, ws.created_at
  ),
  firsts as (
    select distinct on (user_id) user_id, day as first_day, first_set_at
    from workouts order by user_id, created_at
  ),
  -- The earliest workout logged on a later day than the first.
  seconds as (
    select w.user_id, min(w.created_at) as second_at
    from workouts w join firsts f using (user_id)
    where w.day > f.first_day
    group by w.user_id
  ),
  people as (
    select c.id, c.source, c.campaign,
      c.email_confirmed_at is not null as confirmed,
      exists (select 1 from public.split_active_periods p where p.user_id = c.id) as split,
      f.user_id is not null as first_workout,
      greatest(extract(epoch from (f.first_set_at - c.created_at)) / 60, 0) as minutes_to_first_set,
      c.created_at <= now() - interval '7 days' as eligible7,
      c.created_at <= now() - interval '14 days' as eligible14,
      s.second_at < c.created_at + interval '7 days' as second7,
      s.second_at < c.created_at + interval '14 days' as second14,
      s.user_id is not null as second_any,
      exists (select 1 from public.payments p where p.user_id = c.id)
        or exists (select 1 from public.memberships m where m.user_id = c.id and m.status = 'paid') as paid
    from cohort c
    left join firsts f on f.user_id = c.id
    left join seconds s on s.user_id = c.id
  )
  select jsonb_build_object(
    'days', v_days,
    'since', v_since,
    'excluded_accounts', (select count(*) from public.analytics_excluded_users),
    'totals', (
      select jsonb_build_object(
        'signups', count(*),
        'confirmed', count(*) filter (where confirmed),
        'split', count(*) filter (where split),
        'first_workout', count(*) filter (where first_workout),
        'second_any', count(*) filter (where second_any),
        'eligible7', count(*) filter (where eligible7),
        'second7', count(*) filter (where eligible7 and coalesce(second7, false)),
        'eligible14', count(*) filter (where eligible14),
        'second14', count(*) filter (where eligible14 and coalesce(second14, false)),
        'paid', count(*) filter (where paid),
        'median_minutes_to_first_set', round((percentile_cont(0.5) within group (order by minutes_to_first_set))::numeric, 1)
      )
      from people
    ),
    'campaigns', (
      select coalesce(jsonb_agg(row_to_json(c) order by c.signups desc, c.source, c.campaign), '[]'::jsonb)
      from (
        select source, campaign,
          count(*) as signups,
          count(*) filter (where split) as split,
          count(*) filter (where first_workout) as first_workout,
          count(*) filter (where eligible7) as eligible7,
          count(*) filter (where eligible7 and coalesce(second7, false)) as second7,
          count(*) filter (where eligible14) as eligible14,
          count(*) filter (where eligible14 and coalesce(second14, false)) as second14,
          count(*) filter (where paid) as paid
        from people
        group by source, campaign
        order by count(*) desc
        limit 50
      ) c
    ),
    'test_accounts', (
      select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'note', x.note) order by x.created_at desc), '[]'::jsonb)
      from public.analytics_excluded_users x join auth.users u on u.id = x.user_id
    )
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.admin_glance()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/London')::date;
  v_y_start timestamptz := ((v_today - 1)::timestamp at time zone 'Europe/London');
  v_y_end timestamptz := (v_today::timestamp at time zone 'Europe/London');
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return (
  with excluded as (select user_id from public.admin_excluded_users(array['friends']))
  select jsonb_build_object(
    'yesterday', v_today - 1,
    'visits', (select count(*) from public.analytics_events where name = 'visit' and created_at >= v_y_start and created_at < v_y_end),
    'signups', (
      select count(*) from auth.users u
      where u.created_at >= v_y_start and u.created_at < v_y_end
        and u.id not in (select user_id from excluded)
    ),
    -- People whose first finished workout (with a confirmed working set) was yesterday.
    'first_workouts', (
      select count(*) from (
        select ws.user_id, min(ws.completed_at) as first_at
        from public.workout_sessions ws
        join public.session_exercises se on se.session_id = ws.id and se.user_id = ws.user_id
        join public.session_sets ss on ss.session_exercise_id = se.id and ss.user_id = se.user_id
        where ws.status = 'completed' and ws.import_key is null and ss.completed_at is not null and ss.set_type = 'working'
          and ws.user_id not in (select user_id from excluded)
        group by ws.user_id
      ) f where f.first_at >= v_y_start and f.first_at < v_y_end
    ),
    'payments', (select count(*) from public.payments where paid_at >= v_y_start and paid_at < v_y_end and (user_id is null or user_id not in (select user_id from excluded))),
    'revenue_pence', (select coalesce(sum(amount_pence), 0) from public.payments where paid_at >= v_y_start and paid_at < v_y_end and (user_id is null or user_id not in (select user_id from excluded))),
    'trials_ending_3d', (
      select count(*) from public.memberships
      where status = 'trial' and trial_ends_at > now() and trial_ends_at <= now() + interval '3 days'
        and user_id not in (select user_id from excluded)
    ),
    'cancelling', (select count(*) from public.memberships where status = 'paid' and cancel_at_period_end and user_id not in (select user_id from excluded)),
    'billing_issues', (select count(*) from public.memberships where status = 'paid' and billing_issue and user_id not in (select user_id from excluded)),
    'new_comments', (
      (select count(*) from public.survey_answers where detail is not null and created_at > now() - interval '24 hours' and user_id not in (select user_id from excluded))
      + (select count(*) from public.feedback where created_at > now() - interval '24 hours' and user_id not in (select user_id from excluded))
    )
  )
  );
end;
$$;
