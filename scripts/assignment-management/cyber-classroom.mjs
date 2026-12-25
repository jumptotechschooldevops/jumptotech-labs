// Instructor-only QA. Worksheet fixtures come from the immutable lab commit.
// They verify plumbing, never independent learner reasoning. No host shell execution.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
const rev = 'fb44870a218f9d09b30d67624773ee87e52ac796';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const files = git('ls-tree', '-r', '--name-only', rev, 'labs/cybersecurity')
  .split('\n')
  .filter((f) => f.endsWith('/lab.yaml'))
  .sort();
const defs = files.map((f) => parse(git('show', rev + ':' + f)));
assert.equal(defs.length, 40);
// Parse data literals only, never run external scripts on the host.
const cases = new Map(
  [
    ...git('show', rev + ':services/verifier/test/cybersecurity.test.ts').matchAll(
      /\['(0[234]\d)', \[([\d, ]+)\], '([A-Za-z0-9_= .-]+)'\]/g,
    ),
  ].map(([, number, lines, report]) => [
    'CYB-' + number,
    { lines: lines.split(', ').map(Number), report: report.split(' ') },
  ]),
);
assert.equal(cases.size, 20);
function fixture(lab) {
  const entry = cases.get(lab.id);
  if (entry) {
    assert(entry.lines.every((n) => Number.isInteger(n) && n > 0));
    assert(entry.report.every((r) => /^[A-Z_]+=[A-Za-z0-9_.-]+$/.test(r)));
    return (
      "cd ~/case && sed -n '" +
      entry.lines.map((n) => n + 'p').join(';') +
      "' events.txt >selection.txt && printf '%s\\n' " +
      entry.report.join(' ') +
      ' >report.txt'
    );
  }
  const steps = {
    'CYB-001':
      'cd /opt/finance-app && sudo chmod 600 release-notes.txt config/app.env && sudo chmod 750 scripts/backup.sh',
    'CYB-004':
      'cd /srv/webapp && f=$(find . -type f -perm -0002 -print -quit) && test -n "$f" && printf \'SENSITIVE_FILE=%s\\nORIGINAL_MODE=%s\\n\' "\${f#./}" "$(stat -c %a "$f")" >~/analysis/permission-audit.txt && sudo chmod 640 "$f"',
    'CYB-005': 'sudo usermod -L -s /usr/sbin/nologin sync-agent',
    'CYB-007':
      "sudo sed -i -E 's/^(PermitRootLogin|PasswordAuthentication|X11Forwarding|PermitEmptyPasswords) yes/\\1 no/' /etc/ssh/sshd_config",
    'CYB-008': "sudo pkill -f '[/]tmp/.hidden/xmrig'",
    'CYB-009':
      "echo 'webapp ALL=(ALL) NOPASSWD: /usr/bin/systemctl restart webapp.service' | sudo tee /opt/audit/sudoers.d/webapp >/dev/null",
    'CYB-010':
      "sudo sed -i '/attacker-persistence/d' /opt/audit/ssh/authorized_keys && sudo mv /opt/audit/jumptotech-backdoor /tmp/disabled-cron",
    'CYB-012':
      "printf '%s\\n' 'ALLOW tcp 443' 'ALLOW tcp 5432' 'ALLOW udp 53' 'DENY all all' | sudo tee /etc/jumptotech/firewall-rules.txt >/dev/null",
    'CYB-014':
      "printf '%s\\n' guest.isolated=true staff.isolated=false finance.isolated=false | sudo tee /etc/jumptotech/network-zones.conf >/dev/null",
    'CYB-018': 'mkdir -p ~/quarantine && mv ~/inbox/reported-email.txt ~/quarantine/',
    'CYB-020':
      "sudo pkill -f '[/]tmp/.svc/collector' && printf '%s\\n' 'ALLOW tcp 443' 'ALLOW tcp 22' 'ALLOW udp 53' 'DENY tcp 203.0.113.212' 'DENY all all' | sudo tee /etc/jumptotech/firewall-rules.txt >/dev/null",
  };
  if (lab.id === 'CYB-004' || lab.id === 'CYB-014') return steps[lab.id];
  const rows = lab.requirements.filter((r) => r.type === 'file_key_value');
  const commands = [steps[lab.id]].filter(Boolean);
  if (rows.length) {
    const dest = rows[0].path;
    assert(/^\/home\/student\/(analysis|findings)\/[a-z0-9-]+\.txt$/.test(dest));
    const values = rows.map((r) => {
      assert.equal(r.path, dest);
      assert(/^[A-Za-z0-9_]+$/.test(r.key) && /^[a-zA-Z0-9.,:/_ -]+$/.test(r.equals));
      return "'" + r.key + '=' + r.equals + "'";
    });
    commands.push("printf '%s\\n' " + values.join(' ') + ' >' + dest);
  }
  assert(commands.length);
  return commands.join(' && ');
}
export async function classroom({ login, api, origin, state, send, shell, shot }) {
  const coach = await login('coach'),
    student = await login('student-one'),
    other = await login('student-two'),
    peer = await login('coach-two');
  const book = await state(coach);
  const ids = defs.map((l) => l.id);
  const catalog = book.labs.filter((x) => x.track === 'cybersecurity');
  assert.deepEqual(catalog.map((l) => l.id).sort(), ids);
  const auto = ['CYB-004', 'CYB-012'];
  assert.deepEqual(
    catalog
      .filter((l) => l.auto)
      .map((l) => l.id)
      .sort(),
    auto,
  );
  const learners = ['student-one', 'student-two'].map(
    (n) => book.students.find((s) => s.name === 'E2E ' + n).id,
  );
  await coach.getByRole('button', { name: 'Assignments', exact: true }).click();
  await coach.getByText('Cybersecurity classroom templates', { exact: true }).click();
  assert.equal(await coach.getByText('Draft · unavailable', { exact: true }).count(), 0);
  assert.equal(await coach.getByRole('button', { name: /^Use plan/ }).count(), 10);
  await shot(coach, 'plans');
  await coach.getByRole('button', { name: 'Use plan · Cybersecurity Fundamentals' }).click();
  assert.deepEqual(
    await coach.locator('input[name=Labs]:checked').evaluateAll((nodes) => nodes.map((n) => n.value).sort()),
    ids.slice(0, 5),
  );
  assert.equal(await coach.getByRole('combobox', { name: 'Grading', exact: true }).inputValue(), 'Hybrid');
  const resume=process.argv.includes('--resume');
  const last=book.groups.at(-1);
  const name=resume?last?.name:'SOC '+Date.now();
  assert(/^SOC [0-9]{13}$/.test(name));
  const save = async (fields) => send(coach, { revision: (await state(coach)).revision, ...fields });
  const group = resume ? last.id : (await save({ action: 'group', members: learners, name })).groups.at(-1).id;
  async function assign(title, labs, mode, grouped = false, prior = false, duration = 3600000) {
    if(resume && ['Controls','Investigation'].includes(title)){
      const existing=book.tasks.find(t=>t.title===name+' '+title);
      assert.deepEqual(existing.labs,labs);
      assert.equal(existing.mode,mode);
      assert(existing.published && !existing.archived);
      return existing.id;
    }
    const result = await save({
      action: 'save',
      title: name + ' ' + title,
      instructions: 'Check the evidence and explain your decision.',
      mode,
      pass: 100,
      labs,
      groups: grouped ? [group] : [],
      students: grouped ? [] : [learners[0]],
      limit: 0,
      due: Date.now() + duration,
      opens: 0,
      prior,
    });
    const id = result.tasks.at(-1).id;
    await save({ action: 'publish', id });
    await send(student, { action: 'start', id, version: 0 });
    return id;
  }
  const task = async (p, id) => (await state(p)).tasks.find((t) => t.id === id);
  const work = async (p, id) => (await task(p, id)).work.find((w) => w.student === learners[0]);
  const id = await assign('Controls', auto, 'Automatic', true);
  assert.equal((await task(other, id)).work.length, 1);
  assert.equal(await task(peer, id), undefined);
  const refused = await coach.request.post(api, {
    headers: { Origin: origin },
    data: {
      action: 'save',
      mode: 'Automatic',
      title: 'Untrusted',
      labs: ['CYB-003'],
      revision: (await state(coach)).revision,
    },
  });
  assert.equal(refused.status(), 400);
  assert.match((await refused.json()).error.message, /review-only/);
  const hybrid = await assign(
    'Investigation',
    ids.filter((l) => !auto.includes(l)),
    'Hybrid',
  );
  assert.equal(await task(other, hybrid), undefined);
  await send(other, { action: 'start', id: hybrid, version: 0 }, api, 'POST', 403);
  // 40 checks per minute. Wait for a fresh window before the 41st check.
  let firstCheck;
  if(resume){
    const sessions=(await (await student.request.get(origin+'/api/sessions')).json()).data.sessions;
    for(const {session} of sessions){
      assert(ids.includes(session.labId) && session.sessionId===process.env.INTERRUPTED_QA_SESSION);
      await send(student,undefined,origin+'/api/sessions/'+session.sessionId,'DELETE');
    }
  }
  const failures = [];
  for (const lab of [...defs].sort((a, b) => Number(auto.includes(b.id)) - Number(auto.includes(a.id)))) {
    if (['CYB-020', 'CYB-039'].includes(lab.id) && firstCheck) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, firstCheck + 62000 - Date.now())));
      firstCheck = undefined;
    }
    const target = auto.includes(lab.id) ? id : hybrid;
    if(resume && (await work(student,target)).passed.includes(lab.id)){
      assert((await work(coach,target)).passed.includes(lab.id));
      console.log('Recovered verified progress',lab.id);
      continue;
    }
    try {
      const command = fixture(lab);
      const start = await send(student, undefined, origin + '/api/labs/' + lab.id + '/start');
      const endpoint = origin + '/api/sessions/' + start.session.sessionId;
      try {
        assert.equal(start.session.sandboxKind, 'container');
        assert.equal(start.session.provider, 'linux');
        const check = () => send(student, undefined, endpoint + '/check');
        assert.equal((await check()).passed, false);
        firstCheck ??= Date.now();
        assert(!(await work(coach, target)).passed.includes(lab.id));
        let token = start.terminal.token;
        if (lab.id === 'CYB-012') {
          await shell(
            student,
            token,
            "printf '%s\\n' 'DENY all all' 'ALLOW tcp 443' 'ALLOW tcp 5432' 'ALLOW udp 53' | sudo tee /etc/jumptotech/firewall-rules.txt >/dev/null",
          );
          assert.equal((await check()).passed, false);
          token = (await send(student, undefined, endpoint + '/terminal')).terminal.token;
        }
        await shell(student, token, command);
        const result = await check();
        console.log(
          lab.id,
          result.summary,
          result.checks.filter((c) => c.status === 'pass').length,
          '/',
          result.checks.length,
        );
        assert(result.passed && result.attempt);
        assert((await work(student, target)).passed.includes(lab.id));
        assert((await work(coach, target)).passed.includes(lab.id));
      } finally {
        await send(student, undefined, endpoint, 'DELETE');
      }
    } catch (e) {
      if (student.isClosed()) throw e;
      console.log(lab.id, 'QA error', e.message.slice(0, 140));
      failures.push(lab.id);
    }
  }
  assert.deepEqual(failures, []);
  await send(student, { id, action: 'submit', version: 1 });
  const final = await work(coach, id);
  assert(final.complete && final.score === 100);
  assert.equal((await task(other, id)).work[0].passed.length, 0);
  await send(student, { id: hybrid, action: 'submit', version: 1 });
  const graded = await work(coach, hybrid);
  assert(graded.pending && !graded.complete && graded.score === 100);
  await send(coach, {
    id: hybrid,
    student: learners[0],
    version: 2,
    action: 'feedback',
    text: 'Explain the risk and cite your evidence.',
  });
  assert.equal((await work(student, hybrid)).history.at(-1).kind, 'feedback');
  const prior = await assign('Earlier passes', auto, 'Automatic', false, true);
  assert.deepEqual((await work(student, prior)).passed, auto);
  const fresh = await assign('Fresh only', auto, 'Automatic', false, false, 2200);
  assert.deepEqual((await work(student, fresh)).passed, []);
  await new Promise((resolve) => setTimeout(resolve, 2400));
  assert((await work(student, fresh)).overdue);
  await send(student, { action: 'submit', id: fresh, version: 1 }, api, 'POST', 403);
  await student.reload();
  await student.getByText(name + ' Controls', { exact: true }).waitFor();
  await shot(student, 'learner');
  await coach.reload();
  await coach.locator('.assignments .body').waitFor();
  await coach.getByText('Group progress and weekly activity', { exact: true }).click();
  await coach.getByLabel('Group filter').selectOption(name);
  await coach.getByText(name + ' · 1/2 completed · 50%', { exact: true }).waitFor();
  await coach.getByText(/Students 1 · Submissions 1/).waitFor();
  const download = coach.waitForEvent('download');
  await coach.getByRole('button', { name: 'Export filtered CSV' }).click();
  const csv = await (await import('node:fs/promises')).readFile(await (await download).path(), 'utf8');
  assert.equal(csv.split('\r\n').length, 3);
  assert(!csv.includes('Investigation'));
  await shot(coach, 'coach');
  if (process.argv.includes('--review')) {
    for (const p of [student, other, peer]) await p.close();
    await coach.bringToFront();
    console.log('Instructor dashboard open');
  }
  console.log('PASS auto, hybrid, prior, fresh, group and individual, isolation, feedback, deadline');
  if (process.argv.includes('--review')) await coach.waitForEvent('close', { timeout: 0 });
}
