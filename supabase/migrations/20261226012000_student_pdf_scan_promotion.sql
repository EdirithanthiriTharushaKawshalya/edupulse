begin;

create function public.teacher_pdf_scan_target(p_user_id uuid,p_session_id uuid,p_asset_id uuid)
returns text language sql stable security definer set search_path=''
as $sql$
  select f.object_path from private.file_assets f
    join private.student_paper_assignments a on a.id=f.assignment_id
    join private.weekly_papers p on p.id=a.paper_id
    join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
    join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
  where f.id=p_asset_id and f.bucket='edu-quarantine' and f.scan_status='PENDING'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create function public.finish_teacher_pdf_scan(
  p_user_id uuid,p_session_id uuid,p_asset_id uuid,p_bytes integer,p_clean boolean
) returns text language plpgsql security definer set search_path=''
as $sql$
declare target record; previous uuid; previous_upload timestamptz; sequence integer;
begin
  select f.assignment_id,f.object_path,a.status as assignment_status,p.batch_id,p.release_at,p.deadline_at,p.late_until,o.created_at as uploaded
    into target
  from private.file_assets f
    join private.student_paper_assignments a on a.id=f.assignment_id
    join private.weekly_papers p on p.id=a.paper_id
    join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
    join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
  where f.id=p_asset_id and f.bucket='edu-quarantine' and f.scan_status='PENDING'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of f,a;
  if not found then return 'UNAVAILABLE'; end if;
  if not p_clean or target.assignment_status<>'ASSIGNED' or target.uploaded<target.release_at or target.uploaded>target.late_until then
    update private.file_assets set scan_status='REJECTED' where id=p_asset_id;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,target.batch_id,'STUDENT_PDF_REJECTED',p_asset_id);
    return 'REJECTED';
  end if;

  select id,accepted_at into previous,previous_upload from private.submission_versions where assignment_id=target.assignment_id and is_current for update;
  if previous is not null and (target.uploaded<=previous_upload or target.uploaded>target.deadline_at or exists (
    select 1 from private.script_assignments where submission_id=previous and ended_at is null
  )) then
    update private.file_assets set scan_status='REJECTED' where id=p_asset_id;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,target.batch_id,'STUDENT_PDF_REPLACEMENT_REJECTED',p_asset_id);
    return 'REPLACEMENT_BLOCKED';
  end if;
  if p_bytes is null or p_bytes not between 8 and 26214400 or not exists (
    select 1 from storage.objects where bucket_id='edu-documents' and name=target.object_path
      and metadata->>'size'=p_bytes::text
  ) then return 'PROMOTION_INCOMPLETE'; end if;

  select coalesce(max(version),0)+1 into sequence from private.submission_versions where assignment_id=target.assignment_id;
  update private.submission_versions set is_current=false where id=previous;
  update private.file_assets set bucket='edu-documents',scan_status='CLEAN',bytes=p_bytes where id=p_asset_id;
  insert into private.submission_versions(assignment_id,file_id,version,eligibility,accepted_at)
    values(target.assignment_id,p_asset_id,sequence,case when target.uploaded<=target.deadline_at then 'ON_TIME' else 'LATE' end,target.uploaded);
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,target.batch_id,'STUDENT_PDF_ACCEPTED',p_asset_id);
  return 'ACCEPTED';
end;
$sql$;
revoke all on function public.teacher_pdf_scan_target(uuid,uuid,uuid),public.finish_teacher_pdf_scan(uuid,uuid,uuid,integer,boolean)
  from public,anon,authenticated;
grant execute on function public.teacher_pdf_scan_target(uuid,uuid,uuid),public.finish_teacher_pdf_scan(uuid,uuid,uuid,integer,boolean)
  to service_role;
create function public.student_paper_upload_states(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_object_agg(a.id::text,case
    when not private.has_paid_access(e.id,now()) then 'ACCESS_RESTRICTED'
    when p.status<>'RELEASED' or now()>=p.late_until then 'WINDOW_CLOSED'
    when exists(select 1 from private.submission_versions v
      where v.assignment_id=a.id and v.is_current and (now()>p.deadline_at or exists(
        select 1 from private.script_assignments s where s.submission_id=v.id and s.ended_at is null
      ))) then 'REPLACEMENT_LOCKED'
    else 'OPEN' end),'{}')
  from private.enrollments e join private.student_paper_assignments a on a.enrollment_id=e.id
  join private.weekly_papers p on p.id=a.paper_id
  where e.student_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id)='student'
    and a.status='ASSIGNED' and p.release_at<=now();
$sql$;
revoke all on function public.student_paper_upload_states(uuid,uuid) from public,anon,authenticated;
grant execute on function public.student_paper_upload_states(uuid,uuid) to service_role;
commit;
