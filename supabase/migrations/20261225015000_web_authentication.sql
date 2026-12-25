alter table private.account_setup add column temporary_expires_at timestamptz;
create table private.privileged_login_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  attempts smallint not null default 0 check (attempts between 0 and 5),
  consumed boolean not null default false
);
alter table private.privileged_login_codes enable row level security;
revoke all on private.privileged_login_codes from public, anon, authenticated;

create function public.web_account_state(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select jsonb_build_object(
    'role', min(r.role_code),
    'setupRequired', a.password_changed_at is null,
    'temporaryValid', coalesce(a.temporary_expires_at > now(), false)
  )
  from private.user_roles r left join private.account_setup a on a.user_id = r.user_id
  where r.user_id = p_user_id
  group by a.password_changed_at, a.temporary_expires_at
  having count(*) = 1;
$sql$;

create function public.record_initial_password_change(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $sql$
begin
  update private.account_setup set password_changed_at = now(), temporary_expires_at = null
  where user_id = p_user_id and password_changed_at is null and temporary_expires_at > now();
  return found;
end;
$sql$;

create function public.issue_privileged_login_code(p_user_id uuid, p_session_id uuid, p_digest text)
returns boolean language plpgsql security definer set search_path = ''
as $sql$
begin
  if not exists (select 1 from private.user_roles r join private.account_setup a on a.user_id=r.user_id
    where r.user_id=p_user_id and r.role_code != 'student' and a.password_changed_at is not null)
    or exists (select 1 from private.login_lockouts where user_id=p_user_id and locked_until > now())
  then return false; end if;
  insert into private.privileged_login_codes (user_id,session_id,digest)
  values(p_user_id,p_session_id,p_digest)
  on conflict (user_id) do update set session_id=excluded.session_id, digest=excluded.digest,
    issued_at=excluded.issued_at, expires_at=excluded.expires_at, attempts=0, consumed=false
  where private.privileged_login_codes.issued_at <= now() - interval '60 seconds';
  return found;
end;
$sql$;

create function public.verify_privileged_login_code(p_user_id uuid, p_session_id uuid, p_digest text, p_replace_session_id uuid default null)
returns text language plpgsql security definer set search_path = ''
as $sql$
declare
  challenge private.privileged_login_codes%rowtype;
  account_role text;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 1));
  select * into challenge from private.privileged_login_codes
    where user_id=p_user_id and session_id=p_session_id for update;
  if not found or challenge.consumed or challenge.expires_at <= now() or challenge.attempts >= 5
    then return 'INVALID'; end if;
  if challenge.digest is distinct from p_digest then
    update private.privileged_login_codes set attempts=attempts+1 where user_id=p_user_id;
    return 'INVALID';
  end if;
  if exists (select 1 from private.login_lockouts where user_id=p_user_id and locked_until > now())
    then return 'INVALID'; end if;
  select public.web_account_state(p_user_id)->>'role' into account_role;
  if account_role not in ('teacher','marker','technical_admin') or account_role is null then return 'INVALID'; end if;
  if (select count(*) from private.user_sessions where user_id=p_user_id and revoked_at is null
    and last_activity_at > now()-case when role_code='student' then interval '60 minutes' else interval '30 minutes' end) >= 2
  then
    if p_replace_session_id is null then return 'DEVICE_LIMIT'; end if;
    update private.user_sessions set revoked_at=now()
    where id=p_replace_session_id and user_id=p_user_id and revoked_at is null
      and last_activity_at > now()-case when role_code='student' then interval '60 minutes' else interval '30 minutes' end;
    if not found then return 'DEVICE_LIMIT'; end if;
  end if;
  update private.privileged_login_codes set consumed=true where user_id=p_user_id;
  insert into private.user_sessions (id,user_id,role_code,privileged_verified_at)
    values(p_session_id,p_user_id,account_role,now());
  return 'ADMITTED';
end;
$sql$;

create function public.revoke_web_session(p_user_id uuid,p_session_id uuid,p_all boolean default false)
returns void language sql security definer set search_path = ''
as $sql$
  update private.user_sessions set revoked_at=now()
  where user_id=p_user_id and revoked_at is null and (p_all or id=p_session_id);
  update private.privileged_login_codes set consumed=true
  where user_id=p_user_id and (p_all or session_id=p_session_id);
$sql$;

create function public.list_web_sessions(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'lastActivity',last_activity_at,'current',id=p_session_id)
    order by last_activity_at desc),'[]') from private.user_sessions
  where user_id=p_user_id and revoked_at is null
    and last_activity_at > now()-case when role_code='student' then interval '60 minutes' else interval '30 minutes' end
    and public.resolve_application_session(p_session_id,p_user_id) is not null;
$sql$;

revoke all on function public.web_account_state(uuid), public.record_initial_password_change(uuid),
  public.issue_privileged_login_code(uuid,uuid,text), public.verify_privileged_login_code(uuid,uuid,text,uuid),
  public.revoke_web_session(uuid,uuid,boolean), public.list_web_sessions(uuid,uuid) from public, anon, authenticated;
grant execute on function public.web_account_state(uuid), public.record_initial_password_change(uuid),
  public.issue_privileged_login_code(uuid,uuid,text), public.verify_privileged_login_code(uuid,uuid,text,uuid),
  public.revoke_web_session(uuid,uuid,boolean), public.list_web_sessions(uuid,uuid) to service_role;

-- The server calls this only after successful password or email-code verification.
create function public.web_replacement_devices(p_user_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'lastActivity',last_activity_at)
    order by last_activity_at desc), '[]')
  from private.user_sessions where user_id=p_user_id and revoked_at is null
    and last_activity_at > now()-case when role_code='student' then interval '60 minutes' else interval '30 minutes' end;
$sql$;
revoke all on function public.web_replacement_devices(uuid) from public, anon, authenticated;
grant execute on function public.web_replacement_devices(uuid) to service_role;
