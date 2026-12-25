create table private.improvement_packages (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) > 0)
);

create table private.package_versions (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references private.improvement_packages(id),
  version integer not null check (version > 0),
  published_at timestamptz,
  unique (package_id, version)
);

create table private.package_subtopics (
  version_id uuid references private.package_versions(id),
  subtopic_id uuid references private.syllabus_subtopics(id),
  primary key (version_id, subtopic_id)
);

create table private.package_assignments (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references private.package_versions(id),
  enrollment_id uuid not null references private.enrollments(id),
  assigned_at timestamptz not null default now(),
  due_at timestamptz not null check (due_at > assigned_at),
  completed_at timestamptz
);
create index package_student_due_idx on private.package_assignments(enrollment_id, due_at) where completed_at is null;

create table private.mcq_questions (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references private.package_versions(id),
  prompt text not null check (length(trim(prompt)) > 0),
  display_order integer not null check (display_order > 0),
  unique (version_id, display_order)
);

create table private.mcq_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.mcq_questions(id),
  answer text not null check (length(trim(answer)) > 0),
  is_correct boolean not null default false,
  unique (question_id, id)
);
create unique index one_correct_mcq_option on private.mcq_options(question_id) where is_correct;

create table private.question_subtopics (
  question_id uuid references private.mcq_questions(id),
  subtopic_id uuid references private.syllabus_subtopics(id),
  primary key (question_id, subtopic_id)
);

create table private.mcq_attempts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references private.package_assignments(id),
  attempt_type text not null check (attempt_type in ('INITIAL', 'FINAL')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz
);

create table private.mcq_attempt_questions (
  attempt_id uuid references private.mcq_attempts(id),
  question_id uuid references private.mcq_questions(id),
  position integer not null check (position > 0),
  primary key (attempt_id, question_id),
  unique (attempt_id, position)
);

create table private.mcq_attempt_answers (
  attempt_id uuid,
  question_id uuid,
  option_id uuid not null,
  saved_at timestamptz not null default now(),
  primary key (attempt_id, question_id),
  foreign key (attempt_id, question_id) references private.mcq_attempt_questions(attempt_id, question_id),
  foreign key (question_id, option_id) references private.mcq_options(question_id, id)
);

create table private.zoom_classes (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) > 0),
  starts_at timestamptz not null,
  meeting_url text not null,
  cancellation_at timestamptz,
  recording_url text
);
create index zoom_batch_schedule_idx on private.zoom_classes(batch_id, starts_at) where cancellation_at is null;

create table private.attendance_records (
  class_id uuid references private.zoom_classes(id),
  enrollment_id uuid references private.enrollments(id),
  status text not null check (status in ('PRESENT', 'ABSENT', 'EXCUSED', 'NOT_APPLICABLE')),
  marked_by uuid not null references auth.users(id),
  marked_at timestamptz not null default now(),
  primary key (class_id, enrollment_id)
);
create index student_attendance_idx on private.attendance_records(enrollment_id, class_id);

create table private.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  event_code text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_id, event_key)
);
create index notifications_inbox_idx on private.notifications(recipient_id, created_at desc, id);

create table private.attention_alerts (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references private.enrollments(id),
  event_key text not null,
  event_code text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  follow_up text,
  unique (enrollment_id, event_key),
  check ((reviewed_at is null) = (reviewed_by is null))
);
create index open_attention_idx on private.attention_alerts(enrollment_id) where reviewed_at is null;

alter table private.improvement_packages enable row level security;
alter table private.package_versions enable row level security;
alter table private.package_subtopics enable row level security;
alter table private.package_assignments enable row level security;
alter table private.mcq_questions enable row level security;
alter table private.mcq_options enable row level security;
alter table private.question_subtopics enable row level security;
alter table private.mcq_attempts enable row level security;
alter table private.mcq_attempt_questions enable row level security;
alter table private.mcq_attempt_answers enable row level security;
alter table private.zoom_classes enable row level security;
alter table private.attendance_records enable row level security;
alter table private.notifications enable row level security;
alter table private.attention_alerts enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;
