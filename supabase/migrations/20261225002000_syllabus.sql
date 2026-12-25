create table private.syllabus_versions (
  id uuid primary key default gen_random_uuid(),
  edition text not null unique,
  approved_at timestamptz
);

create table private.syllabus_units (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references private.syllabus_versions(id),
  code text not null check (code ~ '^G(10|11)-T[0-9]{2}$'),
  grade smallint not null check (grade in (10, 11)),
  display_order integer not null check (display_order > 0),
  source_page smallint not null check (source_page > 0),
  textbook text not null,
  unique (version_id, code),
  unique (version_id, grade, display_order)
);

create table private.syllabus_subtopics (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references private.syllabus_units(id),
  code text not null check (code ~ '^G(10|11)-T[0-9]{2}-S[0-9]{2}$'),
  display_order integer not null check (display_order > 0),
  source_page smallint not null check (source_page > 0),
  textbook text not null,
  unique (unit_id, code),
  unique (unit_id, display_order)
);

create table private.syllabus_unit_translations (
  unit_id uuid references private.syllabus_units(id),
  language text check (language in ('en', 'si')),
  name text not null check (length(trim(name)) > 0),
  primary key (unit_id, language)
);

create table private.syllabus_subtopic_translations (
  subtopic_id uuid references private.syllabus_subtopics(id),
  language text check (language in ('en', 'si')),
  name text not null check (length(trim(name)) > 0),
  primary key (subtopic_id, language)
);

alter table private.syllabus_versions enable row level security;
alter table private.syllabus_units enable row level security;
alter table private.syllabus_subtopics enable row level security;
alter table private.syllabus_unit_translations enable row level security;
alter table private.syllabus_subtopic_translations enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;
