// Проверка входа в аккаунт, синхронизации и публикации в общие «Открытия».
import { chromium } from 'playwright-core';

const baseUrl = process.env.VECHER_URL ?? 'http://127.0.0.1:4173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const email = process.env.VECHER_TEST_EMAIL ?? '';
const password = process.env.VECHER_TEST_PASSWORD ?? '';
if (!email || !password) {
  console.log('Нужны переменные VECHER_TEST_EMAIL и VECHER_TEST_PASSWORD для существующего тестового аккаунта.');
  process.exit(0);
}
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console: ${message.text()}`);
});

await page.goto(`${baseUrl}#/settings`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const accountPanel = page.locator('.account-panel');
console.log('signed-out heading:', await accountPanel.locator('h2').innerText());
await accountPanel.getByRole('tab', { name: 'Войти' }).click();
await accountPanel.locator('input[type="email"]').fill(email);
await accountPanel.locator('input[type="password"]').fill(password);
await accountPanel.getByRole('button', { name: 'Войти', exact: true }).click();
await accountPanel.getByText('Твой «Вечер» синхронизируется').waitFor({ state: 'visible', timeout: 15000 });
await page.waitForFunction(
  () => document.querySelector('.account-sync')?.textContent?.includes('Синхронизировано'),
  undefined,
  { timeout: 15000 },
);
console.log('signed in:', await accountPanel.locator('h2').innerText(), '|', (await page.locator('.account-sync').innerText()).trim());
console.log('email shown:', await accountPanel.locator('.account-signed__text strong').innerText());
await page.screenshot({ path: 'docs/screens/settings-account.png', fullPage: true });

// Проверяем, что изменения полки улетают в облако.
const uniqueTitle = `QA синхронизация ${Date.now()}`;
await page.evaluate((title) => {
  const items = JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]');
  const now = Date.now();
  items.unshift({
    id: `qa-sync-${now}`, title, creator: '', type: 'movie', genre: '', year: null,
    durationMin: 100, moods: ['deep'], status: 'want', rating: 0, note: '', favorite: false,
    tone: 'amber', symbol: '🎬', createdAt: now, updatedAt: now,
  });
  localStorage.setItem('vecher.items.v1', JSON.stringify(items));
  window.dispatchEvent(new StorageEvent('storage', { key: 'vecher.items.v1', newValue: JSON.stringify(items) }));
}, uniqueTitle);
// useStoredState слушает storage только от других вкладок; перезагружаем и ждём синхронизацию.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(
  () => document.querySelector('.account-sync')?.textContent?.includes('Синхронизировано'),
  undefined,
  { timeout: 15000 },
);
await page.waitForTimeout(1600);
const { data: state, error: stateError } = await page.evaluate(async () => {
  const authKey = Object.keys(localStorage).find((key) => key.startsWith('sb-') && key.endsWith('-auth-token'));
  if (!authKey) return { data: null, error: { message: 'auth session not found in localStorage' } };
  const session = JSON.parse(localStorage.getItem(authKey) ?? '{}');
  const url = 'https://iigasvvolrzsrfnsygat.supabase.co/rest/v1/user_state?select=items,history,updated_at';
  const response = await fetch(url, {
    headers: {
      apikey: 'sb_publishable_9loYTSMaZ1jVbIj6RxpnMg_p0OMQDQK',
      Authorization: `Bearer ${session.access_token}`,
    },
  });
  const body = await response.json();
  return { data: Array.isArray(body) ? body[0] : null, error: response.ok ? null : { message: JSON.stringify(body) } };
});
if (stateError) problems.push(`state fetch: ${stateError.message}`);
else {
  const found = state?.items?.some((item) => item.title === uniqueTitle);
  console.log('remote state has test item:', found, '| total:', state?.items?.length);
  if (!found) problems.push('shelf change did not reach Supabase');
}

// Проверяем публикацию импортированной вещи в общий каталог.
const shareNow = Date.now();
const shareTitle = `QA общий фильм ${shareNow}`;
const shareKey = `movie:${shareTitle
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .toLocaleLowerCase('ru')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()}:2026`;
await page.evaluate(({ shareTitle, shareNow }) => {
  const items = JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]');
  items.unshift({
    id: `letterboxd-qa-share-${shareNow}`, title: shareTitle, creator: 'QA', type: 'movie',
    genre: 'Драма', year: 2026, durationMin: 100, moods: ['deep'], status: 'done', rating: 4.5,
    note: 'Тестовая запись для проверки общей библиотеки.', favorite: false, tone: 'coral',
    symbol: '🎬', coverUrl: 'https://images.metahub.space/poster/medium/tt2543164/img',
    createdAt: shareNow, updatedAt: shareNow,
  });
  localStorage.setItem('vecher.items.v1', JSON.stringify(items));
}, { shareTitle, shareNow });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(
  () => document.querySelector('.account-sync')?.textContent?.includes('Синхронизировано'),
  undefined,
  { timeout: 15000 },
);
await page.waitForTimeout(1600);
await accountPanel.locator('.account-share button').click();
await page.locator('.toast').filter({ hasText: 'В «Открытия»' }).waitFor({ state: 'visible', timeout: 20000 });
console.log('share toast:', (await page.locator('.toast__text').innerText()).replace(/\s+/g, ' ').trim());
const sharedResult = await page.evaluate(async (key) => {
  const authKey = Object.keys(localStorage).find((name) => name.startsWith('sb-') && name.endsWith('-auth-token'));
  const session = JSON.parse(localStorage.getItem(authKey ?? '') ?? '{}');
  const base = 'https://iigasvvolrzsrfnsygat.supabase.co/rest/v1/shared_items';
  const headers = {
    apikey: 'sb_publishable_9loYTSMaZ1jVbIj6RxpnMg_p0OMQDQK',
    Authorization: `Bearer ${session.access_token}`,
  };
  const read = await fetch(`${base}?select=id,catalog_key,item&catalog_key=eq.${encodeURIComponent(key)}`, { headers });
  const rows = await read.json();
  let deleted = false;
  if (Array.isArray(rows) && rows[0]) {
    const del = await fetch(`${base}?id=eq.${rows[0].id}`, { method: 'DELETE', headers });
    deleted = del.ok;
  }
  return { rows, deleted };
}, shareKey);
console.log('shared visible in public catalog:', sharedResult.rows?.[0]?.item?.title, '| cleaned:', sharedResult.deleted);
if (!Array.isArray(sharedResult.rows) || sharedResult.rows[0]?.catalog_key !== shareKey) {
  problems.push('shared item was not found in public catalog');
}
if (!sharedResult.deleted) problems.push('QA shared item was not cleaned up');
await browser.close();
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('No page errors.');
}
