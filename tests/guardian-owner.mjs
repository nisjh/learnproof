import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

// Resolve this repo's extensionless TypeScript imports in Node without npm dependencies.
const hook = registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context); } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || !specifier.startsWith('.') ||
        !context.parentURL?.endsWith('.ts') || /\.[a-z]+$/i.test(specifier)) throw error;
    return next(specifier + '.ts', context);
  }
}});
const { Service } = await import('../lib/service.ts');
const { isGuardianOwner } = await import('../lib/db-guardian.ts');

const dbDir = new URL('../drizzle/', import.meta.url);
const sqlite = new DatabaseSync(':memory:');
for (const f of readdirSync(dbDir).filter(f => f.endsWith('.sql')).sort())
  sqlite.exec(readFileSync(new URL(f, dbDir), 'utf8'));
let reads = 0;
const db = { prepare(sql) {
  let values = [];
  const p = {
    bind(...v) { values = v; return p; },
    async first() { reads++; return sqlite.prepare(sql).get(...values) ?? null; },
    async all() { reads++; return { results: sqlite.prepare(sql).all(...values) }; },
    async run() { reads++; return sqlite.prepare(sql).run(...values); },
  };
  return p;
}};
const own = { uid: 'test-owner-uid', user_id: 'test-owner-uid', role: 'teacher', synthetic: 0 };
const request = new Request('http://localhost/api/action');
const config = { GUARDIAN_OWNER_USER_ID: own.uid };
const service = new Service(db, config);
const actions = ['run', 'inventory', 'history', 'audit'].map(action => 'db-guardian-' + action);

test('unknown, ordinary staff and demo identities are denied before database access', async () => {
  const denied = [null, { ...own, uid: 'another-staff', user_id: 'another-staff' },
    { ...own, synthetic: 1 }, { ...own, role: 'researcher' }, { ...own, role: 'student' },
    { ...own, uid: undefined }, { ...own, user_id: 'another-user' }];
  const before = reads;
  for (const who of denied) for (const action of actions)
    await assert.rejects(service.act(request, { action, owner: own.uid }, who), { status: 403 });
  for (const id of ['', '  ', undefined]) {
    assert.equal(isGuardianOwner(own, id), false);
    await assert.rejects(new Service(db, { GUARDIAN_OWNER_USER_ID: id }).act(request, {action: actions[0]}, own), {status: 403});
  }
  assert.equal(reads, before);
});

test('configured, non-demo owner can run diagnostics and see inventory, history, audit', async () => {
  assert.equal((await service.state(own)).user.guardianOwner, true);
  assert.equal((await service.state({ ...own, uid: "another-staff", user_id: "another-staff" })).user.guardianOwner, false);
  for (const action of actions) assert.equal((await service.act(request, { action }, own)).ok, true);
  assert.equal(sqlite.prepare('select count(*) n from dbm_health_runs').get().n, 1);
  assert.equal(sqlite.prepare('select count(*) n from dbm_audit_events').get().n, 4);
});

test('synthetic finding reports a count but does not copy identifying text', async () => {
  sqlite.exec('PRAGMA foreign_keys=OFF');
  const schema = sqlite.prepare('pragma table_info(participants)').all();
  const vals = Object.fromEntries(schema.filter(x=> x.notnull && x.dflt_value == null && !x.pk)
    .map(x=> [x.name, /INT/i.test(x.type) ? 0 : 'fixture-value']));
  Object.assign(vals, { id: 'fixture-participant-id', session_id: 'fixture-missing-session', code: 'fixture-not-for-diagnostics' });
  const keys=Object.keys(vals);
  sqlite.prepare('insert into participants(' + keys.join(',') + ') values(' + keys.map(() => '?').join(',') + ')').run(...Object.values(vals));
  const result = await service.act(request, { action: actions[0] }, own);
  assert.equal(result.run.problems_found, 1);
  const finding = sqlite.prepare('select description from dbm_health_findings order by created_at desc limit 1').get();
  assert.match(finding.description, /1 participants without a valid session/);
  assert.doesNotMatch(JSON.stringify(result), /fixture-participant-id|fixture-missing-session|fixture-not-for-diagnostics/);
  assert.doesNotMatch(finding.description, /fixture-/);
});
process.on('exit', () => hook.deregister());
