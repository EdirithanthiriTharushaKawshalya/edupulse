# Deployment guide

Deploy apps/web as the sole Next.js server, from the shared npm workspace lockfile. Build apps/mobile separately as static files and sync those files into Capacitor. The API uses the deployed web origin over HTTPS. A release needs verified hosted policy enforcement and native device tests.

## Stage and verify

- Prepare the hosted development services using the external services checklist. Keep staging data synthetic.
- Run linting, strict type checks, Vitest, Playwright, both application builds and native sync from the repository root.
- Review and test migrations against the intended isolated hosted target. Confirm Auth settings, restricted functions, private buckets and no anonymous access to app data. Verify deployment rollback compatibility before applying migrations.
- Deploy the web candidate only after approval. Store secrets in server environments. Disable development demo mode. Separate production and staging origins and provider credentials.
- Set the mobile API origin to the correct hosted web origin before building. Test Android with the supported SDK and Android Studio. Use macOS and Xcode for iOS. Approve identifiers and signing separately.
- Rehearse rollback, monitoring, off-site restoration and deletion. Verify backup and PDF scanning acceptance gates before production release.

## Current release gates

Hosted Auth, database and storage have not been verified. End-to-end provisioning, privileged email OTP, exact session limits and scanner integration are incomplete. The syllabus worksheet needs human review. Android APK and iOS device results remain pending. See DEVELOPMENT_PROGRESS.md and the requirements matrix for code and test coverage.

## Off-site backup verification

The artifact manifest tool produces SHA-256 checksums and sizes for a finalized backup directory. Run node scripts/backup-manifest.mjs create <artifact-directory> and store the JSON beside the protected copy, outside the directory being hashed. Run node scripts/backup-manifest.mjs verify <restored-artifact-directory> <manifest-file> before an isolated restore. Protect the manifest through the same trusted storage controls as the artifacts. Checksums prove byte equality against that trusted manifest. They do not establish data completeness, encryption or recoverability.

A production backup process still needs an approved encrypted export for the database and private Storage objects, a protected off-site destination, key custody, scheduled failure alerts and recorded monthly restorations. Resolve batch deletion and backup retention with the owner before enabling a deletion workflow.

## Vercel authentication checklist

Use the Next.js framework preset and `apps/web` as the Vercel Root Directory. Allow the build to use shared workspace sources and the repository npm lockfile. The ignored local environment files are for local development. Configure the following under **Vercel → edupulse-web → Settings → Environment Variables** for Production and for any Preview that should allow sign-in. Use the intended Supabase target for each environment.

| Name | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | HTTPS origin of the intended Supabase project, without a path |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key from that same project |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase secret or legacy service role key from the same project |
| `EDUPULSE_PASSWORD_HOOK_VERIFIED` | Set to `true` only after the hosted Password Verification Attempt hook is configured and its lockout behavior is verified |
| `EDUPULSE_AUTH_SECRET` | At least 32 random characters for signing initial password flows and digesting privileged verification codes and recovery request rate-limit identifiers |
| `EDUPULSE_APP_URL` | Canonical HTTPS origin for this deployment |
| `RESEND_API_KEY`, `TRANSACTIONAL_EMAIL_FROM` | Staff email codes only. Use a server-only Resend key and verified sender address |

Configure the Supabase Auth Site URL to point to this deployment. The student dashboard login uses neither SMTP, Resend, nor backup credentials. Hosted login requires a confirmed Auth user with an application role and initialized account state. Reserved `@edu-demo.example` identities are local-dev only, including when the Vercel deployment is a Preview.

The hook SQL is in [migration 12](../supabase/migrations/20261225011000_password_verification_hook.sql). Select `public.edupulse_password_attempt` in the Supabase Password Verification Attempt hook setting and verify with an approved test account. If the hosted plan does not offer that hook, get a client decision before changing the lockout implementation or provider configuration. The environment flag records verification and cannot enable the hook.

After updating Vercel environment variables or deploying these code changes, create a new deployment in the affected scope. Search **Vercel → Logs** for `[EduPulse auth]`. Entries use stage names, approved error codes, and status only. `synthetic-login-outside-development` is the demo policy, `password-hook-unverified` is the real-account configuration gate, and `web-account-state` or `admit-student-session` isolates a database/session problem. An HTTP 200 for a Server Action can carry a form error. An HTTP 304 for the forgot-password page is a cache response.

## Administrator-managed account recovery

Apply the account recovery migration to the authorized development project before testing the public form and the Technical Administrator inbox. Test with synthetic accounts. The app does not exchange codes from old recovery links.

In each hosted project, configure the Supabase Auth **Reset password** email template with the contents of [recovery.html](../supabase/templates/recovery.html). Use the subject **Contact EduPulse for account recovery** and verify that the configured Site URL points to the EduPulse web app. Keep confirmation URLs, tokens, and token hashes out of this template. If a Send Email Hook handles recovery mail, apply the same token-free message there. Verify the hosted provider sends only the support page link before enabling this recovery workflow for real accounts. Apply production Auth settings only after release authorization. [Supabase Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

Technical Administrators verify the requester through the established support channel, handle the account through the authorized account management process, and mark the inbox request handled. The inbox does not ask for a password or verification code.
