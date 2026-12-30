import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from './cyber-query-practice.mjs';

test('032 projects only users in the half-open window', () => {
  assert.deepEqual(run('Signins | where Time >= 540 | where Time < 545 | where Result == "failure" | project User'),
    [{ User: 'pax' }, { User: 'tim' }]);
});
test('033 groups before applying the threshold', () => {
  const q = 'Access | where Decision == "deny" | summarize Hits=count() by User | where Hits >= ';
  assert.deepEqual(run(q + '2'), [{ User: 'd', Hits: 2 }, { User: 'e', Hits: 3 }]);
  assert.deepEqual(run(q + '3'), [{ User: 'e', Hits: 3 }]);
});
test('034 preserves repeated login rows but distinguishes users', () => {
  const rows = run('Login | join kind=inner Asset on Host | where Risk == "high"');
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(r => r.User)).size, 2);
});
test('unknown tables and unsupported operations fail closed', () => {
  assert.throws(() => run('Unknown'));
  assert.throws(() => run('Login | unsupported'));
});
