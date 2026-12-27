import { expect, test, type BrowserContext } from '@playwright/test';
import { signIn, uniqueStudent, endAllSessions, expectTerminalConnected, runInTerminal, mySessions } from './support/student.js';

test('five distinct students can initialize providers in isolated Terraform terminals', async ({browser}) => {
  test.skip(process.env.E2E_TF005 !== '1', 'Dedicated local Terraform stack only');
  test.setTimeout(600000);
  const owner = process.env.E2E_RUNTIME_OWNER_ID;
  expect(owner).toBe(process.env.E2E_PROJECT);
  expect(owner).toMatch(/^(jtt-tf005|jtt-r8-[a-f0-9]{10})$/);
  expect(process.env.E2E_BASE_URL).toBe(owner === 'jtt-tf005' ? 'http://127.0.0.1:33700' : 'http://127.0.0.1:33806');
  const contexts: BrowserContext[] = [];
  try {
    const students = [];
    for (const lab of ['TF-001','TF-014','TF-001','TF-014','TF-001']) {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      const name = uniqueStudent('capacity');
      await signIn(page, name);
      await page.goto('/#/labs/'+lab);
      await expect(page.getByRole('button',{name:'Launch lab'})).toBeEnabled();
      students.push({name, page, lab, context});
    }
    await Promise.all(students.map(({page}) => page.getByRole('button',{name:'Launch lab'}).click()));
    const ids = await Promise.all(students.map(async ({page,lab,context,name}) => {
      await expect(page.locator('.workspace__status')).toContainText('Ready',{timeout:180000});
      await expectTerminalConnected(page);
      const sessions = await mySessions(context);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.labId).toBe(lab);
      expect(await runInTerminal(page,'cd terraform && terraform init -input=false -backend=false >/dev/null 2>&1 && echo '+name+' > ../owner && echo OK',120000)).toBe('OK');
      return sessions[0]!.sessionId;
    }));
    expect(new Set(ids).size).toBe(5);
    for (const {page,name} of students) expect(await runInTerminal(page,'cat ~/owner')).toBe(name);
  } finally {
    for (const context of contexts) {
      try { await endAllSessions(context); } finally { await context.close(); }
    }
  }
});
