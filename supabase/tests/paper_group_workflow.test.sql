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
$fixture$, 'Creating multiple groups produces distinct submissions and open groups cannot release marks');
select * from finish();
rollback;
