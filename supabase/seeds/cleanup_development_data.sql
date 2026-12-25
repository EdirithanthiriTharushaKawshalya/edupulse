-- Run manually only after confirming the correct project and a recoverable backup.
-- Change STOP to REMOVE-EDUPULSE-SQL-EDITOR-V1 to authorize this one cleanup.
-- Removes only keys tracked by development_seed.sql. Leaves Auth users and Storage objects intact.
begin;
set local edupulse.cleanup_confirmation = 'STOP';

do $cleanup$
declare
  keys constant jsonb := $keys${"user_roles":["user_id","role_code"],"account_setup":["user_id"],"batches":["id"],"batch_staff":["batch_id","user_id","role_code"],"course_weeks":["id"],"weekly_papers":["id"],"file_assets":["id"],"paper_documents":["paper_id","purpose"],"paper_items":["id"],"paper_item_subtopics":["item_id","subtopic_id"],"paper_optional_groups":["id"],"paper_optional_choices":["group_id","item_id"],"improvement_packages":["id"],"package_versions":["id"],"package_resources":["id"],"package_subtopics":["version_id","subtopic_id"],"mcq_questions":["id"],"mcq_options":["id"],"question_subtopics":["question_id","subtopic_id"],"zoom_classes":["id"],"enrollments":["id"],"payment_obligations":["id"],"payment_records":["id"],"student_paper_assignments":["id"],"submission_versions":["id"],"script_assignments":["id"],"marking_records":["id"],"marking_entries":["record_id","paper_item_id"],"result_versions":["id"],"attendance_records":["class_id","enrollment_id"],"notifications":["id"],"package_assignments":["id"],"mcq_attempts":["id"],"mcq_attempt_questions":["attempt_id","question_id"],"mcq_attempt_options":["attempt_id","question_id","option_id"],"mcq_attempt_answers":["attempt_id","question_id"],"package_stage_progress":["assignment_id","stage_code"],"attention_alerts":["id"]}$keys$;
  entry record;
  predicate text;
begin
  if current_setting('edupulse.cleanup_confirmation') <> 'REMOVE-EDUPULSE-SQL-EDITOR-V1' then
    raise exception 'Cleanup stopped. Read SQL_EDITOR_SEED_GUIDE.md and set the exact confirmation value only when ready';
  end if;
  perform pg_advisory_xact_lock(601257130);
  if exists (select 1 from private.database_environment where project_ref <> 'mbiqpuvnapkvrmrvqygo' or environment <> 'development') then
    raise exception 'The stored environment is not the intended development project';
  end if;
  -- These session rows are owned by the exact synthetic Auth UUIDs claimed by this seed.
  delete from private.user_sessions session
  using auth.users u, private.dev_seed_rows r
  where r.project_ref='mbiqpuvnapkvrmrvqygo:sql-editor-v1' and r.table_name='user_roles'
    and u.id=(r.row_key->>'user_id')::uuid and session.user_id=u.id
    and u.email like '%@edu-demo.example'
    and u.raw_app_meta_data->>'edupulse_project'='mbiqpuvnapkvrmrvqygo'
    and u.raw_app_meta_data->>'edupulse_seed'='edupulse-dev-v1';

  for entry in select s.seq,s.table_name,s.row_key from private.dev_seed_rows s
    where s.project_ref='mbiqpuvnapkvrmrvqygo:sql-editor-v1' and s.table_name <> '__editor_anchor' order by s.seq desc loop
    if not keys ? entry.table_name or
      (select array_agg(k order by k) from jsonb_object_keys(entry.row_key) k) is distinct from
      (select array_agg(k order by k) from jsonb_array_elements_text(keys->entry.table_name) k) then
      raise exception 'Unexpected fixture ownership entry. No cleanup was committed';
    end if;
    select string_agg(format('t.%I = (jsonb_populate_record(null::private.%I,$1)).%I',k,entry.table_name,k),' and ')
    into predicate from jsonb_array_elements_text(keys->entry.table_name) k;
    execute format('delete from private.%I t where %s',entry.table_name,predicate) using entry.row_key;
    delete from private.dev_seed_rows where project_ref='mbiqpuvnapkvrmrvqygo:sql-editor-v1' and seq=entry.seq;
  end loop;
  delete from private.dev_seed_rows where project_ref='mbiqpuvnapkvrmrvqygo:sql-editor-v1' and table_name='__editor_anchor';
end;
$cleanup$;
commit;
