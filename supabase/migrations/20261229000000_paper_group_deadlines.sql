begin;

alter table private.paper_lesson_groups add column deadline_at timestamptz;

-- Preserve existing cutoff times. Groups with conflicting dates require teacher review.
update private.paper_lesson_groups g
set deadline_at=dates.deadline_at
from (
  select lesson_group_id, min(deadline_at) as deadline_at
  from private.weekly_papers where lesson_group_id is not null
  group by lesson_group_id having min(deadline_at)=max(deadline_at)
) dates
where g.id=dates.lesson_group_id;

create or replace function public.teacher_paper_setup(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'groups',
    coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'deadline',g.deadline_at,'papers',
      coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'status',p.status,'deadline',p.deadline_at,
        'instructions',p.instructions) order by p.deadline_at,p.id) from private.weekly_papers p where p.lesson_group_id=g.id),'[]'))
      order by g.created_at,g.id) from private.paper_lesson_groups g where g.batch_id=b.id),'[]'))
    order by b.name,b.id),'[]')
  from private.batches b join private.batch_staff s on s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
  where public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create or replace function public.save_lesson_paper(
  p_user_id uuid,p_session_id uuid,p_group uuid,p_id uuid,p_title text,p_deadline timestamptz,p_instructions text
) returns void language plpgsql security definer set search_path=''
as $sql$
declare
  target_batch uuid;
  shared_deadline timestamptz;
  saved_at timestamptz;
begin
  select g.batch_id,g.deadline_at into target_batch,shared_deadline
  from private.paper_lesson_groups g
  join private.batch_staff t on t.batch_id=g.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where g.id=p_group and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of g;
  if not found then raise exception 'Lesson group unavailable' using errcode='42501'; end if;
  saved_at:=clock_timestamp();

  -- The existing group-creation RPC supplies a deadline for the first paper.
  if shared_deadline is null and p_deadline>saved_at
    and not exists(select 1 from private.weekly_papers where lesson_group_id=p_group)
  then
    update private.paper_lesson_groups set deadline_at=p_deadline where id=p_group;
    shared_deadline:=p_deadline;
  end if;

  if shared_deadline is null or shared_deadline<=saved_at
    or (p_deadline is not null and p_deadline<>shared_deadline)
  then raise exception 'Set the shared deadline in group settings' using errcode='22023'; end if;

  insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status,instructions)
    values(p_id,target_batch,p_group,trim(p_title),saved_at,shared_deadline,shared_deadline+interval '24 hours','DRAFT',nullif(trim(p_instructions),''))
    on conflict(id) do update set title=excluded.title,release_at=excluded.release_at,deadline_at=excluded.deadline_at,
      late_until=excluded.late_until,instructions=excluded.instructions
      where weekly_papers.status='DRAFT' and weekly_papers.lesson_group_id=p_group and weekly_papers.batch_id=target_batch;
  if not found then raise exception 'The paper is already published or unavailable'; end if;
end;
$sql$;

create function public.set_paper_group_deadline(
  p_user_id uuid,p_session_id uuid,p_group uuid,p_deadline timestamptz
) returns void language plpgsql security definer set search_path=''
as $sql$
declare
  target_batch uuid;
  checked_at timestamptz;
begin
  select g.batch_id into target_batch
  from private.paper_lesson_groups g
  join private.batch_staff t on t.batch_id=g.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where g.id=p_group and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of g;
  if not found then raise exception 'Lesson group unavailable' using errcode='42501'; end if;
  checked_at:=clock_timestamp();
  if p_deadline is null or p_deadline<=checked_at
  then raise exception 'Choose a future submission deadline' using errcode='22023'; end if;

  -- Keep past cutoffs and archived records intact.
  if exists(
    select 1 from private.weekly_papers where lesson_group_id=p_group
    and deadline_at<>p_deadline and (status='ARCHIVED' or (status='RELEASED' and deadline_at<=checked_at))
  ) then raise exception 'A published deadline has passed or a paper has been archived' using errcode='55000'; end if;

  update private.paper_lesson_groups set deadline_at=p_deadline where id=p_group and deadline_at is distinct from p_deadline;
  update private.weekly_papers set deadline_at=p_deadline,late_until=p_deadline+interval '24 hours'
    where lesson_group_id=p_group and deadline_at<>p_deadline;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target_batch,'PAPER_GROUP_DEADLINE_UPDATED',p_group);
end;
$sql$;

revoke all on function public.set_paper_group_deadline(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.set_paper_group_deadline(uuid,uuid,uuid,timestamptz) to service_role;

create or replace function public.publish_lesson_paper(p_user_id uuid,p_session_id uuid,p_id uuid)
returns integer language plpgsql security definer set search_path=''
as $sql$
declare
  target private.weekly_papers%rowtype;
  shared_deadline timestamptz;
  published integer;
  release_time timestamptz;
begin
  -- Lock the group before its papers, the same order used by draft and deadline updates.
  select g.deadline_at into shared_deadline
  from private.paper_lesson_groups g
  join private.weekly_papers p on p.lesson_group_id=g.id
  join private.batch_staff t on t.batch_id=g.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_id and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of g;
  if not found then raise exception 'Paper unavailable' using errcode='42501'; end if;
  release_time:=clock_timestamp();
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_id and p.lesson_group_id is not null and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  for update of p;
  if not found then raise exception 'Paper unavailable' using errcode='42501'; end if;
  if target.status='RELEASED' then
    return (select count(*)::integer from private.student_paper_assignments where paper_id=target.id and status='ASSIGNED');
  end if;
  if target.status<>'DRAFT' or target.deadline_at is distinct from shared_deadline or target.deadline_at<=release_time then raise exception 'Set a future deadline before publishing'; end if;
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

commit;
