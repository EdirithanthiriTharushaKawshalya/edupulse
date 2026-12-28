begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(1);
select lives_ok($fixture$
do $test$
declare
  teacher uuid:=gen_random_uuid(); student uuid:=gen_random_uuid();
  teacher_session uuid:=gen_random_uuid(); student_session uuid:=gen_random_uuid();
  batch uuid:=gen_random_uuid(); enrollment uuid:=gen_random_uuid(); lesson uuid:=gen_random_uuid();
  paper uuid:=gen_random_uuid(); rejected_paper uuid:=gen_random_uuid();
  assignment uuid:=gen_random_uuid(); rejected_assignment uuid:=gen_random_uuid();
  first_asset uuid; first_path text; retry_asset uuid;
  duplicate_asset uuid:=gen_random_uuid(); rejected_asset uuid; rejected_path text;
  response jsonb;
begin
  insert into auth.users(id) values(teacher),(student);
  insert into private.user_roles values(teacher,'teacher'),(student,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
    values(teacher_session,teacher,'teacher',now()),(student_session,student,'student',null);
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
    values(batch,'Synthetic final submission batch',current_date-1,current_date+10,'Asia/Colombo','en',7);
  insert into private.batch_staff values(batch,teacher,'teacher');
  insert into private.enrollments(id,batch_id,student_id,plan,status) values(enrollment,batch,student,'COMPLIMENTARY','ACTIVE');
  insert into private.paper_lesson_groups(id,batch_id,title,deadline_at) values(lesson,batch,'Synthetic group',now()+interval '1 day');
  insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status)
    values(paper,batch,lesson,'First grouped paper',now()-interval '1 hour',now()+interval '1 day',now()+interval '2 days','RELEASED'),
      (rejected_paper,batch,lesson,'Second grouped paper',now()-interval '1 hour',now()+interval '1 day',now()+interval '2 days','RELEASED');
  insert into private.student_paper_assignments(id,paper_id,enrollment_id,status)
    values(assignment,paper,enrollment,'ASSIGNED'),(rejected_assignment,rejected_paper,enrollment,'ASSIGNED');

  select asset_id,object_path into strict first_asset,first_path
    from public.prepare_submission_upload(student,student_session,assignment);
  select asset_id into strict retry_asset from public.prepare_submission_upload(student,student_session,assignment);
  if first_asset<>retry_asset or public.student_paper_upload_states(student,student_session)->>assignment::text<>'OPEN'
    then raise exception 'An interrupted upload could not reuse its original target'; end if;
  insert into storage.objects(bucket_id,name,metadata,created_at)
    values('edu-quarantine',first_path,'{"size":400}',now()-interval '2 minutes');

  if public.student_paper_upload_states(student,student_session)->>assignment::text<>'PENDING_VERIFICATION'
    then raise exception 'Stored upload did not lock while awaiting verification'; end if;
  response:=public.student_overview(student,student_session,batch);
  if not exists(select 1 from jsonb_array_elements(response->'papers') entry
    where entry->>'assignmentId'=assignment::text and entry->>'groupSubmissionState'='PENDING_VERIFICATION')
    then raise exception 'Dashboard did not expose the pending final upload'; end if;
  begin
    perform public.prepare_submission_upload(student,student_session,assignment);
    raise exception 'Second upload was authorized before verification';
  exception when object_not_in_prerequisite_state then null;
  end;

  -- Simulate a second signed target issued before finalization was enabled.
  insert into private.file_assets(id,bucket,object_path,uploaded_by,assignment_id)
    values(duplicate_asset,'edu-quarantine',duplicate_asset||'.pdf',student,assignment);
  insert into storage.objects(bucket_id,name,metadata,created_at)
    values('edu-quarantine',duplicate_asset||'.pdf','{"size":400}',now()-interval '1 minute');
  if public.finish_teacher_pdf_scan(teacher,teacher_session,duplicate_asset,400,true)<>'GROUP_UPLOAD_FINALIZED'
    then raise exception 'Later legacy upload was not rejected'; end if;
  insert into storage.objects(bucket_id,name,metadata) values('edu-documents',first_path,'{"size":400}');
  if public.finish_teacher_pdf_scan(teacher,teacher_session,first_asset,400,true)<>'ACCEPTED'
    then raise exception 'The original PDF was not verified'; end if;
  if public.student_paper_upload_states(student,student_session)->>assignment::text<>'FINALIZED'
    then raise exception 'The original verified PDF did not finalize'; end if;
  begin
    perform public.prepare_submission_upload(student,student_session,assignment);
    raise exception 'Second upload was authorized after verification';
  exception when object_not_in_prerequisite_state then null;
  end;

  select asset_id,object_path into strict rejected_asset,rejected_path
    from public.prepare_submission_upload(student,student_session,rejected_assignment);
  insert into storage.objects(bucket_id,name,metadata)
    values('edu-quarantine',rejected_path,'{"size":400}');
  if public.finish_teacher_pdf_scan(teacher,teacher_session,rejected_asset,400,false)<>'REJECTED'
    then raise exception 'The unsafe PDF was not rejected'; end if;
  if public.student_paper_upload_states(student,student_session)->>rejected_assignment::text<>'REJECTED_FINAL'
    then raise exception 'Rejected grouped PDF did not remain final'; end if;
  begin
    perform public.prepare_submission_upload(student,student_session,rejected_assignment);
    raise exception 'Second upload was authorized when the first file failed verification';
  exception when object_not_in_prerequisite_state then null;
  end;
end;
$test$;
$fixture$, 'Group upload retries reuse one target and the first stored PDF is final');
select * from finish();
rollback;
