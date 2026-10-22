# Verification report — 22 October 2026

Verified using synthetic data only.

- TypeScript strict checking: passed.
- Production Worker build: passed through the Sites build helper.
- Domain/service suite: 20 tests passed using a temporary SQLite database and the generated migration. Covers all 45 canonical answers, accepted roots/fractions, incorrect answers, misconception patterns, Brier score, baseline-adjusted regression, teacher authentication/invitation, approval gates, class isolation, private student join, withheld answers, submission idempotence, allocation lock, full baseline-study-verification-practice-retention journey, timed review, seven-day gate, synthetic-only time override, persistence across service instances, researcher grants, CSV escaping, feedback, dropout, and deletion.
- Local HTTP/D1 suite: 7 checks passed against both the development server and built Worker. Covers landing/protocol serving, anonymous denial, cross-origin rejection, real D1 demo creation, HttpOnly cookies, student switching, submission/feedback withholding, teacher release, CSV download and cross-teacher isolation.
- Browser: Microsoft Edge on macOS. Inspected rendered landing page, teacher overview, synthetic labels, student switch, baseline question entry and confidence progression. Checked responsive student dashboard at iPhone SE emulation (375 × 667) and narrow/medium browser widths. No screenshot is used as a substitute for server authorization tests.

During verification, the built preview initially served an old asset map until restarted after rebuilding. A first post-restart request returned a transient 503; the complete HTTP suite subsequently passed. The development and production preview data stores are local only, separate from the hosted D1 database.

Limits: no real student pilot, independent security audit, psychometric form-equivalence study, physical-phone test, Safari/Firefox coverage, or live notification delivery. The complete journey is covered by automated service tests; the browser walkthrough sampled the primary controls rather than manually repeating every assessment item. School account invitation, hosting audience, and consent/assent must be configured before a real pilot. Deployment outcome is reported separately after the hosting service confirms it.
