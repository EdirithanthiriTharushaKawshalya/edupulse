create table private.database_environment (
  singleton boolean primary key default true check (singleton),
  project_ref text not null unique check (project_ref ~ '^[a-z]{20}$'),
  environment text not null check (environment in ('development', 'production'))
);
alter table private.database_environment enable row level security;
revoke all on private.database_environment from public, anon, authenticated;

create table private.reference_options (
  category text not null,
  code text not null,
  label text not null,
  source_page smallint not null check (source_page > 0),
  primary key (category, code)
);
alter table private.reference_options enable row level security;
revoke all on private.reference_options from public, anon, authenticated;

create table private.paper_documents (
  paper_id uuid references private.weekly_papers(id),
  file_id uuid not null unique references private.file_assets(id),
  purpose text check (purpose in ('QUESTION_PAPER','MARKING_SCHEME')),
  primary key (paper_id, purpose)
);
alter table private.paper_documents enable row level security;
revoke all on private.paper_documents from public, anon, authenticated;

create table private.paper_item_subtopics (
  item_id uuid references private.paper_items(id),
  subtopic_id uuid references private.syllabus_subtopics(id),
  primary key (item_id, subtopic_id)
);
alter table private.paper_item_subtopics enable row level security;
revoke all on private.paper_item_subtopics from public, anon, authenticated;

create function public.is_development_seed_target(p_project_ref text)
returns boolean language sql stable security definer set search_path=''
as $sql$
  select exists (select 1 from private.database_environment
    where project_ref=p_project_ref and environment='development');
$sql$;
revoke all on function public.is_development_seed_target(text) from public,anon,authenticated;
grant execute on function public.is_development_seed_target(text) to service_role;

alter table private.syllabus_versions add column source_fingerprint text
  check (source_fingerprint is null or source_fingerprint ~ '^[a-f0-9]{64}$');

create table private.package_resources (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references private.package_versions(id),
  content_type text not null check (content_type in ('NOTE','WORKED_EXAMPLE','TEXTBOOK_INSTRUCTIONS','YOUTUBE_LINK')),
  title text not null,
  body text not null,
  display_order integer not null check (display_order > 0),
  unique (version_id, display_order)
);
alter table private.package_resources enable row level security;
revoke all on private.package_resources from public, anon, authenticated;

create table private.paper_optional_groups (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references private.weekly_papers(id),
  label text not null,
  required_choices smallint not null check(required_choices > 0),
  unique (paper_id, id)
);
create table private.paper_optional_choices (
  group_id uuid,
  paper_id uuid,
  item_id uuid,
  primary key (group_id,item_id),
  foreign key (paper_id,group_id) references private.paper_optional_groups(paper_id,id),
  foreign key (paper_id,item_id) references private.paper_items(paper_id,id)
);
alter table private.paper_optional_groups enable row level security;
alter table private.paper_optional_choices enable row level security;
revoke all on private.paper_optional_groups,private.paper_optional_choices from public,anon,authenticated;

-- Shared schema, populated only by the explicitly authorized development seed.
create table private.dev_seed_rows (
  project_ref text not null,
  seq bigint generated always as identity,
  table_name text not null,
  row_key jsonb not null,
  primary key (project_ref, table_name, row_key)
);
alter table private.dev_seed_rows enable row level security;
revoke all on private.dev_seed_rows from public, anon, authenticated;
