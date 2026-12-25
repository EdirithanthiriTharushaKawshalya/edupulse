create function private.lock_student_attempt(p_user_id uuid, p_session_id uuid, p_attempt_id uuid)
returns private.mcq_attempts language plpgsql set search_path = ''
as $sql$
declare
  selected private.mcq_attempts%rowtype;
begin
  if public.resolve_application_session(p_session_id, p_user_id) is distinct from 'student' then
    raise exception 'MCQ access denied' using errcode = '42501';
  end if;
  select attempt.* into selected from private.mcq_attempts attempt
  join private.package_assignments a on a.id = attempt.assignment_id
  join private.enrollments enrollment on enrollment.id = a.enrollment_id
  where attempt.id = p_attempt_id and enrollment.student_id = p_user_id
    and private.has_paid_access(enrollment.id, now())
  for update of attempt;
  if not found then raise exception 'MCQ access denied' using errcode = '42501'; end if;
  return selected;
end;
$sql$;
revoke all on function private.lock_student_attempt(uuid,uuid,uuid) from public, anon, authenticated;

create function public.save_mcq_answer(
  p_user_id uuid, p_session_id uuid, p_attempt_id uuid,
  p_question_id uuid, p_option_id uuid, p_position smallint
) returns void language plpgsql security definer set search_path = ''
as $sql$
declare
  selected private.mcq_attempts%rowtype;
begin
  selected := private.lock_student_attempt(p_user_id, p_session_id, p_attempt_id);
  if selected.submitted_at is not null then raise exception 'Attempt is read-only'; end if;
  if not exists (select 1 from private.mcq_attempt_questions q
      where q.attempt_id = p_attempt_id and q.question_id = p_question_id)
    then raise exception 'Question is not part of the attempt'; end if;

  if p_option_id is null then
    delete from private.mcq_attempt_answers where attempt_id = p_attempt_id and question_id = p_question_id;
  else
    insert into private.mcq_attempt_answers (attempt_id, question_id, option_id)
    values (p_attempt_id, p_question_id, p_option_id)
    on conflict (attempt_id, question_id) do update set option_id = excluded.option_id, saved_at = now();
  end if;
  update private.mcq_attempts set last_position = p_position where id = p_attempt_id;
end;
$sql$;
revoke all on function public.save_mcq_answer(uuid,uuid,uuid,uuid,uuid,smallint) from public, anon, authenticated;
grant execute on function public.save_mcq_answer(uuid,uuid,uuid,uuid,uuid,smallint) to service_role;

create function public.submit_mcq_attempt(
  p_user_id uuid, p_session_id uuid, p_attempt_id uuid, p_acknowledged_unanswered boolean
) returns smallint language plpgsql security definer set search_path = ''
as $sql$
declare
  selected private.mcq_attempts%rowtype;
  answered integer;
  achieved smallint;
begin
  selected := private.lock_student_attempt(p_user_id, p_session_id, p_attempt_id);
  if selected.submitted_at is not null then return selected.points; end if;
  select count(*), count(*) filter (where option.was_correct) into answered, achieved
  from private.mcq_attempt_answers answer
  join private.mcq_attempt_options option on option.attempt_id = answer.attempt_id
    and option.question_id = answer.question_id and option.option_id = answer.option_id
  where answer.attempt_id = p_attempt_id;

  if answered < 10 and p_acknowledged_unanswered is not true then
    raise exception 'Confirm that unanswered questions will receive zero';
  end if;
  update private.mcq_attempts set submitted_at = now(), points = achieved where id = p_attempt_id;

  insert into private.package_stage_progress (assignment_id, stage_code)
  values (selected.assignment_id, case selected.attempt_type when 'INITIAL' then 'INITIAL_MCQ' else 'FINAL_MCQ' end)
  on conflict do nothing;

  if selected.attempt_type = 'FINAL' then
    update private.package_assignments set completed_at = coalesce(completed_at, now()) where id = selected.assignment_id;
  end if;
  return achieved;
end;
$sql$;
revoke all on function public.submit_mcq_attempt(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.submit_mcq_attempt(uuid,uuid,uuid,boolean) to service_role;

create function public.view_mcq_attempt(p_user_id uuid, p_session_id uuid, p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $sql$
declare
  selected private.mcq_attempts%rowtype;
  questions jsonb;
begin
  selected := private.lock_student_attempt(p_user_id, p_session_id, p_attempt_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.question_id, 'prompt', q.prompt_snapshot, 'position', q.position,
    'selectedOptionId', answer.option_id, 'options', options.items
  ) order by q.position), '[]') into questions
  from private.mcq_attempt_questions q
  left join private.mcq_attempt_answers answer on answer.attempt_id = q.attempt_id and answer.question_id = q.question_id
  join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id', o.option_id, 'text', o.answer_snapshot)
      order by o.display_order), '[]') as items
    from private.mcq_attempt_options o where o.attempt_id = q.attempt_id and o.question_id = q.question_id
  ) options on true
  where q.attempt_id = selected.id and selected.submitted_at is null;

  return jsonb_build_object('attemptId', selected.id, 'position', selected.last_position,
    'submitted', selected.submitted_at is not null, 'points', selected.points, 'questions', questions);
end;
$sql$;
revoke all on function public.view_mcq_attempt(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.view_mcq_attempt(uuid,uuid,uuid) to service_role;
