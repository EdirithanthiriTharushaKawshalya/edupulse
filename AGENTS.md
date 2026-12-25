# EduPulse repository instructions

Read the root v3 prompt and setup guide, the original PDFs in docs/client-specs, and the planning documents in docs. Follow the app-specific AGENTS.md and installed Next.js documentation.

Keep the sole backend in apps/web, with authorization in its feature services. Ship apps/mobile as a static export with no server runtime. Keep shared packages portable and free of web secrets, private persistence records and native plugins. Route all personal mobile data through the versioned API. Keep migrations and tests at the root Supabase project.

Use one npm lockfile and synthetic test data. Record requirement status and pending decisions as you implement. Run lint, type checks, both builds and the tests relevant to changed behavior. Approval is required for production actions, purchases and amendments to client requirements.

Use hosted Supabase only. Target the authorized development project explicitly for migrations and database testing. Use synthetic data and review hosted configuration before applying changes.
