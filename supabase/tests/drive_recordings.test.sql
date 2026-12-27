begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  student uuid := gen_random_uuid();
  batch uuid;
  monthly uuid := gen_random_uuid();
  enrollment uuid;
  lesson uuid := gen_random_uuid();
  lease uuid := gen_random_uuid();
  recording text := replace(gen_random_uuid()::text, '-', '');
  address text := student::text || '@example.invalid';
  billing date := date_trunc('month', now() at time zone 'Asia/Colombo')::date;
  payload jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at) values (student,address,now());
  insert into auth.users(id,email,email_confirmed_at) values (monthly,monthly::text||'@example.invalid',now());
  insert into private.user_roles values (student,'student'),(monthly,'student');
  insert into private.batches(name,starts_on,ends_on,time_zone,medium,payment_due_day)
  values ('Drive permission fixture',current_date-30,current_date+30,'Asia/Colombo','si',7)
  returning id into batch;
  insert into private.enrollments(batch_id,student_id,plan,status)
  values (batch,student,'COMPLIMENTARY','ACTIVE');
  insert into private.enrollments(batch_id,student_id,plan,status)
  values (batch,monthly,'MONTHLY','ACTIVE') returning id into enrollment;
  insert into private.payment_obligations(enrollment_id,installment,amount_in_cents,due_at,grace_ends_at,satisfied_at)
  values (enrollment,1,250000,billing-interval '1 month',billing-interval '1 month'+interval '5 days',billing-interval '1 month'+interval '1 day'),
    (enrollment,2,250000,now(),now()+interval '5 days',null);
  if not private.can_watch_drive_lesson(monthly,batch,(billing-interval '1 month')::date)
    or private.can_watch_drive_lesson(monthly,batch,billing) then
    raise exception 'Grace access exposed an unpaid recording month';
  end if;
  insert into private.drive_video_lessons(id,batch_id,title,billing_month,file_id)
  values (lesson,batch,'Drive fixture',billing,recording);
  insert into private.drive_recordings(file_id,class_id,source) values (recording,lesson,'lesson');

  update private.drive_recordings set next_sync_at='-infinity' where file_id=recording;
  payload := public.claim_drive_recording(lease);
  if payload is distinct from jsonb_build_object('fileId',recording,'emails',jsonb_build_array(address)) then
    raise exception 'Eligible student was not listed';
  end if;
  perform public.finish_drive_recording(lease,false);

  update private.drive_video_lessons set archived_at=now() where id=lesson;
  update private.drive_recordings set next_sync_at='-infinity' where file_id=recording;
  payload := public.claim_drive_recording(lease);
  if payload is distinct from jsonb_build_object('fileId',recording,'emails','[]'::jsonb) then
    raise exception 'Removed recording was not queued for revocation';
  end if;
  perform public.finish_drive_recording(lease,false);
end;
$assert$;
$fixture$, 'Drive permissions follow monthly lesson entitlements and removed links remain tracked');
select * from finish();
rollback;
