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
