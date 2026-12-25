create table private.weekly_papers (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.batches(id),
  title text not null check (length(trim(title)) > 0),
  release_at timestamptz not null,
  deadline_at timestamptz not null check (deadline_at > release_at),
  late_until timestamptz not null check (late_until = deadline_at + interval '24 hours'),
  status text not null check (status in ('DRAFT', 'RELEASED', 'ARCHIVED'))
);

create table private.student_paper_assignments (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references private.weekly_papers(id),
  enrollment_id uuid not null references private.enrollments(id),
  status text not null check (status in ('ASSIGNED', 'NOT_ASSIGNED_ACCESS_SUSPENDED')),
  unique (paper_id, enrollment_id)
);

create table private.file_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('edu-quarantine', 'edu-documents')),
  object_path text not null,
  uploaded_by uuid not null references auth.users(id),
  bytes integer check (bytes between 1 and 26214400),
  scan_status text not null default 'PENDING' check (scan_status in ('PENDING', 'CLEAN', 'REJECTED')),
  created_at timestamptz not null default now(),
  unique (bucket, object_path),
  check ((bucket = 'edu-documents') = (scan_status = 'CLEAN'))
);

create table private.submission_versions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references private.student_paper_assignments(id),
  file_id uuid not null unique references private.file_assets(id),
  version integer not null check (version > 0),
  eligibility text not null check (eligibility in ('ON_TIME', 'LATE')),
  accepted_at timestamptz not null default now(),
  is_current boolean not null default true,
  unique (assignment_id, version)
);

create unique index one_current_submission on private.submission_versions(assignment_id) where is_current;

create table private.script_assignments (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references private.submission_versions(id),
  marker_id uuid not null,
  role_code text generated always as ('marker'::text) stored,
  anonymous_code text not null unique,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  foreign key (marker_id, role_code) references private.user_roles(user_id, role_code)
);

create unique index one_active_marker on private.script_assignments(submission_id) where ended_at is null;
create index marker_work_queue on private.script_assignments(marker_id, assigned_at) where ended_at is null;

create table private.result_versions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references private.student_paper_assignments(id),
  version integer not null check (version > 0),
  score_hundredths integer not null check (score_hundredths >= 0),
  available_hundredths integer not null check (available_hundredths > 0 and score_hundredths <= available_hundredths),
  feedback text,
  released_at timestamptz,
  released_by uuid references auth.users(id),
  unique (assignment_id, version),
  check ((released_at is null) = (released_by is null))
);

alter table private.weekly_papers enable row level security;
alter table private.student_paper_assignments enable row level security;
alter table private.file_assets enable row level security;
alter table private.submission_versions enable row level security;
alter table private.script_assignments enable row level security;
alter table private.result_versions enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('edu-quarantine', 'edu-quarantine', false, 26214400, array['application/pdf']),
       ('edu-documents', 'edu-documents', false, 26214400, array['application/pdf']);
-- The bridge may issue signed URLs after checking ownership and scan status.
-- No student/marker direct storage policies are granted by this migration.
