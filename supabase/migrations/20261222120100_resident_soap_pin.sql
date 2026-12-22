create schema if not exists clinic_private;

create table clinic_private.resident_signature_pins (
  resident_id uuid primary key references public.profiles(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  attempt_window_started_at timestamptz not null default now()
);

alter table clinic_private.resident_signature_pins enable row level security;
revoke all on clinic_private.resident_signature_pins from public, anon, authenticated;

create function public.set_resident_signature_pin(raw_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if raw_pin is null or raw_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN must be exactly 4 digits';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'resident' and approval_status in ('pending', 'approved')
  ) then
    raise exception 'Resident account required' using errcode = '42501';
  end if;

  insert into clinic_private.resident_signature_pins (resident_id, pin_hash)
  values (auth.uid(), extensions.crypt(raw_pin, extensions.gen_salt('bf', 10)))
  on conflict (resident_id) do update
  set pin_hash = excluded.pin_hash, failed_attempts = 0, attempt_window_started_at = now();

  update public.profiles set signature_pin_set = true where id = auth.uid();
end;
$$;

create function public.sign_medical_soap_as_resident(
  target_encounter_id uuid,
  resident_id uuid,
  raw_pin text,
  expected_workflow_version bigint,
  reviewed_note text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer public.profiles%rowtype;
  credential clinic_private.resident_signature_pins%rowtype;
  visit public.encounters%rowtype;
  signed_at timestamptz := now();
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('student', 'upper_level') and approval_status = 'approved'
  ) then
    raise exception 'Approved student or upper-level account required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.clinic_charting_settings where id and medical_soap_enabled) then
    raise exception 'Medical SOAP is disabled';
  end if;

  select * into reviewer from public.profiles
  where id = resident_id and role = 'resident' and approval_status = 'approved';

  if not found then
    return jsonb_build_object('error', 'Select an approved resident.');
  end if;

  select * into credential from clinic_private.resident_signature_pins as pins
  where pins.resident_id = reviewer.id for update;
  if not found then
    return jsonb_build_object('error', 'This resident needs to set up a signature PIN.');
  end if;

  if credential.attempt_window_started_at <= signed_at - interval '5 minutes' then
    credential.failed_attempts := 0;
    credential.attempt_window_started_at := signed_at;
  end if;

  if credential.failed_attempts >= 5 then
    return jsonb_build_object('error', 'Too many incorrect PINs. Wait five minutes or sign in as the resident.');
  end if;

  if raw_pin is null or raw_pin !~ '^[0-9]{4}$'
     or extensions.crypt(raw_pin, credential.pin_hash) is distinct from credential.pin_hash then
    update clinic_private.resident_signature_pins as pins
    set failed_attempts = credential.failed_attempts + 1,
        attempt_window_started_at = credential.attempt_window_started_at
    where pins.resident_id = reviewer.id;
    return jsonb_build_object('error', 'Incorrect PIN.');
  end if;

  update clinic_private.resident_signature_pins as pins
  set failed_attempts = 0, attempt_window_started_at = signed_at
  where pins.resident_id = reviewer.id;

  update public.encounters as encounter
  set resident_signed_by = reviewer.id,
      resident_signed_at = signed_at,
      soap_status = 'awaiting_attending'
  where encounter.id = target_encounter_id
    and encounter.workflow_version = expected_workflow_version
    and encounter.cancelled_at is null
    and encounter.status is distinct from 'cancelled'
    and encounter.specialty_type is distinct from 'ophthalmology'
    and encounter.note_type is distinct from 'ophthalmology'
    and encounter.resident_signed_at is null
    and encounter.attending_signed_at is null
    and encounter.soap_author_role in ('student', 'upper_level', 'leadership')
    and encounter.soap_status in ('awaiting_upper', 'awaiting_attending')
    and btrim(coalesce(encounter.hpi, '')) <> ''
    and btrim(coalesce(encounter.objective, '')) <> ''
    and btrim(coalesce(encounter.assessment, '')) <> ''
    and btrim(coalesce(encounter.plan, '')) <> ''
    and reviewed_note = array[
      coalesce(encounter.hpi, ''),
      coalesce(encounter.objective, ''),
      coalesce(encounter.assessment, ''),
      coalesce(encounter.plan, ''),
      coalesce(encounter.notes, '')
    ]
  returning encounter.* into visit;

  if not found then
    return jsonb_build_object('error', 'The note is no longer eligible or has changed. Save any edits and reopen the visit before signing.');
  end if;

  insert into public.audit_log (
    encounter_id, patient_id, actor_user_id, actor_name, actor_role, action, details
  ) values (
    visit.id, visit.patient_id, reviewer.id, reviewer.full_name, 'resident',
    'soap_signed_resident', jsonb_build_object(
      'soapStatus', 'awaiting_attending', 'signedAt', signed_at,
      'signedByPin', true, 'deviceUserId', auth.uid()
    )
  );

  return jsonb_build_object('signed_at', signed_at, 'workflow_version', visit.workflow_version);
end;
$$;

revoke all on function public.set_resident_signature_pin(text) from public, anon, authenticated;
grant execute on function public.set_resident_signature_pin(text) to authenticated;
revoke all on function public.sign_medical_soap_as_resident(uuid, uuid, text, bigint, text[]) from public, anon, authenticated;
grant execute on function public.sign_medical_soap_as_resident(uuid, uuid, text, bigint, text[]) to authenticated;

-- The existing verifier serves attending SOAP and refill signatures only.
-- Resident PIN verification happens inside the resident review RPC.
create or replace function public.verify_signature_pin(target_user_id uuid, raw_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored_hash text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if raw_pin is null or raw_pin !~ '^[0-9]{4}$' then
    return false;
  end if;

  select signature_pin_hash into stored_hash
  from public.profiles
  where id = target_user_id
    and role = 'attending'
    and approval_status = 'approved'
    and signature_pin_set;

  return coalesce(stored_hash = extensions.crypt(raw_pin, nullif(stored_hash, '')), false);
end;
$$;

revoke all on function public.verify_signature_pin(uuid, text) from public, anon;
grant execute on function public.verify_signature_pin(uuid, text) to authenticated;
