create schema private;
revoke all on schema private from public, anon, authenticated;

create table private.roles (
  code text primary key,
  constraint roles_code_valid check (code in ('student', 'teacher', 'marker', 'technical_admin'))
);

create table private.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_code text not null references private.roles(code),
  primary key (user_id, role_code)
);

alter table private.roles enable row level security;
alter table private.user_roles enable row level security;
revoke all on private.roles, private.user_roles from public, anon, authenticated;

insert into private.roles (code)
values ('student'), ('teacher'), ('marker'), ('technical_admin');
