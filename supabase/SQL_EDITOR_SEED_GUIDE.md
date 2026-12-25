# Seed EduPulse in the Supabase SQL Editor

Use this guide for project `mbiqpuvnapkvrmrvqygo` while it is still reserved for development. Check the project reference in the Dashboard URL before running any write query. Seed scripts use your existing Dashboard permissions. They require no connection string or API key. The web app still needs its existing Supabase runtime settings.

## Add demo data

1. Open **SQL Editor** for the intended project. Make sure all migrations through `20261226000000_database_environment_and_seed_references.sql` are already applied. If the schema is fresh, use the ordered [migration list](SQL_EDITOR_SETUP.md). Apply only missing migrations for an existing schema.
2. Open [reference_data.sql](seeds/reference_data.sql), copy its entire contents to a new SQL Editor query, and run it. It inserts 352 source-backed reference options. Roles and other baseline data from migrations stay intact. If the reviewed bilingual catalogue is available, validate and generate its SQL with `node scripts/validate-syllabus.mjs <reviewed-catalogue.json> --sql`, then run the emitted SQL in its own query before the development seed. The unreviewed worksheet is insufficient to publish official English or Sinhala labels.
3. In **Authentication → Users**, use **Add user → Create new user** and enable **Auto Confirm User**. Create the exact emails below, one per account. Give each a unique generated password and store it in a password manager. Use direct creation instead of the email invitation action. Do not use real staff or student accounts.

   | Role | Email addresses |
   | --- | --- |
   | Technical Administrator | `administrator@edu-demo.example` |
   | Teacher | `teacher@edu-demo.example` |
   | Marker | `marker-1@edu-demo.example` through `marker-3@edu-demo.example` |
   | Student | `student-01@edu-demo.example` through `student-05@edu-demo.example` |

4. Paste the entire [development_seed.sql](seeds/development_seed.sql) into a new query and run it. The transaction checks all 10 confirmed accounts, links the roles and account setup records, and seeds the connected fixtures. You do not need to copy UUIDs or enter passwords in SQL. A missing account rolls the transaction back. Reruns insert missing fixtures and leave existing owned rows and first-run dates in place.
5. For PDF, marking, and results previews, complete the Storage step below, change `edupulse.accept_fixture_pdfs` to `'true'` at the top of a fresh copy of the development seed, and run the entire script again.
6. Run [verify_database.sql](seeds/verify_database.sql). The per-table report shows which fixtures were loaded. Browse the application as each role. For local hosted-Auth sign-in with synthetic users, follow the development-only settings and local privileged email code instructions in [Test Accounts](../docs/TEST_ACCOUNTS.md). The login code is under `.local-tools/edupulse-seed/otp/<project-ref>/<Auth-UUID>.json`. Find the UUID next to the user in the Dashboard. Use the existing first-login flow if prompted.

The fixtures include two batches (Grade 10 English and Grade 11 Sinhala), five student enrollments, paid/grace/overdue and complimentary cases, ten papers, marking and results scenarios, MCQ attempts, improvement package stages, attendance, and notifications. Analytics use the underlying records. Academic tags link to approved equation subtopics where available. The class recording uses a reserved demonstration address. No Zoom meeting, reminder delivery, or email delivery is simulated as an external success.

## Upload the sample PDFs

The seed uses actual Storage objects for paper downloads, scripts, and marking schemes. Without the uploads, the seed still loads non-file-dependent scenarios. To regenerate the 39 PDFs and their manifest locally, run `node scripts/database/generate-sql-editor-seeds.mjs --pdfs` at the repo root. This uses no credentials and also regenerates the four SQL files.

1. Open the generated `.local-tools/edupulse-sql-editor-five-students` folder. Its `manifest.csv` lists the bucket, exact object path, and byte size for every generated PDF.
2. In **Storage**, open each corresponding private bucket (`edu-documents` and `edu-quarantine`). Create the folder `edupulse-sql-editor-v1` inside each bucket and upload the files from the corresponding local folder. Keep exact filenames. Use only the generated PDFs. The seed checks bucket, path, and byte size. The size check is not a malware scan.
3. Rerun the development seed with the opt-in from step 5 above. Its SQL notice reports the number of matching objects and skipped PDF-dependent rows. Storage object access still follows the existing application rules.

## Remove the demo data before using this project for production

1. Stop development testing and ensure you have a recoverable backup. Confirm the Dashboard project reference, then run verification. If another seeder owns rows, use its original cleanup process before switching workflows. This script owns only its own tracked primary keys.
2. Open [cleanup_development_data.sql](seeds/cleanup_development_data.sql). Change the value `'STOP'` to `'REMOVE-EDUPULSE-SQL-EDITOR-V1'` in the SQL Editor copy and run the whole file. This deletes the owned rows and sessions for the matching synthetic accounts. It preserves schema, policies, functions, configuration, and academic reference data. An untracked dependency can stop and roll back the transaction. Review that dependency before deciding how to remove it. Testing actions may create further records or objects outside the original fixtures.
3. In **Storage**, remove only the manifest-listed files from each `edupulse-sql-editor-v1` folder. If workflow tests uploaded additional files, verify their synthetic ownership individually before removing them. Use the Storage UI so object contents and metadata are removed together.
4. In **Authentication → Users**, delete the exact synthetic emails from the account table above. Review any audit history and additional data produced by manual tests before launch. Keep real accounts unchanged.
5. Run verification again. All synthetic counts must be zero and the approved bilingual counts must be 57 topics, 227 subtopics, 114 topic labels and 454 subtopic labels. The verification report is a seed inventory and does not replace authenticated RLS or release testing.
6. Disable local demo authentication and, once the project is approved for production, use the cutover step below. Retire or disable any temporary SQL Editor seed snippets, and bootstrap only authorized real staff. Cleanup intentionally leaves the environment marker unchanged.

## Confirm the same-project cutover

After launch approval, zero synthetic counts, confirmed catalogue approval, and review of workflow-created data, run the following in a separate SQL Editor query. It refuses to switch a different or unmarked project or to proceed while tracked rows, synthetic accounts, or fixture files remain. Use the launch, security, and real account checks in the [production setup guide](../docs/PRODUCTION_DATABASE_SETUP.md). Its separate-project CLI steps are for separate deployments.

```sql
begin;
do $cutover$
begin
  perform pg_advisory_xact_lock(601257130);
  if exists (select 1 from private.dev_seed_rows)
    or exists (select 1 from private.batches where name like 'Demo Grade %')
    or exists (select 1 from auth.users where lower(email) like '%@edu-demo.example'
      or raw_app_meta_data->>'edupulse_seed' = 'edupulse-dev-v1')
    or exists (select 1 from storage.objects where name like 'edupulse-sql-editor-v1/%'
      or name like 'edupulse-dev-v1/%') then
    raise exception 'Synthetic data remains';
  end if;
  update private.database_environment set environment = 'production'
  where project_ref = 'mbiqpuvnapkvrmrvqygo' and environment = 'development';
  if not found then
    raise exception 'Expected the development marker for mbiqpuvnapkvrmrvqygo';
  end if;
end;
$cutover$;
commit;
```
