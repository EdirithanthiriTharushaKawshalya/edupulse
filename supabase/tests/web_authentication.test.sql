begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  teacher_id uuid := gen_random_uuid();
  account_session uuid := gen_random_uuid();
  wrong_session uuid := gen_random_uuid();
  new_digest text := repeat('a',64);
  batch_id uuid := gen_random_uuid();
  class_id uuid := gen_random_uuid();
begin
  insert into auth.users(id) values(teacher_id);
  insert into private.user_roles values(teacher_id,'teacher');
  insert into private.account_setup(user_id,temporary_expires_at) values(teacher_id,now()+interval '7 days');
  if public.web_account_state(teacher_id)->>'role' <> 'teacher'
    or public.web_account_state(teacher_id)->>'setupRequired' <> 'true' then raise exception 'Account setup missing'; end if;
  if public.issue_privileged_login_code(teacher_id,account_session,new_digest) then raise exception 'Unactivated account received code'; end if;
  if not public.record_initial_password_change(teacher_id) then raise exception 'Setup completion failed'; end if;
  if not public.issue_privileged_login_code(teacher_id,account_session,new_digest) then raise exception 'OTP challenge failed'; end if;
  if public.verify_privileged_login_code(teacher_id,wrong_session,new_digest) <> 'INVALID' then raise exception 'Code crossed sessions'; end if;
  if public.verify_privileged_login_code(teacher_id,account_session,repeat('b',64)) <> 'INVALID' then raise exception 'Bad code accepted'; end if;
  if public.resolve_application_session(account_session,teacher_id) is not null then raise exception 'Session admitted without verification'; end if;
  if public.verify_privileged_login_code(teacher_id,account_session,new_digest) <> 'ADMITTED' then raise exception 'Correct code denied'; end if;
  if public.verify_privileged_login_code(teacher_id,account_session,new_digest) <> 'INVALID' then raise exception 'Code was reusable'; end if;
  if public.web_dashboard(teacher_id,account_session)->>'role' <> 'teacher' then raise exception 'Dashboard role mismatch'; end if;
  if public.create_teacher_batch(teacher_id,account_session,batch_id,'SQL fixture',current_date,current_date+100,'si',7) <> batch_id
    then raise exception 'Authorized batch creation failed'; end if;
  if public.schedule_teacher_class(teacher_id,account_session,class_id,batch_id,'Algebra',now()+interval '1 day','https://zoom.us/j/1234') <> class_id
    then raise exception 'Authorized class scheduling failed'; end if;
  if jsonb_array_length(public.list_teacher_batches(teacher_id,account_session)) <> 1 then raise exception 'Batch list failed'; end if;
  perform public.revoke_web_session(teacher_id,account_session);
  if public.web_dashboard(teacher_id,account_session) is not null then raise exception 'Revoked session retained dashboard access'; end if;
end;
$assert$;
$fixture$, 'first-login gate, email-code verification, session binding, replay denial, scoped dashboard, batch and class tools, and revocation');
select * from finish();
rollback;
