begin;

create function public.create_paper_group_with_submission(
  p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_group_id uuid,p_paper_id uuid,
  p_title text,p_deadline timestamptz,p_instructions text
) returns integer language plpgsql security definer set search_path='' as $$
begin
  perform public.save_paper_lesson_group(p_user_id,p_session_id,p_batch_id,p_group_id,p_title);
  if not exists(select 1 from private.weekly_papers where id=p_paper_id and lesson_group_id=p_group_id and status='RELEASED') then
    perform public.save_lesson_paper(p_user_id,p_session_id,p_group_id,p_paper_id,p_title,p_deadline,p_instructions);
  end if;
  return public.publish_lesson_paper(p_user_id,p_session_id,p_paper_id);
end;
$$;

create function public.assign_paper_group_scripts(
  p_user_id uuid,p_session_id uuid,p_group_id uuid,p_marker_id uuid,p_submissions uuid[]
) returns integer language plpgsql security definer set search_path='' as $$
declare submission uuid;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    then raise exception 'Teacher required' using errcode='42501'; end if;
  if coalesce(cardinality(p_submissions),0) not between 1 and 250
    then raise exception 'Choose the scripts to assign' using errcode='22023'; end if;
  for submission in select distinct id from unnest(p_submissions) as selected(id) order by id loop
    if not exists (
      select 1 from private.submission_versions v
      join private.student_paper_assignments a on a.id=v.assignment_id
      join private.weekly_papers p on p.id=a.paper_id
      where v.id=submission and p.lesson_group_id=p_group_id
    ) then raise exception 'Script is outside the paper group' using errcode='42501'; end if;
    perform public.assign_reviewed_script(p_user_id,p_session_id,submission,p_marker_id);
  end loop;
  return (select count(distinct id)::integer from unnest(p_submissions) as selected(id));
end;
$$;

create function public.release_paper_group(
  p_user_id uuid,p_session_id uuid,p_group_id uuid
) returns integer language plpgsql security definer set search_path='' as $$
declare paper_id uuid; outcome jsonb; released integer:=0;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.paper_lesson_groups g join private.batch_staff s on s.batch_id=g.batch_id
      where g.id=p_group_id and s.user_id=p_user_id and s.role_code='teacher')
    then raise exception 'Paper group unavailable' using errcode='42501'; end if;
  for paper_id in select id from private.weekly_papers
    where lesson_group_id=p_group_id and status in ('RELEASED','ARCHIVED') order by id loop
    outcome:=public.release_teacher_results(p_user_id,p_session_id,paper_id,'complete');
    if outcome->>'status'='WINDOW_OPEN' then
      raise exception 'Group submissions are still open' using errcode='22023';
    elsif outcome->>'status'='BLOCKED' then
      raise exception 'Group has unfinished marking or verification' using errcode='22023';
    elsif outcome->>'status'='RELEASED' then
      released:=released+(outcome->>'count')::integer;
    end if;
  end loop;
  return released;
end;
$$;

revoke all on function public.create_paper_group_with_submission(uuid,uuid,uuid,uuid,uuid,text,timestamptz,text),
  public.assign_paper_group_scripts(uuid,uuid,uuid,uuid,uuid[]),public.release_paper_group(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.create_paper_group_with_submission(uuid,uuid,uuid,uuid,uuid,text,timestamptz,text),
  public.assign_paper_group_scripts(uuid,uuid,uuid,uuid,uuid[]),public.release_paper_group(uuid,uuid,uuid) to service_role;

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
        private.has_paid_access(e.id,now()) and p.late_until>now() and p.status='RELEASED' as can_submit,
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

create or replace function public.teacher_grouped_paper_progress(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.accepted desc,q.id),'[]') from (
    select v.id,p.id as paper_id,p.title,p.lesson_group_id,lg.title as lesson,b.name as batch,u.email as student,v.accepted_at as accepted,v.eligibility,
      s.anonymous_code as code,m.state,s.anonymity_reviewed_at is not null as reviewed,
      s.marker_id,assigned.email as marker_email,s.assigned_at,
      coalesce(m.version,0) as marking_version,
      exists(select 1 from private.result_versions r where r.assignment_id=a.id and r.released_at<=now()) as released,
      coalesce((select jsonb_agg(jsonb_build_object('id',bs.user_id,'email',mu.email) order by mu.email,mu.id)
        from private.batch_staff bs join auth.users mu on mu.id=bs.user_id
        where bs.batch_id=b.id and bs.role_code='marker'),'[]') as markers
    from private.submission_versions v join private.student_paper_assignments a on a.id=v.assignment_id
    join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
    join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id join private.batches b on b.id=p.batch_id
    join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
    join private.file_assets f on f.id=v.file_id and f.scan_status='CLEAN' and f.bucket='edu-documents'
    left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    left join auth.users assigned on assigned.id=s.marker_id
    left join private.marking_records m on m.script_assignment_id=s.id
    where (p_lesson is null or p.lesson_group_id=p_lesson) and v.is_current and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by v.accepted_at desc,v.id limit (case when p_lesson is null then 100 else null end)
  ) q;
$sql$;

create or replace function public.teacher_grouped_pending_uploads(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.uploaded desc,item.id),'[]') from (
    select f.id,p.title,p.lesson_group_id,lg.title as lesson,b.name as batch,u.email as student,o.created_at as uploaded
    from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    join private.student_paper_assignments a on a.id=f.assignment_id join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
    join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
    join private.batches b on b.id=p.batch_id join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
    where (p_lesson is null or p.lesson_group_id=p_lesson) and f.scan_status='PENDING' and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by o.created_at desc,f.id limit (case when p_lesson is null then 100 else null end)
  ) item;
$sql$;
commit;
