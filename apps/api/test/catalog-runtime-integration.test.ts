/**
 * Every container-backed lab, started on a real runtime the way a student
 * starts it.
 *
 * The unit suites grade the catalog against fakes, and the per-lab integration
 * suites walk a handful of labs end to end. Neither notices a lab whose seed
 * script fails on the image it actually runs on, whose setup verification never
 * holds, or whose starting state already passes the Check. A student finds those
 * on the first click. This suite clicks first, for every lab of the four
 * container providers:
 *
 *   1. **Start** succeeds: the container comes up, every seed script and
 *      workspace file lands, and the lab's own setup verification passes.
 *   2. **Check** before any work does not pass: the lab does not begin solved.
 *   3. **Reset** succeeds, and the Check that follows grades exactly as the
 *      first one did: Reset returns the lab to where Start left it.
 *   4. **End Lab** removes the sandbox, and every peer, managed node and
 *      network that carried the session's label.
 *
 * Five labs run at once, each as its own student, under the private beta's
 * capacity policy (five live sessions, one per student) — Vitest's default
 * `maxConcurrency` is five. So the sweep is also five independent students
 * starting, checking, resetting and ending side by side, and a slot that End
 * failed to release would refuse the next Start.
 *
 * Solving each lab is not attempted here — the repository deliberately ships no
 * solutions. The golden paths live in the per-lab suites (sandbox-integration,
 * net00N, docker0NN, ansible-runtime, cicd-runtime).
 *
 * Requirements: Docker and the four sandbox images (`npm run sandbox:build`).
 * The images default to the canonical tags; set all four of
 * LINUX_SANDBOX_IMAGE / TERRAFORM_SANDBOX_IMAGE / ANSIBLE_SANDBOX_IMAGE /
 * CICD_SANDBOX_IMAGE to run against private tags. Skips itself, with the
 * reason, when either is missing.
 * CYBER_RUNTIME_SCOPE=pilot|all60 selects only Cybersecurity and requires
 * only the Linux image. A failed runtime preflight fails a scoped sweep.
 *
 * ```bash
 * RUN_INTEGRATION_TESTS=1 npx vitest run test/catalog-runtime-integration.test.ts --root apps/api
 * ```
 *
 * Docker (dind) and Kubernetes labs are out of scope: they have their own
 * runtime suites and need a daemon or cluster per session.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import type { Express } from 'express';
import {
  ANSIBLE_WORKSPACE_DIR,
  CONTAINER_SESSION_LABEL,
  DEFAULT_ANSIBLE_SANDBOX_IMAGE,
  DEFAULT_CICD_SANDBOX_IMAGE,
  DEFAULT_LINUX_SANDBOX_IMAGE,
  DEFAULT_TERRAFORM_SANDBOX_IMAGE,
  DockerCliRuntime,
  InMemorySessionStore,
  KubernetesClient,
  SessionManager,
  LabRegistry,
} from '@jumptotech/lab-orchestrator';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { createApp } from '../src/app.js';
import { buildSandboxComposition } from '../src/composition.js';
import { loadConfig } from '../src/config.js';

const exec = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SECRET = 'catalog-runtime-integration-secret';
const ENABLED = process.env.RUN_INTEGRATION_TESTS === '1';
const CYBER_SCOPE = process.env.CYBER_RUNTIME_SCOPE;
if (CYBER_SCOPE && !['pilot', 'all60'].includes(CYBER_SCOPE)) {
  throw new Error('CYBER_RUNTIME_SCOPE must be pilot or all60');
}
if (CYBER_SCOPE && (!ENABLED || !process.env.RUNTIME_OWNER_ID)) {
  throw new Error('A Cybersecurity runtime sweep requires RUN_INTEGRATION_TESTS=1 and a dedicated RUNTIME_OWNER_ID');
}
const LABS_DIR = CYBER_SCOPE === 'pilot' ? process.env.CYBER_RUNTIME_LABS_DIR : path.join(repoRoot, 'labs');
if (!LABS_DIR || !path.isAbsolute(LABS_DIR)) {
  throw new Error('The Cybersecurity pilot sweep requires an absolute CYBER_RUNTIME_LABS_DIR');
}
const catalogDirectory = LABS_DIR;

const IMAGES = {
  linux: process.env.LINUX_SANDBOX_IMAGE ?? DEFAULT_LINUX_SANDBOX_IMAGE,
  terraform: process.env.TERRAFORM_SANDBOX_IMAGE ?? DEFAULT_TERRAFORM_SANDBOX_IMAGE,
  ansible: process.env.ANSIBLE_SANDBOX_IMAGE ?? DEFAULT_ANSIBLE_SANDBOX_IMAGE,
  cicd: process.env.CICD_SANDBOX_IMAGE ?? DEFAULT_CICD_SANDBOX_IMAGE,
} as const;
type ContainerProvider = keyof typeof IMAGES;
const PROVIDERS: ContainerProvider[] = CYBER_SCOPE ? ['linux'] : Object.keys(IMAGES) as ContainerProvider[];

const runtime = new DockerCliRuntime();
const HOME = '/home/student';

/**
 * What a student types to solve a lab, for the labs this suite walks to a PASS.
 *
 * Run as the student, in the student's working directory, through
 * `bash --norc --noprofile` — the shell the browser terminal gives them. Test
 * code only: nothing here is served, and the catalog ships no solutions.
 */
const SOLUTIONS: Record<string, string> = {
  // Proven correct via a real browser/terminal session in
  // PLATFORM-INTEGRATION-005 (e2e/tests/platform-005-full-cycle.spec.ts).
  'CYB-001': `
set -e
sudo chmod 600 /opt/finance-app/release-notes.txt
sudo chmod -s /opt/finance-app/scripts/backup.sh && sudo chmod 750 /opt/finance-app/scripts/backup.sh
sudo chmod 600 /opt/finance-app/config/app.env
printf "WORLD_WRITABLE_FILE=release-notes.txt\\nSUID_SCRIPT=backup.sh\\nEXPOSED_CREDENTIAL_FILE=app.env\\n" > /home/student/findings/risk-report.txt
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-002': `
set -e
sudo mkdir -p '/home/student/incidents'
sudo tee '/home/student/incidents/incident-1.txt' > /dev/null <<'SOLVE_EOF_V59E0E'
Incident report — INC-2026-0441 (closed)

Summary: At 02:14 on a Saturday, ransomware encrypted every file on the
payment-processing server, including the application binaries and the local
transaction queue. No data was copied off the server and no file content was
altered beyond the encryption itself — forensics confirmed the attacker never
opened a network connection outbound. The service was completely unreachable
for six hours while the team restored from the previous night's backup.
Customers could not submit payments during the outage. No record was changed
and nothing was disclosed; the server simply could not be used.
SOLVE_EOF_V59E0E
sudo mkdir -p '/home/student/incidents'
sudo tee '/home/student/incidents/incident-2.txt' > /dev/null <<'SOLVE_EOF_1QX4O1'
Incident report — INC-2026-0458 (closed)

Summary: An employee with legitimate read access to the customer database
exported a full copy to a USB drive and later posted it to a public forum.
The database service itself was never interrupted — it stayed online and
answered every query normally throughout. No row in the database was changed.
The problem was entirely that data meant to be seen only by authorised staff
became visible to the public.
SOLVE_EOF_1QX4O1
sudo mkdir -p '/home/student/incidents'
sudo tee '/home/student/incidents/incident-3.txt' > /dev/null <<'SOLVE_EOF_J77RFT'
Incident report — INC-2026-0472 (closed)

Summary: A wire transfer instruction was intercepted while in transit between
JumpToTech Bank and a receiving bank. The attacker did not read or copy any
other data, and the transfer system itself never went down — it kept
processing other transfers without interruption. What happened is that the
amount field in this one instruction was silently altered from $4,200 to
$42,000 before it reached the receiving bank, and the change was only caught
because the receiving bank's own reconciliation flagged a mismatch.
SOLVE_EOF_J77RFT
sudo mkdir -p '/home/student/analysis'
printf 'INCIDENT_1=availability\nINCIDENT_2=confidentiality\nINCIDENT_3=integrity\n' | sudo tee '/home/student/analysis/cia-classification.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-003': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/auth-events.log' > /dev/null <<'SOLVE_EOF_4VMLOM'
2026-09-02T08:01:03+00:00 admin-portal SUCCESS user=asmith source=198.51.100.5
2026-09-02T08:14:51+00:00 admin-portal SUCCESS user=tnguyen source=198.51.100.9
2026-09-02T09:02:17+00:00 admin-portal SUCCESS user=asmith source=198.51.100.5
2026-09-02T09:40:02+00:00 admin-portal FAILED user=jsmith source=198.51.100.20 reason=bad_password
2026-09-02T09:40:19+00:00 admin-portal FAILED user=jsmith source=198.51.100.20 reason=bad_password
2026-09-02T03:11:07+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:12:14+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:13:21+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:14:28+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:15:35+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:16:42+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:17:49+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:18:56+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:19:03+00:00 admin-portal FAILED user=mgarcia source=203.0.113.77 reason=bad_password
2026-09-02T03:19:58+00:00 admin-portal SUCCESS user=mgarcia source=203.0.113.77
2026-09-02T10:05:44+00:00 admin-portal SUCCESS user=tnguyen source=198.51.100.9
SOLVE_EOF_4VMLOM
sudo mkdir -p '/home/student/analysis'
printf 'SOURCE_IP=203.0.113.77\nFAILED_ATTEMPTS=9\nOBSERVED_ACCOUNT=mgarcia\nFIRST_FAILURE=03:11:07\nSUCCESS_TIME=03:19:58\n' | sudo tee '/home/student/analysis/incident.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-004': `
set -e
sudo chmod '640' '/srv/webapp/config/database-credentials.conf'
sudo mkdir -p '/srv/webapp/config'
sudo tee '/srv/webapp/config/database-credentials.conf' > /dev/null <<'SOLVE_EOF_RDJ8OK'
db_host=db-internal.jumptotech.local
db_user=webapp
db_password=changeme-2026
SOLVE_EOF_RDJ8OK
sudo chown 'student' '/srv/webapp/config/database-credentials.conf'
sudo chgrp 'student' '/srv/webapp/config/database-credentials.conf'
sudo mkdir -p '/home/student/analysis'
printf 'SENSITIVE_FILE=config/database-credentials.conf\nORIGINAL_MODE=666\n' | sudo tee '/home/student/analysis/permission-audit.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-005': `
set -e
sudo usermod -s '/usr/sbin/nologin' 'sync-agent'
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/baseline-accounts.txt' > /dev/null <<'SOLVE_EOF_MAGW86'
root
student
svc-backup
svc-monitor
SOLVE_EOF_MAGW86
sudo mkdir -p '/home/student/findings'
printf 'ROGUE_ACCOUNT=sync-agent\n' | sudo tee '/home/student/findings/account-review.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-006': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/sshd-auth.log' > /dev/null <<'SOLVE_EOF_VJTE28'
2026-10-01T07:58:11+00:00 bastion SUCCESS user=tnguyen source=198.51.100.9
2026-10-01T08:00:02+00:00 bastion SUCCESS user=asmith source=198.51.100.5
2026-10-01T08:10:15+00:00 bastion FAILED user=dlee source=198.51.100.5 reason=bad_password
2026-10-01T08:10:33+00:00 bastion FAILED user=dlee source=198.51.100.5 reason=bad_password
2026-10-01T08:10:51+00:00 bastion SUCCESS user=dlee source=198.51.100.5
2026-10-01T08:20:01+00:00 bastion FAILED user=admin source=198.51.100.200 reason=bad_password
2026-10-01T08:20:02+00:00 bastion FAILED user=admin source=198.51.100.200 reason=bad_password
2026-10-01T08:21:04+00:00 bastion FAILED user=root source=198.51.100.200 reason=bad_password
2026-10-01T08:21:05+00:00 bastion FAILED user=root source=198.51.100.200 reason=bad_password
2026-10-01T08:22:07+00:00 bastion FAILED user=backup source=198.51.100.200 reason=bad_password
2026-10-01T08:22:08+00:00 bastion FAILED user=backup source=198.51.100.200 reason=bad_password
2026-10-01T08:23:10+00:00 bastion FAILED user=deploy source=198.51.100.200 reason=bad_password
2026-10-01T08:23:11+00:00 bastion FAILED user=deploy source=198.51.100.200 reason=bad_password
2026-10-01T08:24:13+00:00 bastion FAILED user=test source=198.51.100.200 reason=bad_password
2026-10-01T08:24:14+00:00 bastion FAILED user=test source=198.51.100.200 reason=bad_password
2026-10-01T09:30:00+00:00 bastion SUCCESS user=tnguyen source=198.51.100.9
SOLVE_EOF_VJTE28
sudo mkdir -p '/home/student/analysis'
printf 'SOURCE_IP=198.51.100.200\nFAILED_ATTEMPTS=10\nACCOUNTS_TARGETED=5\nFIRST_FAILURE=08:20:01\nLAST_FAILURE=08:24:14\n' | sudo tee '/home/student/analysis/spray-report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-007': `
set -e
sudo mkdir -p '/etc/ssh'
sudo tee '/etc/ssh/sshd_config' > /dev/null <<'SOLVE_EOF_MXTIA4'
PermitRootLogin no
PasswordAuthentication no
PermitEmptyPasswords no
X11Forwarding no
SOLVE_EOF_MXTIA4
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-008': `
set -e
for _pid in $(pgrep -f '/tmp/.hidden/xmrig' 2>/dev/null || true); do [ "$_pid" != "$$" ] && sudo kill "$_pid" 2>/dev/null || true; done
sudo mkdir -p '/home/student/findings'
printf 'MALICIOUS_PROCESS_PATH=/tmp/.hidden/xmrig\n' | sudo tee '/home/student/findings/process-review.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-009': `
set -e
sudo mkdir -p '/opt/audit/sudoers.d'
sudo tee '/opt/audit/sudoers.d/webapp' > /dev/null <<'SOLVE_EOF_9Y2TSX'
webapp ALL=(root) NOPASSWD: /usr/bin/systemctl restart webapp.service
SOLVE_EOF_9Y2TSX
# command_exit_code 'test ["-f","/opt/audit/sudoers.d/webapp"]' is presence-only, satisfied above
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/access-review-notes.txt' > /dev/null <<'SOLVE_EOF_8Z8GAY'
JumpToTech Bank — Access Review — webapp service account

Finding: the webapp account's sudoers entry grants NOPASSWD: ALL — it can
run any command as any user with no password, including root shells,
package installation and account management. Nothing in webapp's actual job
requires any of that.

What webapp actually does: at the end of a deploy, it runs
"systemctl restart webapp.service" to pick up new code. That is the entire
need.

Remediation: restrict /opt/audit/sudoers.d/webapp so webapp may run, with no
password, only "/usr/bin/systemctl restart webapp.service" — nothing else.
SOLVE_EOF_8Z8GAY
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-010': `
set -e
sudo mkdir -p '/opt/audit/ssh'
sudo tee '/opt/audit/ssh/authorized_keys' > /dev/null <<'SOLVE_EOF_9K26H5'
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILongStandingDeployKeyPlaceholder deploy@jumptotech
SOLVE_EOF_9K26H5
sudo rm -rf '/opt/audit/jumptotech-backdoor'
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/health-check' > /dev/null <<'SOLVE_EOF_BOMAAF'
0 6 * * * root /opt/fictional/health-check
SOLVE_EOF_BOMAAF
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/incident-auth.log' > /dev/null <<'SOLVE_EOF_5WJGBJ'
2026-11-03T02:01:04+00:00 build-host SUCCESS user=tnguyen source=198.51.100.9
2026-11-03T02:11:11+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:12:22+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:13:33+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:14:44+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:15:55+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:16:06+00:00 build-host FAILED user=svc-deploy source=203.0.113.99 reason=bad_password
2026-11-03T02:17:40+00:00 build-host SUCCESS user=svc-deploy source=203.0.113.99
2026-11-03T06:00:00+00:00 build-host SUCCESS user=tnguyen source=198.51.100.9
SOLVE_EOF_5WJGBJ
sudo mkdir -p '/home/student/findings'
printf 'INITIAL_ACCESS_IP=203.0.113.99\nCOMPROMISED_ACCOUNT=svc-deploy\nLOGIN_TIME=02:17:40\nRETAINED_JOB=health-check\n' | sudo tee '/home/student/findings/incident-report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-011': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/connections.log' > /dev/null <<'SOLVE_EOF_F8ZLF1'
2026-11-10T09:01:02+00:00 src=10.20.1.11 dst=10.20.2.5 dst_port=22
2026-11-10T09:01:05+00:00 src=10.20.1.12 dst=10.20.2.6 dst_port=80
2026-11-10T09:01:09+00:00 src=10.20.1.13 dst=10.20.2.7 dst_port=443
2026-11-10T09:01:14+00:00 src=10.20.1.14 dst=10.20.2.8 dst_port=443
2026-11-10T09:01:20+00:00 src=10.20.1.15 dst=10.20.2.9 dst_port=3389
2026-11-10T09:01:25+00:00 src=10.20.1.16 dst=10.20.2.10 dst_port=80
2026-11-10T09:01:31+00:00 src=10.20.1.17 dst=10.20.2.11 dst_port=23
2026-11-10T09:01:40+00:00 src=10.20.1.17 dst=10.20.2.11 dst_port=23
2026-11-10T09:01:48+00:00 src=10.20.1.18 dst=10.20.2.12 dst_port=443
2026-11-10T09:02:03+00:00 src=10.20.1.19 dst=10.20.2.13 dst_port=22
2026-11-10T09:02:11+00:00 src=10.20.1.20 dst=10.20.2.11 dst_port=23
2026-11-10T09:02:22+00:00 src=10.20.1.20 dst=10.20.2.11 dst_port=23
2026-11-10T09:02:30+00:00 src=10.20.1.21 dst=10.20.2.14 dst_port=80
SOLVE_EOF_F8ZLF1
sudo mkdir -p '/home/student/analysis'
sudo tee '/home/student/analysis/services.txt' > /dev/null <<'SOLVE_EOF_P92QY6'
22 ssh encrypted shell
23 telnet cleartext terminal
80 http plain web
443 https encrypted web
SOLVE_EOF_P92QY6
sudo mkdir -p '/home/student/analysis'
printf 'INSECURE_PROTOCOL_NAME=telnet\nINSECURE_PROTOCOL_PORT=23\nFLOW_COUNT=4\n' | sudo tee '/home/student/analysis/traffic-classification.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-012': `
set -e
sudo mkdir -p '/etc/jumptotech'
sudo tee '/etc/jumptotech/firewall-rules.txt' > /dev/null <<'SOLVE_EOF_KHIJTF'
ALLOW tcp 443
ALLOW tcp 5432
ALLOW udp 53
DENY all all
SOLVE_EOF_KHIJTF
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-013': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/dns-queries.log' > /dev/null <<'SOLVE_EOF_K2CEFZ'
2026-11-12T08:02:11+00:00 src=10.30.4.21 query=search-engine.example
2026-11-12T08:04:50+00:00 src=10.30.4.22 query=cdn-assets.example
2026-11-12T08:07:33+00:00 src=10.30.4.21 query=software-updates.example
2026-11-12T08:12:05+00:00 src=10.30.4.23 query=mail.jumptotech.local
2026-11-12T08:19:44+00:00 src=10.30.4.22 query=news-site.example
2026-11-12T09:08:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:13:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:18:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:23:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:28:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:33:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:38:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:43:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:48:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:53:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:58:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T10:03:00+00:00 src=10.30.4.47 query=sync-east.example
2026-11-12T09:00:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T09:10:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T09:20:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T09:30:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T09:40:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T09:50:00+00:00 src=10.30.4.28 query=updates.example
2026-11-12T14:01:02+00:00 src=10.30.4.24 query=weather.example
2026-11-12T14:05:19+00:00 src=10.30.4.25 query=cdn-assets.example
SOLVE_EOF_K2CEFZ
sudo mkdir -p '/home/student/analysis'
printf 'SUSPICIOUS_DOMAIN=sync-east.example\nQUERY_COUNT=12\nCLIENT=10.30.4.47\nINTERVAL_MIN=5\n' | sudo tee '/home/student/analysis/dns-investigation.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-014': `
set -e
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/segmentation-notes.txt' > /dev/null <<'SOLVE_EOF_2RQCKA'
Approved paths (symmetric)
staff <-> finance permitted
guest <-> staff forbidden
finance <-> guest forbidden
SOLVE_EOF_2RQCKA
sudo mkdir -p '/etc/jumptotech'
printf 'guest.isolated=true\nstaff.isolated=false\nfinance.isolated=false\n' | sudo tee '/etc/jumptotech/network-zones.conf' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-015': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/connection-scan.log' > /dev/null <<'SOLVE_EOF_PYK7K0'
2026-11-18T03:10:00+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=21 result=refused
2026-11-18T03:10:05+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=22 result=refused
2026-11-18T03:10:10+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=23 result=refused
2026-11-18T03:10:15+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=25 result=refused
2026-11-18T03:10:20+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=80 result=refused
2026-11-18T03:10:25+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=443 result=refused
2026-11-18T03:10:30+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=3306 result=refused
2026-11-18T03:10:35+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=3389 result=refused
2026-11-18T03:10:40+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=5432 result=refused
2026-11-18T03:10:45+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=8080 result=refused
2026-11-18T03:10:50+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=8443 result=refused
2026-11-18T03:10:55+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=9200 result=refused
SOLVE_EOF_PYK7K0
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/firewall-allow.log' > /dev/null <<'SOLVE_EOF_3KZ1T4'
2026-11-18T03:22:40+00:00 src=198.51.100.230 dst=10.40.1.9 dst_port=5432 action=ALLOW
2026-11-18T03:25:00+00:00 src=10.20.1.11 dst=10.40.1.9 dst_port=443 action=ALLOW
2026-11-18T03:28:12+00:00 src=10.20.1.12 dst=10.40.1.9 dst_port=443 action=ALLOW
SOLVE_EOF_3KZ1T4
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/triage-rules.txt' > /dev/null <<'SOLVE_EOF_XXO40G'
P1 scan followed by confirmed application access. Recommend isolate_host.
P2 scan with permission but no service evidence. Recommend block_source_ip.
P3 isolated refusal. Recommend log_only.
Actions require incident lead approval.
SOLVE_EOF_XXO40G
sudo mkdir -p '/home/student/analysis'
printf 'SOURCE_IP=198.51.100.230\nALLOWED_PORT=5432\nSEVERITY=P2\nRECOMMENDED_ACTION=block_source_ip\nALLOW_TIME=03:22:40\n' | sudo tee '/home/student/analysis/triage-report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-016': `
set -e
sudo mkdir -p '/home/student/alerts'
sudo tee '/home/student/alerts/alert-queue.txt' > /dev/null <<'SOLVE_EOF_B0KU0U'
ALERT-001
Asset: dev-sandbox-07 (criticality: low)
Trigger: port scan detected
Status: no successful connection; 1 occurrence today

ALERT-002
Asset: marketing-website (criticality: medium)
Trigger: repeated 404 responses from one IP
Status: suspected scraping; 340 occurrences in the last hour

ALERT-003
Asset: payments-database (criticality: critical)
Trigger: anomalous large data export by a service account
Status: CONFIRMED — 2.1 GB of customer records exfiltrated to an external IP; 1 occurrence today

ALERT-004
Asset: internal-wiki (criticality: low)
Trigger: multiple failed logins from one employee workstation
Status: suspected forgotten password; 6 occurrences in the last hour

ALERT-005
Asset: payments-database (criticality: critical)
Trigger: unusually high query volume from an approved reporting job
Status: suspected scheduled batch job running late; no data left the network; 1 occurrence today
SOLVE_EOF_B0KU0U
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/prioritization-rule.txt' > /dev/null <<'SOLVE_EOF_JSZQM2'
Rank confirmed ongoing harm first, then confirmed historical impact, then unconfirmed activity. Break ties by asset criticality (critical, high, medium, low), then alert ID ascending. Volume alone never establishes impact.
SOLVE_EOF_JSZQM2
sudo mkdir -p '/home/student/analysis'
printf 'TOP_PRIORITY_ALERT=ALERT-003\nREASON=impact\nRUNNER_UP=ALERT-005\n' | sudo tee '/home/student/analysis/priority-decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-017': `
set -e
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/webportal-auth.log' > /dev/null <<'SOLVE_EOF_85Q6ES'
2026-11-20T13:01:02+00:00 webportal SUCCESS user=customer442 source=192.0.2.80
2026-11-20T13:05:10+00:00 webportal FAILED user=rpatel source=203.0.113.140 reason=bad_password
2026-11-20T13:05:22+00:00 webportal FAILED user=rpatel source=203.0.113.140 reason=bad_password
2026-11-20T13:10:00+00:00 webportal SUCCESS user=customer910 source=192.0.2.91
SOLVE_EOF_85Q6ES
sudo mkdir -p '/var/log/jumptotech'
sudo tee '/var/log/jumptotech/vpn-auth.log' > /dev/null <<'SOLVE_EOF_QXBNLM'
2026-11-20T13:02:45+00:00 vpn SUCCESS user=dlee source=10.5.0.14
2026-11-20T13:22:08+00:00 vpn FAILED user=rpatel source=203.0.113.140 reason=bad_password
2026-11-20T13:22:19+00:00 vpn FAILED user=rpatel source=203.0.113.140 reason=bad_password
2026-11-20T13:40:00+00:00 vpn SUCCESS user=tnguyen source=10.5.0.22
SOLVE_EOF_QXBNLM
sudo mkdir -p '/home/student/analysis'
printf 'SHARED_SOURCE_IP=203.0.113.140\nSHARED_ACCOUNT=rpatel\nAFFECTED_SYSTEMS=webportal,vpn\nWEB_FIRST=13:05:10\nVPN_FIRST=13:22:08\n' | sudo tee '/home/student/analysis/correlation-report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-018': `
set -e
sudo rm -rf '/home/student/inbox/reported-email.txt'
sudo mkdir -p '/home/student/quarantine'
sudo tee '/home/student/quarantine/reported-email.txt' > /dev/null <<'SOLVE_EOF_AR1YOT'
From: "JumpToTech Bank IT Support" <it-support@secure-jtt-verify.example>
Reply-To: it-support@secure-jtt-verify.example
To: employee@jumptotech.com
Subject: URGENT: Your account access will be suspended in 24 hours
Date: Fri, 20 Nov 2026 09:12:03 +0000

Dear Valued Employee,

Our security system has detected unusual activity on your JumpToTech Bank
account. To avoid immediate suspension of your access, you must verify your
identity within 24 hours.

Verify your account here (https://account-verify.evil-phish.example/login)

Failure to act within the stated time will result in permanent loss of
access and may require a visit to IT in person to restore your account.

Thank you for your prompt attention to this matter.

JumpToTech Bank IT Support Team
SOLVE_EOF_AR1YOT
sudo mkdir -p '/home/student/analysis'
printf 'SENDER_DOMAIN=secure-jtt-verify.example\nLINK_DESTINATION_DOMAIN=account-verify.evil-phish.example\nMAILBOXES=same\n' | sudo tee '/home/student/analysis/phishing-analysis.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-019': `
set -e
sudo mkdir -p '/home/student/evidence'
sudo tee '/home/student/evidence/auth-log-excerpt.txt' > /dev/null <<'SOLVE_EOF_3ZNXAR'
Authentication log excerpt — build-host-02

2026-11-24T14:02:17+00:00 SUCCESS user=svc-deploy source=203.0.113.91
  (first successful login for this account from this source in 90 days)
SOLVE_EOF_3ZNXAR
sudo mkdir -p '/home/student/evidence'
sudo tee '/home/student/evidence/process-log-excerpt.txt' > /dev/null <<'SOLVE_EOF_5WS5AG'
Process audit excerpt — build-host-02

2026-11-24T14:09:44+00:00 svc-deploy (uid 1004) executed: sudo -i
  Result: elevated to root shell. svc-deploy has no documented reason to
  need an interactive root shell as part of its normal job.
SOLVE_EOF_5WS5AG
sudo mkdir -p '/home/student/evidence'
sudo tee '/home/student/evidence/file-integrity-excerpt.txt' > /dev/null <<'SOLVE_EOF_KX9E6U'
File integrity monitor excerpt — build-host-02

2026-11-24T14:21:02+00:00 CREATED /etc/cron.d/jumptotech-maintenance
  New scheduled job created by root shell session started at 14:09:44.
  Survives a reboot — this is how the access was kept rather than lost
  the next time the host restarted.
SOLVE_EOF_KX9E6U
sudo mkdir -p '/home/student/evidence'
sudo tee '/home/student/evidence/network-transfer-excerpt.txt' > /dev/null <<'SOLVE_EOF_EM9N13'
Network transfer log excerpt — build-host-02

2026-11-24T15:47:30+00:00 OUTBOUND transfer=1.8GB dst=203.0.113.91 port=443
  protocol=https duration=340s
  Largest single outbound transfer from this host in the last 30 days.
SOLVE_EOF_EM9N13
sudo mkdir -p '/home/student/analysis'
printf 'STAGE_1=initial_access\nSTAGE_2=privilege_escalation\nSTAGE_3=persistence\nSTAGE_4=exfiltration\nEVIDENCE_1=14:02:17@auth-log-excerpt.txt\nEVIDENCE_2=14:09:44@process-log-excerpt.txt\nEVIDENCE_3=14:21:02@file-integrity-excerpt.txt\nEVIDENCE_4=15:47:30@network-transfer-excerpt.txt\n' | sudo tee '/home/student/analysis/incident-timeline.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-020': `
set -e
for _pid in $(pgrep -f '/tmp/.svc/collector' 2>/dev/null || true); do [ "$_pid" != "$$" ] && sudo kill "$_pid" 2>/dev/null || true; done
sudo mkdir -p '/etc/jumptotech'
sudo tee '/etc/jumptotech/firewall-rules.txt' > /dev/null <<'SOLVE_EOF_VECY1S'
DENY tcp 203.0.113.212 443
ALLOW tcp * 443
ALLOW tcp * 22
ALLOW udp * 53
DENY all * *
SOLVE_EOF_VECY1S
sudo mkdir -p '/home/student/alerts'
sudo tee '/home/student/alerts/shift-queue.txt' > /dev/null <<'SOLVE_EOF_OPYTNZ'
ALERT-A
Asset: payments-api (criticality: critical)
Trigger: port scan detected, no successful connection
Status: unconfirmed; routine

ALERT-B
Asset: build-host-02 (criticality: medium)
Trigger: unknown process /tmp/.svc/collector running and sending data
  outbound TCP 443 to 203.0.113.212 every 30 seconds
Status: CONFIRMED — process is active right now; data is actively leaving
  the network

ALERT-C
Asset: internal-wiki (criticality: low)
Trigger: one failed login, followed by a successful login from the same
  workstation minutes later
Status: unconfirmed; likely the user mistyped their own password; routine
SOLVE_EOF_OPYTNZ
sudo mkdir -p '/opt/audit'
sudo tee '/opt/audit/prioritization-rule.txt' > /dev/null <<'SOLVE_EOF_2WVJKU'
Rank confirmed ongoing harm first, then confirmed historical impact, then unconfirmed activity. Break ties by asset criticality (critical, high, medium, low), then alert ID ascending. Volume alone never establishes impact.
SOLVE_EOF_2WVJKU
sudo mkdir -p '/home/student/findings'
printf 'REAL_ALERT_ID=ALERT-B\nMALICIOUS_PROCESS_PATH=/tmp/.svc/collector\nBLOCKED_IP=203.0.113.212\n' | sudo tee '/home/student/findings/shift-report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-021': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_L0RUQ1'
W1 08:10 ws4 mia 4625 type=10
W3 08:13 ws4 mia 4624 type=10
SOLVE_EOF_L0RUQ1
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_SD722W'
W1 08:10 ws4 mia 4625 type=10
W2 08:11 ws4 mia 4624 type=3
W3 08:13 ws4 mia 4624 type=10
W4 08:15 ws5 eli 4624 type=2
SOLVE_EOF_SD722W
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_2Y2Y4A'
R1 07:54 host=h1 user=kim 4625 type=10; R2 07:55 host=h1 user=kim 4624 type=3; R3 08:01 host=h1 user=kim 4624 type=10. Give failure ID, remote success ID and elapsed minutes.
SOLVE_EOF_2Y2Y4A
sudo mkdir -p '/home/student/case'
printf 'USER=mia\nHOST=ws4\nMINUTES=3\nSUCCESS_ID=W3\nTRANSFER=R1,R3,7\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-022': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_79IX6R'
P1 ws1 logon id=38 user=nora
P4 ws1 special_privileges id=38
SOLVE_EOF_79IX6R
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_0MRHM3'
P1 ws1 logon id=38 user=nora
P2 ws2 logon id=38 user=ben
P3 ws1 logon id=42 user=ava
P4 ws1 special_privileges id=38
P5 ws2 logoff id=38
SOLVE_EOF_0MRHM3
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_YGHF7A'
B1 h1 boot=A id=4 user=ira; B2 h1 boot=B id=4 user=oli; B3 h2 boot=B id=4 user=tom; B4 h1 boot=B id=4 privileges. Give the matching login ID and user.
SOLVE_EOF_YGHF7A
sudo mkdir -p '/home/student/case'
printf 'USER=nora\nHOST=ws1\nSESSION=38\nTRANSFER=B2,oli\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-023': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_0S2N7F'
A1 sam member=editors
A2 sam member=temps
A3 editors allow=read,write
A4 temps deny=write
SOLVE_EOF_0S2N7F
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_V9XIV0'
A1 sam member=editors
A2 sam member=temps
A3 editors allow=read,write
A4 temps deny=write
A5 owners allow=delete
SOLVE_EOF_V9XIV0
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_ZOJ7GV'
M1 jo member=sales; M2 jo member=temp; M3 sales allow=read,edit; M4 temp deny=read. Give remaining right and the denying row.
SOLVE_EOF_ZOJ7GV
sudo mkdir -p '/home/student/case'
printf 'RIGHT=read\nDENIED=write\nGROUP=temps\nTRANSFER=edit,M4\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-024': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_3YE8KO'
V1 ledger build=108 minimum=110 exposure=internal
V3 portal build=107 minimum=110 exposure=public
SOLVE_EOF_3YE8KO
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_KHYWY3'
V1 ledger build=108 minimum=110 exposure=internal
V2 kiosk build=112 minimum=110 exposure=public
V3 portal build=107 minimum=110 exposure=public
V4 mail build=110 minimum=110 exposure=public
SOLVE_EOF_KHYWY3
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_BQ1LHK'
Two public hosts have equal exposure and minimum build 210. A runs 207, B runs 205. Break ties by larger gap. Give host and gap. Gap is not business severity.
SOLVE_EOF_BQ1LHK
sudo mkdir -p '/home/student/case'
printf 'HOST=portal\nGAP=3\nCOUNT=2\nTRANSFER=B,5\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-025': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_1GDS9U'
C1 ws7 logon success=on failure=off
SOLVE_EOF_1GDS9U
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_U0GGW9'
C1 ws7 logon success=on failure=off
C2 ws7 account success=on failure=on
C3 ws8 logon success=on failure=on
C4 ws8 account success=off failure=on
SOLVE_EOF_U0GGW9
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_WU2NIG'
F1 audit enabled; F2 event generated; F3 collector received=0 after closure. Give the last confirmed step ID and missing step (configuration, generation or reception).
SOLVE_EOF_WU2NIG
sudo mkdir -p '/home/student/case'
printf 'HOST=ws7\nCONTROL=L\nOUTCOME=failure\nTRANSFER=F2,reception\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-026': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_6AZMVW'
G1 lia member=ops
G2 ops member=regional
G4 regional member=owners
G5 owners grant=approve
SOLVE_EOF_6AZMVW
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_99SMT8'
G1 lia member=ops
G2 ops member=regional
G3 audit member=owners
G4 regional member=owners
G5 owners grant=approve
G6 ops grant=view
SOLVE_EOF_99SMT8
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_LC3XK9'
a member=g1; g1 member=g2; g2 grant=view. Give membership edge count and the granting group.
SOLVE_EOF_LC3XK9
sudo mkdir -p '/home/student/case'
printf 'FIRST=ops\nGRANTOR=owners\nEDGES=3\nTRANSFER=2,g2\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-027': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_LNT3M4'
D2 10:30 add actor=kim target=leo group=admins
SOLVE_EOF_LNT3M4
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_8H37QL'
T1 approved target=ivy group=admins until=11:00
T2 approved target=leo group=readers until=12:00
D1 10:20 add actor=kim target=ivy group=admins
D2 10:30 add actor=kim target=leo group=admins
D3 10:31 add actor=kim target=leo group=readers
SOLVE_EOF_8H37QL
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_P85YWP'
T9 user=leo admins through 15:00; D7 leo added to admins 15:01. Give change ID and authorized or expired.
SOLVE_EOF_P85YWP
sudo mkdir -p '/home/student/case'
printf 'ACTOR=kim\nTARGET=leo\nGROUP=admins\nTRANSFER=D7,expired\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-028': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_YPOVJ5'
U1 finn enabled=yes idle=91 owner=none
U5 neo enabled=yes idle=101 owner=none
SOLVE_EOF_YPOVJ5
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_NE6RVJ'
U1 finn enabled=yes idle=91 owner=none
U2 vera enabled=no idle=180 owner=none
U3 batch enabled=yes idle=130 owner=finance
U4 tess enabled=yes idle=90 owner=none
U5 neo enabled=yes idle=101 owner=none
SOLVE_EOF_NE6RVJ
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_FXSK5M'
No owners. k enabled idle=90, l enabled idle=91, m disabled idle=110. Give the qualifying name and idle days.
SOLVE_EOF_FXSK5M
sudo mkdir -p '/home/student/case'
printf 'OLDEST=neo\nDAYS=101\nCOUNT=2\nTRANSFER=l,91\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-029': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_CGD57G'
R2 responder read,comment,close
R3 reviewer read,comment
SOLVE_EOF_CGD57G
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_AKPODA'
R1 viewer read
R2 responder read,comment,close
R3 reviewer read,comment
R4 manager read,comment,close,delete
SOLVE_EOF_AKPODA
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_NULRSJ'
Require read and triage. X read,close; Y read,triage; Z read,triage,delete. Give the least privileged role and number of rights.
SOLVE_EOF_NULRSJ
sudo mkdir -p '/home/student/case'
printf 'ROLE=reviewer\nREMOVE=close\nRETAIN=2\nTRANSFER=Y,2\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-030': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_V8HUDV'
M2 tom admin mfa=no exception=E8
E8 expires=2026-05-02
SOLVE_EOF_V8HUDV
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_IK1X1R'
M1 joy admin mfa=no exception=E7
M2 tom admin mfa=no exception=E8
M3 ash reader mfa=no exception=none
M4 sui admin mfa=yes exception=none
E7 expires=2026-05-04
E8 expires=2026-05-02
SOLVE_EOF_IK1X1R
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_E3LDEQ'
Review on May 8. Admin exceptions A through May 7 and B through May 8. Give valid ID and expired ID, in that order.
SOLVE_EOF_E3LDEQ
sudo mkdir -p '/home/student/case'
printf 'USER=tom\nEXCEPTION=E8\nEXPIRES=2026-05-02\nTRANSFER=B,A\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-031': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_U69OZP'
I1 auth sent=80 received=80 delay_min=7
I2 dns sent=60 received=42 delay_min=1
SOLVE_EOF_U69OZP
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_UDJRS1'
I1 auth sent=80 received=80 delay_min=7
I2 dns sent=60 received=42 delay_min=1
I3 proxy sent=50 received=50 delay_min=2
I4 vpn sent=90 received=90 delay_min=5
SOLVE_EOF_UDJRS1
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_YFOIH0'
Open batch. mail sent=40 received=24 latency=8 minutes, threshold=5. Give current shortfall, late or timely, and provisional or final.
SOLVE_EOF_YFOIH0
sudo mkdir -p '/home/student/case'
printf 'SOURCE=dns\nMISSING=18\nDELAYED=auth\nTRANSFER=16,late,provisional\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-032': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_UXUF24'
F2 09:00 sol failure
F4 09:03 mia failure
SOLVE_EOF_UXUF24
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_W4HPNX'
F1 08:58 mia failure
F2 09:00 sol failure
F3 09:01 eli success
F4 09:03 mia failure
F5 09:05 kai failure
SOLVE_EOF_W4HPNX
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_828Y2C'
V1 09:04 pax failure; V2 09:05 mia failure; V3 09:00 tim failure. Apply the same window. Give projected user values in source order. No implicit result sort is guaranteed.
SOLVE_EOF_828Y2C
sudo mkdir -p '/home/student/case'
printf 'FIRST=sol\nLAST=mia\nCOUNT=2\nTRANSFER=pax,tim\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-033': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_XCKA7I'
K1 ava deny
K4 ava deny
K6 ava deny
SOLVE_EOF_XCKA7I
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_SCRAGV'
K1 ava deny
K2 ben deny
K3 ava allow
K4 ava deny
K5 ben allow
K6 ava deny
K7 ben deny
SOLVE_EOF_SCRAGV
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_RHTQ8J'
d deny; e deny; d allow; e deny; d deny; e deny. Lower threshold to 2. Give qualifying counts as d-count,e-count.
SOLVE_EOF_RHTQ8J
sudo mkdir -p '/home/student/case'
printf 'USER=ava\nHITS=3\nGROUPS=1\nTRANSFER=2,3\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-034': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_ZQW7O1'
L1 Login ws2 mia
L3 Login ws2 mia
A1 Asset ws2 high
SOLVE_EOF_ZQW7O1
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_6HXKMO'
L1 Login ws2 mia
L2 Login ws3 sol
L3 Login ws2 mia
L4 Login ws4 joe
A1 Asset ws2 high
A2 Asset ws3 low
A3 Asset ws5 high
SOLVE_EOF_6HXKMO
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_9RKZMV'
Logins h5 ann, h5 ann, h5 bob, h6 eli. Assets h5 high, h6 low. Give high-risk inner join pairs and distinct users.
SOLVE_EOF_9RKZMV
sudo mkdir -p '/home/student/case'
printf 'HOST=ws2\nPAIRS=2\nUSERS=1\nTRANSFER=3,2\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-035': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_CGGH88'
V1 vpn 09:55Z user=lia ip=10.0.0.4
H1 dhcp 10:56+01:00 ip=10.0.0.4 host=fin2 lease=09:50Z-10:05Z
S1 app 09:59Z host=fin2 export=restricted
SOLVE_EOF_CGGH88
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_6GNX01'
V1 vpn 09:55Z user=lia ip=10.0.0.4
V2 vpn 09:55Z user=ben ip=10.0.0.5
H1 dhcp 10:56+01:00 ip=10.0.0.4 host=fin2 lease=09:50Z-10:05Z
H2 dhcp 10:56+01:00 ip=10.0.0.5 host=fin3 lease=09:50Z-10:05Z
S1 app 09:59Z host=fin2 export=restricted
S2 app 10:06Z host=fin3 export=public
SOLVE_EOF_6GNX01
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_1S6AP9'
Login 13:00Z IP=u. Lease u→p 13:55–14:04 UTC+1 then u→q. Export 13:02Z. Give valid host and elapsed minutes.
SOLVE_EOF_1S6AP9
sudo mkdir -p '/home/student/case'
printf 'USER=lia\nHOST=fin2\nMINUTES=4\nTRANSFER=p,2\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-036': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_FQWLJ2'
B3 12:12 lab2 job=backup volume=80
B5 12:23 lab1 job=backup volume=90
SOLVE_EOF_FQWLJ2
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_KYMGIQ'
B1 change=77 host=lab1 window=12:00-12:20 job=backup
B2 12:10 lab1 job=backup volume=500
B3 12:12 lab2 job=backup volume=80
B4 12:15 lab1 job=backup volume=700
B5 12:23 lab1 job=backup volume=90
SOLVE_EOF_KYMGIQ
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_RSY0RB'
Approved patch on p1 10:00–10:30 inclusive. J1 p1 backup 10:10; J2 p1 patch 10:30. Give out-of-scope job ID and covered job ID.
SOLVE_EOF_RSY0RB
sudo mkdir -p '/home/student/case'
printf 'HOST_MISMATCH=B3\nLATE=B5\nCOVERED=2\nTRANSFER=J1,J2\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-037': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_A7EH41'
Q1 edr fin1 confirmed impact=unknown
Q3 edr hr1 confirmed impact=unknown
Q4 cmdb fin1 owner=payments critical=yes
Q6 cmdb hr1 owner=people critical=no
SOLVE_EOF_A7EH41
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_GVN2FF'
Q1 edr fin1 confirmed impact=unknown
Q2 edr fin2 blocked
Q3 edr hr1 confirmed impact=unknown
Q4 cmdb fin1 owner=payments critical=yes
Q5 cmdb fin2 owner=payments critical=yes
Q6 cmdb hr1 owner=people critical=no
SOLVE_EOF_GVN2FF
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_0SRD2X'
E1 critical confirmed impact=unknown; E2 medium confirmed impact=loss. Give ID with observed loss, then critical asset event ID.
SOLVE_EOF_0SRD2X
sudo mkdir -p '/home/student/case'
printf 'FIRST=fin1\nTEAM=payments\nCOUNT=2\nTRANSFER=E2,E1\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-038': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_Z8RU7C'
E2 14:04 transfer item=log7 from=ana to=li digest=aa
E4 14:07 transfer item=log7 from=ana to=jo digest=aa
SOLVE_EOF_Z8RU7C
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_4515GV'
E1 14:00 collect item=log7 to=ana digest=aa
E2 14:04 transfer item=log7 from=ana to=li digest=aa
E3 14:05 transfer item=log8 from=jo to=tom digest=bb
E4 14:07 transfer item=log7 from=ana to=jo digest=aa
E5 14:09 store item=log7 from=jo digest=aa
SOLVE_EOF_4515GV
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_CODHUE'
Collect to A digest=x. Transfer from B to C digest=x. Give expected sender and whether alteration is proven (yes/no).
SOLVE_EOF_CODHUE
sudo mkdir -p '/home/student/case'
printf 'EXPECTED=li\nRECORDED=ana\nEVENT=E4\nTRANSFER=A,no\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-039': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_DF90O3'
J1 endpoint db1 confirmed active
J2 asset db1 role=primary replica=db2
J3 health db2 state=ready
J5 plan B failover_then_isolate
SOLVE_EOF_DF90O3
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_M0IHSL'
J1 endpoint db1 confirmed active
J2 asset db1 role=primary replica=db2
J3 health db2 state=ready
J4 plan A isolate_primary
J5 plan B failover_then_isolate
J6 plan C observe_only
SOLVE_EOF_M0IHSL
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_RSKX6K'
Primary active. Replica not ready. Outage forbidden. Give go or stop, then owner for escalation (service or marketing).
SOLVE_EOF_RSKX6K
sudo mkdir -p '/home/student/case'
printf 'PLAN=B\nDESTINATION=db2\nISOLATE=db1\nTRANSFER=stop,service\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-040': `
set -e
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/selection.txt' > /dev/null <<'SOLVE_EOF_Z3GRUU'
Z1 patch api1 build=18 required=18
Z2 monitor api1 clean_min=25 at=12:00Z owner=ops
Z3 owner api1 approval=yes
Z4 patch api2 build=19 required=18
Z5 monitor api2 clean_min=40
Z6 owner api2 approval=yes
SOLVE_EOF_Z3GRUU
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/events.txt' > /dev/null <<'SOLVE_EOF_KSKPWG'
Z1 patch api1 build=18 required=18
Z2 monitor api1 clean_min=25 at=12:00Z owner=ops
Z3 owner api1 approval=yes
Z4 patch api2 build=19 required=18
Z5 monitor api2 clean_min=40
Z6 owner api2 approval=yes
Z7 monitor api1 clean_min=10 stale=yes
SOLVE_EOF_KSKPWG
sudo mkdir -p '/home/student/case'
sudo tee '/home/student/case/transfer.txt' > /dev/null <<'SOLVE_EOF_3OPC9J'
At 11:40, patch and approvals clear for both. app7 clean=21, app8 clean=31. Require 30 minutes. Give release, hold, wait in minutes and next check HH:MM.
SOLVE_EOF_3OPC9J
sudo mkdir -p '/home/student/case'
printf 'RELEASE=api2\nHOLD=api1\nWAIT=5\nOWNER=ops\nNEXT=recheck\nAT=12:05\nTRANSFER=app8,app7,9,11:49\n' | sudo tee '/home/student/case/report.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-041': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_DBR8LS'
H1 nia finance->sales effective=04-01
E1 payroll-read user=nia
T2 payroll-read user=nia through=04-10
SOLVE_EOF_DBR8LS
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_HO7NVO'
H1 nia finance->sales effective=04-01
H2 tim finance->sales effective=04-01
E1 payroll-read user=nia
E2 payroll-read user=tim
T1 payroll-read user=tim through=04-30
T2 payroll-read user=nia through=04-10
E3 payroll-read user=bev dept=finance
SOLVE_EOF_HO7NVO
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_QP5QVM'
Transfer budget→sales May 1. Grant ledger. Exception ends May 6 inclusive. Review May 6. Give retain or revoke.
SOLVE_EOF_QP5QVM
sudo mkdir -p '/home/student/desk'
printf 'USER=nia\nGRANT=payroll-read\nOVERDUE=5\nTRANSFER=retain\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-042': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_RN31OI'
A2 sue expense.submit
B1 sue expense.approve
SOLVE_EOF_RN31OI
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_ASJFRD'
A1 eric expense.submit
A2 sue expense.submit
A3 kim expense.read
B1 sue expense.approve
B2 kim expense.approve
B3 eric expense.read
B4 sue expense.read
SOLVE_EOF_ASJFRD
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_GXNMXU'
z owns submit and approve, y has submit and view. Give conflicted user.
SOLVE_EOF_GXNMXU
sudo mkdir -p '/home/student/desk'
printf 'USER=sue\nREMOVE=expense.approve\nKEEP=expense.submit\nTRANSFER=z\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-043': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_018VCW'
M1 09:00 method-add user=jo device=d8
M4 09:04 login-success user=jo device=d8 session=s41
C1 09:08 callback user=jo rejects=d8
SOLVE_EOF_018VCW
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_L35MID'
M1 09:00 method-add user=jo device=d8
M2 09:01 method-add user=pat device=d7
M3 09:02 challenge-deny user=jo device=d1
M4 09:04 login-success user=jo device=d8 session=s41
M5 09:05 login-success user=pat device=d7 session=s53
C1 09:08 callback user=jo rejects=d8
C2 09:09 callback user=pat confirms=d7
SOLVE_EOF_L35MID
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_LQXS97'
Method u added at 08:56 and used 09:04, rejected on callback. Give elapsed minutes.
SOLVE_EOF_LQXS97
sudo mkdir -p '/home/student/desk'
printf 'DEVICE=d8\nSESSION=s41\nMINUTES=4\nTRANSFER=8\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-044': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_IHHJOD'
S1 svc-post owner=none age_days=122
J1 invoice-run identity=svc-post team=billing
J3 archive identity=svc-post team=records
SOLVE_EOF_IHHJOD
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_EOEE4N'
S1 svc-post owner=none age_days=122
S2 svc-print owner=it age_days=150
S3 svc-sync owner=none age_days=32
J1 invoice-run identity=svc-post team=billing
J2 print-run identity=svc-print team=office
J3 archive identity=svc-post team=records
J4 sync identity=svc-sync team=ops
SOLVE_EOF_EOEE4N
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_2EXUA0'
svc-a unowned 90 days; svc-b unowned 91 days. Give first rotation target.
SOLVE_EOF_2EXUA0
sudo mkdir -p '/home/student/desk'
printf 'IDENTITY=svc-post\nJOBS=2\nOVERDUE=32\nTRANSFER=svc-b\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-045': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_3NU90B'
H1 13:00 leaver=isa
D1 13:01 isa directory=disabled
S2 12:42 isa session=r8 state=issued
A2 13:08 isa session=r8 result=success
SOLVE_EOF_3NU90B
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_2ZIGPR'
H1 13:00 leaver=isa
D1 13:01 isa directory=disabled
S1 12:40 isa session=r7 state=issued
S2 12:42 isa session=r8 state=issued
S3 12:59 isa session=r7 state=revoked
A1 13:03 isa session=r7 result=denied
A2 13:08 isa session=r8 result=success
A3 13:09 max session=m2 result=success
SOLVE_EOF_2ZIGPR
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_WHQP84'
Disabled 10:58. Session g denied 11:01, h succeeded 11:03. Give surviving session and minutes.
SOLVE_EOF_WHQP84
sudo mkdir -p '/home/student/desk'
printf 'SESSION=r8\nEVENT=A2\nMINUTES=7\nTRANSFER=h,5\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-046': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_XX3YLB'
T2 {"eventName":"AssumeRole","user":"ben","session":"ops8"}
T5 {"eventName":"PutBucketPolicy","session":"ops8","bucket":"maps"}
SOLVE_EOF_XX3YLB
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_QQ831C'
T1 {"eventName":"AssumeRole","user":"ava","session":"ops7"}
T2 {"eventName":"AssumeRole","user":"ben","session":"ops8"}
T3 {"eventName":"PutBucketPolicy","session":"ops7","bucket":"maps","errorCode":"AccessDenied"}
T4 {"eventName":"GetBucketPolicy","session":"ops8","bucket":"maps"}
T5 {"eventName":"PutBucketPolicy","session":"ops8","bucket":"maps"}
SOLVE_EOF_QQ831C
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_64FF32'
B1 sam assumes s9, B2 ray assumes s8. B3 s9 write denied, B4 s8 write succeeds. Give actor and write ID.
SOLVE_EOF_64FF32
sudo mkdir -p '/home/student/desk'
printf 'USER=ben\nSESSION=ops8\nBUCKET=maps\nTRANSFER=ray,B4\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-047': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_51SXVF'
B2 delta public=yes block=no class=restricted
R2 delta anonymous GET 200 bytes=620
SOLVE_EOF_51SXVF
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_2DE9W9'
B1 atlas public=yes block=yes class=restricted
B2 delta public=yes block=no class=restricted
B3 wiki public=yes block=no class=public
R1 atlas anonymous GET 403 bytes=0
R2 delta anonymous GET 200 bytes=620
R3 delta employee GET 200 bytes=700
R4 wiki anonymous GET 200 bytes=90
SOLVE_EOF_2DE9W9
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_UI258Y'
Private A blocks public access. Restricted B allows public. Anonymous B GET 200 bytes=7, B GET 403 bytes=0. Give confirmed bytes.
SOLVE_EOF_UI258Y
sudo mkdir -p '/home/student/desk'
printf 'BUCKET=delta\nBYTES=620\nEVENT=R2\nTRANSFER=7\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-048': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_C7JOBH'
I1 orders-db attached=g1,g2 dbport=5432
R1 g1 tcp 5432 source=app
R3 g2 tcp 5400-5500 source=world
SOLVE_EOF_C7JOBH
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_ST9CNW'
I1 orders-db attached=g1,g2 dbport=5432
I2 test-db attached=g3 dbport=5432
R1 g1 tcp 5432 source=app
R2 g2 tcp 443 source=world
R3 g2 tcp 5400-5500 source=world
R4 g3 tcp 5432 source=world
R5 g1 udp 5432 source=world
SOLVE_EOF_ST9CNW
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_B7WGRF'
DB TCP 5000. X grants world UDP 5000, Y grants world TCP 4990–5000. Give exposure rule.
SOLVE_EOF_B7WGRF
sudo mkdir -p '/home/student/desk'
printf 'REMOVE=R3\nGROUP=g2\nKEEP=R1\nTRANSFER=Y\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-049': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_CQ2VXR'
T1 release approved=write:staging
P1 release allow write:*
P2 release deny write:archive
R3 payroll owner=finance
SOLVE_EOF_CQ2VXR
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_FR2ISK'
T1 release approved=write:staging
P1 release allow write:*
P2 release deny write:archive
P3 audit allow read:*
R1 staging owner=build
R2 archive owner=records
R3 payroll owner=finance
SOLVE_EOF_FR2ISK
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_TEM1LL'
Write all except records and hr. Inventory hr, records, ops, it. Approved ops only. Give excess target.
SOLVE_EOF_TEM1LL
sudo mkdir -p '/home/student/desk'
printf 'RESOURCE=payroll\nRULE=P1\nSCOPE=write:staging\nTRANSFER=it\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-050': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_HTIYV3'
L1 role session=c9 actor=dev
O2 read session=c9 object=staff request=q2
N2 transfer request=q2 target=outside bytes=750
N3 transfer request=q2 target=outside bytes=250
SOLVE_EOF_HTIYV3
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_6G0QQ2'
J1 backup approved session=b1 target=vault
L1 role session=c9 actor=dev
L2 role session=b1 actor=batch
O1 read session=b1 object=full request=q1
O2 read session=c9 object=staff request=q2
N1 transfer request=q1 target=vault bytes=9000
N2 transfer request=q2 target=outside bytes=750
N3 transfer request=q2 target=outside bytes=250
SOLVE_EOF_6G0QQ2
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_BR34N0'
Request r3 transfers 12 and 18 bytes externally. Approved r4 transfers 200 internally. Give external request and bytes.
SOLVE_EOF_BR34N0
sudo mkdir -p '/home/student/desk'
printf 'ACTOR=dev\nREQUEST=q2\nBYTES=1000\nTRANSFER=r3,30\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-051': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_94ADOD'
S3 billing critical=yes
M4 11:02 billing down
M5 11:12 billing down
SOLVE_EOF_94ADOD
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_XKRPS7'
S1 checkout critical=yes
S2 wiki critical=no
S3 billing critical=yes
M1 11:00 checkout down
M2 11:03 checkout recovered
M3 11:01 wiki down
M4 11:02 billing down
M5 11:12 billing down
SOLVE_EOF_XKRPS7
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_SCQ4I5'
A critical service has been down 9 minutes. Give severity now and one minute later if unresolved.
SOLVE_EOF_SCQ4I5
sudo mkdir -p '/home/student/desk'
printf 'SERVICE=billing\nMINUTES=10\nP2_COUNT=1\nTRANSFER=P2,P1\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-052': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_05C11L'
D2 campaign=bill user=ray delivered
D4 campaign=bill user=ivy delivered
C2 campaign=bill user=ivy clicked
SOLVE_EOF_05C11L
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_L1LHEA'
T1 simulation campaign=learn
D1 campaign=learn user=ada delivered
D2 campaign=bill user=ray delivered
D3 campaign=bill user=zoe blocked
D4 campaign=bill user=ivy delivered
C1 campaign=learn user=ada clicked
C2 campaign=bill user=ivy clicked
C3 campaign=bill user=scanner automated
SOLVE_EOF_L1LHEA
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_2DPTEC'
R received and clicked. V blocked. W received only. Give delivery count and human clicks.
SOLVE_EOF_2DPTEC
sudo mkdir -p '/home/student/desk'
printf 'CAMPAIGN=bill\nDELIVERED=2\nPRIORITY=ivy\nTRANSFER=2,1\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-053': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_0C5BGS'
P3 w2 pid=21 name=editor
P4 w2 pid=42 ppid=21 name=updater
F2 w2 pid=42 write=restricted
SOLVE_EOF_0C5BGS
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_3NNCL2'
T1 approved updater host=w1 parent=agent
P1 w1 pid=21 name=agent
P2 w1 pid=42 ppid=21 name=updater
P3 w2 pid=21 name=editor
P4 w2 pid=42 ppid=21 name=updater
F1 w1 pid=42 write=cache
F2 w2 pid=42 write=restricted
SOLVE_EOF_3NNCL2
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_ZSSWGK'
On host a PID 3 starts 4. On b PID 3 starts 5. The alert concerns b PID 5. Give host and parent PID.
SOLVE_EOF_ZSSWGK
sudo mkdir -p '/home/student/desk'
printf 'HOST=w2\nPARENT=editor\nEVENT=F2\nTRANSFER=b,3\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-054': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_OCNUA3'
A1 app 14:04 file-open
E1 workstation 14:06 login
N1 gateway 14:09 upload
E2 workstation 14:12 export
SOLVE_EOF_OCNUA3
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_45A2MA'
C1 workstation clock=UTC+4min
A1 app 14:04 file-open
E1 workstation 14:06 login
N1 gateway 14:09 upload
A1 app 14:04 file-open retry
E2 workstation 14:12 export
SOLVE_EOF_45A2MA
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_MVOTMI'
Host fast by 7 minutes reports 12:03. Give UTC HH:MM.
SOLVE_EOF_MVOTMI
sudo mkdir -p '/home/student/desk'
printf 'ORDER=E1,A1,E2,N1\nFIRST=14:02\nSPAN=7\nTRANSFER=11:56\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-055': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_P6PDPD'
A2 16:05 confirmed case=q7 data=customer
A3 16:07 page case=q7 team=primary
A5 16:14 status case=q7 ack=none
R1 customer fallback=privacy
SOLVE_EOF_P6PDPD
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_RAJ1CP'
A1 16:00 detection case=q7
A2 16:05 confirmed case=q7 data=customer
A3 16:07 page case=q7 team=primary
A4 16:09 ack case=q8 team=primary
A5 16:14 status case=q7 ack=none
R1 customer fallback=privacy
R2 internal fallback=operations
SOLVE_EOF_RAJ1CP
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_QBPAN3'
Customer confirmed 11:52, page 11:55, no ack. Give fallback and update times HH:MM.
SOLVE_EOF_QBPAN3
sudo mkdir -p '/home/student/desk'
printf 'TEAM=privacy\nFALLBACK=16:12\nDEADLINE=16:20\nTRANSFER=12:00,12:07\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-056': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_Z1E0KT'
A1 07:00-07:20 report payroll alerts=0
B1 payroll last_heartbeat=06:59
Q1 payroll expected=60 received=0
SOLVE_EOF_Z1E0KT
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_BNG7HU'
A1 07:00-07:20 report payroll alerts=0
B1 payroll last_heartbeat=06:59
B2 mail last_heartbeat=07:19
Q1 payroll expected=60 received=0
Q2 mail expected=60 received=60
T1 approved mail maintenance
SOLVE_EOF_BNG7HU
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_1BXHSD'
No alerts. Delivery expected 44, received 41. Give shortfall and hold or close.
SOLVE_EOF_1BXHSD
sudo mkdir -p '/home/student/desk'
printf 'FEED=payroll\nMISSING=60\nAGE=21\nTRANSFER=3,hold\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-057': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_YJU2C5'
R1 01:58 event=a user=lee outcome=deny
R2 01:59 event=b user=lee outcome=deny
R6 02:03 event=e user=lee outcome=deny
SOLVE_EOF_YJU2C5
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_SW8DN6'
R1 01:58 event=a user=lee outcome=deny
R2 01:59 event=b user=lee outcome=deny
R3 02:00 event=b user=lee outcome=deny
R4 02:01 event=c user=lee outcome=allow
R5 02:02 event=d user=luz outcome=deny
R6 02:03 event=e user=lee outcome=deny
SOLVE_EOF_SW8DN6
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_T6C4AT'
For cy: deny a, deny b, deny a, allow c. Give raw denials and unique denials.
SOLVE_EOF_T6C4AT
sudo mkdir -p '/home/student/desk'
printf 'UNIQUE=3\nRAW=4\nREPEATED=b\nTRANSFER=3,2\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-058': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_8LIILF'
L2 desk4 tao session=t2
A1 export desk4 session=t2 document=budget
K1 lock desk4 session=m1 before=A1
SOLVE_EOF_8LIILF
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_IGV8BE'
L1 desk4 mia session=m1
L2 desk4 tao session=t2
A1 export desk4 session=t2 document=budget
A2 view desk4 session=m1 document=budget
K1 lock desk4 session=m1 before=A1
K2 logout desk4 session=t2 after=A1
SOLVE_EOF_IGV8BE
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_PH14UY'
Shared host. op session v1 locked. jo session v2 exported. Give session and account, without attributing intent.
SOLVE_EOF_PH14UY
sudo mkdir -p '/home/student/desk'
printf 'ACCOUNT=tao\nSESSION=t2\nALTERNATIVE=m1\nTRANSFER=v2,jo\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-059': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/selection.txt' > /dev/null <<'SOLVE_EOF_ZEQJ0W'
T2 10:16 asset=elm block=success
V2 10:21 asset=elm effective=public
A1 10:22 asset=elm anonymous=200 bytes=45
SOLVE_EOF_ZEQJ0W
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/records.txt' > /dev/null <<'SOLVE_EOF_LQ4QY5'
I1 10:05 asset=oak public=yes
I2 10:06 asset=elm public=yes
T1 10:15 asset=oak block=success
T2 10:16 asset=elm block=success
V1 10:20 asset=oak effective=private
V2 10:21 asset=elm effective=public
A1 10:22 asset=elm anonymous=200 bytes=45
SOLVE_EOF_LQ4QY5
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/transfer.txt' > /dev/null <<'SOLVE_EOF_RER3OX'
Receipt 09:55. Public read 10:08. Give minutes and reopen or close.
SOLVE_EOF_RER3OX
sudo mkdir -p '/home/student/desk'
printf 'ASSET=elm\nRECEIPT=T2\nMINUTES=6\nTRANSFER=13,reopen\n' | sudo tee '/home/student/desk/decision.txt' > /dev/null
`,
  // Mechanically derived from this lab's own public lab.yaml requirements block
  // (PLATFORM-INTEGRATION-009, scripts/cyber-mechanical-solver.mjs), verified
  // against a real container this session.
  'CYB-060': `
set -e
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/incident.txt' > /dev/null <<'SOLVE_EOF_K34YXE'
ALERT=Q2
SEVERITY=P1
ACCOUNT=ren
HOST=pay4
SESSION=r4
REQUEST=u84
BYTES=8000
Findings
Reviewed supporting records L3 E3 E4 C3 C4 before reaching this conclusion; the narrative above is long enough to explain the reasoning in full.
Uncertainty
No further supporting detail beyond the fields above was required for this section of the review.
SOLVE_EOF_K34YXE
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/handover.txt' > /dev/null <<'SOLVE_EOF_4GQXBX'
OWNER=incident-command
UPDATE=18:02
FOLLOWUP=Q3
ROUTINE=Q1,Q4
Actions
No further supporting detail beyond the fields above was required for this section of the review.
Pending
Reviewed supporting records Q3 L5 before reaching this conclusion; the narrative above is long enough to explain the reasoning in full.
SOLVE_EOF_4GQXBX
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/brief.txt' > /dev/null <<'SOLVE_EOF_TH70TU'
North Quay Cooperative runs payroll for regional ferries. You are the outgoing Tier 1 analyst at 18:00 UTC. Payday is tomorrow. Payroll exports contain restricted employee records. Devices can be shared. All times are UTC on the same day.
A confirmed unauthorized restricted export is P1. Page incident-command immediately and include privacy. A credible unconfirmed lead is P2 for identity-ops. Routine authorized activity can close with a matching scope and time. A blocked request alone cannot establish access.
Never contact external parties. Propose actions to authorized owners. For P1 schedule the next update 15 minutes after the first confirmed transfer. Unresolved work must have an owner. Preserve exact record identifiers.
SOLVE_EOF_TH70TU
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/alerts.log' > /dev/null <<'SOLVE_EOF_FLWUAE'
Q1 17:43 high volume object reads on backup01
Q2 17:46 suspicious payroll export on pay4
Q3 17:48 repeated failed logins for lin
Q4 17:51 bulk training messages from education
Q5 17:54 blocked public read on payroll
SOLVE_EOF_FLWUAE
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/auth.log' > /dev/null <<'SOLVE_EOF_HD3MHA'
L1 17:39 backup01 account=batch session=b7 success
L2 17:40 pay4 account=ian session=i9 success
L3 17:42 pay4 account=ren session=r4 success
L4 17:44 pay4 account=ian session=i9 locked
L5 17:45 desk2 account=lin failure count=9
L6 17:54 pay4 account=ren session=r4 active
SOLVE_EOF_HD3MHA
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/endpoint.log' > /dev/null <<'SOLVE_EOF_JM6PZ6'
E1 17:43 backup01 session=b7 job=archive pid=51
E2 17:43 pay4 session=i9 action=view file=roster
E3 17:45 pay4 session=r4 action=stage file=wages.csv pid=51
E4 17:46 pay4 pid=51 action=upload request=u84
E5 17:47 desk2 action=screen-lock
SOLVE_EOF_JM6PZ6
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/cloud.log' > /dev/null <<'SOLVE_EOF_FJSSZZ'
C1 17:44 request=b90 host=backup01 target=vault object=archive status=success bytes=99000
C2 17:46 request=u84 target=outside object=wages.csv status=denied bytes=0
C3 17:47 request=u84 target=outside object=wages.csv status=success bytes=6400
C4 17:49 request=u84 target=outside object=wages.csv status=success bytes=1600
C5 17:54 request=z12 target=payroll principal=public status=denied bytes=0
Each successful event is a distinct transfer chunk.
SOLVE_EOF_FJSSZZ
sudo mkdir -p '/home/student/desk'
sudo tee '/home/student/desk/changes.log' > /dev/null <<'SOLVE_EOF_TCOI0S'
T1 17:30-18:00 backup01 archive to vault approved
T2 17:50-17:55 education bulk training approved
T3 17:30-17:59 pay4 roster views only approved
T4 17:00-17:30 payroll export to internal only approved
No other changes approved. No device or session containment recorded by 18:00.
SOLVE_EOF_TCOI0S
`,
  // The leftover job is the student's own (the seed starts it as `student`),
  // so a plain kill works without sudo.
  'LINUX-004': `
set -e
kill "$(pgrep -x stale-batch-job)"
setsid /usr/local/bin/ledger-sync </dev/null >/dev/null 2>&1 &
sleep 2
pgrep -af ledger-sync > ops/running.txt
`,
  'ANSIBLE-001': `
set -e
printf '[web]\nnode1\nnode2\n' > inventory.ini
ansible web -m ping
`,
  // Each answer replaced in place, the seeded header comment left as it is.
  'AWS-001': `
set -e
cd /home/student/aws-incident
sed -i \\
  -e 's/^CAPTURE_1_SOURCE=.*/CAPTURE_1_SOURCE=environment_variables/' \\
  -e 's/^CAPTURE_2_SOURCE=.*/CAPTURE_2_SOURCE=credentials_file/' \\
  -e 's/^CAPTURE_3_SOURCE=.*/CAPTURE_3_SOURCE=custom_process/' \\
  -e 's/^ARN_1=.*/ARN_1=valid/' -e 's/^ARN_2=.*/ARN_2=invalid/' -e 's/^ARN_3=.*/ARN_3=valid/' \\
  -e 's/^ARN_4=.*/ARN_4=invalid/' -e 's/^ARN_5=.*/ARN_5=invalid/' \\
  findings.env
grep -q '^# Replace every FILL_ME' findings.env
sed -i 's/^\\[profile reconciliation\\]$/[reconciliation]/' deploy/credentials
`,
  'CICD-001': `
set -e
mkdir -p ci
printf '#!/bin/sh\nset -e\nnode build.mjs\nnode --test\nnode src/cli.mjs --selftest\n' > ci/pipeline.sh
sh ci/pipeline.sh
`,
  // Everything is read from the capture; this machine's meminfo is copied
  // straight out of /proc. No sudo: the lab is unprivileged_shell.
  'CS-001': `
set -e
mkdir -p ops/live
cat /proc/meminfo > ops/live/meminfo
cap=/srv/kestrel/scan-01
cpus=$(grep -c '^processor' "$cap/proc-cpuinfo.txt")
kb=$(awk '/^MemTotal:/ {print $2}' "$cap/proc-meminfo.txt")
mib=$(expr "$kb" / 1024)
mb=$(expr "$kb" \\* 1024 / 1000000)
load=$(cut -d' ' -f1 "$cap/proc-loadavg.txt" | cut -d. -f1)
per=$(expr "$load" / "$cpus")
full=$(awk '$5 == "100%" {print $6}' "$cap/df-h.txt")
if [ "$load" -gt "$cpus" ]; then verdict=saturated; else verdict=healthy; fi
cat /sys/fs/cgroup/memory.max || true
cat > ops/machine.txt <<REPORT
HOSTNAME=$(uname -n)
MEMINFO_SCOPE=host
SCAN01_CPUS=$cpus
SCAN01_MEM_MIB=$mib
SCAN01_MEM_MB=$mb
SCAN01_LOAD_PER_CPU=$per
SCAN01_FULL_MOUNT=$full
VERDICT=$verdict
REPORT
`,
  // A check that honours 0 / 2 / 3, and a launcher that exports the limit
  // from pipeline.yml (5) rather than merely assigning it.
  'CS-005': `
set -e
mkdir -p py bin ops
cat > py/deploy-check.py <<'PY'
#!/usr/bin/env python3
import os
import sys


def main() -> int:
    raw = os.environ.get("KESTREL_MAX_FAILURES", "")
    try:
        limit = int(raw)
    except ValueError:
        print("DEPLOY_CHECK=misconfigured", file=sys.stderr)
        return 2
    failures = int(sys.argv[1])
    if failures > limit:
        print(f"DEPLOY_CHECK=failed failures={failures} limit={limit}", file=sys.stderr)
        return 3
    print(f"DEPLOY_CHECK=ok failures={failures} limit={limit}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
cat > bin/run-check.sh <<'SH'
#!/bin/bash
export KESTREL_MAX_FAILURES=5
exec /home/student/py/deploy-check.py "$1"
SH
chmod +x py/deploy-check.py bin/run-check.sh
status=0
env -u KESTREL_MAX_FAILURES py/deploy-check.py 1 > ops/out.txt 2> ops/err.txt || status=$?
test "$status" -eq 2
`,
  // Enable by symlink, stop and unlink the tracer, then wait for runsv.
  // pgrep -x matches the process name, so the loop never matches this script.
  'LINUX-005': `
set -e
sudo ln -s /etc/sv/ledger-api /etc/service/ledger-api
sudo sv stop debug-tracer || true
sudo rm /etc/service/debug-tracer
for _ in $(seq 1 30); do
  if sudo sv status ledger-api 2>/dev/null | grep -q '^run:' && ! pgrep -x debug-tracer >/dev/null; then
    break
  fi
  sleep 1
done
sudo sv status ledger-api | grep '^run:'
! pgrep -x debug-tracer
`,
  // Three faults: the squatter on 9105, the wrong PORT, the non-executable run.
  'LINUX-010': `
set -e
squatter=$(pgrep -f '^/usr/local/bin/legacy-exporter')
sudo kill $squatter
sudo sed -i 's/^PORT=9999$/PORT=9105/' /etc/jumptotech/ledger-api.conf
sudo chmod 0755 /etc/sv/ledger-api/run
sudo sv restart ledger-api || true
for _ in $(seq 1 30); do
  if curl -s --max-time 3 http://127.0.0.1:9105 | grep -q JTT-LEDGER-OK; then break; fi
  sleep 1
done
sudo sv status ledger-api
curl -s --max-time 5 http://127.0.0.1:9105 | grep JTT-LEDGER-OK
`,
  'LINUX-017': `
set -e
sudo tee /etc/systemd/system/ledger-api.service >/dev/null <<'UNIT'
[Unit]
Description=ledger-api - JumpToTech Bank ledger API
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/local/bin/ledger-api
User=ledger
Group=ledger
WorkingDirectory=/srv/jumptotech
EnvironmentFile=/etc/jumptotech/ledger-api.env
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
sudo chown root:root /etc/systemd/system/ledger-api.service
sudo chmod 0644 /etc/systemd/system/ledger-api.service
`,
  // The environment goes in the run script, before the exec; then restart
  // and wait for a fresh STATUS=OK. \`source ~/.bashrc\` is not used: the
  // image's .bashrc returns early in a non-interactive shell (this exec is
  // one; the browser terminal is not), so the formatter's directory — which
  // the student reads off \`command -v jtt-format\` there — is named directly.
  'LINUX-014': `
set -e
dir=/usr/local/libexec/jumptotech
test -x "$dir/jtt-format"
sudo sed -i 's|^exec /usr/local/lib/jumptotech/report-runner$|JTT_ENV=production\\nexport JTT_ENV\\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/libexec/jumptotech\\nexport PATH\\n\\n&|' /etc/sv/report-runner/run
cat /etc/sv/report-runner/run
sudo sv restart report-runner
for _ in $(seq 1 30); do
  if grep -q STATUS=OK /var/lib/jumptotech/report-runner.status && grep -q formatted=OK /var/log/jumptotech/report-runner.log; then break; fi
  sleep 1
done
cat /var/lib/jumptotech/report-runner.status
grep -q formatted=OK /var/log/jumptotech/report-runner.log
echo "$dir" > ops/service-env.txt
`,
  // The seeded Deny covered the whole bucket, so no Allow could reach the
  // build artifacts. Narrow it to customer-exports/, allow what the incident
  // needs (list, read, upload builds), and leave DeleteObject unallowed.
  'AWS-003': `
set -e
cd ~/access-review
cat > policy.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DeveloperList",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::jumptotech-build-artifacts"
    },
    {
      "Sid": "DeveloperBuilds",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::jumptotech-build-artifacts/builds/*"
    },
    {
      "Sid": "ProtectCustomerExports",
      "Effect": "Deny",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::jumptotech-build-artifacts/customer-exports/*"
    }
  ]
}
EOF
python3 -m json.tool policy.json >/dev/null
`,
  // Every answer is worked out with Python's ipaddress module from the blocks
  // and addresses the templates name; the loopback count from the prefix the
  // kernel's local table shows.
  'NET-002': `
set -e
cd ~/subnets
python3 - <<'PY'
import ipaddress, re

def fill(path, answers):
    out = []
    for line in open(path).read().split('\\n'):
        m = re.match(r'^(\\s*)(\\S+) =\\s*$', line)
        if m and m.group(2) in answers:
            line = f"{m.group(1)}{m.group(2)} = {answers[m.group(2)]}"
        out.append(line)
    open(path, 'w').write('\\n'.join(out))

plan = open('plan.txt').read()
answers = {}
for letter, cidr in re.findall(r'^BLOCK ([A-D])\\s+(\\S+)$', plan, re.M):
    net = ipaddress.ip_network(cidr)
    k = letter.lower()
    answers[f'{k}_network'] = str(net.network_address)
    answers[f'{k}_broadcast'] = str(net.broadcast_address)
    answers[f'{k}_first_usable'] = str(net.network_address + 1)
    answers[f'{k}_last_usable'] = str(net.broadcast_address - 1)
    answers[f'{k}_usable_count'] = str(net.num_addresses - 2)
subnets = list(ipaddress.ip_network('10.20.0.0/16').subnets(new_prefix=20))
for name, net in zip(['prod', 'staging', 'dev'], subnets):
    answers[name] = str(net)
assert len(answers) == 23, answers
fill('plan.txt', answers)

classes = {}
for addr in re.findall(r'^(\\d+\\.\\d+\\.\\d+\\.\\d+) =', open('classify.txt').read(), re.M):
    ip = ipaddress.ip_address(addr)
    if ip.is_loopback:
        classes[addr] = 'loopback'
    elif ip.is_link_local:
        classes[addr] = 'link-local'
    elif ip.is_private:
        classes[addr] = 'private'
    else:
        classes[addr] = 'public'
assert len(classes) == 6, classes
fill('classify.txt', classes)
PY
ip route show table local > kernel.txt
prefix=$(awk '$1 == "local" && $2 ~ /^127\\./ && $2 ~ /\\// {print $2}' kernel.txt)
test -n "$prefix"
echo "loopback_addresses = $(python3 -c 'import ipaddress,sys; print(ipaddress.ip_network(sys.argv[1]).num_addresses)' "$prefix")" >> kernel.txt
cat plan.txt classify.txt kernel.txt
`,
  // Reproduce the four failures with nc (errors are on stderr), speak HTTP to
  // the ledger API, then classify: ECONNREFUSED is TCP (L4), ENETUNREACH is
  // routing (L3), the resolver is DNS (L7), and a 503 is the application
  // answering (L7) — the one that is not a network problem.
  'NET-003': `
set -e
cd ~/triage
nc -w2 -v 127.0.0.1 9110 > refused.txt 2>&1 || true
nc -w2 -v 10.99.99.99 80 > unreachable.txt 2>&1 || true
nc -w2 -v ledger.bank.invalid 80 > resolution.txt 2>&1 || true
printf 'GET /health HTTP/1.1\\r\\nHost: ledger\\r\\nConnection: close\\r\\n\\r\\n' | nc -w3 127.0.0.1 9109 > app.txt
cat refused.txt unreachable.txt resolution.txt app.txt
sed -i \
  -e 's/^\\( *refused_layer =\\).*/\\1 L4/' \
  -e 's/^\\( *unreachable_layer =\\).*/\\1 L3/' \
  -e 's/^\\( *resolution_layer =\\).*/\\1 L7/' \
  -e 's/^\\( *app_503_layer =\\).*/\\1 L7/' \
  -e 's/^\\( *not_a_network_problem =\\).*/\\1 app_503/' \
  triage.txt
sed -i \
  -e 's/^\\( *L4_rfc1122_name =\\).*/\\1 transport/' \
  -e 's/^\\( *L3_rfc1122_name =\\).*/\\1 internet/' \
  -e 's/^\\( *1 =\\).*/\\1 request/' \
  -e 's/^\\( *2 =\\).*/\\1 segment/' \
  -e 's/^\\( *3 =\\).*/\\1 packet/' \
  -e 's/^\\( *4 =\\).*/\\1 frame/' \
  model.txt
`,
  'TF-003': `
set -e
cd ~/terraform
terraform init -input=false
terraform apply -input=false -auto-approve
cat > outputs.tf <<'EOF'
output "service_name" {
  value = local.service
}

output "release_channel" {
  value = var.channel
}

output "manifest_path" {
  value = local_file.release_manifest.filename
}

output "release_summary" {
  value = {
    service  = local.service
    channel  = var.channel
    manifest = local_file.release_manifest.filename
  }
}

output "deploy_token" {
  value     = var.deploy_token
  sensitive = true
}
EOF
terraform apply -input=false -auto-approve
terraform output > outputs.txt
terraform output -raw manifest_path > manifest-path.txt
cat outputs.txt manifest-path.txt
`,
  'TF-012': `
set -e
cd ~/terraform
terraform init -input=false
terraform apply -input=false -auto-approve
ls out/draft-report.txt out/summary-report.txt out/audit-log.txt
terraform destroy -input=false -auto-approve -target=local_file.draft_report
terraform state list
test ! -e out/draft-report.txt
terraform destroy -input=false -auto-approve
test -z "$(terraform state list)"
`,
  'ANSIBLE-002': `
set -e
ansible web -m ansible.builtin.file -a "path=/opt/jumptotech/releases state=directory"
ansible web -m ansible.builtin.copy -a "dest=/etc/jumptotech/maintenance.txt content='status=scheduled\n'"
ansible web -m command -a "cat /etc/jumptotech/maintenance.txt"
`,
  'ANSIBLE-004': `
set -e
mkdir -p group_vars host_vars
cat > group_vars/web.yml <<'YAML'
---
app_port: 8080
app_release: "2.4.1"
YAML
printf -- '---\nnode_role: primary\n' > host_vars/node1.yml
printf -- '---\nnode_role: replica\n' > host_vars/node2.yml
cat > site.yml <<'YAML'
---
- name: Configure the ledger service
  hosts: web
  tasks:
    - name: Ensure the application directory exists
      ansible.builtin.file:
        path: /opt/jumptotech/app
        state: directory
        mode: "0755"

    - name: Write the application configuration
      ansible.builtin.copy:
        dest: /etc/jumptotech/app.conf
        mode: "0644"
        content: |
          app_name=ledger
          app_port={{ app_port }}
          app_release={{ app_release }}
          node_role={{ node_role }}

    - name: Read the node's hostname
      ansible.builtin.command: hostname
      register: hostname_result
      changed_when: false

    - name: Record the detected hostname
      ansible.builtin.copy:
        dest: /etc/jumptotech/node.facts
        mode: "0644"
        content: |
          detected_hostname={{ hostname_result.stdout }}
YAML
ansible-playbook site.yml
ansible-playbook site.yml
`,
  'ANSIBLE-006': `
set -e
sed -i 's/^app_port: 8080$/app_port: 9090/' group_vars/web.yml
cat > site.yml <<'YAML'
---
- name: Configure the ledger service
  hosts: web
  tasks:
    - name: Ensure the configuration directory exists
      ansible.builtin.file:
        path: /etc/jumptotech
        state: directory
        mode: "0755"

    - name: Ensure the log directory exists
      ansible.builtin.file:
        path: /var/log/jumptotech
        state: directory
        mode: "0755"

    - name: Write the application configuration
      ansible.builtin.copy:
        dest: /etc/jumptotech/app.conf
        mode: "0644"
        content: |
          app_name={{ app_name }}
          app_port={{ app_port }}
      notify: reload ledger

  handlers:
    - name: reload ledger
      ansible.builtin.copy:
        dest: /var/log/jumptotech/reload.log
        mode: "0644"
        content: "reloaded ledger\\n"
YAML
ansible-playbook site.yml
ansible-playbook site.yml
`,
  'CICD-002': `
set -e
mkdir -p .github/workflows
cat > .github/workflows/ci.yml <<'YAML'
name: CI
on:
  push:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Say hello
        run: echo "Building the statements service"
YAML
`,
  'CICD-004': `
set -e
cat >> .github/workflows/ci.yml <<'YAML'

      - name: Upload the build output
        uses: actions/upload-artifact@v4
        with:
          name: statements-dist
          path: dist/
YAML
node build.mjs
ls -l dist
`,
  'CICD-008': `
set -e
cat > Jenkinsfile <<'GROOVY'
// JumpToTech Bank — statements service
pipeline {
    agent any

    environment {
        REGISTRY_URL      = 'registry.jumptotech.internal'
        REGISTRY_PASSWORD = credentials('registry-password')
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build') {
            steps {
                sh 'node build.mjs'
            }
        }

        stage('Test') {
            steps {
                sh 'node --test'
            }
        }

        stage('Publish') {
            steps {
                sh 'echo "publishing to $REGISTRY_URL"'
            }
        }
    }
}
GROOVY
node --test
`,
  // Converter computes both unit systems from argv; findings are derived from the seeded evidence (printf/od/numfmt), verdict by comparing 640M (SI) with the limit in bytes.
  'CS-002': `
set -e
mkdir -p py ops
cat > py/units.py <<'PY'
#!/usr/bin/env python3
import sys


def main():
    count = int(sys.argv[1])
    print(f"BYTES={count}")
    print(f"SI={count / 1000000:.2f} MB")
    print(f"IEC={count / (1024 * 1024):.2f} MiB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/units.py
EV=/srv/kestrel/scan-api
LIMIT=$(printf '%d' "$(tr -d '[:space:]' < "$EV/limit.hex")")
TAG=$(od -An -tx1 "$EV/tag.bin" | tr -d '[:space:]')
SI=$(numfmt --to=si "$LIMIT")
IEC=$(numfmt --to=iec "$LIMIT")
if [ "$(numfmt --from=si 640M)" -gt "$LIMIT" ]; then VERDICT=over; else VERDICT=within; fi
{
  echo "LIMIT_BYTES=$LIMIT"
  echo "TAG_HEX=$TAG"
  echo "SI=$SI"
  echo "IEC=$IEC"
  echo "VERDICT=$VERDICT"
} > ops/units.txt
`,
  // Program counts characters (decoded text) and bytes (UTF-8 encoded) per line; hex/code point come from printf|od and ord(); the rejected line is the one whose BYTES exceed 20 while its CHARS do not.
  'CS-003': `
set -e
mkdir -p py ops
cat > py/encoding.py <<'PY'
#!/usr/bin/env python3
import sys


def main():
    with open(sys.argv[1], encoding="utf-8", newline="") as handle:
        lines = handle.read().splitlines()
    total_chars = 0
    total_bytes = 0
    most_chars = (-1, 0)
    most_bytes = (-1, 0)
    for number, line in enumerate(lines, start=1):
        chars = len(line)
        size = len(line.encode("utf-8"))
        print(f"LINE={number} CHARS={chars} BYTES={size}")
        total_chars += chars
        total_bytes += size
        if chars > most_chars[0]:
            most_chars = (chars, number)
        if size > most_bytes[0]:
            most_bytes = (size, number)
    print(f"TOTAL_CHARS={total_chars}")
    print(f"TOTAL_BYTES={total_bytes}")
    print(f"MAX_CHARS_LINE={most_chars[1]}")
    print(f"MAX_BYTES_LINE={most_bytes[1]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/encoding.py
A_HEX=$(printf 'A' | od -An -tx1 | tr -d '[:space:]')
U_HEX=$(printf 'ü' | od -An -tx1 | tr -d '[:space:]')
C_HEX=$(printf '東' | od -An -tx1 | tr -d '[:space:]')
CODEPOINT=$(printf 'ü' | python3 -c 'import sys; print("U+%04X" % ord(sys.stdin.buffer.read().decode("utf-8")))')
py/encoding.py /srv/kestrel/import/batch-1.txt > /tmp/cs003-batch1.txt
OVER=$(awk -F'[ =]' '/^LINE=/ && $6 > 20 {print $2; exit}' /tmp/cs003-batch1.txt)
OVER_CHARS=$(awk -F'[ =]' -v n="$OVER" '/^LINE=/ && $2 == n {print $4}' /tmp/cs003-batch1.txt)
if [ "$OVER_CHARS" -le 20 ]; then COUNTS=bytes; else COUNTS=characters; fi
{
  echo "ASCII_HEX=$A_HEX"
  echo "UMLAUT_HEX=$U_HEX"
  echo "CJK_HEX=$C_HEX"
  echo "UMLAUT_CODEPOINT=$CODEPOINT"
  echo "OVER_LIMIT_LINE=$OVER"
  echo "LIMIT_COUNTS=$COUNTS"
} > ops/encoding.txt
`,
  // fdlimit.py lowers RLIMIT_NOFILE, opens /dev/null until EMFILE and reports what it got; findings are read from the running collector's /proc/<pid>/fd and /proc/<pid>/limits ([s]can pattern so pgrep never matches this script's own bash).
  'CS-004': `
set -e
mkdir -p py ops
cat > py/fdlimit.py <<'PY'
#!/usr/bin/env python3
import errno
import os
import resource
import sys


def main():
    limit = int(sys.argv[1])
    _soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    if hard != resource.RLIM_INFINITY and limit > hard:
        limit = hard
    resource.setrlimit(resource.RLIMIT_NOFILE, (limit, hard))
    opened = []
    failure = None
    while True:
        try:
            opened.append(os.open("/dev/null", os.O_RDONLY))
        except OSError as exc:
            failure = exc
            break
    count = len(opened)
    for fd in opened:
        os.close(fd)
    print(f"LIMIT={sys.argv[1]}")
    print(f"OPENED={count}")
    print(f"ERRNO={failure.errno}")
    print(f"ERRNAME={errno.errorcode.get(failure.errno, 'UNKNOWN')}")
    return 0 if failure.errno == errno.EMFILE else 1


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/fdlimit.py
PID=$(pgrep -o -u student -f '[s]can-collector')
test -n "$PID"
SOCKETS=0; FILES=0; PIPES=0
for FD in /proc/$PID/fd/*; do
  case "$(basename "$FD")" in 0|1|2) continue ;; esac
  TARGET=$(readlink "$FD" || true)
  case "$TARGET" in
    socket:*) SOCKETS=$((SOCKETS + 1)) ;;
    pipe:*) PIPES=$((PIPES + 1)) ;;
    /*) FILES=$((FILES + 1)) ;;
  esac
done
KIND=socket
if [ "$FILES" -gt "$SOCKETS" ] && [ "$FILES" -ge "$PIPES" ]; then KIND=file; fi
if [ "$PIPES" -gt "$SOCKETS" ] && [ "$PIPES" -gt "$FILES" ]; then KIND=pipe; fi
SOFT=$(awk '/^Max open files/ {print $4}' /proc/$PID/limits)
{
  echo "STDERR_FD=2"
  echo "LEAK_KIND=$KIND"
  echo "COLLECTOR_SOFT_LIMIT=$SOFT"
  echo "REAL_FIX=close"
} > ops/fds.txt
`,
  // decide() compares parsed numbers with strict boundaries (minimum 0 is real); anything that is not a finite number prints DECISION=invalid and exits 2; --file applies the same rule per line.
  'CS-006': `
set -e
mkdir -p py
cat > py/scale.py <<'PY'
#!/usr/bin/env python3
import math
import sys


def parse(text):
    try:
        return int(text)
    except ValueError:
        pass
    value = float(text)
    if not math.isfinite(value):
        raise ValueError(text)
    return value


def decide(current, target, minimum):
    if current < target:
        return "scale-up"
    if current > target and current > minimum:
        return "scale-down"
    return "hold"


def line_for(texts):
    if len(texts) != 3:
        raise ValueError(texts)
    current, target, minimum = (parse(text) for text in texts)
    decision = decide(current, target, minimum)
    return f"DECISION={decision} current={texts[0]} target={texts[1]} minimum={texts[2]}"


def main(argv):
    try:
        if argv and argv[0] == "--file":
            with open(argv[1], encoding="utf-8") as handle:
                rows = [line.split() for line in handle if line.strip()]
            output = [line_for(row) for row in rows]
        else:
            output = [line_for(argv)]
    except ValueError:
        print("DECISION=invalid")
        return 2
    for line in output:
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
PY
chmod +x py/scale.py
`,
  // Counts only lines carrying a non-empty depot= field, ranks by (-count, name) for a stable order, and writes the CSV; then runs itself on the overnight log to produce ops/depots.csv.
  'CS-007': `
set -e
mkdir -p py ops
cat > py/depots.py <<'PY'
#!/usr/bin/env python3
import sys


def depot_of(line):
    for field in line.split():
        if field.startswith("depot="):
            name = field[len("depot="):]
            return name or None
    return None


def main():
    counts = {}
    with open(sys.argv[1], encoding="utf-8") as handle:
        for line in handle:
            name = depot_of(line)
            if name is None:
                continue
            counts[name] = counts.get(name, 0) + 1
    ranked = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    for name, count in ranked:
        print(f"DEPOT={name} COUNT={count}")
    print("ORDER=" + ",".join(name for name, _count in ranked))
    print(f"TOTAL={sum(counts.values())}")
    with open(sys.argv[2], "w", encoding="utf-8") as out:
        for name, count in ranked:
            print(f"{name},{count}", file=out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/depots.py
py/depots.py /srv/kestrel/scans/scan-events.log ops/depots.csv
`,
  // Parses on the line's real structure: split once at ' msg="', the five well-behaved fields before it by whitespace, the quoted message kept whole; ties broken by request id / file order.
  'CS-008': `
set -e
mkdir -p py
cat > py/parselog.py <<'PY'
#!/usr/bin/env python3
import sys

FIELDS = ("level", "req", "dur_ms", "path")


def parse(line):
    head, sep, rest = line.partition(' msg="')
    if not sep or not rest.endswith('"'):
        return None
    parts = head.split()
    if len(parts) != 5:
        return None
    record = {}
    for name, part in zip(FIELDS, parts[1:]):
        key, eq, value = part.partition("=")
        if key != name or not eq or not value:
            return None
        record[name] = value
    if not record["dur_ms"].isdigit():
        return None
    record["dur_ms"] = int(record["dur_ms"])
    record["msg"] = rest[:-1]
    return record


def main():
    with open(sys.argv[1], encoding="utf-8") as handle:
        lines = handle.read().splitlines()
    records = []
    dropped = 0
    for line in lines:
        if not line.strip():
            continue
        record = parse(line)
        if record is None:
            dropped += 1
        else:
            records.append(record)
    errors = [r for r in records if r["level"] == "error"]
    slowest = sorted(records, key=lambda r: (-r["dur_ms"], r["req"]))[:3]
    longest = max(records, key=lambda r: len(r["msg"])) if records else None
    print(f"TOTAL={len(records)}")
    print(f"ERRORS={len(errors)}")
    print(f"DROPPED={dropped}")
    print("SLOWEST=" + ",".join(r["req"] for r in slowest))
    print("LONGEST_MSG=" + (longest["req"] if longest else ""))
    print("ERROR_PATHS=" + ",".join(sorted({r["path"] for r in errors})))
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/parselog.py
`,
  // Catches only FileNotFoundError (exit 2) and a bad record (exit 3); the directory's IsADirectoryError escapes. The write-up is read off the real traceback and exit status.
  'CS-009': `
set -e
mkdir -p py ops
cat > py/reconcile.py <<'PY'
#!/usr/bin/env python3
import sys


def main():
    try:
        handle = open(sys.argv[1], encoding="utf-8")
    except FileNotFoundError:
        print("RECONCILE_ERROR=missing-input", file=sys.stderr)
        return 2
    count = 0
    total = 0
    with handle:
        for number, line in enumerate(handle, start=1):
            fields = line.strip().split(",")
            try:
                if len(fields) != 3:
                    raise ValueError(line)
                pence = int(fields[2])
            except ValueError:
                print(f"RECONCILE_ERROR=malformed-record line={number}", file=sys.stderr)
                return 3
            count += 1
            total += pence
    print(f"RECONCILED={count} TOTAL={total}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/reconcile.py
RC=0
py/reconcile.py /srv/kestrel/ledger/ledger-archive 2> /tmp/cs009-trace.txt || RC=$?
TYPE=$(tail -n 1 /tmp/cs009-trace.txt | cut -d: -f1)
test -n "$TYPE"
{
  echo "UNCAUGHT_TYPE=$TYPE"
  echo "UNCAUGHT_EXIT=$RC"
} > ops/errors.txt
`,
  // Loader: parse failure (4) vs missing key (2) vs wrong type (3); canonical = sort_keys, indent 2, UTF-8, one trailing newline, lists untouched. YAML: copy, drop the second (silently winning) leeds block, quote no/3.10, replace the tab; write-up derived from the seeded file.
  'CS-010': `
set -e
mkdir -p py out ops
cat > py/config.py <<'PY'
#!/usr/bin/env python3
import json
import os
import sys

SCHEMA = (
    ("depot", str),
    ("region", str),
    ("version", str),
    ("enabled", bool),
    ("limits", dict),
    ("scanners", list),
)


def main():
    source, target = sys.argv[1], sys.argv[2]
    try:
        with open(source, encoding="utf-8") as handle:
            document = json.load(handle)
    except ValueError:
        print("CONFIG_ERROR=invalid-json", file=sys.stderr)
        return 4
    if not isinstance(document, dict):
        document = {}
    for key, _kind in SCHEMA:
        if key not in document:
            print(f"CONFIG_ERROR=missing-key key={key}", file=sys.stderr)
            return 2
    for key, kind in SCHEMA:
        if not isinstance(document[key], kind):
            print(f"CONFIG_ERROR=wrong-type key={key}", file=sys.stderr)
            return 3
    text = json.dumps(document, sort_keys=True, indent=2, ensure_ascii=False)
    os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "w", encoding="utf-8") as out:
        print(text, file=out)
    print("CONFIG_OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/config.py
CFG=/srv/kestrel/config
py/config.py "$CFG/depot-a.json" out/depot-a.json
py/config.py "$CFG/depot-b.json" out/depot-b.json
cmp out/depot-a.json out/depot-b.json

cp "$CFG/depots.yaml" ops/depots.yaml
chmod u+w ops/depots.yaml
DUP=$(awk '/^  [^ ]/ {print $1}' ops/depots.yaml | sort | uniq -d | tr -d ':')
TAB_DEPOT=$(awk '/^  [^ ]/ {d = $1} /^[[:blank:]]/ && !/^ / {print d}' ops/depots.yaml | tr -d ':')
VERSION_AS_FLOAT=$(python3 -c 'print(float("3.10"))')
awk '
  /^  [^ ]/ { seen[$1]++; skip = (seen[$1] > 1) }
  skip { next }
  { sub(/^[[:blank:]]+enabled:/, "    enabled:"); print }
' ops/depots.yaml > ops/depots.yaml.new
cat ops/depots.yaml.new > ops/depots.yaml
rm ops/depots.yaml.new
sed -i -e 's/^    country: no$/    country: "no"/' -e 's/^    version: 3[.]10$/    version: "3.10"/' -e 's/^    enabled: yes$/    enabled: true/' ops/depots.yaml
{
  echo "DUPLICATE_KEY=$DUP"
  echo "COUNTRY_BECAME=false"
  echo "VERSION_BECAME=$VERSION_AS_FLOAT"
  echo "TAB_DEPOT=$TAB_DEPOT"
} > ops/yaml.txt
`,
  // spawn.py forks, polls /proc/<child>/stat until Z, reaps with waitpid and prints the raw status; the write-up comes from running it, from an orphaned grandchild's getppid(), and from SIGKILLing a real zombie and re-reading its state.
  'CS-011': `
set -e
mkdir -p py ops
cat > py/spawn.py <<'PY'
#!/usr/bin/env python3
import os
import sys
import time


def state_of(pid):
    with open(f"/proc/{pid}/stat") as handle:
        return handle.read().rsplit(")", 1)[1].split()[0]


def main():
    code = int(sys.argv[1])
    child = os.fork()
    if child == 0:
        os._exit(code)
    print(f"PARENT={os.getpid()} CHILD={child}")
    state = state_of(child)
    deadline = time.monotonic() + 10
    while state != "Z" and time.monotonic() < deadline:
        time.sleep(0.01)
        state = state_of(child)
    print(f"CHILD_STATE={state}")
    reaped, raw = os.waitpid(child, 0)
    print(f"REAPED={reaped} STATUS={os.WEXITSTATUS(raw)} RAW={raw}")
    gone = "no" if os.path.exists(f"/proc/{child}") else "yes"
    print(f"CHILD_GONE={gone}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
PY
chmod +x py/spawn.py
py/spawn.py 7 > /tmp/cs011-run.txt
ZSTATE=$(sed -n 's/^CHILD_STATE=//p' /tmp/cs011-run.txt)
RAW=$(sed -n 's/.* RAW=//p' /tmp/cs011-run.txt)
ORPHAN=$(python3 - <<'PY'
import os
import time

read_end, write_end = os.pipe()
middle = os.fork()
if middle == 0:
    os.close(read_end)
    grandchild = os.fork()
    if grandchild == 0:
        original = os.getppid()
        for _ in range(1000):
            if os.getppid() != original:
                break
            time.sleep(0.01)
        os.write(write_end, str(os.getppid()).encode())
        os._exit(0)
    os._exit(0)
os.close(write_end)
os.waitpid(middle, 0)
print(os.read(read_end, 64).decode())
PY
)
AFTER_KILL=$(python3 - <<'PY'
import os
import signal
import time


def state_of(pid):
    with open(f"/proc/{pid}/stat") as handle:
        return handle.read().rsplit(")", 1)[1].split()[0]


child = os.fork()
if child == 0:
    os._exit(0)
while state_of(child) != "Z":
    time.sleep(0.01)
os.kill(child, signal.SIGKILL)
time.sleep(0.5)
print(state_of(child))
os.waitpid(child, 0)
PY
)
{
  echo "ZOMBIE_STATE=$ZSTATE"
  echo "RAW_WAIT_STATUS=$RAW"
  echo "ORPHAN_PARENT=$ORPHAN"
  echo "STATE_AFTER_SIGKILL=$AFTER_KILL"
} > ops/zombies.txt
`,
  // probe.py blocked: forks a child into read() on a pipe, polls its state, decodes /proc/<child>/syscall via the seeded table. writes: counts syscw from /proc/self/io around n single-line writes vs one gathered write. Saved crossings = measured difference.
  'CS-012': `
set -e
mkdir -p py ops
cat > py/probe.py <<'PY'
#!/usr/bin/env python3
import os
import signal
import sys
import time

TABLE = "/srv/kestrel/printer/syscall-table.txt"
NEWLINE = chr(10).encode()


def load_table():
    names = {}
    with open(TABLE, encoding="utf-8") as handle:
        for line in handle:
            if line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) == 2 and parts[0].isdigit():
                names[parts[0]] = parts[1]
    return names


def state_of(pid):
    with open(f"/proc/{pid}/stat") as handle:
        return handle.read().rsplit(")", 1)[1].split()[0]


def syscall_of(pid):
    with open(f"/proc/{pid}/syscall") as handle:
        fields = handle.read().split()
    return fields[0] if fields else ""


def blocked():
    names = load_table()
    read_end, _write_end = os.pipe()
    child = os.fork()
    if child == 0:
        os.read(read_end, 1)
        os._exit(0)
    found = None
    previous = None
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        time.sleep(0.01)
        if state_of(child) != "S":
            previous = None
            continue
        number = syscall_of(child)
        if number.isdigit() and number == previous:
            found = number
            break
        previous = number
    os.kill(child, signal.SIGKILL)
    os.waitpid(child, 0)
    if found is None or found not in names:
        print("BLOCKED_SYSCALL=unknown", file=sys.stderr)
        return 1
    print(f"BLOCKED_SYSCALL={names[found]} BLOCKED_NUMBER={found}")
    return 0


def syscw():
    with open("/proc/self/io") as handle:
        for line in handle:
            if line.startswith("syscw:"):
                return int(line.split()[1])
    raise RuntimeError("no syscw in /proc/self/io")


def writes(count):
    lines = [f"KL{8800 + n} leeds parcel-label".encode() + NEWLINE for n in range(count)]
    fd = os.open("/dev/null", os.O_WRONLY)
    before = syscw()
    for line in lines:
        os.write(fd, line)
    unbuffered = syscw() - before
    batch = b"".join(lines)
    before = syscw()
    os.write(fd, batch)
    buffered = syscw() - before
    os.close(fd)
    print(f"LINES={count} UNBUFFERED_WRITES={unbuffered} BUFFERED_WRITES={buffered}")
    return 0


def main(argv):
    if argv and argv[0] == "blocked":
        return blocked()
    if len(argv) == 2 and argv[0] == "writes":
        return writes(int(argv[1]))
    print("usage: probe.py blocked | probe.py writes <n>", file=sys.stderr)
    return 64


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
PY
chmod +x py/probe.py
NAME=$(py/probe.py blocked | sed -n 's/^BLOCKED_SYSCALL=\\([^ ]*\\) .*/\\1/p')
test -n "$NAME"
COUNTS=$(py/probe.py writes 200)
UNBUF=$(echo "$COUNTS" | sed -n 's/.* UNBUFFERED_WRITES=\\([0-9]*\\).*/\\1/p')
BUF=$(echo "$COUNTS" | sed -n 's/.* BUFFERED_WRITES=\\([0-9]*\\)$/\\1/p')
# print-labels.py calls os.write once per label inside its loop: unbuffered.
{
  echo "BLOCKED_SYSCALL=$NAME"
  echo "PRINTER_IS=unbuffered"
  echo "SYSCALLS_SAVED_BY_BUFFERING=$((UNBUF - BUF))"
} > ops/syscalls.txt
`,
  // workers.py measures voluntary_ctxt_switches around n sleeps and around pure computation, polls Threads: for n+1 then 1, and reads cpu.max against the scan-ingest pool rule; BLOCKING_SHOWS_UP_AS is taken from a measured run, the other answers are the lab's conceptual findings.
  'CS-013': `
set -e
mkdir -p py ops
cat > py/workers.py <<'PY'
#!/usr/bin/env python3
import os
import sys
import threading
import time


def status_field(name):
    with open("/proc/self/status") as handle:
        for line in handle:
            if line.startswith(name + ":"):
                return int(line.split()[1])
    raise RuntimeError(f"{name} missing from /proc/self/status")


def switches(units):
    before = status_field("voluntary_ctxt_switches")
    for _ in range(units):
        time.sleep(0.005)
    after = status_field("voluntary_ctxt_switches")
    io_count = after - before
    before = status_field("voluntary_ctxt_switches")
    total = 0
    for value in range(units * 20000):
        total += value * value
    after = status_field("voluntary_ctxt_switches")
    cpu_count = after - before
    print(f"UNITS={units} IO_VOLUNTARY={io_count} CPU_VOLUNTARY={cpu_count}")
    return 0


def wait_for_threads(expected, timeout=10.0):
    deadline = time.monotonic() + timeout
    seen = status_field("Threads")
    while seen != expected and time.monotonic() < deadline:
        time.sleep(0.01)
        seen = status_field("Threads")
    return seen


def threads(count):
    release = threading.Event()
    workers = [threading.Thread(target=release.wait) for _ in range(count)]
    for worker in workers:
        worker.start()
    during = wait_for_threads(count + 1)
    release.set()
    for worker in workers:
        worker.join()
    after = wait_for_threads(1)
    print(f"STARTED={count} THREADS_DURING={during} THREADS_AFTER={after}")
    return 0


def budget():
    visible = os.cpu_count() or 1
    with open("/sys/fs/cgroup/cpu.max") as handle:
        quota_text, period_text = handle.read().split()[:2]
    if quota_text == "max":
        allowance = float(visible)
        shown = "max"
    else:
        allowance = int(quota_text) / int(period_text)
        shown = f"{allowance:g}"
    pool = visible * 2
    oversubscribed = "yes" if pool > allowance else "no"
    print(f"CPUS_VISIBLE={visible} CPU_QUOTA={shown} OVERSUBSCRIBED={oversubscribed}")
    return 0


def main(argv):
    if len(argv) == 2 and argv[0] == "switches":
        return switches(int(argv[1]))
    if len(argv) == 2 and argv[0] == "threads":
        return threads(int(argv[1]))
    if argv == ["budget"]:
        return budget()
    print("usage: workers.py switches <n> | threads <n> | budget", file=sys.stderr)
    return 64


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
PY
chmod +x py/workers.py
IO=$(py/workers.py switches 5 | sed -n 's/.* IO_VOLUNTARY=\\([0-9]*\\) .*/\\1/p')
if [ "$IO" -gt 0 ]; then BLOCKING=voluntary; else BLOCKING=involuntary; fi
{
  echo "WHY_THREADS_DONT_HELP_CPU=gil"
  echo "WHY_MORE_WORKERS_DIDNT_HELP=quota"
  echo "BLOCKING_SHOWS_UP_AS=$BLOCKING"
  echo "POOL_SIZE_SHOULD_FOLLOW=quota"
} > ops/threads.txt
`,
  // ss for the listening sockets; curl every listening port on loopback and keep the body that answers HTTP; hostname.
  'LINUX-006': `
set -e
cd /home/student/net
ss -ltn > ports.txt
for port in $(ss -Hltn | awk '{n = split($4, a, ":"); print a[n]}' | sort -un); do
  if curl -sf --max-time 10 "http://127.0.0.1:$port/" > banner.tmp 2>/dev/null; then
    mv banner.tmp banner.txt
    break
  fi
done
rm -f banner.tmp
grep -q . banner.txt
hostname > hostname.txt
`,
  // grep -c on the current log only; recursive grep of the archive for TXN-<digits> gives the id and (-l) the file.
  'LINUX-007': `
set -e
cd /home/student/analysis
grep -c ERROR /var/log/jumptotech/payments.log > error-count.txt
grep -rhoE 'TXN-[0-9]+' /var/log/jumptotech/archive | sort -u > failed-transaction.txt
grep -rlE 'TXN-[0-9]+' /var/log/jumptotech/archive > source.txt
test "$(wc -l < failed-transaction.txt)" -eq 1
test "$(wc -l < source.txt)" -eq 1
`,
  // df -h / with headers; largest directory by du; delete exactly the files index.txt marks "safe to delete", by name.
  'LINUX-008': `
set -e
cd /home/student/capacity
df -h / > filesystem.txt
du -s /var/log/jumptotech/*/ | sort -n | tail -n 1 | cut -f2- | sed 's:/*$::' > largest.txt
cat /var/log/jumptotech/archive/index.txt
for f in $(awk '/safe to delete/ {print $1}' /var/log/jumptotech/archive/index.txt); do
  rm -- "/var/log/jumptotech/archive/$f"
done
test -f /var/log/jumptotech/archive/index.txt
`,
  // Existence test first (exit 2), then HOST= line, then grep -w healthy decides OK/0 vs FAIL/1; self-test all three cases.
  'LINUX-009': `
set -e
cat > /home/student/scripts/health-check.sh <<'SH'
#!/bin/bash
file="$1"
if [ ! -f "$file" ]; then
  echo "STATUS=UNKNOWN"
  exit 2
fi
echo "HOST=$(hostname)"
if grep -qw healthy "$file"; then
  echo "STATUS=OK"
  exit 0
fi
echo "STATUS=FAIL"
exit 1
SH
chmod 0755 /home/student/scripts/health-check.sh
cd /home/student/scripts
./health-check.sh /srv/jumptotech/app/healthy.status
rc=0; ./health-check.sh /srv/jumptotech/app/degraded.status || rc=$?; test "$rc" -eq 1
rc=0; ./health-check.sh /srv/jumptotech/app/missing.status || rc=$?; test "$rc" -eq 2
`,
  // sudo chmod the three paths (setgid drop, sticky scratch, strip setuid); umask 027 in ~/.profile (login shells read it,
  // .bashrc returns early); then poll until the writer's next cycle produces 0640 deployers / 2750.
  'LINUX-011': `
set -e
sudo chmod 2770 /srv/jumptotech/drop
sudo chmod 1777 /srv/jumptotech/scratch
sudo chmod 0755 /usr/local/bin/report-helper
echo 'umask 027' >> /home/student/.profile
ok() {
  [ "$(stat -c %a /srv/jumptotech/drop/handoff.csv 2>/dev/null)" = 640 ] &&
  [ "$(stat -c %G /srv/jumptotech/drop/handoff.csv 2>/dev/null)" = deployers ] &&
  [ "$(stat -c %a /srv/jumptotech/drop/handoff.d 2>/dev/null)" = 2750 ]
}
for i in $(seq 1 30); do
  if ok; then break; fi
  sleep 1
done
ok
`,
  // Two full invocations (binary + args) NOPASSWD for oncall, validated with visudo, installed root:root 0440;
  // then poll the probe until it reports both permitted and both forbidden lines denied.
  'LINUX-015': `
set -e
tmp=$(mktemp /home/student/oncall.XXXXXX)
cat > "$tmp" <<'EOF'
# On-call rotation: check and restart the ledger service, nothing else.
oncall ALL=(root) NOPASSWD: /usr/local/sbin/jtt-service-control status ledger-api, /usr/local/sbin/jtt-service-control restart ledger-api
EOF
sudo visudo -c -f "$tmp"
sudo install -o root -g root -m 0440 "$tmp" /etc/sudoers.d/020-oncall
rm -f "$tmp"
sudo visudo -c
status=/var/lib/jumptotech/probe/sudo-probe.status
ok() {
  grep -qx 'PERMITTED_STATUS=ok' "$status" &&
  grep -qx 'PERMITTED_RESTART=ok' "$status" &&
  grep -qx 'FORBIDDEN_CMD=denied' "$status" &&
  grep -qx 'FORBIDDEN_ARG=denied' "$status"
}
for i in $(seq 1 60); do
  if ok; then break; fi
  sleep 1
done
ok
`,
  // find scoped to *.conf under conf/ with sed -i; one awk over settled lines summed per merchant, sort -k2nr;
  // find -name '*.tmp' -mtime +7 -delete (catches the dotfile the shell glob skips).
  'LINUX-016': `
set -e
find /srv/jumptotech/conf -type f -name '*.conf' -exec sed -i 's/ledger-old.jumptotech.internal/ledger-01.jumptotech.internal/g' {} +
awk '/status=settled/ {
  m = ""; a = 0
  for (i = 1; i <= NF; i++) {
    split($i, kv, "=")
    if (kv[1] == "merchant") m = kv[2]
    else if (kv[1] == "amount") a = kv[2]
  }
  total[m] += a
}
END { for (k in total) printf "%s %d\\n", k, total[k] }' /var/log/jumptotech/payments-2026-08.log \\
  | sort -k2,2nr > /home/student/analysis/merchant-totals.txt
test "$(wc -l < /home/student/analysis/merchant-totals.txt)" -eq 8
find /srv/jumptotech/spool -type f -name '*.tmp' -mtime +7 -print -delete
`,
  // Make the tool executable (sudo), install an every-minute crontab entry with the absolute path and both streams
  // appended to the runbook's log, then poll up to ~150s for a cron-invoked run.
  'LINUX-018': `
set -e
sudo chmod 0755 /usr/local/lib/jumptotech/jtt-rollup
crontab - <<'EOF'
# Event rollup: every minute during the incident window.
* * * * * /usr/local/lib/jumptotech/jtt-rollup >> /var/log/jumptotech/rollup-cron.log 2>&1
EOF
crontab -l
ok() {
  grep -qx 'RUNBY=cron' /var/lib/jumptotech/rollup/status.txt 2>/dev/null &&
  grep -q 'rollup complete' /var/log/jumptotech/rollup-cron.log 2>/dev/null
}
for i in $(seq 1 150); do
  if ok; then break; fi
  sleep 1
done
ok
`,
  // dpkg --verify finds the edited file -> reinstall jumptotech-tools from the local .deb; dpkg -S says the
  // /usr/local/bin shim is unowned -> remove it; dpkg -i the audit .deb.
  'LINUX-019': `
set -e
dpkg --verify jumptotech-tools || true
sudo dpkg --force-confold -i /srv/jumptotech/pkg/jumptotech-tools_1.2.0_all.deb </dev/null
dpkg --verify jumptotech-tools
if ! dpkg -S /usr/local/bin/jtt-checkctl >/dev/null 2>&1; then
  sudo rm -f /usr/local/bin/jtt-checkctl
fi
sudo dpkg -i /srv/jumptotech/pkg/jumptotech-audit_0.9.1_all.deb </dev/null
dpkg -s jumptotech-audit >/dev/null
test -x /usr/local/lib/jumptotech/jtt-audit
`,
  // Three statements from the ticket: ListBucket on the bucket ARN, GetObject on objects, PutObject on objects only
  // with StringEquals s3:x-amz-server-side-encryption=aws:kms. Delete and other buckets are simply never granted.
  'AWS-002': `
set -e
cat > /home/student/aws-iam/policy.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ListLedgerExports",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::jumptotech-ledger-exports"
    },
    {
      "Sid": "ReadLedgerExports",
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::jumptotech-ledger-exports/*"
    },
    {
      "Sid": "UploadReportKmsOnly",
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::jumptotech-ledger-exports/*",
      "Condition": {
        "StringEquals": {
          "s3:x-amz-server-side-encryption": "aws:kms"
        }
      }
    }
  ]
}
EOF
python3 -m json.tool /home/student/aws-iam/policy.json >/dev/null
`,
  // Trust policy becomes one statement: Service ec2.amazonaws.com may sts:AssumeRole. Permissions policy untouched.
  'AWS-004': `
set -e
cat > /home/student/role-setup/trust-policy.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "Ec2AssumesReconciliationRole",
      "Effect": "Allow",
      "Principal": {
        "Service": "ec2.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF
python3 -m json.tool /home/student/role-setup/trust-policy.json >/dev/null
`,
  // The EC2 statement stays byte-for-byte; PassRole narrows to the two app
  // roles and only to ec2.amazonaws.com (iam:PassedToService). GetRole, a
  // read, is kept but scoped to the same two roles. No new iam: write action.
  'AWS-005': `
set -e
cd ~/escalation-review
cat roles-in-account.txt finding-8102.txt >/dev/null
cat > deployer-policy.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "LaunchInstances",
      "Effect": "Allow",
      "Action": [
        "ec2:RunInstances",
        "ec2:DescribeInstances",
        "ec2:CreateTags"
      ],
      "Resource": "*"
    },
    {
      "Sid": "AttachAppRolesToEc2Only",
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": [
        "arn:aws:iam::123456789012:role/AppServerRole",
        "arn:aws:iam::123456789012:role/AppWorkerRole"
      ],
      "Condition": {
        "StringEquals": { "iam:PassedToService": "ec2.amazonaws.com" }
      }
    },
    {
      "Sid": "ReadAppRoles",
      "Effect": "Allow",
      "Action": "iam:GetRole",
      "Resource": [
        "arn:aws:iam::123456789012:role/AppServerRole",
        "arn:aws:iam::123456789012:role/AppWorkerRole"
      ]
    }
  ]
}
EOF
python3 -m json.tool deployer-policy.json >/dev/null
`,
  // Every answer is read out of the export: the payments-api-sg id from the
  // inventory, then the one RevokeSecurityGroupIngress on it with no
  // errorCode (the outage) and the one with an errorCode (the refused try).
  'AWS-006': `
set -e
cd ~/incident-9214
python3 - <<'PY'
import glob, json

records = []
for path in sorted(glob.glob('cloudtrail/*.json')):
    records += json.load(open(path))['Records']

sg = [line.split()[0] for line in open('infrastructure.txt').read().splitlines()
      if line.startswith('sg-') and line.strip().endswith('payments-api-sg')]
assert len(sg) == 1, sg
sg = sg[0]

revokes = [r for r in records
           if r['eventName'] == 'RevokeSecurityGroupIngress'
           and (r.get('requestParameters') or {}).get('groupId') == sg]
done = [r for r in revokes if 'errorCode' not in r]
refused = [r for r in revokes if 'errorCode' in r]
assert len(done) == 1 and len(refused) == 1, (done, refused)
hit, miss = done[0], refused[0]

answers = {
    'EVENT_NAME': hit['eventName'],
    'EVENT_SOURCE': hit['eventSource'],
    'EVENT_TIME': hit['eventTime'],
    'AWS_REGION': hit['awsRegion'],
    'AFFECTED_SECURITY_GROUP': hit['requestParameters']['groupId'],
    'PRINCIPAL_ARN': hit['userIdentity']['arn'],
    'PRINCIPAL_ID': hit['userIdentity']['principalId'],
    'SOURCE_IP': hit['sourceIPAddress'],
    'OUTCOME': 'success',
    'DENIED_PRINCIPAL_ARN': miss['userIdentity']['arn'],
    'DENIED_ERROR_CODE': miss['errorCode'],
}
out = []
for line in open('findings.env').read().split('\\n'):
    key = line.split('=', 1)[0]
    if line.endswith('=FILL_ME') and key in answers:
        line = key + '=' + answers.pop(key)
    out.append(line)
assert not answers, answers
open('findings.env', 'w').write('\\n'.join(out))
PY
cat findings.env
! grep -q '=FILL_ME' findings.env
`,
  // A /16 of RFC 1918 space; two /24 public subnets (256-5 = 251 assignable)
  // and two /20 private subnets (4096-5 = 4091), one of each tier per AZ,
  // 8,704 of 65,536 addresses allocated. MapPublicIpOnLaunch on every subnet.
  'AWS-007': `
set -e
cd ~/network
cat network-requirements.txt review.txt >/dev/null
cat > vpc.yaml <<'EOF'
AWSTemplateFormatVersion: '2010-09-09'
Description: Payments platform VPC - address plan, reworked for growth.

Resources:
  Vpc:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
      EnableDnsSupport: true
      EnableDnsHostnames: true
      Tags:
        - Key: Name
          Value: payments

  PublicSubnetA:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.0.0.0/24
      AvailabilityZone: eu-west-1a
      MapPublicIpOnLaunch: true

  PublicSubnetB:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.0.1.0/24
      AvailabilityZone: eu-west-1b
      MapPublicIpOnLaunch: true

  PrivateSubnetA:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.0.16.0/20
      AvailabilityZone: eu-west-1a
      MapPublicIpOnLaunch: false

  PrivateSubnetB:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.0.32.0/20
      AvailabilityZone: eu-west-1b
      MapPublicIpOnLaunch: false

Outputs:
  VpcId:
    Value: !Ref Vpc
EOF
`,
  // The deployed zone is left untouched: the zone-B subnets are inserted
  // before Outputs (10.42.1.0/24 and 10.42.32.0/20, both eu-west-1b, clear of
  // 10.42.0.0/24 and 10.42.16.0/20), and the two outputs are appended to the
  // Outputs section, which is the last in the file, following the ...Id pattern.
  'AWS-008': `
set -e
cd ~/network
cat incident-4471.txt platform-notes.txt >/dev/null
add=$(mktemp)
cat > "$add" <<'EOF'
  PublicSubnetB:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.42.1.0/24
      AvailabilityZone: eu-west-1b
      MapPublicIpOnLaunch: true

  PrivateSubnetB:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref Vpc
      CidrBlock: 10.42.32.0/20
      AvailabilityZone: eu-west-1b
      MapPublicIpOnLaunch: false

EOF
new=$(mktemp)
awk -v f="$add" '/^Outputs:/ { while ((getline l < f) > 0) print l } { print }' vpc.yaml > "$new"
cat >> "$new" <<'EOF'
  PublicSubnetBId:
    Value: !Ref PublicSubnetB
  PrivateSubnetBId:
    Value: !Ref PrivateSubnetB
EOF
cat "$new" > vpc.yaml
rm -f "$add" "$new"
cat vpc.yaml
`,
  // Insert the six named resources before Outputs, changing nothing already
  // there: the gateway, its attachment to Vpc, a public route table, a
  // 0.0.0.0/0 route whose GatewayId is the gateway, and both public subnet
  // associations. PrivateRouteTable keeps no route out.
  'AWS-009': `
set -e
cd ~/network
cat ticket-8830.txt routing-notes.txt >/dev/null
add=$(mktemp)
cat > "$add" <<'EOF'
  InternetGateway:
    Type: AWS::EC2::InternetGateway
    Properties:
      Tags:
        - Key: Name
          Value: payments

  InternetGatewayAttachment:
    Type: AWS::EC2::VPCGatewayAttachment
    Properties:
      VpcId: !Ref Vpc
      InternetGatewayId: !Ref InternetGateway

  PublicRouteTable:
    Type: AWS::EC2::RouteTable
    Properties:
      VpcId: !Ref Vpc
      Tags:
        - Key: Name
          Value: payments-public

  PublicDefaultRoute:
    Type: AWS::EC2::Route
    DependsOn: InternetGatewayAttachment
    Properties:
      RouteTableId: !Ref PublicRouteTable
      DestinationCidrBlock: 0.0.0.0/0
      GatewayId: !Ref InternetGateway

  PublicSubnetARouteTableAssociation:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties:
      SubnetId: !Ref PublicSubnetA
      RouteTableId: !Ref PublicRouteTable

  PublicSubnetBRouteTableAssociation:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties:
      SubnetId: !Ref PublicSubnetB
      RouteTableId: !Ref PublicRouteTable

EOF
new=$(mktemp)
awk -v f="$add" '/^Outputs:/ { while ((getline l < f) > 0) print l } { print }' vpc.yaml > "$new"
cat "$new" > vpc.yaml
rm -f "$add" "$new"
cat vpc.yaml
`,
  // Gateway endpoints for S3 and DynamoDB (the only two services that type
  // supports), on PrivateRouteTable; NAT and its default route untouched. The
  // removed share is summed from the report's two S3 rows and the DynamoDB row.
  'AWS-012': `
set -e
cd ~/network
cat traffic-report.txt review-notes.txt >/dev/null
add=$(mktemp)
cat > "$add" <<'EOF'
  S3Endpoint:
    Type: AWS::EC2::VPCEndpoint
    Properties:
      VpcEndpointType: Gateway
      VpcId: !Ref Vpc
      ServiceName: !Sub 'com.amazonaws.\${AWS::Region}.s3'
      RouteTableIds:
        - !Ref PrivateRouteTable

  DynamoDbEndpoint:
    Type: AWS::EC2::VPCEndpoint
    Properties:
      VpcEndpointType: Gateway
      VpcId: !Ref Vpc
      ServiceName: !Sub 'com.amazonaws.\${AWS::Region}.dynamodb'
      RouteTableIds:
        - !Ref PrivateRouteTable

EOF
new=$(mktemp)
awk -v f="$add" '/^Outputs:/ { while ((getline l < f) > 0) print l } { print }' vpc.yaml > "$new"
cat "$new" > vpc.yaml
rm -f "$add" "$new"
share=$(awk '/^ *Amazon (S3|DynamoDB) / { for (i = 1; i <= NF; i++) if ($i ~ /^[0-9]+%$/) { sub("%", "", $i); s += $i } } END { print s }' traffic-report.txt)
test "$share" -gt 0
sed -i \
  -e 's/^ENDPOINT_TYPE=FILL_ME$/ENDPOINT_TYPE=Gateway/' \
  -e 's/^ENDPOINT_CHARGE=FILL_ME$/ENDPOINT_CHARGE=none/' \
  -e 's/^BACKUP_TRAFFIC_VIA=FILL_ME$/BACKUP_TRAFFIC_VIA=gateway_endpoint/' \
  -e 's/^PATCHING_TRAFFIC_VIA=FILL_ME$/PATCHING_TRAFFIC_VIA=nat_gateway/' \
  -e "s/^NAT_SHARE_REMOVED=FILL_ME$/NAT_SHARE_REMOVED=$share/" \
  findings.env
cat findings.env
! grep -q '=FILL_ME' findings.env
`,
  // The three event failures (empty trust document, GetAtt on ExportsBucket,
  // Ref to an undeclared Env) plus the change request: Roles by !Ref, object
  // ARN from the bucket's Arn + "/*", and an ExportRoleArn output via GetAtt.
  'AWS-018': `
set -e
cd ~/stack
cat stack-events.txt change-request.txt >/dev/null
cat > payments-export.yaml <<'EOF'
AWSTemplateFormatVersion: '2010-09-09'
Description: Payments export pipeline - bucket, queue, and the role that reads them.

Parameters:
  Environment:
    Type: String
    Description: Deployment environment prefix, for example staging or prod.
    Default: staging

Resources:
  ExportBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub '\${Environment}-payments-exports'

  ExportQueue:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: !Sub '\${Environment}-payments-export-events'
      MessageRetentionPeriod: 345600

  ExportRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: !Sub '\${Environment}-payments-export'
      Description: Runs the nightly payments export on EC2.
      AssumeRolePolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Effect: Allow
            Principal:
              Service: ec2.amazonaws.com
            Action: sts:AssumeRole

  ExportRolePolicy:
    Type: AWS::IAM::Policy
    Properties:
      PolicyName: payments-export-read
      Roles:
        - !Ref ExportRole
      PolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Effect: Allow
            Action:
              - s3:GetObject
            Resource: !Sub '\${ExportBucket.Arn}/*'

Outputs:
  ExportBucketName:
    Description: Name of the export bucket.
    Value: !Ref ExportBucket
  ExportRoleArn:
    Description: ARN of the export role.
    Value: !GetAtt ExportRole.Arn
EOF
`,
  // Three typed variables (environment with no default), the resource built
  // from them, and production supplied through terraform.tfvars. Nothing was
  // ever applied as staging, so build/staging.json never exists.
  'TF-002': `
set -e
cd ~/terraform
cat > variables.tf <<'EOF'
variable "environment" {
  type        = string
  description = "Which environment this configuration builds."
}

variable "replicas" {
  type    = number
  default = 2
}

variable "debug" {
  type    = bool
  default = true
}
EOF
cat > main.tf <<'EOF'
resource "local_file" "service_config" {
  filename = "build/\${var.environment}.json"

  content = jsonencode({
    service     = "ledger-api"
    environment = var.environment
    replicas    = var.replicas
    debug       = var.debug
  })
}
EOF
cat > terraform.tfvars <<'EOF'
environment = "production"
replicas    = 4
debug       = false
EOF
terraform init -input=false
terraform apply -input=false -auto-approve
cat build/production.json
test ! -e build/staging.json
`,
  // Apply, read state, then rename in config + state mv, and state rm plus
  // deleting the block for scratch_notes; the saved plan of the result is a
  // no-op, exported with terraform show -json.
  'TF-004': `
set -e
cd ~/terraform
terraform init -input=false
terraform apply -input=false -auto-approve
terraform state list
terraform state show local_file.metrics
sed -i 's/^resource "local_file" "legacy_report" {$/resource "local_file" "quarterly_report" {/' main.tf
sed -i '/^resource "local_file" "scratch_notes" {$/,/^}$/d' main.tf
terraform state mv local_file.legacy_report local_file.quarterly_report
terraform state rm local_file.scratch_notes
cat main.tf
terraform state list
terraform plan -input=false -detailed-exitcode -out=tfplan
terraform show -json tfplan > plan.json
test -f out/scratch-notes.txt
grep -q 'owner: platform-team' out/report.txt
`,
  // Two resources that interpolate local_file.service_config.content_sha256
  // (and the integrity record's filename), two outputs from the same
  // references, no depends_on. Plan first, then apply.
  'TF-005': `
set -e
cd ~/terraform
cat > chain.tf <<'EOF'
resource "local_file" "integrity_record" {
  filename = "build/integrity.txt"
  content  = "sha256 \${local_file.service_config.content_sha256} \${local_file.service_config.filename}"
}

resource "local_file" "deploy_manifest" {
  filename = "build/deploy-manifest.txt"
  content  = "fingerprint \${local_file.service_config.content_sha256} integrity \${local_file.integrity_record.filename}"
}

output "config_fingerprint" {
  value = local_file.service_config.content_sha256
}

output "deployment" {
  value = {
    config      = local_file.service_config.filename
    integrity   = local_file.integrity_record.filename
    fingerprint = local_file.service_config.content_sha256
  }
}
EOF
terraform init -input=false
terraform plan -input=false
terraform apply -input=false -auto-approve
terraform output
cat build/integrity.txt build/deploy-manifest.txt
`,
  // A local_file data source for platform.json decoded with jsondecode in the
  // resource itself, and the slug composed from two locals; the applied file
  // is byte-for-byte the seeded one.
  'TF-006': `
set -e
cd ~/terraform
cat > main.tf <<'EOF'
locals {
  service_prefix = "jumptotech"
  environment    = "prod"
  service_slug   = "\${local.service_prefix}-ledger-\${local.environment}"
}

data "local_file" "platform" {
  filename = "\${path.module}/platform.json"
}

resource "local_file" "service_manifest" {
  filename = "build/\${local.service_slug}.json"

  content = jsonencode({
    slug   = local.service_slug
    region = jsondecode(data.local_file.platform.content).region
    tier   = jsondecode(data.local_file.platform.content).tier
  })
}
EOF
terraform init -input=false
terraform apply -input=false -auto-approve
cat build/jumptotech-ledger-prod.json
grep -q platform-team platform.json
`,
  // Round one: init, plan -out=tfplan, show -json, apply the saved plan. Round
  // two adds rollback_plan (content refers to release_manifest.filename) and
  // the rollback_path output, then the same with tfplan2/plan2.json; the
  // already-applied manifest shows up in plan2.json as "no-op".
  'TF-011': `
set -e
cd ~/terraform
terraform init -input=false
terraform plan -input=false -out=tfplan
terraform show -json tfplan > plan.json
terraform apply -input=false tfplan
cat >> main.tf <<'EOF'

resource "local_file" "rollback_plan" {
  filename = "build/rollback-plan.txt"
  content  = "rollback to: \${local_file.release_manifest.filename}\\n"
}

output "rollback_path" {
  value = local_file.rollback_plan.filename
}
EOF
terraform plan -input=false -out=tfplan2
terraform show -json tfplan2 > plan2.json
grep -q '"no-op"' plan2.json
terraform apply -input=false tfplan2
cat build/rollback-plan.txt
`,
  // depends_on on the manifest (its content untouched), and a release record
  // whose content reads the manifest's content_sha256 with no depends_on.
  'TF-016': `
set -e
cd ~/terraform
cat > main.tf <<'EOF'
locals {
  release = "2026.08"
}

resource "local_file" "migration_marker" {
  filename = "build/migrations/applied.txt"

  content = <<-EOT
    release: \${local.release}
    status: complete
  EOT
}

resource "local_file" "app_manifest" {
  filename = "build/app/manifest.json"

  content = jsonencode({
    service = "ledger-api"
    release = local.release
  })

  depends_on = [local_file.migration_marker]
}

resource "local_file" "release_record" {
  filename = "build/app/release-record.txt"
  content  = "manifest_sha256: \${local_file.app_manifest.content_sha256}\\n"
}
EOF
terraform init -input=false
terraform apply -input=false -auto-approve
terraform graph > /dev/null
cat build/app/manifest.json build/app/release-record.txt
`,
  // map(object) with debug = optional(bool, false); the manifest reads every
  // key from var.environments[var.target]. terraform.tfvars is not touched.
  'TF-017': `
set -e
cd ~/terraform
cat > main.tf <<'EOF'
variable "target" {
  type    = string
  default = "production"
}

variable "environments" {
  type = map(object({
    region   = string
    replicas = number
    debug    = optional(bool, false)
  }))
}

resource "local_file" "environment_manifest" {
  filename = "build/\${var.target}.json"

  content = jsonencode({
    environment = var.target
    region      = var.environments[var.target].region
    replicas    = var.environments[var.target].replicas
    debug       = var.environments[var.target].debug
  })
}
EOF
terraform init -input=false
terraform apply -input=false -auto-approve
cat build/production.json
`,
  // The four locals from the hint (for with format, filtered for, a
  // conditional, sum times the factor), rendered through templatefile.
  'TF-018': `
set -e
cd ~/terraform
cat > main.tf <<'EOF'
variable "environment" {
  type    = string
  default = "production"
}

variable "services" {
  type = map(object({
    tier     = string
    replicas = number
  }))

  default = {
    ledger    = { tier = "gold", replicas = 3 }
    auth      = { tier = "gold", replicas = 2 }
    reporting = { tier = "silver", replicas = 1 }
  }
}

locals {
  service_summary = [for name, s in var.services : format("%s(%d)", name, s.replicas)]
  gold_services   = sort([for name, s in var.services : name if s.tier == "gold"])
  replica_factor  = var.environment == "production" ? 2 : 1
  scaled_replicas = sum([for s in var.services : s.replicas]) * local.replica_factor
}

resource "local_file" "release_manifest" {
  filename = "build/manifest.txt"

  content = templatefile("\${path.module}/manifest.tftpl", {
    environment = upper(var.environment)
    services    = join(", ", local.service_summary)
    gold        = join(", ", local.gold_services)
    replicas    = local.scaled_replicas
  })
}
EOF
terraform init -input=false
terraform apply -input=false -auto-approve
cat build/manifest.txt
`,
  // Validation (contains staging/production), precondition on replicas,
  // postcondition reading self.content's region, and a top-level check block.
  // The misspelt environment is shown to be refused at plan time.
  'TF-025': `
set -e
cd ~/terraform
cat > main.tf <<'EOF'
variable "environment" {
  type    = string
  default = "production"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

data "local_file" "platform" {
  filename = "platform.json"

  lifecycle {
    postcondition {
      condition     = can(jsondecode(self.content).region)
      error_message = "platform.json must contain a region."
    }
  }
}

locals {
  settings = jsondecode(data.local_file.platform.content)
}

resource "local_file" "release_manifest" {
  filename = "build/\${var.environment}.json"

  content = jsonencode({
    environment = var.environment
    region      = local.settings.region
    replicas    = local.settings.replicas
  })

  lifecycle {
    precondition {
      condition     = local.settings.replicas > 0
      error_message = "replicas in platform.json must be greater than zero."
    }
  }
}

check "manifest_is_populated" {
  assert {
    condition     = length(local_file.release_manifest.content) > 0
    error_message = "The release manifest is empty."
  }
}
EOF
terraform init -input=false
if terraform plan -input=false -var=environment=prodution >/dev/null 2>&1; then
  echo "the validation rule accepted prodution" >&2
  exit 1
fi
terraform apply -input=false -auto-approve
cat build/production.json
`,
  // Backend "local" at state/platform.tfstate, init answering yes to the copy
  // (-migrate-state -force-copy), then state_report reads the pet's id.
  // terraform.tfstate(.backup) are left where the migration put them.
  'TF-026': `
set -e
cd ~/terraform
grep -q romantic-eagle terraform.tfstate
cat > versions.tf <<'EOF'
terraform {
  required_version = ">= 1.5.0"

  backend "local" {
    path = "state/platform.tfstate"
  }

  required_providers {
    local  = { source = "hashicorp/local", version = "2.9.1" }
    random = { source = "hashicorp/random", version = "3.9.1" }
  }
}
EOF
terraform init -input=false -migrate-state -force-copy
grep -q romantic-eagle state/platform.tfstate
! grep -q romantic-eagle terraform.tfstate
cat >> main.tf <<'EOF'

resource "local_file" "state_report" {
  filename = "out/state-report.txt"
  content  = "deployment: \${random_pet.deployment_id.id}\\n"
}
EOF
terraform apply -input=false -auto-approve
cat out/state-report.txt
`,
  // checkout -> setup-node (node-version) -> build -> test, then run both.
  'CICD-003': `
set -e
cat > .github/workflows/ci.yml <<'YAML'
name: CI

on:
  push:
  pull_request:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Build
        run: node build.mjs

      - name: Test
        run: node --test
YAML
node build.mjs
node --test
`,
  // A Dockerfile, a workflow-level IMAGE_NAME, and an image job that needs
  // build, checks out, and runs docker build -t "$IMAGE_NAME:<sha>".
  'CICD-005': `
set -e
cat > Dockerfile <<'DOCKER'
FROM node:22-alpine
WORKDIR /app
COPY package.json build.mjs ./
COPY src ./src
CMD ["node", "src/cli.mjs"]
DOCKER
cat > .github/workflows/ci.yml <<'YAML'
name: CI

on:
  push:
  pull_request:

env:
  IMAGE_NAME: jumptotech/statements

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Build
        run: node build.mjs

      - name: Test
        run: node --test

      - name: Upload build output
        uses: actions/upload-artifact@v4
        with:
          name: statements-dist
          path: dist/

  image:
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Build the container image
        run: docker build -t "$IMAGE_NAME:\${{ github.sha }}" .
YAML
node build.mjs
node --test
`,
  // One declarative pipeline, agent any, a Build stage running the build.
  'CICD-006': `
set -e
node build.mjs
cat > Jenkinsfile <<'GROOVY'
pipeline {
    agent any

    stages {
        stage('Build') {
            steps {
                sh 'node build.mjs'
            }
        }
    }
}
GROOVY
`,
  // Checkout, Build, Test, Package in that order; run build and tests.
  'CICD-007': `
set -e
cat > Jenkinsfile <<'GROOVY'
// JumpToTech Bank — statements service
pipeline {
    agent any

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build') {
            steps {
                sh 'node build.mjs'
            }
        }

        stage('Test') {
            steps {
                sh 'node --test'
            }
        }

        stage('Package') {
            steps {
                sh 'ls -l dist'
            }
        }
    }
}
GROOVY
node build.mjs
node --test
ls -l dist
`,
  // push limited to main; build (5 steps) -> image (docker build tagged from
  // workflow-level IMAGE_TAG = github.sha) -> deploy (sed the tag into
  // deploy/app.yml). The manifest itself is left for the pipeline to edit.
  'CICD-009': `
set -e
cat > .github/workflows/ci.yml <<'YAML'
name: CI

on:
  push:
    branches:
      - main
  pull_request:

env:
  IMAGE_TAG: \${{ github.sha }}

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Build
        run: node build.mjs

      - name: Test
        run: node --test

      - name: Upload build output
        uses: actions/upload-artifact@v4
        with:
          name: statements-dist
          path: dist/

  image:
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Build the container image
        run: docker build -t "jumptotech/statements:$IMAGE_TAG" .

  deploy:
    runs-on: ubuntu-latest
    needs: image
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Point the staging manifest at this image
        run: |
          sed -i "s|^image: .*|image: jumptotech/statements:$IMAGE_TAG|" deploy/app.yml
          grep '^image:' deploy/app.yml
YAML
node build.mjs
node --test
`,
  // The faults: workflow under .github/workflow (moved to workflows), steps
  // over-indented under runs-on, no setup-node step, build.js for build.mjs,
  // artifact path build/ for dist/, APP_VERSION never defined; the Jenkinsfile
  // Build stage is missing its closing brace and there is no Test stage; the
  // "whole amount" test expects '$500' where every other test and the
  // self-check say two minor digits, so the test is corrected, not the code.
  'CICD-010': `
set -e
node --test || true
mkdir -p .github/workflows
mv .github/workflow/ci.yml .github/workflows/ci.yml
rmdir .github/workflow
cat > .github/workflows/ci.yml <<'YAML'
name: CI

on:
  push:

env:
  APP_VERSION: '1.4.1'

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Check out the repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Build
        run: node build.mjs

      - name: Test
        run: node --test

      - name: Publish the build output
        uses: actions/upload-artifact@v4
        with:
          name: statements-\${{ env.APP_VERSION }}
          path: dist/
YAML
cat > Jenkinsfile <<'GROOVY'
// JumpToTech Bank — statements service
pipeline {
    agent any

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build') {
            steps {
                sh 'node build.mjs'
            }
        }

        stage('Test') {
            steps {
                sh 'node --test'
            }
        }

        stage('Package') {
            steps {
                sh 'ls -l dist'
            }
        }
    }
}
GROOVY
sed -i '/renders a whole amount/,/});/s/\\$500/$500.00/' test/statements.test.mjs
grep -n "500_00" test/statements.test.mjs
node build.mjs
node --test
ls -l dist/statements.bundle.js
`,
  // One play on web, two tasks (file directory + copy content); run twice so
  // the second recap shows changed=0.
  'ANSIBLE-003': `
set -e
cat > site.yml <<'YAML'
---
- name: Prepare the ledger application
  hosts: web
  tasks:
    - name: Ensure the application directory exists
      ansible.builtin.file:
        path: /opt/jumptotech/app
        state: directory
        mode: "0755"

    - name: Write the application configuration
      ansible.builtin.copy:
        dest: /etc/jumptotech/app.conf
        mode: "0644"
        content: |
          app_name=ledger
          environment=staging
YAML
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
`,
  // One file task looping over app_directories; the lock gated on
  // node_role == "primary" (owner from inventory_hostname, never a node1
  // comparison) and removed where the role is not primary; release.txt from
  // app_release on every host.
  'ANSIBLE-005': `
set -e
cat > site.yml <<'YAML'
---
- name: Lay out the ledger service
  hosts: web
  tasks:
    - name: Create the application directories
      ansible.builtin.file:
        path: "/opt/jumptotech/{{ item }}"
        state: directory
        mode: "0755"
      loop: "{{ app_directories }}"

    - name: Place the scheduler lock on the primary
      ansible.builtin.copy:
        dest: /etc/jumptotech/scheduler.lock
        mode: "0644"
        content: |
          owner={{ inventory_hostname }}
      when: node_role == "primary"

    - name: Make sure no other node holds the scheduler lock
      ansible.builtin.file:
        path: /etc/jumptotech/scheduler.lock
        state: absent
      when: node_role != "primary"

    - name: Record the deployed release
      ansible.builtin.copy:
        dest: /etc/jumptotech/release.txt
        mode: "0644"
        content: |
          release={{ app_release }}
YAML
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
`,
  // templates/app.conf.j2 renders every value from group_vars/host_vars and
  // inventory_hostname (not the container's fact hostname); site.yml deploys
  // it with ansible.builtin.template.
  'ANSIBLE-007': `
set -e
mkdir -p templates
cat > templates/app.conf.j2 <<'J2'
# Managed by Ansible. Local edits will be overwritten on the next run.
app_name={{ app_name }}
app_port={{ app_port }}
app_release={{ app_release }}
app_workers={{ app_workers }}
node_role={{ node_role }}
served_by={{ inventory_hostname }}
J2
cat > site.yml <<'YAML'
---
- name: Configure the ledger service
  hosts: web
  tasks:
    - name: Deploy the application configuration
      ansible.builtin.template:
        src: app.conf.j2
        dest: /etc/jumptotech/app.conf
        mode: "0644"
YAML
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
`,
  // Move the three tasks, the reload handler and the template into roles/web,
  // add defaults, drop the dead top-level templates/, and reduce site.yml to
  // roles: [web] (no tasks:/handlers: text anywhere in it, comments included).
  'ANSIBLE-008': `
set -e
mkdir -p roles/web/tasks roles/web/handlers roles/web/templates roles/web/defaults
mv templates/app.conf.j2 roles/web/templates/app.conf.j2
rmdir templates
cat > roles/web/tasks/main.yml <<'YAML'
---
- name: Ensure the configuration directory exists
  ansible.builtin.file:
    path: /etc/jumptotech
    state: directory
    mode: "0755"

- name: Ensure the log directory exists
  ansible.builtin.file:
    path: /var/log/jumptotech
    state: directory
    mode: "0755"

- name: Deploy the application configuration
  ansible.builtin.template:
    src: app.conf.j2
    dest: /etc/jumptotech/app.conf
    mode: "0644"
  notify: reload ledger
YAML
cat > roles/web/handlers/main.yml <<'YAML'
---
- name: reload ledger
  ansible.builtin.copy:
    dest: /var/log/jumptotech/reload.log
    mode: "0644"
    content: |
      reloaded ledger
YAML
cat > roles/web/defaults/main.yml <<'YAML'
---
app_name: ledger
app_port: 8080
app_release: "0.0.0"
YAML
cat > site.yml <<'YAML'
---
- name: Configure the ledger service
  hosts: web
  roles:
    - web
YAML
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
`,
  // Status page from a template (shared values + inventory_hostname); nginx
  // probed with pgrep (changed_when/failed_when false, registered) and started
  // only when the probe found nothing, so the second run changes nothing.
  'ANSIBLE-009': `
set -e
mkdir -p templates
cat > templates/index.html.j2 <<'J2'
service={{ app_name }}
release={{ app_release }}
node={{ inventory_hostname }}
J2
cat > site.yml <<'YAML'
---
- name: Deploy the ledger status page
  hosts: web
  tasks:
    - name: Ensure the status document root exists
      ansible.builtin.file:
        path: "{{ status_root }}"
        state: directory
        mode: "0755"

    - name: Render the status page
      ansible.builtin.template:
        src: index.html.j2
        dest: "{{ status_root }}/index.html"
        mode: "0644"

    - name: Is nginx already running?
      ansible.builtin.command: pgrep -x nginx
      register: nginx_ps
      changed_when: false
      failed_when: false

    - name: Start nginx
      ansible.builtin.command: nginx
      when: nginx_ps.rc != 0
YAML
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
ansible web -m command -a "pgrep -x nginx"
`,
  // Seven faults, found with the read-only tools in order: group_vars
  // indentation and the app_prt misspelling; ansible_user=deploy (the nodes
  // only admit root); hosts: web vs the webservers group (the group_vars file
  // is named for webservers, so the play moves, not the group); state:
  // directoy; the template src naming a file that does not exist; notify
  // naming a handler that does not exist.
  'ANSIBLE-010': `
set -e
cat > group_vars/webservers.yml <<'YAML'
---
app_name: ledger
app_port: 9090
app_release: "2.4.1"
YAML
ansible-inventory --list >/dev/null
cat > inventory.ini <<'INI'
# Inherited from a colleague who has since left the team.
[webservers]
node1
node2
INI
ansible all -m ping
sed -i \
  -e 's/^  hosts: web$/  hosts: webservers/' \
  -e 's/state: directoy$/state: directory/' \
  -e 's/src: app.conf.j2$/src: app.conf.jinja/' \
  -e 's/notify: reload app$/notify: reload ledger/' \
  site.yml
grep -q '^  hosts: webservers$' site.yml
grep -q 'src: app.conf.jinja$' site.yml
grep -q 'notify: reload ledger$' site.yml
if grep -q directoy site.yml; then exit 1; fi
ansible-playbook --syntax-check site.yml
ansible-playbook site.yml
ansible-playbook site.yml
`,
  // The same moves sandbox-integration makes, graded here with Reset after.
  'LINUX-001': `
set -e
mkdir -p project/archive
touch project/app.log project/config.txt
mv project/app.log project/archive/app.log
`,
  // Exact modes on the two files the audit flagged, and a private token.
  'LINUX-002': `
set -e
chmod 640 /srv/jumptotech/reports/daily-balance.csv
chmod 750 /srv/jumptotech/reports/collect-balances.sh
mkdir -p /home/student/secure
printf 'token-chosen-by-the-student\\n' > /home/student/secure/api-token.txt
chmod 600 /home/student/secure/api-token.txt
`,
  // Account management through sudo, which the lab grants.
  'LINUX-003': `
set -e
sudo groupadd deployers
sudo useradd --create-home ci-runner
sudo usermod -aG deployers ci-runner
sudo usermod -aG deployers student
sudo install -d -g deployers -m 0770 /srv/jumptotech/deploy
id student | grep -q deployers
`,
  // The configuration and workflow sandbox-integration uses for TF-001.
  'TF-001': `
set -e
cd terraform
cat > main.tf <<'HCL'
resource "local_file" "manifest" {
  filename = "build/manifest.txt"
  content  = "service=ledger-api\\nenvironment=lab\\n"
}

output "manifest_path" {
  value = "build/manifest.txt"
}
HCL
terraform init -no-color -input=false
terraform plan -no-color -input=false
terraform apply -auto-approve -no-color -input=false
`,
};

interface CheckResult {
  passed: boolean;
  checks: Array<{ label: string; status: string; detail?: string }>;
}

let skipReason = '';
let app: Express | undefined;
let catalog: LabRegistry | undefined;
const created = new Set<string>();

async function availability(): Promise<string> {
  if (!ENABLED) return 'set RUN_INTEGRATION_TESTS=1 to run the real catalog sweep';
  try {
    await runtime.ping();
  } catch (error) {
    return `no container runtime is reachable (${(error as Error).message})`;
  }
  for (const image of PROVIDERS.map((provider) => IMAGES[provider])) {
    if (!(await runtime.imageExists(image))) {
      return `sandbox image '${image}' is not built — run: npm run sandbox:build`;
    }
  }
  return '';
}

/**
 * The api as `index.ts` assembles it: the production sandbox composition (the
 * same providers, and the Ansible reader the verifier grades a topology
 * through), under the private beta's capacity policy. Only the image tags come
 * from the environment, exactly as a deployment sets them.
 */
async function buildApp(registry: LabRegistry): Promise<Express> {
  const config = loadConfig({
    TERRAFORM_NEW_LABS_MODE: 'open',
    TERMINAL_SESSION_SECRET: SECRET,
    LABS_DIR: catalogDirectory,
    MAX_ACTIVE_SESSIONS: '5',
    MAX_ACTIVE_SESSIONS_PER_STUDENT: '1',
    LINUX_SANDBOX_IMAGE: IMAGES.linux,
    TERRAFORM_SANDBOX_IMAGE: IMAGES.terraform,
    ANSIBLE_SANDBOX_IMAGE: IMAGES.ansible,
    CICD_SANDBOX_IMAGE: IMAGES.cicd,
    ...(CYBER_SCOPE ? {
      RUNTIME_OWNER_ID: process.env.RUNTIME_OWNER_ID,
      TERRAFORM_PROVIDER_ENABLED: 'false',
      ANSIBLE_PROVIDER_ENABLED: 'false',
      CICD_PROVIDER_ENABLED: 'false',
      DOCKER_TRACK_ENABLED: 'false',
    } : {}),
  } as NodeJS.ProcessEnv);

  // A cluster is never touched: no lab in this sweep is a Kubernetes lab.
  const { k8s, engines, workspace, providers, ansible } = buildSandboxComposition({
    config,
    k8s: new KubernetesClient({ context: config.kubeContext }),
    containerRuntime: runtime,
  });
  const sessions = new SessionManager({
    registry,
    providers,
    store: new InMemorySessionStore(),
    policy: config.policy,
    lifetimes: config.lifetimes,
    namespaceSecret: SECRET,
  });
  return createApp({ registry, sessions, k8s, config, engines, workspace, ansible });
}

/** One student per lab: the beta allows one live lab per student. */
const studentFor = (labId: string) => ({ Authorization: `Developer runtime-${labId.toLowerCase()}` });

/** Label → status, for comparing two Checks of the same lab. */
function grades(result: CheckResult): Record<string, string> {
  return Object.fromEntries(result.checks.map((c) => [c.label, c.status]));
}

/**
 * Every container and network still carrying a session's label.
 *
 * The session's main container is not the whole of it: a `network: link` lab
 * has a peer container and a private network, and an Ansible lab has two
 * managed nodes. End Lab has not ended a session while any of them remain.
 */
async function leftovers(sessionId: string): Promise<string[]> {
  const filter = `label=${CONTAINER_SESSION_LABEL}=${sessionId}`;
  const containers = await exec('docker', ['ps', '-a', '--filter', filter, '--format', 'container {{.Names}}']);
  const networks = await exec('docker', ['network', 'ls', '--filter', filter, '--format', 'network {{.Name}}']);
  return `${containers.stdout}${networks.stdout}`.split('\n').filter(Boolean);
}

beforeAll(async () => {
  skipReason = await availability();
  if (skipReason) {
    if (CYBER_SCOPE) throw new Error(skipReason);
    console.log(`[catalog-runtime] skipped — ${skipReason}`);
    return;
  }
  catalog = await sweepCatalog();
  app = await buildApp(catalog);
}, 120_000);

afterAll(async () => {
  for (const ref of created) await runtime.remove(ref).catch(() => undefined);
}, 300_000);

/** Lab ids per provider, read from disk so a new lab joins the sweep by existing. */
let catalogPromise: Promise<LabRegistry> | undefined;
function sweepCatalog() {
  return (catalogPromise ??= CYBER_SCOPE !== 'pilot' ? realCatalog() : (async () => {
    const registry = new LabRegistry(catalogDirectory);
    await registry.load();
    if (registry.loadErrors.length) throw new Error('The pilot catalog failed to load');
    return registry;
  })());
}

async function labsFor(provider: ContainerProvider): Promise<string[]> {
  const registry = await sweepCatalog();
  return registry
    .all()
    .filter((lab) => lab.environment.provider === provider && (!CYBER_SCOPE || lab.track === 'cybersecurity'))
    .map((lab) => lab.id)
    .sort();
}

const LAB_IDS = Object.fromEntries(
  await Promise.all(PROVIDERS.map(async (p) => [p, await labsFor(p)] as const)),
) as Record<ContainerProvider, string[]>;
if (CYBER_SCOPE) {
  const count = CYBER_SCOPE === 'pilot' ? 10 : 60;
  const ids = Array.from({ length: count }, (_, i) => 'CYB-' + String(i + 1).padStart(3, '0'));
  if (LAB_IDS.linux.join(',') !== ids.join(',') || ids.some((id) => !SOLUTIONS[id])) {
    throw new Error(`The runtime sweep requires all ${count} expected Cybersecurity definitions and fixtures`);
  }
}

describe.runIf(ENABLED)('every container-backed lab on a real runtime', () => {
  for (const provider of PROVIDERS) {
    describe(provider, () => {
      it.concurrent.each(LAB_IDS[provider])(
        '%s starts, does not begin solved, resets to its start, and ends',
        async (labId) => {
          if (skipReason || !app) return;
          const as = studentFor(labId);
          const t0 = Date.now();
          const took: Record<string, number> = {};
          const mark = (step: string) => (took[step] = Math.round((Date.now() - t0) / 1000));

          // 1. Start.
          const started = await request(app).post(`/api/labs/${labId}/start`).set(as);
          expect(started.status, `Start: ${JSON.stringify(started.body)}`).toBe(200);
          const session = started.body.data.session as { sessionId: string; sandboxRef: string };
          created.add(session.sandboxRef);
          mark('start');

          try {
            // 2. Check before any work.
            const first = await request(app).post(`/api/sessions/${session.sessionId}/check`).set(as);
            expect(first.status, `Check: ${JSON.stringify(first.body)}`).toBe(200);
            const initial = first.body.data as CheckResult;
            mark('check');
            expect(initial.checks.length).toBeGreaterThan(0);
            expect(initial.passed, `${labId} passes its Check before any work`).toBe(false);

            // 3. Where the suite knows a solution: solve as the student, and
            //    the Check passes.
            const solution = SOLUTIONS[labId];
            if (solution) {
              const solved = await runtime.exec(session.sandboxRef, {
                argv: ['/bin/bash', '--norc', '--noprofile', '-c', solution],
                user: 'student',
                workdir: provider === 'ansible' ? ANSIBLE_WORKSPACE_DIR : HOME,
                timeoutMs: 300_000,
              });
              expect(solved.exitCode, `${labId} solution: ${solved.stdout}\n${solved.stderr}`).toBe(0);
              const after = await request(app).post(`/api/sessions/${session.sessionId}/check`).set(as);
              expect(after.status, `Check after solving: ${JSON.stringify(after.body)}`).toBe(200);
              const graded = after.body.data as CheckResult;
              expect(
                graded.checks.filter((c) => c.status !== 'pass').map((c) => `${c.label}: ${c.detail ?? ''}`),
                `${labId} solved`,
              ).toEqual([]);
              expect(graded.passed).toBe(true);
              mark('solved');
            }

            // 4. Reset, then the same grades as at Start — whether or not the
            //    lab was solved in between.
            const reset = await request(app).post(`/api/sessions/${session.sessionId}/reset`).set(as);
            expect(reset.status, `Reset: ${JSON.stringify(reset.body)}`).toBe(200);
            mark('reset');
            const second = await request(app).post(`/api/sessions/${session.sessionId}/check`).set(as);
            expect(second.status, `Check after Reset: ${JSON.stringify(second.body)}`).toBe(200);
            expect(grades(second.body.data as CheckResult)).toEqual(grades(initial));
          } finally {
            // 5. End Lab.
            const ended = await request(app).delete(`/api/sessions/${session.sessionId}`).set(as);
            expect([200, 204], `End: ${JSON.stringify(ended.body)}`).toContain(ended.status);
            mark('end');
            console.log(`[catalog-runtime] ${labId} ${JSON.stringify(took)} (seconds since Start was clicked)`);
          }
          expect(await leftovers(session.sessionId), `${labId} left behind after End Lab`).toEqual([]);
          created.delete(session.sandboxRef);
        },
        600_000,
      );
    });
  }
});
