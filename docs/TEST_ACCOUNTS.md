# Development test accounts

The Admin API creates these identities only after authorization for the hosted development project. The password is generated independently for each identity and saved to .local-tools/edupulse-seed/<development-project-ref>.json, an ignored file. No password is committed or printed. Keep the workspace private and use its filesystem permissions or owner-managed secret storage.

| Role | Email |
| --- | --- |
| Technical Administrator | administrator@edu-demo.example |
| Teacher | teacher@edu-demo.example |
| Marker | marker-1@edu-demo.example through marker-3@edu-demo.example |
| Student | student-01@edu-demo.example through student-20@edu-demo.example |

The first ten students are in Demo Grade 10 English. The next ten are in Demo Grade 11 Sinhala. For example, student-05 is within the payment grace period, student-15 is suspended, student-02 is complimentary, and student-03 is on the full-course plan.

Use the regular web sign-in route. The synthetic fixtures start with valid temporary test credentials and a completed account-setup record so dashboard testing is possible immediately. Use a separately provisioned synthetic identity to test the first-login password-change procedure. Never use a real participant's details.

In apps/web/.env.local set EDUPULSE_DEV_AUTH=true and EDUPULSE_DEV_AUTH_PROJECT_REF to the explicitly marked development project. The synthetic login flow checks all of the following: Next.js development mode, the configured project hostname, the database development marker, the reserved email domain and the Auth-owned seed metadata. The real password, application role, session cap and email-code verification still run. For a privileged account, read the code from .local-tools/edupulse-seed/otp/<ref>/<auth-user-id>.json. The Auth UUID is in the local credential manifest. The code expires, and no real email is sent. Synthetic recovery does not send recovery mail.

The mobile browser/native workspace supports student accounts only. Student sessions are kept in memory. Configure the mobile client for the development web API origin before testing it. A normal production build cannot use the development authorization mode or OTP capture.

## Password-only synthetic staff access

For the hosted development project, run the migration [20261226001000_development_staff_password_login.sql](../supabase/migrations/20261226001000_development_staff_password_login.sql) once in SQL Editor, after the database environment and seed reference migration. Set EDUPULSE_DEV_PASSWORD_ONLY_STAFF=true in apps/web/.env.development.local, then restart the web server. The teacher, marker and administrator demo accounts can then sign in with their existing email and password. The original email-code flow stays available when the setting is absent or the migration has not been applied. Only tagged synthetic accounts on the approved development database qualify.
