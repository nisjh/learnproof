# Homepage starter — 21 November 2026

The homepage opens directly onto a working, anonymous factoring activity. Three questions cover positive factor pairs, opposite signs, and a repeated factor. Every answer choice has specific feedback based on its expansion or sum/product; hints, keyboard operation, next-question and practice-again controls work locally.

The starter uses React component state only. It has no names, enrollment form, API calls, storage writes or analytics. Choices reset on leaving the homepage or reloading. Student class-code access, teacher sign-in/dashboard behavior, teacher registration, the existing demo and AIWISE branding remain available. The previous introductory hero is replaced; supporting information follows the activity.

Production scope is frontend only: `app/ui.tsx` and `app/globals.css`, synced by the existing Vercel build. No gateway/backend code, Cloudflare deployment, database schema, environment settings or dependencies are changed. No production records are created by verification.

## Verification

- 44 domain/service tests and 7 gateway tests pass.
- Root typecheck and lint pass.
- Local Worker build (for isolated test fixtures) and Vercel production webpack build pass.
- The new `tests/browser-starter.mjs` checks all 12 answer choices at 1440×900, 390×844 and 320×740, with initial choices visible without scrolling, no horizontal overflow, hints, keyboard interaction, reset/reload and teacher/student entry routes.
- All three viewports report zero axe violations, zero JS errors, zero starter network requests, and no browser-storage changes. Non-GET/HEAD requests are blocked in the starter test, including when run against production.
- All 8 HTTP checks and the legacy/classroom/pilot browser suites pass using isolated local fictional records. No test is allowed to create production records.
- Initial accessibility checks found existing low-contrast supporting text and a missing landmark around the AIWISE banner. Text colors and the landmark were corrected, with the branding unchanged.

Evidence is in `outputs/homepage-starter/`: build/check logs, browser screenshots and machine-readable results. Public verification uses the same starter interaction test and the existing anonymous smoke test. Exact production identifiers are recorded in the release handoff after deployment.

## Dependency advisory follow-up

The first Vercel build compiled and typechecked, then issued a one-time security advisory for the existing Next.js 16.4.2 dependency. The normal final build passed without disabling any checks or changing dependencies. The [official November security release](https://nextjs.org/blog/november-2026-security-release) recommends upgrading to at least 16.4.5. Current source has no Cache Components/use-cache calls, no Next image component/configuration, and no Edge runtime route; this deployment uses Vercel's Node route handler rather than the described self-hosted proxy configuration. Based on that feature review, the reported exploit prerequisites do not appear in this application. This is not a general security assurance. A dependency security update remains recommended as separate follow-up work.
