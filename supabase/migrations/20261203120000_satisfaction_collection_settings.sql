begin;

create table public.satisfaction_collection_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true
);

insert into public.satisfaction_collection_settings (id) values (true);

alter table public.satisfaction_collection_settings enable row level security;
revoke all on public.satisfaction_collection_settings from public, anon, authenticated;
grant select, update (enabled) on public.satisfaction_collection_settings to authenticated;

create policy "clinic leadership and research owner can read survey collection setting"
on public.satisfaction_collection_settings for select to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) = 'marvin.shaikh@ttuhsc.edu'
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'leadership' and approval_status = 'approved')
);

create policy "clinic leadership and research owner can update survey collection setting"
on public.satisfaction_collection_settings for update to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) = 'marvin.shaikh@ttuhsc.edu'
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'leadership' and approval_status = 'approved')
);

alter publication supabase_realtime add table public.satisfaction_collection_settings;

create function public.guard_satisfaction_collection()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $guard$
declare
  collection_enabled boolean;
begin
  select enabled into collection_enabled
  from public.satisfaction_collection_settings
  where id
  for share;

  if collection_enabled is distinct from true then
    raise exception 'Satisfaction survey collection is paused';
  end if;

  return new;
end;
$guard$;

revoke all on function public.guard_satisfaction_collection() from public, anon, authenticated;

create trigger guard_satisfaction_collection
before insert on public.patient_satisfaction_surveys
for each row execute function public.guard_satisfaction_collection();

commit;
