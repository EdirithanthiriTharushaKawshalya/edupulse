# Delivery plan

| Phase | Work | Required verification |
| --- | --- | --- |
| 1 | Approve decisions, scaffold workspaces, shared tokens, typed API, secure migration foundation and device feasibility | Both builds, API checks, migration/RLS tests. On a device, prove app lifecycle and then login, authorization, PDF picking/upload and video playback once those decisions are cleared. |
| 2 | Auth, roles, batches, student enrollment, canonical bilingual syllabus, manual payment and access, dashboard/account | Multi-batch isolation, five-attempt lockout, mandatory OTP, inactivity/device limits, counts and verified language labels, grace and suspension races. |
| 3 | Papers, assignments, file scanning, deadlines, allocation and anonymous marking | 25 MB upload, corruption and scanner failure, report and late boundaries, exclusive assignments, autosave and re-upload. |
| 4 | Evidence, difficulty, review and release | Fixed-point fixture and tie break checks, release leakage denial, revision audit, student progress. |
| 5 | Versioned learning packages and monitoring | Frozen attempt and options, no early answers, progress resume, deduplicated activation/alerts and official evidence separation. |
| 6 | Classes, attendance, notifications, operations and recovery | Entitlement, reminders, restore drill, deletion proof under accepted policy, logout and background/foreground device checks. |
| 7 | Staging, accessibility/security review, performance and UAT | AC-01 through AC-27 and agreed mobile criteria, 20/200-user tests, owner sign-off. |
| 8 | Authorized production and native release, handoff | Review migrations, rollback, signing, store policy, alerting and recovery. Deliver owner-controlled accounts, assets, source, runbooks and exports. |

Maintain evidence and blockers in the [requirements matrix](REQUIREMENTS_TRACEABILITY.md). The owner supplies approvals, sanitized paper samples, curriculum verification and service access. Release requires separate authorization.

## Foundation verification

| Check | Result |
| --- | --- |
| Workspace dependencies and lint | Both apps share React 19.3.1. Capacitor CLI, core and Android match at 9.2.1. Lint and strict app type checks passed. |
| Web and static mobile builds | Both production builds passed. The web owns the dynamic API route, and the mobile export contains static pages and compiled shared styles. |
| Browser and unit tests | Sixteen Vitest tests and four Playwright tests passed, including the cross-origin API call at phone width, rejection of an unapproved origin, network retry and the manual payment service boundary. |
| SQL role registry | Migration and eight equivalent permission assertions passed in an isolated PostgreSQL 18.4 cluster. Hosted pgTAP awaits the isolated development project and credentials. |
| Android | Native project generated and static assets synced. SDK Platform 37 and Gradle 9.8.2 downloads prevented verification of an APK and on-device flows in this environment. |
| Catalogue | All 284 canonical codes matched source totals. Bilingual label verification and the controlled-choice import remain pending. |
