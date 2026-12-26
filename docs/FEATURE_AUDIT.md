# EduPulse repository feature audit

The temporary home screen previously had no live login or portal routes behind it. The four role views were intentionally isolated synthetic demos. The database and backend contained useful primitives and versioned student APIs, but those did not constitute a connected LMS.

| Area | Connected now | Still required |
| --- | --- | --- |
| Web identity | Login, password recovery, first-login password replacement, email-code challenge, role redirect, guarded pages, session list and revocation | Hosted Auth policy, verified password hook, server and mail keys, owner provisioning, real email tests and idle warning UX |
| Mobile identity | Static student login and server-authorized dashboard; token held in app memory | Hosted student test accounts, secure native persistence, native lifecycle, first-login/recovery handoff and device tests |
| Teacher | Scoped outstanding payments with authenticated manual settlement; batch creation and Zoom scheduling | Student provisioning and management UI, batch roster and course weeks, obligation generation/history, attendance, paper authoring and result release |
| Student | Enrolled batch dashboard, eligible papers, released scores and entitled Zoom links; web and mobile PDF selection and signed quarantine upload; protected MCQ API | Scanner-driven acceptance and promotion, full report, class participation and learning UI |
| Marker | Anonymous active-assignment queue, protected draft SQL and demo practice | Production marking sheet, scheme and safely anonymized PDF delivery, allocation management, corrections and final submission |
| Technical administrator | Current role assignment counts, active-session controls and distinct guarded workspace | Account lifecycle UI, audit and security-event review, operational health, backups, verified restores and deletion |
| Learning and notifications | Versioned package schema, frozen MCQ attempts, score API, reminder job definition | Package authoring, content entitlement, stage progress, retry/solution governance and Attention Centre UI. The web notification inbox reads persisted recipient-only events. |
| Syllabus and analytics | Normalized syllabus schema, 284-row source review, category rules and bounded released-score projections | Approved bilingual seed, controlled-choice import, full official evidence aggregation, analytics and comparisons |

An unauthenticated web user now reaches /login. A user admitted into an application session is routed by the server-verified role. No role dashboard uses synthetic production data. The hosted database remains separate from local code verification.

## Teacher-to-student workflow review

| Workflow | Connected in the current app | Gap before release |
| --- | --- | --- |
| YouTube lessons | Resource schema supports YouTube links and a helper builds a privacy-enhanced embed URL. | Teacher add, preview, publish and unpublish screens. Student lesson library, entitlement checks on content delivery, playback on web and Capacitor. |
| Live Zoom classes | Teacher can schedule a future class with a Zoom URL. Web and mobile show the next eligible class and its link. | The current query filters by starts_at >= now(), so a fresh dashboard can hide a meeting immediately after it begins. Add a defined live join window, class history, recurring defaults, edit and cancellation, trusted recording links, and attendance screens. |
| Class notifications | A web inbox reads recipient-specific events. The optional Cron SQL enqueues in-app reminders. | Verify the schedule on hosted Supabase, cover class changes and cancellation, and connect the mobile inbox. |
| Transactional email | Privileged email codes use a server-only Resend HTTP adapter. Password recovery uses Supabase Auth. | Verify the sender domain, configure the two delivery paths, and test receipt with an authorized real inbox. Demo staff may use development-only password sign-in. Version 1 class reminders are in-app. |
| Manual payments | Teachers can confirm outstanding obligations. Settlement calls the scoped database operation. Protected access is derived from obligations and grace periods. | Verify the hosted teacher-to-student flow, first and recurring obligation generation, history, filters and summaries across all plans. |
| Private PDFs and assessment | Signed quarantine uploads, bounded student paper and result previews, anonymous marker queue, and a protected MCQ endpoint. | Complete teacher paper authoring and publication, scanning and promotion, marker workspace, results release, and web/mobile MCQ screens. |

### Intended experience

1. The teacher uploads approved video content to the class YouTube channel as unlisted and enables embedding. In EduPulse, the teacher chooses a batch or improvement package, adds a title and YouTube link, previews playback and publishes. EduPulse stores the video ID and metadata. A student opens Learning Materials or their assigned package, and the backend checks enrollment and access before returning the embed. An unlisted video URL can still be shared outside the LMS.
2. The teacher schedules the meeting in Zoom, then selects the batch and its recurring link or a class-specific link in EduPulse. The student's dashboard and class list show Join Zoom during the defined join window. After class the teacher records attendance and can publish a recording link with an expiry. Access rules govern the class history and recording. The client specification calls for a configurable three-month course-completion access period and continued access to released academic records afterward.
3. The app sends privileged authentication codes through the server-side Resend HTTP adapter. Supabase Auth sends password recovery through custom SMTP backed by Resend. Class, exam, and payment reminders use EduPulse notifications under the current Version 1 requirements.
4. The teacher verifies payment outside the application and records it against the correct obligation. The student sees their updated standing. Verify previously restricted access restores after settlement and that an unpaid student, a student from another batch, and an unauthorized staff user are denied protected content as applicable.

Prioritize the class join window and end-to-end class workflow, teacher publishing and student playback, then hosted payment and email acceptance checks. Verify both web and mobile wherever students use the feature. A schema, fixture, or API alone is insufficient evidence of a usable workflow.

### Implemented after the review

Migration 22 adds the student-facing live join window, teacher batch video publishing, cancellation notices, recording management, and payment history. The app assumes a two-hour class for live joining and recording eligibility. The new media query bounds post-course access to three months by default, with an optional batch-level database override. Package-specific lesson publishing still needs implementation.

Once the migration is applied, a teacher can open **Batches and classes**, add a YouTube lesson, save it unpublished or publish it, and manage a recording for a finished class. Students see published videos and eligible recordings on the web and mobile dashboard. Payment history appears on the teacher dashboard, and students can see their own recorded payments and due dates. These changes do not connect Resend, enable hosted Cron, or verify native video playback.

Migration 23 connects batch-level recurring Zoom links, per-class edits, immediate in-app change notifications, manual attendance, student attendance history teacher review of repeated-absence alerts, student class history and teacher-managed learning access extensions. The provisional attendance percentage divides Present by Present plus Absent. Confirm the denominator with the client before acceptance. Both migrations must be applied in order on the approved hosted development database.

Client acceptance is still open for account provisioning and enrolment, scheduled payment obligations and complete reporting, exam authoring, scan-driven submission acceptance, anonymous marking and results release, bilingual catalogue, performance analytics, improvement workflows, operational security and backup/restore. Database scaffolding and demonstration data are evidence of implementation progress, not acceptance of those workflows.

### Video library

After migration 24, teachers use **Video library** in the sidebar to search all their lessons, inspect the original YouTube link, and edit title, link, publication state, and batch access. A lesson can be shared with multiple assigned batches. Removal archives the EduPulse entry and does not delete the video on YouTube. Student **Video lessons** shows entitled published lessons with thumbnails and click-to-play embeds on web and mobile. Embedding still depends on the video settings in YouTube, and unlisted links can be copied outside EduPulse.

## Teacher, student, and marker workflow follow-up

- Migration 27 adds private two-person conversations. Each conversation is scoped to a batch and limited to a teacher and one enrolled student or assigned marker. Teachers can also send plain-text in-app announcements to one student or the active students in a selected batch. Teachers can review their recent sent announcements.
- Migration 28 adds the student Zoom schedule. It lists eligible upcoming sessions separately from recent class history and links to the recording library.
- Migration 29 adds a completed-batch Excel download. The workbook includes roster, payment totals and obligations, result versions with feedback, attendance, and package assignment records. Names are included where the identity has a recorded name. The export preserves source data and does not include credentials or PDF binaries.
- Students can open Payments for their own due dates, grace periods, and history. The automated payment access rules remain in place. A manual emergency restriction control and its relationship to the grace period remain to be agreed.
- The Sessions sidebar section remains available to all four roles for viewing logged-in devices and ending other sessions.
- YouTube records intended for LMS embeds must be embeddable and accessible to the intended students. A YouTube Private video generally requires viewers to be individually invited and authenticated by YouTube. Use Unlisted for link-based access where the client accepts its sharing limits.
- Remaining acceptance work includes end-to-end exam authoring, authenticated upload scanning and acceptance, assignment of anonymous scripts to markers, marked-file and score handback, teacher notification and simultaneous batch result release, and mobile communications screens.
- Automatic deletion after download conflicts with baseline DEL-001 through DEL-005. Confirm a client-approved retention change and deletion scope before implementing any irreversible automated deletion.

### Papers workspaces

Migrations 30 and 31 add the student upload and released-result workspace, teacher submission queue and anonymity review, marker-specific script downloads, structured marking with optional-question selection, optional marked PDF upload, and teacher review and batch release. Release requires the submission window to be closed, stored uploads to clear verification, and all current accepted scripts to be marked. Students receive a result notification only after release.

Production PDF scanning and promotion are separate dependencies. A real upload remains in private quarantine until an approved scanner verifies it and records acceptance or rejection. A teacher can see pending uploads but cannot assign them. An attached marked PDF is also quarantined until verification. Isolated workflow tests use clean synthetic records and simulate the scanner transition, so they do not verify real scanning or hosted Storage delivery. Teacher confirmation checks visible identifying information in answer scripts. Automated anonymization and metadata scrubbing, a full autosave and correction screen, and native mobile marking workflows are still open.

Migration 34 changes the marker-facing workflow to return the marked answer PDF and enter one total score. The server checks the total against the paper's configured maximum. If optional choices do not have the same maximum within a group, the paper needs an approved consistent maximum before total-only submission. Earlier question-level records and database functions are retained. The simplified flow does not generate new question-level analytics. The teacher scans the returned PDF before release.

Migration 36 adds the teacher release queue under Papers. It uses the same readiness rules as the release transaction, shows blockers separately, and supports full-paper release when all accepted submissions are ready or an explicit ready-only release. Missing submissions remain ungraded. Prior releases are preserved and retrying does not resend their notifications. Advisory quality-check sampling and released-result revisions are outside this workflow update.

Migration 37 groups papers by lesson and batch. Teachers create a lesson group, save and edit paper drafts with written instructions and deadlines, then publish to eligible students. The database records students already restricted at publication as Not assigned. The student, teacher and marker queues have scoped lesson filters. The teacher can review marks or directly publish a ready paper from the lesson-filtered release queue. Question-paper and marking-scheme file authoring, scheduled future publication and catch-up assignment are separate acceptance items.
