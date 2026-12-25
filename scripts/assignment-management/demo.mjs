import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const origin = 'http://127.0.0.1:45911';
const url = origin + '/#/assignments',
  api = origin + '/api/assignments';
const dir = 'docs/assignment-management/screenshots/002';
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
    [origin, 'http://127.0.0.1:45913'].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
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
  const a = await login('coach');
  const pupils = await Promise.all(['student-one', 'student-two', 'student-three'].map(login));
  let data = await get(a);
  const ids = ['one', 'two', 'three'].map((x) => data.students.find((s) => s.name === 'E2E student-' + x).id);
  const day = 86400000;
  async function send(p, c) {
    const r = await post(p, { ...c, revision: data.revision });
    if (!r.ok()) throw Error((await r.json()).error.message);
    if (p === a) data = (await r.json()).data;
    else data = await get(a);
  }
  for (const [name, title, labs, members, minutes] of [
    ['DevOps Batch 5', 'Terraform Fundamentals', ['TF-001', 'TF-002', 'TF-003'], ids, 7 * 1440],
    [
      'Cybersecurity Batch 1',
      'Linux and Networking Fundamentals',
      ['LINUX-001', 'LINUX-002', 'NET-002'],
      ids.slice(1),
      0.35,
    ],
  ]) {
    assert(labs.every((id) => data.labs.some((l) => l.id === id)));
    if (data.tasks.some((t) => t.title === title)) continue;
    if (!data.groups.some((g) => g.name === name)) await send(a, { action: 'group', name, members });
    const group = data.groups.find((g) => g.name === name);
    const due = Date.now() + minutes * 60000;
    await send(a, {
      action: 'save',
      title,
      instructions:
        minutes < 1
          ? 'Explain least privilege and the network boundaries you checked.'
          : 'Explain init, plan and apply. Describe the variable and output values you verified.',
      labs,
      mode: 'Hybrid',
      pass: 80,
      limit: 0,
      prior: false,
      late: false,
      due,
      opens: 0,
      groups: [group.id],
      students: minutes < 1 ? [ids[0]] : [],
      zone: 'America/Chicago',
    });
    const id = data.tasks.at(-1).id;
    await send(a, { action: 'publish', id });
    const work = (i) => data.tasks.find((t) => t.id === id).work.find((w) => w.student === ids[i]);
    const act = (i, action, params = {}) =>
      send(pupils[i], { action, id, version: work(i).version, ...params });
    const staff = (i, action, params) =>
      send(a, { id, student: ids[i], action, version: work(i).version, ...params });
    if (minutes < 1) {
      await staff(1, 'extend', { due: Date.now() + 3 * day });
      await staff(0, 'extend', { due: Date.now() + 2 * day });
      await act(1, 'start');
      await act(1, 'submit', { text: 'I limited group write access and checked subnet boundaries.' });
      await staff(1, 'feedback', { text: 'Please include the network mask in your explanation.' });
      await staff(1, 'revision', { text: 'Explain how the prefix defines the subnet.' });
      await act(0, 'start');
      await act(0, 'submit', {
        text: 'I compared the owner and group permissions before checking the local network.',
      });
      await a.waitForTimeout(Math.max(0, due - Date.now() + 300));
      assert((await get(a)).tasks.find((t) => t.id === id).work.some((w) => w.overdue));
    } else {
      await act(0, 'start');
      await act(0, 'submit', {
        text: 'Init prepares providers. Plan previews changes. Apply executes the reviewed changes.',
      });
      await staff(0, 'approve', {
        text: 'Clear explanation of the workflow. Manual demo credit only.',
        score: 92,
      });
      await act(1, 'start');
    }
  }
  await a.reload();
  await a.getByText('Lab completion breakdown').click();
  await shot(a, 'classroom');
  for (const [i, p] of pupils.entries()) {
    await p.reload();
    await p.locator('.assignments .body').waitFor();
    await shot(p, 'homework-' + i);
    assert((await get(p)).tasks.every((t) => t.work.length === 1 && t.work[0].student === ids[i]));
  }
  console.log(
    'Demo ready',
    data.tasks.slice(-2).map((t) => t.work.map((w) => w.status)),
  );
} finally {
  await browser.close();
}
