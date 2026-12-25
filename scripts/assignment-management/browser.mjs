import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
const audit = process.argv.includes('--cross-track');
const origin = audit ? 'http://127.0.0.1:45941' : 'http://127.0.0.1:45911';
const url = origin + '/#/assignments',
  api = origin + '/api/assignments';
const dir = audit
  ? 'docs/assignment-management/screenshots/005'
  : 'docs/assignment-management/screenshots/002';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
const errors = [];
const get = async (p) => (await (await p.request.get(api)).json()).data;
const post = async (p, data) => p.request.post(api, { headers: { Origin: origin }, data });
const button = (p, name) =>
  p.locator('.assignments').getByRole('button', { name, exact: true }).first().click();
const saved = async (p, name) => {
  const response = p.waitForResponse((r) => r.url() === api && r.request().method() === 'POST');
  await button(p, name);
  const r = await response;
  if (!r.ok()) throw Error((await r.json()).error.message);
  await p.getByText('Changes saved.', { exact: true }).waitFor();
};
async function login(name) {
  const p = await browser.newPage({ viewport: { width: 1400, height: 960 } });
  p.setDefaultTimeout(7000);
  p.on('dialog', (d) => d.accept());
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    [origin, audit ? 'http://127.0.0.1:45943' : 'http://127.0.0.1:45913'].includes(
      new URL(r.request().url()).origin,
    )
      ? r.continue()
      : r.abort(),
  );
  await p.goto(url);
  await p.getByText('Sign in', { exact: true }).first().click();
  await p.locator('#username').fill(name);
  await p.locator('#username').press('Enter');
  await p.locator('.assignments .body').waitFor();
  return p;
}
async function shot(p, name) {
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(250);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
  await p.screenshot({ path: dir + '/' + name + '.png', fullPage: true });
}
try {
  const guest = await browser.newPage();
  assert.equal((await guest.request.get(api)).status(), 401);
  const a = await login('coach'),
    b = await login('student-one'),
    other = await login('student-two'),
    peer = await login('coach-two');
  const info = await get(a);
  assert(!info.labs.some((l) => l.id === 'TF-014'));
  assert(!info.labs.find((l) => l.id === 'TF-024')?.auto);
  console.log('Catalog', info.labs.length, [...new Set(info.labs.map((l) => l.track))].sort());
  const n = info.tasks.length + 1;
  const batch = 'DevOps batch ' + n,
    title = 'Linux foundations ' + n;
  await button(a, 'Batches');
  await a.getByLabel('Batch name').fill(batch);
  await saved(a, 'Create batch');
  await a
    .locator('summary')
    .filter({ hasText: batch + ' ·' })
    .first()
    .click();
  await a.locator('details[open]').getByLabel('E2E student-one').check();
  await saved(a, 'Save membership');
  await shot(a, 'batches');
  await button(a, 'Assignments');
  await button(a, 'New assignment');
  await a.getByLabel('Assignment title').fill(title);
  await a
    .getByLabel('Instructions')
    .fill('Verify files, permissions and users. Explain the ownership checks in your submission.');
  await a.getByLabel('Deadline').fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16));
  for (const x of ['LINUX-001', 'LINUX-002', 'LINUX-003', batch]) await a.getByLabel(x).first().check();
  await a.getByLabel('Time zone').selectOption('America/New_York');
  await a.getByLabel('Optional practice').check();
  await shot(a, 'new-assignment');
  await saved(a, 'Save draft');
  await button(a, 'Edit draft');
  await a.getByLabel('Instructions').fill('Describe how you verified permissions.');
  await saved(a, 'Save draft');
  const t = (await get(a)).tasks.at(-1);
  assert(t.optional && t.zone === 'America/New_York');
  assert(!(await get(b)).tasks.some((x) => x.id === t.id));
  await saved(a, 'Publish');
  assert(!(await get(other)).tasks.some((x) => x.id === t.id));
  assert(!(await get(peer)).tasks.some((x) => x.id === t.id));
  assert.equal((await post(peer, { action: 'archive', id: t.id, revision: 0 })).status(), 400);
  assert.equal((await post(other, { action: 'start', id: t.id, version: 0 })).status(), 400);
  assert.equal((await post(b, { action: 'publish', id: t.id, version: 0 })).status(), 400);
  await b.reload();
  await b.getByText(title, { exact: true }).waitFor();
  await saved(b, 'Start assignment');
  await shot(b, 'submission');
  assert.equal((await post(b, { action: 'submit', id: t.id, score: 100, version: 1 })).status(), 400);
  await b.getByLabel('Submission notes').last().fill('Initial evidence for review');
  await saved(b, 'Submit for review');
  assert.equal((await post(b, { action: 'submit', id: t.id, version: 1 })).status(), 400);
  await button(a, 'Overview');
  await button(a, 'Refresh');
  const row = a.locator('summary').filter({ hasText: title + ' · Submitted' });
  await row.click();
  await shot(a, 'review');
  await a
    .locator('details[open]')
    .getByLabel('Instructor feedback')
    .fill('Explain file permissions in more detail.');
  await saved(a, 'Request revision');
  await b.reload();
  await b.getByText('Needs Revision', { exact: true }).last().waitFor();
  await b.setViewportSize({ width: 390, height: 844 });
  await shot(b, 'student-mobile');
  await b.locator('summary').filter({ hasText: 'Retry' }).last().click();
  await b.getByLabel('Submission notes').last().fill('The group can read and execute, but cannot write.');
  await saved(b, 'Submit for review');
  await button(a, 'Refresh');
  await row.waitFor();
  await a.locator('details[open]').getByLabel('Grade (%)').fill('90');
  await saved(a, 'Approve completion');
  const download = a.waitForEvent('download');
  await button(a, 'Export filtered CSV');
  const csv = await download;
  assert.equal(csv.suggestedFilename(), 'assignment-progress.csv');
  const rows = (await readFile(await csv.path(), 'utf8')).split('\r\n');
  assert.match(rows[0], /"Recorded score","Provisional score"/);
  assert(rows.some((line) => line.includes('"' + title + '"') && line.endsWith('"90","","2"')));
  await shot(a, 'instructor');
  await a.setViewportSize({ width: 390, height: 844 });
  await shot(a, 'instructor-mobile');
  await b.reload();
  await b.locator('section').filter({ hasText: title }).getByText('Completed', { exact: true }).waitFor();
  await b.setViewportSize({ width: 1400, height: 960 });
  await shot(b, 'student');
  const w = (await get(b)).tasks.find((x) => x.id === t.id).work[0];
  assert.equal(w.score, 90);
  assert.equal(w.attempts, 2);
  assert.equal((await get(b)).students.length, 0);
  const group = (await get(a)).groups.at(-1);
  const send = async (c) => {
    const response = await post(a, { revision: (await get(a)).revision, ...c });
    assert.equal(response.status(), 200);
    return (await response.json()).data;
  };
  const draft = await send({
    action: 'save',
    title: 'Scheduled practice',
    instructions: 'Future work',
    labs: t.labs,
    students: group.members,
    groups: [],
    opens: Date.now() + 86400000,
    due: Date.now() + 172800000,
    mode: 'Automatic',
    limit: 1,
    pass: 100,
  });
  const id = draft.tasks.at(-1).id;
  await send({ action: 'publish', id });
  assert.equal((await get(b)).tasks.find((task) => task.id === id).work[0].status, 'Upcoming');
  assert.equal((await post(b, { action: 'start', version: 0, id })).status(), 400);
  await send({ action: 'archive', id });
  await send({ action: 'group', id: group.id, members: [], name: batch + ' archived' });
  await send({ action: 'archiveGroup', id: group.id });
  assert.equal((await get(b)).tasks.find((x) => x.id === t.id).work[0].score, 90);
  assert.deepEqual(errors, []);
  console.log('Assignment workflow passed');
} finally {
  await browser.close();
}
