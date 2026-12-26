begin;
create table private.direct_messages (
  id uuid primary key,
  batch_id uuid not null references private.batches(id),
  teacher_id uuid not null references auth.users(id),
  participant_id uuid not null references auth.users(id),
  sender_id uuid not null references auth.users(id),
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (teacher_id<>participant_id and sender_id in (teacher_id,participant_id))
);
create index direct_message_thread on private.direct_messages(batch_id,teacher_id,participant_id,created_at desc,id);
alter table private.direct_messages enable row level security;
revoke all on private.direct_messages from public,anon,authenticated;

create table private.teacher_announcements (
  id uuid primary key,
  batch_id uuid not null references private.batches(id),
  teacher_id uuid not null references auth.users(id),
  student_id uuid references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null check (length(trim(body)) between 1 and 2000),
  recipient_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index teacher_announcements_sent on private.teacher_announcements(teacher_id,created_at desc,id);
alter table private.teacher_announcements enable row level security;
revoke all on private.teacher_announcements from public,anon,authenticated;
alter table private.notifications add column announcement_id uuid references private.teacher_announcements(id);

create function private.message_relationships(p_user_id uuid,p_role text)
returns table(batch_id uuid,teacher_id uuid,participant_id uuid,participant_role text)
language sql stable set search_path = ''
as $sql$
  select t.batch_id,t.user_id,e.student_id,'student'::text
  from private.batch_staff t join private.enrollments e on e.batch_id=t.batch_id and e.status='ACTIVE'
  where t.role_code='teacher' and (
    (p_role='teacher' and t.user_id=p_user_id) or (p_role='student' and e.student_id=p_user_id)
  )
  union all
  select t.batch_id,t.user_id,m.user_id,'marker'::text
  from private.batch_staff t join private.batch_staff m on m.batch_id=t.batch_id and m.role_code='marker'
  where t.role_code='teacher' and (
    (p_role='teacher' and t.user_id=p_user_id) or (p_role='marker' and m.user_id=p_user_id)
  );
$sql$;
revoke all on function private.message_relationships(uuid,text) from public,anon,authenticated;

create function public.message_contacts(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(jsonb_build_object('batchId',b.id,'batch',b.name,'contactId',u.id,
    'contact',coalesce(u.email,'EduPulse account'),'role',case when r.teacher_id=p_user_id then r.participant_role else 'teacher' end)
    order by b.name,u.email,u.id),'[]')
  from private.message_relationships(p_user_id,public.resolve_application_session(p_session_id,p_user_id)) r
  join private.batches b on b.id=r.batch_id
  join auth.users u on u.id=case when r.teacher_id=p_user_id then r.participant_id else r.teacher_id end;
$sql$;

create function public.read_direct_messages(p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_contact uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce((select jsonb_agg(to_jsonb(item) order by item."createdAt",item.id) from (
    select m.id,m.body,m.created_at as "createdAt",m.sender_id=p_user_id as "mine"
    from private.direct_messages m
    where m.batch_id=r.batch_id and m.teacher_id=r.teacher_id and m.participant_id=r.participant_id
    order by m.created_at desc,m.id desc limit 80
  ) item),'[]')
  from private.message_relationships(p_user_id,public.resolve_application_session(p_session_id,p_user_id)) r
  where r.batch_id=p_batch_id and p_contact=case when r.teacher_id=p_user_id then r.participant_id else r.teacher_id end;
$sql$;

create function public.send_direct_message(
  p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_contact uuid,p_id uuid,p_body text
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare participant record;
begin
  select * into participant
  from private.message_relationships(p_user_id,public.resolve_application_session(p_session_id,p_user_id)) r
  where r.batch_id=p_batch_id and p_contact=case when r.teacher_id=p_user_id then r.participant_id else r.teacher_id end;
  if not found then raise exception 'Conversation unavailable' using errcode='42501'; end if;

  insert into private.direct_messages(id,batch_id,teacher_id,participant_id,sender_id,body)
    values(p_id,p_batch_id,participant.teacher_id,participant.participant_id,p_user_id,trim(p_body))
    on conflict (id) do nothing;
  if found then
    insert into private.notifications(recipient_id,event_key,event_code) values(p_contact,'message:'||p_id,'DIRECT_MESSAGE');
  end if;
end;
$sql$;

create function public.teacher_announcement_workspace(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select jsonb_build_object(
    'batches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,
      'students',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'email',u.email) order by u.email,u.id)
        from private.enrollments e join auth.users u on u.id=e.student_id where e.batch_id=b.id and e.status='ACTIVE'),'[]'))
      order by b.name,b.id) from private.batch_staff s join private.batches b on b.id=s.batch_id
      where s.user_id=p_user_id and s.role_code='teacher'),'[]'),
    'sent',coalesce((select jsonb_agg(to_jsonb(a) order by a."createdAt" desc,a.id) from (
      select a.id,a.title,a.body,b.name as batch,u.email as student,a.recipient_count as recipients,a.created_at as "createdAt"
      from private.teacher_announcements a join private.batches b on b.id=a.batch_id
      join private.batch_staff s on s.batch_id=b.id and s.user_id=p_user_id and s.role_code='teacher'
      left join auth.users u on u.id=a.student_id
      where a.teacher_id=p_user_id order by a.created_at desc,a.id limit 50
    ) a),'[]')
  ) where public.resolve_application_session(p_session_id,p_user_id)='teacher';
$sql$;

create function public.send_teacher_announcement(
  p_user_id uuid,p_session_id uuid,p_batch_id uuid,p_student_id uuid,p_id uuid,p_title text,p_body text
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare sent_count integer;
begin
  if public.resolve_application_session(p_session_id,p_user_id) is distinct from 'teacher'
    or not exists(select 1 from private.batch_staff where batch_id=p_batch_id and user_id=p_user_id and role_code='teacher')
  then raise exception 'Batch unavailable' using errcode='42501'; end if;
  insert into private.teacher_announcements(id,batch_id,teacher_id,student_id,title,body)
    values(p_id,p_batch_id,p_user_id,p_student_id,trim(p_title),trim(p_body)) on conflict(id) do nothing;
  if not found then return; end if;

  insert into private.notifications(recipient_id,event_key,event_code,announcement_id)
    select student_id,'announcement:'||p_id,'TEACHER_ANNOUNCEMENT',p_id
    from private.enrollments where batch_id=p_batch_id and status='ACTIVE'
      and (p_student_id is null or student_id=p_student_id);
  get diagnostics sent_count = row_count;
  if sent_count=0 then raise exception 'No eligible recipients'; end if;
  update private.teacher_announcements set recipient_count=sent_count where id=p_id;
  insert into private.audit_logs(actor_id,batch_id,event_code,entity_id) values(p_user_id,p_batch_id,'TEACHER_ANNOUNCEMENT_SENT',p_id);
end;
$sql$;

create or replace function public.web_notifications(p_user_id uuid,p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $sql$
  select coalesce(jsonb_agg(to_jsonb(item) order by item."createdAt" desc,item.id),'[]')
  from (
    select n.id,n.event_code as code,n.created_at as "createdAt",n.read_at as "readAt",a.title,a.body
    from private.notifications n left join private.teacher_announcements a on a.id=n.announcement_id
    where n.recipient_id=p_user_id and public.resolve_application_session(p_session_id,p_user_id) is not null
    order by n.created_at desc,n.id limit 50
  ) item;
$sql$;

revoke all on function public.message_contacts(uuid,uuid), public.read_direct_messages(uuid,uuid,uuid,uuid),
  public.send_direct_message(uuid,uuid,uuid,uuid,uuid,text), public.teacher_announcement_workspace(uuid,uuid),
  public.send_teacher_announcement(uuid,uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.message_contacts(uuid,uuid), public.read_direct_messages(uuid,uuid,uuid,uuid),
  public.send_direct_message(uuid,uuid,uuid,uuid,uuid,text), public.teacher_announcement_workspace(uuid,uuid),
  public.send_teacher_announcement(uuid,uuid,uuid,uuid,uuid,text,text) to service_role;
commit;
