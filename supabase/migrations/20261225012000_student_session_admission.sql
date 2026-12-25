create table private.account_setup (
  user_id uuid primary key references auth.users(id) on delete cascade,
  password_changed_at timestamptz
);
alter table private.account_setup enable row level security;
revoke all on private.account_setup from public, anon, authenticated;

-- Called only after the server has checked the provider login result.
create function public.admit_student_session(p_session_id uuid, p_user_id uuid, p_replace_session_id uuid default null)
returns text language plpgsql security definer set search_path = ''
as $sql$
declare
  active_count integer;
  checked_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 1));
  checked_at := clock_timestamp();

  if not exists (select 1 from private.user_roles where user_id = p_user_id and role_code = 'student')
    or exists (select 1 from private.login_lockouts where user_id = p_user_id and locked_until > checked_at)
    then return 'DENIED'; end if;

  if not exists (select 1 from private.account_setup where user_id = p_user_id and password_changed_at is not null)
    then return 'FIRST_LOGIN_REQUIRED'; end if;

  if exists (select 1 from private.user_sessions where id = p_session_id) then
    if public.resolve_application_session(p_session_id, p_user_id) = 'student'
      then return 'ADMITTED'; end if;
    return 'DENIED';
  end if;

  select count(*) into active_count from private.user_sessions
    where user_id = p_user_id and revoked_at is null
      and last_activity_at > checked_at - case when role_code = 'student' then interval '60 minutes' else interval '30 minutes' end;

  if active_count >= 2 then
    if p_replace_session_id is null or active_count > 2 then return 'DEVICE_LIMIT'; end if;
    update private.user_sessions set revoked_at = checked_at
    where id = p_replace_session_id and user_id = p_user_id and revoked_at is null and role_code = 'student'
      and last_activity_at > checked_at - interval '60 minutes';
    if not found then return 'DEVICE_LIMIT'; end if;
    insert into private.audit_logs(actor_id, event_code, entity_id)
      values (p_user_id, 'SESSION_REPLACED', p_replace_session_id);
  end if;

  insert into private.user_sessions (id, user_id, role_code, last_activity_at)
  values (p_session_id, p_user_id, 'student', checked_at);
  insert into private.audit_logs(actor_id, event_code, entity_id)
  values (p_user_id, 'SESSION_ADMITTED', p_session_id);
  return 'ADMITTED';
end;
$sql$;

create function public.touch_application_session(p_session_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $sql$
begin
  update private.user_sessions set last_activity_at = clock_timestamp()
  where id = p_session_id and user_id = p_user_id and revoked_at is null
    and last_activity_at > clock_timestamp() - case when role_code = 'student' then interval '60 minutes' else interval '30 minutes' end
    and (role_code = 'student' or privileged_verified_at is not null);
  return found;
end;
$sql$;

revoke all on function public.admit_student_session(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.touch_application_session(uuid,uuid) from public, anon, authenticated;
grant execute on function public.admit_student_session(uuid,uuid,uuid) to service_role;
grant execute on function public.touch_application_session(uuid,uuid) to service_role;
