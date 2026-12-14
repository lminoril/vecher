// Проверка production-сборки как PWA: манифест, service worker, офлайн-режим,
// экран установки и iPhone-эмуляция. Нужен запущенный `npm run preview` (4173).
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = path.join(root, 'docs', 'screens');
const baseUrl = process.env.VECHER_PREVIEW_URL ?? 'http://127.0.0.1:4173';
const chromePath =
  process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const iPhoneUA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

await mkdir(screensDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars'],
});
const problems = [];

function watch(page) {
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
}

// ---------- Desktop: манифест, service worker, офлайн ----------
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  watch(page);
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  const manifest = await page.evaluate(async () =>
    (await fetch(document.querySelector('link[rel="manifest"]')?.href ?? '')).json(),
  );
  console.log('manifest name:', manifest.name);
  console.log('manifest display:', manifest.display, '| start:', manifest.start_url, '| scope:', manifest.scope);
  console.log('manifest icons:', manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose}`).join(', '));
  for (const icon of manifest.icons) {
    const response = await page.request.get(new URL(icon.src, manifestUrl(await page.evaluate(() => document.querySelector('link[rel="manifest"]')?.href ?? ''))).href);
    console.log(`icon ${icon.src}: HTTP ${response.status()}, ${response.headers()['content-type']}`);
  }
  console.log(
    'apple meta:',
    await page.evaluate(() => ({
      capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content'),
      status: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content'),
      touchIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
      theme: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content'),
    })),
  );

  const sw1 = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return {
      scope: registration.scope,
      script: registration.active?.scriptURL,
      controller: Boolean(navigator.serviceWorker.controller),
    };
  });
  console.log('service worker after first load:', sw1);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const sw2 = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  console.log('service worker controls page after reload:', sw2);

  const cdp = await context.newCDPSession(page);
  const appManifest = await cdp.send('Page.getAppManifest');
  console.log('CDP manifest errors:', appManifest.errors);
  const installability = await cdp.send('Page.getInstallabilityErrors');
  console.log(
    'CDP installability errors:',
    installability.installabilityErrors.map((item) => item.errorId),
  );

  // Экран-инструкция по установке (в headless нативный prompt не показывается).
  await page.locator('.install-cta').click();
  await page.locator('.install-guide').waitFor({ state: 'visible', timeout: 3000 });
  console.log(
    'install guide cards:',
    (await page.locator('.install-card h3').allInnerTexts()).join(' / '),
  );
  console.log('current platform:', await page.locator('.install-card.is-current h3').innerText());
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(screensDir, 'install-guide-desktop.png'), fullPage: false });
  await page.getByRole('button', { name: 'Понятно' }).click();
  await page.locator('.install-guide').waitFor({ state: 'detached' });

  // Прогреваем каталог и постеры, чтобы проверить их кэш в офлайне.
  await page.getByRole('button', { name: 'Открытия', exact: true }).click();
  await page.locator('.catalog-card').first().waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(2500);
  console.log(
    'online discover posters loaded:',
    await page
      .locator('.catalog-card .cover__image')
      .evaluateAll((imgs) => imgs.filter((img) => img.complete && img.naturalWidth > 0).length),
  );
  await page.getByRole('button', { name: 'Вечер', exact: true }).click();
  await page.locator('.picker-card').waitFor({ state: 'visible', timeout: 4000 });

  // Полный офлайн: перезагружаем страницу без сети и запускаем рулетку.
  await context.setOffline(true);
  let offlineOk = false;
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.locator('.picker-card').waitFor({ state: 'visible', timeout: 8000 });
    await page.getByRole('button', { name: 'Открытия', exact: true }).click();
    await page.locator('.catalog-card').first().waitFor({ state: 'visible', timeout: 8000 });
    console.log('offline catalog cards:', await page.locator('.catalog-card').count(), '| first:', await page.locator('.catalog-card__title').first().innerText());
    await page.waitForTimeout(1200);
    console.log(
      'offline discover posters loaded:',
      await page
        .locator('.catalog-card .cover__image')
        .evaluateAll((imgs) => imgs.filter((img) => img.complete && img.naturalWidth > 0).length),
    );
    await page.getByRole('button', { name: 'Вечер', exact: true }).click();
    await page.locator('.picker-card').waitFor({ state: 'visible', timeout: 4000 });
    await page.locator('.btn--spin').click();
    await page.locator('.result__title').waitFor({ state: 'visible', timeout: 6000 });
    offlineOk = true;
    console.log('offline reload + spin result:', await page.locator('.result__title').innerText());
    console.log(
      'offline fonts:',
      await page.evaluate(() => getComputedStyle(document.querySelector('.page-head h1')).fontFamily),
    );
    await page.screenshot({ path: path.join(screensDir, 'pwa-offline.png'), fullPage: false });
  } catch (error) {
    console.log('OFFLINE TEST FAILED:', error.message);
    problems.push('offline test failed');
  } finally {
    await context.setOffline(false);
  }
  console.log('offline mode works:', offlineOk);

  await context.close();
}

// ---------- iPhone-эмуляция: инструкция установки ----------
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    userAgent: iPhoneUA,
  });
  const page = await context.newPage();
  watch(page);
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await page.locator('.mobile-install-btn').tap();
  await page.locator('.install-guide').waitFor({ state: 'visible', timeout: 3000 });
  console.log('iPhone guide first card:', await page.locator('.install-card h3').first().innerText());
  console.log('iPhone guide badge:', await page.locator('.install-card.is-current .install-card__badge').innerText());
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(screensDir, 'install-guide-mobile.png'), fullPage: false });
  const guideBox = await page.locator('.install-guide').boundingBox();
  console.log('iPhone guide inside viewport:', Boolean(guideBox && guideBox.y >= 0 && guideBox.y + guideBox.height <= 844));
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

function manifestUrl(href) {
  return href;
}
