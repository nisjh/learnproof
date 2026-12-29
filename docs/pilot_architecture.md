# Pilot architecture

Version `classroom-2027.2`, 5 November 2026. This is an additive workflow in the existing application, not a replacement for Quick, Independent or Full Cycle checks.

## Boundaries

The React UI calls same-origin `/api/action`, `/api/state` and `/api/material`. The Vercel Next gateway forwards only application session cookies to the existing Sites Worker. `Service` authenticates and enforces existing class/session ownership; `PilotService` implements the classroom adaptive workflow. The legacy pilot_* naming does not designate a separate simulation system. D1 stores structured evidence, small private PDFs and short-lived derived AI cache entries. An optional server-only OpenAI-compatible provider may supply practice hints, study plans, aggregate teacher insights and authoring suggestions; without `AI_API_KEY` every feature uses a deterministic fallback. No vector database, new auth provider or external student-content processor is used, and AI never participates in independent checks, diagnosis, mastery, scoring or policy.

- `lib/pilot/types.ts`: domain contracts.
- `assessment.ts`: constrained teacher authoring, generated answer keys, approval receipts and immutable published question snapshots.
- `curriculum.ts`: reviewed versioned templates, concept graph, interventions, source references.
- `math.ts`: exact rational coefficient parser and unordered solution-set comparison.
- `diagnosis.ts`: independent first-response evidence, five hypothesis states and alternative explanations.
- `policy.ts`: bounded, deterministic item decisions and separate reassessment criteria.
- `materials.ts`: bounded PDF validation and limited extraction; manual fallback.
- `service.ts`: authorization, decisions, attempts, events, reviews, materials, cohorts and exports.
- `csv.ts`: bounded external import and spreadsheet-formula-safe CSV output.
- `lib/ai/provider.ts`, `coach.ts`, `plan.ts`, `insights.ts`, `suggest.ts`: optional provider client, validated outputs, answer-leak guard and deterministic fallbacks. See [AI and scaling](AI_AND_SCALING.md).
- `app/pilot-workspace.tsx`, `app/pilot-student.tsx`: teacher and student flows.

## Concept graph and selection

`FACTOR_COEFFICIENTS → FACTOR_SIGNS → ZERO_PRODUCT → ROOT_SUBSTITUTION`.

All learners answer four diagnostic questions. A single matching error supports only a *possible* hypothesis. Unresolved evidence receives a distinct probe; at most two authored probes per hypothesis are available. Conflicting or insufficient evidence after these probes stops for teacher review. Supported hypotheses prioritize their intervention. Both practice pathways remain in the curriculum. Reassessment uses unseen numbers/reasoning. A single supported misconception receives its two corresponding checks; both or neither supported receive both pairs. Correct, hint-free responses to all assigned checks meet only those local criteria; any failure stops for teacher review. There are no automatic retry loops and a hard cap of 16 initial item responses.

Historical diagnostic evidence is retained after improvement. Separate mastery checks update the learner's current recommendation. Revisions and revealed-answer practice do not rewrite diagnostic history or count as independent mastery. Teacher reviews record the reviewer, reason and date; latest review controls instructional priority. Rejecting a hypothesis does not remove required curriculum practice.

## Persistence and migration

Apply `drizzle/0002_wise_vapor.sql` after migrations 0000–0001. It creates 12 additive `pilot_*` tables: assignments, materials, runs, decisions, attempts, events, reviews, cohorts, cohort grants, outcomes, walkthroughs, audit. Apply `0003_db_guardian.sql` and `0004_scale_ai.sql` after it; `0004` adds the `ai_cache` table and additive indexes on authentication, session, response, rate-limit and pilot lookup paths without rewriting existing rows. Existing tables and records remain intact. New sessions use `workflow=adaptive` and `check_type=pilot`.

Each run belongs to one existing participant/session. A unique decision sequence persists the policy explanation before answering. Unique run/item and decision IDs reject duplicate first submissions. Hint events are idempotent by decision and hint level. Revisions/reflections are bounded and separate. The current student response contains only the issued question; answer keys are released only after submission. Staff access is session-scoped. Cohort research access requires a separate explicit grant.

## Materials and limits

PDFs are capped at 256 KiB, twenty per teacher, stored as base64 in D1 with owner access. The dedicated JSON route/gateway limit is 400,000 bytes. Known active/embedded/encrypted features are rejected; this is not a full malware sanitizer. Originals download as attachments and are never rendered inside the app. Literal text and some Flate streams can be extracted; scanned, complex or unsupported PDFs need manual objectives. Four supported concepts must be teacher-reviewed; an uploaded lesson is contextual source material, not evidence that authored questions were generated from the PDF.

Files expire for download/assignment use after 90 days. Expiry is not an automatic physical purge: the owner must delete the file. Assignment references are cleared on deletion. Do not claim guaranteed erasure of provider backups.

## Deployment

The owner approved a fresh Cloudflare D1 database on 5 November 2026, preserving old data on Sites. The same Worker and schema now deploy directly to the owner's Cloudflare account; the Vercel gateway selects the backend through server-only `LEARNPROOF_BACKEND_URL`. See [deployment status and resources](cloudflare_deployment.md). Backend updates and migrations precede the matching frontend release.

The review branch disables automatic Vercel deployment. Production remains tied to `main`. Hosted browser verification covers the actual gateway, backend and database before release. The teacher evidence endpoint uses bounded bulk reads and paginated learner pages (default 100, max 200, with total count) so query count and response size do not grow with the number of learners; full exports still batch all pages internally. Teacher reads project the existing diagnosis/adaptation policy without issuing student questions or creating response evidence.

## Optional AI and caching

Practice hints are limited to the practice phase and capped at two per item; hints that leak the answer or target expression are rejected locally and replaced by fallback text. Plans, class insights and authoring suggestions are schema-validated, cached in `ai_cache` (24 hours for AI output, 10 minutes for fallbacks, keyed by provider fingerprint plus content hash) and rate-limited on cache misses. Provider input excludes names, aliases, emails, submitted answers, reasoning, reflections and PDF contents; see [AI and scaling](AI_AND_SCALING.md) for exact payloads and limits.

## One classroom workflow

Teachers select Core or Transfer, or author eleven supported numeric slots. The server generates prompts, explanations and keys, checks bounds and unfamiliar reassessment equations, and requires a matching preview hash before publishing edited configurations. The complete bank is persisted in the existing sessions.questions JSON field; later scoring, probes, adaptations, evidence and exports all read that snapshot. Older pilot-2027.1 assignments retain their four-check reassessment contract. No extra migration is needed for authoring.

The two controlled students use ordinary join-class, authentication and open-check actions. Synthetic flags affect labeling and research export inclusion only. Neither names nor synthetic status enter diagnosis or policy. An ordinary teacher-created custom assessment is exercised by tests/browser-classroom.mjs, including PDF approval, publication, separate student enrollment and reauthentication, saved evidence and exports.
