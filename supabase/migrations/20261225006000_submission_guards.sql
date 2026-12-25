-- Cross-batch decisions and clean files must hold even for trusted orchestration code.
create function private.guard_paper_assignment()
returns trigger language plpgsql set search_path = '' as $sql$
begin
  if not exists (
    select 1 from private.weekly_papers paper
    join private.enrollments enrollment on enrollment.batch_id = paper.batch_id
    where paper.id = new.paper_id and enrollment.id = new.enrollment_id
  ) then raise exception 'Paper and enrollment must belong to the same batch'; end if;
  return new;
end;
$sql$;
create trigger guard_paper_assignment
before insert or update of paper_id, enrollment_id on private.student_paper_assignments
for each row execute function private.guard_paper_assignment();

create function private.guard_clean_submission()
returns trigger language plpgsql set search_path = '' as $sql$
begin
  if not exists (
    select 1 from private.file_assets asset
    join private.student_paper_assignments assignment on assignment.id = new.assignment_id
    join private.enrollments enrollment on enrollment.id = assignment.enrollment_id
    where asset.id = new.file_id and asset.bucket = 'edu-documents' and asset.scan_status = 'CLEAN'
      and asset.bytes is not null and asset.uploaded_by = enrollment.student_id
      and assignment.status = 'ASSIGNED'
  ) then raise exception 'Verified document and student assignment are required'; end if;
  return new;
end;
$sql$;
create trigger guard_clean_submission
before insert or update of file_id, assignment_id on private.submission_versions
for each row execute function private.guard_clean_submission();
revoke all on function private.guard_paper_assignment() from public, anon, authenticated;
revoke all on function private.guard_clean_submission() from public, anon, authenticated;
