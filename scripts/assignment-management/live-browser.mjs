import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const cyber = process.argv.includes('--cyber');
const cross = process.argv.includes('--cross-track');
const issuer = cyber ? 'http://127.0.0.1:45963' : cross ? 'http://127.0.0.1:45943' : 'http://127.0.0.1:45933';
const origin = cyber ? 'http://127.0.0.1:45961' : cross ? 'http://127.0.0.1:45941' : 'http://127.0.0.1:45931',
  api = origin + '/api/assignments',
  url = origin + '/#/assignments';
const dir = cyber
  ? 'docs/assignment-management/screenshots/006/forty'
  : cross
    ? 'docs/assignment-management/screenshots/005'
    : 'docs/assignment-management/screenshots/004';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: !process.argv.includes('--review'),
  chromiumSandbox: true,
});
const state = async (p) => (await (await p.request.get(api)).json()).data;
const shot = async (p, name) =>
  p.screenshot({
    path: dir + '/' + name + '.png',
    fullPage: true,
    animations: 'disabled',
  });
async function login(user) {
  const p = await browser.newPage({ viewport: null });
  p.setDefaultTimeout(8000);
  await p.route('**/*', (r) =>
    [origin, issuer].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  await p.goto(url);
  await p.getByText('Sign in', { exact: true }).first().click();
  await p.locator('#username').fill(user);
  await p.locator('#username').press('Enter');
  await p.locator('.assignments .body').waitFor();
  const me = (await (await p.request.get(origin + '/auth/session')).json()).data.identity;
  assert.equal(me.subject, user);
  assert.equal(me.issuer, issuer);
  assert.equal(me.role, user.startsWith('coach') ? 'INSTRUCTOR' : 'STUDENT');
  return p;
}
async function send(p, data, address = api, method = 'POST', expected = 200) {
  const r = await p.request.fetch(address, {
    method,
    data,
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    maxRedirects: 0,
  });
  const payload = await r.json();
  if (expected === 403) {
    assert([403, 404, 400].includes(r.status()));
    return;
  }
  if (!r.ok())
    throw Error(
      address.split('/').at(-1) + ' ' + r.status() + ' ' + payload.error?.code + ' ' + payload.error?.message,
    );
  return payload.data;
}
async function shell(page, token, command) {
  await page.evaluate(
    ({ token, command }) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket('ws://' + location.host + '/terminal');
        const timer = setTimeout(() => {
          reject(
            Error(
              'terminal timeout ' +
                output.length +
                ' ' +
                (
                  output.match(
                    /permission denied|not found|no such file|read-only|cannot|syntax error|command too long|error: [A-Za-z ]+/gi,
                  ) || []
                ).join(','),
            ),
          );
          ws.close();
        }, 15000);
        let output = '';
        ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token, cols: 100, rows: 30 }));
        ws.onclose = (e) => {
          clearTimeout(timer);
          reject(Error('terminal closed ' + e.code));
        };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.type === 'ready')
            ws.send(
              JSON.stringify({
                type: 'input',
                data:
                  'test "$(id -un)" = student && test "$HOME" = /home/student && ' +
                  command +
                  ' && echo QA-$((71*23))\r',
              }),
            );
          if (m.type === 'error') reject(Error(m.code));
          if (m.type === 'output') {
            output = (output + m.data).slice(-2000);
            if (output.includes('QA-1633')) {
              resolve(true);
              ws.close();
            }
          }
        };
      }),
    { token, command },
  );
}
async function verifyDashboard() {
  const student = await login('student-one');
  const tasks = (await state(student)).tasks;
  const fresh = tasks.find((t) => t.title.endsWith('Fresh only'));
  assert(fresh);
  const title = fresh.title.slice(0, -' Fresh only'.length);
  const card = (name) => student.getByRole('heading', { name, exact: true }).locator('..');
  for (const [suffix, status, passed] of [
    ['', 'Completed', 2],
    [' Fresh only', 'In Progress', 1],
    [' Closed deadline', 'Overdue', 2],
    [' Late allowed', 'Completed', 2],
  ]) {
    const section = card(title + suffix);
    assert.equal((await section.locator('.assignment-status').innerText()).trim(), status);
    assert.equal(await section.locator('progress').getAttribute('value'), String(passed));
    if (status === 'Completed') assert.match(await section.innerText(), /Score 100%/);
  }
  const links = card(fresh.title).getByRole('link', { name: 'Open lab', exact: true });
  assert.equal(await links.count(), 2);
  for (const [i, lab] of fresh.labs.entries()) {
    const href = await links.nth(i).getAttribute('href');
    assert(href.includes(lab));
  }
  await shot(student, 'status');
  console.log('PASS student status, scores, progress bars and both lab links');
}
if (cyber && process.argv.includes('--verify-ui')) {
  try {
    const coach = await login('coach');
    const learner = await login('student-one');
    const other = await login('student-two');
    const peer = await login('coach-two');
    const tasks = (await state(learner)).tasks;
    const controls = tasks.findLast(t => t.title.endsWith(' Controls') && t.work[0].complete);
    assert(controls && controls.work.length === 1 && controls.work[0].score === 100);
    assert(tasks.some(t => t.mode === 'Hybrid' && t.work[0].pending && !t.work[0].complete));
    assert.equal((await state(other)).tasks.find(t => t.id === controls.id).work[0].passed.length, 0);
    assert(!(await state(peer)).tasks.some(t => t.id === controls.id));
    assert.equal((await state(coach)).tasks.find(t => t.id === controls.id).work.length, 2);
    await learner.reload();
    await learner.locator('.assignments .body').waitFor();
    assert((await state(learner)).tasks.find(t => t.id === controls.id).work[0].complete);
    await coach.getByRole('button', { name: 'Assignments', exact: true }).click();
    await coach.getByText('Cybersecurity classroom templates', { exact: true }).click();
    assert.equal(await coach.getByRole('button', { name: /^Use plan/ }).count(), 10);
    console.log('PASS four isolated accounts, automatic and pending grades, reload and ten plans');
  } finally {
    await browser.close();
  }
} else if (cyber) {
  try {
    await mkdir(dir, { recursive: true });
    const { classroom } = await import('./cyber-classroom.mjs');
    await classroom({ login, api, origin, state, send, shell, shot });
  } finally {
    await browser.close();
  }
} else if (cross) {
  try {
    await mkdir(dir, { recursive: true });
    await verifyTracks();
  } finally {
    await browser.close();
  }
} else if (process.argv.includes('--verify-ui')) {
  try {
    await verifyDashboard();
  } finally {
    await browser.close();
  }
} else
  try {
    await mkdir(dir, { recursive: true });
    const coach = await login('coach'),
      student = await login('student-one'),
      other = await login('student-two'),
      peer = await login('coach-two');
    const book = await state(coach);
    const labs = ['LINUX-001', 'LINUX-002'];
    const title = 'Linux verification ' + Date.now();
    const draft = {
      action: 'save',
      title,
      instructions: 'Complete both Linux labs and submit for automatic grading.',
      labs,
      mode: 'Automatic',
      pass: 80,
      limit: 0,
      students: [book.students.find((x) => x.name === 'E2E student-one').id],
      groups: [],
      due: Date.now() + 3600000,
      opens: 0,
      revision: book.revision,
    };
    const saved = await send(coach, draft);
    const id = saved.tasks.find((t) => t.title === title).id;
    await send(coach, { action: 'publish', revision: saved.revision, id });
    const work = async (p) => (await state(p)).tasks.find((t) => t.id === id)?.work[0];
    for (const p of [peer, other]) assert.equal(await work(p), undefined);
    await send(other, { action: 'start', version: 0, id }, api, 'POST', 403);
    await send(student, { action: 'start', version: 0, id });
    assert.deepEqual((await work(student)).passed, []);
    console.log('Published, isolated and started');
    for (const [index, lab] of labs.entries()) {
      const start = await send(student, undefined, origin + '/api/labs/' + lab + '/start');
      const address = origin + '/api/sessions/' + start.session.sessionId;
      try {
        console.log(lab, start.session.provider, start.session.sandboxKind);
        assert.equal(start.session.sandboxKind, 'container');
        assert(start.attempt);
        const check = async (expected) => {
          const r = await send(student, undefined, address + '/check');
          console.log(lab, r.summary, r.checks.map((c) => c.status).join(' '));
          assert.equal(r.passed, expected);
          assert(r.attempt);
          assert.deepEqual((await work(coach)).passed, labs.slice(0, index + Number(expected)));
        };
        await send(other, undefined, address + '/check', 'POST', 403);
        await check(false);
        await shell(
          student,
          start.terminal.token,
          index === 0
            ? 'mkdir -p ~/project/archive && touch ~/project/config.txt ~/project/archive/app.log'
            : 'cd /srv/jumptotech/reports && chmod 640 daily-balance.csv && chmod 750 collect-balances.sh && mkdir -m 700 ~/secure && touch ~/secure/api-token.txt && chmod 600 ~/secure/api-token.txt',
        );
        await check(true);
        if (!index) {
          await send(student, { id, action: 'submit', version: 1, score: 100 }, api, 'POST', 403);
          await send(student, { id, action: 'submit', version: 1 });
          assert.equal((await work(coach)).score, 50);
          assert.equal((await work(student)).complete, false);
        }
        await student.reload();
        await student.locator('.assignments .body').waitFor();
        assert.deepEqual((await work(student)).passed, labs.slice(0, index + 1));
      } finally {
        await send(student, undefined, address, 'DELETE');
      }
    }
    const submit = { action: 'submit', id, version: 2 };
    await send(student, submit);
    await send(student, submit, api, 'POST', 403);
    for (const [p, name] of [
      [student, 'student'],
      [coach, 'coach'],
    ]) {
      await p.reload();
      await p.locator('.assignments .body').waitFor();
      const w = await work(p);
      assert(w.complete && w.score === 100 && w.attempts === 2);
      await p.getByText(title, { exact: true }).first().waitFor({ state: 'attached' });
      await shot(p, name);
    }
    console.log('PASS, scores 50 and 100, duplicate rejected');
    async function extra(label, prior, late, timeout) {
      const name = title + ' ' + label;
      const result = await send(coach, {
        ...draft,
        title: name,
        prior,
        late,
        due: Date.now() + timeout,
        revision: (await state(coach)).revision,
      });
      const task = result.tasks.find((t) => t.title === name);
      await send(coach, {
        action: 'publish',
        id: task.id,
        revision: result.revision,
      });
      await send(student, { action: 'start', version: 0, id: task.id });
      const get = async () => (await state(student)).tasks.find((t) => t.id === task.id).work[0];
      assert.deepEqual((await get()).passed, prior ? labs : []);
      return {
        get,
        submit: { action: 'submit', id: task.id, version: 1 },
        due: task.due,
      };
    }
    const fresh = await extra('Fresh only', false, false, 3600000);
    const closed = await extra('Closed deadline', true, false, 3500);
    const late = await extra('Late allowed', true, true, 3500);
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, late.due - Date.now() + 100)));
    assert((await closed.get()).overdue);
    await send(student, closed.submit, api, 'POST', 403);
    assert.equal((await closed.get()).attempts, 0);
    assert((await late.get()).overdue);
    await send(student, late.submit);
    assert.equal((await late.get()).score, 100);
    const again = await send(student, undefined, origin + '/api/labs/LINUX-001/start');
    const endpoint = origin + '/api/sessions/' + again.session.sessionId;
    try {
      assert.equal(again.session.sandboxKind, 'container');
      await shell(student, again.terminal.token, 'mkdir -p ~/project && touch ~/project/config.txt');
      const partial = await send(student, undefined, endpoint + '/check');
      assert(!partial.passed && partial.checks.some((c) => c.status === 'pass'));
      assert.deepEqual((await fresh.get()).passed, []);
      await shell(
        student,
        (await send(student, undefined, endpoint + '/terminal')).terminal.token,
        'mkdir -p ~/project/archive && touch ~/project/app.log && mv ~/project/app.log ~/project/archive/',
      );
      assert((await send(student, undefined, endpoint + '/check')).passed);
      assert.deepEqual((await fresh.get()).passed, ['LINUX-001']);
      assert.deepEqual((await work(coach)).passed, labs);
      assert.equal((await work(coach)).score, 100);
    } finally {
      await send(student, undefined, endpoint, 'DELETE');
    }
    console.log('PASS, prior credit, expired, late, incomplete, repeated success and retained grade');
    await coach.reload();
    await coach.locator('.assignments .body').waitFor();
    await shot(coach, 'deadlines');
    if (process.argv.includes('--review')) {
      for (const p of [student, other, peer]) await p.close();
      await coach.bringToFront();
      await coach.waitForEvent('close', { timeout: 0 });
    }
  } finally {
    await browser.close();
  }

// Exercise only disposable local containers. Never accept shell input from reports.
async function verifyTracks() {
  const coach = await login('coach-two'),
    student = await login('student-two');
  const work = async (p, id) => (await state(p)).tasks.find((t) => t.id === id).work[0];
  for (const lab of ['LINUX-001', 'NET-002', 'TF-001', 'DOCKER-001']) {
    const book = await state(coach);
    const auto = lab === 'LINUX-001';
    assert.equal(book.labs.find((l) => l.id === lab).auto, auto);
    const draft = {
      action: 'save',
      title: lab + ' audit ' + Date.now(),
      instructions: 'Run the laboratory and submit.',
      labs: [lab],
      mode: 'Automatic',
      pass: 80,
      limit: 0,
      students: [book.students.find((x) => x.name === 'E2E student-two').id],
      groups: [],
      due: Date.now() + 3600000,
      opens: 0,
      revision: book.revision,
    };
    if (!auto) {
      const denied = await coach.request.post(api, { headers: { Origin: origin }, data: draft });
      assert.equal(denied.status(), 400);
      assert.match((await denied.json()).error.message, /review-only/);
      draft.mode = 'Hybrid';
    }
    const saved = await send(coach, draft);
    const id = saved.tasks.find((t) => t.title === draft.title).id;
    await send(coach, { action: 'publish', revision: saved.revision, id });
    await send(student, { action: 'start', version: 0, id });
    const before = await work(student, id);
    assert.deepEqual(before.passed, []);
    if (lab === 'DOCKER-001') {
      assert.deepEqual(before.links, []);
      await send(student, { action: 'submit', id, version: 1 });
      const result = await work(coach, id);
      assert(result.pending && !result.complete && result.score === 0);
      console.log(lab, 'provider disabled, review required, zero unverified credit');
      continue;
    }
    assert.deepEqual(before.links, [lab]);
    const start = await send(student, undefined, origin + '/api/labs/' + lab + '/start');
    const path = origin + '/api/sessions/' + start.session.sessionId;
    try {
      assert.equal(start.session.sandboxKind, 'container');
      assert.equal(start.session.provider, lab === 'TF-001' ? 'terraform' : 'linux');
      const check = () => send(student, undefined, path + '/check');
      const initial = await check();
      assert(!initial.passed);
      assert.deepEqual((await work(coach, id)).passed, []);
      const command =
        lab === 'LINUX-001'
          ? 'mkdir -p project/archive && touch project/app.log project/config.txt && mv project/app.log project/archive/'
          : lab === 'NET-002'
            ? networkExercise()
            : "cd ~/terraform && printf '%s\\n' 'resource \"local_file\" \"manifest\" {' ' filename = \"build/manifest.txt\"' ' content = \"ledger-api\"' '}' 'output \"manifest_path\" { value = local_file.manifest.filename }' >main.tf && terraform init -input=false && terraform plan -input=false -out=local.plan && terraform apply -input=false local.plan && terraform output";
      await shell(student, start.terminal.token, command);
      const final = await check();
      console.log(
        lab,
        initial.summary,
        final.summary,
        final.checks.filter((c) => c.status === 'pass').length,
        '/',
        final.checks.length,
      );
      assert(final.passed && final.attempt);
      assert.deepEqual((await work(coach, id)).passed, [lab]);
    } finally {
      await send(student, undefined, path, 'DELETE');
    }
    await send(student, { action: 'submit', id, version: 1 });
    for (const p of [coach, student]) {
      const result = await work(p, id);
      assert.equal(result.score, 100);
      assert.equal(result.complete, auto);
      assert.equal(result.pending, !auto);
    }
    console.log(lab, draft.mode, '100', auto ? 'completed' : 'pending');
  }
  await student.reload();
  await student
    .getByRole('heading', { name: /DOCKER-001 audit/ })
    .last()
    .waitFor();
  await shot(student, 'tracks');
  await coach.reload();
  const download = coach.waitForEvent('download');
  await coach.getByRole('button', { name: 'Export filtered CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  for (const lab of ['TF-001', 'NET-002']) {
    assert(csv.split('\r\n').some((row) => row.includes(lab + ' audit') && row.endsWith('"","100","1"')));
  }
  console.log('Hybrid submissions exported separately from recorded scores');
}

function networkExercise() {
  const rules = [];
  for (const [label, base, prefix] of [
    ['a', '10.20.16.0', 20],
    ['b', '10.20.5.128', 26],
    ['c', '172.16.8.0', 22],
    ['d', '192.168.100.64', 28],
  ]) {
    const n = base.split('.').reduce((x, v) => x * 256 + Number(v), 0);
    const ip = (x) => [24, 16, 8, 0].map((b) => (x >>> b) & 255).join('.');
    const end = n + 2 ** (32 - prefix) - 1;
    for (const [key, v] of Object.entries({
      network: base,
      broadcast: ip(end),
      first_usable: ip(n + 1),
      last_usable: ip(end - 1),
      usable_count: end - n - 1,
    }))
      rules.push('s|' + label + '_' + key + ' = *$|' + label + '_' + key + ' = ' + v + '|');
  }
  for (const [i, k] of ['prod', 'staging', 'dev'].entries())
    rules.push('s|' + k + ' = *$|' + k + ' = 10.20.' + i * 16 + '.0/20|');
  const types = ['private', 'public', 'private', 'loopback', 'link-local', 'public'];
  return (
    "cd ~/subnets && sed -i '" +
    rules.map((r, i) => (i && i % 5 === 0 ? "' plan.txt &&\rsed -i '" : i ? ';' : '') + r).join('') +
    "' plan.txt && sed -i '" +
    types.map((v, i) => 5 + i + 's/= *$/= ' + v + '/').join(';') +
    "' classify.txt && cat /proc/net/fib_trie >kernel.txt && echo loopback_addresses = $((1<<24)) >>kernel.txt"
  );
}
