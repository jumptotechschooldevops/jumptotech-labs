import { readdirSync } from 'node:fs';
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
  const sandbox = new FakeSandbox({files: {
    '/etc/jumptotech/firewall-rules.txt': {type: 'file', content},
  }});
  expect((await verifyLab({lab, sandbox, namespace: 'jtt-lab-000000000001'})).passed).toBe(passed);
});
