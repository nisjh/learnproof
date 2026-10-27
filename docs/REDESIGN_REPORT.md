# LearnProof redesign — 27 October 2026

## Problem and implementation

The previous app gated all staff registration behind an invitation and mixed class setup, assessments and research controls in one workspace. Students had to interpret multiple stage panels and teacher-window states.

Teachers can now register with email/password, create a class, and assign a reviewed check through **Focus → Questions → Check type → Assign**. The primary navigation is Home, Classes, Insights and Settings. Students join with a class code, learning alias and private password, select an assignment, then follow Home's next action. Their navigation is Home, My Learning and Progress. Existing invited usernames and participant-ID/private-key sessions still work.

Quick checks contain baseline only; Independent checks contain verification only; Full Cycles preserve baseline → learning → verification → targeted practice → retention. Self-paced checks release only that student's submitted feedback. Teacher-supervised checks retain windows and delayed feedback release. Labels distinguish declared supervised conditions from unsupervised self-checks; browser activity never establishes absence of help.

## Code and database

- `app/workspaces.tsx`: teacher and student workspaces, class membership, join links, password changes, interpretable results.
- `app/check-wizard.tsx`: four-step setup, template selection, editing/custom questions, student preview, scoring review, conditions, due date and assignment.
- `app/page.tsx`, `app/ui.tsx`, `app/globals.css`: integration, responsive shell, retained assessment runner and research controls, answer-draft saving, accessible labels and contrast.
- `lib/service.ts`: invitation-free teacher registration with privileged-role denial, ownership checks, class/member operations, persistent assignment/draft storage, stage transitions, scoped results/export and password-session revocation.
- `lib/question-validation.ts`: supported item/answer formats, count limits, parallel concept coverage and distinct question prompts. It checks structure and score keys; it does not prove educational validity.
- `db/schema.ts`, `drizzle/0001_small_sharon_ventura.sql`, `drizzle/meta/0001_snapshot.json`, `_journal.json`: generated additive migration. Adds class memberships, nullable join codes, teacher drafts, attempt drafts, and assignment metadata. Existing tables/records are retained; old sessions default to the legacy workflow. Existing classes generate a join code through the UI.
- `vercel/scripts/sync.mjs`, `vercel/.gitignore`: synchronize shared components into the standard Next.js frontend.
- `tests/run.mjs`, `tests/browser-redesign.mjs`: regression, authorization, persistence, migration and browser journey checks.

Deterministic scoring, Brier confidence error, concept-level gaps, targeted retrieval, retention timestamps, missingness, study allocation, teacher workload and authorized research exports remain available. Short check types export only applicable stages. Wizard setup minutes are client-measured for the current wizard visit; per-question client times and server attempt elapsed times remain distinct. Teacher-entered research workload values are still self-reports.

## Verification

- 29 service/domain checks pass, including role escalation denial, cross-owner isolation, per-student feedback, draft restoration, full/quick/independent paths, premature retention rejection, password revocation, and migration over seeded legacy records.
- 7 HTTP regression checks pass against local Cloudflare D1, including cookies, CSRF, student submission, feedback release and CSV authorization.
- 5 Vercel gateway checks pass.
- TypeScript, Sites/Vinext production build and Vercel/Next.js production build pass. Next reports a non-fatal workspace-root warning from the two lockfiles; Vinext reports incomplete static route classification.
- Full browser journey passes against actual local D1: email registration, class creation, assignment, code join, baseline with refresh/draft recovery, learning, verification, targeted practice, locally time-shifted retention, and teacher results. Observed test scores: baseline 100%, verification 80%, retention 100%; these are scripted test data, not findings.
- axe-core reports zero violations on the tested teacher assignment screen and mobile assessment screen. No browser JavaScript errors were observed. Initial contrast, empty-header and select-label issues were corrected.
- Automated class setup took 909 ms; recorded wizard setup was 0.0103 minutes. These machine-driven durations are instrumentation checks only, not teacher usability measurements.
- Screenshots: `outputs/redesign/teacher-home.png`, `wizard-focus.png`, `wizard-questions.png`, `wizard-type.png`, `assigned-class.png`, `student-home-mobile.png`, `student-check-mobile.png`, `student-progress-mobile.png`, `teacher-insights.png` (local QA artifacts, excluded from deployment).
- A final Vercel build initially rejected an import preceding the client directive; the directive was moved to the first line and the build rerun.

The browser script uses Playwright and axe-core with headless Chrome and is restricted to `127.0.0.1:5173`. Install those QA dependencies separately, or set `LEARNPROOF_PLAYWRIGHT_MODULE` and `LEARNPROOF_AXE_MODULE` to their module paths. Set `CHROME_EXECUTABLE` for another platform. Start the built Worker using `--persist-to .wrangler/redesign-qa` and apply both migrations there first. Its review/retention simulation changes timestamps only in that isolated local database; no production clock bypass is added.

## Deploy / rollback

1. Run `npm test`, `npm run typecheck`, gateway tests and both production builds.
2. Publish the matching source/build through the Sites workflow to the existing public project. Sites applies the additive migration before the Worker upload. Never reapply or rewrite the original migration.
3. Push the shared source to `nisjh/learnproof` main. The existing Vercel Git integration deploys root directory `vercel` to https://learnproof-nine.vercel.app.
4. Verify public access and authenticated workflows. Keep the Sites backend public and active; it remains the D1 system of record.

For rollback, restore the previous frontend/backend code together while retaining the additive schema and all records. New class-membership features require the new backend, so avoid reverting only the backend while the new frontend is live.

## Remaining limits

- Email/password is implemented; Google OAuth, email verification and email password recovery are not. Existing passwords can be changed in Settings.
- Legacy staff invitations are preserved. There was no organization model in the old app; school-directory/organization administration is not fabricated or implemented.
- Current content supports quadratic mathematics with numeric, roots and multiple-choice scoring. Custom questions require teacher review. Free-text explanation scoring, other subjects and validated psychometric equivalence remain out of scope.
- Confidence ratings remain required. Due dates are displayed; late work is retained. Reminders, LMS integration and automated email notifications are not implemented.
- Whole-session deletion and scoped research grants remain in the authorized research workspace. Self-service account deletion and individual withdrawal administration are not automated.
- Setup duration is measured, but automated test speed is not evidence that teachers meet the one-minute/three-minute usability targets. A timed teacher study remains necessary.
- Automated accessibility checks cover representative screens; they do not substitute for assistive-technology and classroom usability testing. No independent security assessment has been performed.
