begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
select lives_ok($fixture$
do $assert$
declare
 t uuid := gen_random_uuid(); x uuid := gen_random_uuid(); s uuid := gen_random_uuid();
 b uuid; e uuid; o uuid; p uuid; r uuid := gen_random_uuid();
 student_session uuid := gen_random_uuid(); next_device uuid := gen_random_uuid(); marker_session uuid := gen_random_uuid();
 marker uuid := gen_random_uuid(); paper_id uuid; assignment_id uuid; signed_asset uuid;
 document_id uuid; submission_id uuid; script_id uuid; marking_id uuid; item_id uuid; payload jsonb; package_id uuid; version_id uuid; package_assignment_id uuid; mcq_id uuid; question_id uuid; option_id uuid;
begin
 insert into auth.users (id) values (t),(x),(s);
 insert into private.user_roles values (t,'teacher'),(x,'teacher'),(s,'student');
 insert into private.batches(name,starts_on,ends_on,time_zone,medium,payment_due_day)
 values ('Synthetic','2026-01-01','2026-12-31','Asia/Colombo','si',7) returning id into b;
 insert into private.batch_staff values (b,t,'teacher');
 insert into private.enrollments(batch_id,student_id,plan,status) values(b,s,'MONTHLY','ACTIVE') returning id into e;
 insert into private.payment_obligations(enrollment_id,installment,amount_in_cents,due_at,grace_ends_at)
 values(e,1,250000,now()-interval '7 days',now()-interval '2 days') returning id into o;
 if private.has_paid_access(e,now()) then raise exception 'Unpaid access was granted'; end if;
 begin
  perform public.confirm_manual_payment(x,o,r,250000,current_date);
  raise exception 'Unaffiliated teacher was authorized';
 exception when insufficient_privilege then null;
 end;
 p := public.confirm_manual_payment(t,o,r,250000,current_date);
 if public.confirm_manual_payment(t,o,r,250000,current_date) <> p
 or (select count(*) from private.payment_records where obligation_id=o) <> 1 or (select count(*) from private.audit_logs where entity_id=p) <> 1
 or not private.has_paid_access(e,now()) then raise exception 'Manual settlement contract failed'; end if;
 insert into private.zoom_classes(batch_id,title,starts_at,meeting_url)
 values (b,'Synthetic class',now()+interval '45 minutes','https://zoom.us/j/1234');
 perform private.enqueue_zoom_reminders(now());
 perform private.enqueue_zoom_reminders(now());
 if (select count(*) from private.notifications where recipient_id=s and event_code='ZOOM_REMINDER_1H') <> 1 then
 raise exception 'Reminder replay failed'; end if;

 insert into private.user_sessions(id,user_id,role_code) values (student_session,s,'student');
 insert into private.weekly_papers(batch_id,title,release_at,deadline_at,late_until,status)
 values (b,'Synthetic paper',now()-interval '2 hours',now()+interval '1 hour',now()+interval '25 hours','RELEASED')
 returning id into paper_id;
 insert into private.student_paper_assignments(paper_id,enrollment_id,status)
 values (paper_id,e,'ASSIGNED') returning id into assignment_id;
 payload := public.student_overview(s,student_session,b);
 if payload->>'access' <> 'ACTIVE' or jsonb_array_length(payload->'papers') <> 1 then raise exception 'Student overview failed'; end if;
 insert into private.result_versions(assignment_id,version,score_hundredths,available_hundredths)
 values (assignment_id,1,800,1000);
 if jsonb_array_length(public.student_overview(s,student_session,b)->'releasedResults') <> 0 then raise exception 'Draft result leaked'; end if;
 select asset_id into signed_asset from public.prepare_submission_upload(s,student_session,assignment_id);
 if not exists(select 1 from private.file_assets where id = signed_asset and bucket = 'edu-quarantine' and scan_status = 'PENDING') then
 raise exception 'The intent did not quarantine the document'; end if;
 begin
  insert into private.submission_versions(assignment_id,file_id,version,eligibility) values (assignment_id,signed_asset,1,'ON_TIME');
  raise exception 'An unscanned PDF was accepted';
 exception when raise_exception then
  if sqlerrm <> 'Verified document and student assignment are required' then raise; end if;
 end;
 insert into private.file_assets(bucket,object_path,uploaded_by,bytes,scan_status,assignment_id)
 values('edu-documents',gen_random_uuid()::text || '.pdf',s,1000,'CLEAN',assignment_id) returning id into document_id;
 insert into private.submission_versions(assignment_id,file_id,version,eligibility) values (assignment_id,document_id,1,'ON_TIME') returning id into submission_id;
 insert into auth.users(id) values(marker);
 insert into private.user_roles values(marker,'marker');
 insert into private.batch_staff values(b,marker,'marker');
 insert into private.user_sessions(id,user_id,role_code,privileged_verified_at) values (marker_session,marker,'marker',now());
 insert into private.script_assignments(submission_id,marker_id,anonymous_code) values(submission_id,marker,gen_random_uuid()::text) returning id into script_id;
 insert into private.marking_records(script_assignment_id) values(script_id) returning id into marking_id;
 insert into private.paper_items(paper_id,item_type,label,display_order,maximum_hundredths)
 values(paper_id,'QUESTION','1',1,1000) returning id into item_id;
 if public.autosave_marking(marker,marker_session,marking_id,0,jsonb_build_array(jsonb_build_object('item_id',item_id,'marks',800))) <> 1 then
 raise exception 'Marking draft failed'; end if;
 begin
  perform public.autosave_marking(marker,marker_session,marking_id,0,jsonb_build_array(jsonb_build_object('item_id',item_id,'marks',900)));
  raise exception 'Stale marking version was accepted';
 exception when serialization_failure then null;
 end;


 insert into private.improvement_packages(batch_id,title) values(b,'Synthetic package') returning id into package_id;
 insert into private.package_versions(package_id,version,published_at) values(package_id,1,now()) returning id into version_id;
 insert into private.package_assignments(version_id,enrollment_id,due_at) values(version_id,e,now()+interval '5 days') returning id into package_assignment_id;
 for n in 1..10 loop
   insert into private.mcq_questions(version_id,prompt,display_order) values(version_id,'Synthetic question',n) returning id into question_id;
   insert into private.mcq_options(question_id,answer,is_correct) values(question_id,'Synthetic right option',true),(question_id,'Synthetic alternative',false);
 end loop;
 mcq_id := public.start_mcq_attempt(s,student_session,package_assignment_id,'INITIAL');
 if public.start_mcq_attempt(s,student_session,package_assignment_id,'INITIAL') <> mcq_id then raise exception 'MCQ did not resume'; end if;
 select q.question_id, q.option_id into question_id, option_id from private.mcq_attempt_options q
    where q.attempt_id = mcq_id and q.was_correct limit 1;
 perform public.save_mcq_answer(s,student_session,mcq_id,question_id,option_id,1::smallint);
 begin
  perform public.submit_mcq_attempt(s,student_session,mcq_id,false);
  raise exception 'Missing answer warning not enforced';
 exception when raise_exception then
  if sqlerrm <> 'Confirm that unanswered questions will receive zero' then raise; end if;
 end;
 if public.view_mcq_attempt(s,student_session,mcq_id)::text ~ 'was_correct|correctOptionId' then
 raise exception 'Answer key was exposed'; end if;
 if public.submit_mcq_attempt(s,student_session,mcq_id,true) <> 1 then raise exception 'Snapshot scoring failed'; end if;
 if public.admit_student_session(next_device,s) <> 'FIRST_LOGIN_REQUIRED' then raise exception 'Setup gate missing'; end if;
 insert into private.account_setup(user_id,password_changed_at) values(s,now());
 if public.admit_student_session(next_device,s) <> 'ADMITTED' then raise exception 'Second device denied'; end if;
 if public.admit_student_session(gen_random_uuid(),s) <> 'DEVICE_LIMIT' then raise exception 'Device limit failed'; end if;
 if public.admit_student_session(gen_random_uuid(),s,student_session) <> 'ADMITTED' then raise exception 'Session replacement denied'; end if;
 if public.resolve_application_session(student_session,s) is not null then raise exception 'Replaced session stayed active'; end if;
 for n in 1..4 loop
   if public.edupulse_password_attempt(jsonb_build_object('user_id',s,'valid',false))->>'decision' <> 'continue' then raise exception 'Premature lockout'; end if;
 end loop;
 if public.edupulse_password_attempt(jsonb_build_object('user_id',s,'valid',false))->>'decision' <> 'reject'
 or public.edupulse_password_attempt(jsonb_build_object('user_id',s,'valid',true))->>'decision' <> 'reject' then
   raise exception 'Lockout did not deny sign-in'; end if;
end;
$assert$;
$fixture$, 'synthetic fixture exercises settlements, privacy, quarantine, marking, reminders, lockout, device limits and MCQ persistence');
select * from finish();
rollback;
