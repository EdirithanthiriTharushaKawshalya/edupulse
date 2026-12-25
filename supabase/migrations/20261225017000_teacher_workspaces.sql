create function public.list_teacher_batches(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'startsOn',q.starts_on,
    'endsOn',q.ends_on,'medium',q.medium,'students',q.students,'classes',q.classes) order by q.starts_on desc), '[]')
  from (
    select b.*, (select count(*) from private.enrollments e where e.batch_id=b.id and e.status='ACTIVE') as students,
      coalesce((select jsonb_agg(to_jsonb(c) order by c.starts_at) from (
        select id,title,starts_at from private.zoom_classes z where z.batch_id=b.id
          and z.cancellation_at is null and z.starts_at >= now()
        order by z.starts_at,z.id limit 10
      ) c),'[]') as classes
    from private.batch_staff s join private.batches b on b.id=s.batch_id
    where s.user_id=p_user_id and s.role_code='teacher'
      and public.resolve_application_session(p_session_id,p_user_id)='teacher'
    order by b.starts_on desc,b.id limit 30
  ) q;
$sql$;

create function public.create_teacher_batch(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_name text,p_starts_on date,p_ends_on date,p_medium text,p_due_day integer
) returns uuid language plpgsql security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    then raise exception 'Teacher access required' using errcode='42501'; end if;
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
  values(p_id,trim(p_name),p_starts_on,p_ends_on,'Asia/Colombo',p_medium,p_due_day)
  on conflict(id) do nothing;
  if found then
    insert into private.batch_staff(batch_id,user_id,role_code) values(p_id,p_user_id,'teacher');
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_id,'BATCH_CREATED',p_id);
  elsif not exists(select 1 from private.batch_staff where batch_id=p_id and user_id=p_user_id and role_code='teacher') then
    raise exception 'Batch unavailable' using errcode='42501';
  end if;
  return p_id;
end;
$sql$;

create function public.schedule_teacher_class(
  p_user_id uuid,p_session_id uuid,p_id uuid,p_batch_id uuid,p_title text,p_starts_at timestamptz,p_meeting_url text
) returns uuid language plpgsql security definer set search_path=''
as $sql$
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
    then raise exception 'Batch unavailable' using errcode='42501'; end if;
  if p_starts_at <= now() then raise exception 'Class must be scheduled in the future'; end if;
  insert into private.zoom_classes(id,batch_id,title,starts_at,meeting_url)
    values(p_id,p_batch_id,trim(p_title),p_starts_at,p_meeting_url) on conflict(id) do nothing;
  if found then
    insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'ZOOM_CLASS_SCHEDULED',p_id);
  elsif not exists(select 1 from private.zoom_classes where id=p_id and batch_id=p_batch_id) then
    raise exception 'Class unavailable' using errcode='42501';
  end if;
  return p_id;
end;
$sql$;

revoke all on function public.list_teacher_batches(uuid,uuid),
  public.create_teacher_batch(uuid,uuid,uuid,text,date,date,text,integer),
  public.schedule_teacher_class(uuid,uuid,uuid,uuid,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.list_teacher_batches(uuid,uuid),
  public.create_teacher_batch(uuid,uuid,uuid,text,date,date,text,integer),
  public.schedule_teacher_class(uuid,uuid,uuid,uuid,text,timestamptz,text) to service_role;
