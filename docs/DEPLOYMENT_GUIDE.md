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
