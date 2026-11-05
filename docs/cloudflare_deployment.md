# Direct Cloudflare deployment and Vercel cutover

Status: prepared, not deployed. On 5 November 2026 the owner explicitly approved a fresh database, leaving old accounts and data on Sites. Cloudflare account creation and CLI authorization are pending. Existing Sites identity and production routing remain unchanged until hosted validation succeeds.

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
