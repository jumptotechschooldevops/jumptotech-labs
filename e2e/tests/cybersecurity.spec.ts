import { expect, test } from '@playwright/test';
import {
  apiSend, endAllSessions, expectTerminalConnected, mySessions, runInTerminal, signIn, uniqueStudent,
} from './support/student.js';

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
