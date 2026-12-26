begin;

create or replace function public.marker_total_work(p_user_id uuid,p_session_id uuid,p_script_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select jsonb_build_object('title',p.title,'state',m.state,'code',s.anonymous_code,
    'scan',f.scan_status,'maximum',private.configured_paper_maximum(p.id),'earned',m.earned_hundredths,'available',m.possible_hundredths)
  from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
  join private.weekly_papers p on p.id=r.paper_id
  join private.marking_records m on m.id=r.record_id
  join private.script_assignments s on s.id=m.script_assignment_id
  left join private.file_assets f on f.id=m.marked_file_id;
$sql$;

create function public.submit_marker_total(
  p_user_id uuid,p_session_id uuid,p_script_id uuid,p_earned integer,p_available integer
) returns text language plpgsql security definer set search_path=''
as $sql$
declare target record;
begin
  select r.*,m.marked_file_id into target from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
    join private.marking_records m on m.id=r.record_id and m.state in ('DRAFT','RETURNED') for update of m;
  if not found then return 'UNAVAILABLE'; end if;
  if p_available is null or p_available<=0 or p_earned is null or p_earned not between 0 and p_available then return 'INVALID_TOTAL'; end if;
  if not exists(select 1 from private.file_assets f join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    where f.id=target.marked_file_id and f.uploaded_by=p_user_id and f.scan_status in ('PENDING','CLEAN'))
  then return 'PDF_REQUIRED'; end if;

  update private.marking_records set state='SUBMITTED',version=version+1,updated_at=now(),
    earned_hundredths=p_earned,possible_hundredths=p_available,selected_options=null,student_feedback=null where id=target.record_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'MARKING_TOTAL_SUBMITTED',p_script_id);
  insert into private.notifications(recipient_id,event_key,event_code)
    select t.user_id,'marking-total:'||p_script_id||':'||m.version,'MARKING_COMPLETED' from private.batch_staff t
    join private.marking_records m on m.id=target.record_id
    where t.batch_id=target.batch_id and t.role_code='teacher' on conflict(recipient_id,event_key) do nothing;
  return 'SUBMITTED';
end;
$sql$;

revoke all on function public.submit_marker_total(uuid,uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.submit_marker_total(uuid,uuid,uuid,integer,integer) to service_role;
commit;
