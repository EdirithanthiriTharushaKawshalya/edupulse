begin;

create table private.operations_evidence (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('BACKUP','RESTORE_TEST')),
  outcome text not null check (outcome in ('SUCCEEDED','FAILED')),
  completed_at timestamptz not null,
  reference text not null check (length(trim(reference)) between 1 and 160),
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now()
);
create index operations_evidence_latest on private.operations_evidence(kind,outcome,completed_at desc);
alter table private.operations_evidence enable row level security;

create table private.maintenance_windows (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  message text not null check (length(trim(message)) between 1 and 1600),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  emergency boolean not null,
  announced_by uuid not null references auth.users(id),
  announced_at timestamptz not null default now()
);
alter table private.maintenance_windows enable row level security;
alter table private.notifications add column maintenance_id uuid references private.maintenance_windows(id);

create table private.support_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  severity text not null check (severity in ('CRITICAL','HIGH','NORMAL')),
  reported_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id),
  first_response_at timestamptz,
  resolved_at timestamptz
);
create table private.support_incident_updates (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references private.support_incidents(id),
  body text not null check (length(trim(body)) between 1 and 1600),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index support_incident_updates_by_incident on private.support_incident_updates(incident_id,created_at,id);
alter table private.support_incidents enable row level security;
alter table private.support_incident_updates enable row level security;
create index if not exists audit_logs_recent on private.audit_logs(created_at desc,id desc);
alter table private.drive_recordings add column last_success_at timestamptz, add column last_failure_at timestamptz;

create function private.require_technical_admin(p_user_id uuid,p_session_id uuid)
returns void language plpgsql stable set search_path='' as $$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'technical_admin'
    then raise exception 'Technical administrator required' using errcode='42501'; end if;
end;
$$;

create function public.technical_admin_overview(p_user_id uuid,p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  return jsonb_build_object(
    'checkedAt',now(),
    'roles',(select coalesce(jsonb_agg(to_jsonb(r) order by r.role),'[]') from
      (select role_code as role,count(*) as accounts from private.user_roles group by role_code) r),
    'storage',(select coalesce(jsonb_agg(to_jsonb(b) order by b.bucket),'[]') from
      (select bucket,count(*) as files,coalesce(sum(bytes),0) as bytes from private.file_assets group by bucket) b),
    'lockedAccounts',(select count(*) from private.login_lockouts where locked_until>now()),
    'pendingDeletion',(select count(*) from private.batch_deletion_requests where deleted_at is null and approved_at is null),
    'approvedDeletion',(select count(*) from private.batch_deletion_requests where deleted_at is null and approved_at is not null),
    'openIncidents',(select count(*) from private.support_incidents where resolved_at is null),
    'driveWaiting',(select count(*) from private.drive_recordings where next_sync_at<=now()),
    'driveFailures',(select count(*) from private.drive_recordings where last_failure_at is not null
      and (last_success_at is null or last_failure_at>last_success_at)),
    'driveLastSuccess',(select max(last_success_at) from private.drive_recordings),
    'backupLastSuccess',(select max(completed_at) from private.operations_evidence where kind='BACKUP' and outcome='SUCCEEDED'),
    'backupLastFailure',(select max(completed_at) from private.operations_evidence where kind='BACKUP' and outcome='FAILED'),
    'restoreLastSuccess',(select max(completed_at) from private.operations_evidence where kind='RESTORE_TEST' and outcome='SUCCEEDED'),
    'maintenance',(select jsonb_build_object('title',title,'startsAt',starts_at,'endsAt',ends_at) from private.maintenance_windows
      where ends_at>now() order by starts_at,id limit 1)
  );
end;
$$;

create function public.technical_admin_audit(p_user_id uuid,p_session_id uuid,p_query text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  return (select coalesce(jsonb_agg(to_jsonb(item) order by item.created_at desc,item.id desc),'[]') from (
    select a.id::text,a.event_code,a.created_at,u.email as actor,b.name as batch
    from private.audit_logs a left join auth.users u on u.id=a.actor_id left join private.batches b on b.id=a.batch_id
    where p_query='' or strpos(lower(concat_ws(' ',a.event_code,u.email,b.name)),lower(left(p_query,100)))>0
    order by a.created_at desc,a.id desc limit 31 offset greatest(0,p_offset)
  ) item);
end;
$$;

create function public.technical_admin_sessions(p_user_id uuid,p_session_id uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  return (select coalesce(jsonb_agg(to_jsonb(item) order by item.last_activity_at desc,item.id),'[]') from (
    select s.id,s.role_code,u.email,s.last_activity_at,s.id=p_session_id as "current"
    from private.user_sessions s join auth.users u on u.id=s.user_id
    where s.revoked_at is null and s.last_activity_at>now()-case when s.role_code='student' then interval '60 minutes' else interval '30 minutes' end
      and (p_query='' or strpos(lower(coalesce(u.email,'')),lower(left(p_query,100)))>0)
      and public.resolve_application_session(s.id,s.user_id) is not null
    order by s.last_activity_at desc,s.id limit 50
  ) item);
end;
$$;

create function public.technical_admin_end_session(p_user_id uuid,p_session_id uuid,p_target uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  update private.user_sessions set revoked_at=now() where id=p_target and id<>p_session_id and revoked_at is null;
  if not found then return false; end if;
  insert into private.audit_logs(actor_id,event_code,entity_id) values(p_user_id,'ADMIN_SESSION_REVOKED',p_target);
  return true;
end;
$$;

create function public.technical_admin_operations(p_user_id uuid,p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  return jsonb_build_object(
    'evidence',(select coalesce(jsonb_agg(to_jsonb(q) order by q.completed_at desc,q.id),'[]') from (
      select id,kind,outcome,completed_at,reference from private.operations_evidence order by completed_at desc,id limit 20
    ) q),
    'maintenance',(select coalesce(jsonb_agg(to_jsonb(q) order by q.starts_at desc,q.id),'[]') from (
      select id,title,message,starts_at,ends_at,emergency from private.maintenance_windows order by starts_at desc,id limit 20
    ) q),
    'incidents',(select coalesce(jsonb_agg(to_jsonb(q) order by q.reported_at desc,q.id),'[]') from (
      select i.id,i.title,i.severity,i.reported_at,i.first_response_at,i.resolved_at,
        (select coalesce(jsonb_agg(to_jsonb(item) order by item.created_at desc,item.id),'[]') from (
          select u.id,u.body,u.created_at from private.support_incident_updates u
          where u.incident_id=i.id order by u.created_at desc,u.id limit 20
        ) item) as updates
      from private.support_incidents i order by (i.resolved_at is not null),i.reported_at desc,i.id limit 30
    ) q)
  );
end;
$$;

create function public.technical_admin_record_evidence(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_kind text,p_outcome text,p_completed_at timestamptz,p_reference text
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  if p_completed_at>now() then raise exception 'Enter a completion time in the past' using errcode='22023'; end if;
  insert into private.operations_evidence(id,kind,outcome,completed_at,reference,recorded_by)
    values(p_id,p_kind,p_outcome,p_completed_at,trim(p_reference),p_user_id) on conflict(id) do nothing;
  if not found then return; end if;
  insert into private.audit_logs(actor_id,event_code,entity_id)
    values(p_user_id,p_kind||'_'||p_outcome,p_id);
  if p_outcome='FAILED' then
    insert into private.notifications(recipient_id,event_key,event_code)
    select user_id,'operational-failure:'||p_id,p_kind||'_FAILED' from private.user_roles where role_code='technical_admin'
    on conflict(recipient_id,event_key) do nothing;
  end if;
end;
$$;

create function public.technical_admin_announce_maintenance(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_title text,p_message text,p_start timestamptz,p_end timestamptz,p_emergency boolean
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  if exists(select 1 from private.maintenance_windows where id=p_id and announced_by=p_user_id) then return; end if;
  if p_end<=greatest(p_start,now()) or (not p_emergency and p_start<now()+interval '48 hours')
    then raise exception 'Scheduled maintenance needs 48 hours notice' using errcode='22023'; end if;
  if not p_emergency and (
    exists(select 1 from private.zoom_classes c where c.cancellation_at is null
      and c.starts_at<p_end and c.starts_at+interval '2 hours'>p_start)
    or exists(select 1 from private.weekly_papers w where w.status='RELEASED'
      and w.deadline_at>p_start and w.deadline_at-interval '24 hours'<p_end)
  ) then raise exception 'Maintenance overlaps a class or paper deadline window' using errcode='22023'; end if;
  insert into private.maintenance_windows(id,title,message,starts_at,ends_at,emergency,announced_by)
    values(p_id,trim(p_title),trim(p_message),p_start,p_end,p_emergency,p_user_id) on conflict(id) do nothing;
  if not found then return; end if;
  insert into private.audit_logs(actor_id,event_code,entity_id) values(p_user_id,'MAINTENANCE_ANNOUNCED',p_id);
  insert into private.notifications(recipient_id,event_key,event_code,maintenance_id)
    select distinct r.user_id,'maintenance:'||p_id,'MAINTENANCE_ANNOUNCED',p_id from private.user_roles r
    join auth.users u on u.id=r.user_id where u.deleted_at is null and u.email_confirmed_at is not null
    on conflict(recipient_id,event_key) do nothing;
end;
$$;

create function public.technical_admin_record_incident(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_title text,p_severity text,p_body text
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  insert into private.support_incidents(id,title,severity,recorded_by)
    values(p_id,trim(p_title),p_severity,p_user_id) on conflict(id) do nothing;
  if not found then return; end if;
  insert into private.support_incident_updates(incident_id,body,recorded_by) values(p_id,trim(p_body),p_user_id);
  insert into private.audit_logs(actor_id,event_code,entity_id) values(p_user_id,'INCIDENT_RECORDED',p_id);
end;
$$;

create function public.technical_admin_update_incident(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_incident_id uuid,p_body text,p_resolve boolean
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.require_technical_admin(p_user_id,p_session_id);
  if exists(select 1 from private.support_incident_updates where id=p_id and incident_id=p_incident_id and recorded_by=p_user_id) then return; end if;
  update private.support_incidents set first_response_at=coalesce(first_response_at,now()),
    resolved_at=case when p_resolve then now() end
    where id=p_incident_id and resolved_at is null;
  if not found then raise exception 'Open incident required' using errcode='22023'; end if;
  insert into private.support_incident_updates(id,incident_id,body,recorded_by) values(p_id,p_incident_id,trim(p_body),p_user_id);
  insert into private.audit_logs(actor_id,event_code,entity_id)
    values(p_user_id,case when p_resolve then 'INCIDENT_RESOLVED' else 'INCIDENT_UPDATED' end,p_incident_id);
end;
$$;

revoke all on function private.require_technical_admin(uuid,uuid) from public,anon,authenticated;
revoke all on function public.technical_admin_overview(uuid,uuid),public.technical_admin_audit(uuid,uuid,text,integer),
  public.technical_admin_sessions(uuid,uuid,text),public.technical_admin_end_session(uuid,uuid,uuid),
  public.technical_admin_operations(uuid,uuid),
  public.technical_admin_record_evidence(uuid,uuid,uuid,text,text,timestamptz,text),
  public.technical_admin_announce_maintenance(uuid,uuid,uuid,text,text,timestamptz,timestamptz,boolean),
  public.technical_admin_record_incident(uuid,uuid,uuid,text,text,text),
  public.technical_admin_update_incident(uuid,uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.technical_admin_overview(uuid,uuid),public.technical_admin_audit(uuid,uuid,text,integer),
  public.technical_admin_sessions(uuid,uuid,text),public.technical_admin_end_session(uuid,uuid,uuid),
  public.technical_admin_operations(uuid,uuid),
  public.technical_admin_record_evidence(uuid,uuid,uuid,text,text,timestamptz,text),
  public.technical_admin_announce_maintenance(uuid,uuid,uuid,text,text,timestamptz,timestamptz,boolean),
  public.technical_admin_record_incident(uuid,uuid,uuid,text,text,text),
  public.technical_admin_update_incident(uuid,uuid,uuid,uuid,text,boolean) to service_role;

create or replace function public.finish_drive_recording(p_lease_id uuid, p_retry boolean) returns void
language sql security definer set search_path = '' as $$
  update private.drive_recordings r set lease_id=null,leased_until=null,
    last_success_at=case when p_retry then r.last_success_at else now() end,
    last_failure_at=case when p_retry then now() else r.last_failure_at end,
    next_sync_at=case
      when p_retry then least(r.next_sync_at,now()+interval '1 minute')
      when r.next_sync_at<=now() then r.next_sync_at
      when r.source='class' or not exists (
        select 1 from private.drive_video_lessons l where l.id=r.class_id and l.file_id=r.file_id and l.archived_at is null
      ) then 'infinity'::timestamptz
      else r.next_sync_at end
  where r.lease_id=p_lease_id;
$$;

create or replace function public.web_notifications(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item."createdAt" desc,item.id),'[]')
  from (
    select n.id,n.event_code as code,n.created_at as "createdAt",n.read_at as "readAt",coalesce(a.title,m.title) as title,
      coalesce(a.body,m.message) as body,m.starts_at as "startsAt",m.ends_at as "endsAt"
    from private.notifications n left join private.teacher_announcements a on a.id=n.announcement_id
    left join private.maintenance_windows m on m.id=n.maintenance_id
    where n.recipient_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id) is not null
    order by n.created_at desc,n.id limit 50
  ) item;
$sql$;

commit;
