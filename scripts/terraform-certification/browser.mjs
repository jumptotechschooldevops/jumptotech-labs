import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const origin = 'http://127.0.0.1:45871';
const base = origin + '/api/me/certification';
const dir = 'docs/terraform-certification/screenshots/qa-003';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const errors = [];
async function login(username) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) =>
    [origin, 'http://127.0.0.1:45873'].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await page.goto(origin + '/#/tracks/terraform');
  await page.getByText('Sign in', { exact: true }).first().click();
  await page.locator('#username').fill(username);
  await page.locator('#username').press('Enter');
  await page.waitForURL(origin + '/#/tracks/terraform');
  await page
    .getByRole('heading', { name: /Terraform/i })
    .first()
    .waitFor();
  return page;
}
const state = async (p) => (await (await p.request.get(base + '/state')).json()).data;
const post = (p, data) => p.request.post(base + '/action', { data, headers: { Origin: origin } });
const click = (page, name) => page.getByRole('button', { name }).first().click();
const tab = (page, name) =>
  page.getByRole('navigation', { name: 'Certification' }).getByText(name, { exact: true }).click();
async function shot(page, name) {
  await page.waitForTimeout(220);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
  await page.screenshot({
    path: dir + '/' + name + '.png',
    fullPage: true,
    mask: [
      page.locator('input[type=text],textarea,[contenteditable=true]'),
      page.getByText(/student-one|student-two|E2E|@/i),
    ],
    maskColor: '#243642',
    animations: 'disabled',
  });
}
try {
  const p = await login('student-one');
  await p.goto(origin + '/#/');
  await p.getByRole('heading', { name: /Welcome/ }).waitFor();
  await shot(p, 'dashboard');
  await p.goto(origin + '/#/tracks/terraform');
  await p.getByText('Terraform Certification Center →').click();
  await p.getByText('Domain performance').waitFor();
  await shot(p, 'overview');
  await tab(p, 'Study');
  await p.getByPlaceholder('Try state locking').fill('locking');
  await p.getByText('Describe state locking', { exact: true }).click();
  await p.locator('.cc-check textarea').first().fill('Prevent concurrent writes to state');
  await shot(p, 'lesson');
  await click(p, 'Submit answer');
  await p.getByText(/Compare your answer/).waitFor();
  if (await p.getByText('Mark as completed').count()) await click(p, 'Mark as completed');
  await p.getByText(/Lesson completed/).waitFor();
  await p.reload();
  await p.getByText(/Lesson completed/).waitFor();
  assert((await state(p)).state.checks.length);
  await tab(p, 'Interviews');
  await p.getByLabel('Your answer').fill('Use declarations, a reviewed plan and a controlled apply.');
  await shot(p, 'interviews');
  await click(p, 'Reveal answer');
  await p.locator('input[name=score]').nth(3).click();
  await p.getByText(/Self-rating saved/).waitFor();
  await p.reload();
  await p.getByLabel('Your answer').waitFor();
  assert(Object.values((await state(p)).state.interviews).some((x) => x.score === 3));
  await tab(p, 'Practice');
  await p.getByLabel('Session size').selectOption('5');
  await click(p, 'Start practice');
  if (!(await p.getByText('★ Bookmarked').count())) await click(p, 'Bookmark');
  await p.getByText('★ Bookmarked').waitFor();
  const practicing = (await state(p)).state.attempts[0];
  await p.reload();
  await p.getByText('★ Bookmarked').waitFor();
  assert.equal((await state(p)).state.attempts[0].id, practicing.id);
  for (let i = 0; i < 5; i++) {
    await p.locator('fieldset input').first().click();
    if (!i) await shot(p, 'practice');
    await click(p, 'Submit answer');
    await p.getByText('Correct answer', { exact: true }).waitFor();
    if (i < 4) await click(p, 'Next →');
  }
  await click(p, 'Finish practice');
  await p.getByText('Domain results').waitFor();
  await tab(p, 'Mock exams');
  await shot(p, 'forms');
  await click(p, /Start exam|Retake/);
  await p.locator('fieldset input').first().click();
  await p.getByText('Answer saved').waitFor();
  await click(p, 'Flag for review');
  await p.getByText('⚑ Flagged').waitFor();
  const active = await state(p);
  assert.equal(active.items.length, 60);
  assert(!JSON.stringify(active).includes('"explanation":'));
  assert(active.state.bookmarks.length > 0);
  const a = active.state.attempts[0];
  assert.equal(a.deadline - a.started, 3600000);
  assert(a.started <= active.now && active.now < a.deadline);
  for (const item of active.items)
    assert.deepEqual(Object.keys(item).sort(), ['id', 'options', 'question', 'type']);
  assert(!active.feedback && !a.result);
  assert.equal(
    (
      await post(p, {
        action: 'save',
        key: a.id,
        index: 0,
        deadline: a.deadline + 60000,
        revision: active.state.revision,
      })
    ).status(),
    400,
  );
  assert.equal(
    (await post(p, { action: 'review', key: a.id, index: 0, revision: active.state.revision })).status(),
    409,
  );
  await p.reload();
  await p.getByText('⚑ Flagged').waitFor();
  assert(await p.locator('fieldset input').first().isChecked());
  const resumed = (await state(p)).state.attempts[0];
  assert.equal(resumed.id, a.id);
  assert.equal(resumed.deadline, a.deadline);
  assert.deepEqual(resumed.answers, a.answers);
  await shot(p, 'exam');
  await p.setViewportSize({ width: 390, height: 844 });
  await shot(p, 'mobile-exam');
  await p.setViewportSize({ width: 1440, height: 1024 });
  await click(p, 'Submit exam');
  await click(p, 'Confirm submission');
  await p.getByText('Weakest objectives').waitFor();
  const finished = (await state(p)).state;
  const exam = finished.attempts[0];
  assert.equal(exam.id, a.id);
  assert([0, 1].includes(exam.result.points));
  assert.equal(exam.result.passed, false);
  assert.equal((await post(p, { action: 'finish', key: a.id, revision: finished.revision })).status(), 409);
  assert.equal((await state(p)).state.revision, finished.revision);
  await shot(p, 'results');
  await click(p, 'Question 1,');
  await p.getByText('Correct answer', { exact: true }).waitFor();
  await tab(p, 'Mock exams');
  await p
    .locator('a[href$="' + a.id + '"]')
    .first()
    .click();
  await p.reload();
  await p.getByText('Weakest objectives').waitFor();
  assert.deepEqual((await state(p)).state.attempts[0].result, exam.result);
  await tab(p, 'Overview');
  // Results and Overview both render this link. Wait for the dashboard
  // panel so the href and click refer to the same recommendation.
  const panel = p.locator('section').filter({
    has: p.getByRole('heading', { name: 'Recommended next steps', exact: true }),
  });
  const recommendation = panel.getByRole('link', { name: 'Practice questions →' });
  const href = await recommendation.getAttribute('href');
  const code = new URLSearchParams(href.split('?')[1]).get('id');
  const counts = {};
  for (const map of [
    finished.practice,
    ...finished.attempts.filter((x) => x.deadline && x.result).map((x) => x.result.objectives),
  ]) {
    for (const [id, value] of Object.entries(map)) {
      counts[id] ??= { right: 0, total: 0 };
      counts[id].right += value.right;
      counts[id].total += value.total;
    }
  }
  assert(counts[code] && counts[code].right === 0);
  await recommendation.click();
  await p.waitForURL(origin + '/' + href);
  await p.getByText('Build a practice session').waitFor();
  assert.equal(await p.getByRole('combobox', { name: /^Objective/ }).inputValue(), code);
  await tab(p, 'Overview');
  await p.setViewportSize({ width: 768, height: 1024 });
  await shot(p, 'tablet');
  await p.setViewportSize({ width: 390, height: 844 });
  await shot(p, 'mobile');
  const b = await login('student-two');
  const bState = await state(b);
  assert(!bState.state.attempts.some((x) => x.id === a.id));
  for (const action of ['review', 'save', 'finish']) {
    assert.equal(
      (
        await post(b, {
          action,
          key: a.id,
          ...(action === 'finish' ? {} : { index: 0 }),
          revision: bState.state.revision,
        })
      ).status(),
      404,
    );
  }
  const payload = { action: 'start', key: 'E2', revision: bState.state.revision };
  const race = await Promise.all([post(b, payload), post(b, payload)]);
  assert.deepEqual(race.map((r) => r.status()).sort(), [200, 409]);
  const saved = await state(b);
  const malformed = await post(b, {
    action: 'save',
    key: saved.state.attempts[0].id,
    index: 1,
    values: [1, 1],
    revision: saved.state.revision,
  });
  assert.equal(malformed.status(), 400);
  assert.equal((await state(b)).state.revision, saved.state.revision);
  assert.equal(
    (
      await post(b, { action: 'finish', key: saved.state.attempts[0].id, revision: saved.state.revision })
    ).status(),
    200,
  );
  const denied = await login('not-authorized');
  assert.equal((await denied.request.get(base + '/state')).status(), 403);
  const anon = await browser.newContext();
  assert.equal((await anon.request.get(base + '/catalog')).status(), 401);
  for (const path of ['bank.json', 'review/history.json', 'practice.txt', 'interviews.json']) {
    const response = await anon.request.get(
      origin + '/@fs/' + process.cwd() + '/content/terraform-certification/' + path,
    );
    assert([403, 404].includes(response.status()), 'private file served: ' + path);
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS OIDC, study, practice, interviews, timed form, persistence, isolation, preview restrictions, desktop/tablet/mobile',
  );
} catch (e) {
  console.error('Browser verification failed', e.name, errors.length, 'page errors');
  throw e;
} finally {
  await browser.close();
}
