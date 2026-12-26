begin;
alter table private.script_assignments add column anonymity_reviewed_at timestamptz;

create function public.paper_work_queue(p_user_id uuid,p_session_id uuid)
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
      join private.weekly_papers p on p.id=a.paper_id join private.batches b on b.id=p.batch_id
      join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
      join private.file_assets f on f.id=v.file_id and f.scan_status='CLEAN' and f.bucket='edu-documents'
      left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
      left join auth.users assigned on assigned.id=s.marker_id
      left join private.marking_records m on m.script_assignment_id=s.id
      where v.is_current order by v.accepted_at desc,v.id limit 100
    ) q),'[]');
  elsif actor='marker' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.assigned_at desc,q.id) from (
      select s.id,p.title,s.anonymous_code as code,s.assigned_at,m.state
      from private.script_assignments s join private.submission_versions v on v.id=s.submission_id and v.is_current
      join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id
      join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='marker'
      join private.marking_records m on m.script_assignment_id=s.id
      where s.marker_id=p_user_id and s.ended_at is null and s.anonymity_reviewed_at is not null
      order by s.assigned_at desc,s.id limit 100
    ) q),'[]');
  elsif actor='student' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.deadline desc,q.id) from (
      select a.id,p.title,b.name as batch,p.deadline_at as deadline,p.late_until,
        private.has_paid_access(e.id,now()) and p.late_until>now() and p.status='RELEASED' as can_submit,
        v.accepted_at as accepted, v.eligibility,
        exists(select 1 from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
          where f.assignment_id=a.id and f.scan_status='PENDING') as pending_scan,
        score.score_hundredths,score.available_hundredths,score.released_at,score.feedback
      from private.student_paper_assignments a join private.weekly_papers p on p.id=a.paper_id
      join private.enrollments e on e.id=a.enrollment_id join private.batches b on b.id=p.batch_id
      left join private.submission_versions v on v.assignment_id=a.id and v.is_current
      left join lateral (
        select r.* from private.result_versions r where r.assignment_id=a.id and r.released_at<=now()
          and (private.has_paid_access(e.id,now()) or e.status='COMPLETED') order by r.version desc limit 1
      ) score on true
      where e.student_id=p_user_id and a.status='ASSIGNED' and p.status in ('RELEASED','ARCHIVED')
        and p.release_at<=now() order by p.deadline_at desc,a.id limit 100
    ) q),'[]');
  end if;
  return null;
end;
$sql$;

create function public.pending_teacher_paper_uploads(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.uploaded desc,item.id),'[]') from (
    select f.id,p.title,b.name as batch,u.email as student,o.created_at as uploaded
    from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    join private.student_paper_assignments a on a.id=f.assignment_id join private.weekly_papers p on p.id=a.paper_id
    join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
    join private.batches b on b.id=p.batch_id join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
    where f.scan_status='PENDING' and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by o.created_at desc,f.id limit 100
  ) item;
$sql$;

create function public.assign_reviewed_script(p_user_id uuid,p_session_id uuid,p_submission_id uuid,p_marker_id uuid)
returns void language plpgsql security definer set search_path=''
as $sql$
declare target_batch uuid; assignment uuid; existing private.script_assignments%rowtype;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    then raise exception 'Teacher access required' using errcode='42501'; end if;
  select p.batch_id into target_batch
  from private.submission_versions v join private.student_paper_assignments a on a.id=v.assignment_id
  join private.weekly_papers p on p.id=a.paper_id
  join private.file_assets f on f.id=v.file_id and f.bucket='edu-documents' and f.scan_status='CLEAN'
  join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  join private.batch_staff m on m.batch_id=p.batch_id and m.user_id=p_marker_id and m.role_code='marker'
  where v.id=p_submission_id and v.is_current for update of v;
  if not found then raise exception 'Submission or marker unavailable' using errcode='42501'; end if;
  select * into existing from private.script_assignments where submission_id=p_submission_id and ended_at is null for update;
  if found then
    if existing.marker_id<>p_marker_id then raise exception 'Script is already assigned'; end if;
    if existing.anonymity_reviewed_at is not null then return; end if;
    update private.script_assignments set anonymity_reviewed_at=now() where id=existing.id returning id into assignment;
  else
    insert into private.script_assignments(submission_id,marker_id,anonymous_code,anonymity_reviewed_at)
      values(p_submission_id,p_marker_id,'EP-'||pg_catalog.gen_random_uuid(),now()) returning id into assignment;
  end if;
  insert into private.marking_records(script_assignment_id) values(assignment) on conflict(script_assignment_id) do nothing;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target_batch,'ANONYMOUS_SCRIPT_ASSIGNED',assignment);
  insert into private.notifications(recipient_id,event_key,event_code)
    values(p_marker_id,'script-assigned:'||assignment,'SCRIPT_ASSIGNED') on conflict(recipient_id,event_key) do nothing;
end;
$sql$;

create function public.paper_script_download(p_user_id uuid,p_session_id uuid,p_id uuid)
returns text language sql stable security definer set search_path=''
as $sql$
  select f.object_path
  from private.submission_versions v join private.file_assets f on f.id=v.file_id
  join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id
  left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
  where v.is_current and f.bucket='edu-documents' and f.scan_status='CLEAN' and (
    (v.id=p_id and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      and exists(select 1 from private.batch_staff t where t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'))
    or (s.id=p_id and s.marker_id=p_user_id and s.anonymity_reviewed_at is not null
      and public.resolve_application_session(p_session_id,p_user_id)='marker'
      and exists(select 1 from private.batch_staff t where t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='marker'))
  );
$sql$;
revoke all on function public.paper_work_queue(uuid,uuid), public.pending_teacher_paper_uploads(uuid,uuid), public.assign_reviewed_script(uuid,uuid,uuid,uuid),
  public.paper_script_download(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.paper_work_queue(uuid,uuid), public.pending_teacher_paper_uploads(uuid,uuid), public.assign_reviewed_script(uuid,uuid,uuid,uuid),
  public.paper_script_download(uuid,uuid,uuid) to service_role;
commit;
