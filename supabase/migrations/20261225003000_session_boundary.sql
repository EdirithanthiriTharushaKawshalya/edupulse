create table private.user_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_code text not null,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  privileged_verified_at timestamptz,
  revoked_at timestamptz,
  foreign key (user_id, role_code) references private.user_roles(user_id, role_code)
);
create index active_sessions_user_idx on private.user_sessions(user_id) where revoked_at is null;
alter table private.user_sessions enable row level security;
revoke all on private.user_sessions from public, anon, authenticated;

-- Credentials and provider JWT validity are verified by the web backend before this lookup.
create function public.resolve_application_session(p_session_id uuid, p_user_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $sql$
  select role_code from private.user_sessions
  where id = p_session_id and user_id = p_user_id and revoked_at is null
    and last_activity_at > now() - case when role_code = 'student' then interval '60 minutes' else interval '30 minutes' end
    and (role_code = 'student' or privileged_verified_at is not null);
$sql$;
revoke all on function public.resolve_application_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.resolve_application_session(uuid, uuid) to service_role;
