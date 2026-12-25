// Run against the temporary catalog assembled by cyber-snapshot.sh.
// The recorder is a spy. No database or student records are touched.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = resolve(process.argv[2] || '.');
assert.match(root, /^\/private\/tmp\/jtt-cyb006\.[A-Za-z0-9]{8}$/);
const { LabRegistry } = await import(pathToFileURL(root + '/services/lab-orchestrator/src/index.ts'));
const { rubricFor, captureEvidence } = await import(
  pathToFileURL(root + '/apps/api/src/assignmentEvidence.ts')
);
const registry = new LabRegistry(root + '/labs');
await registry.load();
assert.deepEqual(registry.loadErrors, []);
const labs = registry.list().filter((l) => l.track === 'cybersecurity');
assert.equal(labs.length, 40);
assert.deepEqual(
  labs
    .filter((l) => rubricFor(registry.get(l.id)))
    .map((l) => l.id)
    .sort(),
  ['CYB-004', 'CYB-012'],
);
for (const id of ['CYB-004', 'CYB-012']) {
  const lab = registry.get(id);
  const checks = lab.requirements.map(() => ({ status: 'pass' }));
  const calls = [];
  const db = { query: async (...args) => calls.push(args) };
  const capture = (l, c) => captureEvidence(db, l, 'test-attempt', 'test-session', c);
  await capture({ ...lab, title: lab.title + ' changed' }, checks);
  await capture({ ...lab, requirements: [] }, checks);
  await capture(lab, checks.slice(1));
  await capture(lab, [{ status: 'skipped' }, ...checks.slice(1)]);
  await capture(lab, [{ status: 'fail' }, ...checks.slice(1)]);
  assert.equal(calls.length, 0);
  await capture(lab, checks);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ['test-attempt', rubricFor(lab), id, 'test-session']);
}
console.log('Catalog and proof policy passed. Two pinned rubrics, five rejected variants per lab.');
