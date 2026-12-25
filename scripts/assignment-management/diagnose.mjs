import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
const cert = '/tracks/terraform/certification';
try {
  for (const [port, name, path] of [
    [45871, 'unlisted-student', cert],
    [45911, 'coach', '/assignments'],
    [45911, 'student-one', '/assignments'],
    [45871, 'student-one', cert],
  ]) {
    const root = 'http://127.0.0.1:' + port;
    const p = await browser.newPage();
    p.setDefaultTimeout(8000);
    await p.route('**/*', (r) =>
      [root, 'http://127.0.0.1:' + (port + 2)].includes(new URL(r.request().url()).origin)
        ? r.continue()
        : r.abort(),
    );
    p.on('pageerror', (e) => console.log('pageerror', e.name));
    p.on('console', (m) => {
      if (m.type() === 'error') console.log('console', m.text().slice(0, 65));
    });
    p.on('response', (r) => {
      if (r.status() >= 400) console.log('HTTP', r.status(), new URL(r.url()).pathname);
    });
    await p.goto(root + '/#' + path);
    await p.getByText('Sign in', { exact: true }).first().click();
    await p.locator('#username').fill(name);
    await p.locator('#username').press('Enter');
    await p.locator('.assignments .body,.cc,.callout--warning').first().waitFor();
    const session = (await (await p.request.get(root + '/auth/session')).json()).data;
    console.log(port, name, session.authenticated, session.identity.role);
    for (const sub of ['/api/assignments', '/api/me/certification/catalog', '/api/me/certification/state']) {
      const r = await p.request.get(root + sub);
      console.log(sub, r.status(), r.ok() ? '' : (await r.json().catch(() => ({}))).error?.code);
    }

    await p.reload();
    await p.locator('.assignments .body,.cc,.callout--warning').first().waitFor();
    if (name === 'unlisted-student') {
      await p.getByText(/This account cannot access/).waitFor();
    } else {
      const main = p.getByRole('navigation', { name: 'Main', exact: true });
      const links = await main.locator('a').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')));
      for (const href of links) {
        if (!href.startsWith('#')) {
          assert.equal(href, 'http://127.0.0.1:45911/#/assignments');
          continue;
        }
        await p.goto(root + '/' + href);
        await p.locator('main h1').first().waitFor();
        await p.waitForTimeout(220);
        assert(!/Page not found|preview is unavailable/.test(await p.locator('main').innerText()));
        console.log(href, await p.locator('main h1').first().innerText());
      }
      await p.goto(root + '/#' + path);
      if (port === 45871) {
        for (const label of ['Overview', 'Study', 'Practice', 'Mock exams', 'Interviews']) {
          await p
            .getByRole('navigation', { name: 'Certification' })
            .getByText(label, { exact: true })
            .click();
          await p.reload();
          await p.locator('.cc-tabs [aria-current=page]').waitFor();
          assert.equal(await p.locator('.cc-tabs [aria-current=page]').innerText(), label);
          console.log(label, 'reload OK');
        }
      } else {
        await p.locator('.assignments .body').waitFor();
        if (name === 'coach')
          for (const label of ['Batches', 'Assignments', 'New assignment', 'Overview']) {
            await p.locator('.assignments').getByRole('button', { name: label, exact: true }).click();
            console.log(label, 'OK');
          }
      }
    }
    await p.close();
  }
} finally {
  await browser.close();
}
