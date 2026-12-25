create function public.student_overview(p_student_id uuid, p_session_id uuid, p_batch_id uuid)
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
    select coalesce(jsonb_agg(to_jsonb(paper) order by paper."deadlineAt"), '[]') into papers
    from (
      select p.id, assignment.id as "assignmentId", p.title, p.deadline_at as "deadlineAt", p.late_until as "lateUntil"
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
revoke all on function public.student_overview(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.student_overview(uuid, uuid, uuid) to service_role;
