begin;

create table private.batch_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid unique references private.batches(id) on delete set null,
  batch_name text not null,
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  deleted_at timestamptz
);
create table private.batch_export_receipts (
  batch_id uuid not null references private.batches(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  exported_at timestamptz not null default now(),
  primary key (batch_id,teacher_id)
);
alter table private.batch_deletion_requests enable row level security;
alter table private.batch_export_receipts enable row level security;

create function private.replacement_batch_started(p_batch uuid,p_teacher uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from private.batches current_batch
    join private.batches replacement on replacement.starts_on>current_batch.ends_on
    join private.batch_staff s on s.batch_id=replacement.id
    where current_batch.id=p_batch and replacement.starts_on<=(now() at time zone replacement.time_zone)::date
      and s.user_id=p_teacher and s.role_code='teacher'
  );
$$;

create function public.record_batch_export(p_user_id uuid,p_session_id uuid,p_batch_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher' or not exists(
    select 1 from private.batch_staff s join private.batches b on b.id=s.batch_id
    where b.id=p_batch_id and s.user_id=p_user_id and s.role_code='teacher'
      and b.ends_on<(now() at time zone b.time_zone)::date
  ) then raise exception 'Completed batch unavailable' using errcode='42501'; end if;
  insert into private.batch_export_receipts(batch_id,teacher_id) values(p_batch_id,p_user_id)
  on conflict(batch_id,teacher_id) do update set exported_at=now();
end;
$$;

create function public.request_batch_deletion(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare batch private.batches%rowtype;
begin
  select b.* into batch from private.batches b join private.batch_staff s on s.batch_id=b.id
    where b.id=p_batch_id and s.user_id=p_user_id and s.role_code='teacher'
      and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    for update of b;
  if not found then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_name is distinct from batch.name then raise exception 'Batch name does not match' using errcode='22023'; end if;
  if batch.ends_on>=(now() at time zone batch.time_zone)::date or not private.replacement_batch_started(batch.id,p_user_id)
    then raise exception 'A new batch must first start' using errcode='22023'; end if;
  if not exists(select 1 from private.batch_export_receipts where batch_id=batch.id and teacher_id=p_user_id)
    then raise exception 'Export required' using errcode='22023'; end if;
  insert into private.batch_deletion_requests(batch_id,batch_name,requested_by)
    values(batch.id,batch.name,p_user_id) on conflict(batch_id) do nothing;
end;
$$;

create function public.batch_deletion_workspace(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with actor as (select public.resolve_application_session(p_session_id,p_user_id) as role)
  select case
    when role='teacher' then coalesce((
      select jsonb_agg(jsonb_build_object('batchId',b.id,'canRequest',private.replacement_batch_started(b.id,p_user_id),
        'requestedAt',r.requested_at,'approvedAt',r.approved_at,'exportedAt',x.exported_at))
      from private.batch_staff s join private.batches b on b.id=s.batch_id
      left join private.batch_deletion_requests r on r.batch_id=b.id
      left join private.batch_export_receipts x on x.batch_id=b.id and x.teacher_id=s.user_id
      where s.user_id=p_user_id and s.role_code='teacher' and b.ends_on<(now() at time zone b.time_zone)::date
    ),'[]')
    when role='technical_admin' then coalesce((
      select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (
        select r.id,r.batch_name,r.requested_at,r.approved_at,r.deleted_at,
          coalesce(u.raw_user_meta_data->>'full_name',u.email,'Teacher account') as teacher
        from private.batch_deletion_requests r left join auth.users u on u.id=r.requested_by
        order by r.requested_at desc limit 100
      ) q
    ),'[]')
    else null end from actor;
$$;

create function public.approve_batch_deletion(p_user_id uuid,p_session_id uuid,p_request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'technical_admin'
    then raise exception 'Technical administrator required' using errcode='42501'; end if;
  update private.batch_deletion_requests r set approved_by=p_user_id,approved_at=now()
  from private.batches b
  where r.id=p_request_id and r.batch_id=b.id and r.requested_by<>p_user_id
    and r.approved_at is null and b.ends_on<(now() at time zone b.time_zone)::date
    and private.replacement_batch_started(b.id,r.requested_by);
  if not found then raise exception 'Request is unavailable or already approved' using errcode='22023'; end if;
end;
$$;

revoke all on function private.replacement_batch_started(uuid,uuid),
  public.record_batch_export(uuid,uuid,uuid),public.request_batch_deletion(uuid,uuid,uuid,text),
  public.batch_deletion_workspace(uuid,uuid),public.approve_batch_deletion(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_batch_export(uuid,uuid,uuid),public.request_batch_deletion(uuid,uuid,uuid,text),
  public.batch_deletion_workspace(uuid,uuid),public.approve_batch_deletion(uuid,uuid,uuid) to service_role;

create or replace function public.export_completed_batch(p_user_id uuid,p_session_id uuid,p_batch_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select jsonb_build_object('name',b.name,'startsOn',b.starts_on,'endsOn',b.ends_on,
    'students',coalesce((
      select jsonb_agg(jsonb_build_object('id',e.id,'name',coalesce(u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name'),
        'email',u.email,'plan',e.plan,'status',e.status,'enrolled',e.enrolled_at) order by u.email,e.id)
      from private.enrollments e join auth.users u on u.id=e.student_id where e.batch_id=b.id
    ),'[]'),
    'payments',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'installment',o.installment,'expected',o.amount_in_cents,
        'due',o.due_at,'paid',p.amount_in_cents,'paidOn',p.paid_on,'reference',p.reference,'note',p.note) order by e.id,o.installment)
      from private.enrollments e join private.payment_obligations o on o.enrollment_id=e.id
      left join private.payment_records p on p.obligation_id=o.id where e.batch_id=b.id
    ),'[]'),
    'results',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'paper',w.title,'version',r.version,'score',r.score_hundredths,
        'available',r.available_hundredths,'released',r.released_at,'feedback',r.feedback) order by e.id,w.release_at,r.version)
      from private.enrollments e join private.student_paper_assignments a on a.enrollment_id=e.id
      join private.weekly_papers w on w.id=a.paper_id and w.batch_id=e.batch_id
      join private.result_versions r on r.assignment_id=a.id where e.batch_id=b.id
    ),'[]'),
    'attendance',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'class',c.title,'starts',c.starts_at,'status',a.status) order by e.id,c.starts_at)
      from private.enrollments e join private.attendance_records a on a.enrollment_id=e.id
      join private.zoom_classes c on c.id=a.class_id and c.batch_id=e.batch_id where e.batch_id=b.id
    ),'[]'),
    'papers',coalesce((
      select jsonb_agg(jsonb_build_object('title',w.title,'release',w.release_at,'deadline',w.deadline_at,
        'lateUntil',w.late_until,'status',w.status) order by w.release_at,w.id)
      from private.weekly_papers w where w.batch_id=b.id
    ),'[]'),
    'submissions',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'paper',w.title,'version',v.version,'accepted',v.accepted_at,
        'eligibility',v.eligibility,'current',v.is_current) order by e.id,w.release_at,v.version)
      from private.enrollments e join private.student_paper_assignments a on a.enrollment_id=e.id
      join private.weekly_papers w on w.id=a.paper_id and w.batch_id=e.batch_id
      join private.submission_versions v on v.assignment_id=a.id where e.batch_id=b.id
    ),'[]'),
    'classes',coalesce((
      select jsonb_agg(jsonb_build_object('title',c.title,'starts',c.starts_at,'cancelled',c.cancellation_at,
        'recordingTitle',c.recording_title,'recordingExpiry',c.recording_expires_at) order by c.starts_at,c.id)
      from private.zoom_classes c where c.batch_id=b.id
    ),'[]'),
    'videos',coalesce((
      select jsonb_agg(jsonb_build_object('title',l.title,'month',l.billing_month,'archived',l.archived_at) order by l.billing_month,l.title,l.id)
      from private.drive_video_lessons l where l.batch_id=b.id
    ),'[]'),
    'packages',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'title',p.title,'assigned',a.assigned_at,'due',a.due_at,
        'completed',a.completed_at) order by e.id,a.assigned_at)
      from private.enrollments e join private.package_assignments a on a.enrollment_id=e.id
      join private.package_versions v on v.id=a.version_id
      join private.improvement_packages p on p.id=v.package_id and p.batch_id=e.batch_id where e.batch_id=b.id
    ),'[]')
  )
  from private.batches b join private.batch_staff s on s.batch_id=b.id
  where b.id=p_batch_id and b.ends_on < (now() at time zone b.time_zone)::date
    and s.user_id=p_user_id and s.role_code='teacher'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

commit;
