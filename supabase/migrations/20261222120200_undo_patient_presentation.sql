create or replace function public.undo_patient_presentation(target_encounter_id uuid, expected_completed_at timestamptz)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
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
  set presentation_completed_at = null
  where id = target_encounter_id
    and presentation_completed_at = expected_completed_at
    and status in ('roomed', 'in_visit')
    and soap_status is distinct from 'signed'
    and cancelled_at is null
    and visit_completed_at is null
    and done_at is null;

  if not found then
    raise exception 'The visit or presentation status has changed. Refresh the queue and try again.';
  end if;
end;
$$;

revoke all on function public.undo_patient_presentation(uuid, timestamptz) from public, anon;
grant execute on function public.undo_patient_presentation(uuid, timestamptz) to authenticated;
