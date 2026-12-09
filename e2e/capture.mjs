// Optional. From the repo root: npm install playwright && npx playwright install chromium
// then: node e2e/capture.mjs
// Requires the API on port 4000 and Expo web on port 8081.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const base = 'http://127.0.0.1:8081';
const out = new URL('../docs/screenshots/', import.meta.url);
const shots = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 834, height: 1112 },
];

const text = (page, value, options) => page.getByText(value, options).locator('visible=true');
const button = (page, name) => page.getByRole('button', { name }).locator('visible=true');

async function shot(page, file) {
  await page.screenshot({ path: new URL(file, out).pathname });
}

async function openHome(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await text(page, 'SAFETY', { exact: true }).waitFor({ timeout: 120000 });
}

const browser = await chromium.launch();
const problems = [];

try {
  await mkdir(out, { recursive: true });

  for (const size of shots) {
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 2,
    });
    page.on('pageerror', (error) => problems.push(`${size.name} ${error.message}`));
    await openHome(page);
    await shot(page, `${size.name}-home.png`);

    await text(page, 'SAFETY', { exact: true }).click();
    await text(page, 'WHAT HAPPENED? TAP ONE').waitFor();
    await text(page, 'NOT BREATHING / UNRESPONSIVE').click();
    await page.locator('[data-testid="draft-banner"] >> visible=true').first().waitFor();
    await text(page, 'Push hard and fast').waitFor();
    await button(page, 'CALL 911').waitFor();
    await shot(page, `${size.name}-safety.png`);

    await button(page, 'HOME').click();
    await text(page, 'WHAT HAPPENED? TAP ONE').waitFor();
    await button(page, 'Main menu').click();
    await text(page, 'TIMESHEETS', { exact: true }).click();
    await button(page, 'Sign in as Dana Okonkwo').click();
    await text(page, 'Marcus Hale').first().waitFor();
    await text(page, 'Regular 32.00').waitFor();
    await shot(page, `${size.name}-timesheet.png`);

    await button(page, 'Main menu').click();
    await text(page, 'CONTACTS', { exact: true }).click();
    await text(page, 'Example directory').waitFor();
    await text(page, 'Casey Brooks').waitFor();
    await shot(page, `${size.name}-contacts.png`);
    await page.close();
  }

  const flow = await browser.newPage({ viewport: { width: 390, height: 844 } });
  flow.on('pageerror', (error) => problems.push(`flow ${error.message}`));
  await openHome(flow);
  await text(flow, 'TIMESHEETS', { exact: true }).click();
  await button(flow, 'Sign in as Dana Okonkwo').click();
  await button(flow, 'Add hours').click();
  await button(flow, 'Save line').click();
  await button(flow, 'Save draft').click();
  await text(flow, 'Draft saved.').waitFor();
  await text(flow, /Regular 40\.00/).waitFor();

  await button(flow, 'Main menu').click();
  await text(flow, 'CONTACTS', { exact: true }).click();
  await flow.getByPlaceholder('Search name, title, phone').fill('steward');
  await text(flow, 'Casey Brooks').waitFor();
  await text(flow, 'Sam Patel').waitFor({ state: 'hidden' });

  await flow.goto(`${base}/safety/emergency`);
  await text(flow, 'MetroHealth').waitFor();
  await button(flow, 'Job 2512').click();
  await text(flow, 'UH Cleveland').waitFor();

  await flow.goto(`${base}/safety/cpr`);
  await text(flow, '[TBC*]').first().waitFor();
  await button(flow, 'NOTIFY & REPORT').click();
  await text(flow, 'OSHA REPORTING').waitFor();
  await flow.close();

  const offline = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await offline.route('**/api/**', (route) => route.abort());
  await offline.route('**/127.0.0.1:4000/**', (route) => route.abort());
  await openHome(offline);
  await text(offline, 'SAFETY', { exact: true }).click();
  await text(offline, 'NOT BREATHING / UNRESPONSIVE').click();
  await text(offline, 'Push hard and fast').waitFor();
  await offline.locator('[data-testid="draft-banner"] >> visible=true').first().waitFor();
  await button(offline, 'Main menu').click();
  await text(offline, 'CONTACTS', { exact: true }).click();
  await text(offline, 'Dana Okonkwo').waitFor();
  await offline.close();

  const admin = await browser.newPage({ viewport: { width: 834, height: 1112 } });
  await openHome(admin);
  await text(admin, 'TIMESHEETS', { exact: true }).click();
  await button(admin, 'Sign in as Avery Chen').click();
  await button(admin, 'Approve').first().waitFor();
  await admin.close();
} finally {
  await browser.close();
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('captured');
