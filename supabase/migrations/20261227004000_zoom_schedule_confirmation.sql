begin;

create or replace function public.add_zoom_session(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_title text,p_starts_at timestamptz,p_url text
) returns void language plpgsql security definer set search_path='' as $$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
    then raise exception 'Batch unavailable' using errcode='42501'; end if;

  if p_starts_at is null or p_starts_at < now()-interval '2 minutes'
    or nullif(trim(p_title),'') is null or nullif(trim(p_url),'') is null
    then raise exception 'Invalid Zoom schedule' using errcode='22023'; end if;

  insert into private.zoom_classes(id,batch_id,title,starts_at,meeting_url,uses_batch_zoom)
  values (p_id,p_batch_id,trim(p_title),p_starts_at,p_url,false) on conflict(id) do nothing;
  if found then
    perform private.notify_zoom_change(p_batch_id,p_id,p_id);
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,p_batch_id,'ZOOM_LINK_PUBLISHED',p_id);
  elsif not exists (
    select 1 from private.zoom_classes c where c.id=p_id and c.batch_id=p_batch_id
      and c.title=trim(p_title) and c.starts_at=p_starts_at and c.meeting_url=p_url and c.cancellation_at is null
  ) then
    raise exception 'Zoom request already used' using errcode='23505';
  end if;
end;
$$;

create function public.teacher_upcoming_zoom_session(
  p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_class_id uuid
) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',c.id,'title',c.title,'starts_at',c.starts_at,'meeting_url',c.meeting_url,
    'state',case when c.starts_at>now() then 'UPCOMING' else 'LIVE' end)
  from private.zoom_classes c join private.batch_staff s on s.batch_id=c.batch_id
  where c.id=p_class_id and c.batch_id=p_batch_id and c.cancellation_at is null
    and c.starts_at+interval '2 hours'>now() and c.meeting_url is not null
    and s.user_id=p_user_id and s.role_code='teacher'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$$;

revoke all on function public.teacher_upcoming_zoom_session(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.teacher_upcoming_zoom_session(uuid,uuid,uuid,uuid) to service_role;
commit;
