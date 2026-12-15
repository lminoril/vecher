// Проверка переключателя «Моя полка / Незнакомое» в рулетке на главной.
import { chromium } from 'playwright-core';

const baseUrl = process.env.VECHER_URL ?? 'http://127.0.0.1:4173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const problems = [];

async function makePage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return { context, page };
}

// 1. Обычная полка: явно переключаемся на «Незнакомое» и крутим.
{
  const { context, page } = await makePage();
  console.log('default source hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
  await page.locator('.source-btn').filter({ hasText: 'Незнакомое' }).click();
  await page.waitForTimeout(250);
  console.log('unfamiliar pressed:', await page.locator('.source-btn').filter({ hasText: 'Незнакомое' }).getAttribute('aria-pressed'));
  console.log('hint after switch:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
  await page.locator('.btn--spin').click();
  await page.locator('.result__title').waitFor({ state: 'visible', timeout: 7000 });
  console.log('unfamiliar spin:', await page.locator('.result__title').innerText(), '| tag:', (await page.locator('.type-tag').innerText()).replace(/\s+/g, ' ').trim());
  await page.waitForTimeout(500);
  await page.locator('.result__accept').click();
  await page.locator('.toast').waitFor({ state: 'visible', timeout: 3000 });
  await page.waitForTimeout(400);
  const stored = await page.evaluate(() => ({
    items: JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').length,
    history: JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length,
    unfamiliarPressed: document.querySelector('.source-btn[aria-pressed="true"]')?.textContent?.trim(),
  }));
  console.log('after accepting unfamiliar:', stored);
  if (stored.items !== 18 || stored.history !== 3) problems.push('accepted unfamiliar item was not saved correctly');
  await context.close();
}

// 2. Пустая полка: «Незнакомое» выбирается само, рулетка работает.
{
  const { context, page } = await makePage();
  await page.evaluate(() => {
    localStorage.setItem('vecher.items.v1', '[]');
    localStorage.setItem('vecher.history.v1', '[]');
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => document.querySelector('.picker-cta__hint')?.textContent?.includes('Открытиях'),
    undefined,
    { timeout: 8000 },
  );
  console.log('empty shelf source pressed:', await page.locator('.source-btn').filter({ hasText: 'Незнакомое' }).getAttribute('aria-pressed'));
  console.log('empty shelf hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
  console.log('empty shelf spin enabled:', await page.locator('.btn--spin').isEnabled());
  await context.close();
}

await browser.close();
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('No console or page errors.');
}
