// Генерация PNG-иконок для PWA из одного SVG-исходника.
// Запуск: node scripts/generate-icons.mjs (нужен установленный Chrome).
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'icons');
await mkdir(outDir, { recursive: true });

const chromePath =
  process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

function iconSvg({ rounded }) {
  const background = rounded
    ? '<rect width="512" height="512" rx="116" fill="#17121f"/>'
    : '<rect width="512" height="512" fill="#17121f"/>';

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="warm" x1="0.08" y1="0.08" x2="0.92" y2="0.92">
      <stop offset="0" stop-color="#ffda8e"/>
      <stop offset="0.48" stop-color="#ff9c7b"/>
      <stop offset="1" stop-color="#e75b93"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffad7d" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#ffad7d" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffb878" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#ffb878" stop-opacity="0"/>
    </radialGradient>
    <mask id="moonMask">
      <rect width="512" height="512" fill="#fff"/>
      <circle cx="304" cy="224" r="134" fill="#000"/>
    </mask>
    <filter id="blur" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="20"/>
    </filter>
  </defs>
  ${background}
  <circle cx="256" cy="264" r="230" fill="url(#glow)"/>
  <circle cx="256" cy="256" r="190" fill="none" stroke="#ffffff" stroke-opacity="0.075" stroke-width="2"/>
  <circle cx="244" cy="278" r="148" fill="url(#halo)" filter="url(#blur)"/>
  <circle cx="256" cy="256" r="164" fill="url(#warm)" mask="url(#moonMask)"/>
  <circle cx="364" cy="158" r="17" fill="#ffe4b5"/>
  <circle cx="406" cy="212" r="6" fill="#ffe4b5" opacity="0.85"/>
  <circle cx="333" cy="124" r="4.5" fill="#ffe4b5" opacity="0.65"/>
  <circle cx="126" cy="158" r="3.5" fill="#ffe4b5" opacity="0.4"/>
</svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-512.png', size: 512, rounded: true },
  { file: 'icon-maskable-192.png', size: 192, rounded: false },
  { file: 'icon-maskable-512.png', size: 512, rounded: false },
  { file: 'apple-touch-icon.png', size: 180, rounded: false },
];

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
for (const target of targets) {
  const context = await browser.newContext({
    viewport: { width: target.size, height: target.size },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.setContent(
    `<style>html,body{margin:0;padding:0;background:${
      target.rounded ? 'transparent' : '#17121f'
    }}svg{display:block;width:100vw;height:100vh}</style>${iconSvg({
      rounded: target.rounded,
    })}`,
  );
  await page.screenshot({
    path: path.join(outDir, target.file),
    omitBackground: target.rounded,
  });
  await context.close();
  console.log(`✓ icons/${target.file} (${target.size}×${target.size})`);
}
await browser.close();
