import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { accountSpecs, buildDemo, fixtureId } from "./demo-fixtures.mjs";
import { sqlValue } from "./target.mjs";

const ref = "mbiqpuvnapkvrmrvqygo";
const scope = `${ref}:sql-editor-v1`;
const pathTag = "edupulse-sql-editor-v1";
const anchor = "2026-01-01T06:00:00.000Z";
const studentSlots = [
  { 0: "student-01", 1: "student-02", 4: "student-03" },
  { 5: "student-04", 8: "student-05" },
];
const students = new Set(studentSlots.flatMap(Object.values));
const editorAccounts = accountSpecs.filter(({ role, key }) => role !== "student" || students.has(key));
const accountIds = Object.fromEntries(editorAccounts.map(({ key }) => [key, fixtureId(scope, key)]));
const subtopicIds = new Map([10, 11].map((grade) => [grade, fixtureId(scope, "syllabus-" + grade)]));
const fixture = buildDemo(scope, anchor, accountIds, subtopicIds, studentSlots);
const byTable = (table) => fixture.rows.filter((row) => row.table === table);
const fileByAssignment = new Map(byTable("submission_versions").map(({ data }) => [data.assignment_id, data.file_id]));
const fileByVersion = new Map(byTable("submission_versions").map(({ data }) => [data.id, data.file_id]));
const fileByScript = new Map(byTable("script_assignments").map(({ data }) => [data.id, fileByVersion.get(data.submission_id)]));
const fileByMarking = new Map(byTable("marking_records").map(({ data }) => [data.id, fileByScript.get(data.script_assignment_id)]));
const assets = new Map(byTable("file_assets").map(({ data }) => [data.id, data]));
const keyMap = Object.fromEntries(fixture.rows.map(({ table, primary }) => [table, primary]));
const cleanupKeys = { ...keyMap, attention_alerts: ["id"] };
const accountEmails = Object.fromEntries(editorAccounts.map(({ key, email }) => [accountIds[key], email]));
const anchorMs = Date.parse(anchor);
const storedPath = (path) => `${pathTag}/${path.split("/").at(-1)}`;

const rows = fixture.rows.map(({ table, data }) => {
  const requirements = {
    file_assets: data.id, paper_documents: data.file_id, submission_versions: data.file_id,
    script_assignments: fileByVersion.get(data.submission_id), marking_records: fileByScript.get(data.script_assignment_id),
    marking_entries: fileByMarking.get(data.record_id), result_versions: fileByAssignment.get(data.assignment_id),
  };
  const shifted = {};
  const content = {};
  for (const [field, value] of Object.entries(data)) {
    if (typeof value === "string" && /^\d{4}-\d\d-\d\d(?:T.*Z)?$/.test(value)) {
      shifted[field] = value.length === 10
        ? { date: Math.round((Date.parse(value) - Date.parse(anchor.slice(0, 10))) / 86400000) }
        : { seconds: (Date.parse(value) - anchorMs) / 1000 };
    } else {
      content[field] = field === "object_path" ? storedPath(value) : value;
    }
  }
  return { table, data: content, shifted, file: assets.has(requirements[table]) ? requirements[table] : null };
});

const files = fixture.files.map(({ bucket, path, bytes }) => ({
  id: path.split("/").at(-1).replace(".pdf", ""), bucket, path: storedPath(path), bytes,
}));

const common = `  perform pg_advisory_xact_lock(601257130);
  if exists (select 1 from private.database_environment where project_ref <> '${ref}' or environment <> 'development') then
    raise exception 'The stored environment is not the intended development project';
  end if;`;

const development = `-- Development only. Run on project ${ref} after all migrations.
-- Create the ${editorAccounts.length} Auth users listed in SQL_EDITOR_SEED_GUIDE.md before running.
-- Optional: upload every supplied PDF to its recorded bucket and exact path first.
-- Only genuine uploaded objects can gain fixture metadata. No Storage rows are fabricated.
-- Leave false unless the uploaded clean files are the exact generated fixture PDFs.
begin;
set local timezone = 'UTC';
set local edupulse.accept_fixture_pdfs = 'false';

do $seed$
declare
  source_rows constant jsonb := $fixture$
${rows.map((row) => JSON.stringify(row)).join(",\n").replace(/^/m, "[").concat("]")}
$fixture$;
  keys constant jsonb := $keys$${JSON.stringify(keyMap)}$keys$;
  accounts constant jsonb := $accounts$${JSON.stringify(accountEmails)}$accounts$;
  pdfs constant jsonb := $pdfs$${JSON.stringify(files.map(({ bytes, ...file }) => ({ ...file, size: bytes.length })))}$pdfs$;
  account_map jsonb;
  original_accounts jsonb;
  topic_map jsonb;
  document_topic text;
  anchor_at timestamptz;
  item jsonb;
  data jsonb;
  field record;
  table_name text;
  columns text;
  expressions text;
  predicate text;
  row_key jsonb;
  present boolean;
  uploaded uuid[];
  file_id uuid;
  inserted integer;
  added integer := 0;
  skipped integer := 0;
begin
${common}
  if exists (select 1 from private.dev_seed_rows where project_ref <> '${scope}') then
    raise exception 'Another seed owns records here. Use its original cleanup process before mixing seed workflows';
  end if;
  insert into private.database_environment (project_ref, environment)
    values ('${ref}', 'development') on conflict (singleton) do nothing;

  select jsonb_object_agg(mapping.key, u.id::text) into account_map
    from jsonb_each_text(accounts) mapping join auth.users u on lower(u.email) = mapping.value
    where u.email_confirmed_at is not null;
  if (select count(*) from jsonb_object_keys(coalesce(account_map,'{}'::jsonb))) <> ${editorAccounts.length} then
    raise exception 'Missing confirmed synthetic accounts: %', (
      select string_agg(mapping.value, ', ' order by mapping.value)
      from jsonb_each_text(accounts) mapping
      where not coalesce(account_map,'{}'::jsonb) ? mapping.key
    );
  end if;

  select (s.row_key->>'anchor')::timestamptz,s.row_key->'accounts' into anchor_at,original_accounts from private.dev_seed_rows s
    where s.project_ref = '${scope}' and s.table_name = '__editor_anchor';
  if anchor_at is null then
    anchor_at := statement_timestamp();
    insert into private.dev_seed_rows(project_ref,table_name,row_key)
    values ('${scope}', '__editor_anchor', jsonb_build_object('anchor',anchor_at,'accounts',account_map));
  end if;

  if original_accounts is not null and original_accounts <> account_map then
    raise exception 'Synthetic Auth UUIDs changed. Restore the original accounts or resolve the existing fixtures before reseeding';
  end if;
  select coalesce(jsonb_object_agg(tokens.value,chosen.id),'{}'::jsonb) into topic_map
    from jsonb_each_text('${JSON.stringify(Object.fromEntries(subtopicIds))}'::jsonb) tokens
    cross join lateral (
      select s.id from private.syllabus_versions v
      join private.syllabus_units u on u.version_id=v.id
      join private.syllabus_subtopics s on s.unit_id=u.id
      join private.syllabus_subtopic_translations t on t.subtopic_id=s.id
      where v.edition='client-v1.2' and v.approved_at is not null
        and u.grade=tokens.key::integer and t.language='en' and t.name ilike '%equation%'
      order by u.display_order,s.display_order,s.id limit 1
    ) chosen;

  select coalesce(array_agg((spec->>'id')::uuid), '{}'::uuid[]) into uploaded
    from jsonb_array_elements(pdfs) spec
    join storage.objects o on o.bucket_id = spec->>'bucket' and o.name = spec->>'path'
      and o.metadata->>'size' = spec->>'size'
    where current_setting('edupulse.accept_fixture_pdfs') = 'true';

  for item in select * from jsonb_array_elements(source_rows) loop
    table_name := item->>'table';
    if not keys ? table_name then raise exception 'Unrecognised fixture table'; end if;
    data := item->'data';
    if data ? 'subtopic_id' then
      document_topic := data->>'subtopic_id';
      if not topic_map ? document_topic then continue; end if;
      data := jsonb_set(data,'{subtopic_id}',topic_map->document_topic);
    end if;
    file_id := (item->>'file')::uuid;
    if file_id is not null and not (file_id = any(uploaded)) then
      skipped := skipped + 1;
      continue;
    end if;

    for field in select * from jsonb_each_text(data) loop
      if account_map ? field.value then data := jsonb_set(data,array[field.key],account_map->field.value); end if;
    end loop;
    for field in select * from jsonb_each(item->'shifted') loop
      if field.value ? 'date' then
        data := data || jsonb_build_object(field.key,anchor_at::date + (field.value->>'date')::integer);
      else
        data := data || jsonb_build_object(field.key,anchor_at + make_interval(secs => (field.value->>'seconds')::integer));
      end if;
    end loop;

    select jsonb_object_agg(k,data->k),
      string_agg(format('t.%I = (jsonb_populate_record(null::private.%I,$1)).%I',k,table_name,k),' and ')
    into row_key,predicate from jsonb_array_elements_text(keys->table_name) k;
    execute format('select exists(select 1 from private.%I t where %s)',table_name,predicate) into present using data;
    if present then
      if not exists (select 1 from private.dev_seed_rows s where s.project_ref='${scope}'
        and s.table_name = item->>'table' and s.row_key=row_key) then
        raise exception 'Unowned key in %, refusing to adopt or overwrite it',table_name;
      end if;
      continue;
    end if;
    select string_agg(format('%I',k),',' order by k),
      string_agg(format('(jsonb_populate_record(null::private.%I,$1)).%I',table_name,k),',' order by k)
    into columns,expressions from jsonb_object_keys(data) k;
    execute format('insert into private.%I (%s) select %s',table_name,columns,expressions) using data;
    get diagnostics inserted = row_count;
    if inserted <> 1 then raise exception 'Expected one fixture row'; end if;
    insert into private.dev_seed_rows(project_ref,table_name,row_key)
    values ('${scope}',item->>'table',row_key) on conflict do nothing;
    added := added+1;
  end loop;

  update auth.users u set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb)
    || jsonb_build_object('edupulse_seed','edupulse-dev-v1','edupulse_project','${ref}')
  where u.id in (select value::uuid from jsonb_each_text(account_map));
  raise notice 'Added % fixture rows; skipped % file-dependent rows. Storage objects recognised: %.',
    added,skipped,cardinality(uploaded);
end;
$seed$;
commit;
`
// Use unambiguous local variable names throughout the PL/pgSQL body.
.replaceAll("  table_name text;", "  target_table text;")
.replaceAll("  row_key jsonb;", "  target_key jsonb;")
.replaceAll("    table_name :=", "    target_table :=")
.replaceAll("keys ? table_name", "keys ? target_table")
.replaceAll(",k,table_name,k", ",k,target_table,k")
.replaceAll("into row_key,predicate", "into target_key,predicate")
.replaceAll("keys->table_name", "keys->target_table")
.replaceAll(",table_name,predicate", ",target_table,predicate")
.replaceAll("s.row_key=row_key", "s.row_key=target_key")
.replaceAll("it',table_name", "it',target_table")
.replaceAll(",table_name,k", ",target_table,k")
.replaceAll(",table_name,columns", ",target_table,columns")
.replaceAll("item->>'table',row_key)", "item->>'table',target_key)");

const cleanup = `-- Run manually only after confirming the correct project and a recoverable backup.
-- Change STOP to REMOVE-EDUPULSE-SQL-EDITOR-V1 to authorize this one cleanup.
-- Removes only keys tracked by development_seed.sql. Leaves Auth users and Storage objects intact.
begin;
set local edupulse.cleanup_confirmation = 'STOP';

do $cleanup$
declare
  keys constant jsonb := $keys$${JSON.stringify(cleanupKeys)}$keys$;
  entry record;
  predicate text;
begin
  if current_setting('edupulse.cleanup_confirmation') <> 'REMOVE-EDUPULSE-SQL-EDITOR-V1' then
    raise exception 'Cleanup stopped. Read SQL_EDITOR_SEED_GUIDE.md and set the exact confirmation value only when ready';
  end if;
${common}
  -- These session rows are owned by the exact synthetic Auth UUIDs claimed by this seed.
  delete from private.user_sessions session
  using auth.users u, private.dev_seed_rows r
  where r.project_ref='${scope}' and r.table_name='user_roles'
    and u.id=(r.row_key->>'user_id')::uuid and session.user_id=u.id
    and u.email like '%@edu-demo.example'
    and u.raw_app_meta_data->>'edupulse_project'='${ref}'
    and u.raw_app_meta_data->>'edupulse_seed'='edupulse-dev-v1';

  for entry in select s.seq,s.table_name,s.row_key from private.dev_seed_rows s
    where s.project_ref='${scope}' and s.table_name <> '__editor_anchor' order by s.seq desc loop
    if not keys ? entry.table_name or
      (select array_agg(k order by k) from jsonb_object_keys(entry.row_key) k) is distinct from
      (select array_agg(k order by k) from jsonb_array_elements_text(keys->entry.table_name) k) then
      raise exception 'Unexpected fixture ownership entry. No cleanup was committed';
    end if;
    select string_agg(format('t.%I = (jsonb_populate_record(null::private.%I,$1)).%I',k,entry.table_name,k),' and ')
    into predicate from jsonb_array_elements_text(keys->entry.table_name) k;
    execute format('delete from private.%I t where %s',entry.table_name,predicate) using entry.row_key;
    delete from private.dev_seed_rows where project_ref='${scope}' and seq=entry.seq;
  end loop;
  delete from private.dev_seed_rows where project_ref='${scope}' and table_name='__editor_anchor';
end;
$cleanup$;
commit;
`;

const options = JSON.parse(readFileSync("supabase/reference/controlled-options.json", "utf8"));
const reference = `-- Source-backed EduPulse controlled choices. Safe to replay.
-- The role registry is installed by migrations. Approved bilingual syllabus goes in separately.
-- This script does not promote unverified translations.
begin;
do $preflight$
begin
  if to_regclass('private.reference_options') is null then
    raise exception 'EduPulse schema is missing private.reference_options'
      using hint = 'Confirm the Dashboard project, then apply missing migrations in the order listed in supabase/SQL_EDITOR_SETUP.md through 20261226000000_database_environment_and_seed_references.sql.';
  end if;
end;
$preflight$;
insert into private.reference_options (category,code,label,source_page) values
${options.map((row) => [row.category,row.code,row.label,row.page].map(sqlValue).join(",")).map((row) => `  (${row})`).join(",\n")}
on conflict (category,code) do nothing;
commit;
`;

const verify = `-- Read-only. All synthetic counts must be zero before using this project for production.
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
`;

for (const [name, content] of Object.entries({
  reference_data: reference, development_seed: development, cleanup_development_data: cleanup, verify_database: verify,
})) writeFileSync(`supabase/seeds/${name}.sql`, content);

if (process.argv.includes("--pdfs")) {
  const directory = ".local-tools/edupulse-sql-editor-five-students";
  for (const file of files) {
    mkdirSync(join(directory,file.bucket,pathTag), { recursive: true });
    writeFileSync(join(directory,file.bucket,file.path),file.bytes);
  }
  writeFileSync(join(directory,"manifest.csv"), "bucket,path,bytes\n" +
    files.map((file) => `${file.bucket},${file.path},${file.bytes.length}`).join("\n") + "\n");
}
