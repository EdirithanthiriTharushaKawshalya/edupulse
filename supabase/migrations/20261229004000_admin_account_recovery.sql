begin;

create table private.account_recovery_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email=lower(btrim(email)) and length(email) between 3 and 254),
  message text not null check (length(btrim(message)) between 1 and 1000),
  source_digest text check (source_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references auth.users(id) on delete set null
);
alter table private.account_recovery_requests enable row level security;
revoke all on private.account_recovery_requests from public, anon, authenticated;
create unique index account_recovery_one_open_per_email
  on private.account_recovery_requests(email) where handled_at is null;
create index account_recovery_created_idx on private.account_recovery_requests(created_at desc,id);
create index account_recovery_source_idx on private.account_recovery_requests(source_digest,created_at desc)
  where source_digest is not null;

create function public.submit_account_recovery_request(p_email text,p_message text,p_source_digest text)
returns boolean language plpgsql security definer set search_path=''
as $sql$
declare
  normalized_email text:=lower(btrim(p_email));
begin
  if normalized_email is null or length(normalized_email) not between 3 and 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_message is null or length(btrim(p_message)) not between 1 and 1000
    or (p_source_digest is not null and p_source_digest !~ '^[a-f0-9]{64}$')
  then raise exception 'Invalid recovery request' using errcode='22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('edupulse.account-recovery',0));
  if (select count(*) from private.account_recovery_requests where created_at>now()-interval '1 hour')>=120
    or (p_source_digest is not null and (
      select count(*) from private.account_recovery_requests
      where source_digest=p_source_digest and created_at>now()-interval '15 minutes'
    )>=6)
  then return false; end if;

  -- The public workflow never looks up whether this email belongs to an account.
  insert into private.account_recovery_requests(email,message,source_digest)
    values(normalized_email,btrim(p_message),p_source_digest)
    on conflict(email) where handled_at is null do nothing;
  return true;
end;
$sql$;

create function public.list_account_recovery_requests(
  p_user_id uuid,p_session_id uuid,p_handled boolean,p_offset integer
) returns jsonb language plpgsql stable security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'technical_admin'
    then raise exception 'Technical administrator required' using errcode='42501'; end if;
  if p_handled is null or p_offset is null or p_offset<0
    then raise exception 'Invalid inbox filter' using errcode='22023'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(item) order by item.created_at desc,item.id)
    from (
      select id,email,message,created_at,handled_at
      from private.account_recovery_requests
      where (handled_at is not null)=p_handled
      order by created_at desc,id limit 26 offset p_offset
    ) item
  ),'[]'::jsonb);
end;
$sql$;

create function public.handle_account_recovery_request(p_user_id uuid,p_session_id uuid,p_request_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'technical_admin'
    then raise exception 'Technical administrator required' using errcode='42501'; end if;
  update private.account_recovery_requests set handled_at=now(),handled_by=p_user_id
    where id=p_request_id and handled_at is null;
  if not found then
    return exists(select 1 from private.account_recovery_requests where id=p_request_id and handled_at is not null);
  end if;
  insert into private.audit_logs(actor_id,event_code,entity_id)
    values(p_user_id,'ACCOUNT_RECOVERY_REQUEST_HANDLED',p_request_id);
  return true;
end;
$sql$;

revoke all on function public.submit_account_recovery_request(text,text,text),
  public.list_account_recovery_requests(uuid,uuid,boolean,integer),
  public.handle_account_recovery_request(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.submit_account_recovery_request(text,text,text),
  public.list_account_recovery_requests(uuid,uuid,boolean,integer),
  public.handle_account_recovery_request(uuid,uuid,uuid) to service_role;

commit;
