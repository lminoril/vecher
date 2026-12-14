// Проверка импорта Letterboxd и Spotify через интерфейс настроек.
// Запуск: node scripts/qa-imports.mjs (нужен npm run preview и Chrome).
import { chromium } from 'playwright-core';
import { strToU8, zipSync } from 'fflate';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(root, 'scripts', '.catalog-cache');
await mkdir(fixturesDir, { recursive: true });
const baseUrl = process.env.VECHER_PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const lbPath = path.join(fixturesDir, 'lb-export.zip');
await writeFile(lbPath, zipSync({
  'letterboxd/watched.csv': strToU8(
    'Date,Name,Year,Letterboxd URI\n2024-03-01,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/\n',
  ),
  'letterboxd/watchlist.csv': strToU8(
    'Date,Name,Year,Letterboxd URI\n2025-01-01,Arrival,2016,https://letterboxd.com/film/arrival/\n',
  ),
  'letterboxd/ratings.csv': strToU8(
    'Date,Name,Year,Letterboxd URI,Rating\n2024-03-02,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/,4.5\n',
  ),
}));
const spPath = path.join(fixturesDir, 'spotify-export.zip');
await writeFile(spPath, zipSync({
  'Spotify Account Data/YourLibrary.json': strToU8(JSON.stringify({
    tracks: [
      { artist: 'Radiohead', album: 'In Rainbows', track: '15 Step' },
      { artist: 'Radiohead', album: 'In Rainbows', track: 'Nude' },
      { artist: 'Daft Punk', album: 'Discovery', track: 'One More Time' },
    ],
    albums: [{ artist: 'Daft Punk', album: 'Discovery' }],
    artists: [{ name: 'Radiohead' }],
  })),
}));

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console: ${message.text()}`);
});

await page.goto(`${baseUrl}#/settings`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const lbPanel = page.locator('.settings-panel').filter({ has: page.getByRole('heading', { name: 'Импорт фильмов' }) });
const spPanel = page.locator('.settings-panel').filter({ has: page.getByRole('heading', { name: 'Импорт музыки' }) });

await lbPanel.locator('input[type="file"]').setInputFiles(lbPath);
await lbPanel.locator('.import-confirm').waitFor({ state: 'visible', timeout: 5000 });
console.log('Letterboxd preview:', (await lbPanel.locator('.import-confirm').innerText()).replace(/\s+/g, ' ').trim().slice(0, 150));
await lbPanel.getByRole('button', { name: 'Добавить в полку', exact: true }).click();
await page.waitForTimeout(400);

await spPanel.locator('input[type="file"]').setInputFiles(spPath);
await spPanel.locator('.import-confirm').waitFor({ state: 'visible', timeout: 5000 });
console.log('Spotify preview:', (await spPanel.locator('.import-confirm').innerText()).replace(/\s+/g, ' ').trim().slice(0, 150));
await spPanel.getByRole('button', { name: 'Добавить в полку', exact: true }).click();
await page.waitForTimeout(500);

// Повторный импорт Letterboxd не должен создавать дубликаты.
await lbPanel.locator('input[type="file"]').setInputFiles(lbPath);
await lbPanel.locator('.import-confirm').waitFor({ state: 'visible', timeout: 5000 });
await lbPanel.getByRole('button', { name: 'Добавить в полку', exact: true }).click();
await page.waitForTimeout(500);

const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('vecher.items.v1') ?? '[]'));
console.log('items after imports:', stored.length, '| movies:', stored.filter((i) => i.type === 'movie').length, '| music:', stored.filter((i) => i.type === 'music').length);
console.log('newest imported:', stored.slice(0, 5).map((i) => `${i.title} [${i.status}${i.rating ? ', ★' + i.rating : ''}${i.coverUrl ? ', poster' : ''}]`).join(' | '));
await page.getByRole('button', { name: 'Полка', exact: true }).click();
await page.waitForTimeout(700);
console.log('shelf cards:', await page.locator('.item-card').count());

if (stored.length !== 22) problems.push(`expected 22 items after imports, got ${stored.length}`);
await browser.close();
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('No console or page errors.');
}
