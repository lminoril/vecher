// Проверка сценария «пустая полка»: рулетка берёт варианты из «Открытий»,
// а принятый выбор добавляет карточку на полку и записывает вечер в историю.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = process.env.VECHER_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const chromePath =
  process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console: ${message.text()}`);
});

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.setItem('vecher.items.v1', '[]');
  localStorage.setItem('vecher.history.v1', '[]');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.picker-cta__hint');
await page.waitForFunction(
  () => document.querySelector('.picker-cta__hint')?.textContent?.includes('Открытиях'),
  undefined,
  { timeout: 8000 },
);
console.log('empty-shelf hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
console.log('shelf items before spin:', await page.evaluate(() => JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').length));
console.log('spin enabled:', await page.locator('.btn--spin').isEnabled());
console.log('fan cards:', await page.locator('.fan__card').count());
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(root, 'docs', 'screens', 'evening-empty-fallback.png'), fullPage: true });

await page.locator('.btn--spin').click();
await page.locator('.result__title').waitFor({ state: 'visible', timeout: 7000 });
const picked = await page.locator('.result__title').innerText();
console.log('recommended from catalog:', picked);
console.log('result tag:', (await page.locator('.type-tag').innerText()).replace(/\s+/g, ' ').trim());
await page.waitForTimeout(500);
await page.locator('.result__accept').click();
await page.locator('.toast').waitFor({ state: 'visible', timeout: 3000 });
console.log('accept toast:', await page.locator('.toast__text').innerText());
await page.waitForTimeout(500);
const stored = await page.evaluate(() => ({
  items: JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').length,
  history: JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length,
  hasCatalogId: Boolean(JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]')[0]?.catalogId),
}));
console.log('after accept:', stored);
await page.getByRole('button', { name: 'Полка', exact: true }).click();
await page.waitForTimeout(600);
console.log('shelf cards:', await page.locator('.item-card').count(), '| title:', await page.locator('.item-card__title').first().innerText());
await browser.close();

if (!stored.items || !stored.history || stored.items !== 1) problems.push('accepted recommendation was not added correctly');
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('No console or page errors.');
}
