import { expect, test } from '@playwright/test';
import {
  apiGet, apiSend, endAllSessions, expectTerminalConnected, mySessions, runInTerminal, signIn, uniqueStudent,
} from './support/student.js';

test('the restricted Cybersecurity catalog lists ten labs and denies access outside it', async ({ page, context }) => {
  test.skip(process.env.E2E_PILOT_CATALOG !== '1', 'Requires the isolated restricted catalog');
  await signIn(page, uniqueStudent('cyber-pilot'));
  const catalog = await apiGet(context, '/api/labs?track=cybersecurity');
  expect(catalog.status()).toBe(200);
  const ids = Array.from({ length: 10 }, (_, i) => 'CYB-' + String(i + 1).padStart(3, '0'));
  const labs: { id: string }[] = (await catalog.json()).data.labs;
  expect(labs.map(({ id }) => id).sort()).toEqual(ids);
  for (const id of ids) {
    expect((await apiGet(context, '/api/labs/' + id)).status(), id).toBe(200);
  }
  for (const id of ['CYB-011', 'CYB-060']) {
    expect((await apiGet(context, '/api/labs/' + id)).status(), id).toBe(404);
    expect((await apiSend(context, 'POST', '/api/labs/' + id + '/start')).status(), id).toBe(404);
  }
  expect(await mySessions(context)).toHaveLength(0);
});

test('CYB-007 rejects commented settings and keeps the completed session private', async ({ page, context, browser }) => {
  const peer = await browser.newContext({ baseURL: process.env.E2E_BASE_URL });
  try {
    await signIn(page, uniqueStudent('ssh-review'));
    await page.goto('/#/labs/CYB-007');
    await page.getByRole('button', { name: 'Launch lab' }).click();
    await expectTerminalConnected(page);
    const sessions = await mySessions(context);
    expect(sessions).toHaveLength(1);
    await signIn(await peer.newPage(), uniqueStudent('peer'));
    const path = '/api/sessions/' + sessions[0]!.sessionId;
    for (const action of ['terminal', 'check', 'reset']) {
      expect((await apiSend(peer, 'POST', path + '/' + action)).status()).toBe(404);
    }
    expect(await mySessions(peer)).toHaveLength(0);
    const verify = page.getByRole('button', { name: 'Verify', exact: true });
    const result = page.locator('section.verify');
    const file = '/etc/ssh/sshd_config';
    const keys = 'PermitRootLogin|PasswordAuthentication|X11Forwarding|PermitEmptyPasswords';
    await runInTerminal(page, `sudo sed -Ei '/^(${keys}) /{s/yes/no/;s/^/#/;}' ${file}`);
    await verify.click();
    await expect(result).toContainText('Not complete yet');
    await runInTerminal(page, `sudo sed -Ei '/^#(${keys}) /s/^#//' ${file}`);
    await verify.click();
    await expect(result).toContainText('Saved to your progress');
    await page.reload();
    await expect(page.locator('.workspace__status')).toContainText('Completed');
    expect((await apiSend(peer, 'DELETE', path)).status()).toBe(404);
  } finally {
    await endAllSessions(context);
    await peer.close();
  }
});
