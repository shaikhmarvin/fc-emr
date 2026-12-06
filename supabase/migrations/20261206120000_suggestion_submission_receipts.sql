begin;

-- Can also run independently if the earlier combined migration did not apply.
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
  raise notice 'Suggestion inbox remains private until the approved clinic owner is configured';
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

revoke all on function public.is_clinic_admin() from public, anon, authenticated;
grant execute on function public.is_clinic_admin() to authenticated;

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

-- A successful response contains the stored suggestion ID, including on a retry.
create or replace function public.submit_app_suggestion(
  suggestion_body text, expected_revision uuid, submission_id uuid
)
returns uuid language plpgsql security invoker
set search_path = pg_catalog
as $$
begin
  if submission_id is null or suggestion_body is null
    or suggestion_body !~ '[^[:space:]]' then
    raise exception 'Enter a suggestion before submitting' using errcode = '22023';
  end if;
  perform public.persist_app_suggestion(suggestion_body, expected_revision, submission_id);
  return submission_id;
end;
$$;

revoke all on function public.submit_app_suggestion(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.submit_app_suggestion(text, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

select
  to_regclass('public.app_suggestion_drafts') as drafts_table,
  to_regclass('public.app_suggestions') as inbox_table,
  to_regprocedure('public.submit_app_suggestion(text,uuid,uuid)') as submit_function,
  exists (select 1 from public.clinic_admin_account) as admin_configured;
