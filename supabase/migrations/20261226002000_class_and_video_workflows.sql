begin;
alter table private.zoom_classes
  add column recording_expires_at timestamptz,
  add column recording_title text,
  add column recording_description text;

alter table private.batches add column learning_access_until date
  check (learning_access_until is null or learning_access_until >= ends_on);

create table private.batch_video_lessons (
  id uuid primary key,
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) between 1 and 120),
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index batch_video_lessons_batch_created on private.batch_video_lessons (batch_id, created_at desc, id);
alter table private.batch_video_lessons enable row level security;
revoke all on private.batch_video_lessons from public, anon, authenticated;

create function public.save_teacher_video_lesson(
  p_user_id uuid, p_session_id uuid, p_id uuid, p_batch_id uuid, p_title text, p_video_id text, p_publish boolean
) returns void language plpgsql security definer set search_path = ''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists (select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  insert into private.batch_video_lessons as lesson(id,batch_id,title,video_id,published_at)
    values(p_id,p_batch_id,trim(p_title),p_video_id,case when p_publish then now() end)
    on conflict(id) do update set title=excluded.title,video_id=excluded.video_id,
      published_at=case when p_publish then coalesce(lesson.published_at,now()) end
    where lesson.batch_id=excluded.batch_id;
  if not found then raise exception 'Lesson unavailable' using errcode='42501'; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,p_batch_id,case when p_publish then 'VIDEO_LESSON_PUBLISHED' else 'VIDEO_LESSON_SAVED_UNPUBLISHED' end,p_id);
end;
$sql$;

create function public.update_teacher_class_resource(
  p_user_id uuid, p_session_id uuid, p_id uuid, p_cancel boolean, p_recording_url text,
  p_recording_title text, p_recording_description text, p_expires_at timestamptz
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare target private.zoom_classes%rowtype;
begin
  select c.* into target from private.zoom_classes c
    join private.batch_staff s on s.batch_id=c.batch_id and s.user_id=p_user_id and s.role_code='teacher'
    where c.id=p_id and public.resolve_application_session(p_session_id,p_user_id)='teacher' for update of c;
  if not found then raise exception 'Class unavailable' using errcode='42501'; end if;
  if target.cancellation_at is not null then raise exception 'Class is already cancelled'; end if;
  if p_cancel then
    if target.starts_at <= now() then raise exception 'The class has already started'; end if;
    update private.zoom_classes set cancellation_at=now() where id=p_id;
    insert into private.notifications(recipient_id,event_key,event_code)
      select e.student_id,'class-cancelled:'||p_id,'ZOOM_CLASS_CANCELLED'
      from private.enrollments e where e.batch_id=target.batch_id and e.status='ACTIVE'
      on conflict (recipient_id,event_key) do nothing;
  else
    if target.starts_at + interval '2 hours' > now() then raise exception 'The class has not finished'; end if;
    update private.zoom_classes set recording_url=p_recording_url,recording_title=p_recording_title,
      recording_description=p_recording_description,recording_expires_at=p_expires_at where id=p_id;
  end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,case when p_cancel then 'ZOOM_CLASS_CANCELLED' else 'ZOOM_RECORDING_UPDATED' end,p_id);
end;
$sql$;
revoke all on function public.save_teacher_video_lesson(uuid,uuid,uuid,uuid,text,text,boolean),
  public.update_teacher_class_resource(uuid,uuid,uuid,boolean,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.save_teacher_video_lesson(uuid,uuid,uuid,uuid,text,text,boolean),
  public.update_teacher_class_resource(uuid,uuid,uuid,boolean,text,text,text,timestamptz) to service_role;

create or replace function public.web_dashboard(p_user_id uuid,p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $sql$
declare
  actor text := public.resolve_application_session(p_session_id,p_user_id);
  records jsonb;
  payment_history jsonb;
begin
  if actor = 'student' then
    select coalesce(jsonb_agg(jsonb_build_object('id', scoped.id, 'title', scoped.name,
      'overview', public.student_overview(p_user_id,p_session_id,scoped.id),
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
          where batch_id=scoped.id and published_at is not null order by published_at desc,id limit 30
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

create or replace function public.list_teacher_batches(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'startsOn',q.starts_on,
    'endsOn',q.ends_on,'medium',q.medium,'students',q.students,'classes',q.classes,'lessons',q.lessons) order by q.starts_on desc), '[]')
  from (
    select b.*, (select count(*) from private.enrollments e where e.batch_id=b.id and e.status='ACTIVE') as students,
      coalesce((select jsonb_agg(to_jsonb(c) order by c.starts_at) from (
        select id,title,starts_at,cancellation_at,recording_url,recording_title,recording_description,recording_expires_at,
          case when cancellation_at is not null then 'CANCELLED' when starts_at > now() then 'UPCOMING'
            when starts_at + interval '2 hours' > now() then 'LIVE' else 'FINISHED' end as state
        from private.zoom_classes z where z.batch_id=b.id
        order by z.starts_at desc,z.id limit 30
      ) c),'[]') as classes,
      coalesce((select jsonb_agg(to_jsonb(lesson)) from (
        select id,title,video_id,published_at from private.batch_video_lessons where batch_id=b.id
        order by created_at desc,id limit 30
      ) lesson),'[]') as lessons
    from private.batch_staff s join private.batches b on b.id=s.batch_id
    where s.user_id=p_user_id and s.role_code='teacher'
      and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by b.starts_on desc,b.id limit 30
  ) q;
$sql$;

commit;
