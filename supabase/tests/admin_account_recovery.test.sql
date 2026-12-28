begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(1);
select lives_ok($fixture$
do $test$
declare
  administrator uuid:=gen_random_uuid(); student uuid:=gen_random_uuid();
  admin_session uuid:=gen_random_uuid(); student_session uuid:=gen_random_uuid();
  request_id uuid;
  actor_digest text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  mailbox text:=gen_random_uuid()||'@example.test';
  inbox jsonb;
begin
  insert into auth.users(id) values(administrator),(student);
  insert into private.user_roles values(administrator,'technical_admin'),(student,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
    values(admin_session,administrator,'technical_admin',now()),(student_session,student,'student',null);
  if not public.submit_account_recovery_request(upper(mailbox),'I need help accessing my account.',actor_digest)
    then raise exception 'A valid request was not accepted'; end if;
  if not public.submit_account_recovery_request(mailbox,'Duplicate message',actor_digest)
    then raise exception 'Duplicate requests expose a different public outcome'; end if;
  if (select count(*) from private.account_recovery_requests where email=mailbox)<>1
    then raise exception 'A duplicate recovery request was stored'; end if;

  inbox:=public.list_account_recovery_requests(administrator,admin_session,false,0);
  select (entry->>'id')::uuid into strict request_id from jsonb_array_elements(inbox) entry where entry->>'email'=mailbox;

  begin
    perform public.list_account_recovery_requests(student,student_session,false,0);
    raise exception 'Student read the administrator recovery inbox';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.handle_account_recovery_request(student,student_session,request_id);
    raise exception 'Student could mark a request handled';
  exception when insufficient_privilege then null;
  end;
  if not public.handle_account_recovery_request(administrator,admin_session,request_id)
    then raise exception 'Administrator could not handle a request'; end if;
  if not exists(select 1 from jsonb_array_elements(public.list_account_recovery_requests(administrator,admin_session,true,0)) entry
      where entry->>'id'=request_id::text and entry->>'handled_at' is not null)
    then raise exception 'Handled request was not visible in history'; end if;
  if not exists(select 1 from private.audit_logs where entity_id=request_id and event_code='ACCOUNT_RECOVERY_REQUEST_HANDLED')
    then raise exception 'Handling the request was not audited'; end if;

  for attempt in 1..5 loop
    if not public.submit_account_recovery_request(gen_random_uuid()||'@example.test','Synthetic request',actor_digest)
      then raise exception 'The source budget was exhausted too early'; end if;
  end loop;
  if public.submit_account_recovery_request(gen_random_uuid()||'@example.test','Over budget',actor_digest)
    then raise exception 'The per-source limit was bypassed'; end if;
end;
$test$;
$fixture$, 'Account recovery requests are private, deduplicated, rate limited and handled by administrators');
select * from finish();
rollback;
