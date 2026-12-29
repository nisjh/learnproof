# Optional AI features and scaling changes

This release adds an **optional, server-only AI assistance layer** and a set of database/service scaling improvements. Nothing in the independent assessment pipeline depends on AI.

## Quick start

No configuration is required. Without `AI_API_KEY`, every AI feature returns its deterministic offline fallback and makes no network request.

To enable a compatible chat-completions provider, set these server-only environment variables (for local development in `.dev.vars`, or as Worker secrets/vars in hosting):

| Variable | Default | Meaning |
|---|---|---|
| `AI_API_KEY` | unset | Server-only provider key. Leaving it unset disables network calls and uses fallbacks. |
| `AI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL. Must be HTTPS; plain HTTP is allowed only for localhost. Credentials/query strings in the URL are rejected. |
| `AI_MODEL` | `gpt-4o-mini` | Model name passed to the provider. |
| `AI_TIMEOUT_MS` | `8000` | Request timeout, clamped to 500–30000 ms. |

The key is never sent to the browser and prompts/responses are not logged.

## Where AI is used

AI is limited to four practice/teacher-support features:

| Action | Who / when | Output | Limits |
|---|---|---|---|
| `pilot-ai-hint` | Student, during **practice** only | One Socratic hint as JSON, validated and answer-leak checked | Max 2 coaching hints per practice item; 12 AI hint requests per run per 15-minute bucket |
| `pilot-ai-plan` | Student, after at least one response and no active question | Short study summary + 2–4 steps | Cached; 6 cache misses per run per 15-minute bucket; fallback if invalid |
| `pilot-ai-insights` | Teacher, adaptive assignment | Aggregate class headline/findings/next steps | Cached; 20 cache misses per teacher per 15-minute bucket |
| `pilot-ai-suggest` | Teacher, custom question authoring | Fresh values for the 11 authored numeric parameters | Cached; 20 cache misses per teacher per 15-minute bucket |

AI is **not** used for diagnostic classification, probes, mastery decisions, scores, policy decisions, eligibility, teacher reviews, or legacy/independent checks. Those remain deterministic and server-side. There is no free-form chat endpoint, autonomous tutor loop, or AI-use detector.

### Fallbacks and validation

Every AI response is untrusted input:

- **Hints** must be a short single hint. Locally, any hint containing the expected answer, a target expanded/factored expression, a confirmed root, or a multiple-choice option label is rejected and replaced by the deterministic fallback hint. AI hints are stored as `ai_hint` pilot events with `source` (`ai` or `fallback`) so students and teachers can see which was used.
- **Study plans** must contain a bounded summary and 2–4 bounded steps. The server always attaches the fixed caveat that the plan is a study suggestion, not a diagnosis or guarantee of mastery.
- **Class insights** must contain a headline, 3–5 findings and 3–5 next steps. The server attaches the fixed aggregate-only caveat.
- **Parameter suggestions** are validated by rebuilding and validating the full assessment via the same authoring validator used for teacher input; all 11 slots must be present, in range, and reassessment items must be distinct valid equations. Invalid output falls back to a seeded deterministic generator that also guarantees a different valid set from the current one.

Any missing key, timeout, network error, provider error, malformed JSON, or validation failure silently uses the fallback. Fallback output is complete enough for the UI to work unchanged.

## Privacy boundaries

Only the minimum curriculum or aggregate text is sent to the provider:

| Feature | Sent to provider | Never sent |
|---|---|---|
| Coaching hint | Concept label, question prompt, options if any, previously shown hint texts for the item, coaching hint number | Learner name/alias/email/ID, submitted answers, correctness, confidence, reasoning, reflections, session/cookie data, answer key, pattern answer, uploaded PDF contents |
| Study plan | Assignment objective, completion category, attempt count, aggregate mastery statuses/counts, misconception labels/status and latest review action | Learner identity, raw answers, reasoning, reflections, event logs |
| Class insights | Assignment objective, mode/synthetic flag, policy version, class-level counts and misconception/concept labels | Per-learner records, aliases, answers, reasoning, reflections |
| Parameter suggestions | Objective and current numeric parameter values | Any learner data or PDF content |

Uploaded PDFs are never sent to an AI provider. Teacher-authored objectives/prompts are curriculum text and may be sent for plans/insights/suggestions; do not put student personal data in them.

## Caching and rate limits

Migration `0004_scale_ai.sql` adds the `ai_cache` table (`key`, `fingerprint`, JSON `payload`, `source`, `model`, `expires`, `created`).

- Keys are server-derived, e.g. `plan:<runId>`, `insights:<sessionId>`, or a hashed suggestion input keyed by teacher.
- The fingerprint includes the provider model/base URL (or `offline-fallback`) plus a hash of the exact AI input, so changing provider configuration or evidence invalidates reuse.
- AI-sourced outputs are cached for 24 hours; fallback outputs for 10 minutes. Hints are not cached separately: each item's shown hints are part of the event history and influence the next hint.
- Rate limits run only on cache misses for plans/insights/suggestions, so repeated reads are cheap. Hint requests are limited per call by the run bucket and the 2-per-item cap.
- Cached payloads are derived text only, never raw learner records. Expired cache rows are deleted lazily on cache writes. Deleting a learner run removes its `plan:<runId>` cache row; deleting a session removes its `insights:<sessionId>` row.

## Migration 0004 and scaling changes

Apply `drizzle/0003_db_guardian.sql` (if not already applied), then `drizzle/0004_scale_ai.sql`, before deploying this code. `0004` is additive: it creates `ai_cache` and adds indexes to existing auth/session/class/response/limit/pilot tables. No existing rows are rewritten.

Service/UI scaling changes in this release:

- **Indexes** on hot lookup paths: auth token/user/participant/member/expiry, class owner, grants user, session owner and class+created, responses attempt+question, limits expiry, pilot runs/attempts/events/reviews/audits/material/cohort/walkthrough foreign keys, and `ai_cache.expires`.
- **Batched roster writes**: generated participant inserts are chunked instead of one statement per learner.
- **Race-safe class join**: class-code enrolment uses insert-or-ignore plus verification, avoiding duplicate membership under concurrent joins.
- **Null-participant guard**: `open-check` rejects a missing participant with 409 instead of creating an orphan session state.
- **Single-query rate-limit counter**: limits are incremented atomically with `RETURNING count`.
- **Bulk legacy reads/exports**: legacy `state` and export queries batch responses instead of per-session/per-participant queries.
- **Paginated pilot evidence**: `evidence()` uses a bounded page (default 100, max 200 learners, offset capped at 1,000,000) with a total count so the teacher workspace renders consistent Previous/Next paging and "Showing X–Y of N". Exports still read the full evidence set internally. The expensive classroom-size query-count regression test still passes.

## Limitations

- The AI provider is a processor: the operator is responsible for choosing an approved provider, data-processing terms, retention, and regional requirements before sending curriculum text. Fallback mode sends nothing.
- Model output is probabilistic; validation and local answer-leak checks reduce but cannot prove perfect pedagogical quality. Teacher review remains authoritative.
- This is not a legal compliance certification or a penetration test. A school pilot should still follow the privacy checklist and obtain the required permissions.
- Tests cover offline fallback, mocked-provider validation/privacy/caching/limits, scaling query counts, pagination and exports; they do not call a live provider.
