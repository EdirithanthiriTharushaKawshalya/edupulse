begin;

create index if not exists file_assets_student_assignment_uploads
  on private.file_assets(assignment_id,created_at,id) where assignment_id is not null;

create function private.first_group_pdf(p_assignment_id uuid)
returns table(asset_id uuid, scan_status text)
language sql stable set search_path=''
as $sql$
  select f.id,f.scan_status
  from private.file_assets f
  left join storage.objects o on o.bucket_id='edu-quarantine' and o.name=f.object_path
  where f.assignment_id=p_assignment_id
    and (f.scan_status in ('CLEAN','REJECTED') or (f.bucket='edu-quarantine' and o.id is not null))
  order by coalesce(o.created_at,f.created_at), f.id
  limit 1;
$sql$;

create function private.group_submission_state(p_assignment_id uuid)
returns text language sql stable set search_path=''
as $sql$
  select case when exists(
    select 1 from private.submission_versions where assignment_id=p_assignment_id
  ) then 'FINALIZED'
  else coalesce((select case scan_status when 'REJECTED' then 'REJECTED_FINAL'
    when 'CLEAN' then 'FINALIZED' else 'PENDING_VERIFICATION' end
    from private.first_group_pdf(p_assignment_id)), 'OPEN') end;
$sql$;

revoke all on function private.first_group_pdf(uuid),private.group_submission_state(uuid) from public,anon,authenticated;

create or replace function public.prepare_submission_upload(p_student_id uuid, p_session_id uuid, p_assignment_id uuid)
returns table (asset_id uuid, object_path text)
language plpgsql security definer set search_path = ''
as $sql$
declare
  id uuid := gen_random_uuid();
  scoped_enrollment uuid;
  deadline timestamptz;
  grouped boolean;
begin
  if public.resolve_application_session(p_session_id, p_student_id) is distinct from 'student' then
    raise exception 'Student session required' using errcode = '42501';
  end if;

  select enrollment.id, paper.deadline_at, paper.lesson_group_id is not null
    into scoped_enrollment, deadline, grouped
  from private.student_paper_assignments assignment
  join private.enrollments enrollment on enrollment.id = assignment.enrollment_id
  join private.weekly_papers paper on paper.id = assignment.paper_id and paper.batch_id = enrollment.batch_id
  where assignment.id = p_assignment_id and assignment.status = 'ASSIGNED'
    and enrollment.student_id = p_student_id and paper.status = 'RELEASED'
    and paper.release_at <= now() and paper.late_until > now()
  for update of assignment, enrollment;
  if not found or not private.has_paid_access(scoped_enrollment, now()) then
    raise exception 'Upload cannot be authorized for this assignment' using errcode = '42501';
  end if;

  if grouped then
    if private.group_submission_state(p_assignment_id)<>'OPEN' then
      raise exception 'The first PDF upload is final for this paper' using errcode='55000';
    end if;

    -- Multiple requests before a file arrives reuse the same non-overwritable Storage path.
    return query
      select asset.id, asset.object_path
      from private.file_assets asset
      where asset.assignment_id=p_assignment_id and asset.uploaded_by=p_student_id
        and asset.bucket='edu-quarantine' and asset.scan_status='PENDING'
      order by asset.created_at,asset.id limit 1;
    if found then return; end if;
  elsif exists (select 1 from private.submission_versions version
    where version.assignment_id = p_assignment_id and version.is_current
      and (now() > deadline or exists (
        select 1 from private.script_assignments script
        join private.marking_records marking on marking.script_assignment_id = script.id
        where script.submission_id = version.id and (marking.version > 0 or marking.state = 'SUBMITTED')
      ))) then raise exception 'A replacement is not available'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_student_id::text, 0));
  if (select count(*) from private.file_assets asset where asset.uploaded_by = p_student_id
    and asset.bucket = 'edu-quarantine' and asset.created_at > now() - interval '15 minutes') >= 3
    then raise exception 'Too many recent upload requests'; end if;

  insert into private.file_assets (id, bucket, object_path, uploaded_by, assignment_id)
  values (id, 'edu-quarantine', id::text || '.pdf', p_student_id, p_assignment_id);
  return query select id, id::text || '.pdf';
end;
$sql$;

create or replace function public.finish_teacher_pdf_scan(
  p_user_id uuid,p_session_id uuid,p_asset_id uuid,p_bytes integer,p_clean boolean
) returns text language plpgsql security definer set search_path=''
as $sql$
declare target record; previous uuid; previous_upload timestamptz; sequence integer;
begin
  select f.assignment_id,f.object_path,a.status as assignment_status,p.batch_id,p.release_at,p.deadline_at,p.late_until,p.lesson_group_id,o.created_at as uploaded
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

  -- A legacy signed target may still receive bytes. Only the first upload can be promoted.
  if target.lesson_group_id is not null and (
    exists(select 1 from private.submission_versions where assignment_id=target.assignment_id)
    or p_asset_id is distinct from (select asset_id from private.first_group_pdf(target.assignment_id))
  ) then
    update private.file_assets set scan_status='REJECTED' where id=p_asset_id;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
      values(p_user_id,target.batch_id,'STUDENT_PDF_REPLACEMENT_REJECTED',p_asset_id);
    return 'GROUP_UPLOAD_FINALIZED';
  end if;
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

create or replace function public.student_paper_upload_states(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_object_agg(a.id::text,case
    when p.lesson_group_id is not null and grouped.state<>'OPEN' then grouped.state
    when not private.has_paid_access(e.id,now()) then 'ACCESS_RESTRICTED'
    when p.status<>'RELEASED' or now()>=p.late_until then 'WINDOW_CLOSED'
    when exists(select 1 from private.submission_versions v
      where v.assignment_id=a.id and v.is_current and (now()>p.deadline_at or exists(
        select 1 from private.script_assignments s where s.submission_id=v.id and s.ended_at is null
      ))) then 'REPLACEMENT_LOCKED'
    else 'OPEN' end),'{}')
  from private.enrollments e join private.student_paper_assignments a on a.enrollment_id=e.id
  join private.weekly_papers p on p.id=a.paper_id
  cross join lateral (select case when p.lesson_group_id is not null then private.group_submission_state(a.id) end as state) grouped
  where e.student_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id)='student'
    and a.status='ASSIGNED' and p.release_at<=now();
$sql$;

create or replace function public.student_overview(p_student_id uuid, p_session_id uuid, p_batch_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $sql$
declare
  enrollment private.enrollments%rowtype;
  allowed boolean;
  papers jsonb := '[]';
  results jsonb := '[]';
begin
  if public.resolve_application_session(p_session_id, p_student_id) is distinct from 'student' then
    return null;
  end if;
  select * into enrollment from private.enrollments
    where batch_id = p_batch_id and student_id = p_student_id;
  if not found then return null; end if;
  allowed := private.has_paid_access(enrollment.id, now());
  if allowed then
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(paper)) order by paper."deadlineAt"), '[]') into papers
    from (
      select p.id, case when p.lesson_group_id is not null then private.group_submission_state(assignment.id) end as "groupSubmissionState",
        assignment.id as "assignmentId", p.title, p.deadline_at as "deadlineAt", p.late_until as "lateUntil"
      from private.student_paper_assignments assignment
      join private.weekly_papers p on p.id = assignment.paper_id and p.batch_id = enrollment.batch_id
      where assignment.enrollment_id = enrollment.id and assignment.status = 'ASSIGNED'
        and p.status = 'RELEASED' and p.release_at <= now() and p.late_until > now()
      order by p.deadline_at, p.id limit 10
    ) paper;
  end if;

  if allowed or enrollment.status = 'COMPLETED' then
    select coalesce(jsonb_agg(to_jsonb(result) order by result."releasedAt" desc), '[]') into results
    from (
      select latest.id, p.title, latest.released_at as "releasedAt",
        latest.score_hundredths as "earnedHundredths", latest.available_hundredths as "availableHundredths"
      from private.student_paper_assignments assignment
      join private.weekly_papers p on p.id = assignment.paper_id and p.batch_id = enrollment.batch_id
      join lateral (
        select id, released_at, score_hundredths, available_hundredths
        from private.result_versions version
        where version.assignment_id = assignment.id and version.released_at <= now()
        order by version.version desc limit 1
      ) latest on true
      where assignment.enrollment_id = enrollment.id and assignment.status = 'ASSIGNED'
      order by latest.released_at desc, latest.id limit 10
    ) result;
  end if;
  return jsonb_build_object('access', case when allowed then 'ACTIVE' else 'RESTRICTED' end,
    'papers', papers, 'releasedResults', results);
end;
$sql$;

commit;
