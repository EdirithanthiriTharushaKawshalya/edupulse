begin;

create function private.configured_paper_maximum(p_paper uuid)
returns integer language sql stable set search_path=''
as $sql$
  with items as (select * from private.marking_leaf_items(p_paper)),
  optional as (
    select g.id,g.required_choices,c.item_id,coalesce(sum(i.maximum),0) as maximum
    from private.paper_optional_groups g join private.paper_optional_choices c on c.group_id=g.id
    left join items i on i.root=c.item_id where g.paper_id=p_paper
    group by g.id,g.required_choices,c.item_id
  ),
  groups as (
    select g.id, min(o.maximum) min_points,max(o.maximum) max_points,g.required_choices,count(o.item_id) choices
    from private.paper_optional_groups g left join optional o on o.id=g.id where g.paper_id=p_paper
    group by g.id,g.required_choices
  )
  select case when exists(select 1 from groups where choices<required_choices or min_points<=0 or min_points<>max_points)
    then null else nullif(
      coalesce((select sum(i.maximum) from items i where not exists(select 1 from optional o where o.item_id=i.root)),0)
      + coalesce((select sum(min_points*required_choices) from groups),0),0)::integer end;
$sql$;
revoke all on function private.configured_paper_maximum(uuid) from public,anon,authenticated;

create function public.marker_total_work(p_user_id uuid,p_session_id uuid,p_script_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select jsonb_build_object('title',p.title,'state',m.state,'code',s.anonymous_code,
    'scan',f.scan_status,'maximum',private.configured_paper_maximum(p.id),'earned',m.earned_hundredths)
  from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
  join private.weekly_papers p on p.id=r.paper_id
  join private.marking_records m on m.id=r.record_id
  join private.script_assignments s on s.id=m.script_assignment_id
  left join private.file_assets f on f.id=m.marked_file_id;
$sql$;

create function public.submit_marker_total(
  p_user_id uuid,p_session_id uuid,p_script_id uuid,p_earned integer
) returns text language plpgsql security definer set search_path=''
as $sql$
declare target record; maximum integer;
begin
  select r.*,m.marked_file_id into target from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
    join private.marking_records m on m.id=r.record_id and m.state in ('DRAFT','RETURNED') for update of m;
  if not found then return 'UNAVAILABLE'; end if;
  maximum:=private.configured_paper_maximum(target.paper_id);
  if maximum is null then return 'MAXIMUM_NOT_CONFIGURED'; end if;
  if p_earned is null or p_earned not between 0 and maximum then return 'INVALID_TOTAL'; end if;
  if not exists(select 1 from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    where f.id=target.marked_file_id and f.uploaded_by=p_user_id and f.scan_status in ('PENDING','CLEAN'))
  then return 'PDF_REQUIRED'; end if;

  update private.marking_records set state='SUBMITTED',version=version+1,updated_at=now(),
    earned_hundredths=p_earned,possible_hundredths=maximum,selected_options=null,student_feedback=null where id=target.record_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'MARKING_TOTAL_SUBMITTED',p_script_id);
  insert into private.notifications(recipient_id,event_key,event_code)
    select t.user_id,'marking-total:'||p_script_id||':'||m.version,'MARKING_COMPLETED' from private.batch_staff t
    join private.marking_records m on m.id=target.record_id
    where t.batch_id=target.batch_id and t.role_code='teacher' on conflict(recipient_id,event_key) do nothing;
  return 'SUBMITTED';
end;
$sql$;

create function public.teacher_marked_scan_target(p_user_id uuid,p_session_id uuid,p_asset_id uuid)
returns text language sql stable security definer set search_path=''
as $sql$
  select f.object_path from private.file_assets f
    join private.marking_records m on m.marked_file_id=f.id and m.state='SUBMITTED'
    join private.script_assignments s on s.id=m.script_assignment_id and s.ended_at is null
    join private.submission_versions v on v.id=s.submission_id and v.is_current
    join private.student_paper_assignments a on a.id=v.assignment_id
    join private.weekly_papers p on p.id=a.paper_id
    join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
    join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
  where f.id=p_asset_id and f.bucket='edu-quarantine' and f.scan_status='PENDING'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create function public.finish_teacher_marked_scan(
  p_user_id uuid,p_session_id uuid,p_asset_id uuid,p_bytes integer,p_clean boolean
) returns text language plpgsql security definer set search_path=''
as $sql$
declare target record;
begin
  select f.object_path,m.id as record_id,m.version,p.batch_id,s.id as script_id,s.marker_id into target
  from private.file_assets f
    join private.marking_records m on m.marked_file_id=f.id and m.state='SUBMITTED'
    join private.script_assignments s on s.id=m.script_assignment_id and s.ended_at is null
    join private.submission_versions v on v.id=s.submission_id and v.is_current
    join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id
  where f.id=p_asset_id and f.object_path=public.teacher_marked_scan_target(p_user_id,p_session_id,p_asset_id)
  for update of f,m;
  if not found then return 'UNAVAILABLE'; end if;
  if not p_clean then
    update private.file_assets set scan_status='REJECTED' where id=p_asset_id;
    update private.marking_records set state='RETURNED',updated_at=now() where id=target.record_id;
    insert into private.notifications(recipient_id,event_key,event_code)
      values(target.marker_id,'marked-pdf-rejected:'||p_asset_id,'MARKED_PDF_REJECTED') on conflict(recipient_id,event_key) do nothing;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
      values(p_user_id,target.batch_id,'MARKED_PDF_REJECTED',target.script_id);
    return 'REJECTED';
  end if;
  if p_bytes is null or p_bytes not between 8 and 26214400 or not exists (
    select 1 from storage.objects where bucket_id='edu-documents' and name=target.object_path and metadata->>'size'=p_bytes::text
  ) then return 'PROMOTION_INCOMPLETE'; end if;
  update private.file_assets set bucket='edu-documents',scan_status='CLEAN',bytes=p_bytes where id=p_asset_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'MARKED_PDF_VERIFIED',target.script_id);
  return 'ACCEPTED';
end;
$sql$;

revoke all on function public.marker_total_work(uuid,uuid,uuid),public.submit_marker_total(uuid,uuid,uuid,integer),
  public.teacher_marked_scan_target(uuid,uuid,uuid),public.finish_teacher_marked_scan(uuid,uuid,uuid,integer,boolean)
  from public,anon,authenticated;
grant execute on function public.marker_total_work(uuid,uuid,uuid),public.submit_marker_total(uuid,uuid,uuid,integer),
  public.teacher_marked_scan_target(uuid,uuid,uuid),public.finish_teacher_marked_scan(uuid,uuid,uuid,integer,boolean)
  to service_role;

create or replace function public.teacher_paper_review(p_user_id uuid,p_session_id uuid,p_paper_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select jsonb_build_object('title',p.title,'closed',p.late_until<=now(),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'student',u.email,'record',m.id,
      'state',m.state,'earned',m.earned_hundredths,'available',m.possible_hundredths,'feedback',m.student_feedback,
      'markedAsset',m.marked_file_id,'markedScan',f.scan_status,'markedPdf',f.bucket='edu-documents' and f.scan_status='CLEAN',
      'released',exists(select 1 from private.result_versions r where r.assignment_id=a.id and r.released_at is not null))
      order by u.email,v.id)
      from private.student_paper_assignments a join private.submission_versions v on v.assignment_id=a.id and v.is_current
      join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
      left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
      left join private.marking_records m on m.script_assignment_id=s.id
      left join private.file_assets f on f.id=m.marked_file_id where a.paper_id=p.id),'[]'))
  from private.weekly_papers p join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create or replace function public.release_reviewed_paper(p_user_id uuid,p_session_id uuid,p_paper_id uuid)
returns integer language plpgsql security definer set search_path=''
as $sql$
declare target private.weekly_papers%rowtype; released integer;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    then raise exception 'Teacher access required' using errcode='42501'; end if;
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and p.late_until<=now() for update of p;
  if not found then raise exception 'The submission window must be closed' using errcode='42501'; end if;
  perform 1 from private.student_paper_assignments where paper_id=target.id for update;
  if exists(select 1 from private.student_paper_assignments a join private.file_assets f on f.assignment_id=a.id
    join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    where a.paper_id=target.id and f.scan_status='PENDING') then raise exception 'Wait for uploaded scripts to be verified'; end if;
  if exists(select 1 from private.student_paper_assignments a join private.result_versions r on r.assignment_id=a.id
    where a.paper_id=target.id and r.released_at is not null) then raise exception 'This paper already has released results'; end if;
  if exists(select 1 from private.student_paper_assignments a
    join private.submission_versions v on v.assignment_id=a.id and v.is_current
    left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    left join private.marking_records m on m.script_assignment_id=s.id and m.state='SUBMITTED' and m.earned_hundredths is not null
    where a.paper_id=target.id and m.id is null) then raise exception 'Wait for every accepted submission to be marked'; end if;

  if exists(select 1 from private.student_paper_assignments a join private.submission_versions v on v.assignment_id=a.id and v.is_current
    join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    join private.marking_records m on m.script_assignment_id=s.id
    left join private.file_assets f on f.id=m.marked_file_id
    where a.paper_id=target.id and m.marked_file_id is not null and f.scan_status is distinct from 'CLEAN')
    then raise exception 'Wait for marked PDFs to be verified'; end if;

  with inserted as (
    insert into private.result_versions(assignment_id,version,score_hundredths,available_hundredths,feedback,released_at,released_by)
    select a.id,coalesce((select max(r.version) from private.result_versions r where r.assignment_id=a.id),0)+1,
      m.earned_hundredths,m.possible_hundredths,m.student_feedback,now(),p_user_id
    from private.student_paper_assignments a join private.submission_versions v on v.assignment_id=a.id and v.is_current
    join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    join private.marking_records m on m.script_assignment_id=s.id and m.state='SUBMITTED' and m.earned_hundredths is not null
    where a.paper_id=target.id returning id,assignment_id
  )
  insert into private.notifications(recipient_id,event_key,event_code)
    select e.student_id,'result-released:'||i.id,'RESULT_RELEASED' from inserted i
    join private.student_paper_assignments a on a.id=i.assignment_id join private.enrollments e on e.id=a.enrollment_id;
  get diagnostics released=row_count;
  if released=0 then raise exception 'No results to release'; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'PAPER_RESULTS_RELEASED',target.id);
  return released;
end;
$sql$;
commit;
