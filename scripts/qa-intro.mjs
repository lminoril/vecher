// Проверка анимации запуска и выравнивания карточек настроек.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = process.env.VECHER_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const problems = [];

// Контекст с имитацией обычного пользователя (без флага webdriver).
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(850);
  console.log('launch splash visible:', await page.locator('.launch-splash').isVisible());
  await page.screenshot({ path: path.join(root, 'docs', 'screens', 'launch-desktop.png') });
  await page.locator('.launch-splash').waitFor({ state: 'detached', timeout: 5000 });
  console.log('launch splash finished, picker visible:', await page.locator('.picker-card').isVisible());
  await context.close();
}

// Выравнивание парных карточек настроек.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(`${baseUrl}#/settings`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const boxes = await page.locator('.settings-panel:not(.settings-panel--wide)').evaluateAll((els) =>
    els.slice(0, 4).map((el) => {
      const rect = el.getBoundingClientRect();
      return { top: Math.round(rect.top), height: Math.round(rect.height) };
    }),
  );
  console.log('settings panel boxes:', boxes);
  const rowsAligned =
    boxes.length === 4 &&
    boxes[0].top === boxes[1].top &&
    boxes[0].height === boxes[1].height &&
    boxes[2].top === boxes[3].top &&
    boxes[2].height === boxes[3].height;
  console.log('settings rows aligned:', rowsAligned);
  if (!rowsAligned) problems.push('settings panels are not aligned');
  await page.screenshot({ path: path.join(root, 'docs', 'screens', 'settings-desktop.png'), fullPage: true });
  await context.close();
}

await browser.close();
if (problems.length > 0) {
  console.log('PROBLEMS:', problems.join(' | '));
  process.exitCode = 1;
} else {
  console.log('No page errors.');
}
