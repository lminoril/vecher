// Проверка половинных звёзд, метаданных импорта, музыки альбомами/треками и каталога.
import { chromium } from 'playwright-core';

const baseUrl = process.env.VECHER_URL ?? 'http://127.0.0.1:4173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const problems = [];

async function open(hash = '') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ru-RU' });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  await page.goto(`${baseUrl}${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  return { context, page };
}

// 1. Половинные оценки в форме и на карточке.
{
  const { context, page } = await open('#/library');
  await page.locator('.item-card__main').first().click();
  await page.locator('.rating-hit[aria-label="4,5 из 5"]').click();
  console.log('rating input:', (await page.locator('.rating-input__text').innerText()).trim());
  await page.locator('.item-form button[type="submit"]').click();
  await page.locator('.item-modal, .modal').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  const ratings = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]').map((item) => item.rating),
  );
  console.log('half-star saved:', ratings.includes(4.5));
  if (!ratings.includes(4.5)) problems.push('4.5 rating was not saved');
  console.log('card stars label:', await page.locator('.item-card .stars-display').first().getAttribute('aria-label'));
  await context.close();
}

// 2. Каталог: объёмы, отсутствие русской музыки и переключатель альбомы/треки.
{
  const { context, page } = await open('#/discover');
  const stats = await page.evaluate(async () => {
    const data = await (await fetch('/catalog.json')).json();
    const items = data.items;
    const music = items.filter((item) => item.type === 'music');
    return {
      total: items.length,
      movies: items.filter((item) => item.type === 'movie').length,
      games: items.filter((item) => item.type === 'game').length,
      albums: music.filter((item) => item.musicKind !== 'track').length,
      tracks: music.filter((item) => item.musicKind === 'track').length,
      cyrillicMusic: music.filter((item) => /[А-Яа-яЁё]/.test(item.title + item.creator)).length,
      russianGenreMusic: music.filter((item) => /русск|russian|на русском|шансон/i.test(item.genre)).length,
    };
  });
  console.log('catalog stats:', stats);
  if (stats.movies <= 3000) problems.push('movies <= 3000');
  if (stats.games <= 500) problems.push('games <= 500');
  if (stats.tracks < 2900) problems.push('tracks < ~3000');
  if (stats.cyrillicMusic > 0 || stats.russianGenreMusic > 0) problems.push('Russian music remains in catalog');

  await page.locator('.lib-tab[data-type="music"]').click();
  await page.locator('.music-kind-switch').waitFor({ state: 'visible', timeout: 5000 });
  console.log('music default:', await page.locator('.music-kind-btn[aria-pressed="true"]').innerText(), '| found:', (await page.locator('.library-found').innerText()).trim());
  await page.locator('.music-kind-btn').filter({ hasText: 'Треки' }).click();
  await page.waitForTimeout(700);
  console.log('tracks first card:', (await page.locator('.catalog-card__type').first().innerText()).replace(/\s+/g, ' ').trim(), '| found:', (await page.locator('.library-found').innerText()).trim());
  if (!(await page.locator('.catalog-card__type').first().innerText()).toLocaleLowerCase('ru').includes('трек')) problems.push('track labels are not shown');
  await context.close();
}

// 3. Старая импортированная карточка без жанра: дозаполняем и меняем одно «Погружение».
{
  const { context, page } = await open();
  const now = Date.now();
  await page.evaluate((timestamp) => {
    localStorage.setItem('vecher.items.v1', JSON.stringify([{
      id: 'letterboxd-the-grand-budapest-hotel', title: 'The Grand Budapest Hotel', creator: '',
      type: 'movie', genre: '', year: 2014, durationMin: 120, moods: ['deep'], status: 'want',
      rating: 4.5, note: '', favorite: false, tone: 'amber', symbol: '🎬',
      coverUrl: 'https://images.metahub.space/poster/medium/tt2278388/img',
      createdAt: timestamp, updatedAt: timestamp,
    }]));
    localStorage.setItem('vecher.history.v1', '[]');
  }, now);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    const item = JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]')[0];
    return item && item.genre && item.genre.length > 0;
  }, undefined, { timeout: 25000 }).catch(() => {});
  const enriched = await page.evaluate(() => JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]')[0]);
  console.log('enriched imported item:', { genre: enriched?.genre, moods: enriched?.moods, durationMin: enriched?.durationMin });
  if (!enriched?.genre) problems.push('metadata enrichment did not fill genre');
  if (Array.isArray(enriched?.moods) && enriched.moods.length === 1 && enriched.moods[0] === 'deep') {
    problems.push('mood is still only deep after enrichment');
  }
  await context.close();
}

// 4. Первый запуск без имени: спрашиваем имя, показываем его и подставляем в регистрацию.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', isMobile: true, hasTouch: true });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`profile pageerror: ${error.message}`));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('.name-prompt').waitFor({ state: 'visible', timeout: 6000 });
  await page.locator('.launch-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.locator('.name-prompt input').fill('Александр');
  await page.locator('.name-prompt button[type="submit"]').click();
  await page.locator('.name-prompt').waitFor({ state: 'detached', timeout: 5000 });
  const profile = await page.evaluate(() => localStorage.getItem('vecher.profileName.v1'));
  console.log('onboarding name saved:', profile, '| sidebar:', (await page.locator('.profile__name').first().innerText()).trim());
  if (profile !== '"Александр"') problems.push('name was not saved locally');
  if ((await page.locator('.profile__name').first().innerText()).trim() !== 'Александр') problems.push('sidebar name was not updated');
  if (!(await page.locator('.page-head h1, h1').first().innerText()).includes('Александр')) problems.push('greeting does not use local name');
  await page.goto(`${baseUrl}#/settings`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const accountPanel = page.locator('.account-panel');
  await accountPanel.getByRole('tab', { name: 'Создать аккаунт' }).click();
  const suggestedName = await accountPanel.locator('.account-field input').first().inputValue();
  console.log('signup prefilled name:', suggestedName);
  if (suggestedName !== 'Александр') problems.push('signup display name was not prefilled');
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  console.log('manifest display for phone shortcut:', manifest.display, manifest.display_override);
  if (manifest.display !== 'browser') problems.push('manifest is not in browser display mode');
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
