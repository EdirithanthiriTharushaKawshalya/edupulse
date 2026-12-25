create table private.login_lockouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failures smallint not null default 0 check (failures between 0 and 5),
  locked_until timestamptz
);
alter table private.login_lockouts enable row level security;
revoke all on private.login_lockouts from public, anon, authenticated;

-- Configure as the hosted Password Verification Attempt hook where available.
create function public.edupulse_password_attempt(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $sql$
declare
  target_id uuid := (event->>'user_id')::uuid;
  correct boolean := (event->>'valid')::boolean;
  attempt private.login_lockouts%rowtype;
  decision jsonb := '{"decision":"reject","message":"Sign-in unavailable. Try again later.","should_logout_user":false}';
  checked_at timestamptz := clock_timestamp();
begin
  if target_id is null or correct is null then return decision; end if;
  insert into private.login_lockouts (user_id) values (target_id) on conflict do nothing;
  select * into attempt from private.login_lockouts where user_id = target_id for update;
  checked_at := clock_timestamp();

  if attempt.locked_until > checked_at then return decision; end if;
  if correct then
    update private.login_lockouts set failures = 0, locked_until = null where user_id = target_id;
    return '{"decision":"continue"}';
  end if;

  attempt.failures := case when attempt.locked_until is not null then 1 else attempt.failures + 1 end;
  if attempt.failures = 5 then
    update private.login_lockouts set failures = 5, locked_until = checked_at + interval '15 minutes'
      where user_id = target_id;
    insert into private.audit_logs(actor_id, event_code, entity_id)
      values (target_id, 'ACCOUNT_LOGIN_LOCKOUT', target_id);
    return decision;
  end if;

  update private.login_lockouts set failures = attempt.failures, locked_until = null where user_id = target_id;
  return '{"decision":"continue"}';
end;
$sql$;
revoke all on function public.edupulse_password_attempt(jsonb) from public, anon, authenticated;
grant execute on function public.edupulse_password_attempt(jsonb) to supabase_auth_admin;
