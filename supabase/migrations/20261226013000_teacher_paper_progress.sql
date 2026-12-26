begin;
create function public.teacher_paper_progress(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.accepted desc,q.id),'[]') from (
    select v.id,p.id as paper_id,p.title,b.name as batch,u.email as student,v.accepted_at as accepted,v.eligibility,
      s.anonymous_code as code,m.state,s.anonymity_reviewed_at is not null as reviewed,
      s.marker_id,assigned.email as marker_email,s.assigned_at,
      coalesce(m.version,0) as marking_version,
      exists(select 1 from private.result_versions r where r.assignment_id=a.id and r.released_at<=now()) as released,
      coalesce((select jsonb_agg(jsonb_build_object('id',bs.user_id,'email',mu.email) order by mu.email,mu.id)
        from private.batch_staff bs join auth.users mu on mu.id=bs.user_id
        where bs.batch_id=b.id and bs.role_code='marker'),'[]') as markers
    from private.submission_versions v join private.student_paper_assignments a on a.id=v.assignment_id
    join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
    join private.weekly_papers p on p.id=a.paper_id join private.batches b on b.id=p.batch_id
    join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
    join private.file_assets f on f.id=v.file_id and f.scan_status='CLEAN' and f.bucket='edu-documents'
    left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    left join auth.users assigned on assigned.id=s.marker_id
    left join private.marking_records m on m.script_assignment_id=s.id
    where v.is_current and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by v.accepted_at desc,v.id limit 100
  ) q;
$sql$;
revoke all on function public.teacher_paper_progress(uuid,uuid) from public,anon,authenticated;
grant execute on function public.teacher_paper_progress(uuid,uuid) to service_role;
commit;
