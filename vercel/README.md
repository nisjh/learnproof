# LearnProof on Vercel

Vercel hosts the Next.js frontend and a same-origin API gateway. Production uses the owner-managed Cloudflare Worker at `https://learnproof-classroom.learnproof-nisjh.workers.dev` with a fresh D1 database approved by the owner on 5 November 2026. Old Sites accounts and data remain on the former backend. Users register new accounts on the public Vercel URL. The same classroom backend code runs on Cloudflare.
Import `nisjh/learnproof`, select root directory `vercel`, enable source files outside the root directory, use Next.js and Node 22/24. Build: `npm run build`. Install: `npm ci`. Set `LEARNPROOF_BACKEND_URL` to the verified Worker origin. Database credentials are not needed in Vercel because the Worker uses its bound D1 database. The build copies the shared frontend and public assets from the repository root; edit those originals, not generated copies here.

Only `/api/action`, `/api/state`, `/api/export`, and `/api/material` are forwarded. The gateway enforces same-origin mutations and a 64 KB body limit (400 KB for bounded PDF JSON), forwards only LearnProof cookies, preserves both HttpOnly session cookies, disables caching, and rejects upstream redirects. Existing backend authorization still applies. Authentication rate limits are applied by the backend to Vercel egress IPs, so heavy concurrent login traffic can share a limit; reassess before scaling a school rollout.

Git pushes rebuild the frontend/gateway after Vercel Git integration is enabled. Changes to the Cloudflare service require a separate Worker deployment through the documented direct Cloudflare procedure. Email/password teacher registration is open without an invitation. Legacy invitations remain required for researcher self-registration. Deploy the backend migration before the updated frontend.

## Verification (2026-10-23)

- Standard Next.js 16.4.2 production build and TypeScript check pass.
- Five gateway tests cover CSRF, host handling, cookie filtering/preservation, request limits, response errors, CSV and redirects.
- Seven HTTP checks against the local production gateway and the live backend passed using isolated synthetic demo records: anonymous access, teacher login, student assessment submission, withheld/released feedback, CSV and access isolation. The original test runner's final label says “local D1”; in this run the gateway used the hosted D1 backend.
- The Vercel package installation reports zero known dependency vulnerabilities after updating Next.js from 16.3.4 to 16.4.2.

## Configurable backend

The server-only `LEARNPROOF_BACKEND_URL` environment variable selects the deployed backend origin. It accepts an HTTPS origin only; omit it to keep the existing Sites backend. Set it on the appropriate preview branch before testing, then on production before the matching release. See [direct Cloudflare deployment](../docs/cloudflare_deployment.md). No scoring or database logic moves into the gateway.
