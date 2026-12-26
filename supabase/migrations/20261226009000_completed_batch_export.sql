begin;
create function public.export_completed_batch(p_user_id uuid,p_session_id uuid,p_batch_id uuid)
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
    'packages',coalesce((
      select jsonb_agg(jsonb_build_object('student',e.id,'title',p.title,'assigned',a.assigned_at,'due',a.due_at,
        'completed',a.completed_at) order by e.id,a.assigned_at)
      from private.enrollments e join private.package_assignments a on a.enrollment_id=e.id
      join private.package_versions v on v.id=a.version_id
      join private.improvement_packages p on p.id=v.package_id and p.batch_id=e.batch_id where e.batch_id=b.id
    ),'[]')
  )
  from private.batches b join private.batch_staff s on s.batch_id=b.id
  where b.id=p_batch_id and b.ends_on < (now() at time zone 'Asia/Colombo')::date
    and s.user_id=p_user_id and s.role_code='teacher'
    and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;
revoke all on function public.export_completed_batch(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.export_completed_batch(uuid,uuid,uuid) to service_role;
commit;
