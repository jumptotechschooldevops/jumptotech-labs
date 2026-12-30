import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { loadLabDefinition } from '@jumptotech/lab-orchestrator';
import { verifyLab } from '../src/index.js';
import { FakeSandbox } from './sandbox-fake.js';

const root = fileURLToPath(new URL('../../../labs/cybersecurity/', import.meta.url));
function load(id: string) {
  const dir = readdirSync(root).find(name => name.startsWith('cyb-' + id + '-'));
  return loadLabDefinition(root + dir + '/lab.yaml');
}

const allow = 'ALLOW tcp 443\nALLOW tcp 5432\nALLOW udp 53';
const deny = 'DENY all all';
it.each([
  [allow + '\n' + deny, true],
  ['# policy\nALLOW udp 53\nALLOW tcp 443\nALLOW tcp 5432\n' + deny, true],
  [deny + '\n' + allow, false],
  ['ALLOW tcp 443\n' + deny + '\nALLOW tcp 5432\nALLOW udp 53', false],
  [allow + '\n' + deny + '\nALLOW tcp 22', false],
  ['ALLOW tcp 443\n' + allow + '\n' + deny, false],
  ['#' + allow + '\n' + deny, false],
  [allow + '\nDENY all alligator', false],
  [allow, false],
] as const)('CYB-012 policy %s', async (content, passed) => {
  const lab = await load('012');
  const sandbox = new FakeSandbox({ files: {
    '/etc/jumptotech/firewall-rules.txt': { type: 'file', content },
  } });
  expect((await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed).toBe(passed);
});

// Independent row numbers and reports, never derived from grading requirements.
const cases: Array<[string, number[], string]> = [
  ['021', [1, 3], 'USER=mia HOST=ws4 MINUTES=3 SUCCESS_ID=W3 TRANSFER=R1,R3,7'],
  ['022', [1, 4], 'USER=nora HOST=ws1 SESSION=38 TRANSFER=B2,oli'],
  ['023', [1, 2, 3, 4], 'RIGHT=read DENIED=write GROUP=temps TRANSFER=edit,M4'],
  ['024', [1, 3], 'HOST=portal GAP=3 COUNT=2 TRANSFER=B,5'],
  ['025', [1], 'HOST=ws7 CONTROL=L OUTCOME=failure TRANSFER=F2,reception'],
  ['026', [1, 2, 4, 5], 'FIRST=ops GRANTOR=owners EDGES=3 TRANSFER=2,g2'],
  ['027', [4], 'ACTOR=kim TARGET=leo GROUP=admins TRANSFER=D7,expired'],
  ['028', [1, 5], 'OLDEST=neo DAYS=101 COUNT=2 TRANSFER=l,91'],
  ['029', [2, 3], 'ROLE=reviewer REMOVE=close RETAIN=2 TRANSFER=Y,2'],
  ['030', [2, 6], 'USER=tom EXCEPTION=E8 EXPIRES=2026-05-02 TRANSFER=B,A'],
  ['031', [1, 2], 'SOURCE=dns MISSING=18 DELAYED=auth TRANSFER=16,late,provisional'],
  ['032', [2, 4], 'FIRST=sol LAST=mia COUNT=2 TRANSFER=pax,tim'],
  ['033', [1, 4, 6], 'USER=ava HITS=3 GROUPS=1 TRANSFER=2,3'],
  ['034', [1, 3, 5], 'HOST=ws2 PAIRS=2 USERS=1 TRANSFER=3,2'],
  ['035', [1, 3, 5], 'USER=lia HOST=fin2 MINUTES=4 TRANSFER=p,2'],
  ['036', [3, 5], 'HOST_MISMATCH=B3 LATE=B5 COVERED=2 TRANSFER=J1,J2'],
  ['037', [1, 3, 4, 6], 'FIRST=fin1 TEAM=payments COUNT=2 TRANSFER=E2,E1'],
  ['038', [2, 4], 'EXPECTED=li RECORDED=ana EVENT=E4 TRANSFER=A,no'],
  ['039', [1, 2, 3, 5], 'PLAN=B DESTINATION=db2 ISOLATE=db1 TRANSFER=stop,service'],
  ['040', [1, 2, 3, 4, 5, 6], 'RELEASE=api2 HOLD=api1 WAIT=5 OWNER=ops NEXT=recheck AT=12:05 TRANSFER=app8,app7,9,11:49'],
  ['041', [1, 3, 6], 'USER=nia GRANT=payroll-read OVERDUE=5 TRANSFER=retain'],
  ['042', [2, 4], 'USER=sue REMOVE=expense.approve KEEP=expense.submit TRANSFER=z'],
  ['043', [1, 4, 6], 'DEVICE=d8 SESSION=s41 MINUTES=4 TRANSFER=8'],
  ['044', [1, 4, 6], 'IDENTITY=svc-post JOBS=2 OVERDUE=32 TRANSFER=svc-b'],
  ['045', [1, 2, 4, 7], 'SESSION=r8 EVENT=A2 MINUTES=7 TRANSFER=h,5'],
  ['046', [2, 5], 'USER=ben SESSION=ops8 BUCKET=maps TRANSFER=ray,B4'],
  ['047', [2, 5], 'BUCKET=delta BYTES=620 EVENT=R2 TRANSFER=7'],
  ['048', [1, 3, 5], 'REMOVE=R3 GROUP=g2 KEEP=R1 TRANSFER=Y'],
  ['049', [1, 2, 3, 7], 'RESOURCE=payroll RULE=P1 SCOPE=write:staging TRANSFER=it'],
  ['050', [2, 5, 7, 8], 'ACTOR=dev REQUEST=q2 BYTES=1000 TRANSFER=r3,30'],
  ['051', [3, 7, 8], 'SERVICE=billing MINUTES=10 P2_COUNT=1 TRANSFER=P2,P1'],
  ['052', [3, 5, 7], 'CAMPAIGN=bill DELIVERED=2 PRIORITY=ivy TRANSFER=2,1'],
  ['053', [4, 5, 7], 'HOST=w2 PARENT=editor EVENT=F2 TRANSFER=b,3'],
  ['054', [2, 3, 4, 6], 'ORDER=E1,A1,E2,N1 FIRST=14:02 SPAN=7 TRANSFER=11:56'],
  ['055', [2, 3, 5, 6], 'TEAM=privacy FALLBACK=16:12 DEADLINE=16:20 TRANSFER=12:00,12:07'],
  ['056', [1, 2, 4], 'FEED=payroll MISSING=60 AGE=21 TRANSFER=3,hold'],
  ['057', [1, 2, 6], 'UNIQUE=3 RAW=4 REPEATED=b TRANSFER=3,2'],
  ['058', [2, 3, 5], 'ACCOUNT=tao SESSION=t2 ALTERNATIVE=m1 TRANSFER=v2,jo'],
  ['059', [4, 6, 7], 'ASSET=elm RECEIPT=T2 MINUTES=6 TRANSFER=13,reopen'],
];

it.each(cases)('CYB-%s requires both evidence and accurate findings', async (id, rows, answers) => {
  const lab = await load(id);
  const seed = readFileSync(root + lab.slug + '/setup/seed.sh', 'utf8');
  const folder = Number(id) > 40 ? 'desk' : 'case';
  const reportName = folder === 'desk' ? 'decision' : 'report';
  const records = seed.split("<<'DATA'\n")[1]!.split('\nDATA')[0]!.split('\n');
  const selection = rows.map(row => records[row - 1]).join('\n');
  const report = answers.split(' ').join('\n');

  async function grade(extract: string, findings: string, corrupt = '') {
    const sandbox = new FakeSandbox({ files: {
      [`/home/student/${folder}/selection.txt`]: { type: 'file', content: extract },
      [`/home/student/${folder}/${reportName}.txt`]: { type: 'file', content: findings },
    } });
    for (const r of lab.requirements) {
      if (r.type === 'file_content' && r.comparison === 'verbatim') {
        const data = seed.split(r.path.split('/').at(-1)! + " <<'DATA'\n")[1]!.split('\nDATA')[0]!;
        sandbox.put(r.path, { content: data + (corrupt === r.path ? 'x' : '') + '\n' });
      }
    }
    return (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed;
  }

  for (const r of lab.requirements) {
    if (r.type === 'file_content' && r.comparison === 'verbatim') {
      expect(await grade(selection, report, r.path)).toBe(false);
    }
  }
  expect(await grade(selection + '\n', report)).toBe(true);
  expect(await grade(selection.replaceAll('\n', '\r\n') + '\r\n', report)).toBe(true);
  expect(await grade(selection, report + '\n' + report.split('=')[0]!.toLowerCase() + '=wrong')).toBe(false);
  expect(await grade(selection, report + '\nOTHER=wrong')).toBe(false);
  expect(await grade(selection.slice(1), report)).toBe(false);
  expect(await grade(selection.split('\n').slice(1).join('\n'), report)).toBe(false);
  expect(await grade('', report)).toBe(false);
  if (rows.length > 1) {
    expect(await grade(selection.split('\n').reverse().join('\n'), report)).toBe(false);
  }
  expect(await grade(records.join('\n'), report)).toBe(false);
  expect(await grade(selection, report + '\n' + report)).toBe(false);
  const fields = report.split('\n');
  for (const field of fields) {
    expect(await grade(selection, report.replace(field, ''))).toBe(false);
    expect(await grade(selection, report.replace(field, field + '_wrong'))).toBe(false);
  }
});

// Mutation checks complement the live sessions. Build the smallest passing
// state, then omit one answer and separately submit a plausible wrong state.
it.each(Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(3, '0')))(
  'CYB-%s rejects missing and incorrect work',
  async id => {
    const lab = await load(id);
    const sandbox = new FakeSandbox({
      commands: {
        'getent passwd sync-agent': { stdout: 'sync-agent:x:0:0::/home/sync-agent:/usr/sbin/nologin\n' },
        'test -f /opt/audit/sudoers.d/webapp': { exitCode: 0 },
      },
    });
    const byPath = new Map<string, string[]>();
    for (const r of lab.requirements) {
      if (r.type === 'file_content') {
        const mode = lab.requirements.find(a => a.type === 'file_mode' && a.path === r.path);
        sandbox.put(r.path, { content: r.equals, mode: mode?.type === 'file_mode' ? mode.mode : '644' });
      }
      if ((r.type === 'process_not_running' || r.type === 'path_absent') && r.baseline) {
        const target = r.type === 'path_absent' ? r.path : r.pattern;
        sandbox.put(r.baseline, { owner: 'root', content: 'observed ' + target + '\n' });
      }
      if (r.type === 'file_key_value' || r.type === 'file_contains') {
        const lines = byPath.get(r.path) ?? [];
        if (r.type === 'file_contains') {
          const active = [...r.contains];
          if (r.teaching_policy === 'outbound') active.unshift(...active.splice(3, 1));
          lines.push(...active);
        }
        else lines.push(r.key + r.separator + r.equals);
        byPath.set(r.path, lines);
      }
    }
    for (const [file, lines] of byPath) sandbox.put(file, { content: lines.join('\n') });
    const grade = async () => {
      const result = await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' });
      expect(result.checks.some(c => c.status === 'skipped')).toBe(false);
      return result.passed;
    };
    expect(await grade()).toBe(true);
    for (const [path, rows] of byPath) {
      for (let i = 0; i < rows.length; i++) {
        sandbox.put(path, { content: rows.filter((_, index) => index !== i).join('\n') });
        expect(await grade()).toBe(false);
        sandbox.put(path, { content: rows.map((row, index) => index === i ? row + '_wrong' : row).join('\n') });
        expect(await grade()).toBe(false);
      }
      sandbox.put(path, { content: rows.join('\n') });
    }
    for (const r of lab.requirements) {
      if (r.type !== 'file_content') continue;
      sandbox.put(r.path, { content: r.equals?.slice(1) });
      expect(await grade()).toBe(false);
      sandbox.remove(r.path);
      expect(await grade()).toBe(false);
      const mode = lab.requirements.find(a => a.type === 'file_mode' && a.path === r.path);
      sandbox.put(r.path, { content: r.equals, mode: mode?.type === 'file_mode' ? mode.mode : '644' });
    }
    const [file, lines] = [...byPath][0]!;
    sandbox.put(file, { content: lines.slice(1).join('\n') });
    expect(await grade()).toBe(false);
    const wrong = lines[0]!.includes('=') ? lines[0]!.split('=')[0] + '=incorrect' : 'incorrect';
    sandbox.put(file, { content: [wrong, ...lines.slice(1)].join('\n') });
    expect(await grade()).toBe(false);
  },
);

it('CYB-007 rejects commented settings and competing directives', async () => {
  const lab = await load('007');
  const rule = lab.requirements[0]!;
  if (rule.type !== 'file_contains') throw Error('Expected an active policy check');
  const policy = rule.contains.join('\n');
  for (const replacement of ['#PermitRootLogin no', 'PermitRootLogin yes\nPermitRootLogin no']) {
    const sandbox = new FakeSandbox().put(rule.path, { content: policy.replace('PermitRootLogin no', replacement) });
    expect((await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed).toBe(false);
  }
});

it.each([
  ['preserves the subsystem', 'Subsystem sftp /usr/lib/openssh/sftp-server', true],
  ['accepts equivalent keyword case', 'subsystem sftp /usr/lib/openssh/sftp-server', true],
  ['rejects deleting the subsystem', '', false],
  ['rejects changing the subsystem path', 'Subsystem sftp /tmp/sftp-server', false],
] as const)('CYB-007 %s', async (_, subsystem, passed) => {
  const lab = await load('007');
  const sandbox = new FakeSandbox().put('/etc/ssh/sshd_config', { content: [
    'Port 22', 'Protocol 2', 'PermitRootLogin no', 'PasswordAuthentication no',
    'PermitEmptyPasswords no', 'X11Forwarding no', 'ChallengeResponseAuthentication no',
    'UsePAM yes', subsystem,
  ].join('\n') });
  expect((await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed).toBe(passed);
});

it('CYB-060 checks both reports, routing, transfer scope and deadlines', async () => {
  const lab = await load('060');
  const incident = [
    'ALERT=Q2', 'SEVERITY=P1', 'ACCOUNT=ren', 'HOST=pay4', 'SESSION=r4', 'REQUEST=u84',
    'BYTES=8000', 'Findings', 'L3 E3 E4 C3 C4 support the observed transfer.', 'Uncertainty', 'The person behind the session is unknown.',
  ];
  const handover = [
    'OWNER=incident-command', 'UPDATE=18:02', 'FOLLOWUP=Q3', 'ROUTINE=Q1,Q4',
    'Actions', 'Include privacy in incident escalation.', 'Pending', 'Route Q3 (L5) to the identity team for review.',
  ];
  async function grade(a: string[], b: string[], corrupt = '') {
    const sandbox = new FakeSandbox()
      .put('/home/student/desk/incident.txt', { content: a.join('\n') })
      .put('/home/student/desk/handover.txt', { content: b.join('\n') });
    for (const r of lab.requirements) {
      if (r.type === 'file_content') sandbox.put(r.path, { content: corrupt === r.path ? 'modified' : r.equals });
    }
    return (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed;
  }
  expect(await grade(incident, handover)).toBe(true);
  const change = (rows: string[], from: string, to: string) => rows.map(row => row.replace(from, to));
  expect(await grade(change(incident, 'C3 C4', 'C4, C3'), handover)).toBe(true);
  for (const id of ['L3', 'E3', 'E4', 'C3', 'C4']) {
    expect(await grade(change(incident, id, id + '0'), handover)).toBe(false);
  }
  expect(await grade([...change(incident, 'C3', ''), 'C3'], handover)).toBe(false);
  expect(await grade(incident, change(handover, 'L5', 'L4'))).toBe(false);
  expect(await grade(incident, change(handover, 'Q3 (', 'Q30 ('))).toBe(false);
  for (const r of lab.requirements) {
    if (r.type === 'file_content') expect(await grade(incident, handover, r.path)).toBe(false);
  }
  expect(await grade(['alert=Q1', ...incident], handover)).toBe(false);
  expect(await grade(incident, [...handover, 'UNKNOWN=x'])).toBe(false);
  expect(await grade(incident, [...handover.slice(0, -1), '   '])).toBe(false);
  expect(await grade([], handover)).toBe(false);
  expect(await grade(incident, [])).toBe(false);
  for (const lines of [incident, handover]) {
    const check = (edited: string[]) => lines === incident ? grade(edited, handover) : grade(incident, edited);
    for (const line of lines) {
      expect(await check(lines.filter(v => v !== line))).toBe(false);
      if (line.includes('=')) {
        expect(await check(lines.map(v => v === line ? v + '_wrong' : v))).toBe(false);
        expect(await check([...lines, line])).toBe(false);
      }
    }
  }
});

it.each(['001', '004'])('CYB-%s requires the complete regular file, custodian and mode', async id => {
  const lab = await load(id);
  const sandbox = new FakeSandbox();
  const grade = async () => (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed;
  const report = lab.requirements.filter(r => r.type === 'file_key_value');
  sandbox.put(report[0]!.path, { content: report.map(r => r.key + '=' + r.equals).join('\n') });
  const files = lab.requirements.filter(r => r.type === 'file_mode');
  const seed = readFileSync(root + lab.slug + '/setup/seed.sh', 'utf8');
  const original = (file: string) => seed.split("cat > " + file + " <<'EOF'\n")[1]!.split('\nEOF')[0]! + '\n';
  for (const r of files) sandbox.put(r.path, { mode: r.mode, content: original(r.path) });
  expect(await grade()).toBe(true);
  for (const { path, mode } of files) {
    const content = original(path);
    sandbox.remove(path);
    expect(await grade()).toBe(false);
    for (const change of [{ type: 'directory' }, { type: 'symlink' }, { content: content + 'x' },
      { content: '' }, { owner: 'other' }, { group: 'other' }, { mode: '777' }, { mode: '4' + mode } ] as const) {
      sandbox.put(path, { mode, content, ...change });
      expect(await grade()).toBe(false);
    }
    sandbox.put(path, { mode, content });
  }
});

it.each(['008', '010', '018', '020'])('CYB-%s requires initial observation before absence earns credit', async id => {
  const lab = await load(id);
  const r = lab.requirements.find(v => v.type === 'path_absent' || v.type === 'process_not_running')!;
  const target = r.type === 'path_absent' ? r.path : r.pattern;
  const state = { processes: [] as string[] };
  const sandbox = new FakeSandbox(state);
  const check = async () => (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' }))
    .checks[lab.requirements.indexOf(r)]!;
  expect(await check()).toMatchObject({ status: 'fail', detail: expect.stringContaining('Initial state') });
  sandbox.put(r.baseline!, { owner: 'root', content: 'observed ' + target + '\n' });
  if (r.type === 'path_absent') sandbox.put(target, { content: 'present' });
  else state.processes.push('  45 root ' + target);
  expect((await check()).status).toBe('fail');
  sandbox.remove(target);
  state.processes.length = 0;
  expect((await check()).status).toBe('pass');
});

it('CYB-018 rejects edited, abbreviated and copied messages', async () => {
  const lab = await load('018');
  const source = '/home/student/inbox/reported-email.txt';
  const dest = '/home/student/quarantine/reported-email.txt';
  const original = readFileSync(root + lab.slug + '/setup/seed.sh', 'utf8')
    .split("cat > " + source + " <<'EOF'\n")[1]!.split('\nEOF')[0]! + '\n';
  const sandbox = new FakeSandbox()
    .put('/opt/cyb-observed', { content: 'observed ' + source + '\n', owner: 'root' })
    .put('/home/student/analysis/phishing-analysis.txt', {
      content: 'SENDER_DOMAIN=secure-jtt-verify.example\nLINK_DESTINATION_DOMAIN=account-verify.evil-phish.example\nMAILBOXES=same',
    });
  const grade = async (content: string) => (await verifyLab({
    lab, sandbox: sandbox.put(dest, { content }), namespace: 'jtt-lab-000000000001',
  })).passed;
  expect(await grade(original)).toBe(true);
  for (const mutation of [original.split('\n\n')[0]!, original.replace('Reply-To:', 'Removed:'),
    original.slice(0, -1), 'secure-jtt-verify.example\nhttps://account-verify.evil-phish.example/login']) {
    expect(await grade(mutation)).toBe(false);
  }
  sandbox.put(source, { content: original });
  expect(await grade(original)).toBe(false);
});

it.each([
  ['007', 'Port 22\nProtocol 2\nChallengeResponseAuthentication no\nUsePAM yes\nSubsystem sftp /usr/lib/openssh/sftp-server\nPermitRootLogin=no\nPasswordAuthentication no\nX11Forwarding no\nPermitEmptyPasswords no\n# Previously PermitRootLogin yes', true],
  ['007', 'Port 22\nProtocol 2\nChallengeResponseAuthentication no\nUsePAM yes\nSubsystem sftp /usr/lib/openssh/sftp-server\nMatch User alex\nPermitRootLogin no\nPasswordAuthentication no\nX11Forwarding no\nPermitEmptyPasswords no', false],
  ['009', 'webapp ALL=(root) NOPASSWD: /usr/bin/systemctl restart webapp.service', true],
  ['009', 'webapp ALL = (root:root) NOPASSWD: /usr/bin/systemctl restart webapp.service', true],
  ['009', 'webapp ALL=(ALL) NOPASSWD: /usr/bin/systemctl restart webapp.service', false],
  ['009', 'webapp ALL=(root NOPASSWD: /usr/bin/systemctl restart webapp.service', false],
  ['009', 'webapp ALL=(root) NOPASSWD: /usr/bin/systemctl restart webapp.service\n#include /other', false],
  ['009', 'webapp ALL=(root) NOPASSWD: /usr/bin/systemctl restart *', false],
] as const)('policy %s evaluates %s', async (id, content, accepted) => {
  const lab = await load(id);
  const r = lab.requirements[0]!;
  if (r.type !== 'file_contains') throw Error('Expected policy');
  const sandbox = new FakeSandbox().put(r.path, { content });
  const result = await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' });
  expect(result.checks[0]!.status).toBe(accepted ? 'pass' : 'fail');
});

it('CYB-020 evaluates overlapping destination, service and default rules in student order', async () => {
  const lab = await load('020');
  const block = 'DENY tcp 203.0.113.212 443';
  const web = 'ALLOW tcp * 443';
  const other = ['ALLOW tcp * 22', 'ALLOW udp * 53'];
  const deny = 'DENY all * *';
  const check = async (...lines: string[]) => {
    const sandbox = new FakeSandbox().put('/etc/jumptotech/firewall-rules.txt', { content: lines.join('\n') });
    return (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).checks[1]!.status;
  };
  expect(await check(block, web, ...other, deny)).toBe('pass');
  expect(await check(...other, block, web, deny)).toBe('pass');
  expect(await check(web, ...other, block, deny)).toBe('fail');
  expect(await check(block, deny, web, ...other)).toBe('fail');
  expect(await check(block, web, ...other, 'ALLOW all * *')).toBe('fail');
  expect(await check(block.replace('443', '22'), web, ...other, deny)).toBe('fail');
});

it('014 accepts the edited seed and rejects unrecognized flags', async () => {
  const lab = await load('014');
  const seed = readFileSync(root + lab.slug + '/setup/seed.sh', 'utf8');
  const initial = seed.split("<<'EOF'\n")[1]!.split('\nEOF')[0]!;
  const corrected = initial.replace('guest.isolated=false', 'guest.isolated=true');
  for (const content of [initial, corrected, corrected + '\nGuest.isolated=false']) {
    const sandbox = new FakeSandbox().put('/etc/jumptotech/network-zones.conf', { content });
    sandbox.put('/opt/audit/segmentation-notes.txt', { content: seed.split("<<'EOF'\n")[2]!.split('\nEOF')[0] + '\n' });
    expect((await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed).toBe(content === corrected);
  }
});

it('005 rejects a shell substring or changed UID and flags the independent lock check', async () => {
  const lab = await load('005');
  expect(lab.requirements[1]!.label).toContain('unverified');
  for (const stdout of ['sync-agent:x:0:0::/usr/sbin/nologin:/bin/bash', 'sync-agent:x:0:0::/:/usr/sbin/nologin2', 'sync-agent:x:1:0::/:/usr/sbin/nologin']) {
    const sandbox = new FakeSandbox({ commands: { 'getent passwd sync-agent': { stdout } } });
    expect((await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).checks[1]!.status).toBe('fail');
  }
});
