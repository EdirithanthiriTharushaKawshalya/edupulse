-- Read-only. All synthetic counts must be zero before using this project for production.
begin read only;
select project_ref,environment from private.database_environment;
select
  (select count(*) from private.roles) as roles_expected_4,
  (select count(*) from private.reference_options) as reference_options,
  (select count(*) from private.syllabus_units u join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null) as approved_topics_expected_57,
  (select count(*) from private.syllabus_subtopics s join private.syllabus_units u on u.id=s.unit_id join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null) as approved_subtopics_expected_227,
  (select count(*) from private.syllabus_unit_translations t join private.syllabus_units u on u.id=t.unit_id join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null) as topic_labels_expected_114,
  (select count(*) from private.syllabus_subtopic_translations t join private.syllabus_subtopics s on s.id=t.subtopic_id join private.syllabus_units u on u.id=s.unit_id join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null) as subtopic_labels_expected_454,
  (select count(*) from storage.buckets where id in ('edu-documents','edu-quarantine') and not public) as private_buckets_expected_2,
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relkind='r' and (not c.relrowsecurity
      or has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT'))) as unprotected_private_tables_expected_0;
select
  (select count(*) from private.dev_seed_rows where table_name <> '__editor_anchor') as synthetic_tracked_rows,
  (select count(*) from auth.users where lower(email) like '%@edu-demo.example' or raw_app_meta_data->>'edupulse_seed'='edupulse-dev-v1') as synthetic_auth_users,
  (select count(*) from storage.objects where name like 'edupulse-sql-editor-v1/%' or name like 'edupulse-dev-v1/%') as synthetic_storage_objects,
  (select count(*) from private.batches where name like 'Demo Grade %') as synthetic_batches;
select table_name,count(*) as tracked_rows from private.dev_seed_rows
where table_name <> '__editor_anchor' group by table_name order by table_name;
commit;
