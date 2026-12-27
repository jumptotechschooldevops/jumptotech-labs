import { readFile, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import {
  apiGet, apiSend, endAllSessions, LAB_ID, mySessions, signIn, uniqueStudent,
} from './support/student.js';
import { setRole } from './support/operator.js';
import { requiredEnv } from './support/env.js';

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

    expect((await apiSend(student, 'POST', `/api/labs/${LAB_ID}/start`)).ok()).toBe(true);
    const [active] = await mySessions(student);
    if (!active) throw new Error('the isolated student did not get a session');
    expect(active.labId).toBe(LAB_ID);
    await writeFile(flag, '', { flag: 'wx' });
    created = true;
    const paused = await apiSend(instructor, 'POST', `/api/labs/${LAB_ID}/start`);
    expect(paused.status()).toBe(503);
    expect((await paused.json()).error.code).toBe('LAB_LAUNCHES_PAUSED');
    expect((await mySessions(student)).map(({ sessionId }) => sessionId)).toContain(active.sessionId);
    expect((await apiSend(student, 'POST', `/api/sessions/${active.sessionId}/activity`)).ok()).toBe(true);
    expect((await apiSend(student, 'DELETE', `/api/sessions/${active.sessionId}`)).ok()).toBe(true);
    expect(await mySessions(student)).toHaveLength(0);
    await writeFile(freeze, '', { flag: 'wx' });
    frozen = true;
    expect((await apiGet(student, '/api/labs')).status()).toBe(503);
    await unlink(freeze);
    frozen = false;
    await unlink(flag);
    created = false;
    expect((await apiGet(student, '/api/labs')).status()).toBe(200);
    expect((await apiSend(student, 'POST', '/api/labs/TF-007/start')).status()).toBe(403);
  } finally {
    if (frozen) await unlink(freeze);
    if (created) await unlink(flag);
    await endAllSessions(student);
    await instructor.close();
  }
});
