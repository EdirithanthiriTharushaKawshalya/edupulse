alter table private.file_assets add column assignment_id uuid references private.student_paper_assignments(id);
create index recent_upload_intents_idx on private.file_assets(uploaded_by, created_at desc)
where bucket = 'edu-quarantine';

create function public.prepare_submission_upload(p_student_id uuid, p_session_id uuid, p_assignment_id uuid)
returns table (asset_id uuid, object_path text)
language plpgsql security definer set search_path = ''
as $sql$
declare
  id uuid := gen_random_uuid();
  scoped_enrollment uuid;
  deadline timestamptz;
begin
  if public.resolve_application_session(p_session_id, p_student_id) is distinct from 'student' then
    raise exception 'Student session required' using errcode = '42501';
  end if;

  select enrollment.id, paper.deadline_at into scoped_enrollment, deadline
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

  if exists (select 1 from private.submission_versions version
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
revoke all on function public.prepare_submission_upload(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.prepare_submission_upload(uuid, uuid, uuid) to service_role;
