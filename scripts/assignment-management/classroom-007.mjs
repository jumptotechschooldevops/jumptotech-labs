// Synthetic classroom only. No lab records, scores or identities inserted through SQL.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const root = 'http://127.0.0.1:45971',
  issuer = 'http://127.0.0.1:45973',
  api = root + '/api/assignments';
const review = process.argv.includes('--review');
const browser = await chromium.launch({
  channel: 'chrome',
  chromiumSandbox: true,
  headless: !review,
  args: review ? ['--start-maximized'] : [],
});
async function login(name) {
  const p = await browser.newPage({ viewport: null });
  p.setDefaultTimeout(9000);
  await p.route('**/*', (r) =>
    [root, issuer].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  await p.goto(root + '/#/assignments');
  await p.getByText('Sign in', { exact: true }).first().click();
  await p.locator('#username').fill(name);
  await p.locator('#username').press('Enter');
  await p.locator('.assignments .body').waitFor();
  const me = (await (await p.request.get(root + '/auth/session')).json()).data.identity;
  assert.equal(me.issuer, issuer);
  assert.equal(me.subject, name);
  assert.equal(me.role, name.startsWith('coach') ? 'INSTRUCTOR' : 'STUDENT');
  return p;
}
const read = async (p) => (await (await p.request.get(api)).json()).data;
async function write(p, data, status = 200, path = '') {
  const r = await p.request.post(api + path, { headers: { Origin: root }, data });
  const body = await r.json();
  assert.equal(r.status(), status, body.error?.message);
  return body.data;
}
try {
  const guest = await browser.newPage();
  assert.equal((await guest.request.get(api)).status(), 401);
  await guest.close();
  const coach = await login('coach');
  const save = async (c) => write(coach, { revision: (await read(coach)).revision, ...c });
  const initial = await read(coach);
  assert.equal(initial.students.length, 10);
  const ids = 'one two three four five six seven eight nine ten'
    .split(' ')
    .map((n) => initial.students.find((s) => s.name === 'E2E student-' + n).id);
  const names = ['Linux · Batch A', 'Networking · Batch B'];
  if (!initial.groups.length && !review) {
    for (const [i, name] of names.entries())
      await save({ action: 'group', name, members: ids.slice(i * 5, i * 5 + 5) });
  }
  const groups = (await read(coach)).groups;
  assert.deepEqual(
    groups.map((g) => g.members.length),
    [5, 5],
  );
  const a = await login('student-one'),
    b = await login('student-six'),
    peer = await login('coach-two');
  const email = { email: 'STUDENT-ONE@e2e.jumptotech.test' };
  assert.deepEqual((await write(coach, email, 200, '/students/search')).ids, [ids[0]]);
  await write(a, email, 403, '/students/search');
  await write(coach, { email: '%' }, 400, '/students/search');
  assert.deepEqual(
    (await write(coach, { email: 'coach@e2e.jumptotech.test' }, 200, '/students/search')).ids,
    [],
  );
  const button = (name) =>
    coach.locator('.assignments').getByRole('button', { name, exact: true }).first().click();
  await coach.reload();
  await button('Batches');
  await coach.locator('summary').filter({ hasText: names[0] }).first().click();
  await coach.getByLabel('Registered student email').fill(email.email);
  await button('Search by email');
  await coach.getByText('Matches: E2E student-one', { exact: true }).waitFor();
  assert.equal(await coach.locator('input[name=member]:visible').count(), 1);
  await button('Clear email filter');
  await button('Overview');
  if (!initial.tasks.length && !review) {
    for (const [i, title] of ['Linux basics', 'Networking essentials', 'Optional follow-up'].entries()) {
      const now = Date.now();
      const draft = await save({
        action: 'save',
        title,
        instructions: 'Complete the labs and describe your findings.',
        labs: i === 1 ? ['NET-002', 'NET-003'] : ['LINUX-001', 'LINUX-002'],
        groups: i === 2 ? [] : [groups[i].id],
        students: i === 2 ? [ids[0]] : [],
        opens: i === 2 ? now + 86400000 : 0,
        due: now + 604800000,
        optional: i === 2,
        pass: 80,
        limit: 0,
        mode: i === 1 ? 'Hybrid' : 'Instructor',
      });
      await save({ action: 'publish', id: draft.tasks.at(-1).id });
    }
  }
  const [linux, net, extra] = (await read(coach)).tasks;
  assert.deepEqual([linux.work.length, net.work.length, extra.work.length], [5, 5, 1]);
  assert.equal((await read(peer)).tasks.length, 0);
  await write(peer, { action: 'extend', id: linux.id, student: ids[0], version: 0, due: linux.due + 1 }, 400);
  assert.deepEqual(
    (await read(b)).tasks.map((t) => t.id),
    [net.id],
  );
  assert.equal((await read(a)).students.length, 0);
  assert.equal((await read(a)).tasks[0].work.length, 1);
  await write(b, { action: 'start', version: 0, id: linux.id }, 400);
  await write(a, { action: 'group', name: 'Unauthorized', members: [] }, 400);
  if (!review && !linux.work[0].started) {
    await write(a, { action: 'start', version: 0, id: linux.id });
    await write(a, { action: 'submit', version: 1, id: linux.id, score: 100 }, 400);
    await write(a, {
      action: 'submit',
      version: 1,
      id: linux.id,
      text: 'Synthetic instructor review exercise.',
    });
    await save({
      action: 'revision',
      version: 2,
      id: linux.id,
      student: ids[0],
      text: 'Explain the file permissions.',
    });
    await write(a, {
      action: 'submit',
      version: 3,
      id: linux.id,
      text: 'Read, write and execute are distinct permissions.',
    });
    await save({
      action: 'approve',
      version: 4,
      id: linux.id,
      student: ids[0],
      score: 85,
      text: 'Demo review complete.',
    });
    await write(b, { action: 'start', version: 0, id: net.id });
    await save({ action: 'extend', version: 1, id: net.id, student: ids[5], due: net.due + 86400000 });
    const group = groups[1];
    await save({
      action: 'group',
      id: group.id,
      name: 'Combined class',
      members: [...group.members, ids[0]],
    });
    assert.equal((await read(a)).tasks.length, 2);
    await save({ action: 'group', ...group });
  }
  const work = (await read(a)).tasks[0].work[0];
  assert(work.complete && work.score === 85 && work.attempts === 2 && work.lastActivity === work.submitted);
  assert.equal((await read(b)).tasks[0].work[0].due, net.due + 86400000);
  assert(!JSON.stringify(await read(b)).includes('Demo review complete.'));
  await a.setViewportSize({ width: 390, height: 844 });
  await a.reload();
  await a.getByText('Homework overview').waitFor();
  await a.getByText(/Remaining · 1 .*Completed · 1/).waitFor();
  assert(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await coach.reload();
  await coach.getByRole('columnheader', { name: 'Last activity' }).waitFor();
  await coach.getByLabel('Group filter').selectOption(names[0]);
  assert.equal(await coach.locator('table.roster tbody tr').count(), 5);
  const file = coach.waitForEvent('download');
  await button('Export filtered CSV');
  const stream = await (await file).createReadStream();
  let csv = '';
  for await (const chunk of stream) csv += chunk;
  assert.equal(csv.trim().split('\n').length, 6);
  assert(csv.includes('Last activity (UTC)') && !csv.includes('student-six') && !csv.includes('@'));
  await coach.getByLabel('Group filter').selectOption('');
  await coach.getByText('Group progress and weekly activity', { exact: true }).click();
  await coach
    .getByText(/Batch A.*20%/)
    .first()
    .waitFor();
  console.log(
    'PASS 2 x 5, Linux + Networking, scheduled individual, email, isolation, feedback, extension, activity, CSV and mobile',
  );
  if (review) {
    for (const p of [a, b, peer]) await p.close();
    await coach.bringToFront();
    await coach.evaluate(() => window.scrollTo(0, 0));
    console.log('Instructor dashboard ready');
    await new Promise((resolve) => coach.once('close', resolve));
  }
} finally {
  await browser.close();
}
