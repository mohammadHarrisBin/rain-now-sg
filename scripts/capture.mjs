// Captures real screenshots and the 1280x640 banner from the built app.
// Runs after `npm run build` (locally or in the deploy workflow).
// Output: docs/screens/banner.png, mobile.png, desktop.png, area-picker.png, start.png
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'docs', 'screens');
const BASE = '/rain-now-sg/';
const FONT_FILE = join(ROOT, 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

async function serveFile(res, file) {
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });

  // The banner page inlines the same Inter file the app bundles.
  const template = await readFile(join(ROOT, 'docs', 'banner.html'), 'utf8');
  const fontB64 = (await readFile(FONT_FILE)).toString('base64');
  const bannerHtml = template.replace('__INTER_FONT__', `data:font/woff2;base64,${fontB64}`);

  const server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (!pathname.startsWith(BASE)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const rest = pathname.slice(BASE.length);
    if (rest === '__banner/' || rest === '__banner/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(bannerHtml);
      return;
    }
    if (rest === '__banner/mobile.png') {
      await serveFile(res, join(OUT, 'mobile.png'));
      return;
    }
    const target = resolve(DIST, rest === '' ? 'index.html' : rest.replace(/\/$/, '/index.html'));
    if (target !== DIST && !target.startsWith(DIST + sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    await serveFile(res, target);
  });

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}${BASE}`;

  // GitHub's runners ship Google Chrome; other machines fall back to Playwright's browser.
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
  } catch {
    browser = await chromium.launch();
  }

  const settle = async (page) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
  };

  try {
    // Phone: first visit, dashboard, area sheet.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await phone.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#areaSelectSetup', { timeout: 30000 });
    await settle(page);
    await page.screenshot({ path: join(OUT, 'start.png'), fullPage: true });

    await page.selectOption('#areaSelectSetup', 'Bishan');
    await page.waitForSelector('.hero', { timeout: 15000 });
    await settle(page);
    console.log('Phone answer:', (await page.textContent('.hero-title')).trim(), '|', (await page.textContent('.hero-detail')).trim());
    await page.screenshot({ path: join(OUT, 'mobile.png'), fullPage: true });

    await page.click('#areaBtn');
    await page.waitForSelector('#areaDialog[open]');
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(OUT, 'area-picker.png') });
    await phone.close();

    // Desktop.
    const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1.5 });
    const dpage = await desk.newPage();
    await dpage.goto(url, { waitUntil: 'domcontentloaded' });
    await dpage.waitForSelector('#areaSelectSetup', { timeout: 30000 });
    await dpage.selectOption('#areaSelectSetup', 'Bedok');
    await dpage.waitForSelector('.hero', { timeout: 15000 });
    await settle(dpage);
    console.log('Desktop answer:', (await dpage.textContent('.hero-title')).trim(), '|', (await dpage.textContent('.hero-detail')).trim());
    await dpage.screenshot({ path: join(OUT, 'desktop.png'), fullPage: true });
    await desk.close();

    // Banner, exactly 1280x640.
    const banner = await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
    const bpage = await banner.newPage();
    await bpage.goto(`${url}__banner/`, { waitUntil: 'load' });
    await bpage.evaluate(() => document.fonts.ready);
    await bpage.waitForFunction(() => {
      const img = document.querySelector('.screen img');
      return !!img && img.complete && img.naturalWidth > 0;
    });
    await bpage.waitForTimeout(300);
    await bpage.screenshot({ path: join(OUT, 'banner.png') });
    await banner.close();
  } finally {
    await browser.close();
    server.close();
  }

  for (const name of ['banner.png', 'mobile.png', 'desktop.png', 'area-picker.png', 'start.png']) {
    const info = await stat(join(OUT, name));
    console.log(`docs/screens/${name}: ${Math.round(info.size / 1024)} KB`);
  }
}

main().catch((error) => {
  console.error('capture failed:', error);
  process.exit(1);
});
