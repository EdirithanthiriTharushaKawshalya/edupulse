begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  admin_id uuid:=gen_random_uuid(); teacher uuid:=gen_random_uuid();
  admin_session uuid:=gen_random_uuid(); teacher_session uuid:=gen_random_uuid();
  incident uuid:=gen_random_uuid(); evidence uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email,email_confirmed_at)
    values(admin_id,admin_id::text||'@example.invalid',now()),(teacher,teacher::text||'@example.invalid',now());
  insert into private.user_roles values(admin_id,'technical_admin'),(teacher,'teacher');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
  values(admin_session,admin_id,'technical_admin',now()),(teacher_session,teacher,'teacher',now());

  begin
    perform public.technical_admin_overview(teacher,teacher_session);
    raise exception 'Teacher saw the technical administration overview';
  exception when insufficient_privilege then null;
  end;
  if public.technical_admin_end_session(admin_id,admin_session,admin_session) then
    raise exception 'Administrator could end their own current session';
  end if;
  if not public.technical_admin_end_session(admin_id,admin_session,teacher_session)
    or public.resolve_application_session(teacher_session,teacher) is not null then
    raise exception 'Revoked session still has access';
  end if;
  if jsonb_array_length(public.technical_admin_audit(admin_id,admin_session,'ADMIN_SESSION_REVOKED',0))<1
    then raise exception 'Session revocation was not audited'; end if;

  perform public.technical_admin_record_evidence(admin_id,admin_session,evidence,'BACKUP','FAILED',now(),'Synthetic backup failure');
  if not exists(select 1 from private.notifications where recipient_id=admin_id and event_key='operational-failure:'||evidence)
    then raise exception 'Backup failure notification was not created'; end if;

  begin
    perform public.technical_admin_announce_maintenance(admin_id,admin_session,gen_random_uuid(),
      'Synthetic scheduled notice','Too little notice',now()+interval '24 hours',now()+interval '25 hours',false);
    raise exception 'Maintenance without enough notice was accepted';
  exception when invalid_parameter_value then null;
  end;

  perform public.technical_admin_record_incident(admin_id,admin_session,incident,'Synthetic incident','HIGH','Synthetic report');
  perform public.technical_admin_update_incident(admin_id,admin_session,gen_random_uuid(),incident,'Synthetic resolution',true);
  if not exists(select 1 from private.support_incidents where id=incident and first_response_at is not null and resolved_at is not null)
    then raise exception 'Incident response and resolution were not recorded'; end if;
end;
$assert$;
$fixture$, 'Technical administration is role-scoped and records session revocation, backup failures, and incident resolution');
select * from finish();
rollback;
