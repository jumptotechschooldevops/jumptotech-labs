import { execFile } from 'node:child_process';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import {
  apiGet, apiSend, endAllSessions, expectTerminalConnected, LAB_ID, LINUX_001_SOLUTION,
  mySessions, runInTerminal, signIn, uniqueStudent,
} from './support/student.js';
import { setRole } from './support/operator.js';
import { requiredEnv } from './support/env.js';

const exec = promisify(execFile);

// Host unlink resolves before a Docker Desktop bind mount necessarily reflects
// the change. Observe the actual Nginx file view before asserting HTTP behavior.
async function waitForWebFlags(project: string, drain: boolean, freeze: boolean): Promise<void> {
  const { stdout } = await exec('docker', [
    'ps', '-q', '--filter', `label=com.docker.compose.project=${project}`,
    '--filter', 'label=com.docker.compose.service=web',
  ], { timeout: 5000 });
  const container = stdout.trim();
  expect(container, 'exactly one running web container in the verified test project').toMatch(/^[a-f0-9]{12,64}$/);
  await exec('docker', [
    'exec', container, 'sh', '-ec', `
      matches() {
        if [ "$2" = 1 ]; then [ -f "$1" ]; else [ ! -e "$1" ]; fi
      }
      attempt=0
      until matches /etc/nginx/jumptotech/maintenance/drain "$1" &&
            matches /etc/nginx/jumptotech/maintenance/freeze "$2"; do
        attempt=$((attempt + 1))
        [ "$attempt" -lt 40 ] || { echo 'web maintenance flags did not converge' >&2; exit 1; }
        sleep 0.1
      done
    `, 'maintenance-probe', drain ? '1' : '0', freeze ? '1' : '0',
  ], { timeout: 8000 });
}

test('isolated OIDC rollout, classroom permissions and maintenance drain', async ({ page, browser }) => {
  const project = process.env.E2E_PROJECT ?? '';
  test.skip(!/^jtt-(?:r015-[a-z0-9-]+|r016-[a-f0-9]{10})$/.test(project) || process.env.E2E_RELEASE_SAFETY !== '1',
    'Requires the isolated release-safety Compose project');
  expect(new URL(requiredEnv('E2E_BASE_URL')).hostname).toBe('127.0.0.1');
  const dotenv = await readFile(fileURLToPath(new URL('../.stack/stack.env', import.meta.url)), 'utf8');
  expect(/^COMPOSE_PROJECT_NAME=([a-z0-9-]+)$/m.exec(dotenv)?.[1]).toBe(project);
  expect(/^E2E_TF_ROLLOUT_MODE=([a-z]+)$/m.exec(dotenv)?.[1]).toBe('closed');
  const flag = fileURLToPath(new URL('../.stack/maintenance/drain', import.meta.url));
  const student = page.context();
  const instructor = await browser.newContext();
  const freeze = fileURLToPath(new URL('../.stack/maintenance/freeze', import.meta.url));
  let created = false;
  let frozen = false;
  try {
    await signIn(page, uniqueStudent('r015-student'));
    const instructorName = uniqueStudent('r015-coach');
    await signIn(await instructor.newPage(), instructorName);
    setRole(instructorName, 'INSTRUCTOR');
    expect((await apiGet(student, '/api/admin/classroom')).status()).toBe(403);
    expect((await apiGet(instructor, '/api/admin/classroom')).status()).toBe(200);

    const catalog = await apiGet(student, '/api/labs?track=terraform');
    expect(catalog.status()).toBe(200);
    const rows = (await catalog.json()).data.labs as { id: string; availability: { available: boolean } }[];
    expect(rows).toHaveLength(50);
    expect(rows.find(({ id }) => id === 'TF-007')?.availability.available).toBe(false);
    const lockedDetail = await apiGet(student, '/api/labs/TF-007');
    expect(lockedDetail.status()).toBe(403);
    expect((await lockedDetail.json()).error.code).toBe('LAB_ROLLOUT_DENIED');
    const refused = await apiSend(student, 'POST', '/api/labs/TF-007/start');
    expect(refused.status()).toBe(403);
    expect((await refused.json()).error.code).toBe('LAB_ROLLOUT_DENIED');

    await waitForWebFlags(project, false, false);
    await page.goto(`/#/labs/${LAB_ID}`);
    await page.getByRole('button', { name: 'Launch lab' }).click();
    await expectTerminalConnected(page);
    const [active] = await mySessions(student);
    if (!active) throw new Error('the isolated student did not get a session');
    expect(active.labId).toBe(LAB_ID);
    await writeFile(flag, '', { flag: 'wx' });
    created = true;
    await waitForWebFlags(project, true, false);
    const paused = await apiSend(instructor, 'POST', `/api/labs/${LAB_ID}/start`);
    expect(paused.status()).toBe(503);
    expect((await paused.json()).error.code).toBe('LAB_LAUNCHES_PAUSED');
    expect((await mySessions(student)).map(({ sessionId }) => sessionId)).toContain(active.sessionId);
    expect((await apiSend(student, 'POST', `/api/sessions/${active.sessionId}/activity`)).ok()).toBe(true);
    await runInTerminal(page, LINUX_001_SOLUTION);
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await expect(page.locator('section.verify')).toContainText('Saved to your progress', { timeout: 60_000 });
    expect((await apiSend(student, 'DELETE', `/api/sessions/${active.sessionId}`)).ok()).toBe(true);
    expect(await mySessions(student)).toHaveLength(0);
    const saved = await apiGet(student, '/api/me/progress');
    expect(saved.status()).toBe(200);
    const progressBefore = (await saved.json()).data.tracks;
    expect(progressBefore).toEqual(expect.arrayContaining([expect.objectContaining({
      labs: expect.arrayContaining([expect.objectContaining({ labId: LAB_ID, status: 'COMPLETED' })]),
    })]));
    await writeFile(freeze, '', { flag: 'wx' });
    frozen = true;
    await waitForWebFlags(project, true, true);
    const frozenCatalog = await apiGet(student, '/api/labs');
    expect(frozenCatalog.status()).toBe(503);
    expect((await frozenCatalog.json()).error.code).toBe('LAB_LAUNCHES_PAUSED');
    await unlink(freeze);
    frozen = false;
    await unlink(flag);
    created = false;
    await waitForWebFlags(project, false, false);
    expect((await apiGet(student, '/api/labs')).status()).toBe(200);
    const restored = await apiGet(student, '/api/me/progress');
    expect(restored.status()).toBe(200);
    expect((await restored.json()).data.tracks).toEqual(progressBefore);
    expect((await apiSend(student, 'POST', '/api/labs/TF-007/start')).status()).toBe(403);
  } finally {
    if (frozen) await unlink(freeze);
    if (created) await unlink(flag);
    await endAllSessions(student);
    await instructor.close();
  }
});
