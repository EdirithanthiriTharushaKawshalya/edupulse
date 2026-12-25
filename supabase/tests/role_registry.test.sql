begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(8);

select is((select count(*)::int from private.roles), 4, 'four canonical roles');
select has_table('private', 'user_roles', 'role assignments reference Auth identity');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anonymous cannot access private schema');
select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'), 'authenticated API cannot access private schema');
select ok(not has_table_privilege('authenticated', 'private.user_roles', 'INSERT'), 'cannot self-assign roles');
select ok(not has_table_privilege('authenticated', 'private.user_roles', 'SELECT'), 'cannot enumerate role assignments');
select ok((select relrowsecurity from pg_class where oid = 'private.roles'::regclass), 'RLS on role vocabulary');
select ok((select relrowsecurity from pg_class where oid = 'private.user_roles'::regclass), 'RLS on role assignments');

select * from finish();
rollback;
