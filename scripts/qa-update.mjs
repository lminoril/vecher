// Проверка кнопок «Проверить обновления» и «Сбросить кэш и перезагрузить»:
// кэш и service worker сбрасываются, а полка и история в localStorage остаются.
// Запуск: node scripts/qa-update.mjs (нужен npm run preview и Chrome).
import { chromium } from 'playwright-core';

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

await page.goto(`${baseUrl}#/settings`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);

console.log('build badge:', await page.locator('.settings-panel .panel__badge').filter({ hasText: 'Сборка' }).innerText());
const before = await page.evaluate(async () => ({
  items: JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').length,
  history: JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length,
  controlled: Boolean(navigator.serviceWorker.controller),
  caches: typeof caches !== 'undefined' ? (await caches.keys()).length : 0,
}));
console.log('before reset:', before);

await page.getByRole('button', { name: 'Проверить обновления', exact: true }).click();
await page.waitForTimeout(1900);
console.log('check toast:', await page.locator('.toast__text').innerText());

await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }),
  page.getByRole('button', { name: 'Сбросить кэш и перезагрузить', exact: true }).click(),
]);
await page.waitForTimeout(1800);
const after = await page.evaluate(async () => ({
  items: JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').length,
  history: JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length,
  controlled: Boolean(navigator.serviceWorker.controller),
  caches: typeof caches !== 'undefined' ? (await caches.keys()).length : 0,
  heading: document.querySelector('.page-head h1')?.textContent,
}));
console.log('after reset + reload:', after);

const ok =
  before.items === after.items &&
  before.history === after.history &&
  after.heading === 'Настройки' &&
  after.caches > 0;
console.log('local data kept and app reloaded:', ok);
if (!ok) problems.push('data was not kept after cache reset');

await browser.close();
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('No console or page errors.');
}
