begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(1);
select lives_ok($fixture$
do $test$
declare
  teacher uuid:=gen_random_uuid(); marker uuid:=gen_random_uuid(); student uuid:=gen_random_uuid(); absent_student uuid:=gen_random_uuid();
  teacher_session uuid:=gen_random_uuid(); student_session uuid:=gen_random_uuid();
  batch uuid:=gen_random_uuid(); group_id uuid:=gen_random_uuid(); enrollment uuid:=gen_random_uuid(); absent_enrollment uuid:=gen_random_uuid();
  paper uuid; assignment uuid; asset uuid; submission uuid; script uuid;
  pending_script uuid;
  ready_assignments uuid[]:='{}'; absent_assignments uuid[]:='{}'; pending_assignment uuid;
  cutoff timestamptz:=now()-interval '2 days';
begin
  insert into auth.users(id) values(teacher),(marker),(student),(absent_student);
  insert into private.user_roles values(teacher,'teacher'),(marker,'marker'),(student,'student'),(absent_student,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
    values(teacher_session,teacher,'teacher',now()),(student_session,student,'student',null);
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
    values(batch,'Synthetic bulk result batch',current_date-10,current_date+30,'Asia/Colombo','en',7);
  insert into private.batch_staff values(batch,teacher,'teacher'),(batch,marker,'marker');
  insert into private.enrollments(id,batch_id,student_id,plan,status)
    values(enrollment,batch,student,'COMPLIMENTARY','ACTIVE'),(absent_enrollment,batch,absent_student,'COMPLIMENTARY','ACTIVE');
  insert into private.paper_lesson_groups(id,batch_id,title,deadline_at) values(group_id,batch,'Synthetic bulk result group',cutoff);

  for paper in select gen_random_uuid() from generate_series(1,3) loop
    insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status)
      values(paper,batch,group_id,'Synthetic marked paper',cutoff-interval '1 day',cutoff,cutoff+interval '24 hours','RELEASED');
    assignment:=gen_random_uuid();
    asset:=gen_random_uuid();
    submission:=gen_random_uuid();
    script:=gen_random_uuid();
    absent_assignments:=array_append(absent_assignments,gen_random_uuid());
    insert into private.student_paper_assignments(id,paper_id,enrollment_id,status)
      values(assignment,paper,enrollment,'ASSIGNED'),
        (absent_assignments[cardinality(absent_assignments)],paper,absent_enrollment,'ASSIGNED');
    insert into private.file_assets(id,bucket,object_path,uploaded_by,bytes,scan_status,assignment_id)
      values(asset,'edu-documents',asset||'.pdf',student,400,'CLEAN',assignment);
    insert into private.submission_versions(id,assignment_id,file_id,version,eligibility,accepted_at)
      values(submission,assignment,asset,1,'ON_TIME',cutoff-interval '1 hour');
    insert into private.script_assignments(id,submission_id,marker_id,anonymous_code,anonymity_reviewed_at)
      values(script,submission,marker,script::text,now());
    if cardinality(absent_assignments)=3 then
      pending_script:=script;
      pending_assignment:=assignment;
      insert into private.marking_records(script_assignment_id) values(script);
    else
      ready_assignments:=array_append(ready_assignments,assignment);
      insert into private.marking_records(script_assignment_id,state,earned_hundredths,possible_hundredths)
        values(script,'SUBMITTED',400,500);
    end if;
  end loop;

  begin
    perform public.release_paper_group(student,student_session,group_id,'ready');
    raise exception 'Student could release results';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.release_paper_group(teacher,teacher_session,group_id);
    raise exception 'Complete release accepted unfinished marking';
  exception when invalid_parameter_value then null;
  end;
  if exists(select 1 from private.result_versions where assignment_id=any(ready_assignments))
    then raise exception 'Blocked complete release was not atomic'; end if;
  if public.release_paper_group(teacher,teacher_session,group_id,'ready')<>2
    then raise exception 'One bulk operation did not release both ready results'; end if;
  if public.release_paper_group(teacher,teacher_session,group_id,'ready')<>0
    or exists(select 1 from private.result_versions where assignment_id=pending_assignment or assignment_id=any(absent_assignments))
    then raise exception 'Repeat release or incomplete submission produced a result'; end if;

  update private.marking_records set state='SUBMITTED',earned_hundredths=300,possible_hundredths=500
    where script_assignment_id=pending_script;
  if public.release_paper_group(teacher,teacher_session,group_id)<>1
    or (select count(*) from private.notifications where recipient_id=student and event_code='RESULT_RELEASED')<>3
    or exists(select 1 from private.notifications where recipient_id=absent_student and event_code='RESULT_RELEASED')
    then raise exception 'Final release or recipient notifications are incorrect'; end if;
end;
$test$;
$fixture$, 'Bulk group results release together and only reach eligible submissions');
select * from finish();
rollback;
