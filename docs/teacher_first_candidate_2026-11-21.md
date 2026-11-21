# Teacher-first, subject-neutral authoring candidate

Prepared from production commit `ee3225897c868b79c4d7a32d7fe2613fb4b1b7ce`. This candidate has not been pushed or deployed. The prior exact release approval does not cover this frontend and backend update.

## What changes

The homepage opens the real check builder: class name, check name and learning objective are editable immediately, with existing teacher authentication inline. Signed-out drafts remain in React memory; no draft, class or assignment writes occur until authentication. A draft carries through sign-in or registration. If an account already has a saved draft, the teacher chooses which to continue before saving; existing work is not silently replaced. Signed-in teachers land directly in the builder and can create a class, write questions, review conditions and assign. Existing class-code enrollment, teacher navigation and AIWISE identity remain.

Teacher-authored questions accept subject-neutral concept labels. Multiple-choice keys and finite numeric answers are scored deterministically. Essays and free-text reasoning are not graded. The existing roots format remains available for saved legacy questions. New checks do not insert quadratic examples or practice. Learning material uses completed Baseline explanations; practice reuses completed Verification items, never future Retention questions. Existing quadratic adaptive workflows remain accessible through explicit Pilot / Demo or legacy testing paths, with existing data unchanged.

For a full learning cycle, teachers can map each wrong Verification choice to an explicit misconception label. These are evidence signals, not confirmed diagnoses. The teacher writes distinct delayed items for each mapped label and shared delayed items covering every concept. The delayed selector uses only recorded, incorrect, matched-pattern Verification responses. Unmapped wrong answers and correct answers use the shared path; multiple mapped signals include the matching items. It does not infer diagnoses from free text. Chosen item IDs are persisted in the existing attempt record, reused on reload, and enforced on draft save and submission. Existing review completion, retention schedule, supervision and access rules still apply. Scores across different personalized forms are descriptive and not directly comparable measures of ability.

## Storage and rollout

No schema or migration change is required. Optional authoring and target metadata use the existing `sessions.questions` JSON. Evidence uses the existing responses fields, and selected items use `attempts.question_ids`. No router, gateway, environment, permissions, paid service or production-record changes are included.

This is **not frontend-only**. Deployment needs separate precise approval for the tested commit to GitHub main, the existing Cloudflare backend, and the existing Vercel site. Deploy the compatible backend first, retaining its variables/bindings and data, then publish the frontend. The `templates` response advertises `generic-retention-v1`; the new builder blocks saving and assignment if the backend lacks this capability. Do not deploy the new frontend alone. Do not roll the backend back to an older version after generic assignments have been created without a compatible rollback plan: an older backend cannot enforce the new personalized item-selection contract. No live deployment is performed by this task.

## Verification

Tests use only temporary SQLite and the separate local D1 persistence directory `.wrangler/teacher-first-2026-11-21`. Browser tests hard-reject non-local origins. Test-only clock adjustments are local SQL scoped to the newly created fictional sessions; there is no production clock override endpoint.

The Biology fixture distinguishes “Soil supplies most plant mass” from “Sunlight is a material ingredient.” The History fixture distinguishes “Primary sources are automatically accurate” from “Later accounts are always useless.” In each subject, two fictional learners have the same Verification score but different exact wrong-choice evidence and different delayed item sets. Shared fallback is tested for unmapped and correct answers. These tests demonstrate software behavior only, not educational validity or effectiveness.

Evidence and final command outcomes are recorded in `outputs/teacher-first/` and the external release handoff. Known initial failures include a leftover math-specific study heading (fixed), an untouched guest draft incorrectly competing with a saved account draft (fixed), two low-contrast results labels (fixed), local Wrangler retaining an old asset manifest after rebuild (server restarted), a browser assertion checking a draft before authenticated reload completed (test now waits for restoration), and a mobile test attempting hidden sidebar navigation (test uses the visible menu). The obsolete factoring-homepage browser test is replaced by the teacher-first suite; factoring domain and explicit legacy/pilot regression fixtures remain.

The existing Next.js 16.4.2 dependency emits a security advisory. The normal subsequent production build continues without disabling checks; a dependency security update remains recommended separately. This candidate does not change dependencies or claim a general security audit. The previously reviewed official November security release recommends at least 16.4.5: https://nextjs.org/blog/november-2026-security-release.

## Final results

- Root TypeScript and ESLint: passed with no errors or warnings. Changed browser scripts also passed their final lint check.
- Service/domain tests: 46 passed, including both subject-neutral full-cycle cases, mapped and unmapped evidence, correct-answer fallback, invalid authoring, ownership, timing, stored delayed-item selection and submission guards.
- Gateway tests: 7 passed. Local HTTP suite: 8 passed.
- Worker production build and Vercel webpack production build: passed. Vercel first paused with the existing security advisory; the unchanged normal retry passed with the advisory still present. No check was disabled.
- Teacher-first browser suite: passed at 1440, 390 and 320px signed out; full Biology and History teacher/student flows passed on desktop and mobile. Four fictional learners demonstrated distinct delayed paths within equal-score pairs. Eleven axe audits returned zero violations; no JavaScript errors. Guest drafting attempted zero writes. Saved-account draft conflicts and backend incompatibility safeguards passed.
- Legacy wizard/student baseline–verification–retention cycle: passed, including serialized draft-save regressions, restored drafts and retention becoming available without reload.
- Explicit adaptive classroom and pilot suites: passed on the final candidate. One concurrent classroom repeat timed out waiting for reflection display; a serial rerun of the unchanged suite passed. The cause of that intermittent timeout is not established, and its failed log is retained rather than treated as a proven product fix.
- Read-only release smoke: passed locally at desktop/mobile with all non-GET/HEAD requests blocked, zero attempted writes, corrupt/unavailable storage recovery, anonymous drafting/reset and teacher/student entry checks. Production candidate verification is intentionally unrun because this candidate is not deployed.

Key logs: `typecheck-final.log`, `lint-final.log`, `lint-tests.log`, `unit-final.log`, `gateway.log`, `http.log`, `worker-build-final.log`, `vercel-build-retry.log`, `browser-final.log`, `browser/result.json`, `legacy-final.log`, `classroom-retry.log`, `pilot-final.log`, and `read-only-smoke/result.json`, all under `outputs/teacher-first/`. The failed concurrent repeat is `classroom-final.log`.
