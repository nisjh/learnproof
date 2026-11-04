# Acceptance results — 5 November 2026

**Status: locally verified; production release blocked by hosting access.** All data used below is synthetic. This report does not claim school authorization, ethics approval, psychometric validation or learning effectiveness.

## Verified results

| Check | Result | Evidence |
|---|---|---|
| Existing and new service tests | **43 passed, 0 failing** | `npm test`: 29 existing checks plus 14 adaptive/classroom checks, temporary SQLite with all migrations |
| T1 exact math | Passed | Every canonical template, factor order, wrong signs, unordered roots, malformed/unsafe notation and equivalent-but-unfactored manual review |
| T2 M1 / T3 M2 | Passed | Single errors remain possible; distinct confirmatory patterns support the appropriate hypothesis |
| T4 equal-score paths | Passed | Both synthetic diagnostics 75%; first practices `is1` and `iz1`; unique bounded paths and separate reassessment criteria |
| T5 uncertainty | Passed | Unsupported notation stays ungraded; contradictory probes stop for teacher review |
| T6 materials | Passed | Valid one-page PDF fixture, extracted text, manual fallback for no-text PDF, approval/assignment association, wrong type/active content/oversize rejection |
| T7 interaction evidence | Passed | Required confidence before feedback, nullable reasoning, persisted hints/revisions/reflections, stale submission rejection, hints denied in reassessment |
| T8 teacher evidence | Passed | Browser comparison and decision traces, stage accuracy/confidence, scoped rejection and persisted review history |
| T9 evaluation | Passed | Independent score import with both conditions, missing delayed value preserved, synthetic excluded by default, consent-filtered walkthrough export |
| T10 authorization | Passed | Other teacher/learner denials, scoped materials and cohorts, no future student answer keys, active-data deletion |
| HTTP against local D1 | **8 passed** | Authentication, CSRF, cookies, switching/returning, CSV isolation, dedicated PDF endpoint |
| Vercel gateway | **6 passed** | Route/method/type/body limits, cookie filtering, redirects/errors, material payload bounds |
| Ordinary classroom browser journey | **Passed** | Normal teacher registration, class creation, PDF upload/approval, custom question parameters, preview/approval/publication, two separate enrollments, 75% each, distinct probes/practice/mastery, fresh student login, teacher traces, synthetic export exclusion |
| Pilot browser journey | **Passed** | Actual PDF upload → approval → assignment → two traces → both learner views → teacher rejection → external import/export → fresh misconception-specific student path → hints, revision/reflection → reassessment completion |
| Legacy browser journey | **Passed** | Registration, class creation/join, old check wizard, draft persistence, baseline, practice, verification, delayed check, teacher results |
| Accessibility / responsive | Passed sampled screens | Pilot teacher screen: zero axe violations; legacy teacher/student screens: zero axe violations; pilot mobile width 390px has no horizontal overflow; zero captured JavaScript errors in both journeys |
| TypeScript | Passed | `npm run typecheck` |
| Backend production build | Passed | `npm run build`, including `/api/material` |
| Vercel frontend build | Passed | `npm --prefix vercel run build` |
| Clean migration install | Passed | 0000 + 0001 + 0002 applied to a fresh local D1 directory before the final browser checks |
| Existing public site | Reachable | Homepage HTTP 200 and anonymous `/api/state` returns no user |
| New production release | **Not deployed / not verified** | Sites publishing tools absent; Vercel team lookup returned 403 requiring team consent |

## Problems encountered and resolved

- Corrected a test's outdated comparison-condition label to the validated `google_forms_teacher_feedback` contract.
- Tightened factor-format recognition: an equivalent sum containing a multiplication is not accepted as demonstrated factorization.
- Corrected the demo banner's text contrast after axe reported 4.23:1.
- Corrected browser selectors where two collapsed hypothesis forms had the same field label.
- Restarted the local production Worker after rebuilding: its development reload retained old asset references, causing 404 assets. Tests then ran against a stable build.
- Replaced an older partially migrated QA database (missing the pre-existing `teacher_drafts` table) with a clean database installed from all three migrations. The legacy workflow passed without deleting or weakening existing functionality.
- A transient HTTP 503 occurred during local server/test activity; the complete final HTTP suite passed against the clean, stable server.

No known failing automated checks remain in the final local run. Nonblocking build messages remain: Vinext's static route classification limitation and Next's multiple-lockfile root warning. These do not establish hosted-runtime correctness.

## Reproduce

Use Node 22.13+ (this run used Node 24.21), install dependencies through the repository's existing installation process, then:

```sh
npm run typecheck
npm test
npm --prefix vercel test
npm run build
npm --prefix vercel run build
```

Create a disposable local D1 store, applying all `drizzle/*.sql` in order with Wrangler `d1 execute DB --local --config dist/server/wrangler.json --persist-to <QA-directory> --file <combined-migrations.sql>`. Start the built Worker on localhost using the same `--persist-to` directory. Do not use a production database or a store containing real records.

Run:

```sh
TEST_URL=http://127.0.0.1:5174 npm run test:http
TEST_URL=http://127.0.0.1:5174 node tests/browser-classroom.mjs
TEST_URL=http://127.0.0.1:5174 node tests/browser-pilot.mjs
TEST_URL=http://127.0.0.1:5174 TEST_PERSIST_PATH=<QA-directory> node tests/browser-redesign.mjs
```

Browser tests require Playwright, axe-core/playwright and Chrome. Optional `LEARNPROOF_PLAYWRIGHT_MODULE`, `LEARNPROOF_AXE_MODULE` and `CHROME_EXECUTABLE` point to an existing QA installation; they are not production dependencies. The legacy test advances timestamps only in its disposable local fixture. Restart the Worker after a new build. The pilot test bundles its own curriculum fixture and uses the valid PDFs under `tests/fixtures`.

Local artifacts (gitignored): `outputs/pilot/browser-result.json`, `axe.json`, teacher/student screenshots, `unit-tests.log`, `build.log`, `migrations.log`; legacy screenshots under `outputs/redesign`. The user-facing browser preview host was unavailable, so verification used the automated local Chrome browser and saved screenshots.

## Release gate and remaining work

The new source is intended for `codex/learnproof-pilot-2027` in `nisjh/learnproof`, with that branch disabled for automatic Vercel deployment via `vercel/vercel.json`. Main and the current public release must remain unchanged until the backend has migration 0002 and the matching Worker. The branch setting follows [Vercel's Git configuration](https://vercel.com/docs/project-configuration/git-configuration).

Restore access to the Sites source/publish tools and authorize the Vercel team's existing app connection. Then publish/migrate backend first, deploy the matching frontend, verify synthetic flows on the actual hosts, and only then consider real collection. Confirm institutional permissions, reviewed content and assessments, processor/backup terms, a retention/deletion schedule, and support arrangements. PDF scanning/OCR, automated account recovery/deletion and scheduled cleanup remain limitations; see the privacy checklist.

## Classroom clarification verification — classroom-2027.2

The production learning engine now reads a teacher-published immutable bank. Core, Transfer and constrained custom question authoring use server-derived answer keys and a preview receipt. The ordinary classroom browser test authored different diagnostic constants and a new expansion reassessment, proving this is not a fixed sample-only workflow.

Both controlled students enrolled normally in the same teacher-created class and received the same published assessment. Their first diagnostic scores were 75%. A supplied the factor-sign error in `ds` and the distinct confirmatory `ps1`; B supplied the zero-product pattern in `dz` and `pz1`. Repeated independent evidence supported M1 and M2 respectively. A received `is1` first and `ms1,ms2` reassessment; B received `iz1` first and `mz1,mz2` reassessment. Both completed 11 initial responses. Teacher recommendations differed by the observed concept. Hints, revisions and reflections persisted and appeared in the dashboard; a new browser login recovered completed evidence. No learner name or synthetic flag enters the diagnostic or adaptation policy.

Additional service checks cover stale question preview rejection, teacher ownership, student answer-key denial, immutable published banks, all-correct and ambiguous paths, missing-answer rejection without an attempt, and unexpected notation stopping for review. Existing convenience-fixture and legacy browser journeys passed again, as did 8 HTTP and 6 gateway checks. Sampled classroom teacher/student screens had no serious or critical axe violations and no captured JavaScript errors; 390px student screens had no horizontal overflow.

Local evidence: `outputs/classroom/result.json`, teacher/learner screenshots, `outputs/pilot/classroom-unit.log`, classroom build/regression logs. A browser-test alias comparison was fixed to honor existing uppercase learning names, and a state read now waits for assessment opening to complete.

Hosted preflight against `https://learnproof-nine.vercel.app` failed the required `classroom-2027.2` version check before creating any accounts. The host still serves the previous backend. Vercel project access again returned 403 for the existing team; Sites publishing/source tools remain unavailable. Consequently cloud migration, backend/frontend release, production authentication/access checks and hosted classroom end-to-end verification remain **uncompleted**. This is not a classroom-readiness declaration.
