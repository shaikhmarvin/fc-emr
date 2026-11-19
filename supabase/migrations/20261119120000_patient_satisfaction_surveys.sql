begin;

create table if not exists public.patient_satisfaction_surveys (
  patient_id uuid not null references public.patients(id) on update cascade on delete cascade,
  survey_date date not null,
  finalized_at timestamptz not null default now(),
  prior_encounter_id uuid references public.encounters(id) on delete set null,
  prior_visit_date date not null,
  overall smallint not null check (overall between 1 and 5),
  listening smallint not null check (listening between 1 and 5),
  clarity smallint not null check (clarity between 1 and 5),
  comfort smallint not null check (comfort between 1 and 5),
  feedback text not null default '' check (char_length(feedback) <= 4000),
  prior_workflow jsonb not null,
  primary key (patient_id, survey_date),
  check (prior_visit_date < survey_date)
);

create index if not exists patient_satisfaction_surveys_date_idx on public.patient_satisfaction_surveys (survey_date desc, patient_id);

alter table public.patient_satisfaction_surveys enable row level security;
revoke all on public.patient_satisfaction_surveys from public, anon, authenticated;
grant select on public.patient_satisfaction_surveys to authenticated;

drop policy if exists "authorized research readers can read finalized satisfaction surveys" on public.patient_satisfaction_surveys;
create policy "authorized research readers can read finalized satisfaction surveys"
on public.patient_satisfaction_surveys for select to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) = 'marvin.shaikh@ttuhsc.edu'
  or (
    exists (select 1 from public.profiles where id = auth.uid() and role = 'leadership')
    and exists (select 1 from public.research_access_settings where id and leadership_enabled)
  )
);

-- Intake can look up the previous visit date and finalize. Its response never contains answers.
create or replace function public.patient_satisfaction_intake(
  target_patient_id uuid,
  collection_date date,
  ratings smallint[] default null,
  comments text default null,
  expected_prior_encounter_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $satisfaction_intake$
declare
  prior public.encounters%rowtype;
  saved_date date;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'leadership') then
    raise exception 'Leadership access required';
  end if;

  select prior_visit_date into saved_date
  from public.patient_satisfaction_surveys
  where patient_id = target_patient_id and survey_date = collection_date;

  if found then
    return jsonb_build_object('complete', true, 'priorVisitDate', saved_date);
  end if;

  select e.* into prior
  from public.encounters e
  where e.patient_id = target_patient_id
    and e.clinic_date < collection_date
    and e.cancelled_at is null
    and e.status <> 'cancelled'
    and (e.status = 'done' or e.soap_status = 'signed'
      or coalesce(e.visit_completed_at, e.done_at, e.pharmacy_picked_up_at) is not null)
    and regexp_replace(lower(btrim(coalesce(
      e.intake_data ->> 'visitType', e.intake_data ->> 'visit_type',
      to_jsonb(e) ->> 'visit_type', 'general'
    ))), '[ -]+', '_', 'g') not in (
      'refill', 'refills', 'refill_only', 'refills_only',
      'specialty', 'specialty_only', 'specialty_clinic_only'
    )
  order by e.clinic_date desc, e.created_at desc nulls last, e.id desc
  limit 1;

  if not found then
    return jsonb_build_object('complete', false, 'priorVisitDate', null);
  end if;

  if ratings is null then
    return jsonb_build_object('complete', false, 'priorVisitDate', prior.clinic_date, 'priorEncounterId', prior.id);
  end if;

  if collection_date is distinct from (now() at time zone 'America/Chicago')::date then
    raise exception 'Surveys can only be finalized on the current clinic date';
  end if;

  if prior.id is distinct from expected_prior_encounter_id then
    raise exception 'The previous visit changed. Reopen the survey to review the new date';
  end if;

  if array_ndims(ratings) is distinct from 1 or array_lower(ratings, 1) is distinct from 1
    or cardinality(ratings) <> 4
    or exists (select 1 from unnest(ratings) as rating where rating is null or rating not between 1 and 5)
  then
    raise exception 'Answer all four rating questions';
  end if;

  insert into public.patient_satisfaction_surveys (
    patient_id, survey_date, prior_encounter_id, prior_visit_date,
    overall, listening, clarity, comfort, feedback, prior_workflow
  ) values (
    target_patient_id, collection_date, prior.id, prior.clinic_date,
    ratings[1], ratings[2], ratings[3], ratings[4], btrim(coalesce(comments, '')),
    jsonb_build_object(
      'student', prior.assigned_student,
      'upperLevel', prior.assigned_upper_level,
      'room', prior.room,
      'createdAt', prior.created_at,
      'undergradCompletedAt', prior.undergrad_completed_at,
      'leadershipIntakeCompletedAt', prior.leadership_intake_completed_at,
      'roomedAt', prior.roomed_at,
      'studentAssignedAt', coalesce(prior.student_assigned_at, prior.assigned_at),
      'upperLevelAssignedAt', prior.upper_level_assigned_at,
      'visitCompletedAt', coalesce(prior.visit_completed_at, prior.done_at),
      'pharmacyPickedUpAt', prior.pharmacy_picked_up_at
    )
  )
  on conflict (patient_id, survey_date) do nothing;

  select prior_visit_date into saved_date
  from public.patient_satisfaction_surveys
  where patient_id = target_patient_id and survey_date = collection_date;

  return jsonb_build_object('complete', true, 'priorVisitDate', saved_date);
end;
$satisfaction_intake$;

revoke all on function public.patient_satisfaction_intake(uuid, date, smallint[], text, uuid) from public, anon;
grant execute on function public.patient_satisfaction_intake(uuid, date, smallint[], text, uuid) to authenticated;

commit;
