begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (
  role in ('student', 'upper_level', 'resident', 'attending', 'leadership',
    'former_leadership', 'undergraduate', 'pharmacy', 'lab', 'social_work',
    'physical_therapy', 'counseling')
);

-- Admin is an app role backed by one immutable account binding. The owner
-- retains the leadership profile used by existing workflows and RPCs.
create table if not exists public.clinic_admin_account (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete restrict
);
alter table public.clinic_admin_account enable row level security;
revoke all on public.clinic_admin_account from public, anon, authenticated;
grant select on public.clinic_admin_account to service_role;

do $$
declare
  owner_id uuid;
begin
  if exists (select 1 from public.clinic_admin_account) then
    return;
  end if;

  select u.id into strict owner_id
  from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = 'marvin.shaikh@ttuhsc.edu'
    and u.email_confirmed_at is not null
    and p.role = 'leadership' and p.approval_status = 'approved';

  insert into public.clinic_admin_account (user_id) values (owner_id);
exception when no_data_found or too_many_rows then
  raise exception 'Expected one confirmed and approved clinic owner with a leadership profile';
end;
$$;

create or replace function public.is_clinic_admin()
returns boolean language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.clinic_admin_account a
    join public.profiles p on p.id = a.user_id
    where a.user_id = auth.uid() and p.approval_status = 'approved'
  );
$$;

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

create table if not exists public.app_suggestion_drafts (
  author_id uuid primary key references auth.users(id) on delete cascade,
  body text not null check (char_length(body) <= 12000),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_suggestions (
  id uuid primary key,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  body text not null check (char_length(body) <= 12000 and body ~ '[^[:space:]]'),
  submitted_at timestamptz not null default now()
);

create index if not exists app_suggestions_submitted_at_idx on public.app_suggestions (submitted_at desc, id desc);

alter table public.app_suggestion_drafts enable row level security;
alter table public.app_suggestions enable row level security;
revoke all on public.app_suggestion_drafts, public.app_suggestions from public, anon, authenticated;
grant select on public.app_suggestion_drafts, public.app_suggestions to authenticated;

drop policy if exists own_app_suggestion_draft on public.app_suggestion_drafts;
create policy own_app_suggestion_draft on public.app_suggestion_drafts
for select to authenticated using (
  author_id = (select auth.uid()) and exists (
    select 1 from public.profiles where id = (select auth.uid()) and approval_status = 'approved'
  )
);

drop policy if exists admin_reads_app_suggestions on public.app_suggestions;
create policy admin_reads_app_suggestions on public.app_suggestions
for select to authenticated using ((select public.is_clinic_admin()));

create or replace function public.persist_app_suggestion(
  suggestion_body text, expected_revision uuid, submission_id uuid default null
)
returns uuid language plpgsql security definer
set search_path = pg_catalog
as $$
declare
  actor uuid := auth.uid();
  actor_name text;
  current_revision uuid;
begin
  select coalesce(full_name, 'Clinic user') into actor_name
  from public.profiles where id = actor and approval_status = 'approved';
  if not found then
    raise exception 'An approved clinic account is required' using errcode = '42501';
  end if;

  if suggestion_body is null or char_length(suggestion_body) > 12000 then
    raise exception 'Suggestions can contain up to 12,000 characters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('app_suggestion:' || actor::text, 0));

  -- A retry after a lost response must not submit twice or discard a newer draft.
  if submission_id is not null and exists (
    select 1 from public.app_suggestions where id = submission_id and author_id = actor
  ) then
    return null;
  end if;

  select revision into current_revision from public.app_suggestion_drafts where author_id = actor;
  if current_revision is distinct from expected_revision then
    raise exception 'Your draft changed in another session. Reopen Suggestions to load the saved draft.'
      using errcode = '40001';
  end if;

  if submission_id is not null then
    insert into public.app_suggestions (id, author_id, author_name, body)
    values (submission_id, actor, actor_name, btrim(suggestion_body));
    delete from public.app_suggestion_drafts where author_id = actor;
    return null;
  end if;

  insert into public.app_suggestion_drafts (author_id, body)
  values (actor, suggestion_body)
  on conflict (author_id) do update
  set body = excluded.body, revision = excluded.revision, updated_at = excluded.updated_at
  returning revision into current_revision;

  return current_revision;
end;
$$;

revoke all on function public.persist_app_suggestion(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.persist_app_suggestion(text, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

select
  to_regclass('public.app_suggestion_drafts') as drafts_table,
  to_regprocedure('public.is_clinic_admin()') as admin_function,
  to_regprocedure('public.persist_app_suggestion(text,uuid,uuid)') as save_function;
