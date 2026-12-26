begin;

create function private.paper_release_candidates(p_paper uuid)
returns table(assignment_id uuid,student_id uuid,state text,earned integer,available integer,feedback text,released_at timestamptz)
language sql stable set search_path=''
as $sql$
  select a.id,e.student_id,case
    when released.released_at is not null then 'RELEASED'
    when exists(select 1 from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
      where f.assignment_id=a.id and f.scan_status='PENDING') then 'AWAITING_UPLOAD_SCAN'
    when v.id is null then 'NO_SUBMISSION'
    when m.state is distinct from 'SUBMITTED' or m.earned_hundredths is null or m.possible_hundredths is null then 'AWAITING_MARKS'
    when m.marked_file_id is not null and (attachment.scan_status is distinct from 'CLEAN'
      or attachment.bucket is distinct from 'edu-documents') then 'AWAITING_MARKED_PDF'
    else 'READY' end,
    m.earned_hundredths,m.possible_hundredths,m.student_feedback,released.released_at
  from private.student_paper_assignments a join private.enrollments e on e.id=a.enrollment_id
  left join private.submission_versions v on v.assignment_id=a.id and v.is_current
  left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
  left join private.marking_records m on m.script_assignment_id=s.id
  left join private.file_assets attachment on attachment.id=m.marked_file_id
  left join lateral(select max(r.released_at) as released_at from private.result_versions r where r.assignment_id=a.id) released on true
  where a.paper_id=p_paper and a.status='ASSIGNED';
$sql$;
revoke all on function private.paper_release_candidates(uuid) from public,anon,authenticated;

create function public.teacher_result_release_queue(p_user_id uuid,p_session_id uuid,p_paper_id uuid default null)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.closes_at desc,item.id),'[]') from (
    select p.id,p.title,b.name as batch,p.late_until as closes_at,p.late_until<=now() as closed, s.*
    from (
      select w.* from private.weekly_papers w
      join private.batch_staff t on t.batch_id=w.batch_id and t.user_id=p_user_id and t.role_code='teacher'
      where (p_paper_id is null or w.id=p_paper_id) and w.status in ('RELEASED','ARCHIVED')
        and public.resolve_application_session(p_session_id,p_user_id)='teacher'
      order by w.late_until desc,w.id limit 100
    ) p join private.batches b on b.id=p.batch_id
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

create function public.release_teacher_results(p_user_id uuid,p_session_id uuid,p_paper_id uuid,p_mode text)
returns jsonb language plpgsql security definer set search_path=''
as $sql$
declare target private.weekly_papers%rowtype; published integer;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or p_mode is null or p_mode not in ('complete','ready')
  then raise exception 'Teacher access required' using errcode='42501'; end if;
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and p.status in ('RELEASED','ARCHIVED') for update of p;
  if not found then raise exception 'Paper unavailable' using errcode='42501'; end if;
  if target.late_until>now() then return jsonb_build_object('status','WINDOW_OPEN','count',0); end if;

  perform 1 from private.student_paper_assignments where paper_id=target.id for update;
  if p_mode='complete' and exists(select 1 from private.paper_release_candidates(target.id)
    where state in ('AWAITING_UPLOAD_SCAN','AWAITING_MARKS','AWAITING_MARKED_PDF'))
  then return jsonb_build_object('status','BLOCKED','count',0); end if;

  with inserted as (
    insert into private.result_versions(assignment_id,version,score_hundredths,available_hundredths,feedback,released_at,released_by)
    select c.assignment_id,coalesce((select max(r.version) from private.result_versions r where r.assignment_id=c.assignment_id),0)+1,
      c.earned,c.available,c.feedback,now(),p_user_id
    from private.paper_release_candidates(target.id) c where c.state='READY'
    returning id,assignment_id
  )
  insert into private.notifications(recipient_id,event_key,event_code)
    select e.student_id,'result-released:'||i.id,'RESULT_RELEASED' from inserted i
    join private.student_paper_assignments a on a.id=i.assignment_id join private.enrollments e on e.id=a.enrollment_id;
  get diagnostics published=row_count;
  if published=0 then return jsonb_build_object('status','NOTHING_READY','count',0); end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,case when p_mode='complete' then 'PAPER_RESULTS_RELEASED' else 'READY_PAPER_RESULTS_RELEASED' end,target.id);
  return jsonb_build_object('status','RELEASED','count',published);
end;
$sql$;

create or replace function public.release_reviewed_paper(p_user_id uuid,p_session_id uuid,p_paper_id uuid)
returns integer language plpgsql security definer set search_path=''
as $sql$
declare result jsonb;
begin
  result:=public.release_teacher_results(p_user_id,p_session_id,p_paper_id,'complete');
  if result->>'status'<>'RELEASED' then raise exception 'The paper is not ready for full release'; end if;
  return (result->>'count')::integer;
end;
$sql$;

revoke all on function public.teacher_result_release_queue(uuid,uuid,uuid),
  public.release_teacher_results(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.teacher_result_release_queue(uuid,uuid,uuid),
  public.release_teacher_results(uuid,uuid,uuid,text) to service_role;
commit;
