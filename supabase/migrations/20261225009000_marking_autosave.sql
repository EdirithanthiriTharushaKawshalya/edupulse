create table private.paper_items (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references private.weekly_papers(id),
  parent_id uuid,
  item_type text not null check (item_type in ('QUESTION', 'SUBQUESTION', 'MARKING_POINT')),
  label text not null check (length(trim(label)) between 1 and 80),
  display_order integer not null check (display_order > 0),
  maximum_hundredths integer not null check (maximum_hundredths > 0),
  loss_reason_required boolean not null default false,
  unique (paper_id, id),
  foreign key (paper_id, parent_id) references private.paper_items(paper_id, id),
  check ((item_type = 'QUESTION') = (parent_id is null)),
  check (parent_id is distinct from id)
);

create table private.marking_records (
  id uuid primary key default gen_random_uuid(),
  script_assignment_id uuid not null unique references private.script_assignments(id),
  state text not null default 'DRAFT' check (state in ('DRAFT', 'SUBMITTED', 'RETURNED')),
  version integer not null default 0 check (version >= 0),
  updated_at timestamptz not null default now()
);

create table private.marking_entries (
  record_id uuid references private.marking_records(id),
  paper_item_id uuid references private.paper_items(id),
  marks_hundredths integer not null check (marks_hundredths >= 0),
  error_code text,
  explanation text check (length(explanation) <= 2000),
  primary key (record_id, paper_item_id)
);

alter table private.paper_items enable row level security;
alter table private.marking_records enable row level security;
alter table private.marking_entries enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create function public.autosave_marking(
  p_marker_id uuid, p_session_id uuid, p_record_id uuid, p_expected_version integer, p_entries jsonb
) returns integer
language plpgsql security definer set search_path = ''
as $sql$
declare
  record private.marking_records%rowtype;
  target_paper_id uuid;
  item record;
begin
  if public.resolve_application_session(p_session_id, p_marker_id) is distinct from 'marker' then
    raise exception 'Marker session required' using errcode = '42501';
  end if;
  select m.* into record
  from private.marking_records m
  join private.script_assignments script on script.id = m.script_assignment_id
  join private.submission_versions submission on submission.id = script.submission_id
  join private.student_paper_assignments assignment on assignment.id = submission.assignment_id
  join private.weekly_papers paper on paper.id = assignment.paper_id
  join private.batch_staff staff on staff.batch_id = paper.batch_id
      and staff.user_id = p_marker_id and staff.role_code = 'marker'
  where m.id = p_record_id and script.marker_id = p_marker_id and script.ended_at is null
    and submission.is_current
  for update of m, script;
  if not found then raise exception 'Marking record unavailable' using errcode = '42501'; end if;
  if record.state not in ('DRAFT', 'RETURNED') or record.version is distinct from p_expected_version then
    raise exception 'The marking form changed; reload before saving' using errcode = '40001';
  end if;

  if jsonb_typeof(p_entries) is distinct from 'array' then raise exception 'Entries must be an array'; end if;
  if jsonb_array_length(p_entries) not between 1 and 200 then raise exception 'Too many marking entries'; end if;
  select assignment.paper_id into target_paper_id
  from private.script_assignments script
  join private.submission_versions submission on submission.id = script.submission_id
  join private.student_paper_assignments assignment on assignment.id = submission.assignment_id
  where script.id = record.script_assignment_id;

  for item in select * from jsonb_to_recordset(p_entries)
    as change(item_id uuid, marks integer, error_code text, explanation text)
  loop
    if not exists (
      select 1 from private.paper_items i where i.id = item.item_id and i.paper_id = target_paper_id
        and item.marks between 0 and i.maximum_hundredths
    ) then raise exception 'Invalid mark or paper item'; end if;
    insert into private.marking_entries (record_id, paper_item_id, marks_hundredths, error_code, explanation)
      values (p_record_id, item.item_id, item.marks, item.error_code, item.explanation)
    on conflict (record_id, paper_item_id) do update set
      marks_hundredths = excluded.marks_hundredths, error_code = excluded.error_code, explanation = excluded.explanation;
  end loop;

  update private.marking_records set version = version + 1, updated_at = now() where id = p_record_id
    returning version into record.version;
  return record.version;
end;
$sql$;
revoke all on function public.autosave_marking(uuid, uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.autosave_marking(uuid, uuid, uuid, integer, jsonb) to service_role;
