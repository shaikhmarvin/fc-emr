alter table public.encounters
  add column if not exists presentation_completed_at timestamptz;

create or replace function public.complete_patient_presentation(target_encounter_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  completed_at timestamptz;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role in ('attending', 'resident')
      and approval_status = 'approved'
  ) then
    raise exception 'Attending or resident access is required' using errcode = '42501';
  end if;

  update public.encounters
  set presentation_completed_at = coalesce(presentation_completed_at, now())
  where id = target_encounter_id
    and status in ('roomed', 'in_visit')
    and soap_status is distinct from 'signed'
    and cancelled_at is null
    and visit_completed_at is null
    and done_at is null
  returning presentation_completed_at into completed_at;

  if not found then
    raise exception 'This visit is no longer active. Refresh the queue and check its status.';
  end if;

  return completed_at;
end;
$$;

revoke all on function public.complete_patient_presentation(uuid) from public, anon;
grant execute on function public.complete_patient_presentation(uuid) to authenticated;
