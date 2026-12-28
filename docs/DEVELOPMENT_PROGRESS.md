# Development progress

The web and mobile foundation, shared UI, typed status API and Android sync remain in place. Work now runs with no external credentials.

| Slice | Implemented | Remaining |
| --- | --- | --- |
| Identity | Lazy browser, SSR and admin Supabase clients; verified bearer identity plus private session and privileged-state lookup; password hook, student admission, device replacement and activity tracking | Provisioning and first-password-change orchestration, hosted password hook verification, privileged email OTP, session management UI, refresh and native secure token storage |
| Batches and payments | Private tables, indexes, revocable staff roles and audited, idempotent manual settlement RPC; protected backend endpoint | Batch/student screens, obligation scheduling and initial enrolment transaction, payment history UI and hosted concurrency tests |
| Syllabus | Normalized schema and review worksheet for all 57 topics and 227 subtopics | Compare every displayed Sinhala label and source spelling before generating approved seed SQL |
| Exams | Draft schema for paper releases, assignments, quarantined documents, submissions, marker allocations and results; deadline window classifier | Authoring, content scanning, version promotion, marking forms and release workflows |
| Analytics | Exact threshold arithmetic and question difficulty over weighted eligible scores | Evidence selection, optional-question eligibility queries, release snapshots and charts |
| Media and classes | Canonical YouTube embed URLs, Zoom host validation and attendance streak calculation | Class CRUD, attendance and notification UI. Hosted Cron scheduling remains unverified. |
| Transactional email | Server-only Resend adapter with idempotent send requests | Real-account domain verification, Auth SMTP, delivery and bounce monitoring |
| Preview | Explicit development-only four-account previews on web and mobile with synthetic exam, marking, result release, payment, learning and activity workflows | Functional role workflows, native authentication, submissions and learning |
| Packages and operations | Private package, assessment, notifications and attention schema; frozen MCQ order, answer persistence, resume and score API | Package authoring and full stage progression, authorized retries and solution release, Attention Centre, encrypted backup execution, restoration and deletion controls |

The private tables remain closed to direct clients. Service-bearing integrations require configured hosted credentials at runtime. Demo mode uses synthetic records and tab-local state. It does not issue login sessions or write to any backend.

The PDF header and size check is an early rejection step. A separate scanner and parser must verify the complete quarantined object before any version becomes accessible. The private bucket migration supplies no direct browser or mobile read policy.

Additional implemented boundaries include student overview (batch-scoped, released results only), version-checked marking autosave, assignment-scoped signed quarantine uploads, PDF clean-document enforcement, an idempotent Zoom reminder job, and backup artifact manifests. Device-session issuance and login safeguards must be completed before authenticated workflows are exposed.

## Verification record

The migration chain ran against a standalone PostgreSQL 18 fixture with stub provider schemas. Synthetic SQL checks covered out-of-batch payment denial, idempotency, audit, restoration of paid access, reminder replay, student result visibility, upload quarantine, stale marking rejection, device replacement, lockout, and frozen MCQ resume and scoring. Hosted tests are prepared for execution with the isolated Supabase project. No hosted project was accessed.

The syllabus worksheet includes 284 ordered codes and candidate text in both languages. The seed generator rejects any row without source verification and does not load the worksheet.


Final application checks passed for ESLint, strict TypeScript, both production builds, 35 Vitest tests and eight Playwright tests. The browser suite exercises the cross-origin mobile status API, retry, unauthenticated payment and MCQ rejection, and marking practice. A production smoke run returned HTTP 404 for the demo route even with the demo flag set. Native Android asset sync is distinct from APK and device verification. The installed Capacitor version needs Android SDK 37, which was unavailable on this workstation. iOS has not been built on Windows.

The approved hosted plan must cover the Password Verification Attempt hook or an independently verified provider-side alternative. The migration does not enable the hook on any account.


## Live application entry point

The web home route now directs signed-out visitors to /login and admitted users to their role dashboard. The feature audit records the connected workflows and remaining implementation gaps. The mobile app has a static student sign-in and dashboard, with in-memory credentials and signed PDF quarantine uploads. The hosted project returned HTTP 200 for the public Auth settings check, which reported that public signup was enabled. No hosted rows, configuration, credentials, or migrations were changed during this check.

Teacher workflows now separate Zoom scheduling and recordings from the paid monthly Drive video library. The payment register filters by grade, batch, due month and settlement status. Notifications supports whole-batch announcements. Marker salary records use a private, role-scoped ledger. Papers consolidate status and lesson filters and group secondary submission actions. Hosted development migration, OAuth on a free Google account, scheduler setup, direct browser upload, authenticated playback and revocation remain pending.

Zoom scheduling uses one submit action and confirms success against the saved session in the selected batch. The hosted regression for duplicate submissions and scoped Upcoming visibility needs the authorized development database.

The teacher Zoom page defaults to all assigned batches, labels sessions by batch, and retains the explicit batch filter. The configured development API exposes the scheduling and Upcoming lookup functions. Seeded teacher credentials for that exact project were unavailable for the hosted scheduling check.

Teachers send and read whole-batch announcements in Notifications using the existing scoped history. Messages contains individual conversations. Private threads renew the submission identifier after a successful send so subsequent messages are stored independently.

Papers now starts from paper groups. Group creation opens a single PDF submission immediately for eligible students. The group workspace supports bulk assignment of reviewed files and release of all ready group results together after closing and verification. Legacy drafts remain editable in Group settings. The new SQL migration and hosted group workflow test are pending development database access.

Technical administration now has a system overview, searchable application audit, scoped session revocation, a backup and restore evidence register, in-app maintenance notices and an incident register. The dashboard records database and application data. External uptime monitoring, automated backup evidence ingestion and the permanent-batch purge remain operational dependencies. Hosted database verification is pending.

## Web interface redesign

Implemented the requested black-and-white web theme across authentication, role workspaces, and the synthetic demo. The update uses rounded glass surfaces, pill controls, and monochrome study imagery. Semantic feedback colors are retained for statuses and errors. Website design review is pending before the native app receives a corresponding redesign.

The web review follow-up centers the account screens and uses button-triggered dialogs for batch editing, learning access, deletion, class cancellation, and recording management. Green, red, and amber accents identify positive actions, destructive actions, and access warnings.
