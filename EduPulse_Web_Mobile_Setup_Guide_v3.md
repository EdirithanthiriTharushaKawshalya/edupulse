# EduPulse — complete web + mobile setup and delivery guide (v3)

Windows PowerShell + npm workspaces. Use this guide and the v3 master prompt instead of earlier web-only architecture. The original three PDFs are still the business requirements baseline. Native mobile was newly requested; obtain written agreement on the platforms and roles. Working assumption: Android-first student mobile experience; architecture supports iOS later or in parallel on macOS, while the responsive website supports all four roles.

## 1. Final stack

| Responsibility | Technology |
|---|---|
| Website UI | Next.js App Router, TypeScript |
| Mobile UI | Next.js App Router static export + Capacitor |
| Backend | Next.js on Vercel — ONE backend in apps/web |
| Native platforms | Android, iOS subject to confirmed delivery scope |
| Shared UI/contracts | npm workspaces, React (built into Next.js), Tailwind, shadcn/ui |
| DB/auth/files/jobs | Supabase PostgreSQL, Auth, private Storage, Cron |
| Email/video/live | Resend, YouTube unlisted, external Zoom links |
| Payments | Manual confirmation now; future website gateway e.g. PayHere |
| PDF viewer, charts, forms | PDF.js, Recharts, KaTeX, React Hook Form, Zod, TanStack Table |
| Backup/scans | encrypted external object store e.g. R2; safe scanning/backup runtime as needed |
| Tests | Vitest, DB/RLS tests, Playwright, mobile emulator/device, load tests |
| Git/CI | private GitHub repository, GitHub Actions |

No separate React framework website, React Native, Flutter, AWS API host, Prisma, Kubernetes or local database runtime required. The web and mobile clients share reusable code, not necessarily identical navigation. The mobile client bundles static Next.js pages and calls the hosted Next.js APIs; the backend NEVER executes inside the phone.

## 2. Prerequisites

Install Node.js 24 LTS (check installed Capacitor requirements), npm, Git, VS Code, Codex CLI and Android Studio with the SDK/JDK for your chosen Capacitor major. iOS native build, test and signing require a supported version of macOS/Xcode (or an approved Mac build service); do not try to build iOS natively on Windows. Confirm minimum student device OS and app identifier with client. Verify actual SDK requirements at https://capacitorjs.com/docs/getting-started/environment-setup.

```powershell
node -v
npm -v
git --version
codex --version
```

## 3. Scaffold both Next.js apps with one npm lockfile

Run from your chosen parent folder (replace D:\Projects with your real path). These steps assume a NEW project. If you already have an existing web scaffold, do not overwrite it or run the commands blindly: ask Codex to audit/migrate it into apps/web and preserve existing work.

```powershell
cd D:\Projects
New-Item -ItemType Directory -Path edupulse
Set-Location edupulse
git init
npm init -y
npm pkg set private=true --json
New-Item -ItemType Directory -Path apps,packages,docs
```

Create two apps without package installation or nested Git repos. Both are Next.js.

```powershell
npx create-next-app@latest apps/web --ts --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*" --skip-install --disable-git --no-agent-feedback

npx create-next-app@latest apps/mobile --ts --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*" --skip-install --disable-git --no-agent-feedback --no-cache-components
```

If additional setup prompts appear, choose current recommended stable options, except keep mobile Cache Components disabled. Make root the workspace owner; child folders should not have separate lockfiles:

```powershell
npm pkg set "workspaces[0]=apps/*" "workspaces[1]=packages/*"

npm pkg set "scripts.dev:web=npm run dev --workspace apps/web"
npm pkg set "scripts.dev:mobile=npm run dev --workspace apps/mobile -- --port 3001"
npm pkg set "scripts.build:web=npm run build --workspace apps/web"
npm pkg set "scripts.build:mobile=npm run build --workspace apps/mobile"
npm pkg set "scripts.lint=npm run lint --workspaces --if-present"
npm install
```

Keep the root package-lock.json. Commit it after review. npm 12 may restrict dependency install scripts: follow current npm/Capacitor guidance, approve individual reviewed scripts only if needed. Do not globally allow untrusted scripts.

## 4. Dependencies

Install only foundational dependencies now. Install the larger libraries on first use.

```powershell
npm install -w apps/web @supabase/supabase-js @supabase/ssr zod react-hook-form @hookform/resolvers lucide-react
npm install -w apps/mobile @supabase/supabase-js zod react-hook-form @hookform/resolvers lucide-react
npm install -w apps/mobile @capacitor/core @capacitor/android
npm install -D -w apps/mobile @capacitor/cli
npm install -D supabase vitest @playwright/test
```

Install compatible Capacitor core/CLI/platform versions from the same supported major; verify lockfile and version compatibility. Keep a single React version. Let Codex initialize and integrate shadcn and shared tokens consistently; optional initialize web UI first:

```powershell
Push-Location apps/web
npx shadcn@latest init
Pop-Location
```

If prompted about workspaces, use the existing repo layout rather than generating a new repo. Codex can configure shared @edupulse/ui and Tailwind source scanning and adapt browser-only shadcn primitives. No need to install Ionic Framework just because Capacitor is used; it is optional and can be omitted.

Later on demand, install Recharts, TanStack Table, PDF.js, KaTeX and maintained native plugins in the apps/packages that actually import them; put shared library dependencies in their owning workspaces. Resend can be configured via Supabase custom SMTP or a server-only adapter as required. Never install server email/storage administration code in mobile. Do not install a payment SDK yet.

## 5. Create the feature and shared folder structure

Run from repo root:

```powershell
$folders = @(
 'docs/client-specs',
 'apps/web/src/app/(auth)',
 'apps/web/src/app/(portal)/student',
 'apps/web/src/app/(portal)/teacher',
 'apps/web/src/app/(portal)/marker',
 'apps/web/src/app/(portal)/admin',
 'apps/web/src/app/api/v1',
 'apps/web/src/app/api/internal',
 'apps/web/src/components/layout',
 'apps/web/src/components/shared',
 'apps/web/src/lib/supabase',
 'apps/web/src/lib/auth',
 'apps/web/src/lib/env',
 'apps/web/src/lib/email',
 'apps/web/src/lib/storage',
 'apps/web/src/lib/video',
 'apps/web/src/lib/jobs',
 'apps/mobile/src/app/(auth)',
 'apps/mobile/src/app/dashboard',
 'apps/mobile/src/app/papers',
 'apps/mobile/src/app/submit',
 'apps/mobile/src/app/learning',
 'apps/mobile/src/app/progress',
 'apps/mobile/src/app/classes',
 'apps/mobile/src/app/notifications',
 'apps/mobile/src/app/account',
 'apps/mobile/src/features',
 'apps/mobile/src/components',
 'apps/mobile/src/lib/auth',
 'apps/mobile/src/lib/native',
 'apps/mobile/src/lib/api',
 'packages/ui',
 'packages/types',
 'packages/validation',
 'packages/api-client',
 'tests/unit',
 'tests/integration',
 'tests/e2e',
 'tests/load',
 'tests/mobile',
 'scripts',
 '.github/workflows'
)
$features = @(
 'auth','batches','students','payments','syllabus','papers',
 'submissions','marking','analytics','results','packages',
 'classes','notifications','administration'
)
$folders += $features | ForEach-Object { "apps/web/src/features/$_" }
New-Item -ItemType Directory -Force -Path $folders | Out-Null
```

These are target boundaries. Do not add dummy pages or empty source files. Git ignores empty folders until tracked files exist. Codex should add package manifests and public exports for shared packages only as needed. Keep server-only modules outside shared packages. React components calling Next cookies/Server Actions cannot be shared with the static mobile client unchanged.

## 6. Configure mobile Next.js static build

Edit ONLY apps/mobile/next.config.ts (web retains dynamic Next.js defaults). Merge existing configuration if present:

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  cacheComponents: false,
  images: { unoptimized: true },
};

export default nextConfig;
```

Mobile routes must be static shells that load user-specific data at runtime from the hosted API. No SSR, runtime cookie reads, Server Actions or proxy/middleware in mobile. Avoid unknown dynamic route segments, e.g. use /papers/?id=... plus secure runtime lookup instead of statically enumerating private IDs. Use Suspense around search-param hooks where required by Next.js. No real student data or secrets in build output. Codex should configure transpilePackages, Tailwind shared source scanning and shared workspace imports when they exist. It should verify both app builds.

## 7. Initialize Capacitor and Android

Once the static scaffold builds, initialize from apps/mobile. The app ID below is a temporary example; choose and confirm an owner-approved unique reverse-domain identifier before publishing.

```powershell
Push-Location apps/mobile
npx cap init EduPulse lk.edupulse.app --web-dir out
npm run build
npx cap add android
npx cap sync android
npx cap open android
Pop-Location
```

Run Android Studio's emulator or connect your own supported Android device. Do not set production server.url to the live website: package the out/ assets locally and use authenticated HTTPS API requests. The initial native scaffold is not yet a working LMS; the foundation phase must prove login, file picking/upload, video playback and session lifecycle on Android. After every mobile UI build, resync:

```powershell
Push-Location apps/mobile
npm run build
npx cap sync android
npx cap open android
Pop-Location
```

If Android Studio is not installed yet, defer cap add/open to after setup, continue with web/mobile browser builds. For release, generate a signed AAB in Android Studio with client-controlled signing and Play Console; do not upload or distribute without authorization. Android SDK, versionCode and min/target SDK must meet current platform requirements.

iOS only on macOS if confirmed:

```bash
cd apps/mobile
npm install @capacitor/ios
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios
```

Ensure same major as other Capacitor packages. Configure signing in Xcode using owner's team, device test, TestFlight, App Store review. Commit native source, not build artifacts or signing secrets. App store acceptance and paid content rules are not guaranteed by using Capacitor. Review platform policies before implementation of any mobile purchase links.

## 8. Initialize Supabase at the REPO ROOT

```powershell
npx supabase init
New-Item -ItemType Directory -Force -Path 'supabase/migrations','supabase/seed-data','supabase/tests' | Out-Null
```

Use the isolated hosted Supabase development project with synthetic data. Follow the hosted migration and verification workflow in [supabase/README.md](supabase/README.md). Root owns migrations, one auth service, private files and reference seed catalogue. Both apps are consumers of the same system. Hosted endpoints used by emulator/device must be reachable in the test environment; device localhost does not refer to your computer. Use isolated development credentials/data, documented emulator networking (Android emulator host e.g. 10.0.2.2 with dev-only settings) or secured hosted development HTTPS API. Never ship cleartext insecure dev configuration.

Codex should create:
- apps/web/.env.example (public Supabase URL/key; server-only service key, SMTP secret, job secret)
- apps/mobile/.env.example (public API base URL and approved Supabase public configuration only)
- root .gitignore for env local files, node_modules, .next, out, test output, native build/signing artifacts; preserve example files and native project sources.
- Validated typed configuration; no JWT signing keys or service-role secrets in client or mobile assets.

Copy real local credentials into ignored .env.local files only. Inspect git status before adding files. Never reset or push to production database before approval.

## 9. Copy the original specs and v3 prompt

Download the v3 prompt into the repo root. Copy all three PDFs into docs/client-specs (not a public folder):

```powershell
Copy-Item "$HOME\Downloads\EduPulse_System_Requirements_and_Design_Specification_v1.2.pdf" 'docs/client-specs/'
Copy-Item "$HOME\Downloads\EduPulse_Database_Design_Specification_v1.2.pdf" 'docs/client-specs/'
Copy-Item "$HOME\Downloads\EduPulse_Data_Tagging_and_Seed_Catalogue_Specification_v1.2.pdf" 'docs/client-specs/'
Copy-Item "$HOME\Downloads\EduPulse_Final_Web_Mobile_Codex_Prompt_v3.md" '.'
Get-ChildItem 'docs/client-specs/'
```

Adjust paths to actual downloaded files. This v3 prompt supersedes earlier technical prompts. Do not misrepresent the original documents as already approving native mobile features.

## 10. Start Codex

From the repo root:

```powershell
codex
```

Paste:

> Read EduPulse_Final_Web_Mobile_Codex_Prompt_v3.md completely, all three PDFs in docs/client-specs, and existing repository files and applicable AGENTS.md. Deliver the newly requested web + mobile LMS with ONE dynamic Next.js backend in apps/web and a second Next.js static-export client in apps/mobile packaged by Capacitor, using a single npm workspace repository and shared portable UI, API client, types and validation. Follow the v3 decisions, not the earlier web-only or AWS/Bunny architecture. Begin with the requirements traceability, architecture, schema mapping, decisions, UI/UX and delivery plan. Record the mobile scope amendment and confirm platforms/roles; prepare Android-first student workflows and an iOS-compatible architecture pending confirmation, without removing any web role. Then implement the reversible foundation and early mobile/API feasibility slice only. Run both client/server builds and all available tests; report real results, blockers, next steps and files changed. Do not deploy, buy services, use real student data, change the confirmed academic/payment rules or implement an online gateway. Continue only on unambiguous tasks; flag required approvals.

The master prompt contains full marking, access, bilingual, package/MCQ, retention and authorization rules. Do not give Codex only a generic build-LMS request.

## 11. Development from start to finish

| Phase | Deliverables | Verify before next phase |
|---|---|---|
| 1 | Workspace, architecture, original LMS design system, env config, typed API, shared packages, hosted Supabase migrations, mobile static build and Android prototype | Web/mobile builds, source boundaries, auth/API session proof, one PDF upload/playback proof |
| 2 | Role auth/access, batches, student admin, bilingual taxonomy, manual payments, student mobile dashboard/account | Direct role/batch isolation, 57/227 canonical topics/subtopics, due date and grace/suspension rules |
| 3 | Paper builder, assignments, private direct PDF upload/scan, deadlines, workload allocation, student mobile submission | 25 MB test, scanner fail-closed, deadline/scan race cases, marker permission |
| 4 | Anonymous marking, autosave/correction, analytics, release and progress web/mobile | Calculation fixtures, selected optional questions, mark evidence, release only, concurrency checks |
| 5 | Improvement packages, MCQ and YouTube resources web/mobile | Versioned records, random attempt persistence, workload and monitoring, no early answers, mobile resume and playback |
| 6 | Zoom/attendance, reminders, notifications, attention and technical admin, operations/backup/delete, mobile lifecycle | Reliable jobs, real restore drill, permitted deletion, secure logout, mobile connection failure tests |
| 7 | Security, accessibility, load for 20 and 200, end-to-end all AC-01..27 plus approved mobile cases | Production-like evidence, client sign-off, no known release-blocking failures |
| 8 | Web hosting, managed production services, native release and support handover | Reviewed migrations, monitoring, signing, store policy/review, rollback, source and client accounts |

After each phase instruct Codex: "Read the delivery plan and traceability, implement the next approved feature slice only, run tests and fix real failures, update documentation and summarize verified outcomes and blockers." Review every diff before committing. Never attempt every feature in a single unreviewed generation.

## 12. Run and verify locally

From repo root, two terminals:

```powershell
npm run dev:web
# Web: http://localhost:3000
```

```powershell
npm run dev:mobile
# Mobile browser preview: http://localhost:3001
```

Check both:

```powershell
npm run lint
npm exec -w apps/web -- tsc --noEmit
npm exec -w apps/mobile -- tsc --noEmit
npm run build:web
npm run build:mobile
git status
```

Codex adds root test scripts after creating actual configurations. Install test browsers with npx playwright install chromium and run the configured commands. Native test must run on real hardware/emulator: file picker, permissions, upload, navigation, rotation, return from Zoom, app background/foreground, secure auth, token expiry, network interruption, video restrictions, no shared personal cache. Browser preview alone is insufficient. Do not mistake Next.js starter page for completed product.

## 13. Deployment and costs

Vercel connects to the private GitHub repo using apps/web as Root Directory; enable access to monorepo shared sources outside root. Use npm workspaces and the root lockfile. Configure server and public env variables for the web project (separate preview/staging/prod); protect preview deployments and do not load real data in test environments. No separate backend deployment. Mobile binaries are built from apps/mobile/out with production public API HTTPS URL and signed natively. Do not deploy apps/mobile as a required second Vercel project. Mobile frontend shares same database/auth/data with web through the secured API. Apply reviewed SQL migrations to production with explicit authorization and a restore plan.

Supabase Pro and Vercel Pro previously researched list starting base $25 + $20/month (confirm at purchase; tax/usage extra). Development can use local services; commercial paid production requires a plan permitting commercial use even for 20 students, not only once it reaches 100. Mobile adds store enrollment/signing/test/distribution and potential Mac build costs, not another Next.js server. Confirm Android and Apple enrollment costs and store policy at release. Current manual payments stay external; future PayHere web checkout is not a mobile in-app checkout. Store review of paid educational digital content may require specific billing policies. Do not assume exceptions.

No production guarantee until owner accepts: YouTube links are shareable, backup expiry or batch-scoped erasure is approved, email OTP/session/lockout architecture verified, PDF scan runtime and encrypted off-site restores validated, academic ambiguities resolved, app scope/platform distribution confirmed, support expectations contractually agreed. Teacher provides educational content and approvals. No payment gateway now, no card collection.

## 14. References

- https://nextjs.org/docs/app/api-reference/cli/create-next-app
- https://nextjs.org/docs/app/guides/static-exports
- https://capacitorjs.com/docs/getting-started
- https://capacitorjs.com/docs/getting-started/environment-setup
- https://capacitorjs.com/docs/cli/commands/init
- https://vercel.com/docs/monorepos/monorepo-faq
- https://supabase.com/docs/guides/local-development
- https://developer.apple.com/app-store/review/guidelines/
- https://support.google.com/googleplay/android-developer/answer/9858738
- https://docs.moodle.org/503/en/Dashboard
- https://community.instructure.com/en/instructure/kb/articles/664620
- https://community.instructure.com/en/instructure/kb/articles/662775-what-is-speedgrader

The commands were prepared for Windows PowerShell and current official CLI conventions, not executed on the developer's laptop. Review any generated configuration and dependency versions before committing.
