begin;
alter table private.marking_records add column earned_hundredths integer,
  add column possible_hundredths integer,
  add column student_feedback text,
  add column marked_file_id uuid references private.file_assets(id),
  add column selected_options uuid[];
alter table private.marking_records add check (
  (earned_hundredths is null and possible_hundredths is null)
  or (earned_hundredths>=0 and possible_hundredths>0 and earned_hundredths<=possible_hundredths)
);

create function private.approved_marker_record(p_user uuid,p_session uuid,p_script uuid)
returns table(record_id uuid,paper_id uuid,batch_id uuid)
language sql stable set search_path=''
as $sql$
  select m.id,p.id,p.batch_id from private.script_assignments s
  join private.marking_records m on m.script_assignment_id=s.id
  join private.submission_versions v on v.id=s.submission_id and v.is_current
  join private.student_paper_assignments a on a.id=v.assignment_id
  join private.weekly_papers p on p.id=a.paper_id
  join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user and t.role_code='marker'
  where s.id=p_script and s.marker_id=p_user and s.ended_at is null and s.anonymity_reviewed_at is not null
    and public.resolve_application_session(p_session,p_user)='marker';
$sql$;

create function private.marking_leaf_items(p_paper uuid)
returns table(id uuid,root uuid,label text,maximum integer,reason_required boolean,display_path integer[])
language sql stable set search_path=''
as $sql$
  with recursive tree as (
    select i.id,i.id as root,i.label,i.maximum_hundredths,i.loss_reason_required,array[i.display_order] as path
    from private.paper_items i where i.paper_id=p_paper and i.parent_id is null
    union all
    select i.id,t.root,i.label,i.maximum_hundredths,i.loss_reason_required,t.path||i.display_order
    from tree t join private.paper_items i on i.parent_id=t.id and i.paper_id=p_paper
  )
  select t.id,t.root,t.label,t.maximum_hundredths,t.loss_reason_required,t.path from tree t
  where not exists(select 1 from private.paper_items i where i.parent_id=t.id and i.paper_id=p_paper);
$sql$;

create function public.marker_paper_work(p_user_id uuid,p_session_id uuid,p_script_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select jsonb_build_object('title',p.title,'state',m.state,'code',s.anonymous_code,'scan',f.scan_status,
    'items',coalesce((select jsonb_agg(to_jsonb(i) order by i.display_path,i.id) from private.marking_leaf_items(p.id) i),'[]'),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'label',g.label,'required',g.required_choices,
      'choices',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'label',i.label) order by i.display_order,i.id),'[]')
        from private.paper_optional_choices c join private.paper_items i on i.id=c.item_id where c.group_id=g.id)))
      from private.paper_optional_groups g where g.paper_id=p.id),'[]'),
    'reasons',coalesce((select jsonb_agg(jsonb_build_object('code',code,'label',label) order by label,code)
      from private.reference_options where category='mistake_types.mistake_code'),'[]'))
  from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
  join private.weekly_papers p on p.id=r.paper_id join private.marking_records m on m.id=r.record_id
  join private.script_assignments s on s.id=m.script_assignment_id
  left join private.file_assets f on f.id=m.marked_file_id;
$sql$;

create function public.prepare_marked_script_upload(p_user_id uuid,p_session_id uuid,p_script_id uuid)
returns table(asset_id uuid,object_path text) language plpgsql security definer set search_path=''
as $sql$
declare target uuid; asset uuid := pg_catalog.gen_random_uuid(); path text;
begin
  select r.record_id into target from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
    join private.marking_records m on m.id=r.record_id and m.state in ('DRAFT','RETURNED') for update of m;
  if not found then raise exception 'Marking record unavailable' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  if (select count(*) from private.file_assets f where f.uploaded_by=p_user_id
    and f.bucket='edu-quarantine' and f.created_at>now()-interval '15 minutes')>=3
  then raise exception 'Too many recent upload requests'; end if;
  path:=asset::text||'.pdf';
  insert into private.file_assets(id,bucket,object_path,uploaded_by)
    values(asset,'edu-quarantine',path,p_user_id);
  update private.marking_records set marked_file_id=asset where id=target;
  return query select asset,path;
end;
$sql$;

create function public.complete_marker_paper(
  p_user_id uuid,p_session_id uuid,p_script_id uuid,p_options uuid[],p_entries jsonb,p_feedback text,p_skip_attachment boolean
) returns void language plpgsql security definer set search_path=''
as $sql$
declare target record; item record; earned integer:=0; possible integer:=0; required_items integer; entries integer;
begin
  select r.*, m.marked_file_id into target from private.approved_marker_record(p_user_id,p_session_id,p_script_id) r
    join private.marking_records m on m.id=r.record_id and m.state in ('DRAFT','RETURNED') for update of m;
  if not found then raise exception 'Marking record unavailable' using errcode='42501'; end if;
  if not p_skip_attachment and target.marked_file_id is not null and not exists (
    select 1 from private.file_assets f where f.id=target.marked_file_id and f.bucket='edu-documents' and f.scan_status='CLEAN'
  ) then raise exception 'Marked attachment is awaiting verification'; end if;
  if p_options is null or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 1 and 200
    or length(coalesce(p_feedback,''))>2000 then raise exception 'Invalid marking form'; end if;
  if exists(select 1 from unnest(p_options) selected(id) where not exists(
      select 1 from private.paper_optional_choices c where c.paper_id=target.paper_id and c.item_id=selected.id))
    or exists(select 1 from private.paper_optional_groups g where g.paper_id=target.paper_id and g.required_choices<>(
      select count(*) from private.paper_optional_choices c where c.group_id=g.id and c.item_id=any(p_options)))
  then raise exception 'Select the required optional questions'; end if;
  select count(*) into required_items from private.marking_leaf_items(target.paper_id) i
  where i.root=any(p_options) or not exists(select 1 from private.paper_optional_choices c where c.paper_id=target.paper_id and c.item_id=i.root);
  select count(distinct id) into entries from jsonb_to_recordset(p_entries) as e(id uuid,marks integer,reason text,explanation text);
  if entries<>required_items or entries<>jsonb_array_length(p_entries) then raise exception 'Complete each selected marking item'; end if;
  delete from private.marking_entries where record_id=target.record_id;
  for item in
    select e.*,i.maximum,i.reason_required,i.root from jsonb_to_recordset(p_entries) as e(id uuid,marks integer,reason text,explanation text)
      left join private.marking_leaf_items(target.paper_id) i on e.id=i.id
  loop
    if item.maximum is null or item.marks is null or item.marks not between 0 and item.maximum
      or (item.root<>all(p_options) and exists(select 1 from private.paper_optional_choices c where c.paper_id=target.paper_id and c.item_id=item.root))
      or (item.reason_required and item.marks<item.maximum and (nullif(item.reason,'') is null or item.reason='NOE_NO_ERROR'))
      or (nullif(item.reason,'') is not null and not exists(select 1 from private.reference_options r
        where r.category='mistake_types.mistake_code' and r.code=item.reason))
      or (item.reason like '%OTHER%' and nullif(trim(item.explanation),'') is null)
    then raise exception 'Check the marks and reasons'; end if;
    insert into private.marking_entries(record_id,paper_item_id,marks_hundredths,error_code,explanation)
      values(target.record_id,item.id,item.marks,nullif(item.reason,''),nullif(trim(item.explanation),''));
    earned:=earned+item.marks;
    possible:=possible+item.maximum;
  end loop;
  update private.marking_records set state='SUBMITTED',version=version+1,updated_at=now(),
    earned_hundredths=earned,possible_hundredths=possible,selected_options=p_options,student_feedback=nullif(trim(p_feedback),''),
    marked_file_id=case when p_skip_attachment then null else marked_file_id end where id=target.record_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'MARKING_COMPLETED',p_script_id);
  insert into private.notifications(recipient_id,event_key,event_code)
    select user_id,'marking-completed:'||p_script_id,'MARKING_COMPLETED' from private.batch_staff
    where batch_id=target.batch_id and role_code='teacher' on conflict(recipient_id,event_key) do nothing;
end;
$sql$;

create function public.release_reviewed_paper(p_user_id uuid,p_session_id uuid,p_paper_id uuid)
returns integer language plpgsql security definer set search_path=''
as $sql$
declare target private.weekly_papers%rowtype; released integer;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    then raise exception 'Teacher access required' using errcode='42501'; end if;
  select p.* into target from private.weekly_papers p join private.batch_staff t
    on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and p.late_until<=now() for update of p;
  if not found then raise exception 'The submission window must be closed' using errcode='42501'; end if;
  perform 1 from private.student_paper_assignments where paper_id=target.id for update;
  if exists(select 1 from private.student_paper_assignments a join private.file_assets f on f.assignment_id=a.id
    join storage.objects o on o.bucket_id=f.bucket and o.name=f.object_path
    where a.paper_id=target.id and f.scan_status='PENDING') then raise exception 'Wait for uploaded scripts to be verified'; end if;
  if exists(select 1 from private.student_paper_assignments a join private.result_versions r on r.assignment_id=a.id
    where a.paper_id=target.id and r.released_at is not null) then raise exception 'This paper already has released results'; end if;
  if exists(select 1 from private.student_paper_assignments a
    join private.submission_versions v on v.assignment_id=a.id and v.is_current
    left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    left join private.marking_records m on m.script_assignment_id=s.id and m.state='SUBMITTED' and m.earned_hundredths is not null
    where a.paper_id=target.id and m.id is null) then raise exception 'Wait for every accepted submission to be marked'; end if;

  with inserted as (
    insert into private.result_versions(assignment_id,version,score_hundredths,available_hundredths,feedback,released_at,released_by)
    select a.id,coalesce((select max(r.version) from private.result_versions r where r.assignment_id=a.id),0)+1,
      m.earned_hundredths,m.possible_hundredths,m.student_feedback,now(),p_user_id
    from private.student_paper_assignments a join private.submission_versions v on v.assignment_id=a.id and v.is_current
    join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
    join private.marking_records m on m.script_assignment_id=s.id and m.state='SUBMITTED' and m.earned_hundredths is not null
    where a.paper_id=target.id returning id,assignment_id
  )
  insert into private.notifications(recipient_id,event_key,event_code)
    select e.student_id,'result-released:'||i.id,'RESULT_RELEASED' from inserted i
    join private.student_paper_assignments a on a.id=i.assignment_id join private.enrollments e on e.id=a.enrollment_id;
  get diagnostics released=row_count;
  if released=0 then raise exception 'No results to release'; end if;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id)
    values(p_user_id,target.batch_id,'PAPER_RESULTS_RELEASED',target.id);
  return released;
end;
$sql$;

revoke all on function private.approved_marker_record(uuid,uuid,uuid),private.marking_leaf_items(uuid)
  from public,anon,authenticated;
revoke all on function public.marker_paper_work(uuid,uuid,uuid),public.prepare_marked_script_upload(uuid,uuid,uuid),
  public.complete_marker_paper(uuid,uuid,uuid,uuid[],jsonb,text,boolean),public.release_reviewed_paper(uuid,uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.marker_paper_work(uuid,uuid,uuid),public.prepare_marked_script_upload(uuid,uuid,uuid),
  public.complete_marker_paper(uuid,uuid,uuid,uuid[],jsonb,text,boolean),public.release_reviewed_paper(uuid,uuid,uuid)
  to service_role;
create function public.teacher_paper_review(p_user_id uuid,p_session_id uuid,p_paper_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select jsonb_build_object('title',p.title,'closed',p.late_until<=now(),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'student',u.email,'record',m.id,
      'state',m.state,'earned',m.earned_hundredths,'available',m.possible_hundredths,'feedback',m.student_feedback,
      'markedPdf',f.bucket='edu-documents' and f.scan_status='CLEAN',
      'released',exists(select 1 from private.result_versions r where r.assignment_id=a.id and r.released_at is not null))
      order by u.email,v.id)
      from private.student_paper_assignments a join private.submission_versions v on v.assignment_id=a.id and v.is_current
      join private.enrollments e on e.id=a.enrollment_id join auth.users u on u.id=e.student_id
      left join private.script_assignments s on s.submission_id=v.id and s.ended_at is null
      left join private.marking_records m on m.script_assignment_id=s.id
      left join private.file_assets f on f.id=m.marked_file_id where a.paper_id=p.id),'[]'))
  from private.weekly_papers p join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
  where p.id=p_paper_id and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create function public.teacher_marked_pdf(p_user_id uuid,p_session_id uuid,p_record_id uuid)
returns text language sql stable security definer set search_path=''
as $sql$
  select f.object_path from private.marking_records m join private.file_assets f on f.id=m.marked_file_id
    join private.script_assignments s on s.id=m.script_assignment_id and s.ended_at is null
    join private.submission_versions v on v.id=s.submission_id and v.is_current
    join private.student_paper_assignments a on a.id=v.assignment_id join private.weekly_papers p on p.id=a.paper_id
    join private.batch_staff t on t.batch_id=p.batch_id and t.user_id=p_user_id and t.role_code='teacher'
    where m.id=p_record_id and m.state='SUBMITTED' and f.bucket='edu-documents' and f.scan_status='CLEAN'
      and public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;
revoke all on function public.teacher_paper_review(uuid,uuid,uuid),public.teacher_marked_pdf(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.teacher_paper_review(uuid,uuid,uuid),public.teacher_marked_pdf(uuid,uuid,uuid) to service_role;
commit;
