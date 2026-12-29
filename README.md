# LearnProof

**Prove learning. Not just answers.** A classroom learning platform with a real database, deterministic assessment scoring, student and teacher workflows, and authorized research exports.

## Run locally

Requires Node 22.13+ (Node 24 supported), npm, and Git. No AI API key is needed: optional AI features have deterministic offline fallbacks (see [AI and scaling](docs/AI_AND_SCALING.md)).

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_loose_baron_strucker.sql
node --import ./scripts/sites-env.mjs node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_small_sharon_ventura.sql
npm run dev
```

Open the URL printed by the server (normally http://localhost:5173). Apply the initial migration **once**, then only new migration files. `npm start` previews the built Worker. Node was not on PATH in the implementation environment; a checkout-local runtime exists one level up at `.tools/bin`. This is an environment convenience, not part of the deployable source.

`npm test` runs the domain/service suite using a temporary SQLite database; `npm run typecheck` checks TypeScript. `npm run test:http` tests the running local server and D1. Tests never require real student data.

## First use

Teachers can register with an email and a password of at least 12 characters; no invitation is required. Create a class, choose **Create Check**, review the quadratic questions and scoring, choose Quick / Independent / Full Cycle, and assign. Share the class code/link. Students choose a learning name and password, join the class, and open an assigned check. Home points to the next task; My Learning and Progress show recorded evidence.

Unsupervised checks progress automatically. Supervised checks retain teacher-controlled windows, available from the selected check. Existing session-code / participant-ID / private-key login remains available under the join form. Existing classes can generate a class code without changing their old sessions.

**Explore Demo** creates isolated synthetic records, with teacher/student switching in the demo banner. Advanced research and data-management tools are under **Settings → Open authorized research tools**. Researchers still require a valid `STAFF_INVITE` and explicit grants. This invitation is a legacy staff authorization mechanism, not an organization-management system.

Email is a login identifier; email verification and email password recovery are not implemented. Google OAuth is not implemented; the supported self-registration option is email/password. Password changes are available in Settings and revoke other sessions.

## Architecture

- React 19, TypeScript, Tailwind 4 + authored responsive CSS.
- Next.js App Router API through Vinext on Cloudflare Workers.
- Persistent Cloudflare D1 (SQLite) with versioned Drizzle schema/migrations.
- `lib/content.ts`: 45 question drafts, scoring, mathematical normalization, confidence/summary calculations.
- `lib/service.ts`: authentication, authorization, state transitions, server scoring, analytics, exports.
- `app/api/*`: same-origin JSON mutation endpoint, authenticated state endpoint, CSV endpoint.
- `app/page.tsx`, `app/ui.tsx`: shared shell, assessment runner and retained advanced tools.
- `app/workspaces.tsx`, `app/check-wizard.tsx`: simple workspaces, class joining and four-step assignment.
- `lib/question-validation.ts`: supported question formats, answer keys and parallel-form structure validation.
- `lib/ai/`: optional OpenAI-compatible provider client, validated coaching hints, study plans, class insights and authoring suggestions with offline fallbacks.
- `db/schema.ts`, `drizzle/`: database schema and generated migrations (including `0004_scale_ai.sql` for `ai_cache` and additive indexes).
- `tests/`: automated service and HTTP integration verification.

Records are stored server-side. Browser session storage holds only synthetic walkthrough navigation details, never live results or a staff token. Server-issued opaque sessions are hashed in the database; cookies are HttpOnly, SameSite=Strict, Secure on HTTPS, and expire after 24 hours. Student private keys and staff passwords are never returned in dashboards or research exports. Password derivation is PBKDF2-SHA256 with 100,000 iterations and a random salt, within Worker WebCrypto limits. Teacher ownership and explicit researcher grants are checked on every access. Researchers can inspect and export granted sessions and allocate unstarted participants, but cannot control teacher windows, approve questions, or delete records.

Question answers, error patterns and explanations are not included in student assessment payloads. Supervised/legacy scores and explanations remain withheld until the teacher closes the assessment window. Self-paced results are released only to the participant who submitted. Check drafts and answer drafts are stored in D1. Assessment expiry alone does not release feedback. A released form cannot reopen. Response submission is transactional and idempotent. Server elapsed time and client-reported per-question time are distinguished in exports; client timing is not security evidence.

## Deployment

This checkout is registered to the public Sites project in `.openai/hosting.json`. Preserve its project ID. D1 binding `DB` is provisioned by Sites; migrations apply on publication. Use Sites' source synchronization/build/package/publish workflow; do not commit runtime `.wrangler`, credentials, local databases, or `.dev.vars`.

The production frontend is public at https://learnproof-nine.vercel.app. Its API gateway uses the public Sites backend at https://learnproof-pilot-hjw.dreamymug4.chatgpt.site. App data still requires authentication and scoped authorization. Publish backend migrations/code first through Sites, then push the frontend to GitHub main to trigger Vercel. Preserve the existing audiences and project IDs. See [redesign implementation and verification](docs/REDESIGN_REPORT.md).

Standalone Cloudflare deployment is possible using the generated `dist/server/wrangler.json`; replace local D1 IDs with an approved hosted D1 resource and apply migrations through the school's deployment process. Never upload `.wrangler/state`.

## Research and limitations

Read [the pilot guide](docs/PILOT_GUIDE.md), [data dictionary](docs/legacy_data_dictionary.md), and [60-second demo script](docs/DEMO.md). A browser-readable version is at `/research-guide.html`. `docs/sample-synthetic-export.csv` is generated by tests and is not empirical research data.

- All content is generated draft material requiring teacher review. Parallel forms match objective/difficulty patterns, but equivalence is not psychometrically established.
- Default short forms select five matched items; the complete ten-item forms include transfer. Five-question scores have coarse 20-point resolution. Neither establishes broad mastery.
- Optional server-only AI supports practice coaching hints, post-practice study plans, teacher class summaries and authoring suggestions; without `AI_API_KEY` these use deterministic offline fallbacks. AI is excluded from independent checks, diagnostic/probe/mastery decisions and scoring, and only curriculum text, hint history, aggregate counts or authored parameters are sent to a provider. No free-form AI tutor/chat, LMS integration, email reminders, invasive surveillance, or AI-use detector is implemented. Reminder status and window scheduling are teacher-managed.
- Study/review timers enforce a minimum elapsed interval, not attention. Timing does not guarantee equal engagement.
- Scores, within-participant gains, group differences, and the complete-case OLS baseline-adjusted difference are descriptive. The OLS model assumes a common baseline slope and unclustered independent residuals; it is not a causal effect. Missingness, selection, prior knowledge, clustering, and small samples can bias results. Approximate normal intervals should not be treated as confirmatory inference.
- The app does not guarantee independent work in unsupervised mode. Supervised labels record the teacher-selected setting, not technological proof of independence.
- Deletion removes active application records; hosting backups and legal retention depend on the operator's policy. Individual withdrawal can be handled by a scoped administrative deletion procedure; the UI currently deletes a whole session.
- Generated legacy rosters are capped at 150 participants. Class-code enrolment is not capped. Workload and satisfaction are self-reported; wizard setup duration is measured client-side for the current wizard visit and is not evidence of usability without a teacher study. Rate limits, compact requests and scoped access are implemented, but this is not an independent penetration test or a legal compliance certification.

## Vercel deployment

The `vercel/` project builds this frontend using standard Next.js. Its same-origin API gateway connects to the owner-managed Cloudflare Worker and D1 database through `LEARNPROOF_BACKEND_URL`. The public URL is https://learnproof-nine.vercel.app. GitHub `main` deploys the frontend; backend updates use the direct Cloudflare procedure in [deployment instructions](docs/cloudflare_deployment.md). Old Sites data remains separate after the owner-approved fresh-database cutover.

## Diamond Challenge 2027 factoring pilot

The additive `classroom-2027.2` workflow includes confirmatory M1/M2 diagnosis, exact math verification, bounded differentiated practice and unseen reassessment, private reviewed PDF materials, teacher overrides, separate external outcomes and synthetic-safe exports. Apply migration `0002_wise_vapor.sql` after the existing migrations, then `0003_db_guardian.sql` and `0004_scale_ai.sql` (AI cache and scaling indexes).

Start with [the teacher guide](docs/teacher_pilot_guide.md), [architecture](docs/pilot_architecture.md), [AI and scaling](docs/AI_AND_SCALING.md), [taxonomy](docs/misconception_taxonomy.md), [evaluation protocol](docs/evaluation_protocol.md), [data dictionary](docs/data_dictionary.md), [privacy checklist](docs/pilot_privacy_checklist.md), and [acceptance results](docs/acceptance_test_results.md). The browser guide is `/pilot-guide.html`; legacy checks and their protocol remain available.

The current release uses the matching classroom backend. See [acceptance results](docs/acceptance_test_results.md) for verification and limitations. Synthetic verification demonstrates software behavior, not educational effectiveness.

The classroom workflow supports Core/Transfer question selection and constrained numeric authoring, server-generated answer keys, teacher preview/approval, and immutable published assessment banks. Synthetic learners enroll through the same class login and use the same scoring, diagnosis, practice and reassessment as ordinary learners. See [classroom verification](docs/acceptance_test_results.md).

### Priority 2 feature migration (PR #4)

Apply the additive `0005_priority2_features.sql` after `0004_scale_ai.sql` in a local/staging database before a backend release. The migration preserves existing users and session records; existing sessions default to shuffle disabled. Password recovery is deliberately unavailable until secure email delivery and verified single-use tokens are implemented. No public response contains reset tokens. This branch must not be released to production until the backend migration and deployment have been approved and verified.
