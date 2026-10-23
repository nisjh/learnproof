# LearnProof

**Prove learning. Not just answers.** A deployable school-pilot prototype with a real database, deterministic assessment scoring, student and teacher workflows, and authorized research exports.

## Run locally

Requires Node 22.13+ (Node 24 supported), npm, and Git. No AI API key is needed.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_loose_baron_strucker.sql
npm run dev
```

Open the URL printed by the server (normally http://localhost:5173). Apply the initial migration **once**, then only new migration files. `npm start` previews the built Worker. Node was not on PATH in the implementation environment; a checkout-local runtime exists one level up at `.tools/bin`. This is an environment convenience, not part of the deployable source.

`npm test` runs the domain/service suite using a temporary SQLite database; `npm run typecheck` checks TypeScript. `npm run test:http` tests the running local server and D1. Tests never require real student data.

## First use

1. Choose **Explore the live demo**. This creates an isolated synthetic workspace: a populated 12-participant report plus an empty student walkthrough. Synthetic records are labeled in dashboards and exports.
2. Use **Open demo session** to control its windows. Use **Try as student** and **Return to teacher** to switch safely within your own synthetic workspace.
3. Complete baseline, return to teacher, close baseline, study in student mode, open verification in teacher mode, submit as student, and close verification. Start the review timer, retrieve every assigned practice answer, and complete the timed review.
4. For a fast retention test, select **Make retention due now (synthetic only)**, open retention, and submit it as the student. The server rejects this override for real pilots.
5. Open **Research & impact**, inspect missingness and sample sizes, and download CSV.

Real staff registration is disabled unless the deployer sets the `STAFF_INVITE` runtime secret. See `env.example` (copy to `.dev.vars` for local use). Share this invitation only with school-authorized staff, create teacher/researcher accounts, then rotate the invitation. Passwords must be at least 12 characters. Staff use usernames, not student accounts. There is no email-based password recovery in this prototype; administrators need a documented account recovery procedure before a pilot.

## Architecture

- React 19, TypeScript, Tailwind 4 + authored responsive CSS.
- Next.js App Router API through Vinext on Cloudflare Workers.
- Persistent Cloudflare D1 (SQLite) with versioned Drizzle schema/migrations.
- `lib/content.ts`: 45 question drafts, scoring, mathematical normalization, confidence/summary calculations.
- `lib/service.ts`: authentication, authorization, state transitions, server scoring, analytics, exports.
- `app/api/*`: same-origin JSON mutation endpoint, authenticated state endpoint, CSV endpoint.
- `app/page.tsx`, `app/ui.tsx`: role-specific application and public landing page.
- `db/schema.ts`, `drizzle/`: database schema and generated migration.
- `tests/`: automated service and HTTP integration verification.

Records are stored server-side. Browser session storage holds only synthetic walkthrough navigation details, never live results or a staff token. Server-issued opaque sessions are hashed in the database; cookies are HttpOnly, SameSite=Strict, Secure on HTTPS, and expire after 24 hours. Student private keys and staff passwords are never returned in dashboards or research exports. Password derivation is PBKDF2-SHA256 with 100,000 iterations and a random salt, within Worker WebCrypto limits. Teacher ownership and explicit researcher grants are checked on every access. Researchers can inspect and export granted sessions and allocate unstarted participants, but cannot control teacher windows, approve questions, or delete records.

Question answers, error patterns and explanations are not included in student assessment payloads. Student scores and explanations remain withheld until the teacher closes the assessment window. Assessment expiry alone does not release feedback. A released form cannot reopen. Response submission is transactional and idempotent. Server elapsed time and client-reported per-question time are distinguished in exports; client timing is not security evidence.

## Deployment

This checkout is registered to the private Sites project in `.openai/hosting.json`. Preserve its project ID. D1 binding `DB` is provisioned by Sites; migrations apply on publication. Use Sites' source synchronization/build/package/publish workflow; do not commit runtime `.wrangler`, credentials, local databases, or `.dev.vars`.

The published site starts **owner-private**. It is appropriate for the owner's demonstration, not an automatically open school pilot. Student access in the app is pseudonymous, but the current hosting access gate can still require the owner's ChatGPT sign-in. A school pilot requires an explicitly approved hosting audience and data-processing/access arrangement. Do not change audience silently. Set `STAFF_INVITE` through runtime secrets, complete the school checklist, and verify authorized staff and student entry on the actual hosting arrangement.

Standalone Cloudflare deployment is possible using the generated `dist/server/wrangler.json`; replace local D1 IDs with an approved hosted D1 resource and apply migrations through the school's deployment process. Never upload `.wrangler/state`.

## Research and limitations

Read [the pilot guide](docs/PILOT_GUIDE.md), [data dictionary](docs/DATA_DICTIONARY.md), and [60-second demo script](docs/DEMO.md). A browser-readable version is at `/research-guide.html`. `docs/sample-synthetic-export.csv` is generated by tests and is not empirical research data.

- All content is generated draft material requiring teacher review. Parallel forms match objective/difficulty patterns, but equivalence is not psychometrically established.
- Default short forms select five matched items; the complete ten-item forms include transfer. Five-question scores have coarse 20-point resolution. Neither establishes broad mastery.
- No AI tutor API, LMS integration, email reminders, invasive surveillance, or AI-use detector is implemented. Reminder status and window scheduling are teacher-managed.
- Study/review timers enforce a minimum elapsed interval, not attention. Timing does not guarantee equal engagement.
- Scores, within-participant gains, group differences, and the complete-case OLS baseline-adjusted difference are descriptive. The OLS model assumes a common baseline slope and unclustered independent residuals; it is not a causal effect. Missingness, selection, prior knowledge, clustering, and small samples can bias results. Approximate normal intervals should not be treated as confirmatory inference.
- The app does not guarantee independent work in unsupervised mode. Supervised labels record the teacher-selected setting, not technological proof of independence.
- Deletion removes active application records; hosting backups and legal retention depend on the operator's policy. Individual withdrawal can be handled by a scoped administrative deletion procedure; the UI currently deletes a whole session.
- Sessions are capped at 150 participants for this first pilot. Workload and satisfaction are self-reported. Rate limits, compact requests and scoped access are implemented, but this is not an independent penetration test or a legal compliance certification.

## Vercel deployment

The `vercel/` project builds this same frontend using standard Next.js and connects it through a same-origin API gateway to the existing Sites backend and D1 database. Import `nisjh/learnproof` with root directory `vercel` and include source files outside that directory. See [Vercel setup and architecture](vercel/README.md). Backend changes still require a separate Sites deployment.
