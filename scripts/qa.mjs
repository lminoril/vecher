// Небольшой визуальный QA-прогон в настоящем Chrome.
// Запуск: node scripts/qa.mjs (dev-сервер должен уже работать на 127.0.0.1:5173).
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = path.join(root, 'docs', 'screens');
const chromePath =
  process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseUrl = process.env.VECHER_URL ?? 'http://127.0.0.1:5173';

await mkdir(screensDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars'],
});

const problems = [];

async function openPage(viewport) {
  const context = await browser.newContext({
    viewport,
    locale: 'ru-RU',
    colorScheme: 'dark',
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  return { context, page };
}

async function ready(page) {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

// ---------- Desktop ----------
{
  const { context, page } = await openPage({ width: 1440, height: 900 });
  await ready(page);
  await page.screenshot({ path: path.join(screensDir, 'evening-desktop.png'), fullPage: true });
  console.log('viewport overflow desktop:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  console.log('candidates hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());

  await page.locator('.type-chip').filter({ hasText: 'Музыка' }).click();
  console.log('music-only hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
  await page.locator('.type-chip').filter({ hasText: 'Всё равно' }).click();

  // На полке под фильтры ничего нет — рулетка автоматически берёт «Открытия».
  await page.locator('.seg-btn').filter({ hasText: /^Час$/ }).click();
  await page.locator('.mood-chip').filter({ hasText: 'Смешное' }).click();
  await page.waitForFunction(
    () => document.querySelector('.picker-cta__hint')?.textContent?.includes('Открытиях'),
    undefined,
    { timeout: 7000 },
  );
  console.log('catalog fallback hint:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());
  console.log('spin enabled via catalog fallback:', await page.locator('.btn--spin').isEnabled());
  await page.screenshot({ path: path.join(screensDir, 'evening-empty.png'), fullPage: true });
  await page.locator('.seg-btn').filter({ hasText: /^Пару часов$/ }).click();
  await page.locator('.mood-chip').filter({ hasText: 'Смешное' }).click();
  await page.waitForTimeout(250);
  console.log('candidates after reset:', (await page.locator('.picker-cta__hint').innerText()).replace(/\s+/g, ' ').trim());

  await page.locator('.btn--spin').click();
  await page.locator('.result__title').waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForTimeout(650);
  console.log('spin result:', await page.locator('.result__title').innerText());
  await page.screenshot({ path: path.join(screensDir, 'evening-result.png'), fullPage: true });

  await page.locator('.result__accept').click();
  await page.locator('.toast').waitFor({ state: 'visible', timeout: 2000 });
  console.log('accepted label:', (await page.locator('.result__accept').innerText()).trim());
  console.log('toast:', (await page.locator('.toast__text').innerText()).trim());
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 7000 });

  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(500);
  console.log('library cards:', await page.locator('.item-card').count());
  console.log('library title:', await page.locator('.page-head h1').innerText());
  await page.screenshot({ path: path.join(screensDir, 'library-desktop.png'), fullPage: true });
  console.log('viewport overflow library:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

  await page.getByRole('tab', { name: /^Игры/ }).click();
  await page.waitForTimeout(250);
  console.log('games filter cards:', await page.locator('.item-card').count());
  await page.getByRole('tab', { name: /^Всё/ }).click();

  await page.locator('.search input').fill('дюна');
  await page.waitForTimeout(250);
  console.log('search "дюна" cards:', await page.locator('.item-card').count());
  await page.locator('.search__clear').click();

  await page.getByRole('button', { name: 'Итоги', exact: true }).click();
  await page.waitForTimeout(500);
  console.log('stats title:', await page.locator('.page-head h1').innerText());
  console.log('history items:', await page.locator('.history-item').count());
  await page.screenshot({ path: path.join(screensDir, 'stats-desktop.png'), fullPage: true });
  console.log('viewport overflow stats:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

  // Удаление записи истории и возврат через уведомление.
  await page.locator('.history-item__remove').first().click();
  await page.waitForTimeout(200);
  console.log('history after remove:', await page.locator('.history-item').count());
  await page.locator('.toast__action').click();
  await page.waitForTimeout(250);
  console.log('history after undo:', await page.locator('.history-item').count());
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 7000 });

  // Открываем форму добавления и проверяем валидацию.
  await page.locator('.page-head__add').click();
  await page.locator('.item-form').waitFor({ state: 'visible' });
  await page.waitForTimeout(350);
  const modalFoot = await page.locator('.item-form__foot').boundingBox();
  console.log('modal footer inside 900px viewport:', Boolean(modalFoot && modalFoot.y + modalFoot.height <= 900));
  console.log('modal body scrollable:', await page.locator('.item-form__body').evaluate((element) => element.scrollHeight > element.clientHeight));
  await page.screenshot({ path: path.join(screensDir, 'add-modal-desktop.png'), fullPage: false });
  await page.locator('.item-form button[type="submit"]').click();
  console.log('title validation:', await page.locator('.form-error').first().innerText());
  await page.keyboard.press('Escape');
  await page.locator('.item-form').waitFor({ state: 'detached', timeout: 2000 });
  console.log('escape closes modal: true');
  await page.locator('.page-head__add').click();
  await page.locator('.item-form').waitFor({ state: 'visible' });
  await page.locator('#f-title').fill('Тестовый вечер');
  await page.locator('#f-creator').fill('Проверка');
  await page.locator('#f-genre').fill('Инди');
  await page.locator('#f-duration').fill('55');
  await page.locator('.item-form button[type="submit"]').click();
  await page.locator('.item-form').waitFor({ state: 'detached', timeout: 3000 });
  console.log('after add library cards:', await page.locator('.item-card').count());
  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(500);
  console.log('library cards after add:', await page.locator('.item-card').count());
  console.log('library first title:', await page.locator('.item-card__title').first().innerText());

  // Проверяем, что полка, история и выбранный раздел переживают перезагрузку.
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  console.log(
    'after reload:',
    await page.locator('.item-card').count(),
    'cards, first:',
    await page.locator('.item-card__title').first().innerText(),
    '| hash:',
    await page.evaluate(() => location.hash),
  );

  // Открываем карточку, редактируем название, удаляем и возвращаем.
  await page.locator('.item-card__main').first().click();
  await page.locator('.item-form').waitFor({ state: 'visible' });
  await page.locator('#f-title').fill('Тестовый вечер — изменён');
  await page.locator('.item-form button[type="submit"]').click();
  await page.locator('.item-form').waitFor({ state: 'detached' });
  await page.waitForTimeout(250);
  console.log('edited first title:', await page.locator('.item-card__title').first().innerText());
  await page.locator('.item-card__main').first().click();
  await page.locator('.btn--danger-ghost').click();
  await page.locator('.btn--danger').click();
  await page.locator('.item-form').waitFor({ state: 'detached' });
  console.log('after delete library cards:', await page.locator('.item-card').count());
  await page.locator('.toast__action').click();
  await page.waitForTimeout(350);
  console.log('after undo library cards:', await page.locator('.item-card').count());
  console.log('toast after undo:', await page.locator('.toast__text').innerText());

  // Очистка полки и истории с подтверждением — теперь в настройках.
  await page.getByRole('button', { name: 'Итоги', exact: true }).click();
  await page.waitForTimeout(450);
  await page.locator('.data-panel__reset').click();
  await page.waitForTimeout(350);
  console.log('data panel leads to:', await page.locator('.page-head h1').innerText());
  await page.getByRole('button', { name: 'Очистить полку и историю', exact: true }).click();
  console.log(
    'reset confirm:',
    (await page.locator('.settings-reset-confirm').innerText()).replace(/\s+/g, ' ').trim(),
  );
  await page.locator('.settings-reset-confirm .btn--danger').click();
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: 'Итоги', exact: true }).click();
  await page.waitForTimeout(350);
  console.log('after reset stat values:', await page.locator('.stat-card__value').allInnerTexts());
  console.log('after reset history empty:', await page.locator('.history-empty').isVisible());
  await page.getByRole('button', { name: 'Полка', exact: true }).click();
  await page.waitForTimeout(350);
  console.log('after reset shelf empty:', await page.locator('.empty-state--shelf').isVisible());

  await context.close();
}

// ---------- Mobile ----------
{
  const { context, page } = await openPage({ width: 390, height: 844 });
  await ready(page);
  const mobileSpinBox = await page.locator('.btn--spin').boundingBox();
  console.log('mobile spin button height:', mobileSpinBox ? Math.round(mobileSpinBox.height) : null);
  await page.screenshot({ path: path.join(screensDir, 'evening-mobile.png'), fullPage: false });
  console.log('viewport overflow mobile:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

  await page.locator('.btn--spin').click();
  await page.locator('.result__title').waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForTimeout(1200);
  await page.locator('.stage').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screensDir, 'evening-result-mobile.png'), fullPage: false });
  console.log('mobile spin result:', await page.locator('.result__title').innerText());
  await page.locator('.result__accept').click();
  await page.locator('.toast').waitFor({ state: 'visible', timeout: 2000 });
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 7000 });

  await page.locator('.mobile-nav__item').filter({ hasText: 'Полка' }).click();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screensDir, 'library-mobile.png'), fullPage: false });
  console.log('mobile library cards:', await page.locator('.item-card').count());
  console.log('viewport overflow mobile library:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

  await page.locator('.mobile-nav__item').filter({ hasText: 'Итоги' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(screensDir, 'stats-mobile.png'), fullPage: false });
  console.log('viewport overflow mobile stats:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));

  await page.locator('.page-head__add').click();
  await page.locator('.item-form').waitFor({ state: 'visible' });
  await page.waitForTimeout(350);
  const mobileFoot = await page.locator('.item-form__foot').boundingBox();
  console.log('mobile modal footer inside 844px viewport:', Boolean(mobileFoot && mobileFoot.y + mobileFoot.height <= 844));
  await page.screenshot({ path: path.join(screensDir, 'add-modal-mobile.png'), fullPage: false });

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
