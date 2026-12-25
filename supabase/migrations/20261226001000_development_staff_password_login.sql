begin;
alter table private.user_sessions add column development_project_ref text
  check (development_project_ref is null or development_project_ref ~ '^[a-z]{20}$');

create or replace function public.resolve_application_session(p_session_id uuid, p_user_id uuid)
returns text language sql stable security definer set search_path = ''
as $sql$
  select role_code from private.user_sessions
  where id = p_session_id and user_id = p_user_id and revoked_at is null
    and last_activity_at > now() - case when role_code = 'student' then interval '60 minutes' else interval '30 minutes' end
    and (role_code = 'student' or privileged_verified_at is not null
      or public.is_development_seed_target(development_project_ref));
$sql$;

create or replace function public.touch_application_session(p_session_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $sql$
begin
  update private.user_sessions set last_activity_at = clock_timestamp()
  where id = p_session_id and user_id = p_user_id and revoked_at is null
    and last_activity_at > clock_timestamp() - case when role_code = 'student' then interval '60 minutes' else interval '30 minutes' end
    and (role_code = 'student' or privileged_verified_at is not null
      or public.is_development_seed_target(development_project_ref));
  return found;
end;
$sql$;

create function public.admit_development_staff_session(
  p_session_id uuid, p_user_id uuid, p_project_ref text, p_replace_session_id uuid default null
)
returns text language plpgsql security definer set search_path = ''
as $sql$
declare
  account_role text;
  active_count integer;
  checked_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 1));
  checked_at := clock_timestamp();
  if not public.is_development_seed_target(p_project_ref)
    or not exists (select 1 from auth.users u where u.id = p_user_id
      and lower(u.email) like '%@edu-demo.example'
      and u.raw_app_meta_data->>'edupulse_seed' = 'edupulse-dev-v1'
      and u.raw_app_meta_data->>'edupulse_project' = p_project_ref)
    or exists (select 1 from private.login_lockouts where user_id = p_user_id and locked_until > checked_at)
  then return 'DENIED'; end if;

  select public.web_account_state(p_user_id)->>'role' into account_role;
  if account_role is null or account_role not in ('teacher', 'marker', 'technical_admin')
    or not exists (select 1 from private.account_setup where user_id = p_user_id and password_changed_at is not null)
  then return 'DENIED'; end if;

  if exists (select 1 from private.user_sessions where id = p_session_id) then
    if public.resolve_application_session(p_session_id, p_user_id) = account_role then return 'ADMITTED'; end if;
    return 'DENIED';
  end if;

  select count(*) into active_count from private.user_sessions
    where user_id = p_user_id and revoked_at is null and last_activity_at > checked_at - interval '30 minutes';
  if active_count >= 2 then
    if p_replace_session_id is null or active_count > 2 then return 'DEVICE_LIMIT'; end if;
    update private.user_sessions set revoked_at = checked_at
    where id = p_replace_session_id and user_id = p_user_id and revoked_at is null
      and last_activity_at > checked_at - interval '30 minutes';
    if not found then return 'DEVICE_LIMIT'; end if;
  end if;

  insert into private.user_sessions (id, user_id, role_code, last_activity_at, development_project_ref)
  values (p_session_id, p_user_id, account_role, checked_at, p_project_ref);
  return 'ADMITTED';
end;
$sql$;

revoke all on function public.admit_development_staff_session(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.admit_development_staff_session(uuid, uuid, text, uuid) to service_role;
commit;
