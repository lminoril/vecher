// Проверка в WebKit (движок Safari): десктопный вид и iPhone-эмуляция.
// Нужен запущенный `npm run preview` (4173) и установленный WebKit:
// npx playwright-core install webkit
import { webkit, devices } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = path.join(root, 'docs', 'screens');
const baseUrl = process.env.VECHER_PREVIEW_URL ?? 'http://127.0.0.1:4173';
await mkdir(screensDir, { recursive: true });

const browser = await webkit.launch({ headless: true });
const problems = [];

function watch(page) {
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
}

async function ready(page) {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

// ---------- Mac-подобный десктопный WebKit ----------
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  watch(page);
  await ready(page);
  console.log('webkit desktop title:', await page.locator('.page-head h1').innerText());
  console.log('webkit desktop overflow:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await page.screenshot({ path: path.join(screensDir, 'evening-webkit.png'), fullPage: false });
  await page.locator('.btn--spin').click();
  await page.locator('.result__title').waitFor({ state: 'visible', timeout: 7000 });
  console.log('webkit desktop spin result:', await page.locator('.result__title').innerText());
  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(400);
  console.log('webkit desktop library cards:', await page.locator('.item-card').count());
  await page.screenshot({ path: path.join(screensDir, 'library-webkit.png'), fullPage: false });
  await page.getByRole('button', { name: 'Открытия', exact: true }).click();
  await page.locator('.catalog-card').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(900);
  console.log('webkit desktop discover cards:', await page.locator('.catalog-card').count());
  await page.screenshot({ path: path.join(screensDir, 'discover-webkit.png'), fullPage: false });
  await page.getByRole('button', { name: 'Настройки', exact: true }).click();
  await page.waitForTimeout(500);
  console.log('webkit desktop settings:', await page.locator('.page-head h1').innerText());
  await context.close();
}

// ---------- iPhone 13 в WebKit ----------
{
  const iPhone = devices['iPhone 13'];
  const context = await browser.newContext({ ...iPhone, locale: 'ru-RU' });
  const page = await context.newPage();
  watch(page);
  await ready(page);
  console.log('webkit iPhone UA is iOS:', /iPhone|iPad|iPod/.test(await page.evaluate(() => navigator.userAgent)));
  console.log('webkit iPhone overflow:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  console.log('webkit iPhone touch:', await page.evaluate(() => 'ontouchstart' in window || navigator.maxTouchPoints > 0));
  await page.screenshot({ path: path.join(screensDir, 'evening-iphone-webkit.png'), fullPage: false });

  await page.locator('.btn--spin').click();
  await page.locator('.result__title').waitFor({ state: 'visible', timeout: 7000 });
  console.log('webkit iPhone spin result:', await page.locator('.result__title').innerText());
  await page.waitForTimeout(1200);
  await page.locator('.stage').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screensDir, 'result-iphone-webkit.png'), fullPage: false });

  await page.locator('.mobile-nav__item').filter({ hasText: 'Итоги' }).click();
  await page.waitForTimeout(450);
  await page.locator('.page-head__add').click();
  await page.locator('.item-form').waitFor({ state: 'visible', timeout: 3000 });
  await page.waitForTimeout(300);
  const inputFont = await page.locator('#f-title').evaluate((el) => getComputedStyle(el).fontSize);
  console.log('webkit iPhone input font-size (no zoom < 16):', inputFont);
  const foot = await page.locator('.item-form__foot').boundingBox();
  console.log('webkit iPhone modal footer inside viewport:', Boolean(foot && foot.y + foot.height <= 844));
  await page.screenshot({ path: path.join(screensDir, 'add-modal-iphone-webkit.png'), fullPage: false });
  await page.keyboard.press('Escape');
  await page.locator('.item-form').waitFor({ state: 'detached' });

  await page.locator('.mobile-install-btn').click();
  await page.locator('.install-guide').waitFor({ state: 'visible', timeout: 3000 });
  console.log('webkit iPhone guide first card:', await page.locator('.install-card h3').first().innerText());
  console.log('webkit iPhone guide current badge:', await page.locator('.install-card.is-current .install-card__badge').innerText());
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screensDir, 'install-guide-iphone-webkit.png'), fullPage: false });
  await context.close();
}

await browser.close();

if (problems.length > 0) {
  console.log('\nPROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('\nNo console or page errors in WebKit.');
}
