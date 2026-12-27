import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, test } from '@playwright/test';
import { signIn, uniqueStudent, endAllSessions, expectTerminalConnected, runInTerminal, mySessions } from './support/student.js';

// Read the existing TF-001 fixture as a literal, without importing or executing the API suite.
function solution(lab: string): string {
  if (lab !== 'TF-001') {
    const fixture = process.env.E2E_TF_SOLUTIONS_FILE ?? new URL('../../_004/private-solutions.json', import.meta.url);
    const text = JSON.parse(readFileSync(fixture, 'utf8'))[lab];
    if (typeof text === 'string' && text.length > 0) return text;
  } else {
    const src = readFileSync(new URL('../../apps/api/test/catalog-runtime-integration.test.ts', import.meta.url),'utf8');
    const ast = ts.createSourceFile('fixture.ts',src,ts.ScriptTarget.Latest);
    let result = '';
    function visit(node: ts.Node) {
      if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) && node.name.text === lab
          && ts.isNoSubstitutionTemplateLiteral(node.initializer)) result = node.initializer.text;
      ts.forEachChild(node,visit);
    }
    visit(ast);
    if (result) return result;
  }
  throw Error('Missing local test input for '+lab);
}

for (const lab of ['TF-001','TF-007','TF-014','TF-024','TF-035','TF-045','TF-050']) {
test(lab+' student can work offline and retain completion', async ({page, context}) => {
  test.setTimeout(420000);
  test.skip(process.env.E2E_TF005 !== '1', 'Requires the dedicated local Terraform stack');
  const owner = process.env.E2E_RUNTIME_OWNER_ID;
  expect(owner).toBe(process.env.E2E_PROJECT);
  if (owner && /^jtt-r016-[a-f0-9]{10}$/.test(owner)) {
    const base = new URL(process.env.E2E_BASE_URL ?? '');
    expect(base.origin).toMatch(/^http:\/\/127\.0\.0\.1:[0-9]+$/);
    const stack = readFileSync(new URL('../.stack/stack.env', import.meta.url), 'utf8');
    expect(/^COMPOSE_PROJECT_NAME=([a-z0-9-]+)$/m.exec(stack)?.[1]).toBe(owner);
    expect(/^WEB_PORT=([0-9]+)$/m.exec(stack)?.[1]).toBe(base.port);
    expect(/^E2E_TF_ROLLOUT_MODE=([a-z]+)$/m.exec(stack)?.[1]).toBe('open');
  } else {
    expect(owner).toMatch(/^(jtt-tf005|jtt-r8-[a-f0-9]{10})$/);
    expect(process.env.E2E_BASE_URL).toBe(owner === 'jtt-tf005' ? 'http://127.0.0.1:33700' : 'http://127.0.0.1:33806');
  }
  const answer = solution(lab);
  const student = uniqueStudent('tf');
  await signIn(page, student);
  try {
    await page.getByRole('navigation', {name:'Main'}).getByRole('link', {name:'Labs'}).click();
    const search = page.getByRole('searchbox', {name:'Search'});
    await page.getByRole('combobox', {name:'Track'}).selectOption({label:'Terraform (50)'});
    await expect(page.getByRole('region',{name:'Terraform'}).getByRole('article')).toHaveCount(50);
    await expect(page.getByRole('status').filter({hasText:/Showing 50 of/})).toBeVisible();
    await search.fill(lab);
    await page.locator('a[href="#/labs/'+lab+'"]').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', {name:'Launch lab'}).click();
    const status = page.locator('.workspace__status');
    await expect(status).toContainText('Ready', {timeout:120000});
    await expectTerminalConnected(page);
    expect((await mySessions(context))[0]?.labId).toBe(lab);
    const verify = page.getByRole('button', {name:'Verify', exact:true});
    await verify.click();
    await expect(page.locator('section.verify')).toContainText('Not complete yet');
    const encoded = Buffer.from(answer).toString('base64');
    await page.locator('.terminal-surface').click();
    await page.keyboard.insertText('echo '+encoded+' | base64 -d | bash --norc --noprofile >/dev/null 2>&1 && echo TF$((10+4))DONE');
    await page.keyboard.press('Enter');
    await expect(page.locator('.xterm-rows')).toContainText('TF14DONE', {timeout:90000});
    if (lab === 'TF-014') expect(await runInTerminal(page,'test -s terraform/plan.json && echo OK')).toBe('OK');
    await verify.click();
    await expect(page.locator('section.verify')).toContainText('Saved to your progress', {timeout:60000});
    await page.reload();
    await expect(status).toContainText('Completed');
    await page.getByRole('button', {name:'End lab'}).click();
    await page.getByRole('alertdialog').getByRole('button', {name:'End lab'}).click();
    await expect(page.getByRole('heading',{name:'Lab ended'})).toBeVisible({timeout:60000});
    await context.clearCookies();
    await signIn(page,student);
    await page.getByRole('navigation',{name:'Main'}).getByRole('link',{name:'Progress'}).click();
    await expect(page.getByRole('progressbar',{name:/^Overall: 1 of \d+ labs completed$/})).toBeVisible();
  } finally {
    await endAllSessions(context);
  }
});
}
