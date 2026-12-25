begin;
alter table private.batches add column default_zoom_url text;
alter table private.zoom_classes add column uses_batch_zoom boolean not null default false;

create function private.notify_zoom_change(p_batch uuid, p_class uuid, p_revision uuid)
returns void language sql set search_path = ''
as $sql$
  insert into private.notifications(recipient_id,event_key,event_code)
  select student_id,'zoom-change:'||p_class||':'||p_revision,'ZOOM_CLASS_CHANGED'
  from private.enrollments where batch_id=p_batch and status='ACTIVE'
  on conflict (recipient_id,event_key) do nothing;
$sql$;
revoke all on function private.notify_zoom_change(uuid,uuid,uuid) from public,anon,authenticated;

create function public.set_teacher_batch_zoom(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_url text)
returns void language plpgsql security definer set search_path = ''
as $sql$
declare changed uuid;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  update private.batches set default_zoom_url=p_url where id=p_batch_id and default_zoom_url is distinct from p_url;
  if not found then return; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'BATCH_ZOOM_UPDATED',p_batch_id);
  for changed in update private.zoom_classes set meeting_url=p_url
    where batch_id=p_batch_id and uses_batch_zoom and starts_at>now() and cancellation_at is null
    returning id
  loop
    perform private.notify_zoom_change(p_batch_id,changed,pg_catalog.gen_random_uuid());
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'ZOOM_CLASS_CHANGED',changed);
  end loop;
end;
$sql$;

create function public.set_teacher_learning_extension(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_until date)
returns void language plpgsql security definer set search_path = ''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  update private.batches set learning_access_until=p_until
  where id=p_batch_id and (p_until is null or p_until >= (ends_on + interval '3 months')::date);
  if not found then raise exception 'Extension must be on or after the default expiry'; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,p_batch_id,'LEARNING_ACCESS_EXTENSION_UPDATED',p_batch_id);
end;
$sql$;

create function public.save_teacher_zoom_class(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_title text,p_starts_at timestamptz,p_url text,p_edit boolean
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare effective_url text; previous private.zoom_classes%rowtype;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  select coalesce(p_url,default_zoom_url) into effective_url from private.batches where id=p_batch_id for update;
  if effective_url is null or p_starts_at<=now() then raise exception 'Future start and Zoom link required'; end if;
  if not p_edit then
    perform public.schedule_teacher_class(p_user_id,p_session_id,p_id,p_batch_id,p_title,p_starts_at,effective_url);
    update private.zoom_classes set uses_batch_zoom=(p_url is null)
      where id=p_id and batch_id=p_batch_id and meeting_url=effective_url and starts_at=p_starts_at;
    return;
  end if;
  select * into previous from private.zoom_classes where id=p_id and batch_id=p_batch_id for update;
  if not found or previous.cancellation_at is not null or previous.starts_at<=now() then raise exception 'Class cannot be edited'; end if;
  if row(previous.title,previous.starts_at,previous.meeting_url,previous.uses_batch_zoom)
    is not distinct from row(trim(p_title),p_starts_at,effective_url,p_url is null) then return; end if;
  update private.zoom_classes set title=trim(p_title),starts_at=p_starts_at,meeting_url=effective_url,uses_batch_zoom=(p_url is null)
    where id=p_id;
  perform private.notify_zoom_change(p_batch_id,p_id,pg_catalog.gen_random_uuid());
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'ZOOM_CLASS_CHANGED',p_id);
end;
$sql$;

create function private.teacher_attendance_class(p_user_id uuid,p_session_id uuid,p_class_id uuid)
returns uuid language sql stable set search_path = ''
as $sql$
  select c.batch_id from private.zoom_classes c join private.batch_staff s on s.batch_id=c.batch_id
  where c.id=p_class_id and c.cancellation_at is null and c.starts_at+interval '2 hours'<=now()
    and s.user_id=p_user_id and s.role_code='teacher' and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;
revoke all on function private.teacher_attendance_class(uuid,uuid,uuid) from public,anon,authenticated;

create function public.teacher_class_attendance(p_user_id uuid,p_session_id uuid,p_class_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select jsonb_build_object('title',c.title,'roster',coalesce((
    select jsonb_agg(jsonb_build_object('id',e.id,'email',u.email,'status',a.status) order by u.email,e.id)
    from private.enrollments e join auth.users u on u.id=e.student_id
    left join private.attendance_records a on a.class_id=c.id and a.enrollment_id=e.id
    where e.batch_id=c.batch_id
  ),'[]')) from private.zoom_classes c
  where c.id=p_class_id and c.batch_id=private.teacher_attendance_class(p_user_id,p_session_id,p_class_id);
$sql$;

create function public.save_class_attendance(p_user_id uuid,p_session_id uuid,p_class_id uuid,p_records jsonb)
returns void language plpgsql security definer set search_path = ''
as $sql$
declare target_batch uuid; item record;
begin
  target_batch := private.teacher_attendance_class(p_user_id,p_session_id,p_class_id);
  if target_batch is null then raise exception 'Class unavailable' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_batch::text, 3));
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records)>250 then raise exception 'Invalid attendance'; end if;
  for item in select * from jsonb_to_recordset(p_records) as r(id uuid,status text) order by id loop
    if item.status is null or item.status not in ('PRESENT','ABSENT','EXCUSED','NOT_APPLICABLE')
      or not exists(select 1 from private.enrollments where id=item.id and batch_id=target_batch)
    then raise exception 'Enrollment unavailable' using errcode='42501'; end if;
    insert into private.attendance_records as a(class_id,enrollment_id,status,marked_by)
      values(p_class_id,item.id,item.status,p_user_id)
      on conflict(class_id,enrollment_id) do update set status=excluded.status,marked_by=excluded.marked_by,marked_at=now()
      where a.status is distinct from excluded.status;
    if not found then continue; end if;
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
      values(p_user_id,target_batch,'ATTENDANCE_RECORDED',p_class_id);
    insert into private.attention_alerts(enrollment_id,event_key,event_code)
    select item.id,'zoom-absence:'||current_class.id,'REPEATED_ZOOM_ABSENCE'
    from (
      select a.class_id as id,a.status,lag(a.status) over (order by c.starts_at,c.id) as previous,
        lag(a.status,2) over (order by c.starts_at,c.id) as previous_two
      from private.attendance_records a join private.zoom_classes c on c.id=a.class_id
      where a.enrollment_id=item.id and a.status in ('PRESENT','ABSENT') and c.cancellation_at is null
    ) current_class
    where current_class.status='ABSENT' and current_class.previous='ABSENT'
      and current_class.previous_two is distinct from 'ABSENT'
    on conflict(enrollment_id,event_key) do nothing;
  end loop;
end;
$sql$;

create function public.student_attendance(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(batch)), '[]') from (
    select e.batch_id,
      (select round(100.0 * count(*) filter (where a.status='PRESENT') /
        nullif(count(*) filter (where a.status in ('PRESENT','ABSENT')),0),1)
        from private.attendance_records a where a.enrollment_id=e.id) as percent,
      coalesce((select jsonb_agg(to_jsonb(history) order by history.starts_at desc,history.id) from (
        select c.id,c.title,c.starts_at,a.status from private.attendance_records a
        join private.zoom_classes c on c.id=a.class_id and c.cancellation_at is null
        where a.enrollment_id=e.id order by c.starts_at desc,c.id limit 30
      ) history),'[]') as history
    from private.enrollments e where e.student_id=p_user_id
      and public.resolve_application_session(p_session_id,p_user_id)='student'
  ) batch;
$sql$;

create function public.teacher_attendance_alerts(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(alert) order by alert.created_at desc,alert.id),'[]') from (
    select a.id,b.name as batch,u.email,a.created_at,a.reviewed_at,a.follow_up
    from private.attention_alerts a join private.enrollments e on e.id=a.enrollment_id
    join private.batches b on b.id=e.batch_id join auth.users u on u.id=e.student_id
    join private.batch_staff s on s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
    where a.event_code='REPEATED_ZOOM_ABSENCE' and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by a.reviewed_at nulls first,a.created_at desc,a.id limit 50
  ) alert;
$sql$;

create function public.review_attendance_alert(p_user_id uuid,p_session_id uuid,p_id uuid,p_note text)
returns void language plpgsql security definer set search_path = ''
as $sql$
declare target_batch uuid;
begin
  update private.attention_alerts a set reviewed_at=now(),reviewed_by=p_user_id,follow_up=nullif(trim(p_note),'')
    from private.enrollments e join private.batch_staff s on s.batch_id=e.batch_id and s.user_id=p_user_id and s.role_code='teacher'
    where a.id=p_id and a.enrollment_id=e.id and a.reviewed_at is null and a.event_code='REPEATED_ZOOM_ABSENCE'
      and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    returning e.batch_id into target_batch;
  if not found then raise exception 'Alert unavailable' using errcode='42501'; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,target_batch,'ATTENDANCE_ALERT_REVIEWED',p_id);
end;
$sql$;

revoke all on function public.set_teacher_batch_zoom(uuid,uuid,uuid,text),
  public.set_teacher_learning_extension(uuid,uuid,uuid,date),
  public.save_teacher_zoom_class(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean),
  public.teacher_class_attendance(uuid,uuid,uuid), public.save_class_attendance(uuid,uuid,uuid,jsonb),
  public.student_attendance(uuid,uuid), public.teacher_attendance_alerts(uuid,uuid),
  public.review_attendance_alert(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_teacher_batch_zoom(uuid,uuid,uuid,text),
  public.set_teacher_learning_extension(uuid,uuid,uuid,date),
  public.save_teacher_zoom_class(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean),
  public.teacher_class_attendance(uuid,uuid,uuid), public.save_class_attendance(uuid,uuid,uuid,jsonb),
  public.student_attendance(uuid,uuid), public.teacher_attendance_alerts(uuid,uuid),
  public.review_attendance_alert(uuid,uuid,uuid,text) to service_role;
create or replace function public.list_teacher_batches(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'startsOn',q.starts_on,
    'endsOn',q.ends_on,'medium',q.medium,'students',q.students,'classes',q.classes,'lessons',q.lessons,
    'defaultZoomUrl',q.default_zoom_url,'learningAccessUntil',q.learning_access_until,
    'defaultLearningExpiry',(q.ends_on + interval '3 months')::date) order by q.starts_on desc), '[]')
  from (
    select b.*, (select count(*) from private.enrollments e where e.batch_id=b.id and e.status='ACTIVE') as students,
      coalesce((select jsonb_agg(to_jsonb(c) order by c.starts_at) from (
        select id,title,starts_at,cancellation_at,case when not uses_batch_zoom then meeting_url end as override_url,recording_url,recording_title,recording_description,recording_expires_at,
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
commit;
