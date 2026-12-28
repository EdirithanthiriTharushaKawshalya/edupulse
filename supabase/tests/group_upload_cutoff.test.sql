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
  paper uuid:=gen_random_uuid(); assignment uuid:=gen_random_uuid();
  legacy_paper uuid:=gen_random_uuid(); legacy_assignment uuid:=gen_random_uuid();
  upload_path text; legacy_path text;
  closed timestamptz:=now()-interval '1 minute';
begin
  insert into auth.users(id) values(teacher),(student);
  insert into private.user_roles values(teacher,'teacher'),(student,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
    values(teacher_session,teacher,'teacher',now()),(student_session,student,'student',null);
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
    values(batch,'Synthetic upload cutoff batch',current_date-1,current_date+10,'Asia/Colombo','en',7);
  insert into private.batch_staff values(batch,teacher,'teacher');
  insert into private.enrollments(id,batch_id,student_id,plan,status)
    values(enrollment,batch,student,'COMPLIMENTARY','ACTIVE');
  insert into private.paper_lesson_groups(id,batch_id,title,deadline_at)
    values(lesson,batch,'Synthetic cutoff group',now()+interval '1 hour');
  insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status)
    values(paper,batch,lesson,'Grouped paper',now()-interval '1 hour',now()+interval '1 hour',now()+interval '25 hours','RELEASED'),
      (legacy_paper,batch,null,'Ungrouped paper',now()-interval '1 hour',closed,closed+interval '24 hours','RELEASED');
  insert into private.student_paper_assignments(id,paper_id,enrollment_id,status)
    values(assignment,paper,enrollment,'ASSIGNED'),(legacy_assignment,legacy_paper,enrollment,'ASSIGNED');

  select object_path into strict upload_path from public.prepare_submission_upload(student,student_session,assignment);
  if public.teacher_lesson_release_queue(teacher,teacher_session,lesson)->0->>'closed'<>'false'
    then raise exception 'Group was shown as closed before its deadline'; end if;

  -- Move the fixture clock across the cutoff while its previous signed target still exists.
  update private.paper_lesson_groups set deadline_at=closed where id=lesson;
  update private.weekly_papers set deadline_at=closed,late_until=closed+interval '24 hours' where id=paper;

  if public.student_paper_upload_states(student,student_session)->>assignment::text<>'WINDOW_CLOSED'
    or public.student_paper_upload_states(student,student_session)->>legacy_assignment::text<>'OPEN'
    then raise exception 'Upload state did not distinguish the group cutoff from the legacy late window'; end if;
  if exists(select 1 from jsonb_array_elements(public.student_overview(student,student_session,batch)->'papers') entry
    where entry->>'assignmentId'=assignment::text)
    then raise exception 'Dashboard still offers the expired group upload'; end if;
  if public.grouped_paper_work_queue(student,student_session,lesson)->0->>'can_submit'<>'false'
    then raise exception 'The paper workspace still offers the expired group upload'; end if;
  begin
    perform public.prepare_submission_upload(student,student_session,assignment);
    raise exception 'Expired group issued a fresh upload target';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects(bucket_id,name,metadata)
      values('edu-quarantine',upload_path,'{"size":400}');
    raise exception 'Expired group stored a PDF using its earlier upload target';
  exception when raise_exception then
    if sqlerrm<>'The submission deadline has passed' then raise; end if;
  end;
  if public.teacher_lesson_release_queue(teacher,teacher_session,lesson)->0->>'closed'<>'true'
    or public.release_teacher_results(teacher,teacher_session,paper,'complete')->>'status'<>'NOTHING_READY'
    then raise exception 'Group results are still waiting for a late window'; end if;

  select object_path into strict legacy_path from public.prepare_submission_upload(student,student_session,legacy_assignment);
  insert into storage.objects(bucket_id,name,metadata) values('edu-quarantine',legacy_path,'{"size":400}');
end;
$test$;
$fixture$, 'Group deadline closes new and previously signed uploads while keeping ungrouped late uploads available');
select * from finish();
rollback;
