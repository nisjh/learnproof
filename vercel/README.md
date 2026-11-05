# LearnProof on Vercel

Vercel hosts the Next.js frontend and a same-origin API gateway. The existing public Sites backend and Cloudflare D1 remain the system of record; this is not a database migration. Keep the Sites backend active and public. Sessions use host-only cookies, so users sign in again on the Vercel URL. Student records, teacher accounts, and session codes remain shared.

Import `nisjh/learnproof`, select root directory `vercel`, enable source files outside the root directory, use Next.js and Node 22/24. Build: `npm run build`. Install: `npm ci`. No new database or API credentials are needed. The build copies the shared frontend and public assets from the repository root; edit those originals, not generated copies here.

Only `/api/action`, `/api/state`, and `/api/export` are forwarded. The gateway enforces same-origin mutations and a 64 KB body limit, forwards only LearnProof cookies, preserves both HttpOnly session cookies, disables caching, and rejects upstream redirects. Existing backend authorization still applies. Authentication rate limits are applied by the backend to Vercel egress IPs, so heavy concurrent login traffic can share a limit; reassess before scaling a school rollout.

Git pushes rebuild the frontend/gateway after Vercel Git integration is enabled. Changes to the Cloudflare service still require a Sites deployment. Email/password teacher registration is open without an invitation. Legacy invitations remain required for researcher self-registration. Deploy the backend migration before the updated frontend.

## Verification (2026-10-23)

- Standard Next.js 16.4.2 production build and TypeScript check pass.
- Five gateway tests cover CSRF, host handling, cookie filtering/preservation, request limits, response errors, CSV and redirects.
- Seven HTTP checks against the local production gateway and the live backend passed using isolated synthetic demo records: anonymous access, teacher login, student assessment submission, withheld/released feedback, CSV and access isolation. The original test runner's final label says “local D1”; in this run the gateway used the hosted D1 backend.
- The Vercel package installation reports zero known dependency vulnerabilities after updating Next.js from 16.3.4 to 16.4.2.

## Configurable backend

The server-only `LEARNPROOF_BACKEND_URL` environment variable selects the deployed backend origin. It accepts an HTTPS origin only; omit it to keep the existing Sites backend. Set it on the appropriate preview branch before testing, then on production before the matching release. See [direct Cloudflare deployment](../docs/cloudflare_deployment.md). No scoring or database logic moves into the gateway.
