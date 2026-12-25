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
  ['021', [3], 'USER=mia HOST=ws4 MINUTES=3'],
  ['022', [1, 4], 'USER=nora HOST=ws1 SESSION=38'],
  ['023', [3, 4], 'RIGHT=read DENIED=write GROUP=temps'],
  ['024', [1, 3], 'HOST=portal GAP=3 COUNT=2'],
  ['025', [1], 'HOST=ws7 CONTROL=L OUTCOME=failure'],
  ['026', [1, 2, 4, 5], 'FIRST=ops GRANTOR=owners EDGES=3'],
  ['027', [4], 'ACTOR=kim TARGET=leo GROUP=admins'],
  ['028', [1, 5], 'OLDEST=neo DAYS=101 COUNT=2'],
  ['029', [2, 3], 'ROLE=reviewer REMOVE=close RETAIN=2'],
  ['030', [2, 6], 'USER=tom EXCEPTION=E8 EXPIRES=2026-05-02'],
  ['031', [1, 2], 'SOURCE=dns MISSING=18 DELAYED=auth'],
  ['032', [2, 4], 'FIRST=sol LAST=mia COUNT=2'],
  ['033', [1, 4, 6], 'USER=ava HITS=3 GROUPS=1'],
  ['034', [1, 3, 5], 'HOST=ws2 PAIRS=2 USERS=2'],
  ['035', [1, 3, 5], 'USER=lia HOST=fin2 MINUTES=4'],
  ['036', [3, 5], 'HOST_MISMATCH=B3 LATE=B5 COVERED=2'],
  ['037', [1, 3, 4, 6], 'FIRST=fin1 TEAM=payments COUNT=2'],
  ['038', [2, 4], 'EXPECTED=li RECORDED=ana EVENT=E4'],
  ['039', [1, 2, 3, 5], 'PLAN=B DESTINATION=db2 ISOLATE=db1'],
  ['040', [4, 5, 6], 'RELEASE=api2 HOLD=api1 WAIT=5'],
];

it.each(cases)('CYB-%s requires both evidence and accurate findings', async (id, rows, answers) => {
  const lab = await load(id);
  const seed = readFileSync(root + lab.slug + '/setup/seed.sh', 'utf8');
  const records = seed.split("<<'DATA'\n")[1]!.split('\nDATA')[0]!.split('\n');
  const selection = rows.map(row => records[row - 1]).join('\n');
  const report = answers.split(' ').join('\n');

  async function grade(extract: string, findings: string) {
    const sandbox = new FakeSandbox({ files: {
      '/home/student/case/selection.txt': { type: 'file', content: extract },
      '/home/student/case/report.txt': { type: 'file', content: findings },
    } });
    return (await verifyLab({ lab, sandbox, namespace: 'jtt-lab-000000000001' })).passed;
  }

  expect(await grade(selection + '\n', report)).toBe(true);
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
      if (r.type === 'file_mode') sandbox.put(r.path, { mode: r.mode });
      if (r.type === 'file_key_value' || r.type === 'file_contains') {
        const lines = byPath.get(r.path) ?? [];
        if (r.type === 'file_contains') lines.push(...r.contains);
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
    const [file, lines] = [...byPath][0]!;
    sandbox.put(file, { content: lines.slice(1).join('\n') });
    expect(await grade()).toBe(false);
    sandbox.put(file, { content: ['incorrect', ...lines.slice(1)].join('\n') });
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
