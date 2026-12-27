begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  teacher uuid := gen_random_uuid();
  other_teacher uuid := gen_random_uuid();
  administrator uuid := gen_random_uuid();
  teacher_session uuid := gen_random_uuid();
  other_session uuid := gen_random_uuid();
  admin_session uuid := gen_random_uuid();
  old_batch uuid := gen_random_uuid();
  new_batch uuid := gen_random_uuid();
  request_id uuid;
  unused_batch uuid := gen_random_uuid();
  today date := (now() at time zone 'Asia/Colombo')::date;
begin
  insert into auth.users(id) values(teacher),(other_teacher),(administrator);
  insert into private.user_roles values(teacher,'teacher'),(other_teacher,'teacher'),(administrator,'technical_admin');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
  values(teacher_session,teacher,'teacher',now()),(other_session,other_teacher,'teacher',now()),
    (admin_session,administrator,'technical_admin',now());
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
  values(old_batch,'Synthetic old batch',today-90,today-2,'Asia/Colombo','si',7),
    (new_batch,'Synthetic new batch',today-1,today+30,'Asia/Colombo','si',7);
  insert into private.batch_staff values(old_batch,teacher,'teacher'),(new_batch,teacher,'teacher');
  perform public.create_teacher_batch(teacher,teacher_session,unused_batch,'Accidental batch',today,today+30,'si',7);
  begin
    perform public.delete_unused_batch(other_teacher,other_session,unused_batch,'Accidental batch');
    raise exception 'Unassigned teacher deleted a batch';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_unused_batch(teacher,teacher_session,unused_batch,'Wrong name');
    raise exception 'Incorrect batch name was accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into private.course_weeks(batch_id,week_number,starts_at,ends_at)
    values(unused_batch,1,now(),now()+interval '7 days');
  begin
    perform public.delete_unused_batch(teacher,teacher_session,unused_batch,'Accidental batch');
    raise exception 'Batch with linked records was deleted';
  exception when invalid_parameter_value then null;
  end;
  delete from private.course_weeks where batch_id=unused_batch;
  perform public.delete_unused_batch(teacher,teacher_session,unused_batch,'Accidental batch');
  if exists(select 1 from private.batches where id=unused_batch)
    or exists(select 1 from private.batch_staff where batch_id=unused_batch)
    or exists(select 1 from private.audit_logs where batch_id=unused_batch)
    then raise exception 'Unused batch setup was not fully removed'; end if;

  begin
    perform public.request_batch_deletion(teacher,teacher_session,old_batch,'Synthetic old batch');
    raise exception 'Deleted without export';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_batch_export(other_teacher,other_session,old_batch);
    raise exception 'Unassigned teacher recorded an export';
  exception when insufficient_privilege then null;
  end;
  perform public.record_batch_export(teacher,teacher_session,old_batch);
  perform public.request_batch_deletion(teacher,teacher_session,old_batch,'Synthetic old batch');
  perform public.request_batch_deletion(teacher,teacher_session,old_batch,'Synthetic old batch');
  select id into strict request_id from private.batch_deletion_requests where batch_id=old_batch;
  begin
    perform public.approve_batch_deletion(teacher,teacher_session,request_id);
    raise exception 'Teacher approved their own request';
  exception when insufficient_privilege then null;
  end;
  perform public.approve_batch_deletion(administrator,admin_session,request_id);
  if not exists(select 1 from private.batch_deletion_requests where id=request_id and approved_by=administrator and deleted_at is null)
    or not exists(select 1 from private.batches where id=old_batch)
    then raise exception 'Approval must be recorded without deleting the batch'; end if;
end;
$assert$;
$fixture$, 'Unused batches can be removed by their creator and completed batch requests require export and administrator approval');
select * from finish();
rollback;
