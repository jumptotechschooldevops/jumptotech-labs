import { chromium } from 'playwright';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:45911';
const url = origin + '/#/assignments';
const api = origin + '/api/assignments';
async function profile(user, role) {
  const dir = await mkdtemp(join(tmpdir(), 'jtt-role-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chrome',
    chromiumSandbox: true,
    headless: false,
    viewport: null,
    args: ['--start-maximized'],
  });
  await ctx.route('**/*', (r) =>
    [origin, 'http://127.0.0.1:45913'].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  const p = ctx.pages()[0] ?? (await ctx.newPage());
  p.setDefaultTimeout(10000);
  await p.goto(url);
  await p.getByText('Sign in', { exact: true }).first().click();
  await p.locator('#username').fill(user);
  await p.locator('#username').press('Enter');
  await p.locator('.assignments .body').waitFor();
  await p.reload();
  await p.locator('.assignments .body').waitFor();
  const session = (await (await p.request.get(origin + '/auth/session')).json()).data;
  assert.equal(session.identity.role, role);
  assert.equal(session.identity.subject, user);
  const state = (await (await p.request.get(api)).json()).data;
  assert.equal(state.staff, role === 'INSTRUCTOR');
  console.log(user, role, 'verified after reload');
  return { p, ctx, state };
}
const teacherLink = (p) => p.getByRole('link', { name: 'Instructor Dashboard', exact: true });
const btn = (p, name) => p.locator('.assignments').getByRole('button', { name, exact: true });
const learner = await profile('student-one', 'STUDENT');
assert.equal(await teacherLink(learner.p).count(), 0);
assert.equal(await btn(learner.p, 'Create Assignment').count(), 0);
assert.equal(learner.state.students.length, 0);
assert.equal(learner.state.groups.length, 0);
assert(learner.state.tasks.every((t) => t.work.length === 1));
for (const route of ['classroom', 'students', 'labs']) {
  assert.equal((await learner.p.request.get(origin + '/api/admin/' + route)).status(), 403);
}
const denied = await learner.p.request.post(api, {
  headers: { Origin: origin },
  data: { action: 'group', name: 'Forbidden', members: [], revision: 0 },
});
assert.equal(denied.status(), 400);
console.log('Student management denied');
const { p, ctx, state } = await profile('coach', 'INSTRUCTOR');
await teacherLink(p).waitFor();
assert.equal(await teacherLink(p).getAttribute('aria-current'), 'page');
assert.equal((await p.request.get(origin + '/api/admin/classroom')).status(), 200);
const tab = async () => {
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await page.locator('.roster').waitFor();
  return page;
};
for (const name of ['DevOps Batch 5', 'Cybersecurity Batch 1']) {
  const page = await tab();
  const group = state.groups.find((g) => g.name === name);
  assert(group && !group.archived && group.members.length);
  await page.locator('.group-shortcuts button').filter({ hasText: name }).click();
  await page.locator('details[open]').getByText('Save membership').waitFor();
  assert.equal(await page.locator('details[open] input[name=member]:checked').count(), group.members.length);
  console.log(name, group.members.length);
}
const create = await tab();
await btn(create, 'Create Assignment').click();
await create.getByLabel('Assignment title').fill('Lab selection walkthrough');
for (const lab of ['TF-001', 'TF-002']) await create.getByLabel(lab).first().check();
await create.getByLabel('DevOps Batch 5').first().check();
await create.getByLabel('Time zone').selectOption('America/Chicago');
await create.getByLabel('Deadline').fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16));
assert.equal(await create.locator('input[name=Labs]:checked').count(), 2);
await create.reload();
await btn(create, 'Create Assignment').click();
const list = await tab();
await btn(list, 'Assignments').click();
await list.getByText('Terraform Fundamentals', { exact: true }).first().waitFor();
const review = await tab();
await review
  .locator('summary')
  .filter({ hasText: 'Linux and Networking Fundamentals · Submitted' })
  .first()
  .click();
const feedback = review.locator('details[open]').getByLabel('Instructor feedback');
await feedback.fill('Review draft');
await feedback.fill('');
await review.locator('details[open]').getByText('Approve completion').waitFor();
await review.locator('details[open]').getByText('View results & feedback', { exact: false }).click();
await p.getByText('Lab completion breakdown').click();
assert((await p.locator('.roster tbody tr').count()) >= 6);
const download = p.waitForEvent('download');
await btn(p, 'Export filtered CSV').click();
const csv = await download;
assert.equal(csv.suggestedFilename(), 'assignment-progress.csv');
assert.equal(await csv.failure(), null);
await csv.delete();
await p.evaluate(() => window.scrollTo(0, 0));
await p.bringToFront();
await (await ctx.newCDPSession(p)).send('Page.bringToFront');
console.log(
  'Instructor dashboard in front. CSV, analytics, labs, deadlines, membership, feedback and reviews verified.',
);
