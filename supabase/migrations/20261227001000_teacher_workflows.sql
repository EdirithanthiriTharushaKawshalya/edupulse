begin;

alter table private.batches add column grade smallint check (grade between 1 and 13);
update private.batches set grade=substring(name from '(?i)\mgrade[[:space:]]+([1-9][0-9]?)\M')::smallint
where substring(name from '(?i)\mgrade[[:space:]]+([1-9][0-9]?)\M')::integer between 1 and 13;

create function public.save_teacher_batch_details(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_name text,p_starts_on date,p_ends_on date,p_medium text,
  p_due_day integer,p_grade smallint,p_edit boolean
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_edit then
    perform public.update_teacher_batch(p_user_id,p_session_id,p_id,p_name,p_starts_on,p_ends_on,p_medium,p_due_day);
  else
    perform public.create_teacher_batch(p_user_id,p_session_id,p_id,p_name,p_starts_on,p_ends_on,p_medium,p_due_day);
  end if;
  update private.batches set grade=p_grade where id=p_id;
end;
$$;
revoke all on function public.save_teacher_batch_details(uuid,uuid,uuid,text,date,date,text,integer,smallint,boolean) from public,anon,authenticated;
grant execute on function public.save_teacher_batch_details(uuid,uuid,uuid,text,date,date,text,integer,smallint,boolean) to service_role;

create function public.add_zoom_session(p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_title text,p_starts_at timestamptz,p_url text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
    then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_starts_at < now()-interval '2 minutes' or nullif(trim(p_title),'') is null or nullif(p_url,'') is null
    then raise exception 'Invalid Zoom schedule'; end if;
  insert into private.zoom_classes(id,batch_id,title,starts_at,meeting_url,uses_batch_zoom)
  values (p_id,p_batch_id,trim(p_title),p_starts_at,p_url,false) on conflict(id) do nothing;
  if found then
    perform private.notify_zoom_change(p_batch_id,p_id,p_id);
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'ZOOM_LINK_PUBLISHED',p_id);
  end if;
end;
$$;

create function public.save_zoom_recording(p_user_id uuid,p_session_id uuid,p_id uuid,p_url text,p_title text,p_description text,p_expires_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare target_batch uuid;
begin
  if p_url is not null and p_url !~ '^https://([a-zA-Z0-9-]+[.])*zoom[.]us/rec/(share|play)/[^[:space:]]+$'
    then raise exception 'Invalid Zoom recording link'; end if;
  perform public.update_teacher_class_resource(p_user_id,p_session_id,p_id,false,p_url,p_title,p_description,p_expires_at);
  update private.zoom_classes set recording_installment=null where id=p_id returning batch_id into target_batch;
  if p_url is not null then
    insert into private.notifications(recipient_id,event_key,event_code)
      select e.student_id,'zoom-recording:'||p_id,'ZOOM_RECORDING_AVAILABLE'
      from private.enrollments e where e.batch_id=target_batch and private.has_paid_access(e.id,now())
      on conflict(recipient_id,event_key) do nothing;
  end if;
end;
$$;

create function public.teacher_payment_register(p_user_id uuid,p_session_id uuid,p_batch uuid,p_month date,p_paid boolean,p_offset integer,p_grade smallint)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.due_at desc,q.id),'[]') from (
    select o.id,b.name as batch,coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email) as student,
      o.amount_in_cents as cents,o.due_at,o.grace_ends_at,p.paid_on
    from private.batch_staff s join private.batches b on b.id=s.batch_id
    join private.enrollments e on e.batch_id=b.id
    join auth.users u on u.id=e.student_id join private.payment_obligations o on o.enrollment_id=e.id
    left join private.payment_records p on p.obligation_id=o.id
    where public.resolve_application_session(p_session_id,p_user_id)='teacher'
      and s.user_id=p_user_id and s.role_code='teacher'
      and (p_batch is null or b.id=p_batch)
      and (p_grade is null or b.grade=p_grade)
      and (p_month is null or date_trunc('month',o.due_at at time zone b.time_zone)::date=p_month)
      and (p_paid is null or (p.paid_on is not null)=p_paid)
    order by o.due_at desc,o.id limit 26 offset greatest(0,p_offset)
  ) q;
$$;

create table private.marker_payments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id),
  marker_id uuid not null references auth.users(id),
  salary_month date not null check (extract(day from salary_month)=1),
  paid_on date not null,
  amount_cents bigint check (amount_cents>0),
  unique(teacher_id,marker_id,salary_month)
);
alter table private.marker_payments enable row level security;

create function private.teacher_marker_team(p_teacher uuid)
returns table(marker_id uuid,name text) language sql stable set search_path='' as $$
  select distinct m.user_id,coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,'Marker')
  from private.batch_staff t join private.batch_staff m on m.batch_id=t.batch_id and m.role_code='marker'
  join auth.users u on u.id=m.user_id
  where t.user_id=p_teacher and t.role_code='teacher';
$$;

create function public.marker_payment_workspace(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with access as (select public.resolve_application_session(p_session_id,p_user_id) as role)
  select jsonb_build_object('team',case when access.role='teacher' then coalesce((
    select jsonb_agg(to_jsonb(m) order by m.name,m.marker_id) from private.teacher_marker_team(p_user_id) m
  ),'[]') else '[]'::jsonb end,'payments',coalesce((
    select jsonb_agg(to_jsonb(q) order by q.salary_month desc,q.name,q.id) from (
      select p.id,p.salary_month,p.paid_on,p.amount_cents,
        coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,'Marker') as name
      from private.marker_payments p join auth.users u on u.id=p.marker_id
      where (access.role='teacher' and p.teacher_id=p_user_id) or (access.role='marker' and p.marker_id=p_user_id)
      order by p.salary_month desc,p.id limit 200
    ) q
  ),'[]')) from access where access.role in ('teacher','marker');
$$;

create function public.record_marker_payment(p_user_id uuid,p_session_id uuid,p_marker uuid,p_month date,p_paid_on date,p_amount bigint)
returns void language plpgsql security definer set search_path='' as $$
declare payment_id uuid;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.teacher_marker_team(p_user_id) where marker_id=p_marker)
    then raise exception 'Marker unavailable' using errcode='42501'; end if;
  if p_paid_on is null or p_paid_on>(now() at time zone 'Asia/Colombo')::date then raise exception 'Invalid payment date'; end if;
  insert into private.marker_payments(teacher_id,marker_id,salary_month,paid_on,amount_cents)
  values(p_user_id,p_marker,p_month,p_paid_on,p_amount)
  on conflict(teacher_id,marker_id,salary_month) do update set paid_on=excluded.paid_on,amount_cents=excluded.amount_cents
  returning id into payment_id;
  insert into private.audit_logs(actor_id,event_code,entity_id) values(p_user_id,'MARKER_PAYMENT_RECORDED',payment_id);
end;
$$;

revoke all on function private.teacher_marker_team(uuid) from public,anon,authenticated;
revoke all on function public.add_zoom_session(uuid,uuid,uuid,uuid,text,timestamptz,text),
  public.save_zoom_recording(uuid,uuid,uuid,text,text,text,timestamptz),
  public.teacher_payment_register(uuid,uuid,uuid,date,boolean,integer,smallint),
  public.marker_payment_workspace(uuid,uuid), public.record_marker_payment(uuid,uuid,uuid,date,date,bigint)
  from public,anon,authenticated;
grant execute on function public.add_zoom_session(uuid,uuid,uuid,uuid,text,timestamptz,text),
  public.save_zoom_recording(uuid,uuid,uuid,text,text,text,timestamptz),
  public.teacher_payment_register(uuid,uuid,uuid,date,boolean,integer,smallint),
  public.marker_payment_workspace(uuid,uuid), public.record_marker_payment(uuid,uuid,uuid,date,date,bigint)
  to service_role;

create table private.drive_video_lessons (
  id uuid primary key,
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) between 1 and 120),
  billing_month date not null check (extract(day from billing_month)=1),
  file_id text not null check (file_id ~ '^[A-Za-z0-9_-]{10,150}$'),
  archived_at timestamptz
);
alter table private.drive_video_lessons enable row level security;
alter table private.drive_recordings add column source text not null default 'class' check (source in ('class','lesson'));

create function private.can_watch_drive_lesson(p_student uuid,p_batch uuid,p_month date)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select 1 from private.enrollments e join private.batches b on b.id=e.batch_id
    where e.student_id=p_student and e.batch_id=p_batch
      and (now() at time zone b.time_zone)::date<=coalesce(b.learning_access_until,(b.ends_on+interval '3 months')::date)
      and private.has_paid_access(e.id,now())
      and (e.plan in ('FULL_COURSE','COMPLIMENTARY') or exists (
        select 1 from private.payment_obligations o where o.enrollment_id=e.id and o.satisfied_at<=now()
          and date_trunc('month',o.due_at at time zone b.time_zone)::date=p_month
      ))
  );
$$;

create function public.save_drive_lesson(p_user_id uuid,p_session_id uuid,p_id uuid,p_batch uuid,p_title text,p_month date,p_file text,p_remove boolean)
returns void language plpgsql security definer set search_path='' as $$
declare previous private.drive_video_lessons%rowtype;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher' then
    raise exception 'Teacher required' using errcode='42501'; end if;
  select * into previous from private.drive_video_lessons where id=p_id for update;
  if (previous.id is not null and not exists(
    select 1 from private.batch_staff where batch_id=previous.batch_id and user_id=p_user_id and role_code='teacher'
  )) or (not p_remove and not exists(
    select 1 from private.batch_staff where batch_id=p_batch and user_id=p_user_id and role_code='teacher'
  )) then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_remove then
    if previous.id is null then return; end if;
    update private.drive_video_lessons set archived_at=now() where id=p_id;
  else
    insert into private.drive_video_lessons as l(id,batch_id,title,billing_month,file_id)
      values(p_id,p_batch,trim(p_title),p_month,p_file)
    on conflict(id) do update set batch_id=excluded.batch_id,title=excluded.title,
      billing_month=excluded.billing_month,file_id=excluded.file_id,archived_at=null
      where l.batch_id=previous.batch_id;
    if not found then raise exception 'Lesson changed. Try again'; end if;
    insert into private.drive_recordings as r(file_id,class_id,source) values(p_file,p_id,'lesson')
      on conflict(file_id) do update set next_sync_at=now() where r.class_id=p_id and r.source='lesson';
    if not found then raise exception 'Drive file is already used'; end if;
  end if;
  update private.drive_recordings set next_sync_at=now() where class_id=p_id and source='lesson';
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,coalesce(p_batch,previous.batch_id),case when p_remove then 'DRIVE_LESSON_REMOVED' else 'DRIVE_LESSON_SAVED' end,p_id);
end;
$$;

create function public.drive_lesson_library(p_user_id uuid,p_session_id uuid,p_query text,p_offset integer)
returns jsonb language sql stable security definer set search_path='' as $$
  with access as (select public.resolve_application_session(p_session_id,p_user_id) as role)
  select coalesce(jsonb_agg(to_jsonb(q) order by q.billing_month desc,q.title,q.id),'[]') from (
    select l.id,l.title,l.billing_month,b.name as batch,b.id as batch_id,
      'https://drive.google.com/file/d/'||l.file_id||'/view' as url
    from private.drive_video_lessons l join private.batches b on b.id=l.batch_id cross join access
    where l.archived_at is null and (p_query='' or strpos(lower(l.title),lower(p_query))>0)
      and ((access.role='teacher' and exists(select 1 from private.batch_staff s where s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'))
        or (access.role='student' and private.can_watch_drive_lesson(p_user_id,b.id,l.billing_month)))
    order by l.billing_month desc,l.title,l.id limit 25 offset greatest(0,p_offset)
  ) q;
$$;

revoke all on function private.can_watch_drive_lesson(uuid,uuid,date),
  public.save_drive_lesson(uuid,uuid,uuid,uuid,text,date,text,boolean),public.drive_lesson_library(uuid,uuid,text,integer)
  from public,anon,authenticated;
grant execute on function public.save_drive_lesson(uuid,uuid,uuid,uuid,text,date,text,boolean),
  public.drive_lesson_library(uuid,uuid,text,integer) to service_role;

create or replace function public.claim_drive_recording(p_lease_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with candidate as (
    select r.file_id from private.drive_recordings r
    where r.next_sync_at<=now() and (r.leased_until is null or r.leased_until<=now())
    order by r.next_sync_at,r.file_id limit 1 for update skip locked
  ), claimed as (
    update private.drive_recordings r set lease_id=p_lease_id,
      leased_until=now()+interval '2 minutes',next_sync_at=now()+interval '5 minutes'
    from candidate where r.file_id=candidate.file_id returning r.file_id,r.class_id,r.source
  )
  select jsonb_build_object('fileId', r.file_id, 'emails', coalesce((
    select jsonb_agg(distinct lower(u.email))
    from private.drive_video_lessons l
    join private.enrollments e on e.batch_id=l.batch_id join auth.users u on u.id=e.student_id
    where r.source='lesson' and l.id=r.class_id and l.file_id=r.file_id and l.archived_at is null
      and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
      and private.can_watch_drive_lesson(u.id,l.batch_id,l.billing_month)
  ),'[]'::jsonb)) from claimed r;
$$;


create or replace function public.finish_drive_recording(p_lease_id uuid, p_retry boolean) returns void
language sql security definer set search_path = '' as $$
  update private.drive_recordings r set lease_id=null,leased_until=null,
    next_sync_at=case
      when p_retry then least(r.next_sync_at,now()+interval '1 minute')
      when r.next_sync_at<=now() then r.next_sync_at
      when r.source='class' or not exists (
        select 1 from private.drive_video_lessons l where l.id=r.class_id and l.file_id=r.file_id and l.archived_at is null
      ) then 'infinity'::timestamptz
      else r.next_sync_at end
  where r.lease_id=p_lease_id;
$$;

create function public.zoom_recording_library(
  p_user_id uuid, p_session_id uuid, p_query text, p_offset integer, p_missing boolean, p_batch uuid, p_class uuid
) returns jsonb language plpgsql stable security definer set search_path = ''
as $sql$
declare actor text := public.resolve_application_session(p_session_id,p_user_id);
begin
  if p_offset is null or p_offset < 0 or p_query is null or length(p_query)>120 or p_missing is null then
    raise exception 'Invalid recording query';
  end if;
  if actor is null or actor not in ('teacher','student') or (actor='student' and p_missing) then
    raise exception 'Recording library unavailable' using errcode='42501';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(item) order by item.starts_at desc,item.id) from (
      select c.id,c.title as class_title,b.name as batch,
        coalesce(c.recording_title,c.title) as title,c.recording_description as description,
        c.recording_url as url,c.recording_installment as installment,c.starts_at,c.recording_expires_at as expires_at,
        coalesce(c.recording_expires_at<=now(),false) as expired
      from private.zoom_classes c join private.batches b on b.id=c.batch_id
      where c.cancellation_at is null and c.starts_at + interval '2 hours' <= now()
        and (c.recording_url is null)=p_missing
        and (p_batch is null or b.id=p_batch)
        and (p_class is null or c.id=p_class)
        and (p_query='' or strpos(lower(concat_ws(' ',c.title,c.recording_title,b.name)),lower(p_query))>0)
        and (
          (actor='teacher' and exists (
            select 1 from private.batch_staff s where s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
          )) or
          (actor='student' and c.recording_url ~ '^https://([a-zA-Z0-9-]+[.])*zoom[.]us/rec/(share|play)/[^[:space:]]+$'
            and (c.recording_expires_at is null or c.recording_expires_at>now())
            and (now() at time zone 'Asia/Colombo')::date <= coalesce(b.learning_access_until,(b.ends_on + interval '3 months')::date)
            and exists (
              select 1 from private.enrollments e where e.batch_id=b.id and e.student_id=p_user_id
                and private.has_paid_access(e.id,now())
            )
          )
        )
      order by c.starts_at desc,c.id limit 25 offset p_offset
    ) item
  ),'[]'::jsonb);
end;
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
      'driveLessons', (select coalesce(jsonb_agg(to_jsonb(item) order by item.billing_month desc,item.title,item.id),'[]') from (
        select l.id,l.title,l.billing_month,'https://drive.google.com/file/d/'||l.file_id||'/view' as url
        from private.drive_video_lessons l where l.batch_id=scoped.id and l.archived_at is null
          and private.can_watch_drive_lesson(p_user_id,l.batch_id,l.billing_month)
      ) item),
      'recordings', case when private.has_paid_access(scoped.enrollment_id,now())
        and (now() at time zone 'Asia/Colombo')::date <= scoped.learning_until then coalesce((
        select jsonb_agg(to_jsonb(recording) order by recording.starts_at desc) from (
          select id,coalesce(recording_title,title) as title,recording_description as description,recording_url as url,recording_installment as installment,starts_at
          from private.zoom_classes where batch_id=scoped.id and cancellation_at is null and recording_url is not null
            and recording_url ~ '^https://([a-zA-Z0-9-]+[.])*zoom[.]us/rec/(share|play)/[^[:space:]]+$'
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
    'endsOn',q.ends_on,'grade',q.grade,'dueDay',q.payment_due_day,'medium',q.medium,'students',q.students,'classes',q.classes,'lessons',q.lessons,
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

revoke all on function public.zoom_recording_library(uuid,uuid,text,integer,boolean,uuid,uuid) from public,anon,authenticated;
grant execute on function public.zoom_recording_library(uuid,uuid,text,integer,boolean,uuid,uuid) to service_role;
revoke execute on function public.class_recording_library(uuid,uuid,text,integer,boolean) from service_role;

create or replace function public.update_teacher_class_resource(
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
    if target.starts_at + interval '2 hours' <= now() then raise exception 'The class has finished'; end if;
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
commit;
