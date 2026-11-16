# Software verification — 16 November 2026

The release fixes browser storage recovery, draft-save status/order, and assessment timing while preserving the current classroom features and AIWISE branding. All learner data used for verification was fictional and stored in isolated local SQLite/D1. No production test records, migrations, new services, or paid integrations were created.

## Fixes

- The mobile landing header keeps Student access visible alongside teacher sign-in; previously CSS hid the only student entry button below 650px.

- Optional corrupt or unavailable session storage no longer prevents account loading or opening the synthetic demo.
- Teacher and student draft indicators identify the current edit snapshot; a late acknowledgement for an older edit cannot report the new edits as saved.
- Student draft requests are serialized so slower earlier requests cannot overwrite later edits.
- The student home updates time-based availability while it remains open, including delayed-check availability and teacher-window expiry.
- Pilot decision-history projections retain their numeric sequence type, resolving the root TypeScript error without changing the decision policy.
- Source lint passes after removing unused code, narrowing scalar types, using fresh effect callbacks, and excluding generated duplicate frontend/build files. Scoped compatibility exceptions remain for legacy mixed SQL/API records; this is not a complete schema-typing rewrite. The browser-only hydration initialization and intentional full-page logo navigation have documented local exceptions.

## Release checks

- Root `npm run typecheck`: passed.
- Root `npm run lint`: passed.
- `npm test`: 44 domain/service tests passed, including issued-decision ordering, factoring/quadratics, privacy/access controls, and classroom-size evidence-query limits.
- Vercel gateway tests: 7 passed.
- Worker production build: passed.
- Vercel Next.js webpack production build, including TypeScript: passed. Webpack is used locally because dependencies are symlinked into this isolated checkout.
- Existing-target Cloudflare deployment dry run: passed; existing D1 binding retained.
- Local HTTP checks: 8 passed, including anonymous/export denial, origin restrictions, cookies, persistence, student/teacher switching, and material validation.
- Legacy desktop/mobile browser cycle: passed. Includes teacher setup, wizard draft persistence, student answers/confidence, reload persistence, practice, baseline/immediate/delayed results, and zero axe violations/browser errors.
- Anonymous desktop/mobile smoke: validates both entry forms and keeps all requests read-only; catches the formerly hidden mobile Student access control.
- New browser regressions: corrupt/unavailable storage recovery; current teacher draft indicator; ordered student saves/current indicator; delayed-check unlock without navigation/reload.
- Classroom desktop/mobile flow: passed. Ordinary teacher registration, PDF approval, question authoring/publishing, two ordinary fictional enrollments, feedback, hints/revisions/reflections, mastery, relogin persistence, dashboard, exports and access boundaries.
- Pilot/demo browser flow: passed with session storage disabled. Includes PDF, comparison, both learners, teacher review, export, hints/revisions/reflections, reassessment, mobile and accessibility checks.

The two classroom learners both scored 75% initially. Factor-sign evidence selected probe `ps1`, practice `is1`, and mastery `ms1/ms2`; zero-product evidence selected `pz1`, `iz1`, and `mz1/mz2`. Each completed 11 stored responses. These are deterministic synthetic software checks, not evidence of educational impact.

## Retained failures and limits

An initial Vercel build compiled but failed parsing TypeScript `--showConfig`; another reported a truncated dependency JSON read. The dependency file was independently read and parsed successfully without modification; subsequent builds passed. One local HTTP run returned 500 during demo creation shortly after startup; the stable-server rerun and subsequent complete browser workflows passed. The new public smoke test initially exposed the hidden mobile Student access button; the CSS fix passes the regression. Its teacher-login locator was also corrected to the existing label. The initial pilot browser assertion ran before its asynchronous evidence refresh; the test now explicitly waits for rendered scores, and the full rerun passed. Logs retain these failed runs alongside the passing reruns.

Build output retains the existing multiple-lockfile workspace-root warning and vinext route-classification notice. No production authenticated workflow is exercised, because doing so would create records. Public release verification is restricted to anonymous health, navigation, branding, and browser-storage recovery. The read-only smoke test blocks all non-GET/HEAD requests.

This supports a teacher walkthrough. It does not authorize a real student pilot or establish learning impact. Existing production records and infrastructure are preserved.

Evidence: `outputs/verification/*-final*.log`, `outputs/classroom/result.json`, `outputs/pilot/browser-result.json`, and desktop/mobile screenshots in `outputs/redesign`, `outputs/classroom`, and `outputs/pilot`. Deployment identifiers and post-release checks are recorded in the separate release handoff after publication.
