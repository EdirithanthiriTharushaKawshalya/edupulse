# Hosted database setup

Use separate hosted Supabase projects. Both environments apply the same ordered migrations. Only the isolated development project is eligible for synthetic seeding. The CLI never falls back to a linked or local database, and project references must differ.

## Required operator configuration

Provide variables through the local secret environment. Templates are in the repository root .env.example. Keep API and database secrets outside Git and command arguments.

| Purpose | Variables |
| --- | --- |
| Development Postgres | SUPABASE_DEV_PROJECT_REF, SUPABASE_DEV_DB_URL, optional SUPABASE_DEV_SSL_ROOT_CERT |
| Development Auth and Storage fixture creation | SUPABASE_DEV_SECRET_KEY, the rotated server secret from the same project |
| Production Postgres | SUPABASE_PROD_PROJECT_REF, SUPABASE_PROD_DB_URL, optional SUPABASE_PROD_SSL_ROOT_CERT |
| CLI migrations | SUPABASE_ACCESS_TOKEN, the authorized operator's management token |
| Web runtime | NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, server-only SUPABASE_SERVICE_ROLE_KEY and EDUPULSE_AUTH_SECRET |

Use PostgreSQL 17+ psql with a direct database or session pooler connection on port 5432. The runner checks that the hostname and database username match the expected project reference and requires TLS certificate and hostname verification. It keeps Postgres credentials in the child process environment. Dashboard API keys do not replace the Postgres connection details.

## Initialize the authorized development project

```powershell
npm run db:migrate -- --environment=development
npm run db:migrate -- --environment=development --apply --confirm-ref=DEVELOPMENT_REF
npm run db:seed:reference -- --environment=development --confirm-ref=DEVELOPMENT_REF --controlled-only
npm run db:seed:dev -- --environment=development --confirm-ref=DEVELOPMENT_REF
npm run db:verify -- --environment=development --expect-dev-fixtures
npm run test:db
```

Replace DEVELOPMENT_REF with the approved reference. The first migration command is a remote dry run. The apply step records the development marker after successfully applying tracked migrations. Never select a production project here. If SQL Editor was used earlier, review and reconcile the CLI migration history before applying. The CLI does not replay or repair historical migrations automatically. The project marker is also verified independently from the confirmation argument on every seed or cleanup.

Use --controlled-only only while bilingual labels await review. The full verification intentionally remains incomplete until the reviewed official reference is installed. The seed never reads the review worksheet automatically. See [seed data guide](SEED_DATA_GUIDE.md), [account details](TEST_ACCOUNTS.md) and [manual test checklist](TESTING_CHECKLIST.md).

Before hosted sign-in, disable public and anonymous sign-up in Supabase. Password-hook verification applies to ordinary accounts. A narrowly scoped Next.js development switch allows only the tagged synthetic Auth users on the marked development project to use local OTP delivery.
