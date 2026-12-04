#!/usr/bin/env node
/*
 * capture — кадры сайта для критиков: экран за экраном на 1440×900 и 390×844 (как видит человек),
 * плюс обзорные листы. Анимации доезжают перед каждым кадром.
 *
 *   node capture.mjs <папка-сайта | URL> [--out critic-shots] [--max 14]
 *
 * Выход: <out>/1440-01.jpg … , <out>/390-01.jpg … , <out>/sheet-1440.jpg, <out>/sheet-390.jpg, <out>/index.md
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', 'playwright-core']) { try { ({ chromium } = require(p)); break; } catch {} }
if (!chromium) { console.error('Playwright не найден'); process.exit(2); }

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const target = args.find((a, i) => !a.startsWith('--') && !['--out', '--max'].includes(args[i - 1]));
if (!target) { console.error('Укажите папку сайта или URL'); process.exit(2); }
const OUT = path.resolve(opt('--out', 'critic-shots'));
const MAX = Number(opt('--max', '14'));
fs.mkdirSync(OUT, { recursive: true });
// чистим только свои кадры; facts.md и листы прошлых сайтов, положенные автором, остаются
for (const f of fs.readdirSync(OUT)) if (/^(1440|390)-\d+\.jpg$|^sheet-(1440|390)\.jpg$|^index\.md$/.test(f)) fs.rmSync(path.join(OUT, f), { force: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff' };
let server, url = target;
if (!/^https?:\/\//.test(target)) {
  const root = path.resolve(target);
  server = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const index = [];
for (const vp of [{ w: 1440, h: 900, m: false }, { w: 390, h: 844, m: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, isMobile: vp.m, hasTouch: vp.m });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  // прогон вниз, чтобы ленивое загрузилось, и обратно
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
  await page.waitForTimeout(1200);
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  const screens = Math.ceil(H / vp.h);
  const step = screens > MAX ? (H - vp.h) / (MAX - 1) : vp.h;
  const n = Math.min(screens, MAX);
  for (let i = 0; i < n; i++) {
    const y = Math.round(i * step);
    await page.evaluate((y) => scrollTo(0, y), y);
    await page.waitForTimeout(1300);
    const f = `${vp.w}-${String(i + 1).padStart(2, '0')}.jpg`;
    await page.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: 72 });
    index.push(`${f} — y=${y}px из ${H}px`);
  }
  index.push(`${vp.w}: высота страницы ${H}px = ${(H / vp.h).toFixed(1)} экранов`);
  // обзорный лист: уменьшенные кадры сеткой (рендерим в самом браузере)
  const files = fs.readdirSync(OUT).filter((x) => x.startsWith(vp.w + '-')).sort();
  const cols = vp.m ? 7 : 4, tw = vp.m ? 220 : 420, th = Math.round(tw * vp.h / vp.w);
  const html = `<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(${cols},${tw}px);gap:6px;padding:6px">${files.map((x) => `<img src="data:image/jpeg;base64,${fs.readFileSync(path.join(OUT, x)).toString('base64')}" style="width:${tw}px;height:${th}px;display:block">`).join('')}</body>`;
  const sp = await browser.newPage({ viewport: { width: cols * (tw + 6) + 6, height: 400 } });
  await sp.setContent(html);
  await sp.screenshot({ path: path.join(OUT, `sheet-${vp.w}.jpg`), type: 'jpeg', quality: 70, fullPage: true });
  await sp.close();
  await ctx.close();
}
await browser.close(); server?.close();
fs.writeFileSync(path.join(OUT, 'index.md'), index.join('\n'));
console.log(index.join('\n'));
