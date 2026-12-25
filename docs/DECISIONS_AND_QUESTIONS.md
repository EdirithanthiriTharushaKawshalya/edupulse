# Decisions and questions

| Topic | Current position | Approval or proof required |
| --- | --- | --- |
| Native scope | Android-first student experience is the working amendment to the web baseline. iOS-compatible static client. Temporary identifier is lk.edupulse.app. | Client to confirm launch platforms, roles, device floor, distribution, app ID and branding. iOS requires macOS and Xcode. |
| Identity provisioning | Authorized provisioning with first-login password change per baseline. | Prove provider enforcement; obtain written approval for an invite/set-password change. |
| Privileged email OTP | Retain the baseline. TOTP is an approval-dependent alternative. | Review challenge/rate limit/session architecture, delivery and denial coverage before implementation. |
| Password lockout and sessions | Exactly five failures and 15 minutes, 30/60 minute inactivity and two sessions are required. | Offline lockout and student session primitives are ready. The hosted password-verification hook requires an eligible Supabase plan; approve the plan or a provider-side alternative. Prove hook enforcement, device choice and direct provider denial before launch. |
| Payments | Manual teacher confirmation only. | Confirm months, boundary timestamps, corrections and partial payment handling. |
| Script handling | Private PDF quarantine, submit/scan race tests and anonymous marker views. | Confirm acceptable slow-scan deadline boundary, active content handling, and instructions for names on handwritten pages. |
| Academic policy | Preserve published versions and evidence. | Confirm optional group cases, rounding, recent-ten-mark window tie breaks, repeated conceptual mistakes, review thresholds and monitoring baseline. Provide sanitized paper and marked scheme. |
| Catalogue | Original bilingual tables are authoritative. Extraction may corrupt Sinhala. | Compare every label with the source and record approval before loading a publishable version. |
| External media | YouTube unlisted and teacher-managed Zoom/recordings. | Written acceptance of link forwarding, test videos, Zoom license/headcount and attendance denominator. |
| Projects and operations | Isolated hosted Supabase with synthetic data first; target testing at 20 and 200 students. | Confirm initial capacity, region, privacy/retention policy, recovery objectives and support agreement. |
| Permanent batch erasure | DEL-007 conflicts with selective deletion from managed whole-system snapshots. | Written bounded-expiry amendment with restore tombstones, or prove scoped erasure across all backups. Clarify mixed enrollments and account retention. |

## Operational source references

- Review provider MFA methods and recovery behavior in the [Supabase Auth MFA reference](https://supabase.com/docs/reference/javascript/auth-mfa).
- Validate provider refresh behavior against the planned app session registry using the [Supabase sessions guide](https://supabase.com/docs/guides/auth/sessions).
- Check managed database backup coverage and independent object backup needs in the [Supabase backups guide](https://supabase.com/docs/guides/platform/backups).
