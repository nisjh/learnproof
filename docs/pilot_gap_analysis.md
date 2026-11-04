# Pilot gap analysis — 5 November 2026

The existing October release is retained. React/TypeScript frontend runs on Vercel; a same-origin gateway connects to Sites/Cloudflare Workers and D1. No object store or document upload route exists. Database migrations 0000–0001 contain accounts, auth tokens, classes, class members, sessions, attempts/responses, practice, feedback, scoped researcher grants, and teacher drafts.

| Area | Working baseline | Pilot gap / implementation direction |
|---|---|---|
| Access | Email/password teacher registration without invitations; invited researchers; pseudonymous class joining; isolated synthetic demo | Preserve ownership and sessions; scope new pilot records and uploads to existing accounts |
| Assignments | Reviewed quadratic questions; quick, independent and full learning cycles; saved drafts | Add factoring pilot assignment with reviewed concept objectives and material references |
| Verification | Deterministic numeric, roots and choice checking; no LLM | Add constrained exact polynomial/factor parser, ambiguity/manual-review results |
| Diagnosis | Single-answer pattern/concept labels; practice selects missed concepts | Explicit M1/M2 hypotheses, confirmatory probes, alternatives, conflicting evidence, teacher overrides |
| Adaptation | Fixed targeted retrieval list | Bounded, independently testable evidence-based decisions, graduated hints and unseen reassessment |
| Evidence | Confidence, scores, response time, review completion, basic feedback | Persist hints, revisions, reasoning, reflection, decision history and hypothesis snapshots |
| Dashboard | Class results, confidence summaries, legacy research tools | Explain diagnostic evidence and differences between equally scoring learners |
| Curriculum | Teacher-entered objective; no file infrastructure | Access-controlled bounded PDF storage in D1; best-effort text extraction; manual fallback and concept approval |
| Evaluation | Internal response-level CSV; A/B legacy comparison | Separate external baseline/post/delayed outcomes and conventional-feedback condition; exclude synthetic rows by default |
| Walkthrough | Legacy teacher workload ratings | Task completion, optional elapsed time, confusion, version and external-use consent; export |
| Tests | 29 service tests, 7 HTTP checks, 5 gateway tests and browser workflow | Add T1–T10 and reproducible pilot browser journey |

No existing checks or migrations will be removed. New pilot tables and a new workflow discriminator isolate the feature from legacy stage controls. No LLM integration is required. Existing Sites connector is unavailable at audit time; deployment must not put a new frontend against an unchanged backend. Local builds, migrations and verification proceed independently of that limitation.

## Classroom clarification implementation

The adaptive workflow is the classroom product. The two simulated learners are fixtures enrolled through normal class actions. Added Core/Transfer selection, constrained numeric authoring, server-generated keys, preview approval, persisted published question snapshots and misconception-specific reassessment sets. Ordinary teacher/student browser verification now complements fixture convenience and legacy regression checks. Deployment and hosted verification are still blocked; see acceptance results.
