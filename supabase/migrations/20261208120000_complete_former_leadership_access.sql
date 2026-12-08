begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (
  role in ('student', 'upper_level', 'resident', 'attending', 'leadership',
    'former_leadership', 'undergraduate', 'pharmacy', 'lab', 'social_work',
    'physical_therapy', 'counseling')
);

create or replace function public.is_former_clinic_leadership()
returns boolean language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'former_leadership' and approval_status = 'approved'
  );
$$;

revoke all on function public.is_clinic_admin(), public.is_former_clinic_leadership()
  from public, anon, authenticated;
grant execute on function public.is_clinic_admin(), public.is_former_clinic_leadership()
  to authenticated;

create or replace function public.guard_clinic_profile_roles()
returns trigger language plpgsql security definer
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.clinic_admin_account where user_id = old.id) then
      raise exception 'The clinic Admin account is protected' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if (new.id, new.role, new.approval_status) is distinct from
       (old.id, old.role, old.approval_status)
       and exists (select 1 from public.clinic_admin_account where user_id = old.id) then
      raise exception 'The clinic Admin account is protected' using errcode = '42501';
    end if;

    if new.role is not distinct from old.role then
      return new;
    end if;
  end if;

  if new.role = 'former_leadership'
    and coalesce(auth.role(), '') in ('anon', 'authenticated')
    and not exists (
      select 1 from public.profiles where id = auth.uid()
        and role = 'leadership' and approval_status = 'approved'
    ) then
    raise exception 'Approved leadership must assign this role' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_clinic_profile_roles() from public, anon, authenticated;
create or replace trigger guard_clinic_profile_roles
before insert or update or delete on public.profiles
for each row execute function public.guard_clinic_profile_roles();

create or replace function public.guard_former_clinic_writes()
returns trigger language plpgsql security definer
set search_path = pg_catalog
as $$
begin
  -- Include unapproved former accounts in the write block.
  if exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'former_leadership'
  ) then
    if tg_level = 'ROW' and tg_op = 'UPDATE' then
      if old.id = auth.uid()
        and (to_jsonb(new) - 'last_seen_at') = (to_jsonb(old) - 'last_seen_at') then
        return new;
      end if;
    end if;
    raise exception 'Former Leadership has read-only clinic access' using errcode = '42501';
  end if;
  if tg_level = 'STATEMENT' then return null; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.guard_former_clinic_writes() from public, anon, authenticated;

-- Triggers also protect clinic data reached through SECURITY DEFINER workflows.
do $$
declare
  relation record;
begin
  for relation in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
      and c.relname not in ('app_suggestion_drafts', 'app_suggestions')
      and not exists (
        select 1 from pg_depend d where d.classid = 'pg_class'::regclass
          and d.objid = c.oid and d.deptype = 'e'
      )
  loop
    execute format(
      'create or replace trigger aaa_guard_former_clinic_writes before %s on %I.%I
       for each %s execute function public.guard_former_clinic_writes()',
      case when relation.relname = 'profiles' then 'insert or update or delete'
        else 'insert or update or delete or truncate' end,
      relation.nspname, relation.relname,
      case when relation.relname = 'profiles' then 'row' else 'statement' end
    );
  end loop;
end;
$$;

create or replace trigger guard_former_profiles_truncate before truncate on public.profiles
for each statement execute function public.guard_former_clinic_writes();

-- Add visibility only to clinic records used for review. Account secrets,
-- other users' sticky notes, and suggestion records have separate access rules.
do $$
declare
  relation text;
begin
  foreach relation in array array[
    'patients', 'encounters', 'allergies', 'medications', 'refill_requests',
    'formulary_items', 'program_entries', 'program_settings', 'pap_entries',
    'social_work_notes', 'audit_log', 'clinic_board_messages', 'clinic_charting_settings',
    'clinic_resource_settings', 'clinic_staff_roster', 'lab_import_batches',
    'lab_import_packets', 'lab_import_audit_items', 'womens_health_day_settings',
    'patient_satisfaction_surveys', 'satisfaction_collection_settings', 'research_access_settings'
  ] loop
    if to_regclass(format('public.%I', relation)) is not null then
      execute format('drop policy if exists former_leadership_reads on public.%I', relation);
      execute format(
        'create policy former_leadership_reads on public.%I for select to authenticated
           using ((select public.is_former_clinic_leadership()))', relation
      );
    end if;
  end loop;
end;
$$;

drop policy if exists former_leadership_reads_lab_sources on storage.objects;
create policy former_leadership_reads_lab_sources on storage.objects
for select to authenticated using (
  bucket_id = 'lab-import-sources' and (select public.is_former_clinic_leadership())
);


notify pgrst, 'reload schema';
commit;
