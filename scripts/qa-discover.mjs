// Проверка раздела «Открытия» и переноса данных между браузерами.
// Запуск: node scripts/qa-discover.mjs (dev-сервер или preview на 5173/4173).
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = path.join(root, 'docs', 'screens');
const cacheDir = path.join(root, 'scripts', '.catalog-cache');
const baseUrl = process.env.VECHER_URL ?? 'http://127.0.0.1:5173/';
const chromePath =
  process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
await mkdir(screensDir, { recursive: true });
await mkdir(cacheDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars'],
});
const problems = [];

function watch(page, label) {
  page.on('pageerror', (error) => problems.push(`${label} pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`${label} console: ${message.text()}`);
  });
}

async function makePage(viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({
    viewport,
    locale: 'ru-RU',
    colorScheme: 'dark',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  return { context, page };
}

async function open(page, hash = '') {
  await page.goto(`${baseUrl}${hash}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

let exportedRaw = '';
let exportedPath = '';
let addedTitle = '';
let backupSizeKb = 0;

// ---------------------------------------------------------------------------
// Браузер A: «Открытия», добавление на полку, экспорт.
// ---------------------------------------------------------------------------
{
  const { context, page } = await makePage();
  watch(page, 'A');
  await open(page);
  await page.getByRole('button', { name: 'Открытия', exact: true }).click();
  await page.locator('.catalog-card').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1800);

  const catalog = await (await page.request.get(new URL('catalog.json', baseUrl).href)).json();
  console.log('catalog served items:', catalog.items.length);
  console.log('catalog tabs:', (await page.locator('.lib-tab').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()).join(' | '));
  console.log('initial discover cards:', await page.locator('.catalog-card').count());
  console.log('poster images with size:', await page.locator('.catalog-card .cover__image').evaluateAll((imgs) => imgs.filter((img) => img.complete && img.naturalWidth > 0).length));
  console.log('h1:', await page.locator('.page-head h1').innerText());
  console.log('discover overflow:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await page.screenshot({ path: path.join(screensDir, 'discover-desktop.png'), fullPage: false });

  await page.getByRole('tab', { name: /^Игры/ }).click();
  await page.waitForTimeout(350);
  console.log('games tab first card:', await page.locator('.catalog-card__title').first().innerText());
  await page.locator('.search input').fill('Path of Exile');
  await page.waitForTimeout(350);
  console.log('search "Path of Exile" cards:', await page.locator('.catalog-card').count(), '| first:', await page.locator('.catalog-card__title').first().innerText());
  await page.locator('.search__clear').click();
  await page.waitForTimeout(250);
  await page.getByRole('tab', { name: /^Всё/ }).click();
  await page.waitForTimeout(350);

  // Добавляем первую позицию каталога.
  addedTitle = await page.locator('.catalog-card__title').first().innerText();
  await page.locator('.catalog-card__add').first().click();
  await page.locator('.toast').waitFor({ state: 'visible', timeout: 3000 });
  console.log('added from catalog:', addedTitle, '| toast:', await page.locator('.toast__text').innerText());
  const firstButton = page.locator('.catalog-card__add').first();
  console.log('button after add:', (await firstButton.innerText()).trim(), '| disabled:', await firstButton.isDisabled());

  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(650);
  console.log('shelf cards after catalog add:', await page.locator('.item-card').count());
  console.log('shelf first title:', await page.locator('.item-card__title').first().innerText());
  await page.waitForTimeout(1400);
  console.log(
    'shelf first poster with size:',
    await page.locator('.item-card .cover__image').first().evaluate((img) => ({ complete: img.complete, width: img.naturalWidth })),
  );
  console.log('localStorage keys present:', await page.evaluate(() => Object.keys(localStorage).sort().join(', ')));

  await page.locator('.item-card__main').first().click();
  await page.locator('.item-form').waitFor({ state: 'visible', timeout: 3000 });
  console.log('catalog card title in editor:', await page.locator('#f-title').inputValue());
  console.log('catalog description prefilled as note chars:', (await page.locator('#f-note').inputValue()).length);
  await page.keyboard.press('Escape');
  await page.locator('.item-form').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Настройки', exact: true }).click();
  await page.waitForTimeout(600);
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 7000 }).catch(() => {});
  console.log('settings h1:', await page.locator('.page-head h1').innerText());
  await page.screenshot({ path: path.join(screensDir, 'settings-desktop.png'), fullPage: true });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать файл', exact: true }).click(),
  ]);
  exportedPath = path.join(cacheDir, 'qa-backup.json');
  await download.saveAs(exportedPath);
  exportedRaw = await readFile(exportedPath, 'utf8');
  const backup = JSON.parse(exportedRaw);
  backupSizeKb = Math.round(Buffer.byteLength(exportedRaw) / 1024);
  console.log('download filename:', download.suggestedFilename(), '| JSON:', backup.app, backup.version, '| items:', backup.items.length, '| history:', backup.history.length, '| size KB:', backupSizeKb);
  console.log('exported first item has coverUrl/catalogId:', Boolean(backup.items[0].coverUrl), Boolean(backup.items[0].catalogId));

  await page.getByRole('button', { name: 'Скопировать JSON', exact: true }).click();
  await page.waitForTimeout(600);
  try {
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    console.log('clipboard JSON matches exported:', clipboard.length > 100 && clipboard.includes('"app": "vecher"'), '| items:', JSON.parse(clipboard).items.length);
  } catch (error) {
    console.log('clipboard read failed:', error.message);
    problems.push('clipboard copy failed');
  }

  await context.close();
}

// ---------------------------------------------------------------------------
// Браузер B (чистый профиль): импорт из файла.
// ---------------------------------------------------------------------------
{
  const { context, page } = await makePage();
  watch(page, 'B');
  await open(page, '#/settings');
  await page
    .locator('.settings-panel')
    .filter({ has: page.getByRole('heading', { name: 'Загрузить данные' }) })
    .locator('input[type="file"]')
    .setInputFiles(exportedPath);
  await page.locator('.import-confirm').waitFor({ state: 'visible', timeout: 4000 });
  console.log('B preview via file:', (await page.locator('.import-confirm').innerText()).replace(/\s+/g, ' ').trim().slice(0, 210));
  await page.getByRole('button', { name: 'Заменить текущие', exact: true }).click();
  await page.locator('.import-confirm').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(650);
  console.log('B shelf after import:', await page.locator('.item-card').count(), '| first:', await page.locator('.item-card__title').first().innerText());
  console.log('B history entries:', await page.evaluate(() => JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length));
  await context.close();
}

// ---------------------------------------------------------------------------
// Браузер C (чистый профиль): ошибка + вставка JSON из буфера + объединение.
// ---------------------------------------------------------------------------
{
  const { context, page } = await makePage();
  watch(page, 'C');
  await open(page, '#/settings');
  const area = page.locator('#import-text');
  await area.fill('это не json');
  await page.getByRole('button', { name: 'Проверить выгрузку', exact: true }).click();
  await page.locator('.settings-error').waitFor({ state: 'visible', timeout: 2500 });
  console.log('C invalid text error:', (await page.locator('.settings-error').innerText()).trim());
  await area.fill(exportedRaw);
  await page.getByRole('button', { name: 'Проверить выгрузку', exact: true }).click();
  await page.locator('.import-confirm').waitFor({ state: 'visible', timeout: 4000 });
  await page.getByRole('button', { name: 'Объединить', exact: true }).click();
  await page.locator('.import-confirm').waitFor({ state: 'detached' });
  console.log('C merge toast:', await page.locator('.toast__text').innerText());
  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(650);
  console.log('C shelf after merge:', await page.locator('.item-card').count(), '| first:', await page.locator('.item-card__title').first().innerText());
  console.log('C history after merge:', await page.evaluate(() => JSON.parse(localStorage.getItem('vecher.history.v1') ?? '[]').length));
  await context.close();
}

// ---------------------------------------------------------------------------
// Мобильный Chromium: «Открытия» и пять пунктов навигации.
// ---------------------------------------------------------------------------
{
  const { context, page } = await makePage({ width: 390, height: 844 });
  // makePage создаёт desktop-контекст; для мобильной вёрстки достаточно ширины 390.
  watch(page, 'mobile');
  await open(page);
  console.log('mobile nav items:', await page.locator('.mobile-nav__item').allInnerTexts());
  await page.locator('.mobile-nav__item').filter({ hasText: 'Открытия' }).click();
  await page.locator('.catalog-card').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1500);
  console.log('mobile discover cards:', await page.locator('.catalog-card').count());
  console.log('mobile discover overflow:', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await page.screenshot({ path: path.join(screensDir, 'discover-mobile.png'), fullPage: false });
  await context.close();
}

await browser.close();

if (problems.length > 0) {
  console.log('\nPROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('\nNo console or page errors.');
}
