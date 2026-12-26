begin;
create table private.paper_lesson_groups (
  id uuid primary key,
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id,batch_id)
);
create unique index paper_lesson_group_title on private.paper_lesson_groups(batch_id,lower(title));
alter table private.paper_lesson_groups enable row level security;
revoke all on private.paper_lesson_groups from public,anon,authenticated;
alter table private.weekly_papers add column lesson_group_id uuid,
  add column instructions text check (length(instructions)<=8000),
  add constraint paper_lesson_group_batch foreign key(lesson_group_id,batch_id) references private.paper_lesson_groups(id,batch_id);
create index papers_by_lesson_group on private.weekly_papers(lesson_group_id,deadline_at,id);

create function public.teacher_paper_setup(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'groups',
    coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'papers',
      coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'status',p.status,'deadline',p.deadline_at,
        'instructions',p.instructions) order by p.deadline_at,p.id) from private.weekly_papers p where p.lesson_group_id=g.id),'[]'))
      order by g.created_at,g.id) from private.paper_lesson_groups g where g.batch_id=b.id),'[]'))
    order by b.name,b.id),'[]')
  from private.batches b join private.batch_staff s on s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
  where public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create function public.save_paper_lesson_group(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_id uuid,p_title text)
returns void language plpgsql security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  insert into private.paper_lesson_groups(id,batch_id,title) values(p_id,p_batch_id,trim(p_title))
    on conflict(id) do update set title=excluded.title where paper_lesson_groups.batch_id=excluded.batch_id;
  if not found then raise exception 'Lesson group unavailable' using errcode='42501'; end if;
end;
$sql$;

create function public.save_lesson_paper(
  p_user_id uuid,p_session_id uuid,p_group uuid,p_id uuid,p_title text,p_deadline timestamptz,p_instructions text
) returns void language plpgsql security definer set search_path=''
as $sql$
declare target_batch uuid;
begin
  select g.batch_id into target_batch from private.paper_lesson_groups g
    join private.batch_staff t on t.batch_id=g.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where g.id=p_group and public.resolve_application_session(p_session_id,p_user_id)='teacher';
  if not found then raise exception 'Lesson group unavailable' using errcode='42501'; end if;
  if p_deadline<=now() then raise exception 'Choose a future submission deadline'; end if;
  insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status,instructions)
    values(p_id,target_batch,p_group,trim(p_title),now(),p_deadline,p_deadline+interval '24 hours','DRAFT',nullif(trim(p_instructions),''))
    on conflict(id) do update set title=excluded.title,release_at=excluded.release_at,deadline_at=excluded.deadline_at,
      late_until=excluded.late_until,instructions=excluded.instructions
      where weekly_papers.status='DRAFT' and weekly_papers.lesson_group_id=p_group and weekly_papers.batch_id=target_batch;
  if not found then raise exception 'The paper is already published or unavailable'; end if;
end;
$sql$;

create function public.publish_lesson_paper(p_user_id uuid,p_session_id uuid,p_id uuid)
returns integer language plpgsql security definer set search_path=''
as $sql$
declare target private.weekly_papers%rowtype; published integer; release_time timestamptz:=now();
begin
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_id and p.lesson_group_id is not null and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of p;
  if not found then raise exception 'Paper unavailable' using errcode='42501'; end if;
  if target.status='RELEASED' then
    return (select count(*)::integer from private.student_paper_assignments where paper_id=target.id and status='ASSIGNED');
  end if;
  if target.status<>'DRAFT' or target.deadline_at<=release_time then raise exception 'Set a future deadline before publishing'; end if;
  update private.weekly_papers set status='RELEASED',release_at=release_time where id=target.id;

  with assigned as (
    insert into private.student_paper_assignments(paper_id,enrollment_id,status)
    select target.id,e.id,case when private.has_paid_access(e.id,release_time) then 'ASSIGNED' else 'NOT_ASSIGNED_ACCESS_SUSPENDED' end
    from private.enrollments e where e.batch_id=target.batch_id and e.status='ACTIVE' and e.enrolled_at<=release_time
    on conflict(paper_id,enrollment_id) do nothing returning enrollment_id,status
  )
  insert into private.notifications(recipient_id,event_key,event_code)
    select e.student_id,'paper-released:'||target.id,'PAPER_RELEASED' from assigned a
    join private.enrollments e on e.id=a.enrollment_id where a.status='ASSIGNED';
  get diagnostics published=row_count;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,target.batch_id,'PAPER_PUBLISHED',target.id);
  return published;
end;
$sql$;

create function public.paper_lesson_groups_for_actor(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  with actor as (select public.resolve_application_session(p_session_id,p_user_id) as role)
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'batch',b.name) order by b.name,g.created_at,g.id),'[]')
  from private.paper_lesson_groups g join private.batches b on b.id=g.batch_id cross join actor
  where (actor.role='teacher' and exists(select 1 from private.batch_staff t where t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'))
    or (actor.role='student' and exists(select 1 from private.weekly_papers p
      join private.student_paper_assignments a on a.paper_id=p.id and a.status='ASSIGNED'
      join private.enrollments e on e.id=a.enrollment_id and e.student_id=p_user_id
      where p.lesson_group_id=g.id and p.status in ('RELEASED','ARCHIVED') and p.release_at<=now()))
    or (actor.role='marker' and exists(select 1 from private.weekly_papers p
      join private.student_paper_assignments a on a.paper_id=p.id join private.submission_versions v on v.assignment_id=a.id and v.is_current
      join private.script_assignments s on s.submission_id=v.id and s.marker_id=p_user_id and s.ended_at is null and s.anonymity_reviewed_at is not null
      join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='marker'
      where p.lesson_group_id=g.id));
$sql$;
revoke all on function public.teacher_paper_setup(uuid,uuid),public.save_paper_lesson_group(uuid,uuid,uuid,uuid,text),
  public.save_lesson_paper(uuid,uuid,uuid,uuid,text,timestamptz,text),public.publish_lesson_paper(uuid,uuid,uuid),
  public.paper_lesson_groups_for_actor(uuid,uuid) from public,anon,authenticated;
grant execute on function public.teacher_paper_setup(uuid,uuid),public.save_paper_lesson_group(uuid,uuid,uuid,uuid,text),
  public.save_lesson_paper(uuid,uuid,uuid,uuid,text,timestamptz,text),public.publish_lesson_paper(uuid,uuid,uuid),
  public.paper_lesson_groups_for_actor(uuid,uuid) to service_role;

create function public.grouped_paper_work_queue(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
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
      where v.is_current order by v.accepted_at desc,v.id limit 100
    ) q),'[]');
  elsif actor='marker' then
    return coalesce((select jsonb_agg(to_jsonb(q) order by q.assigned_at desc,q.id) from (
      select s.id,p.title,p.lesson_group_id,lg.title as lesson,s.anonymous_code as code,s.assigned_at,m.state
      from private.script_assignments s join private.submission_versions v on v.id=s.submission_id and v.is_current
      join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
      join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='marker'
      join private.marking_records m on m.script_assignment_id=s.id
      where (p_lesson is null or p.lesson_group_id=p_lesson) and s.marker_id=p_user_id and s.ended_at is null and s.anonymity_reviewed_at is not null
      order by s.assigned_at desc,s.id limit 100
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
        and p.release_at<=now() order by p.deadline_at desc,a.id limit 100
    ) q),'[]');
  end if;
  return null;
end;
$sql$;

create function public.teacher_grouped_paper_progress(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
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
    order by v.accepted_at desc,v.id limit 100
  ) q;
$sql$;

create function public.teacher_grouped_pending_uploads(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.uploaded desc,item.id),'[]') from (
    select f.id,p.title,p.lesson_group_id,lg.title as lesson,b.name as batch,u.email as student,o.created_at as uploaded
    from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    join private.student_paper_assignments a on a.id=f.assignment_id join private.weekly_papers p on p.id=a.paper_id left join private.paper_lesson_groups lg on lg.id=p.lesson_group_id
    join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
    join private.batches b on b.id=p.batch_id join private.batch_staff t on t.batch_id=b.id and t.user_id=p_user_id and t.role_code='teacher'
    where (p_lesson is null or p.lesson_group_id=p_lesson) and f.scan_status='PENDING' and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by o.created_at desc,f.id limit 100
  ) item;
$sql$;

revoke all on function public.grouped_paper_work_queue(uuid,uuid,uuid),public.teacher_grouped_paper_progress(uuid,uuid,uuid),
  public.teacher_grouped_pending_uploads(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.grouped_paper_work_queue(uuid,uuid,uuid),public.teacher_grouped_paper_progress(uuid,uuid,uuid),
  public.teacher_grouped_pending_uploads(uuid,uuid,uuid) to service_role;
create function public.teacher_lesson_release_queue(p_user_id uuid,p_session_id uuid,p_lesson uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.closes_at desc,item.id),'[]') from (
    select p.id,p.title,b.name as batch,lg.title as lesson,p.late_until as closes_at,p.late_until<=now() as closed, s.*
    from (
      select w.* from private.weekly_papers w
      join private.batch_staff t on t.batch_id=w.batch_id and t.user_id=p_user_id and t.role_code='teacher'
      where (p_lesson is null or w.lesson_group_id=p_lesson) and w.status in ('RELEASED','ARCHIVED')
        and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      order by w.late_until desc,w.id limit 100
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
revoke all on function public.teacher_lesson_release_queue(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.teacher_lesson_release_queue(uuid,uuid,uuid) to service_role;
commit;
