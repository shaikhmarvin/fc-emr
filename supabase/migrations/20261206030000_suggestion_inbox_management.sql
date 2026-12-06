begin;
alter table public.app_suggestions
  add column if not exists status text not null default 'new'
    check (status in ('new', 'resolved', 'denied', 'deleted')),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null;

create index if not exists app_suggestions_status_submitted_idx
on public.app_suggestions (status, submitted_at desc, id desc);

create or replace function public.manage_app_suggestion(
  suggestion_id uuid, next_status text, expected_status text
)
returns uuid language plpgsql security definer
set search_path = pg_catalog
as $$
declare
  current_status text;
begin
  if not public.is_clinic_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if next_status is null or next_status not in ('new', 'resolved', 'denied', 'deleted') then
    raise exception 'Invalid suggestion action' using errcode = '22023';
  end if;
  select status into current_status from public.app_suggestions
  where id = suggestion_id for update;
  if not found then
    raise exception 'Suggestion no longer exists' using errcode = 'P0002';
  end if;
  if current_status = next_status then return suggestion_id; end if;
  if current_status is distinct from expected_status then
    raise exception 'This suggestion changed in another session. Refresh the inbox.'
      using errcode = '40001';
  end if;
  update public.app_suggestions
  set status = next_status, reviewed_at = now(), reviewed_by = auth.uid()
  where id = suggestion_id;
  return suggestion_id;
end;
$$;

revoke all on function public.manage_app_suggestion(uuid,text,text) from public, anon, authenticated;
grant execute on function public.manage_app_suggestion(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
