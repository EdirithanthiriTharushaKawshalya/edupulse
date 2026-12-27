begin;

create function private.can_delete_unused_batch(p_batch uuid,p_teacher uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from private.audit_logs a where a.batch_id=p_batch and a.actor_id=p_teacher
      and a.event_code='BATCH_CREATED' and a.entity_id=p_batch
  ) and not exists (
    select 1 from private.audit_logs a where a.batch_id=p_batch
      and (a.actor_id is distinct from p_teacher or a.entity_id<>p_batch or a.event_code not in ('BATCH_CREATED','BATCH_UPDATED'))
  ) and not exists (
    select 1 from private.batch_staff s where s.batch_id=p_batch and (s.user_id<>p_teacher or s.role_code<>'teacher')
  ) and not exists (select 1 from private.enrollments where batch_id=p_batch)
    and not exists (select 1 from private.course_weeks where batch_id=p_batch)
    and not exists (select 1 from private.weekly_papers where batch_id=p_batch)
    and not exists (select 1 from private.paper_lesson_groups where batch_id=p_batch)
    and not exists (select 1 from private.improvement_packages where batch_id=p_batch)
    and not exists (select 1 from private.zoom_classes where batch_id=p_batch)
    and not exists (select 1 from private.batch_video_lessons where batch_id=p_batch)
    and not exists (select 1 from private.video_lesson_batches where batch_id=p_batch)
    and not exists (select 1 from private.drive_video_lessons where batch_id=p_batch)
    and not exists (select 1 from private.direct_messages where batch_id=p_batch)
    and not exists (select 1 from private.teacher_announcements where batch_id=p_batch)
    and not exists (select 1 from private.batch_deletion_requests where batch_id=p_batch);
$$;

create function public.delete_unused_batch(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare target private.batches%rowtype;
begin
  select b.* into target from private.batches b join private.batch_staff s on s.batch_id=b.id
  where b.id=p_batch_id and s.user_id=p_user_id and s.role_code='teacher'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of b;
  if not found then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_name is distinct from target.name then
    raise exception 'Batch name does not match' using errcode='22023';
  end if;
  if not private.can_delete_unused_batch(target.id,p_user_id) then
    raise exception 'Batch contains records or is outside your ownership' using errcode='22023';
  end if;
  delete from private.audit_logs where batch_id=target.id and actor_id=p_user_id and entity_id=target.id
    and event_code in ('BATCH_CREATED','BATCH_UPDATED');
  delete from private.batch_staff where batch_id=target.id and user_id=p_user_id and role_code='teacher';
  delete from private.batches where id=target.id;
end;
$$;

revoke all on function private.can_delete_unused_batch(uuid,uuid),
  public.delete_unused_batch(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.delete_unused_batch(uuid,uuid,uuid,text) to service_role;

create or replace function public.batch_deletion_workspace(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with actor as (select public.resolve_application_session(p_session_id,p_user_id) as role)
  select case
    when role='teacher' then coalesce((
      select jsonb_agg(jsonb_build_object('batchId',b.id,'canDeleteUnused',private.can_delete_unused_batch(b.id,p_user_id),'canRequest',private.replacement_batch_started(b.id,p_user_id),
        'requestedAt',r.requested_at,'approvedAt',r.approved_at,'exportedAt',x.exported_at))
      from private.batch_staff s join private.batches b on b.id=s.batch_id
      left join private.batch_deletion_requests r on r.batch_id=b.id
      left join private.batch_export_receipts x on x.batch_id=b.id and x.teacher_id=s.user_id
      where s.user_id=p_user_id and s.role_code='teacher'
    ),'[]')
    when role='technical_admin' then coalesce((
      select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (
        select r.id,r.batch_name,r.requested_at,r.approved_at,r.deleted_at,
          coalesce(u.raw_user_meta_data->>'full_name',u.email,'Teacher account') as teacher
        from private.batch_deletion_requests r left join auth.users u on u.id=r.requested_by
        order by r.requested_at desc limit 100
      ) q
    ),'[]')
    else null end from actor;
$$;

commit;
