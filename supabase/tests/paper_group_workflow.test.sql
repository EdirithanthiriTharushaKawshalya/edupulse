begin;
create extension if not exists pgtap with schema extensions;
set local search_path=extensions,public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  teacher uuid:=gen_random_uuid(); student uuid:=gen_random_uuid();
  teacher_session uuid:=gen_random_uuid(); student_session uuid:=gen_random_uuid();
  batch uuid:=gen_random_uuid(); group_id uuid:=gen_random_uuid(); paper uuid:=gen_random_uuid();
  second_group uuid:=gen_random_uuid(); second_paper uuid:=gen_random_uuid();
  extra_paper uuid:=gen_random_uuid(); shared_deadline timestamptz:=now()+interval '3 days';
  closed_group uuid:=gen_random_uuid(); closed_paper uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(teacher),(student);
  insert into private.user_roles values(teacher,'teacher'),(student,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
  values(teacher_session,teacher,'teacher',now()),(student_session,student,'student',null);
  insert into private.batches(id,name,starts_on,ends_on,time_zone,medium,payment_due_day)
  values(batch,'Synthetic tutorial batch',current_date-1,current_date+30,'Asia/Colombo','si',7);
  insert into private.batch_staff values(batch,teacher,'teacher');
  insert into private.enrollments(batch_id,student_id,plan,status)
  values(batch,student,'COMPLIMENTARY','ACTIVE');

  perform public.create_paper_group_with_submission(teacher,teacher_session,batch,group_id,paper,
    'Tutorial 1',now()+interval '1 day','Upload the answers');
  perform public.create_paper_group_with_submission(teacher,teacher_session,batch,second_group,second_paper,
    'Tutorial 2',now()+interval '1 day','');
  if jsonb_array_length(public.paper_lesson_groups_for_actor(student,student_session))<>2
    or jsonb_array_length(public.grouped_paper_work_queue(student,student_session,group_id))<>1
    or not exists(select 1 from private.weekly_papers where id=paper and lesson_group_id=group_id and title='Tutorial 1')
    then raise exception 'Students did not receive separate submission groups'; end if;
  perform public.save_lesson_paper(teacher,teacher_session,group_id,extra_paper,'Extra paper',null,'');
  if (select deadline_at from private.weekly_papers where id=extra_paper) is distinct from
    (select deadline_at from private.weekly_papers where id=paper)
  then raise exception 'New draft did not inherit its group deadline'; end if;

  perform public.set_paper_group_deadline(teacher,teacher_session,group_id,shared_deadline);
  if (select count(*) from private.weekly_papers where lesson_group_id=group_id
      and deadline_at=shared_deadline and late_until=shared_deadline+interval '24 hours')<>2
    or (select deadline_at from private.weekly_papers where id=second_paper) is not distinct from shared_deadline
  then raise exception 'Deadline update failed to affect exactly the selected group'; end if;

  begin
    perform public.save_lesson_paper(teacher,teacher_session,group_id,extra_paper,'Extra paper',shared_deadline+interval '1 day','');
    raise exception 'Individual paper deadline override was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_paper_group_deadline(student,student_session,group_id,shared_deadline);
    raise exception 'A student changed the deadline';
  exception when insufficient_privilege then null;
  end;

  insert into private.paper_lesson_groups(id,batch_id,title,deadline_at)
    values(closed_group,batch,'Historical group',now()-interval '1 day');
  insert into private.weekly_papers(id,batch_id,lesson_group_id,title,release_at,deadline_at,late_until,status)
    values(closed_paper,batch,closed_group,'Historical paper',now()-interval '2 days',now()-interval '1 day',now(),'RELEASED');
  begin
    perform public.set_paper_group_deadline(teacher,teacher_session,closed_group,shared_deadline);
    raise exception 'A past published deadline was changed';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    perform public.assign_paper_group_scripts(teacher,teacher_session,group_id,gen_random_uuid(),array[gen_random_uuid()]);
    raise exception 'Script outside the group was accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.release_paper_group(teacher,teacher_session,group_id);
    raise exception 'Open group was released';
  exception when invalid_parameter_value then null;
  end;
end;
$assert$;
$fixture$, 'Paper groups share one deadline while preserving isolation and past cutoffs');
select * from finish();
rollback;
