begin;
alter table private.zoom_classes alter column meeting_url drop not null;

create function public.update_teacher_batch(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_name text,p_starts_on date,p_ends_on date,p_medium text,p_due_day integer
) returns void language plpgsql security definer set search_path = ''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  update private.batches set name=trim(p_name),starts_on=p_starts_on,ends_on=p_ends_on,medium=p_medium,payment_due_day=p_due_day
    where id=p_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_id,'BATCH_UPDATED',p_id);
end;
$sql$;

create function public.save_teacher_class_plan(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_title text,p_starts_at timestamptz,p_edit boolean
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare previous private.zoom_classes%rowtype;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_starts_at<=now() then raise exception 'Set a future start time'; end if;
  if p_edit then
    select * into previous from private.zoom_classes where id=p_id and batch_id=p_batch_id for update;
    if not found or previous.cancellation_at is not null or previous.starts_at<=now()
      then raise exception 'Class cannot be edited'; end if;
    if row(previous.title,previous.starts_at) is not distinct from row(trim(p_title),p_starts_at) then return; end if;
    update private.zoom_classes set title=trim(p_title),starts_at=p_starts_at where id=p_id;
    if nullif(previous.meeting_url,'') is not null then
      perform private.notify_zoom_change(p_batch_id,p_id,pg_catalog.gen_random_uuid());
    end if;
  else
    insert into private.zoom_classes(id,batch_id,title,starts_at)
      values(p_id,p_batch_id,trim(p_title),p_starts_at) on conflict(id) do nothing;
    if not found then
      if exists(select 1 from private.zoom_classes where id=p_id and batch_id=p_batch_id) then return; end if;
      raise exception 'Class unavailable' using errcode='42501';
    end if;
  end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,p_batch_id,case when p_edit then 'CLASS_PLAN_UPDATED' else 'CLASS_PLANNED' end,p_id);
end;
$sql$;

create function public.publish_teacher_zoom_link(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_url text
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare current_class private.zoom_classes%rowtype; effective_url text;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;

  select coalesce(nullif(p_url,''),default_zoom_url) into effective_url from private.batches where id=p_batch_id for update;
  select * into current_class from private.zoom_classes where id=p_id and batch_id=p_batch_id for update;
  if not found or current_class.cancellation_at is not null or current_class.starts_at+interval '2 hours'<=now()
    or nullif(effective_url,'') is null then raise exception 'Class or meeting link unavailable'; end if;
  if row(current_class.meeting_url,current_class.uses_batch_zoom) is not distinct from
     row(effective_url,nullif(p_url,'') is null) then return; end if;
  update private.zoom_classes set meeting_url=effective_url,uses_batch_zoom=(nullif(p_url,'') is null) where id=p_id;
  perform private.notify_zoom_change(p_batch_id,p_id,pg_catalog.gen_random_uuid());
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,p_batch_id,'ZOOM_LINK_PUBLISHED',p_id);
end;
$sql$;

revoke all on function public.update_teacher_batch(uuid,uuid,uuid,text,date,date,text,integer),
  public.save_teacher_class_plan(uuid,uuid,uuid,uuid,text,timestamptz,boolean),
  public.publish_teacher_zoom_link(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.update_teacher_batch(uuid,uuid,uuid,text,date,date,text,integer),
  public.save_teacher_class_plan(uuid,uuid,uuid,uuid,text,timestamptz,boolean),
  public.publish_teacher_zoom_link(uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.list_teacher_batches(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'startsOn',q.starts_on,
    'endsOn',q.ends_on,'dueDay',q.payment_due_day,'medium',q.medium,'students',q.students,'classes',q.classes,'lessons',q.lessons,
    'defaultZoomUrl',q.default_zoom_url,'learningAccessUntil',q.learning_access_until,
    'defaultLearningExpiry',(q.ends_on + interval '3 months')::date) order by q.starts_on desc), '[]')
  from (
    select b.*, (select count(*) from private.enrollments e where e.batch_id=b.id and e.status='ACTIVE') as students,
      coalesce((select jsonb_agg(to_jsonb(c) order by c.starts_at) from (
        select id,title,starts_at,cancellation_at,meeting_url,uses_batch_zoom,case when not uses_batch_zoom then meeting_url end as override_url,recording_url,recording_title,recording_description,recording_expires_at,
          case when cancellation_at is not null then 'CANCELLED' when starts_at > now() then 'UPCOMING'
            when starts_at + interval '2 hours' > now() then 'LIVE' else 'FINISHED' end as state
        from private.zoom_classes z where z.batch_id=b.id
        order by case when z.starts_at+interval '2 hours'>now() and z.cancellation_at is null then 0 else 1 end, abs(extract(epoch from z.starts_at-now())), z.id limit 100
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
        from private.zoom_classes c where c.batch_id=scoped.id and c.cancellation_at is null and nullif(c.meeting_url,'') is not null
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

create or replace function private.enqueue_zoom_reminders(p_at timestamptz default now())
returns integer language plpgsql set search_path = '' as $sql$
declare
  inserted integer;
begin
  insert into private.notifications (recipient_id, event_key, event_code)
  select enrollment.student_id,
    class.id::text || ':' || extract(epoch from class.starts_at)::text || ':' || reminder.code,
    reminder.code
  from private.zoom_classes class
  join private.enrollments enrollment on enrollment.batch_id = class.batch_id
  join lateral (
    select 'ZOOM_REMINDER_1H' as code where class.starts_at <= p_at + interval '1 hour'
    union all
    select 'ZOOM_REMINDER_24H' where class.starts_at > p_at + interval '1 hour'
      and class.starts_at <= p_at + interval '24 hours'
  ) reminder on true
  where class.cancellation_at is null and nullif(class.meeting_url,'') is not null and class.starts_at > p_at
    and private.has_paid_access(enrollment.id, p_at)
  order by class.starts_at, class.id, enrollment.student_id
  on conflict (recipient_id, event_key) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$sql$;
revoke all on function private.enqueue_zoom_reminders(timestamptz) from public, anon, authenticated;

commit;
