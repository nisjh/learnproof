# Pilot data dictionary

Times are server UTC epoch milliseconds internally, ISO dates/times in exports where indicated. NULL/blank means not collected, never failure or negative behavior. `pilot-dictionary` exports the external-outcome dictionary as CSV.

## Evaluation CSV

| Field | Meaning |
|---|---|
| participant_id | External pseudonymous study code, not an app account requirement |
| condition | learnproof_adaptive or google_forms_teacher_feedback |
| baseline / post / delayed | Externally entered score 0–100; blank is missing |
| independent | Staff attestation of independent scoring, not technological verification |
| source | External instrument/rubric reference; avoid personal information |
| assessment_date | Date of the entered assessment record, YYYY-MM-DD |
| synthetic | 1 for demonstration cohort, 0 for ordinary cohort |
| cohort_id | Scoped cohort identifier |
| created_at | Latest import time, ISO UTC |

## Response-evidence CSV and stored trace

| Field / record | Meaning |
|---|---|
| participant_id | Session pseudonym (e.g. P001); not globally identifying alone |
| session_id / run_id | Assignment and its learner run |
| item_id / concept_id / phase | Versioned authored item, supported concept and diagnostic/probe/practice/mastery phase |
| answer | First submitted expression/choice; may contain free text, review before sharing |
| correctness | correct, incorrect, manual_review |
| confidence_before_feedback | Learner 0–100 self-report before first feedback |
| hint_count | Number of hints requested before the response, including static hints and optional AI coaching hints (`ai_hint` events with source `ai` or `fallback`) |
| elapsed_ms | Time from question issuance to submission, including idle time/network delay; no attention inference |
| reasoning | Optional explanation in the private trace; missing stays NULL |
| attempt count | First-response count from attempts plus separate bounded revision events; unique first response per run/item |
| revision | Separate assisted answer, verification and optional confidence; never overwrites first response |
| reflection | Optional short response and recorded prompt |
| error evidence | Direction supports/contradicts/unclassified, observed pattern, source item/attempt |
| hypothesis status / strength | Categorical diagnostic state and evidence strength, separate from confidence |
| decision history | Issued item, policy reason, evidence/hypothesis snapshot, mastery and uncertainty |
| mastery | Correct/required distinct unseen responses, status and conditions caveat |
| teacher review | Reviewer ID, hypothesis, action, observed reason and timestamp |
| reassessment_conditions | supervised or unsupervised; staff-declared conditions |
| policy_version | classroom-2027.2; older assignments retain pilot-2027.1 |
| created_at / synthetic | Response time and demonstration flag |

The compact evidence CSV excludes reasoning, reflection and review comments to reduce accidental personal-data disclosure. Detailed authorized traces retain them. It is observational process evidence, not an independent outcome dataset.

## Materials, walkthrough and audit

Materials retain owner, filename, original base64, byte size, extracted text/status, approved objective/concepts, timestamps and expiry. Assignments retain material ID, approved objective/concepts and policy version. Items retain authored `sourceRef`; PDF association is contextual, not generated provenance.

Walkthrough export fields: task, completed, duration_ms (optional staff estimate), confusion, comment, suggestion, version, date, external_consent. External export filters to explicit consent. Audit stores owner, entity, action and timestamp without raw answers/comments. Deletion keeps minimal audit records but removes selected active pilot content.

Published adaptive `sessions.questions` contains the immutable authored 16-item bank (diagnostic, probes, practice and mastery). Only authorized teachers receive the full bank; student state contains the currently issued public question and feedback for submitted answers.

## AI assistance and cache

Practice coaching hints are stored in `pilot_events` with `kind = ai_hint`; event data records the hint number, text, source (`ai` or `fallback`) and optional provider model name. They are requested only during practice, include the same `hint_count` as static hints, and do not change scoring, diagnosis, mastery or policy evidence. Study plans and class insights are generated on request and returned to the UI; the caveat text is fixed server-side.

`ai_cache` stores only derived text: `key` (e.g. `plan:<runId>`, `insights:<sessionId>`, teacher suggestion hash), `fingerprint` (provider model/base URL or `offline-fallback` plus input hash), `payload` (JSON summary/steps/questions), `source`, optional `model`, `expires` and `created`. It contains no raw answers, reasoning, reflections, aliases or other learner records. AI output is kept for 24 hours, fallback output for 10 minutes; expired rows are deleted lazily on cache writes, and a run/session deletion removes its cached plan/session insights row.
