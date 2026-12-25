begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(7);

select ok(not has_function_privilege('authenticated', 'public.confirm_manual_payment(uuid,uuid,uuid,bigint,date,text,text)', 'EXECUTE'), 'authenticated clients cannot call settlement RPC');
select ok(not has_function_privilege('anon', 'public.resolve_application_session(uuid,uuid)', 'EXECUTE'), 'anonymous clients cannot inspect sessions');
select ok(has_function_privilege('service_role', 'public.confirm_manual_payment(uuid,uuid,uuid,bigint,date,text,text)', 'EXECUTE'), 'server role can call settlement RPC');
select ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relkind = 'r' and not c.relrowsecurity
), 'every private table enables RLS');
select is((select count(*)::int from storage.buckets where id in ('edu-quarantine', 'edu-documents') and not public), 2, 'both document buckets are private');
select ok(not has_table_privilege('authenticated', 'private.mcq_options', 'SELECT'), 'client cannot read the MCQ answer key');
select ok(not has_table_privilege('authenticated', 'private.result_versions', 'SELECT'), 'client cannot enumerate unreleased results');

select * from finish();
rollback;
