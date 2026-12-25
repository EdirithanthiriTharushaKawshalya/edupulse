# Production database initialization

For the current same-project transition, follow the [SQL Editor seed and cutover guide](../supabase/SQL_EDITOR_SEED_GUIDE.md). The CLI workflow below applies when using a separate owner-approved production project with a distinct project reference. Configure SUPABASE_PROD_PROJECT_REF, SUPABASE_PROD_DB_URL and the production TLS root if needed. Keep production Auth and Storage credentials separate from development.

After approval, inspect the production project and the migration dry run before applying:

```powershell
npm run db:migrate -- --environment=production
npm run db:migrate -- --environment=production --apply --confirm-ref=PRODUCTION_REF
npm run db:seed:reference -- --environment=production --confirm-ref=PRODUCTION_REF --catalogue=path/to/approved-catalogue.json
npm run db:verify -- --environment=production
```

The production reference command requires the reviewed bilingual catalogue, and the database environment marker must match. The migrations create the private Storage buckets, RLS and required functions. The seed imports roles, controlled reference options and the approved catalogue. Synthetic operations and cleanup reject production.

Review sign-up restrictions, recovery callback origins, hosted password lockout controls, private Storage operation and privileged email OTP before launch. Enable only approved scheduled tasks using the reviewed SQL under supabase/jobs after development verification. Provision the real initial Administrator and Teacher through the [secure account bootstrap](../supabase/ACCOUNT_BOOTSTRAP.md), with independent credentials and owner approval.

Verify that the production report contains 57 topics, 227 subtopics, 114 topic translations, 454 subtopic translations, two private buckets, no client-readable private tables, no missing migrations and zero synthetic Auth accounts, batches or Storage fixtures. Separately verify application permissions and workflows in the authorized hosted development project. Never apply a synthetic seed as part of production verification.
