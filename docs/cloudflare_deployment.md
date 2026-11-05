# Direct Cloudflare deployment and Vercel cutover

Status: backend and public Vercel production deployed; hosted classroom and 30-learner dashboard verification passed. On 5 November 2026 the owner explicitly approved a fresh database, leaving old accounts and data on Sites. Cloudflare OAuth authorization and all three remote migrations completed. Existing Sites identity and data remain unchanged.

## Architecture

Deploy the existing built Worker with its existing `DB` binding into the owner's Cloudflare account. This uses the same API routes, authentication, SQL schema, scoring, diagnosis, adaptation and teacher interface. It creates no separate demonstration engine. The frontend stays in the existing Vercel `learnproof` project.

The Vercel gateway reads server-only `LEARNPROOF_BACKEND_URL`. Until explicitly configured it retains the existing Sites origin. The configured value must be an HTTPS origin with no credentials, path, query or fragment. Cookie filtering, CSRF checks, no-store responses and redirect rejection remain enforced.

## Deployment sequence

1. Create/sign into the owner's Cloudflare account and authorize Wrangler through its browser login. Never send credentials in chat. Confirm account identity with `wrangler whoami`.
2. Create a fresh D1 database (suggested name `learnproof-classroom`) in that account. Do not import local QA records or copy credentials from Sites. Do not change existing Sites resources.
3. Run `npm run build`, then `node scripts/prepare-cloudflare.mjs <account-id> <database-id> learnproof-classroom learnproof-classroom`. This prepares `outputs/cloudflare/wrangler.json` from the existing production bundle; it does not provision or deploy resources. Use actual returned resource IDs, never validation fixtures.
4. Apply all migrations to the new database with the repository's pinned Wrangler: `wrangler d1 migrations apply DB --remote --config outputs/cloudflare/wrangler.json`. Confirm all three migrations completed.
5. Deploy with `wrangler deploy --config outputs/cloudflare/wrangler.json`. Verify the actual returned Worker URL, anonymous API state, version `classroom-2027.2`, authentication and DB-backed actions. Provision no optional researcher invitation unless explicitly needed; ordinary teacher registration does not require one.
6. Set `LEARNPROOF_BACKEND_URL` for the review branch's Vercel preview environment to that Worker origin and create a matching preview build. Verify the teacher-created assessment, normal enrollment, persistence, privacy boundaries, targeted practice, reassessment and exports through the gateway.
7. Set the same backend origin for Vercel production only when ready for cutover, release the matching tested source to production, and repeat hosted verification on `https://learnproof-nine.vercel.app`. A new deployment is required for environment changes to take effect. Users create new accounts because this is an explicitly approved fresh database.
8. Record Worker URL, account/database IDs, migration results, Vercel deployment/commit and hosted test results. Keep passwords, authentication state and database exports out of Git.

## Verification performed before account setup

- Seven gateway tests pass, including configurable-backend forwarding, cookie/Origin isolation and rejection of unsafe configuration.
- Wrangler dry-run successfully packages the existing production Worker and assets with the DB binding; validation used dummy IDs and created no cloud resources.
- The local fresh-database migration and frontend build are recorded under `outputs/cloudflare`.

## Rollback

Before production cutover, retain the current deployment and Sites backend. If the new deployment fails, restore the prior frontend deployment and its prior backend configuration together. Old and new databases are separate: after real writes reach the new database, switching back would hide those records from the public interface. Preserve the new database and reconcile records before any such rollback. Never delete either database as a deployment repair.

References: [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [D1 import/export](https://developers.cloudflare.com/d1/best-practices/import-export-data/).

## Provisioned resources — 5 November 2026

- Cloudflare account: `144d3e18dcb998c47175d369aa3f0b02`.
- Worker: `learnproof-classroom`, version `da22fb6b-65ad-43f4-aa81-8fb48c7e0ffd`.
- Backend: https://learnproof-classroom.learnproof-nisjh.workers.dev . HTTP redirects to HTTPS.
- D1 database: `learnproof-classroom`, ID `aa468841-9284-4683-a8ad-7c09a5d66828`, APAC location.
- Applied migrations: 0000, 0001, 0002. Old Sites data was not imported or deleted.
- Vercel project: `prj_07ZXH2mcbz1tbYz1WbP5DP2xNRiY`, team `team_5nzoBrW01OMutmpjRt2uzX2Y`.
- Preview deployment `dpl_3n3DLnnS9hLrGBnLme6LtadqZxvn` uses the new backend through a branch-scoped `LEARNPROOF_BACKEND_URL`.
- Fresh workers.dev TLS activation initially failed; HTTPS began working without disabling certificate verification.

Recreate the local deployment configuration after building with:

```sh
node scripts/prepare-cloudflare.mjs 144d3e18dcb998c47175d369aa3f0b02 aa468841-9284-4683-a8ad-7c09a5d66828 learnproof-classroom learnproof-classroom
```

The IDs above are resource identifiers, not credentials. Wrangler stores OAuth credentials outside the repository. The hosted test supports `TEST_AUTHORIZED_HOST` and `TEST_OUTPUT_DIR`; protected-preview access is passed in memory through `TEST_ACCESS_URL`, never committed or written into test artifacts.

## Deployment hardening

The teacher evidence endpoint now loads assessment evidence in bulk, preserving issued decisions and using the same policy for unissued next steps. A 30-learner service regression stays within 12 database queries; all 44 service tests pass. This avoids the [50-query free-plan invocation limit](https://developers.cloudflare.com/d1/platform/limits/). Worker execution uses regional placement near the observed ICN database primary (`aws:ap-northeast-2`) to avoid repeated intercontinental SQL round trips.

An initial preview classroom run completed learner A but timed out during a response for learner B. Hosted QA was given explicit bounded timeouts and rerun after placement and evidence-read fixes. Failed-run artifacts remain separate under `outputs/cloudflare/preview`; final-run artifacts use `outputs/cloudflare/preview-final`.

## Verified public release

- Public URL: https://learnproof-nine.vercel.app .
- Functional source commit: `c9e0d114a5a1e17a29694dccc5a47360cc90fb70` on `main`.
- Verified Vercel production deployment: `dpl_5Mn2CJcRxjkkvWkJf5nNYeAEcfNL` (Git integration).
- Production `LEARNPROOF_BACKEND_URL` points to the owner-managed Worker above.
- Both protected-preview and public-domain classroom browser tests passed. Public verification also covered 30 normal enrollments in one synthetic assessment, correct missing scores for unfinished learners, explicit synthetic export inclusion, response CSV, and authorization denials.
- Test results and screenshots: `outputs/cloudflare/production/`; detailed narrative: [acceptance report](acceptance_test_results.md).
- Subsequent documentation-only commits may produce newer Vercel deployment IDs with unchanged application code.
