# Hosted Supabase

Use the owner-approved hosted development project with synthetic data. Web and mobile share its Auth, database and private Storage through the web backend. Maintain separate hosted project settings and credentials for production. The root CLI config records application settings and seed paths. Hosted project policies take effect when configured in its dashboard or explicitly applied by an authorized operator.

## Development project settings

Use the Supabase HTTPS project URL and publishable key in apps/web/.env.local. Disable public and anonymous sign-up. Require at least eight characters including lowercase, uppercase, digits and symbols. Keep the private schema outside Data API exposure. Set the Auth site and allowlisted redirect URLs to the corresponding environment. Configure Resend SMTP for account mail with a verified sender domain and server-side credentials.

Use an explicitly named development target when reviewing migrations. Review with npm exec -- supabase db push --remote=<development-project-ref> --dry-run. Apply only reviewed migrations to that development project. SQL under migrations is the schema source of truth. Load reference seeds after catalogue verification, using the configured ordering.

If you are initializing a fresh project through the Dashboard, see the [SQL Editor sequence](SQL_EDITOR_SETUP.md).

## Hosted permission tests

Use PostgreSQL 17 or newer psql with TLS certificate verification. Set SUPABASE_DEV_PROJECT_REF to the authorized development project reference and SUPABASE_DEV_DB_URL to its direct or session pooler connection string. Provide these via a secure local environment. SUPABASE_DEV_SSL_ROOT_CERT optionally points at the project's trusted CA file. Use the direct endpoint on an IPv6-capable network or the session pooler on IPv4. The test runner checks that the hostname and database user match the development reference, and passes credentials through the process environment. It runs the checked-in transaction-scoped pgTAP test and requires all assertions to pass.

Run npm run test:db after applying the migration to that isolated project. Hosted SQL checks require authorized database credentials and are separate from CI application checks.

Supabase Cron definition for Zoom reminders is in supabase/jobs/zoom-reminders.sql. Enable the Cron extension in the isolated hosted development project, review the target, then apply that file as the database owner after the migrations. Test the 24-hour and one-hour windows, replay, rescheduling and cancellation. This job writes in-app events only.
