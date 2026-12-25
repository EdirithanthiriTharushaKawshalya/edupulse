# EduPulse

EduPulse is a Sri Lankan O/L Mathematics learning and assessment workspace. The responsive web app will serve Student, Teacher, Marker and Technical Administrator workflows. A separate Next.js static build provides the student-first Capacitor app. Both use the backend in apps/web and the root Supabase project.

## Local development

Use Node 24, npm and the root lockfile. On Windows systems that restrict PowerShell npm scripts, use npm.cmd and npx.cmd.

```sh
npm ci
npm run dev:web
npm run dev:mobile
```

Open the web app at http://localhost:3000 and the mobile browser at http://localhost:3001. For the local connection check, set NEXT_PUBLIC_API_BASE_URL to the web loopback origin in apps/mobile/.env.local. Set EDUPULSE_MOBILE_ORIGINS in apps/web/.env.local to the exact browser origin, including its port. Native binaries require a reachable HTTPS server. The public status API verifies connectivity and API compatibility.

Use each application's .env.example as its environment contract. The web app alone receives service and job credentials. Set them only for implemented integrations. Use synthetic development data.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Database development and verification use an isolated hosted Supabase project. See [Supabase setup and verification](supabase/README.md) and [bilingual seed review](supabase/seed-data/README.md). App and browser checks run without database credentials.

## Android and iOS

Build and sync with npm run android:sync, then open using npm run android:open. Android API 37 and a compatible Android Studio/JDK are required by the installed Capacitor version. The checked-in Gradle wrapper can run assembleDebug from apps/mobile/android. Use a test device or emulator for lifecycle and WebView checks. lk.edupulse.app is a provisional identifier.

The mobile project uses a platform-neutral static bundle. After iOS scope approval, generate its native project on macOS using matching Capacitor 9 packages and Xcode. Reserve signing and binary distribution for approved owner accounts.

## Project documents

- [Architecture and interface](docs/ARCHITECTURE.md)
- [Requirements traceability](docs/REQUIREMENTS_TRACEABILITY.md)
- [Schema mapping](docs/SCHEMA_MAPPING.md)
- [Decisions and questions](docs/DECISIONS_AND_QUESTIONS.md)
- [Delivery plan](docs/DELIVERY_PLAN.md)
- [Original client specifications](docs/client-specs)
- [V3 master prompt](EduPulse_Final_Web_Mobile_Codex_Prompt_v3.md)
- [V3 setup guide](EduPulse_Web_Mobile_Setup_Guide_v3.md)

## Development without external services

Set `EDUPULSE_DEMO_MODE=true` in both `apps/web/.env.local` and `apps/mobile/.env.local`. Start the applications with `npm run dev:web` and `npm run dev:mobile`. Open **Open demo workspace** on either home page, or visit `http://localhost:3000/demo` (web) or `http://localhost:3001/demo/` (mobile).

| Account | Sample identity | Access |
| --- | --- | --- |
| Student | Kavindi Perera, `student@edupulse.example` | Continue as Student |
| Teacher | Malith Fernando, `teacher@edupulse.example` | Continue as Teacher |
| Marker | Nadeesha Silva, `marker@edupulse.example` | Continue as Marker |
| Technical Administrator | Ishara Jayasinghe, `admin@edupulse.example` | Continue as Technical Administrator |

The account picker uses synthetic identities without passwords or Supabase sessions. In one demo tab, submit the sample PDF as Student, save marks as Marker, then release the result and confirm the instalment as Teacher. Return as Student to see the released result and payment status. Open Activity as Technical Administrator to review the sample actions. Learning materials work offline in the demo. **Switch account** keeps the current sample changes; reloading or leaving the demo resets them. Web and mobile tabs each have independent demo data.

To disable the preview, remove the flag or set it to `false` in each app and restart its development server. Production builds deny the demo route even when the flag is set. Both `npm run build:web` and `npm run build:mobile` work without service credentials.

- [Development progress](docs/DEVELOPMENT_PROGRESS.md)
- [Deployment guide](docs/DEPLOYMENT_GUIDE.md)
- [External services setup](docs/EXTERNAL_SERVICES_SETUP.md)

For the live entry point and remaining workflow coverage, see the [feature audit](docs/FEATURE_AUDIT.md) and [hosted account bootstrap](supabase/ACCOUNT_BOOTSTRAP.md).

For hosted development data and clean production initialization, see [database setup](docs/DATABASE_SETUP.md), [seed data guide](docs/SEED_DATA_GUIDE.md), and [production database setup](docs/PRODUCTION_DATABASE_SETUP.md).

## Same-project SQL Editor seeding

For development on the current hosted project and a later production cutover on that same project, use the [SQL Editor seed guide](supabase/SQL_EDITOR_SEED_GUIDE.md). It covers reference import, manual Auth account creation, optional PDF uploads, and confirmed cleanup.
