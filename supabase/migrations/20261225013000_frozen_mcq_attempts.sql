create table private.package_stage_progress (
  assignment_id uuid references private.package_assignments(id),
  stage_code text check (stage_code in ('INITIAL_MCQ', 'LEARNING_MATERIALS', 'WORKED_EXAMPLES',
    'TEXTBOOK_EXERCISE', 'FINAL_MCQ', 'RESULTS_SOLUTIONS')),
  completed_at timestamptz not null default now(),
  primary key (assignment_id, stage_code)
);
alter table private.package_stage_progress enable row level security;
revoke all on private.package_stage_progress from public, anon, authenticated;

alter table private.mcq_attempts
  add column last_position smallint not null default 1 check (last_position between 1 and 10),
  add column points smallint check (points between 0 and 10),
  add constraint submitted_mcq_has_score check ((points is null) = (submitted_at is null));
alter table private.mcq_attempt_questions add column prompt_snapshot text;

create table private.mcq_attempt_options (
  attempt_id uuid,
  question_id uuid,
  option_id uuid,
  display_order integer not null check (display_order > 0),
  answer_snapshot text not null,
  was_correct boolean not null,
  primary key (attempt_id, question_id, option_id),
  unique (attempt_id, question_id, display_order),
  foreign key (attempt_id, question_id) references private.mcq_attempt_questions(attempt_id, question_id),
  foreign key (question_id, option_id) references private.mcq_options(question_id, id)
);
alter table private.mcq_attempt_options enable row level security;
revoke all on private.mcq_attempt_options from public, anon, authenticated;

alter table private.mcq_attempt_answers add constraint option_must_be_in_attempt
  foreign key (attempt_id, question_id, option_id) references private.mcq_attempt_options(attempt_id, question_id, option_id);

create function public.start_mcq_attempt(p_user_id uuid, p_session_id uuid, p_assignment_id uuid, p_type text)
returns uuid language plpgsql security definer set search_path = ''
as $sql$
declare
  assignment private.package_assignments%rowtype;
  prior private.mcq_attempts%rowtype;
  new_attempt_id uuid;
begin
  if public.resolve_application_session(p_session_id, p_user_id) is distinct from 'student'
    or p_type is null or p_type not in ('INITIAL', 'FINAL') then
      raise exception 'MCQ access denied' using errcode = '42501';
  end if;
  select a.* into assignment from private.package_assignments a
  join private.enrollments e on e.id = a.enrollment_id
  join private.package_versions v on v.id = a.version_id and v.published_at <= now()
  join private.improvement_packages package on package.id = v.package_id and package.batch_id = e.batch_id
  where a.id = p_assignment_id and e.student_id = p_user_id and a.assigned_at <= now()
  for update of a;
  if not found or not private.has_paid_access(assignment.enrollment_id, now()) then
    raise exception 'MCQ access denied' using errcode = '42501';
  end if;

  select * into prior from private.mcq_attempts a
    where a.assignment_id = p_assignment_id and a.attempt_type = p_type
    order by a.started_at desc, a.id limit 1;
  if found then
    if prior.submitted_at is null then return prior.id; end if;
    raise exception 'The normal attempt is already complete';
  end if;
  if p_type = 'FINAL' and (
    select count(*) from private.package_stage_progress where assignment_id = p_assignment_id
      and stage_code in ('INITIAL_MCQ', 'LEARNING_MATERIALS', 'WORKED_EXAMPLES', 'TEXTBOOK_EXERCISE')
  ) <> 4 then raise exception 'Complete the earlier stages first'; end if;

  insert into private.mcq_attempts (assignment_id, attempt_type) values (p_assignment_id, p_type) returning id into new_attempt_id;

  insert into private.mcq_attempt_questions (attempt_id, question_id, position, prompt_snapshot)
  select new_attempt_id, selected.id, row_number() over (order by selected.rank), selected.prompt
  from (
    select q.id, q.prompt, gen_random_uuid() as rank
    from private.mcq_questions q
    where q.version_id = assignment.version_id
      and (select count(*) from private.mcq_options o where o.question_id = q.id) >= 2
      and exists (select 1 from private.mcq_options o where o.question_id = q.id and o.is_correct)
    order by rank limit 10
  ) selected;

  if (select count(*) from private.mcq_attempt_questions q where q.attempt_id = new_attempt_id) <> 10 then
    raise exception 'The package does not contain ten complete questions';
  end if;

  insert into private.mcq_attempt_options(attempt_id, question_id, option_id, display_order, answer_snapshot, was_correct)
  select q.attempt_id, q.question_id, o.id, row_number() over (partition by q.question_id order by gen_random_uuid()),
    o.answer, o.is_correct
  from private.mcq_attempt_questions q join private.mcq_options o on o.question_id = q.question_id
  where q.attempt_id = new_attempt_id;
  return new_attempt_id;
end;
$sql$;
revoke all on function public.start_mcq_attempt(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.start_mcq_attempt(uuid,uuid,uuid,text) to service_role;
