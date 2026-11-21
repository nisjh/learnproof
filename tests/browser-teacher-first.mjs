import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { subjects, questionsFor } from './fixtures/generic-subjects.mjs';
const { chromium } = await import(process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? 'playwright');
const { default: AxeBuilder } = await import(process.env.LEARNPROOF_AXE_MODULE ?? '@axe-core/playwright');
const base = process.env.TEST_URL ?? 'http://127.0.0.1:5174';
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const persist = '.wrangler/teacher-first-2026-11-21';
const out = 'outputs/teacher-first/browser';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const errors = [], results = [];
const contexts = [];
async function context(width = 1440) {
  const c = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 1000 } });
  c.setDefaultTimeout(20000); contexts.push(c); return c;
}
async function pageFor(c) { const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); return p; }
async function state(c, id = '') { return (await c.request.get(base + '/api/state' + (id ? '?session=' + id : ''))).json(); }
async function call(c, action, data = {}) { const r = await c.request.post(base + '/api/action', { data: { action, ...data } }); const b = await r.json(); assert.ok(r.ok(), JSON.stringify(b)); return b; }
async function axe(p, label) { const r = await new AxeBuilder({ page: p }).analyze(); writeFileSync(`${out}/axe-${label}.json`, JSON.stringify(r.violations, null, 2)); assert.deepEqual(r.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })), []); }
function shift(sessionId, sql) {
  assert.match(sessionId, /^[\w-]+$/);
  execFileSync(process.execPath, ['--import', './scripts/sites-env.mjs', 'node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', '--local', '--config', 'dist/server/wrangler.json', '--persist-to', persist, '--command', sql], { stdio: 'pipe' });
}
async function complete(p, qs, wrong = null) {
  for (let i = 0; i < qs.length; i++) {
    await p.getByRole('heading', { name: qs[i].prompt, exact: true }).waitFor();
    await p.getByLabel('Your answer', { exact: true }).selectOption(wrong ?? 'A');
    await p.getByRole('button', { name: 'Set to 50%', exact: true }).click();
    await p.getByRole('button', { name: i === qs.length - 1 ? /Submit assessment/ : /Next question/ }).click();
  }
  await p.getByText('Submitted and saved. Your next step is ready.', { exact: true }).waitFor();
}
try {
  for (const width of [1440, 390, 320]) {
    const c = await context(width), p = await pageFor(c), writes = [];
    await c.route('**/*', route => { if (!['GET','HEAD'].includes(route.request().method())) { writes.push(route.request().url()); return route.abort(); } return route.continue(); });
    await p.goto(base); await p.getByLabel('Class name', { exact: true }).waitFor();
    assert.equal(await p.getByRole('heading', { name: 'Create a class and retention test.', exact: true }).isVisible(), true);
    assert.equal(await p.getByLabel('Class name', { exact: true }).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), true);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.doesNotMatch(await p.locator('main').innerText(), /factoring|quadratic/i);
    await p.screenshot({ path: `${out}/home-${width}.png`, fullPage: false });
    await p.getByLabel('Class name', { exact: true }).fill('Fictional science');
    await p.getByLabel('Check name', { exact: true }).fill('Unsaved test');
    await p.getByLabel('Learning objective', { exact: true }).fill('Explain a scientific idea.');
    await p.getByRole('button', { name: 'Continue', exact: true }).focus(); await p.keyboard.press('Enter');
    await p.getByRole('heading', { name: 'Choose and review questions', exact: true }).waitFor();
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('alert').filter({ hasText: 'Write at least one question' }).waitFor();
    await p.getByRole('button', { name: 'Back', exact: true }).click();
    await axe(p, 'guest-' + width);
    assert.deepEqual(writes, []);
    await p.getByRole('button', { name: 'Student access', exact: true }).click();
    await p.getByLabel('Class code', { exact: true }).waitFor();
    await p.getByRole('button', { name: 'Back to home', exact: true }).click();
    assert.equal(await p.getByLabel('Check name', { exact: true }).inputValue(), 'Unsaved test');
    await p.reload(); assert.equal(await p.getByLabel('Check name', { exact: true }).inputValue(), '');
    await c.close();
    console.log('PASS signed-out, keyboard, no writes, reset, student access and axe', width);
  }
  for (const [subjectIndex, f] of subjects.entries()) {
    const c = await context(subjectIndex ? 390 : 1440), p = await pageFor(c), run = Date.now();
    const email = `generic-${subjectIndex}-${run}@example.test`, password = 'synthetic-password-123';
    // Existing real authentication endpoint, isolated test DB only.
    await call(c, 'register', { username: email, password });
    await call(c, 'logout');
    await p.goto(base);
    await p.getByLabel('Class name', { exact: true }).fill(`${f.subject} fictional class ${run}`);
    await p.getByLabel('Check name', { exact: true }).fill(`${f.subject} retention ${run}`);
    await p.getByLabel('Learning objective', { exact: true }).fill(f.objective);
    await p.getByLabel('Email or existing username', { exact: true }).fill(email);
    await p.getByLabel('Password', { exact: true }).fill('wrong-password');
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await p.getByRole('alert').filter({ hasText: /incorrect/i }).waitFor();
    assert.equal(await p.getByLabel('Learning objective', { exact: true }).inputValue(), f.objective);
    await p.getByLabel('Password', { exact: true }).fill(password);
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await p.getByRole('button', { name: 'Create class', exact: true }).waitFor();
    await p.getByText('Draft saved to your account.', { exact: true }).waitFor();
    assert.equal(await p.getByLabel('Learning objective', { exact: true }).inputValue(), f.objective);
    await p.getByRole('button', { name: 'Create class', exact: true }).click();
    await p.getByLabel('Class', { exact: true }).waitFor();
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    const qs = questionsFor(f);
    for (const q of qs) {
      const group = p.locator('.question-group').filter({ has: p.getByRole('heading', { name: { baseline: 'Baseline', immediate: 'Verification', delayed: 'Retention' }[q.stage], exact: true }) });
      await group.getByRole('button', { name: 'Write a question', exact: true }).click();
      const editor = group.locator('.question-editor').last();
      await editor.getByLabel('Concept', { exact: true }).fill(q.concept);
      await editor.getByLabel('Choices (one per line, prefixed A., B., C., …)', { exact: true }).fill(q.options.join('\n'));
      await editor.getByLabel('Expected answer (choice: letter only)', { exact: true }).fill(q.answer);
      await editor.getByLabel('Explanation', { exact: true }).fill(q.explanation);
      if (q.stage === 'immediate') {
        await editor.getByLabel('If answer B, evidence label', { exact: true }).fill(f.labels[0]);
        await editor.getByLabel('If answer C, evidence label', { exact: true }).fill(f.labels[1]);
      }
      if (q.retentionTargets?.length) await editor.getByLabel('Retention path', { exact: true }).selectOption(q.retentionTargets[0]);
      await editor.getByLabel('Question', { exact: true }).fill(q.prompt);
    }
    await p.getByText('Draft saved to your account.', { exact: true }).waitFor();
    await axe(p, f.subject + '-authoring');
    await p.screenshot({ path: `${out}/${f.subject}-authoring.png`, fullPage: true });
    await p.reload();
    await p.getByText('Draft saved to your account.', { exact: true }).waitFor();
    await p.getByLabel('Check name', { exact: true }).waitFor();
    assert.match(await p.getByLabel('Check name', { exact: true }).inputValue(), new RegExp(f.subject));
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    assert.equal(await p.locator('.question-editor').count(), 5);
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByText('Assessment conditions and advanced settings', { exact: true }).click();
    await p.getByLabel('Review time (minutes)', { exact: true }).fill('1');
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('checkbox', { name: 'I reviewed the questions' }).check();
    await p.getByRole('button', { name: 'Assign to Students', exact: true }).click();
    await p.getByText('Check assigned. Copy your class join link to invite students.', { exact: true }).waitFor();
    const teacher = await state(c), session = teacher.sessions[0], cls = teacher.classes.find(x => x.id === session.class_id);
    const keys = (await state(c, session.id)).selected.questions;
    const traces = [];
    for (const [i, wrong] of ['B', 'C'].entries()) {
      const sc = await context(i ? 390 : 1440), student = await pageFor(sc);
      await student.goto(base + '/?view=join');
      await student.getByLabel('Class code', { exact: true }).fill(cls.join_code);
      await student.getByLabel('Learning name', { exact: true }).fill('fictional-' + i);
      await student.getByLabel('Private password', { exact: true }).fill(password);
      await student.getByRole('button', { name: 'Join class', exact: true }).click();
      await student.getByRole('button', { name: new RegExp(session.name) }).click();
      await student.getByRole('button', { name: 'Start Check', exact: true }).click();
      await complete(student, keys.filter(q => q.stage === 'baseline'));
      await student.getByRole('button', { name: 'Continue Learning', exact: true }).click();
      assert.doesNotMatch(await student.locator('[role=dialog]').innerText(), /quadratic|factor pairs/i);
      await student.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await student.getByRole('button', { name: 'Start Check', exact: true }).click();
      await complete(student, keys.filter(q => q.stage === 'immediate'), wrong);
      const after = await state(sc), report = after.reports.find(r => r.stage === 'immediate');
      assert.equal(report.rows[0].misconception, f.labels[i]);
      for (let practiceIndex = 0; practiceIndex < after.practice.length; practiceIndex++) {
        await student.getByRole('button', { name: 'Start practice', exact: true }).click();
        await student.getByLabel('Your answer', { exact: true }).selectOption('A');
        await student.getByLabel(/Confidence/).fill('70');
        await student.getByRole('button', { name: /Retrieve & check/ }).click();
        await student.getByText('Your first retrieval is recorded.', { exact: false }).waitFor();
        await student.getByRole('button', { name: 'Close dialog', exact: true }).click();
      }
      shift(session.id, `UPDATE participants SET review_started=1 WHERE session_id='${session.id}';`);
      await student.getByRole('button', { name: 'Finish review', exact: true }).click();
      await student.getByRole('heading', { name: 'Retention check scheduled', exact: true }).waitFor();
      shift(session.id, `UPDATE attempts SET retention_due=1 WHERE participant_id IN (SELECT id FROM participants WHERE session_id='${session.id}') AND stage='immediate';`);
      await student.reload();
      const response = student.waitForResponse(r => r.url().endsWith('/api/action') && r.request().postDataJSON()?.action === 'start');
      await student.getByRole('button', { name: 'Start Check', exact: true }).click();
      const delayed = (await (await response).json()).questions;
      assert.deepEqual(delayed.map(q => q.prompt), [f.prompts[2], f.prompts[i + 3]]);
      await axe(student, f.subject + '-retention-' + i);
      await student.screenshot({ path: `${out}/${f.subject}-retention-${i}.png`, fullPage: false });
      await complete(student, delayed);
      if (!await student.getByRole('button', { name: 'Progress', exact: true }).isVisible()) await student.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
      await student.getByRole('button', { name: 'Progress', exact: true }).click();
      await student.getByRole('heading', { name: 'Your recorded learning', exact: true }).waitFor();
      const final = await state(sc);
      assert.equal(final.reports.find(r => r.stage === 'delayed').score, 100);
      traces.push({ score: report.score, label: report.rows[0].misconception, delayed: delayed.map(q => q.id) });
      await sc.close();
    }
    assert.equal(traces[0].score, traces[1].score); assert.notDeepEqual(traces[0].delayed, traces[1].delayed);
    await p.reload();
    await p.getByRole('button', { name: new RegExp(session.name) }).click();
    await p.getByRole('heading', { name: 'Individual learning evidence', exact: true }).waitFor();
    await axe(p, f.subject + '-results');
    assert.equal((await state(c, session.id)).metrics.completed, 2);
    results.push({ subject: f.subject, traces });
    console.log('PASS full teacher/student non-math flow', f.subject, JSON.stringify(traces));
    await c.close();
  }
  // An existing account draft must not be silently replaced by a guest draft.
  {
    const c = await context(), p = await pageFor(c), username = `draft-conflict-${Date.now()}@example.test`, password = 'synthetic-password-123';
    await call(c, 'register', { username, password });
    const saved = { classId: '', className: 'Saved class', name: 'Existing account draft', objective: 'Preserve existing work', checkType: 'full', questions: [], mode: 'unsupervised', delayDays: 7, reviewMinutes: 5, timeLimit: 20, resources: 'Teacher-defined conditions', due: '', reviewed: false };
    await call(c, 'save-check-draft', { draft: saved }); await call(c, 'logout');
    await p.goto(base);
    await p.getByLabel('Class name', { exact: true }).fill('Guest class');
    await p.getByLabel('Check name', { exact: true }).fill('Guest draft');
    await p.getByLabel('Learning objective', { exact: true }).fill('Guest objective');
    await p.getByLabel('Email or existing username', { exact: true }).fill(username);
    await p.getByLabel('Password', { exact: true }).fill(password);
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await p.getByRole('button', { name: 'Resume saved account draft', exact: true }).waitFor();
    assert.equal(JSON.parse((await call(c, 'templates')).draft).name, saved.name);
    await p.getByRole('button', { name: 'Resume saved account draft', exact: true }).click();
    assert.equal(await p.getByLabel('Check name', { exact: true }).inputValue(), saved.name);
    await p.getByText('Draft saved to your account.', { exact: true }).waitFor();
    await c.close();
    console.log('PASS account-draft conflict preserves existing work');
  }
  // Old backend capability: block saving/assignment without making false promises.
  {
    const c = await context(), p = await pageFor(c), writes = [];
    await call(c, 'register', { username: `old-backend-${Date.now()}@example.test`, password: 'synthetic-password-123' });
    await c.route('**/api/action', route => { const action = route.request().postDataJSON()?.action; if (action === 'templates') return route.fulfill({ json: { draft: null, questions: [], concepts: [] } }); writes.push(action); return route.abort(); });
    await p.goto(base);
    await p.getByRole('alert').filter({ hasText: 'compatible backend update' }).waitFor();
    assert.equal(await p.getByRole('button', { name: 'Continue', exact: true }).isDisabled(), true);
    assert.deepEqual(writes, []); await c.close();
    console.log('PASS incompatible backend safely blocks authoring writes');
  }
  assert.deepEqual(errors, []);
  writeFileSync(out + '/result.json', JSON.stringify({ passed: true, results, errors, syntheticLocalOnly: true }, null, 2));
} catch (e) {
  for (const [i,c] of contexts.entries()) for (const p of c.pages()) { await p.screenshot({ path: `${out}/failure-${i}.png`, fullPage: true }).catch(()=>{}); console.error('PAGE', (await p.locator('body').innerText().catch(()=>'' )).slice(-7000)); }
  throw e;
} finally { await browser.close(); }
