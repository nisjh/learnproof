# Pilot evaluation protocol

This document is a planning instrument, not a claim of authorization, efficacy or collected research findings.

Compare LearnProof adaptive factoring practice with Google Forms practice plus conventional teacher feedback. Google Forms participants need no LearnProof account. Keep the same curricular objectives, comparable practice time and teacher-contact expectations. Specify allocation, recruitment, exclusions, sample size rationale and missing-data handling before collection. With small convenience samples or nonrandom allocation, report descriptive associations and uncertainty rather than causal claims.

Use independent, teacher-scored parallel assessments for baseline, post-test and delayed test, with scoring rubrics and equivalent content reviewed in advance. Keep the assessment materials separate from the practice templates. Predefine the delayed interval (for example seven days), record deviations, and avoid giving repeated exposure to identical test items. Choose assessors blind to condition where feasible. Track implementation deviations outside exported scores; do not infer compliance from browser time.

A primary outcome can be the independently scored post-test, with baseline reported or adjusted using a prespecified analysis. A delayed score assesses later observed performance. Report sample sizes, missing outcomes, score distributions and limitations. This MVP stores/exports these values; it does not run or validate an experiment. Existing legacy research analyses are separate and should not be applied automatically to these cohorts.

## Import contract

CSV header, in this order:

```csv
participant_id,condition,baseline,post,delayed,independent,source,assessment_date
```

`participant_id` is a distinct 2–32 character pseudonymous study code (letters/numbers/_/-). Conditions are `learnproof_adaptive` and `google_forms_teacher_feedback`. Scores are 0–100 or blank. `independent` is true/false (or 1/0), a staff attestation. `source` identifies the external form/rubric without personal information. `assessment_date` is YYYY-MM-DD for the entered record; record individual assessment dates and rubrics in the controlled source register. Each import is capped at 200 rows / 64KB, validated before an atomic upsert by cohort and study code. Reimport replaces that participant's entered outcomes.

Do not substitute internal practice correctness for independent outcomes. An independently scored field is not automatic proof of independent work. Synthetic cohorts are excluded by default; explicit inclusion adds `synthetic=1`. Never merge those rows into the actual pilot analysis.

Only cohort owners can import or delete. Owners may grant an existing invited researcher read/export access to that cohort. Session evidence grants and external cohort grants are distinct. Review de-identified exports for possible identifying free text before sharing.
