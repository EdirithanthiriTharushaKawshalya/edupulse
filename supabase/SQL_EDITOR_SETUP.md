# Initialize a fresh hosted development database

Use this order on the intended development project. Confirm the project reference in the dashboard and make sure you are starting with a fresh EduPulse schema. Keep database passwords and API keys out of SQL Editor queries.

The preferred workflow is the Supabase CLI because it records applied migrations. The SQL Editor procedure below is an alternative. Applying SQL through the editor bypasses the CLI migration history. Keep a record of the successfully applied versions and reconcile that history before switching to CLI deploys. If any migration errors, stop at that file and investigate before continuing.

## SQL Editor sequence

Open a new query for each file, paste the **entire file**, and run it. Run each migration once, in this order. If the first 15 were already applied, verify that history and continue with file 16; replaying earlier create statements can fail.

1. [20261225000000_private_role_registry.sql](migrations/20261225000000_private_role_registry.sql)
2. [20261225001000_batches_and_manual_payments.sql](migrations/20261225001000_batches_and_manual_payments.sql)
3. [20261225002000_syllabus.sql](migrations/20261225002000_syllabus.sql)
4. [20261225003000_session_boundary.sql](migrations/20261225003000_session_boundary.sql)
5. [20261225004000_papers_and_private_documents.sql](migrations/20261225004000_papers_and_private_documents.sql)
6. [20261225005000_learning_and_notifications.sql](migrations/20261225005000_learning_and_notifications.sql)
7. [20261225006000_submission_guards.sql](migrations/20261225006000_submission_guards.sql)
8. [20261225007000_class_reminders.sql](migrations/20261225007000_class_reminders.sql)
9. [20261225008000_student_overview.sql](migrations/20261225008000_student_overview.sql)
10. [20261225009000_marking_autosave.sql](migrations/20261225009000_marking_autosave.sql)
11. [20261225010000_upload_intents.sql](migrations/20261225010000_upload_intents.sql)
12. [20261225011000_password_verification_hook.sql](migrations/20261225011000_password_verification_hook.sql)
13. [20261225012000_student_session_admission.sql](migrations/20261225012000_student_session_admission.sql)
14. [20261225013000_frozen_mcq_attempts.sql](migrations/20261225013000_frozen_mcq_attempts.sql)
15. [20261225014000_mcq_answer_persistence.sql](migrations/20261225014000_mcq_answer_persistence.sql)


16. [20261225015000_web_authentication.sql](migrations/20261225015000_web_authentication.sql)
17. [20261225016000_web_dashboards.sql](migrations/20261225016000_web_dashboards.sql)

18. [20261225017000_teacher_workspaces.sql](migrations/20261225017000_teacher_workspaces.sql)

19. [20261225018000_notification_inbox.sql](migrations/20261225018000_notification_inbox.sql)

20. [20261226000000_database_environment_and_seed_references.sql](migrations/20261226000000_database_environment_and_seed_references.sql)

21. [20261226001000_development_staff_password_login.sql](migrations/20261226001000_development_staff_password_login.sql)

22. [20261226002000_class_and_video_workflows.sql](migrations/20261226002000_class_and_video_workflows.sql)

23. [20261226003000_zoom_schedule_and_attendance.sql](migrations/20261226003000_zoom_schedule_and_attendance.sql)

## After the migrations

- Confirm the two private buckets and the app schema exist. Use the read-only query below.
- In Auth settings, disable new public and anonymous signups, set the agreed password policy, and configure the development site and allowed redirect URLs. Leave the password verification hook unactivated until its hosted prerequisites and behavior are verified.
- Leave the bilingual seed worksheet out of SQL Editor. It still needs source verification before an approved data import.
- Leave the Zoom Cron job for later. Review it and enable it only after installing Supabase Cron and validating reminder behavior in development.
- The checked-in SQL tests are separate from setup. Run them against the development project with the hosted test workflow, after applying the migrations. This requires the database connection string, which is separate from the API keys.
- Follow the [account bootstrap checklist](ACCOUNT_BOOTSTRAP.md) before testing sign-in. The migrations do not create login accounts.

```sql
select count(*) as private_table_count
from pg_tables
where schemaname = 'private';

select id, public
from storage.buckets
where id in ('edu-documents', 'edu-quarantine')
order by id;
```

Both bucket rows should show public = false.

[Supabase migration workflow and tracking](https://supabase.com/docs/guides/deployment/database-migrations)
