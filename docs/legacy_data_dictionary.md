# Research CSV data dictionary

UTF-8 with BOM, RFC-style quoted fields, comma delimiters, CRLF rows. One row per independent response; one blank-question row for each participant/stage with no submitted response. Missing numeric values are blank, not zero. All exports remain restricted to the owning teacher or explicitly authorized researcher.

| Field | Meaning |
|---|---|
| data_type | `synthetic`, `pilot` (legacy authorized), or `classroom` (self-service); never combine without deliberate filtering |
| session_id, session_name, class_name | Pseudonymous session UUID and teacher-entered labels |
| participant_code | Teacher-assigned code or student-selected learning alias, unique within session; avoid names |
| study_group | A comparison/general review; B targeted retrieval |
| stage | baseline, immediate, delayed |
| mode | supervised or unsupervised; selected setting, not AI-use proof |
| question_id, concept | Stable item identifier and conceptual objective category |
| answer | Submitted answer text; formula-like leading characters neutralized in export |
| correct | 0 or 1; blank if missing |
| confidence | Integer 0–100; blank if missing |
| brier | Per-item `(confidence/100 − correct)^2` |
| time_ms_client | Client-reported time on item; mutable and not supervision evidence |
| assessment_elapsed_ms | Server timestamp difference from start to submission |
| misconception | Pattern-matched or concept-level follow-up category; blank for correct |
| classification | none, matched-pattern, or concept-needs-review |
| score | Percent correct for the assessment; equal item weights |
| baseline, immediate, delayed | Participant stage scores repeated for analysis convenience |
| submitted_at | UTC ISO timestamp; blank if not submitted |
| retention_due | UTC ISO timestamp set from immediate submission plus configured delay |
| missing_assessment | 1 if no submitted attempt for this stage, otherwise 0 |
| dropout | Teacher-marked dropout flag; distinct from missingness |
| intervention_type | targeted retrieval (B) or general review (A) |
| intervention_completed | 1 after required timer and retrieval checks; otherwise 0 |
| practice_count | Number of first retrieval responses recorded |
| student_rating, student_feedback | Optional 1–5 usefulness rating and nonidentifying text |
| teacher_setup_minutes, teacher_interpret_minutes | Setup: client-measured wizard visit duration for new checks, self-reported for legacy checks / when edited in Research; interpretation: self-report |
| teacher_rating, teacher_feedback | Optional 1–5 usefulness and teacher comments |

Practice attempts are persisted in the `practice` table with item ID, first answer, correctness, confidence and timestamp. The research CSV currently includes the practice count and completion indicator rather than a separate practice-row export. Auth hashes, participant keys, password derivations and staff session cookies are never in research exports.

Avoid row-level pseudoreplication: each learner appears on multiple question rows. Deduplicate session/participant/stage before estimating participant-level outcomes. Use participant-level Brier means or prespecify question weighting. Pair baseline and delayed scores using session plus participant code, not participant code alone. The sample export was produced by automated synthetic tests and contains deliberately missing stages and formula-safe feedback.

New fields: `check_type` is quick / independent / full; `learning_objective` is teacher-entered; `allowed_resources` records declared conditions. New class memberships and both kinds of drafts persist in D1 and are not exported. Exports omit non-applicable stages for Quick and Independent checks; filter by `check_type` before comparing outcomes.
