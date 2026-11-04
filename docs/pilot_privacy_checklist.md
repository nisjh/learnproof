# Pilot privacy and release checklist

## Implemented controls (verify using acceptance report)

- Existing hashed-password and HttpOnly/SameSite session authentication preserved. Research registration retains invitation restrictions.
- Students use pseudonyms; teacher/session ownership and explicit researcher grants are server-enforced. A separate cohort grant scopes external outcomes.
- Demo creates isolated synthetic records and cannot inspect ordinary class records. Never enter real student data in demo.
- No external LLM processing of names, answers or reflections. No AI key is required.
- Confidence is distinct from diagnostic evidence strength. Missing reasoning/time is not interpreted as negative behavior. No intelligence, emotion, dishonesty, attention or motivation labels.
- PDF extension, magic/end markers, type features and bounded size checks; private owner access; original attachments not inline rendering. Limited extraction is not malware certification.
- CSV formula escaping; synthetic exclusions by default; no account names/emails in outcome exports.
- Explicit review reasons and audit records; confirmation before learner/cohort deletion.

## Retention / deletion behavior

PDF download and assignment use expires after 90 days; physical deletion is owner initiated, not scheduled. Delete PDF removes original and extracted text from active storage and clears assignment material references. Delete learner pilot evidence removes attempts, hints, revisions/reflections, decisions/reviews and its run; existing class membership and login remain, allowing a fresh run. Delete the legacy session through account tools removes pilot records and associated participant/session records. Cohort deletion removes outcomes and grants. Minimal audit rows remain without response text. Provider backups have separate retention; this release cannot guarantee immediate backup erasure.

Walkthrough records remain in the owner's account; an administrator-controlled retention/deletion procedure is required before actual pilot collection. Synthetic accounts currently have no scheduled purge. Before opening a real pilot, define a finite study retention period, responsible data controller, subject-access/deletion handling and a verified cleanup schedule. Do not advertise fully automatic retention.

## Required before actual students

- Obtain applicable institutional/parent/student permissions and research review, rather than treating UI consent as approval.
- Review privacy notice, hosting/data location, processor arrangements, local requirements and backup retention with the institution.
- Review authored mathematics, accessibility and age suitability with teachers. Validate alternative error patterns with actual consented observations.
- Agree on a pseudonym scheme; keep the identity mapping separately protected.
- Confirm roster access, cross-class isolation, invitation administration and external researcher sharing.
- Define PDF trust policy; this MVP lacks comprehensive malware scanning/OCR. Limit uploads to teacher-controlled curriculum sources.
- Establish rate/storage quotas, monitoring, recovery, retention and operational support appropriate to cohort size. Demo entry is rate limited but public account creation is not a complete abuse-prevention strategy.
- Deploy/migrate the backend and matching frontend, then repeat live synthetic end-to-end checks before collecting data. Current local verification alone is insufficient for classroom deployment.
