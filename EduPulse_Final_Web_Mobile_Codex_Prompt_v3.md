# EduPulse — finalized web + mobile Codex implementation prompt (v3)

Place this file at the repository root and the three original specification PDFs under `docs/client-specs/`. Ask Codex to read the entire file and all three PDFs before developing. This v3 brief supersedes earlier v1/v2 technical prompts and the web-only restriction: the developer reports a newly requested mobile app. Preserve all approved business requirements. Record the mobile scope as a change to the original PDFs, which explicitly excluded native apps. Confirm launch platforms and role coverage with the client; the working implementation assumption is student-first mobile UX with Android first on Windows and an iOS-compatible architecture. Web retains all four roles. Do not claim approval for unconfirmed scope, or promise iOS release without macOS/Xcode and review.

---

You are the lead software architect, senior full-stack engineer, security engineer and QA lead responsible for delivering EduPulse, a production-quality, mobile-first O/L Mathematics learning, assessment and intervention platform for a Sri Lankan teacher. The teacher currently has about 20 students. Launch for that scale, while retaining the client specification’s 150–200 student planning target and test at 200 active students. Build a cost-conscious modular backend with two Next.js frontend build targets in a single npm workspace repository, not a generic LMS template.

## 1. Start with the actual client requirements

Locate and read all pages of:
- EduPulse_System_Requirements_and_Design_Specification_v1.2.pdf
- EduPulse_Database_Design_Specification_v1.2.pdf
- EduPulse_Data_Tagging_and_Seed_Catalogue_Specification_v1.2.pdf

If any file is unavailable, ask for it before implementing affected features. Extract text with a PDF tool and inspect tables, diagrams and Sinhala strings visually where extraction is imperfect. Never treat the extracted Sinhala text as verified until compared against the source. Read existing repository files and AGENTS.md before altering them. Preserve existing work and use the existing package manager; if greenfield, use npm and a lockfile.

Treat the system specification as the functional baseline, the database document as the logical data baseline, and the seed catalogue as the authoritative taxonomy and controlled-choice addendum. The database's stated 84 core tables and 13 views may be represented by functionally equivalent documented structures; the tagging addendum adds two MCQ tagging bridges. Do not blindly reproduce duplicated auth tables when the provider owns them. Record every mapping. The documents' proposed languages and literal physical tables are flexible; business rules, security, roles, calculations, retention and acceptance criteria are not. Do not silently modify mandatory requirements or pretend incomplete functionality passes.

Before writing feature code, create:
- docs/REQUIREMENTS_TRACEABILITY.md (every requirement ID, source section, planned implementation, test, status and unresolved dependency; explicitly map AC-01 through AC-27)
- docs/ARCHITECTURE.md (data flows, trust boundaries, ERD, integrations, deployment topology, failure modes, costs and scaling)
- docs/SCHEMA_MAPPING.md (all table/view mappings including additional bridges and provider-owned records)
- docs/DECISIONS_AND_QUESTIONS.md (ambiguities, recommendation, approval status, consequences)
- docs/DELIVERY_PLAN.md (phased tasks, exit criteria, release gates and owner responsibilities)

Inspect current official service documentation before committing to an integration. Continue with reversible, unambiguous local development while logging decisions; stop before irreversible or security-critical choices needing approval. Do not deploy, buy services, create external accounts or process real student data without owner authorization.

## 2. Finalized technology and architecture

Decisions made in discussion with the developer:
- One npm workspace monorepo, two Next.js applications: apps/web is the full-stack website and only backend runtime; apps/mobile is a Next.js static-export client packaged with Capacitor. React is integral to Next.js, not a separately chosen website framework. Avoid Vite/React Native/Flutter or a separate backend; no AWS server, Prisma or local database runtime.
- Supabase Pro is the intended managed database/auth/document storage platform; use isolated hosted Supabase development with synthetic data.
- Vercel is the chosen Next.js host. Developer wants to minimize startup cost and intends to upgrade around 100 students; Hobby may only be used for eligible non-commercial personal use. Do not deploy this paid client service on Hobby even at 20 students. Use a commercial-permitted plan (Vercel Pro or an owner-approved alternate), budget before launch. Upgrading hosting does not require application redesign.
- YouTube unlisted is the initial video provider. It does not guarantee confidentiality or access revocation once a URL is known. Get written owner acceptance of this limitation before protected video delivery. Store provider references, not files; keep the media service replaceable. Do not purchase Bunny or any other video hosting now.
- Live classes through manually maintained Zoom links; client owns Zoom account. Resend/custom SMTP for auth-related mail. Manual payments only in this version; retain a clear path to future PayHere or another approved gateway alongside manual payments. No gateway credentials, checkout, integration, or card collection in this version.
- Supplement managed backups with encrypted off-site storage (e.g. Cloudflare R2), subject to retention/deletion approval; PDF scanning and backup execution need an appropriate dedicated/managed runtime if serverless limits prevent secure execution. No separate always-on server by default; evaluate this narrow need before launch.

- Both apps: Next.js App Router, strict TypeScript, Tailwind CSS, shadcn/ui and lucide-react. Web uses Server Components by default; interactive components only as needed. Web route handlers / server actions call a single server-side feature service per operation. The mobile Next.js build is static-export-only (output: export, trailingSlash: true, images.unoptimized: true, no server features or Cache Components); it calls authenticated versioned web HTTPS API endpoints at runtime. Use shared UI/domain types, schemas and API client; never export server files or secrets to mobile.
- Supabase managed PostgreSQL, Auth and private Storage for PDFs and ordinary resources. Use Supabase CLI SQL migrations as schema source of truth; generated database types and supabase-js/@supabase/ssr. Use SQL RPC for atomic operations and constraints; avoid Prisma unless the existing repository requires it and one migration authority is explicitly established. Do not expose service-role credentials or bypass RLS with arbitrary client inputs.
- Zod for validation; React Hook Form; TanStack Table for operational tables; Recharts for progress/analytics; PDF.js for PDF preview; KaTeX for formulas using sanitized content; CSV and XLSX parsing with preview/validation. Noto Sans Sinhala or similar Unicode-capable font. Use libraries only when necessary and pin supported versions.
- Supabase Cron triggers PostgreSQL-backed durable scheduled jobs/outbox for deadlines, payment/access state, reminders, notifications, retries, retention and backup checks. Use small bounded transactional SQL operations or authenticated server-side runners where appropriate; workers for scans/backup remain isolated. Do not run open-ended background work inside a Next.js request. Use idempotency keys, safe claims, backoff, leases, recovery and dead-letter monitoring. Authorization at the time of each request is mandatory even if jobs are delayed.
- Deploy the Next.js application server and frontend together on Vercel using an eligible plan, with region near the Supabase database selected after latency testing. Use scoped environment variables, rollback, usage alerts and monitoring. PDF scans and backup tools may need a separate managed job or isolated compute runtime; prototype and validate before production. Avoid a separate permanent VPS/API by default. No Kubernetes, separate Nest/Express API, Redis, Kafka or AI API.
- Private Supabase Storage for PDFs; direct resumable browser uploads using narrowly authorized upload intents rather than proxying 25 MB files through Vercel Functions. Video provider abstraction: YouTube unlisted for conceptual videos, optionally teacher-managed Zoom recording links. Store a validated video ID/provider and metadata; embed using a controlled player and lazy loading. No downloading, extracting or scraping YouTube videos; do not pretend an LMS entitlement prevents URL forwarding. Future signed-video provider only if approved. Never use public permanent URLs for private documents or store binary files in SQL. Resend/custom SMTP for invitations, email OTP and password reset, with checked sending limits. Automated general reminders are in-app only.
- CI: GitHub Actions linting, typecheck, unit/integration/E2E tests, migration validation, dependency/secret scanning, builds and release process. Hosted Supabase only, using synthetic fixtures in the isolated development project and separate production credentials and data. Provide .env.example, README, deployment/backup/restore runbooks, and no committed secrets.

### Feature-first monorepo structure

One Git repository, one npm lockfile, isolated app builds; no duplicate business logic. Target structure (create only needed files as features arrive, not hundreds of empties):

```text
edupulse/
├── apps/
│   ├── web/                        # Next.js website AND only backend runtime
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/
│   │   │   │   ├── (portal)/
│   │   │   │   │   ├── student/
│   │   │   │   │   ├── teacher/
│   │   │   │   │   ├── marker/
│   │   │   │   │   └── admin/
│   │   │   │   ├── api/v1/         # stable authorized mobile HTTP API
│   │   │   │   ├── api/internal/   # authenticated job callbacks
│   │   │   │   ├── layout.tsx
│   │   │   │   └── globals.css
│   │   │   ├── features/           # feature modules, server/ private to web
│   │   │   │   ├── auth/
│   │   │   │   ├── batches/
│   │   │   │   ├── students/
│   │   │   │   ├── payments/
│   │   │   │   ├── syllabus/
│   │   │   │   ├── papers/
│   │   │   │   ├── submissions/
│   │   │   │   ├── marking/
│   │   │   │   ├── analytics/
│   │   │   │   ├── results/
│   │   │   │   ├── packages/
│   │   │   │   ├── classes/
│   │   │   │   ├── notifications/
│   │   │   │   └── administration/
│   │   │   ├── components/{ui,layout,shared}/
│   │   │   ├── lib/{supabase,auth,env,email,storage,video,jobs}/
│   │   │   └── proxy.ts            # supported web-only auth convention
│   │   ├── public/
│   │   └── next.config.ts
│   └── mobile/                     # Next.js static client + Capacitor
│       ├── src/
│       │   ├── app/
│       │   │   ├── (auth)/
│       │   │   ├── dashboard/
│       │   │   ├── papers/
│       │   │   ├── submit/
│       │   │   ├── learning/
│       │   │   ├── progress/
│       │   │   ├── classes/
│       │   │   ├── notifications/
│       │   │   ├── account/
│       │   │   ├── layout.tsx
│       │   │   └── globals.css
│       │   ├── features/
│       │   ├── components/
│       │   └── lib/{auth,native,api}/
│       ├── public/
│       ├── android/                # generated by Capacitor (commit native source)
│       ├── ios/                    # generated on macOS if iOS scope approved
│       ├── out/                    # generated static build; ignore in Git
│       ├── capacitor.config.ts     # webDir: out, no production remote server.url
│       └── next.config.ts          # static export ONLY here
├── packages/
│   ├── ui/                         # portable components and design tokens
│   ├── types/                      # generated DB types + public DTOs
│   ├── validation/                 # shared Zod contracts and pure domain rules
│   └── api-client/                 # versioned HTTP client; injected token provider
├── docs/
│   ├── client-specs/
│   ├── ARCHITECTURE.md
│   ├── REQUIREMENTS_TRACEABILITY.md
│   ├── SCHEMA_MAPPING.md
│   ├── DECISIONS_AND_QUESTIONS.md
│   └── DELIVERY_PLAN.md
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   ├── seed-data/
│   └── tests/
├── tests/{unit,integration,e2e,load,mobile}/
├── scripts/
├── .github/workflows/
├── .env.example
├── AGENTS.md
├── package.json                    # private npm workspaces apps/*, packages/*
├── package-lock.json
└── README.md
```

Create valid workspace package manifests and exports for shared packages only when needed; pin compatible React/Next dependencies, ensure both Next configs transpile shared TS sources, Tailwind scans shared components, and no duplicate React installation. UI packages must remain compatible with both web browser and native WebView; isolate router, cookie and native dependencies behind adapters. Keep all sensitive services in apps/web, not shared packages.

Within each populated feature, colocate domain-specific UI, types, schema and server logic. Example:
`features/marking/components/`, `features/marking/domain/calculations.ts`, `features/marking/server/service.ts`, `features/marking/server/repository.ts`, `features/marking/server/actions.ts`, `features/marking/schemas.ts`. Add layers only when their responsibility warrants them. Pure domain calculations must not import React, Next.js, Supabase or infrastructure. Server modules own authorization, transactions and persistence; use server-only markers and never barrel-export server code into client bundles. Web route files and Server Actions compose feature services rather than contain every query. Mobile must call a versioned HTTPS contract (for example GET /api/v1/student/dashboard, POST /api/v1/submissions/upload-intents); do not call Server Actions from the app binary. For mutations, the web form and mobile HTTP route invoke the same authoritative service, not duplicated implementations. Use stable DTOs, validation, pagination, error codes, version compatibility and explicit deprecation. Support web cookie auth and verified mobile bearer access tokens at the server, with role, batch, session/OTP and payment checks common to both. No public service role key or trusting client-provided user IDs. Shared components remain domain neutral. Expose a narrow feature interface where useful and avoid circular dependencies. Never define a second API for the same action unless required.

### Performance standards

- Prefer Server Components for web dashboard and page data. Mobile routes use build-time shells + runtime authenticated fetch; no real student data or secrets in static assets. Client components for forms, PDF viewer, interactive graphs and player only; code-split heavy widgets and PDF.js worker. Render video embeds on demand to reduce mobile bandwidth. Do not load large assets, complete histories or unbounded lists upfront.
- Paginate and filter at PostgreSQL; select explicit columns, avoid N+1 requests; index actual join/filter and scheduling patterns, measure queries with EXPLAIN ANALYZE in development. Use connection pooling where necessary. Preserve exact decimal marks and LKR numeric amounts.
- No global client store or React Query by default. Introduce scoped client state only when demonstrably beneficial. Ensure autosave debounce and version/conflict handling; preserve unsaved data safely through network failures without exposing PII in persistent client caches.
- Use request-level deduplication and carefully scoped caching only for safe content. Never share cached personalized data between students or cache stale access/role state. Revalidate relevant pages after approved mutations. Keep authorization server-side and not just in proxy/middleware.
- Use indexed dashboard summaries and idempotent background jobs; avoid synchronous heavy report recalculation inside every dashboard read. Test realistic concurrent submission and marking/autosave flows at current 20 and target 200 students. Measure actual timings, payloads, error rates and query plans before optimization claims.
- Use strict TS, no unsafe casts as routine, Zod schemas for untrusted input, consistent typed error/result shapes, deterministic unit tests and least-privilege credentials. Do not claim performance or security without testing.

## 3. Roles and interface

Build four real role-specific dashboards and route groups with server-authorized scoped queries:
- Student: mobile-first dashboard, this week's paper and upload flow, deadlines/status, next Zoom, recordings, released results and My Progress line chart, active packages, attendance, notifications, access/payment status, session settings. A suspended student can sign in but cannot access protected academic content through the application; show teacher WhatsApp contact. Already copied unlisted YouTube links may remain externally playable, an explicit limitation needing owner approval. Post-course expiry retains released academic records as specified.
- Teacher: batch/week/syllabus setup, individual and bulk enrollment, payments/grace dashboard, paper and marking-form builder, submission reports, marker workload/availability, allocation and reassignment, review/release queues, result revisions, cohort difficulty/weakness analytics, package library/assignment/monitoring, Zoom/attendance, Attention Centre, history and approved deletion request.
- Marker: anonymous assigned script queue, continue/returned/complete states, workload, split-view PDF/marking scheme/structured form with keyboard-first entry, totals, autosave status, feedback, reupload issue and submission. No student PII, identity joins, payment or past performance.
- Technical Admin: security/system logs, account and session management, backup/restore and uptime status, storage capacity, alerts, maintenance, support incidents, dual-control deletion approval. No normal academic or payment mutations.

Research these professional LMS workflow references before design:
- Canvas Dashboard: https://community.instructure.com/en/instructure/kb/articles/664620 — discoverable course navigation and task/status prioritization.
- Moodle Dashboard: https://docs.moodle.org/503/en/Dashboard — course overview, progress, upcoming deadlines and calendar.
- Canvas grading workflow: https://community.instructure.com/en/instructure/kb/articles/662775-what-is-speedgrader — document inspection and rubric-style assessment in one work area.

Use these only as functional and usability references, not templates or UI clones. Build an original EduPulse design, with unique component composition, spacing, icons, typography and colors; no copied proprietary screenshots, logos, exact layouts, brand assets or university branding. Document the references and what usability lessons were applied. Propose a restrained academic palette (deep ink/navy, blue accent, white/cool neutral workspace, accessible state colors; change when teacher supplies brand). Use an original logo if approved or a simple text wordmark meanwhile.

Design priority:
- Student: action-first mobile view with prominent upcoming weekly work/deadline, assignment status, next class, released progress, improvement stages and notifications. Clear brief navigation, concise labels, accessible touch targets (about 44px), never require horizontal scroll for main student tasks.
- Teacher: desktop-first operational workspace, persistent batch/week context, sortable/filterable data tables with pagination, marking queues, attendance, payment status, attention alerts with actionable next step, small number of meaningful charts.
- Marker: custom EduPulse dual-column resizeable viewer and structured marking controls, visible anonymous script ID, clear keyboard tab order, question progress and calculated total; scheme tab/secondary viewer, explicit save/retry/submit status; collapsible secondary controls for narrow screens.
- Package learning: original step-by-step lesson sequence, accessible video player and resource links, initial/final test screens, progress and resume, locked stages clearly indicated.
- Technical Admin: clear health, capacity, backup and audit evidence; do not fabricate system health or report statuses.

Use a small shared design system with semantic color tokens, type scale, spacing, cards, forms, dialogs, tables, charts and state variants. Choose readable Sinhala-capable type (e.g. Noto Sans Sinhala) and verify bilingual glyphs. Meet WCAG 2.2 AA as design target. Each screen must have accessible loading, empty, error, success, permission and confirmation states. Test widths around 360–430px, 768px and 1440px, keyboard/focus and long Sinhala labels. No decorative dashboards, pointless metadata, generic marketing copy, lorem ipsum or fake data presented as real. Use legitimate synthetic fixtures only in local/demo environments; no nonfunctional navigation. Design the teacher paper builder for repeated fast work. Do not expose internal notes or unreleased data in browser payloads. Do not build public sign-up, card payment, payment-slip uploads, WhatsApp APIs, Zoom SDK/attendance import, report export, proctoring or OCR/AI grading in v1. Native mobile is the newly requested exception to the original scope; confirm exact role and platform coverage.

### Capacitor mobile implementation

- Build mobile using Next.js static output (no cookie reads, middleware/proxy, Server Actions, dynamic runtime handlers, SSR, or unknown dynamic route segments; use defined static routes with validated query identifiers for variable records, runtime fetch and Suspense where Next requires it). Output goes to apps/mobile/out, Capacitor webDir: out. Bundle assets locally; do not use production server.url or an unrestricted wrapper that loads the entire live website. Do not export apps/web.
- Put native UX first: safe-area layout, system back navigation, keyboard handling, clear upload progress, native file selection, accessible login and account recovery, connection/retry states, app resume/session checks, app links/deep links with validated destinations, and approved notification opt-ins. Use a minimal working native proof-of-concept early: login, auth session rehydration, authenticated API call, valid PDF selection/upload, YouTube playback and Zoom link. The proof must run on an actual device or emulator before committing to this delivery approach. Work on Windows for Android; iOS builds/test require suitable macOS/Xcode and explicit scope. Determine supported OS versions from current Capacitor compatibility and student device survey; choose a supported major with matching core/android/ios/CLI versions. Do not claim iOS builds are verified until tested on Mac/device.
- Use Supabase Auth session handling on mobile with a reviewed Keychain/Keystore-backed token storage adapter; do not store refresh tokens in localStorage, unencrypted Preferences or static assets. Server validates bearer tokens and session/access state on every protected request, including direct API, Storage and RPC. CORS allowlist exact configured origins only; validate user identity independently of Origin, don't use wildcard credentials, and distinguish web cookie/CSRF checks from mobile bearer authentication. Enforce expiry, revocation, first-login and role elevation server-side. Treat mobile app as untrusted client. HTTPS only for production; use isolated dev testing without real credentials. Secure logout clears credentials and protected cache, app state and pending access. Keep passwords, keys and personal records out of logs.
- Do not cache protected PDFs/videos or assessment data for unrestricted offline use. If offline access is later requested, agree encryption, access expiration and reconciliation; v1 shows a clear offline/retry state, only non-sensitive shell assets cached. Confirm PDF picker/capture UX: existing baseline requires ONE PDF, not scanning/multiple images or image-to-PDF; do not add conversion unless approved. Mobile upload authorization and validation reuse the same private quarantine/scan workflow and authoritative server timestamps.
- Keep in-app notification baseline; native push via Capacitor + FCM/APNs only if explicit new scope/owner approves and privacy/token lifecycle, costs and delivery handling documented. No false push delivery claims. In-app access/payment status is read-only for students. Manual or website payments outside native app; future gateway only on website initially. Do not link or embed alternative digital purchases from mobile in ways that violate regional store billing policies. Review Apple/Google eligibility for this paid course before submitting (no assumption all education apps are exempt). If needed, separate store-specific purchasing rules with written client approval. Do not assume store approval for remote website wrapper.
- Agree student-first mobile navigation: Home, Papers, Learning, Progress, Account (classes/notifications accessible in appropriate sections), readable status, touch targets, one-thumb navigation, upload UI and video player. Staff remain fully supported on responsive web; native teacher/marker/admin coverage is unconfirmed and should not silently be excluded or promised. Document proposed role/platform matrix and get client sign-off.
- CI builds web and static mobile client independently, checks API contract tests and schema compatibility; add Android native smoke build and device tests, iOS when approved. Test auth refresh/revocation, uploads, file permissions, video embedding including WebView playback restrictions, external links, orientation, keyboard, background/foreground lifecycle, poor network and store review requirements.

## 4. Functional requirements and critical invariants

Implement and test the complete original baseline, not just this summary.

A. Identity/access and commercial workflows
- Teacher creates paid or complimentary accounts; bulk CSV/XLSX with dry-run, per-row validation, duplicate handling and safe retry; no public self-registration.
- Monthly LKR 2,500 x 4, full course LKR 8,000 and complimentary; configurable common due date; 5-day grace; automatic suspension; instant restoration on authorized payment. No online processing. Late joiner pays full month as specified. Scope teacher privileges by batch_staff. Preserve enrollment and payment history; protect internal complimentary reasons. Manual recording and verification only in v1. Introduce a narrow payment confirmation use case/service shared by future channels: validate enrollment/obligation, currency, expected amount and duplicate reference where available, record payment, satisfy obligation, update access and audit in a single transaction. Manual source and teacher actor must be recorded. Document future provider transaction IDs, idempotency and verified webhook adapter for PayHere or other approved provider; keep both methods available in future. Do not store card details, implement a checkout, fake payment callbacks, collect slips or display bank details now.
- Release-time assignment snapshot: suspended students are NOT_ASSIGNED_ACCESS_SUSPENDED, excluded from missing and rates; restoration does not retro-assign without teacher action. Payment states and access windows checked server-side at file, video, report, upload and Zoom access.

B. Syllabus and authoring
- Exactly 57 active canonical topics and 227 active canonical subtopics, Grade 10/11, 284 canonical rows with 568 EN/SI translation rows at minimum. Import real full client catalogue with stable IDs/codes, correct spellings, ordering and source references; include all skill/mistake/workflow/feedback/notification/alert/access choices. No placeholder topics, fabricated translations or silent spelling corrections.
- Bilingual searching and display based on batch language; SI default for Sinhala-medium; workflow UI may remain English. English fallback and deduplicated configuration warning; incomplete published bilingual version prohibited. Retire rather than reuse/delete codes; validate parent integrity, uniqueness and translation coverage.
- Typed hierarchical paper structure: questions, optional groups, subquestions and marking points. Correct maximum totals, question-specific likely errors before general list, tag lowest markable item and no double counting of ancestors/descendants. Multi-subtopic weights total 100%; prefer exact marking-point tags. MCQ question_subtopics and question_skills bridges are for package diagnostics only.
- Immutable/versioned published structure or approved change workflow when marking has started; every historical report must remain reproducible.

C. Papers and PDF workflow
- Timezone-aware release, normal deadline and 24-hour late window, stored UTC with batch display (default Asia/Colombo). One complete PDF, max 25 MB, page count, preview, direct/resumable upload, verified PDF only. Pre-deadline replacement allowed only before marking starts. Keep accepted version history; enforce one active version using transaction/partial uniqueness.
- Upload to private quarantine key with authorized owner and maximum size, verify actual content/type, size, parse/page count, reject corruption/password protection, active attachments/scripts and unsafe files; scan asynchronously with bounded CPU/memory/time, fail closed. Only validated asset can become current; safe cleanup orphan uploads. User sees scan/pending/error state. Clarify acceptance-at-deadline policy for slow uploads/scans with owner. Never allow direct arbitrary object access or key substitution.
- On-time and late status based on authoritative timestamps and approved boundary policy. Preserve original status on one teacher-authorized technical reupload; pause marking and allow same marker to resume. After late close, valid missing papers become NOT_SUBMITTED. Unsubmitted papers produce no mark evidence, whereas unanswered compulsory/selected optional items in submitted scripts yield real zeros.
- Normal and final submission reports, search/filters, repeated missed alert after two applicable consecutive missing papers; later submission resets counter. No automatic late deduction or submission-report exports.

D. Allocation/marking
- Deterministic workload balancing using estimated marking points/complexity, availability exclusions, manual adjustments, transaction-safe exclusive assignments. Reassignment retains marks/comments/history. Marker sees only assigned anonymous resources and loses access on reassignment.
- Note handwritten PDFs can themselves reveal names; confirm client instructions for anonymous answer scripts and handling cover pages. Do not claim name hiding inside a PDF merely because UI hides identity.
- Split PDF/marking scheme viewer and spreadsheet-like form; autosave with optimistic concurrency/version and idempotent mutations; resume after interruption; enforce max marks, selected optional-group cardinality, answer status, Other explanation and partial/zero loss reasons when configured. Full-mark No error; totals derived server-side; separate student feedback (released only) and private teacher feedback.
- On submit, validate and lock; teacher return/correction with mandatory reason and preserved before/after values; regenerate dependent calculations deterministically. Race-safe server-side authorization and state transitions, never trust totals from browser.

E. Academic analytics and results
- Only valid submitted AND marked weekly-paper evidence for official topic/subtopic performance; no MCQ effect. Minimum 5 available marks for classification, most recent 10 available marks (clarify exact partial-item/window tie-break and rounding policy). Use decimal/fixed-point arithmetic, not uncontrolled float rounding. Categories: >=85 Excellent, >=70 Strong, >=50 Developing, >=30 Weak, otherwise Critical; insufficient evidence unclassified. Mistakes separate; conceptual/method repeats may trigger Developing recommendations; weak/critical recommended; teacher decides.
- Difficulty aggregate obtained/available x 100, minimum 10 eligible students. >=80 Very easy, >=65 Easy, >=45 Moderate, >=25 Difficult, otherwise Very difficult; selected optional eligible, unselected excluded; show selection/attempt rate and common errors. No individual-weakness inference solely from difficulty.
- Draft result with review states READY, REVIEW_RECOMMENDED and BLOCKED. Block incomplete/invalid marking; define review warnings with owner. Advisory random 10% quality sample, replace/skip audit, teacher-only bulk release eligible results. Immutable result version snapshots; revised results reason, recalculation and notification. Students see only released versions, not draft analytics. Released progress chart uses actual released percentages (missing not zero). Detailed report includes all specified progress, strengths, weaknesses, error analysis, advice, next actions and package links.

F. Improvement packages and monitoring
- Reusable versioned package library per subtopic/skill, duration and all required stages. At least ten active shared MCQs before publish. Immutable version for started assignments; resource validation and authorized access. Stages lock in order: initial diagnostic, conceptual videos/notes, worked examples, offline textbook exercises/self-confirmation, final MCQ, results/solutions. No exercise upload.
- Ten random questions each initial/final; persist immutable selected question and option order, saved answers, last position, server timing, free navigation and unanswered warning. No time limit. Initial score only until final. Correct answers/solutions never sent early. Initial normal attempt one, technical reset by teacher; one normal final, one teacher-unlocked retry; first final score remains official. Track tab visibility/time away only as advisory, not proof of misconduct.
- Completion on final submission regardless of score. >=80 success, >=60 improvement shown, otherwise further-support alert, no auto assignment. Show full worked solutions afterwards; protect prior version history.
- Default 2 active/overdue packages and 180 minutes per course week; warn for duration and block new activation when existing overdue reaches limit according to baseline; audited teacher override. Scheduled/blocked invisible until activation; completed/cancelled excluded; cancellation reason private; reassign as new record. Reminders 24h before due, overdue, 7 days overdue and teacher alert. Transaction-safe concurrent activation.
- Monitor next relevant handwritten paper within four course weeks; >=+10 percentage points improved, <=-10 declined, otherwise similar; no evidence triggers alert, extend/close/assign support. Confirm reference baseline, repeated error threshold and boundary cases. Keep MCQ results separate.

G. Zoom, attendance and notifications
- Default batch Zoom link, per-class override, scheduled class, change/cancellation notifications (latest link only), active protected student access only. 24h/1h reminders. Optional recording link/title/description/expiry; only metadata in LMS. External provider link is not revocable by LMS once copied; document the limitation for Zoom/YouTube and require owner approval; use future signed playback only if separately approved. 3-month configurable post-course content access and retained released records thereafter.
- Manual Present/Absent/Excused/Not enrolled or Access suspended; exclude inapplicable statuses from repeated absence; 2 absence alert. Confirm attendance denominator with teacher.
- Persist all in-app required event codes and due times; deduplicate job reruns; Attention Centre categories, reviewed state, optional follow-up note, history. No automated WhatsApp/email academic reminders.

## 5. Security and operational gates — do not handwave
- Supabase Auth manages password hashing/credentials; implement no public signup, authorized provisioning, temporary random single-use credential with expiry/forced reset per spec (or invite/set-password flow ONLY with written approval), email recovery. Do not store plaintext password or code. Minimum 8 + required complexity, exact 5 failed attempts/15-min lockout with distributed/race-safe enforcement and privileged notifications. Prevent bypass through direct Auth endpoints; verify provider capabilities and architecture.
- Privileged password THEN email OTP is mandatory under approved baseline. Native Supabase MFA currently supports TOTP/phone (not native email second factor); recommend client approval for authenticator TOTP. If email OTP must remain, design a short-lived hashed/HMAC challenge with attempt and resend limits, secure delivery and session-bound verification, all sensitive routes/RPC/RLS/files deny access until verified. No mock OTP, fake AAL2 claims or frontend-only check. Review threat model first.
- Role-specific 30/60-minute inactivity timeout, warning, max two concurrent active sessions and user choice to revoke an existing device on third login; server-enforced session registry, revocation and last genuine user activity. Not merely client timers or provider single-session option. Ensure direct API paths cannot evade policy. Exportable logs with security-sensitive fields redacted.
- RLS for each exposed table/view including Storage. Views security-invoker or otherwise specifically protected; private schemas and allowlisted RPC with safe search_path/minimum grants. Reject cross-role/per-batch accesses and direct object-key guessing. Use short-lived upload/read/playback authorization; prevent stale/unauthorized URL issuance. Private document bearer links may remain usable until expiry; seek owner approval for residual short expiry or use authenticated document gateway for immediate enforcement. Unlisted YouTube links may remain externally playable indefinitely until changed/removed by the owner; an LMS cannot make them signed/private. Never promise DRM prevents screen recording. Record the YouTube limitation and owner decision before protected video release. Avoid logging credential/token/signed URLs.
- HTTPS, managed at-rest encryption (verify region/service configurations), separate secrets, rotation, least privilege, secure cookies, CSRF/rate limits, upload abuse defense, minimized student data. Students may be minors: document data flows, access and retention, obtain owner privacy/compliance review before using real data. No PII in test or telemetry.
- 12-month audit retention; append-only events and restricted audit access; prevent sensitive secrets/PII leakage in audit payloads, keep deletion needs in mind.
- 30-day encrypted daily database AND object-file backup with manifest/checksums and separately managed keys; off-site backup store, failure alert, last success and monthly isolated restore exercise. Supabase Pro built-in database backups only 7 days and exclude Storage objects. Implement no fake backup indicators; use real measured results. A recovery point/time objective must be agreed; implement restore procedures and drills.
- DEL-007 requires removed batch data to be irrecoverable from applicable backups. Normal whole-DB managed snapshots cannot selectively purge one batch. Flag as a blocking architecture/contract decision. Options: written amendment permitting bounded backup expiry (30 days with deletion tombstones enforced before restored service access, provider backups age out), or separately designed batch-scoped data encryption/key destruction or isolation with verification across database/auth/logs/files and all backups. No claim of exact compliance until demonstrated. Support users with multiple enrollments: delete only batch-owned records, do not destroy other enrollment or shared learning resources; define account deletion policy with client. Freeze batch, exact name confirmation, separate technical-admin approval, idempotent purge workflow, proof, minimal permanent record only. Test restore cannot resurrect deleted data under approved policy.
- Target 99.5% uptime excluding approved maintenance, not a provider-backed guarantee; 48h maintenance notification, no maintenance within 24h of deadline or during classes, emergency path. External probes, app/server metrics, worker lag/job failures, storage/backup alerts and incident response records. 1h critical 24/7 initial response is a human support contract, not a software feature. Do not promise it automatically.

## 6. Testing and delivery plan
Implement in vertical slices, committing each tested phase:
1. Discovery and approved decision log, architecture, design system, hosted development setup, auth/RBAC/session prototype, migration/seed validation.
2. Batches, bilingual taxonomy, enrollment, payment/access, teacher/student dashboard and audited assignment.
3. Paper authoring, private upload/validation, deadlines, reports, allocation, anonymous marking/autosave/reupload.
4. Deterministic evidence/difficulty/results, revision/release, charts, attention alerts.
5. Versioned packages, MCQ attempts/stage controls, workload/scheduling/monitoring.
6. Zoom/attendance/recordings, notifications, admin, backups, retention, approved deletion, monitoring and support runbooks; complete student mobile vertical slices as the shared web API domains mature.
7. Production-like staging, security review, load tests, UAT with real workflow but synthetic student identities, mobile device tests and agreed app store release, owner sign-off and deployment handover.

Use Vitest for domain units, pgTAP or DB integration tests for constraints and RLS, Playwright for end-to-end across all roles, and load testing (e.g. k6) for simultaneous deadline uploads, marking autosaves, result release, and dashboards. Test deadline boundaries, failed/large/encrypted/corrupt PDFs, scanner unavailable, concurrent replacement vs marking, duplicate jobs, optional selection and mark totals, evidence weighting and rolling window, payment suspension, hidden results, cross-student/marker/teacher direct access, schedule collisions, canceled/retried attempts, expired link/OTP/session, backup restoration and deletion. Verify all 27 acceptance criteria against traceability; every fail/blocked requirement remains visible and unresolved until fixed or approved.

Ask owner to confirm Android/iOS launch platforms, native role scope and distribution, and sample real paper and marked scheme (sanitized), actual intended weekly process, sample Sinhala labels, branding/logo, video pilot, simultaneous Zoom headcount and existing license. The developer reports 20 current students; the PDFs differ between 150 and 200 planned students. Use 200 as the initial capacity-test target and confirm launch volumes with owner. Other open questions: definition and tie-breaks for recent-ten-mark selection, repeated conceptual errors and review triggers, score rounding, mixed optional-group rules, late scan boundary, eligibility and attendance denominators, payment edge cases, cross-batch identity retention, video protection, and backup purge policy. Never invent a confirmed answer.

## 7. Working behavior for Codex

Start by auditing the specifications and repo; write the five planning documents and present a concise summary of blocking decisions and recommended resolutions. Then propose the first vertical implementation slice. Once authorized to implement, actually create working code, migrations and tests, run checks and fix failures rather than returning only examples. Keep changes scoped and reviewable. Keep an up-to-date requirements matrix, TODOs and migration history; report commands executed and real test results, not fabricated success. When a phase ends, summarize completed features, tests, limitations, pending approvals and the next phase. Do not create fake production dashboards, placeholder seed data or unsafe shortcuts to pass demos.

Definition of done: all originally mandatory requirements are implemented or explicitly amended in writing; migration/seed and role/security tests pass, acceptance criteria signed off, media/backup/deletion and recovery verified, deployment and documentation reproducible, owner receives source and history, UI/design assets, credentials via secure handover, domain/hosting/service accounts, DB schema/data and full runbooks. Keep accounts client-owned or transferable and costs transparent. Maintain an export/migration path for database, documents and videos. Do not overengineer for thousands of users until measurements demand it.

Begin now with specification review, traceability, architecture, unresolved decisions and a phased plan. Inspect the scaffold, fill/extend README and AGENTS.md, then implement and verify the reversible Phase 1 foundation and static mobile API/client feasibility (design tokens, local setup, typed env, feature boundaries, test harness, auth/RBAC migration design and first seed validation) where unambiguous. Do not start irreversible deployment, use real student records, or assume approval of deviations. Pause before unresolved security/payment/video/retention choices, continue unblocked tasks in parallel only if authorized. Report exact files and commands, test results, blockers and the next phase.

## Reference documentation

Use the installed version's official documentation and verify changing provider capabilities:
- https://nextjs.org/docs/app/getting-started/installation
- https://nextjs.org/docs/app/api-reference/cli/create-next-app
- https://supabase.com/docs/guides/local-development
- https://supabase.com/docs/reference/javascript/auth-mfa
- https://supabase.com/docs/guides/platform/backups
- https://vercel.com/legal/terms
- https://vercel.com/docs/functions/limitations
- https://ui.shadcn.com/docs/installation/next
- https://nextjs.org/docs/app/guides/static-exports
- https://capacitorjs.com/docs/getting-started
- https://capacitorjs.com/docs/getting-started/environment-setup
- https://capacitorjs.com/docs/cli/commands/init
- https://vercel.com/docs/monorepos/monorepo-faq
- https://developer.apple.com/app-store/review/guidelines/
- https://support.google.com/googleplay/android-developer/answer/9858738

