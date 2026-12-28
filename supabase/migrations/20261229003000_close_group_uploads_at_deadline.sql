begin;

create function private.paper_upload_cutoff(p_deadline timestamptz,p_late_until timestamptz,p_group uuid)
returns timestamptz language sql immutable set search_path=''
as $sql$
  select case when p_group is null then p_late_until else p_deadline end;
$sql$;
revoke all on function private.paper_upload_cutoff(timestamptz,timestamptz,uuid) from public,anon,authenticated;

-- Keep pending uploads already received under the previous 24-hour policy eligible for scanning.
alter table private.file_assets add column group_late_upload_grandfathered boolean not null default false;
update private.file_assets f set group_late_upload_grandfathered=true
from private.student_paper_assignments a
join private.weekly_papers p on p.id=a.paper_id
join storage.objects o on o.bucket_id='edu-quarantine'
where f.assignment_id=a.id and f.bucket='edu-quarantine' and f.scan_status='PENDING'
  and o.name=f.object_path and p.lesson_group_id is not null
  and o.created_at>=p.deadline_at and o.created_at<=p.late_until;

-- Signed uploads skip policy checks at completion. Reject the object write at the cutoff.
create function private.guard_group_pdf_deadline()
returns trigger language plpgsql security definer set search_path=''
as $sql$
declare deadline timestamptz;
begin
  select p.deadline_at into deadline
  from private.file_assets f
  join private.student_paper_assignments a on a.id=f.assignment_id
  join private.weekly_papers p on p.id=a.paper_id
  where f.bucket='edu-quarantine' and f.object_path=new.name and p.lesson_group_id is not null
  for share of p;
  if found and clock_timestamp()>=deadline then
    raise exception 'The submission deadline has passed' using errcode='P0001';
  end if;
  return new;
end;
$sql$;
revoke all on function private.guard_group_pdf_deadline() from public,anon,authenticated;
create trigger guard_group_pdf_deadline
before insert or update of bucket_id, name on storage.objects
for each row when (new.bucket_id='edu-quarantine')
execute function private.guard_group_pdf_deadline();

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
    and paper.release_at <= now() and private.paper_upload_cutoff(paper.deadline_at,paper.late_until,paper.lesson_group_id) > clock_timestamp()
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
  select f.assignment_id,f.object_path,a.status as assignment_status,p.batch_id,p.release_at,p.deadline_at,p.late_until,p.lesson_group_id,f.group_late_upload_grandfathered,o.created_at as uploaded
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
  if target.lesson_group_id is not null and not target.group_late_upload_grandfathered
    and target.uploaded>=target.deadline_at then
    update private.file_assets set scan_status='REJECTED' where id=p_asset_id;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
      values(p_user_id,target.batch_id,'STUDENT_PDF_AFTER_DEADLINE_REJECTED',p_asset_id);
    return 'DEADLINE_CLOSED';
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
    when p.status<>'RELEASED' or now()>=private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id) then 'WINDOW_CLOSED'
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
        and p.status = 'RELEASED' and p.release_at <= now() and private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id) > now()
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

create or replace function public.grouped_paper_work_queue(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $sql$
declare actor text := public.resolve_application_session(p_session_id,p_user_id);
begin
  if actor='teacher' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.accepted desc,q.id) from (
      select v.id,p.id as paper_id,p.title,b.name as batch,u.email as student,v.accepted_at as accepted,v.eligibility,
        s.anonymous_code as code,m.state, s.anonymity_reviewed_at is not null as reviewed,s.marker_id, assigned.email as marker_email,
        coalesce((select jsonb_agg(jsonb_build_object('id',bs.user_id,'email',mu.email) order by mu.email)
          from private.batch_staff bs join auth.users mu on mu.id=bs.user_id where bs.batch_id=b.id and bs.role_code='marker'),'[]') as markers
      from private.submission_versions v join private.student_paper_assignments a on a.id=v.assignment_id
      join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
      join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id join private.batches b on b.id=p.batch_id
      join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
      join private.file_assets f on f.id=v.file_id and f.scan_status='CLEAN' and f.bucket='edu-documents'
      left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
      left join auth.users assigned on assigned.id=s.marker_id
      left join private.marking_records m on m.script_assignment_id=s.id
      where v.is_current order by v.accepted_at desc,v.id limit (case when p_lesson is null then 100 else null end)
    ) q),'[]');
  elsif actor='marker' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.assigned_at desc,q.id) from (
      select s.id,p.title,p.lesson_group_id,lg.title as lesson,s.anonymous_code as code,s.assigned_at,m.state
      from private.script_assignments s join private.submission_versions v on v.id=s.submission_id and v.is_current
      join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
      join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='marker'
      join private.marking_records m on m.script_assignment_id=s.id
      where (p_lesson is null or p.lesson_group_id=p_lesson) and s.marker_id=p_user_id and s.ended_at is null and s.anonymity_reviewed_at is not null
      order by s.assigned_at desc,s.id limit (case when p_lesson is null then 100 else null end)
    ) q),'[]');
  elsif actor='student' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.deadline desc,q.id) from (
      select a.id,p.title,p.lesson_group_id,lg.title as lesson,case when private.has_paid_access(e.id,now()) then p.instructions end as instructions,b.name as batch,p.deadline_at as deadline,p.late_until,
        private.has_paid_access(e.id,now()) and private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id)>now()
          and p.status='RELEASED' and (p.lesson_group_id is null or private.group_submission_state(a.id)='OPEN') as can_submit,
        v.accepted_at as accepted, v.eligibility,
        exists(select 1 from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
          where f.assignment_id=a.id and f.scan_status='PENDING') as pending_scan,
        score.score_hundredths,score.available_hundredths,score.released_at,score.feedback
      from private.student_paper_assignments a join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
      join private.enrollments e on e.id=a.enrollment_id join private.batches b on b.id=p.batch_id
      left join private.submission_versions v on v.assignment_id=a.id and v.is_current
      left join lateral (
        select r.* from private.result_versions r where r.assignment_id=a.id and r.released_at<=now()
          and (private.has_paid_access(e.id,now()) or e.status='COMPLETED') order by r.version desc limit 1
      ) score on true
      where (p_lesson is null or p.lesson_group_id=p_lesson) and e.student_id=p_user_id and a.status='ASSIGNED' and p.status in ('RELEASED','ARCHIVED')
        and p.release_at<=now() order by p.deadline_at desc,a.id limit (case when p_lesson is null then 100 else null end)
    ) q),'[]');
  end if;
  return null;
end;
$sql$;

create or replace function public.teacher_result_release_queue(p_user_id uuid,p_session_id uuid,p_paper_id uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.closes_at desc,item.id),'[]') from (
    select p.id,p.title,b.name as batch,private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id) as closes_at,
      private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id)<=now() as closed, s.*
    from (
      select w.* from private.weekly_papers w
      join private.batch_staff t on t.batch_id=w.batch_id and t.user_id=p_user_id and t.role_code='teacher'
      where (p_paper_id is null or w.id=p_paper_id) and w.status in ('RELEASED','ARCHIVED')
        and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      order by private.paper_upload_cutoff(w.deadline_at,w.late_until,w.lesson_group_id) desc,w.id limit 100
    ) p join private.batches b on b.id=p.batch_id
    cross join lateral (
      select count(*) filter(where state='READY') as ready,
        count(*) filter(where state='AWAITING_UPLOAD_SCAN') as upload_scan,
        count(*) filter(where state='AWAITING_MARKS') as awaiting_marks,
        count(*) filter(where state='AWAITING_MARKED_PDF') as marked_pdf_scan,
        count(*) filter(where state='NO_SUBMISSION') as missing,
        count(*) filter(where state='RELEASED') as released,max(released_at) as last_released_at
      from private.paper_release_candidates(p.id)
    ) s
  ) item;
$sql$;

create or replace function public.teacher_lesson_release_queue(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.closes_at desc,item.id),'[]') from (
    select p.id,p.title,b.name as batch,lg.title as lesson,private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id) as closes_at,
      private.paper_upload_cutoff(p.deadline_at,p.late_until,p.lesson_group_id)<=now() as closed, s.*
    from (
      select w.* from private.weekly_papers w
      join private.batch_staff t on t.batch_id=w.batch_id and t.user_id=p_user_id and t.role_code='teacher'
      where (p_lesson is null or w.lesson_group_id=p_lesson) and w.status in ('RELEASED','ARCHIVED')
        and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      order by private.paper_upload_cutoff(w.deadline_at,w.late_until,w.lesson_group_id) desc,w.id limit (case when p_lesson is null then 100 else null end)
    ) p join private.batches b on b.id=p.batch_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
    cross join lateral (
      select count(*) filter(where state='READY') as ready,
        count(*) filter(where state='AWAITING_UPLOAD_SCAN') as upload_scan,
        count(*) filter(where state='AWAITING_MARKS') as awaiting_marks,
        count(*) filter(where state='AWAITING_MARKED_PDF') as marked_pdf_scan,
        count(*) filter(where state='NO_SUBMISSION') as missing,
        count(*) filter(where state='RELEASED') as released,max(released_at) as last_released_at
      from private.paper_release_candidates(p.id)
    ) s
  ) item;
$sql$;

create or replace function public.release_teacher_results(p_user_id uuid,p_session_id uuid,p_paper_id uuid,p_mode text)
returns jsonb language plpgsql security definer set search_path=''
as $sql$
declare target private.weekly_papers%rowtype; published integer;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or p_mode is null or p_mode not in ('complete','ready')
  then raise exception 'Teacher access required' using errcode='42501'; end if;
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and p.status in ('RELEASED','ARCHIVED') for update of p;
  if not found then raise exception 'Paper unavailable' using errcode='42501'; end if;
  if private.paper_upload_cutoff(target.deadline_at,target.late_until,target.lesson_group_id)>now() then return jsonb_build_object('status','WINDOW_OPEN','count',0); end if;

  perform 1 from private.student_paper_assignments where paper_id=target.id for update;
  if p_mode='complete' and exists(select 1 from private.paper_release_candidates(target.id)
    where state in ('AWAITING_UPLOAD_SCAN','AWAITING_MARKS','AWAITING_MARKED_PDF'))
  then return jsonb_build_object('status','BLOCKED','count',0); end if;

  with inserted as (
    insert into private.result_versions(assignment_id,version,score_hundredths,available_hundredths,feedback,released_at,released_by)
    select c.assignment_id,coalesce((select max(r.version) from private.result_versions r where r.assignment_id=c.assignment_id),0)+1,
      c.earned,c.available,c.feedback,now(),p_user_id
    from private.paper_release_candidates(target.id) c where c.state='READY'
    returning id,assignment_id
  )
  insert into private.notifications(recipient_id,event_key,event_code)
    select e.student_id,'result-released:'||i.id,'RESULT_RELEASED' from inserted i
    join private.student_paper_assignments a on a.id=i.assignment_id join private.enrollments e on e.id=a.enrollment_id;
  get diagnostics published=row_count;
  if published=0 then return jsonb_build_object('status','NOTHING_READY','count',0); end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,case when p_mode='complete' then 'PAPER_RESULTS_RELEASED' else 'READY_PAPER_RESULTS_RELEASED' end,target.id);
  return jsonb_build_object('status','RELEASED','count',published);
end;
$sql$;

commit;
