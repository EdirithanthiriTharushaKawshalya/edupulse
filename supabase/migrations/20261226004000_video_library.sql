begin;
alter table private.batch_video_lessons add column archived_at timestamptz;
create table private.video_lesson_batches (
  lesson_id uuid references private.batch_video_lessons(id),
  batch_id uuid references private.batches(id),
  primary key (lesson_id,batch_id)
);
create index video_lesson_batches_by_batch on private.video_lesson_batches(batch_id,lesson_id);
alter table private.video_lesson_batches enable row level security;
revoke all on private.video_lesson_batches from public,anon,authenticated;

insert into private.video_lesson_batches(lesson_id,batch_id)
select id,batch_id from private.batch_video_lessons;

create function private.video_visible_in_batch(p_lesson uuid,p_home_batch uuid,p_batch uuid)
returns boolean language sql stable set search_path = ''
as $sql$
  select exists(select 1 from private.video_lesson_batches where lesson_id=p_lesson and batch_id=p_batch)
    or (p_home_batch=p_batch and not exists(select 1 from private.video_lesson_batches where lesson_id=p_lesson));
$sql$;
revoke all on function private.video_visible_in_batch(uuid,uuid,uuid) from public,anon,authenticated;

create function public.video_library(p_user_id uuid,p_session_id uuid,p_query text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $sql$
declare
  actor text := public.resolve_application_session(p_session_id,p_user_id);
  items jsonb;
  batches jsonb;
begin
  if p_offset is null or p_offset < 0 or p_query is null or length(p_query)>120 then
    raise exception 'Invalid library query';
  end if;
  if actor='teacher' then
    select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id),'[]') into batches
      from private.batch_staff s join private.batches b on b.id=s.batch_id
      where s.user_id=p_user_id and s.role_code='teacher';
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]') into items
    from (
      select l.id,l.title,l.video_id,l.published_at,l.created_at,
        coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
          from private.batches b where private.video_visible_in_batch(l.id,l.batch_id,b.id)),'[]') as batches
      from private.batch_video_lessons l join private.batch_staff s on s.batch_id=l.batch_id
      where s.user_id=p_user_id and s.role_code='teacher' and l.archived_at is null
        and (strpos(lower(l.title),lower(p_query))>0 or strpos(l.video_id,p_query)>0)
      order by l.created_at desc,l.id limit 25 offset p_offset
    ) q;
  elsif actor='student' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.published_at desc,q.id),'[]') into items
    from (
      select l.id,l.title,l.video_id,l.published_at
      from private.batch_video_lessons l where l.archived_at is null and l.published_at is not null
        and strpos(lower(l.title),lower(p_query))>0
        and exists (
          select 1 from private.enrollments e join private.batches b on b.id=e.batch_id
          where e.student_id=p_user_id and private.video_visible_in_batch(l.id,l.batch_id,b.id)
            and private.has_paid_access(e.id,now())
            and (now() at time zone 'Asia/Colombo')::date <= coalesce(b.learning_access_until,(b.ends_on+interval '3 months')::date)
        )
      order by l.published_at desc,l.id limit 25 offset p_offset
    ) q;
  else
    raise exception 'Video library unavailable' using errcode='42501';
  end if;
  return jsonb_build_object('items',items,'batches',coalesce(batches,'[]'));
end;
$sql$;

create function public.manage_video_lesson(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_title text,p_video_id text,p_batches uuid[],p_publish boolean,p_remove boolean
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare home uuid; target private.batch_video_lessons%rowtype;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
  then raise exception 'Teacher access required' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 4));
  select * into target from private.batch_video_lessons where id=p_id for update;
  if found and (target.archived_at is not null or not exists (
    select 1 from private.batch_staff where batch_id=target.batch_id and user_id=p_user_id and role_code='teacher'
  )) then raise exception 'Lesson unavailable' using errcode='42501'; end if;

  if p_remove then
    if target.id is null then raise exception 'Lesson unavailable' using errcode='42501'; end if;
    update private.batch_video_lessons set archived_at=now(),published_at=null where id=p_id;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
      values(p_user_id,target.batch_id,'VIDEO_LESSON_REMOVED',p_id);
    return;
  end if;

  if coalesce(cardinality(p_batches),0) not between 1 and 100 or exists (
      select 1 from unnest(p_batches) b(id)
      where not exists(select 1 from private.batch_staff where batch_id=b.id and user_id=p_user_id and role_code='teacher')
    ) or exists (
      select 1 from private.video_lesson_batches v where v.lesson_id=p_id and v.batch_id<>all(p_batches)
        and not exists(select 1 from private.batch_staff where batch_id=v.batch_id and user_id=p_user_id and role_code='teacher')
    ) then raise exception 'One or more batches are unavailable' using errcode='42501'; end if;

  home := coalesce(target.batch_id,p_batches[1]);
  insert into private.batch_video_lessons as lesson(id,batch_id,title,video_id,published_at)
    values(p_id,home,trim(p_title),p_video_id,case when p_publish then now() end)
    on conflict(id) do update set title=excluded.title,video_id=excluded.video_id,
      published_at=case when p_publish then coalesce(lesson.published_at,now()) end;

  delete from private.video_lesson_batches where lesson_id=p_id and batch_id<>all(p_batches);
  insert into private.video_lesson_batches(lesson_id,batch_id)
    select p_id,id from unnest(p_batches) as batches(id) on conflict do nothing;

  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,home,case when p_publish then 'VIDEO_LESSON_PUBLISHED' else 'VIDEO_LESSON_SAVED_UNPUBLISHED' end,p_id);
end;
$sql$;
revoke all on function public.video_library(uuid,uuid,text,integer),
  public.manage_video_lesson(uuid,uuid,uuid,text,text,uuid[],boolean,boolean) from public,anon,authenticated;
grant execute on function public.video_library(uuid,uuid,text,integer),
  public.manage_video_lesson(uuid,uuid,uuid,text,text,uuid[],boolean,boolean) to service_role;

create or replace function public.web_dashboard(p_user_id uuid,p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $sql$
declare
  actor text := public.resolve_application_session(p_session_id,p_user_id);
  records jsonb;
  payment_history jsonb;
  attendance jsonb;
begin
  if actor = 'student' then
    attendance := public.student_attendance(p_user_id,p_session_id);
    select coalesce(jsonb_agg(jsonb_build_object('id', scoped.id, 'title', scoped.name,
      'overview', public.student_overview(p_user_id,p_session_id,scoped.id),
      'attendance', (select row from jsonb_array_elements(attendance) row where row->>'batch_id'=scoped.id::text),
      'classHistory', (select coalesce(jsonb_agg(to_jsonb(history) order by history.starts_at desc,history.id),'[]') from (
        select c.id,c.title,c.starts_at,case when c.cancellation_at is not null then 'CANCELLED' else 'FINISHED' end as status
        from private.zoom_classes c where c.batch_id=scoped.id and (c.cancellation_at is not null or c.starts_at + interval '2 hours' <= now())
        order by c.starts_at desc,c.id limit 30
      ) history),
      'payments', (select coalesce(jsonb_agg(to_jsonb(payment) order by payment.installment),'[]') from (
        select o.id,o.installment,o.amount_in_cents as cents,o.due_at,o.grace_ends_at,p.paid_on
        from private.payment_obligations o left join private.payment_records p on p.obligation_id=o.id
        where o.enrollment_id=scoped.enrollment_id
      ) payment),
      'nextClass', (select jsonb_build_object('title', c.title, 'startsAt', c.starts_at, 'url', c.meeting_url, 'isLive', c.starts_at <= now())
        from private.zoom_classes c where c.batch_id=scoped.id and c.cancellation_at is null
          and c.starts_at + interval '2 hours' > now() and private.has_paid_access(scoped.enrollment_id,now())
        order by c.starts_at,c.id limit 1),
      'lessons', case when private.has_paid_access(scoped.enrollment_id,now())
        and (now() at time zone 'Asia/Colombo')::date <= scoped.learning_until then coalesce((
        select jsonb_agg(to_jsonb(lesson) order by lesson.published_at desc) from (
          select id,title,video_id,published_at from private.batch_video_lessons
          where archived_at is null and published_at is not null
            and private.video_visible_in_batch(id,batch_id,scoped.id)
          order by published_at desc,id limit 6
        ) lesson
      ),'[]') else '[]'::jsonb end,
      'recordings', case when private.has_paid_access(scoped.enrollment_id,now())
        and (now() at time zone 'Asia/Colombo')::date <= scoped.learning_until then coalesce((
        select jsonb_agg(to_jsonb(recording) order by recording.starts_at desc) from (
          select id,coalesce(recording_title,title) as title,recording_description as description,recording_url as url,starts_at
          from private.zoom_classes where batch_id=scoped.id and cancellation_at is null and recording_url is not null
            and starts_at + interval '2 hours' <= now() and (recording_expires_at is null or recording_expires_at > now())
          order by starts_at desc,id limit 30
        ) recording
      ),'[]') else '[]'::jsonb end) order by scoped.name), '[]')
    into records
    from (select b.id,b.name,e.id as enrollment_id, coalesce(b.learning_access_until,(b.ends_on + interval '3 months')::date) as learning_until
      from private.enrollments e join private.batches b on b.id=e.batch_id
      where e.student_id=p_user_id order by b.name,b.id limit 20) scoped;
  elsif actor = 'teacher' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.deadline), '[]') into records
    from (select o.id, b.name as batch, u.email as student, o.amount_in_cents as cents, o.due_at as deadline
      from private.batch_staff s join private.batches b on b.id=s.batch_id
      join private.enrollments e on e.batch_id=b.id and e.status='ACTIVE'
      join auth.users u on u.id=e.student_id
      join private.payment_obligations o on o.enrollment_id=e.id and o.satisfied_at is null
      where s.user_id=p_user_id and s.role_code='teacher' and e.plan <> 'COMPLIMENTARY'
      order by o.due_at,o.id limit 25) item;
    select coalesce(jsonb_agg(to_jsonb(item) order by item.paid_on desc,item.id),'[]') into payment_history
    from (select p.id,b.name as batch,u.email as student,p.amount_in_cents as cents,p.paid_on,p.reference
      from private.batch_staff s join private.batches b on b.id=s.batch_id
      join private.enrollments e on e.batch_id=b.id join auth.users u on u.id=e.student_id
      join private.payment_obligations o on o.enrollment_id=e.id
      join private.payment_records p on p.obligation_id=o.id
      where s.user_id=p_user_id and s.role_code='teacher'
      order by p.paid_on desc,p.id limit 50) item;
  elsif actor = 'marker' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.assigned), '[]') into records
    from (select a.id,a.anonymous_code as code,p.title,a.assigned_at as assigned,
      coalesce(m.state,'DRAFT') as state
      from private.script_assignments a
      join private.submission_versions v on v.id=a.submission_id and v.is_current
      join private.student_paper_assignments pa on pa.id=v.assignment_id
      join private.weekly_papers p on p.id=pa.paper_id
      join private.batch_staff s on s.batch_id=p.batch_id and s.user_id=p_user_id and s.role_code='marker'
      left join private.marking_records m on m.script_assignment_id=a.id
      where a.marker_id=p_user_id and a.ended_at is null order by a.assigned_at,a.id limit 25) item;
  elsif actor = 'technical_admin' then
    select coalesce(jsonb_agg(to_jsonb(item) order by item.role), '[]') into records
    from (select r.code as role, count(u.user_id)::integer as accounts
      from private.roles r left join private.user_roles u on u.role_code=r.code group by r.code) item;
  else
    return null;
  end if;
  return jsonb_build_object('role',actor,'records',records,'paymentHistory',coalesce(payment_history,'[]'));
end;
$sql$;

commit;
