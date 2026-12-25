# Hosted testing checklist

## Automated baseline

- Run lint, TypeScript checks, unit tests, browser tests and both production builds.
- Check database identity, migration history, RLS on private relations, buckets and source catalogue counts with db:verify.
- Run npm run test:db on the authorized development database for rollback-only database assertions. It must receive the development database URL and reference. The development fixture is separate from those assertions.
- Inspect the development synthetic counts and nonduplicate replay. Never test the fixture cleanup against production.

## Functional accounts

| Area | Hosted test |
| --- | --- |
| Auth | Sign in as each of the four roles, complete local-only OTP for privileged users, verify role redirects and sign-out. Test device caps and wrong/expired/reused codes. Test normal email delivery separately with an approved mailbox. |
| Isolation | Compare Student 01 and 02. Deny direct reads of another student's papers, results and options. Check that a Marker sees only assigned anonymous scripts, and teacher operations affect only assigned batches. |
| Payments | Compare a paid, complimentary, grace and suspended student. Use a scoped Teacher account to confirm an outstanding payment and check restoration of access. |
| Exams and files | Inspect archived evidence, the active submission window and a future draft. Use the synthetic valid PDF to test quarantine. Accepted fixtures already have deterministic benign bytes. Scanner-driven promotion still needs a configured scanner and verification. |
| Marking and results | Compare active, returned and submitted work. Validate stale marking version rejection, mark totals and visibility of released vs held results through the implemented APIs. |
| Learning | Verify assigned, in-progress, overdue and completed package rows. Resume the initial MCQ through its API, confirm order is stable and ensure correct options do not leak before submission. |
| Classes and inbox | Check virtual schedules, completed and cancelled rows, attendance statuses, and recipient-only notifications. The seed creates no real Zoom meeting. |
| Mobile | Open the student app against its configured web API, verify restricted and active access, test document selection and confirm sign-out. Native execution requires its platform SDK. |

Record hosted tests as pending until they actually run. The [feature audit](FEATURE_AUDIT.md) identifies workflows for which the database fixture is ready but production screens, integrations or services are still incomplete.

## Opt-in live Auth browser coverage

After the authorized seed succeeds, run the hosted-only suite with EDUPULSE_HOSTED_AUTH_TEST_REF equal to SUPABASE_DEV_PROJECT_REF and different from any production reference. The development auth flags must be set in the web app environment. From the repository root:

```powershell
npm run test:e2e -- tests/e2e/hosted-auth.spec.ts
```

The hosted suite skips unless the reference guard is satisfied. It uses the ignored local credential manifest and fresh local email codes to exercise web sign-in, role redirects and sign-out for all four roles, and mobile student dashboard load and sign-out. It does not send email. Traces, screenshots and video are disabled for this suite.
