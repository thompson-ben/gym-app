-- In-app question for people who signed up but haven't logged a workout:
--
--   first_blocker  "What's stopping your first workout?"  asked on Train from 2 days after
--                  sign-up, until the first finished workout (within 30 days of signing up).
--
-- It complements the week-one check-in email from the founder (day 7, replies to hello@). One
-- tap to answer, optional short text, and it's never asked again once answered or skipped.
-- Answers appear in Admin → surveys.
--
-- Changes: allows the new question on survey_answers, and replaces survey_answer_ok,
-- my_survey_prompts and submit_survey with versions that know about it (otherwise unchanged).

-- Drop the old check on question, whatever Postgres named it.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.survey_answers'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%question%'
  loop
    execute format('alter table public.survey_answers drop constraint %I', c);
  end loop;
end $$;
alter table public.survey_answers add constraint survey_answers_question_check
  check (question in ('heard_from', 'trial_pulse', 'trial_exit', 'cancel_reason', 'first_blocker'));

create or replace function public.survey_answer_ok(p_question text, p_answer text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_answer = 'skipped' and p_question <> 'cancel_reason' or p_answer = any (case p_question
    when 'heard_from' then array['instagram', 'facebook', 'tiktok', 'friend', 'search', 'other']
    when 'trial_pulse' then array['bad', 'ok', 'great']
    when 'trial_exit' then array['too_expensive', 'not_training', 'missing_feature', 'other_app', 'just_looking', 'other']
    when 'first_blocker' then array['no_gym_yet', 'not_sure_how', 'missing_feature', 'other_app', 'just_looking', 'other']
    -- Stripe's cancellation_details.feedback values.
    when 'cancel_reason' then array['customer_service', 'low_quality', 'missing_features', 'other', 'switched_service', 'too_complex', 'too_expensive', 'unused']
    else array[]::text[]
  end);
$$;

create or replace function public.my_survey_prompts()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_created timestamptz;
  v_m public.memberships;
  v_done text[];
  v_out text[] := array[]::text[];
begin
  if v_user is null then
    return v_out;
  end if;
  select created_at into v_created from auth.users where id = v_user;
  select * into v_m from public.memberships where user_id = v_user;
  select coalesce(array_agg(question), array[]::text[]) into v_done from public.survey_answers where user_id = v_user;

  -- New accounts only: it's about where people came from.
  if not 'heard_from' = any (v_done) and v_created > now() - interval '30 days' then
    v_out := array_append(v_out, 'heard_from');
  end if;
  -- Two days in and still no finished workout: what's in the way?
  if not 'first_blocker' = any (v_done)
    and v_created <= now() - interval '2 days'
    and v_created > now() - interval '30 days'
    and not exists (select 1 from public.workout_sessions ws where ws.user_id = v_user and ws.status = 'completed') then
    v_out := array_append(v_out, 'first_blocker');
  end if;
  if v_m.status = 'trial' and v_m.trial_ends_at is not null then
    if v_m.trial_ends_at > now() then
      if not 'trial_pulse' = any (v_done)
        and v_created <= now() - interval '4 days'
        and exists (select 1 from public.workout_sessions ws where ws.user_id = v_user and ws.status = 'completed') then
        v_out := array_append(v_out, 'trial_pulse');
      end if;
    elsif not 'trial_exit' = any (v_done)
      and not exists (select 1 from public.payments p where p.user_id = v_user) then
      v_out := array_append(v_out, 'trial_exit');
    end if;
  end if;
  return v_out;
end;
$$;

create or replace function public.submit_survey(p_question text, p_answer text, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_detail text := nullif(btrim(coalesce(p_detail, '')), '');
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if p_question not in ('heard_from', 'trial_pulse', 'trial_exit', 'first_blocker') or not public.survey_answer_ok(p_question, p_answer) then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;
  insert into public.survey_answers (user_id, question, answer, detail)
  values (v_user, p_question, p_answer, left(v_detail, 500))
  on conflict (user_id, question) do update set answer = excluded.answer, detail = excluded.detail, created_at = now();
end;
$$;
