begin;

-- Record only the caller's activity using the database clock and existing
-- profile access policies. No other profile fields can change.
create or replace function public.record_user_activity()
returns timestamptz
language plpgsql security invoker
set search_path = pg_catalog
as $$
declare
  recorded_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;

  update public.profiles
  set last_seen_at = clock_timestamp()
  where id = auth.uid()
  returning last_seen_at into recorded_at;

  if not found then
    raise exception 'Account profile not found';
  end if;
  return recorded_at;
end;
$$;

revoke all on function public.record_user_activity() from public, anon;
grant execute on function public.record_user_activity() to authenticated;

commit;
