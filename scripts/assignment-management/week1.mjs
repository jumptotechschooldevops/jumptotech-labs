import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:45911',
  api = origin + '/api/assignments',
  url = origin + '/#/assignments';
const dir = 'docs/assignment-management/screenshots/003';
await mkdir(dir, { recursive: true });
const title = 'Cybersecurity — Week 1: Linux & Networking Fundamentals';
const group = 'Cybersecurity Batch 1';
const labs =
  'LINUX-001 LINUX-002 LINUX-003 LINUX-004 LINUX-006 LINUX-007 NET-002 NET-003 NET-006 NET-008'.split(' ');
const instructions =
  'Complete all ten labs. Review each verification result and retry any failed checks. Earlier passes count. Submit once you are ready for instructor review. Mention any blocked labs in your notes. Late submissions are accepted.';
const deadline = '2027-01-03T23:59';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  chromiumSandbox: true,
  args: ['--start-maximized'],
});
const version = await browser.newPage();
await version.goto('chrome://version');
assert(!(await version.locator('#command_line').innerText()).includes('--no-sandbox'));
await version.close();
console.log('Chrome sandbox enabled');
const button = (p, name) => p.getByRole('button', { name, exact: true });
const state = async (p) => (await (await p.request.get(api)).json()).data;
const shot = async (p, name) =>
  p.screenshot({ path: dir + '/' + name + '.png', fullPage: true, animations: 'disabled' });
async function login(user) {
  const p = await browser.newPage({ viewport: null });
  p.setDefaultTimeout(8000);
  await p.route('**/*', (r) =>
    [origin, 'http://127.0.0.1:45913'].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  await p.goto(url);
  await p.getByText('Sign in', { exact: true }).first().click();
  await p.locator('#username').fill(user);
  await p.locator('#username').press('Enter');
  await p.locator('.assignments .body').waitFor();
  const me = (await (await p.request.get(origin + '/auth/session')).json()).data.identity;
  assert.equal(me.subject, user);
  assert.equal(me.issuer, 'http://127.0.0.1:45913');
  assert.equal(me.role, user === 'coach' ? 'INSTRUCTOR' : 'STUDENT');
  return p;
}
async function write(page, btn) {
  const resp = page.waitForResponse((r) => r.url() === api && r.request().method() === 'POST');
  await btn.click();
  const result = await resp;
  if (!result.ok()) throw Error((await result.json()).error.message);
  await page.getByText('Changes saved.', { exact: true }).waitFor();
}
const a = await login('coach');
const initial = await state(a);
const g = initial.groups.filter((g) => !g.archived && g.name === group);
assert.equal(g.length, 1);
const users = initial.students.filter((s) => g[0].members.includes(s.id));
console.log(
  'Members',
  users.map((u) => u.name),
);
assert.deepEqual(users.map((s) => s.name).sort(), ['E2E student-three', 'E2E student-two']);
assert.equal(g[0].members.length, 2);
const catalog = labs.map((id) => initial.labs.find((l) => l.id === id));
assert(catalog.every(Boolean));
const mode = catalog.every((l) => l.auto) ? 'Automatic' : 'Hybrid';
console.log(
  'Automatic eligibility',
  catalog.filter((l) => l.auto).map((l) => l.id),
);
const find = (d) => d.tasks.filter((t) => t.title === title);
assert(find(initial).length <= 1);
if (!find(initial).length) {
  await button(a, 'Create Assignment').click();
  await a.getByLabel('Assignment title').fill(title);
  await a.getByLabel('Instructions').fill(instructions);
  await a.getByLabel('Time zone').selectOption('America/Chicago');
  await a.getByLabel('Deadline').fill(deadline);
  await a.getByLabel('Grading').selectOption(mode);
  await a.getByLabel('Passing score').fill('80');
  await a.getByLabel('Submission limit').fill('0');
  await a.getByLabel('Allow late submissions').check();
  await a.getByLabel('Count previous passes').check();
  await a.getByLabel(group, { exact: true }).check();
  for (const id of labs) await a.getByLabel(id).check();
  await shot(a, 'editor');
  await write(a, button(a, 'Save draft'));
} else await button(a.locator('.assignments nav'), 'Assignments').click();
const [task] = find(await state(a));
assert.deepEqual(task.groups, [g[0].id]);
assert.deepEqual(task.students, []);
assert.deepEqual([...task.labs].sort(), labs);
assert.equal(task.due, Date.parse('2027-01-04T05:59:00Z'));
assert.equal(task.zone, 'America/Chicago');
assert.equal(task.mode, mode);
assert.equal(task.pass, 80);
assert.equal(task.limit, 0);
assert(task.late && task.prior && !task.optional && !task.archived);
assert.equal(task.instructions, instructions);
if (!task.published) {
  assert.equal(task.opens, 0);
  a.once('dialog', (d) => d.accept());
  await write(a, button(a.locator('section').filter({ hasText: title }), 'Publish'));
}
const [live] = find(await state(a));
assert(live.published && live.opens <= Date.now());
assert.deepEqual(live.work.map((w) => w.student).sort(), g[0].members.sort());
console.log('Published', live.id, live.work.length, new Date(live.due).toISOString());
await shot(a, 'published');
for (const student of users) {
  const p = await login(student.name.slice(4));
  const enrolled = find(await state(p));
  assert.equal(enrolled.length, 1);
  const [record] = enrolled;
  assert.equal(record.work.length, 1);
  const w = record.work[0];
  assert.equal(w.student, student.id);
  assert.equal(w.due, live.due);
  assert.deepEqual([...record.labs].sort(), labs);
  assert.equal(record.instructions, instructions);
  assert.equal(await p.getByRole('link', { name: 'Instructor Dashboard' }).count(), 0);
  const card = p.locator('section').filter({ hasText: title });
  assert.match(await card.innerText(), /Jan 3, 2027.*11:59 PM CST/);
  const links = await card
    .getByRole('link', { name: 'Lab details' })
    .evaluateAll((ns) => ns.map((n) => n.getAttribute('href')));
  assert.deepEqual(
    links.sort(),
    labs.map((l) => '#/labs/' + l),
  );
  for (const id of labs) {
    const res = await p.request.get(origin + '/api/labs/' + id);
    assert.equal(res.status(), 200);
    assert.equal((await res.json()).data.id, id);
  }
  console.log(
    student.name,
    'verified lab details',
    links.length,
    'launchable',
    w.links.length,
    'passes',
    w.passed.length,
  );
  if (student.name === 'E2E student-two' && !w.started) {
    await write(p, button(card, 'Start assignment'));
  }
  await p.reload();
  await card.waitFor();
  if (student.name === 'E2E student-two') {
    const submit = button(card, 'Submit for review');
    const current = find(await state(p))[0].work[0];
    if (!current.attempts) {
      assert(await submit.isEnabled());
      p.once('dialog', (d) => d.accept());
      await card
        .getByLabel('Submission notes')
        .fill(
          'Synthetic workflow check only. The lab runtime is paused. No completed labs or manual credit claimed.',
        );
      await write(p, submit);
      await p.reload();
      await card.waitFor();
    }
    const result = find(await state(p))[0].work[0];
    console.log('Synthetic review request', result.status, result.score, result.complete);
    assert(result.pending && !result.complete && result.attempts === 1);
    assert.equal(result.score, Math.floor((100 * result.passed.length) / labs.length));
  }
  await shot(p, student.name.slice(4));
  await p.close();
}
await a.reload();
await button(a.locator('.assignments nav'), 'Assignments').click();
const section = a.locator('section').filter({ hasText: title });
await button(section, 'Duplicate Assignment').click();
assert.equal(await a.locator('input[name=Labs]:checked').count(), 10);
assert.equal(await a.getByLabel('Deadline').inputValue(), '');
await button(a, 'Cancel').click();
await a.getByText('Reusable assignment templates').click();
await button(a, 'Use template · ' + title).click();
assert.equal(await a.locator('input[name=Labs]:checked').count(), 10);
assert.equal(await a.locator('input[name=Batches]:checked,input[name=Students]:checked').count(), 0);
await a.getByLabel('Lab track').selectOption('linux');
const count = initial.labs.filter((l) => l.track === 'linux').length;
await button(a, 'Select all ' + count + ' in linux').click();
assert.equal(await a.locator('input[name=Labs]:checked').count(), count + 4);
for (const query of ['LINUX-001', 'Files and Directories']) {
  await a.getByLabel('Search Labs').fill(query);
  assert(await a.getByLabel('LINUX-001').isVisible());
}
await shot(a, 'template');
await button(a, 'Cancel').click();
await button(a, 'Overview').click();
await button(a, 'Overdue students').click();
const overdue = initial.tasks.filter((t) => !t.archived).flatMap((t) => t.work.filter((w) => w.overdue));
assert.equal(await a.locator('.roster tbody tr').count(), overdue.length);
await button(a, 'Clear filters').click();
await a.getByLabel('Group filter').selectOption(group);
await a.getByLabel('Assignment filter').selectOption(live.id);
assert.equal(await a.locator('.roster tbody tr').count(), 2);
assert.equal(await a.locator('.roster progress').count(), 2);
await a.locator('.roster').evaluate((t) => t.scrollIntoView({ block: 'center' }));
await a.screenshot({ path: dir + '/progress.png', animations: 'disabled' });
await shot(a, 'dashboard');
const all = (await state(a)).tasks.filter((t) => !t.archived).flatMap((t) => t.work);
console.log(
  'Metrics',
  new Set(all.map((w) => w.student)).size,
  all.length,
  all.filter((w) => w.complete).length,
  all.reduce((n, w) => n + w.passed.length, 0),
);
await a.bringToFront();
console.log('Week 1 dashboard ready');
if (!process.argv.includes('--keep-open')) await browser.close();
