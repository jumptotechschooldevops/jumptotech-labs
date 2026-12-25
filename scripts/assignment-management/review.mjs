import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true, headless: false });
const ctx = await browser.newContext({ viewport: null });
const url = 'http://127.0.0.1:45911/#/assignments';
await ctx.route('**/*', (r) =>
  [
    'http://127.0.0.1:45911',
    'http://127.0.0.1:45913',
    'http://127.0.0.1:45871',
    'http://127.0.0.1:45873',
  ].includes(new URL(r.request().url()).origin)
    ? r.continue()
    : r.abort(),
);
const overview = await ctx.newPage();
await overview.goto(url);
await overview.getByText('Sign in', { exact: true }).first().click();
await overview.locator('#username').fill('coach');
await overview.locator('#username').press('Enter');
await overview.getByRole('heading', { name: 'Instructor Dashboard' }).waitFor();
async function show() {
  for (const tab of ['Batches', 'Assignments', 'New assignment']) {
    const p = await ctx.newPage();
    await p.goto(url);
    const click = (name) => p.locator('.assignments').getByRole('button', { name, exact: true }).click();
    await click(tab === 'New assignment' ? 'Assignments' : tab);
    if (tab === 'New assignment') await click(tab);
  }
  const certificate = await ctx.newPage();
  await certificate.goto('http://127.0.0.1:45871/#/tracks/terraform/certification');
  await certificate.getByText('Sign in', { exact: true }).first().click();
  await certificate.locator('#username').fill('student-one');
  await certificate.locator('#username').press('Enter');
  await certificate.locator('.cc-tabs').waitFor();
  await certificate.reload();
  await certificate.locator('.cc-tabs').waitFor();
  await overview.reload();
  await overview.locator('.assignments .roster').waitFor();
  await overview.getByRole('heading', { name: 'Instructor Dashboard' }).waitFor();
  await overview.bringToFront();
  console.log('Coach dashboard ready');
}
await show();
