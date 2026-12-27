begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
  teacher uuid := gen_random_uuid();
  other_teacher uuid := gen_random_uuid();
  marker uuid := gen_random_uuid();
  other_marker uuid := gen_random_uuid();
  teacher_session uuid := gen_random_uuid();
  other_teacher_session uuid := gen_random_uuid();
  marker_session uuid := gen_random_uuid();
  other_marker_session uuid := gen_random_uuid();
  batch uuid;
  eligible uuid := gen_random_uuid();
  unpaid uuid := gen_random_uuid();
  eligible_session uuid := gen_random_uuid();
  unpaid_session uuid := gen_random_uuid();
  finished uuid := gen_random_uuid();
  session_id uuid := gen_random_uuid();
begin
  insert into auth.users(id) values(teacher),(other_teacher),(marker),(other_marker),(eligible),(unpaid);
  insert into private.user_roles values(teacher,'teacher'),(other_teacher,'teacher'),(marker,'marker'),(other_marker,'marker'),(eligible,'student'),(unpaid,'student');
  insert into private.user_sessions(id,user_id,role_code,privileged_verified_at)
  values(teacher_session,teacher,'teacher',now()),(other_teacher_session,other_teacher,'teacher',now()),
    (marker_session,marker,'marker',now()),(other_marker_session,other_marker,'marker',now()),
    (eligible_session,eligible,'student',null),(unpaid_session,unpaid,'student',null);
  insert into private.batches(name,starts_on,ends_on,time_zone,medium,payment_due_day,grade)
  values('Synthetic Grade 10',current_date,current_date+30,'Asia/Colombo','si',7,10) returning id into batch;
  insert into private.batch_staff values(batch,teacher,'teacher'),(batch,marker,'marker');

  perform public.record_marker_payment(teacher,teacher_session,marker,date_trunc('month',current_date)::date,current_date,500000);
  if jsonb_array_length(public.marker_payment_workspace(marker,marker_session)->'payments')<>1
    or jsonb_array_length(public.marker_payment_workspace(other_marker,other_marker_session)->'payments')<>0
    or jsonb_array_length(public.marker_payment_workspace(other_teacher,other_teacher_session)->'payments')<>0
    then raise exception 'Salary visibility is incorrect'; end if;

  begin
    perform public.record_marker_payment(other_teacher,other_teacher_session,marker,date_trunc('month',current_date)::date,current_date,100000);
    raise exception 'Unassigned teacher recorded a salary';
  exception when insufficient_privilege then null;
  end;

  insert into private.enrollments(batch_id,student_id,plan,status)
  values (batch,eligible,'COMPLIMENTARY','ACTIVE'),(batch,unpaid,'MONTHLY','ACTIVE');
  insert into private.zoom_classes(id,batch_id,title,starts_at,meeting_url)
  values(finished,batch,'Completed fixture',now()-interval '3 hours','https://zoom.us/j/123456');
  perform public.save_zoom_recording(teacher,teacher_session,finished,'https://zoom.us/rec/share/synthetic',null,null,null);
  if jsonb_array_length(public.zoom_recording_library(eligible,eligible_session,'',0,false,batch,finished))<>1
    or jsonb_array_length(public.zoom_recording_library(unpaid,unpaid_session,'',0,false,batch,finished))<>0
    or exists(select 1 from private.notifications where recipient_id=unpaid and event_key='zoom-recording:'||finished)
    then raise exception 'Zoom recording access or notifications are incorrect'; end if;

  perform public.add_zoom_session(teacher,teacher_session,session_id,batch,'Synthetic meeting',now(),'https://zoom.us/j/123456');
  if not exists(select 1 from private.zoom_classes where id=session_id and meeting_url='https://zoom.us/j/123456')
    then raise exception 'Instant session was not saved'; end if;
  if public.teacher_upcoming_zoom_session(teacher,teacher_session,batch,session_id)->>'state' is distinct from 'LIVE'
    or public.teacher_upcoming_zoom_session(other_teacher,other_teacher_session,batch,session_id) is not null
    then raise exception 'Upcoming lookup must return only the requested session for its assigned teacher'; end if;
  perform public.add_zoom_session(teacher,teacher_session,session_id,batch,'Synthetic meeting',now(),'https://zoom.us/j/123456');
  begin
    perform public.add_zoom_session(teacher,teacher_session,session_id,batch,'Another meeting',now(),'https://zoom.us/j/123456');
    raise exception 'A conflicting schedule reused a request identifier';
  exception when unique_violation then null;
  end;
  perform public.save_monthly_class_resource(teacher,teacher_session,session_id,true,null,null,null,null,null);
  if not exists(select 1 from private.zoom_classes where id=session_id and cancellation_at is not null)
    then raise exception 'Active session was not cancelled'; end if;
  if public.teacher_upcoming_zoom_session(teacher,teacher_session,batch,session_id) is not null
    then raise exception 'Cancelled session was still upcoming'; end if;
end;
$assert$;
$fixture$, 'Marker salaries are private and assigned teachers can schedule and cancel an instant Zoom session');
select * from finish();
rollback;
