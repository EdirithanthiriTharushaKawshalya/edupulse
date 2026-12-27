begin;

alter table private.zoom_classes add column recording_installment smallint
  check (recording_installment between 1 and 4);

create function private.has_recording_month_access(p_enrollment_id uuid, p_installment smallint)
returns boolean language sql stable set search_path = '' as $$
  select p_installment is not null and private.has_paid_access(p_enrollment_id,now())
    and exists (
      select 1 from private.enrollments e
      where e.id=p_enrollment_id and (
        e.plan in ('FULL_COURSE','COMPLIMENTARY') or exists (
          select 1 from private.payment_obligations o where o.enrollment_id=e.id
            and o.installment=p_installment and o.satisfied_at<=now()
        )
      )
    );
$$;
revoke all on function private.has_recording_month_access(uuid,smallint) from public,anon,authenticated;

create table private.drive_recordings (
  file_id text primary key check (file_id ~ '^[A-Za-z0-9_-]{10,150}$'),
  class_id uuid not null,
  next_sync_at timestamptz not null default now(),
  lease_id uuid,
  leased_until timestamptz
);
create index drive_recordings_due on private.drive_recordings(next_sync_at);
alter table private.drive_recordings enable row level security;

create function private.track_drive_recording() returns trigger
language plpgsql security definer set search_path = '' as $$
declare drive_file_id text;
begin
  if tg_op <> 'INSERT' then
    update private.drive_recordings set next_sync_at=now() where class_id=old.id;
  end if;
  if tg_op <> 'DELETE' then
    drive_file_id := substring(new.recording_url from '^https://drive[.]google[.]com/file/d/([A-Za-z0-9_-]{10,150})/view$');
    if drive_file_id is not null then
      insert into private.drive_recordings as r(file_id,class_id) values(drive_file_id,new.id)
        on conflict on constraint drive_recordings_pkey do update set next_sync_at=now()
        where r.class_id=excluded.class_id;
      if not found then raise exception 'Drive file is already assigned to another class'; end if;
    end if;
  end if;
  return null;
end;
$$;

create trigger track_drive_recording
after insert or update of recording_url,recording_expires_at,recording_installment,cancellation_at or delete on private.zoom_classes
for each row execute function private.track_drive_recording();

create function public.claim_drive_recording(p_lease_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with candidate as (
    select r.file_id from private.drive_recordings r
    where r.next_sync_at<=now() and (r.leased_until is null or r.leased_until<=now())
    order by r.next_sync_at,r.file_id limit 1 for update skip locked
  ), claimed as (
    update private.drive_recordings r set lease_id=p_lease_id,
      leased_until=now()+interval '2 minutes',next_sync_at=now()+interval '5 minutes'
    from candidate where r.file_id=candidate.file_id returning r.file_id,r.class_id
  )
  select jsonb_build_object('fileId', r.file_id, 'emails', coalesce((
    select jsonb_agg(distinct lower(u.email))
    from private.zoom_classes c join private.batches b on b.id=c.batch_id
    join private.enrollments e on e.batch_id=b.id join auth.users u on u.id=e.student_id
    where c.id=r.class_id and c.recording_url='https://drive.google.com/file/d/'||r.file_id||'/view'
      and c.cancellation_at is null and c.starts_at+interval '2 hours'<=now()
      and (c.recording_expires_at is null or c.recording_expires_at>now())
      and (now() at time zone 'Asia/Colombo')::date<=coalesce(b.learning_access_until,(b.ends_on+interval '3 months')::date)
      and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
      and private.has_recording_month_access(e.id,c.recording_installment)
  ), '[]'::jsonb)) from claimed r;
$$;

create function public.finish_drive_recording(p_lease_id uuid, p_retry boolean) returns void
language sql security definer set search_path = '' as $$
  update private.drive_recordings set lease_id=null,leased_until=null,
    next_sync_at=case when p_retry then least(next_sync_at,now()+interval '1 minute') else next_sync_at end
  where lease_id=p_lease_id;
$$;

revoke all on function private.track_drive_recording() from public,anon,authenticated;
revoke all on function public.claim_drive_recording(uuid), public.finish_drive_recording(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_drive_recording(uuid), public.finish_drive_recording(uuid,boolean) to service_role;

create function public.save_monthly_class_resource(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_cancel boolean,p_recording_url text,
  p_recording_title text,p_recording_description text,p_expires_at timestamptz,p_installment smallint
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_recording_url is not null and (p_installment is null or p_installment not between 1 and 4
    or p_recording_url !~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]{10,150}/view$') then
    raise exception 'A Drive recording requires a course month';
  end if;
  perform public.update_teacher_class_resource(p_user_id,p_session_id,p_id,p_cancel,
    p_recording_url,p_recording_title,p_recording_description,p_expires_at);
  if not p_cancel then
    update private.zoom_classes set recording_installment=p_installment where id=p_id;
  end if;
end;
$$;

create function public.can_upload_class_recording(p_user_id uuid,p_session_id uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from private.zoom_classes c join private.batch_staff s on s.batch_id=c.batch_id
    where c.id=p_id and s.user_id=p_user_id and s.role_code='teacher'
      and c.cancellation_at is null and c.starts_at+interval '2 hours'<=now()
      and public.resolve_application_session(p_session_id,p_user_id)='teacher'
  );
$$;

revoke execute on function public.update_teacher_class_resource(uuid,uuid,uuid,boolean,text,text,text,timestamptz) from service_role;
revoke all on function public.save_monthly_class_resource(uuid,uuid,uuid,boolean,text,text,text,timestamptz,smallint),
  public.can_upload_class_recording(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.save_monthly_class_resource(uuid,uuid,uuid,boolean,text,text,text,timestamptz,smallint),
  public.can_upload_class_recording(uuid,uuid,uuid) to service_role;

create or replace function public.class_recording_library(
  p_user_id uuid, p_session_id uuid, p_query text, p_offset integer, p_missing boolean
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
        and (p_query='' or strpos(lower(concat_ws(' ',c.title,c.recording_title,b.name)),lower(p_query))>0)
        and (
          (actor='teacher' and exists (
            select 1 from private.batch_staff s where s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
          )) or
          (actor='student' and c.recording_url ~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]{10,150}/view$'
            and (c.recording_expires_at is null or c.recording_expires_at>now())
            and (now() at time zone 'Asia/Colombo')::date <= coalesce(b.learning_access_until,(b.ends_on + interval '3 months')::date)
            and exists (
              select 1 from private.enrollments e where e.batch_id=b.id and e.student_id=p_user_id
                and private.has_recording_month_access(e.id,c.recording_installment)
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
      'recordings', case when private.has_paid_access(scoped.enrollment_id,now())
        and (now() at time zone 'Asia/Colombo')::date <= scoped.learning_until then coalesce((
        select jsonb_agg(to_jsonb(recording) order by recording.starts_at desc) from (
          select id,coalesce(recording_title,title) as title,recording_description as description,recording_url as url,recording_installment as installment,starts_at
          from private.zoom_classes where batch_id=scoped.id and cancellation_at is null and recording_url is not null
            and recording_url ~ '^https://drive[.]google[.]com/file/d/[A-Za-z0-9_-]{10,150}/view$'
            and private.has_recording_month_access(scoped.enrollment_id,recording_installment)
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
