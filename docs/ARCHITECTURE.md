# Architecture

EduPulse serves Sri Lankan O/L Mathematics assessment and intervention. Both clients use one Next.js backend and one Supabase project per environment.

```mermaid
flowchart LR
    W[Responsive web: four roles] --> B[Next.js web services]
    M[Static Capacitor student app] -->|Versioned HTTPS API| B
    B --> A[Supabase Auth]
    B --> P[PostgreSQL and private Storage]
    B --> E[Resend SMTP for account mail]
    P --> J[Supabase Cron and durable jobs]
    J --> S[Isolated file scanning and backup jobs]
    M -->|Approved provider links| V[YouTube or Zoom]
    W -->|Approved provider links| V
```

Web cookies and mobile bearer tokens will resolve to the same server-side authorization policy. Role, batch membership, application-session status, privileged OTP and entitlement will be checked per protected operation. Private SQL tables, explicit grants, RLS for exposed data and short-lived file authorizations provide additional boundaries. The Phase 1 status endpoint carries public service identity only. Student information never belongs in static HTML, caches, or native builds.

```mermaid
erDiagram
    AUTH_USER ||--o{ USER_ROLE : holds
    ROLE ||--o{ USER_ROLE : grants
    AUTH_USER ||--o{ ENROLLMENT : joins
    BATCH ||--o{ ENROLLMENT : contains
    BATCH ||--o{ WEEKLY_PAPER : publishes
    ENROLLMENT ||--o{ PAPER_ASSIGNMENT : receives
    WEEKLY_PAPER ||--o{ PAPER_ASSIGNMENT : defines
    PAPER_ASSIGNMENT ||--o{ SUBMISSION_VERSION : accepts
    SUBMISSION_VERSION ||--o{ SCRIPT_ASSIGNMENT : allocates
    SCRIPT_ASSIGNMENT ||--o{ MARKING_RECORD : records
    PAPER_ASSIGNMENT ||--o{ RESULT_VERSION : releases
    ENROLLMENT ||--o{ PACKAGE_ASSIGNMENT : receives
    PACKAGE_VERSION ||--o{ PACKAGE_ASSIGNMENT : pins
```

The ERD describes planned boundaries. See [schema mapping](SCHEMA_MAPPING.md) for source objects and implementation status.

Build the web workspace on a commercial-permitted Vercel plan and use a region chosen with the Supabase region after latency testing. Static mobile web assets are bundled into each native binary. A separate environment owns synthetic staging data. Cost model includes hosting, database/storage/egress, email, off-site backups, scan time, and native store/signing effort. Confirm prices and ownership before procurement. Measure at 20 and 200 students with indexed/paginated queries, direct resumable uploads, and lazy PDF and video rendering.

PDFs enter quarantine. Timed-out or failed scans leave the object inaccessible. Jobs use leased claims, retries, idempotency and failure alerts. Delayed jobs never extend access. Private file URLs have an expiry window. Copied external provider links can retain external playback access. Measure off-site database and Storage restoration in an isolated environment and record manifest verification before release.

## Interface

Use an EduPulse text wordmark, deep blue and cool neutrals, semantic status colors, visible keyboard focus, and at least 44px student controls. Verify long Sinhala labels and bilingual search on narrow screens and native WebViews. Select a verified Sinhala font before the taxonomy UI ships.

- Canvas Dashboard informs course context and prioritization of outstanding work. [Canvas Dashboard](https://community.instructure.com/en/instructure/kb/articles/664620)
- Moodle informs an upcoming timeline with the most urgent work first. [Moodle Dashboard](https://docs.moodle.org/503/en/Dashboard)
- Canvas SpeedGrader informs keeping the script visible beside keyboard-first structured assessment. [Canvas SpeedGrader](https://community.instructure.com/en/instructure/kb/articles/662775-what-is-speedgrader)

## Mobile scope amendment

| Role | Responsive web | Android | iOS |
| --- | --- | --- | --- |
| Student | Baseline | First prototype; launch approval pending | Architecture prepared; launch approval pending |
| Teacher | Baseline | Native scope pending | Native scope pending |
| Marker | Baseline | Native scope pending | Native scope pending |
| Technical Administrator | Baseline | Native scope pending | Native scope pending |

Exact allowed WebView origins are https://localhost and capacitor://localhost. Environments may explicitly allow additional origins. CORS is independent of authentication. The planned mobile token adapter must use reviewed Android Keystore and iOS Keychain storage, share expiry and revocation semantics with web, and clear personalized data on logout. Keep platform-specific behavior behind the mobile native boundary.

## Payment implementation boundary

Version 1 accepts teacher-confirmed LKR payments, represented as integer cents in application code. The confirmation service validates manual input and calls a single transactional store. The store must authorize the teacher for the obligation's batch and update payment, access and audit state together. This slice defines the boundary and tests input and role rejection. Persistence awaits the enrollment and obligation schema.

A future PayHere integration can supply a separate verified server-side adapter. The adapter will validate provider authenticity, reconcile currency and amount against the obligation, and deduplicate by provider transaction ID before invoking the same settlement transaction. Manual recording remains available. Checkout and the provider callback are outside Version 1.
