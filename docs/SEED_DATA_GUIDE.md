# Seed data guide

| Layer | Source | Destination |
| --- | --- | --- |
| Shared schema and private buckets | supabase/migrations | Development and production |
| Role vocabulary | Shared role migration | Development and production |
| Source-tagged controlled options | supabase/reference/controlled-options.json | Development and production |
| Official bilingual syllabus | Reviewed JSON validated against the fixed 284-code inventory | Development and production |
| Synthetic information and PDFs | scripts/database/demo-fixtures.mjs | Authorized development only |
| Synthetic Auth identities | Server-side Admin API, fixed demo addresses and random development passwords | Authorized development only |

The synthetic seed uses a fixed dataset version and an anchor stored on its first run. Exact fixture keys and file paths are deterministic. Re-running preserves existing fixture edits, reuses owned accounts, checks previously uploaded file bytes and adds no duplicate tracked rows. It stops if a predictable fixture key or email is already occupied by an unrelated record. Time-relative examples age as the anchor ages.

The scenario includes two bilingual-medium batches, 20 student enrolments, qualifying grace and suspended cases, monthly LKR 2,500 and full-course LKR 8,000 payments, complimentary places, examination worksheets and marking schemes, anonymous submissions and drafts, released and unreleased results, learning assignments and frozen MCQ attempts, Zoom schedule records, attendance and in-app events. The numbers come from marks, payment and assessment records. Synthetic Zoom schedules omit usable join links and the recording reference uses a reserved example domain. The seed sends no invitations or push notifications.

The PDF generator produces plain static text, with no scripts or attachments. Some generated fixture files enter the clean test bucket by construction to exercise marked and released database workflows. Others remain in quarantine. This demonstrates seed states and does not certify the production malware scanner.

The optional learning video is a linked public Khan Academy lesson. No playback or embedding claim is made. [Solving two-step equations](https://www.youtube.com/watch?v=_y_Q3_B2Vh8)

## Official reference gate

The original PDFs define the official syllabus. The review worksheet has every stable code, parent and source page, but extracted Sinhala contains differences from the visible PDF. Review both languages and preserve the original spellings, then supply the approved JSON:

```powershell
npm run seed:validate -- path/to/reviewed-catalogue.json
npm run db:seed:reference -- --environment=development --confirm-ref=DEVELOPMENT_REF --catalogue=path/to/reviewed-catalogue.json
```

The generator requires verification on all 284 rows, uses deterministic identifiers and rejects a changed source fingerprint under an existing edition. Development paper and package mappings are populated when the approved equation subtopics are present. Existing optional-group, correction-workflow, full learning presentation and administration gaps are recorded in the feature audit.

## Targeted cleanup

Cleanup is a separate destructive development operation. Obtain owner approval for the exact development reference, then supply both independent confirmations:

```powershell
npm run db:clean:dev -- --environment=development --confirm-ref=DEVELOPMENT_REF --confirm-cleanup=delete-DEVELOPMENT_REF
```

The command refuses production. It checks the local Auth manifest and matching file bytes before deleting tracked database keys in reverse dependency order. It then removes matching PDFs and Auth accounts owned by the seed tag. Foreign-key conflicts stop database cleanup rather than cascading through unrelated records. Auth, Storage and Postgres are separate services. If a later phase fails, keep the ignored credential manifest and retry only after resolving the specific failure. This workflow never removes a whole database.
