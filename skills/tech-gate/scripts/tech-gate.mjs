#!/usr/bin/env node
/*
 * tech-gate — технические ворота сайта: скорость, стабильность, разрешение картинок.
 *
 *   node tech-gate.mjs <папка-сайта | URL> [--out tech-report] [--net 4g|fast|none] [--cpu 4]
 *
 * Код выхода: 0 — блокеров нет, 1 — есть блокеры, 2 — сбой запуска.
 * Зависимости: только Playwright (есть в среде). Локальная папка раздаётся со сжатием gzip,
 * как на Vercel, поэтому вес и LCP близки к проду.
 *
 * Что проверяется (мобилка 390×844 DPR 3 под 4G + CPU×4, десктоп 1440×900 DPR 2):
 *  1. LCP на 4G             > 2.5 c — блокер, > 2.0 c — предупреждение
 *  2. Вес первого экрана    > 1.6 МБ — блокер (мобилка), > 1.0 МБ — предупреждение
 *     Вес всей страницы     > 8 МБ — блокер, > 4 МБ — предупреждение (после прокрутки до конца)
 *  3. CLS загрузки          > 0.1 — блокер;  CLS при прокрутке > 0.05 — блокер
 *  4. Скачки от адресной строки: изменение высоты окна на 60–110px (как прячется панель браузера)
 *     сдвигает контент / меняет высоту страницы > 2px — блокер (dvh, JS-высоты, refresh на resize)
 *  5. Тяжёлые эффекты: backdrop-filter/filter: blur на большой площади, background-attachment: fixed,
 *     анимация не-compositor свойств во время прокрутки, длинные кадры при прокрутке
 *  6. Картинки: недостаток разрешения (мыло на retina), перерасход (гигантский файл в маленьком окне),
 *     нет width/height/aspect-ratio, нет srcset у больших, LCP-картинка с loading=lazy, тяжёлые jpg/png
 *  7. Контент, скрытый до JS-анимации: после резкого перехода к секции (якорь, быстрый свайп)
 *     текст через 900 мс всё ещё невидим — блокер (пустые экраны)
 *  8. Шрифты: вес > 300 КБ, font-display: block/auto, больше 3 семейств
 *  9. Безопасность (по файлам): ключи/токены в коде, .env/.git/.vercel в папке сайта, http-ресурсы — блокер;
 *     target=_blank без noopener, нет заголовков безопасности в vercel.json — предупреждение
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
let chromium;
for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', 'playwright-core']) {
  try { ({ chromium } = require(p)); break; } catch {}
}
if (!chromium) { console.error('Playwright не найден'); process.exit(2); }

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const target = args.find((a, i) => !a.startsWith('--') && !['--out', '--net', '--cpu'].includes(args[i - 1]));
if (!target) { console.error('Укажите папку сайта или URL'); process.exit(2); }
const OUT = path.resolve(opt('--out', 'tech-report'));
const NET = opt('--net', '4g');
const CPU = Number(opt('--cpu', '4'));
fs.mkdirSync(OUT, { recursive: true });

// 4G: 9 Мбит/с вниз, 1.5 вверх, RTT 150 мс (Chrome «Fast 4G» с учётом реальной задержки)
const NETS = {
  '4g': { latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 },
  fast: { latency: 40, downloadThroughput: (40 * 1024 * 1024) / 8, uploadThroughput: (10 * 1024 * 1024) / 8 },
};

// ───────── локальный сервер с gzip ─────────
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };
const TEXT = /^(text\/|application\/(json|xml|manifest)|image\/svg)/;
let server, baseUrl;
if (/^https?:\/\//.test(target)) baseUrl = target;
else {
  const root = path.resolve(target);
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    let f = path.join(root, p);
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
    const type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const stat = fs.statSync(f);
    // Range для видео
    if (req.headers.range && type.startsWith('video')) {
      const [s, e] = req.headers.range.replace('bytes=', '').split('-');
      const start = Number(s), end = e ? Number(e) : stat.size - 1;
      res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
      return fs.createReadStream(f, { start, end }).pipe(res);
    }
    if (TEXT.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) {
      res.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip' });
      return fs.createReadStream(f).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    }
    res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'accept-ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}/`;
}

const blockers = [], warnings = [], metrics = {};
const B = (vp, what, detail) => blockers.push({ vp, what, detail });
const W = (vp, what, detail) => warnings.push({ vp, what, detail });
const kb = (b) => `${Math.round(b / 1024)} КБ`;
const mb = (b) => `${(b / 1024 / 1024).toFixed(2)} МБ`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// Скрипт до загрузки страницы: LCP, CLS (раздельно загрузка/прокрутка), длинные кадры, resize-слушатели
const INIT = () => {
  window.__tg = { lcp: null, lcpEl: null, clsLoad: 0, clsScroll: 0, shifts: [], phase: 'load', resizeListeners: 0 };
  const origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (type === 'resize' && (this === window || this === window.visualViewport)) window.__tg.resizeListeners++;
    return origAdd.call(this, type, fn, o);
  };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__tg.lcp = e.startTime;
        const el = e.element;
        window.__tg.lcpEl = el ? (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (el.currentSrc ? ' ' + el.currentSrc.split('/').pop() : '')) : (e.url || 'text');
        window.__tg.lcpUrl = e.url || '';
        window.__tg.lcpLazy = el && el.getAttribute && el.getAttribute('loading') === 'lazy';
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        if (window.__tg.phase === 'load') window.__tg.clsLoad += e.value; else window.__tg.clsScroll += e.value;
        if (e.value > 0.005) {
          const src = (e.sources || []).map((s) => s.node ? (s.node.nodeName.toLowerCase() + (s.node.className && typeof s.node.className === 'string' ? '.' + s.node.className.trim().split(/\s+/)[0] : '')) : '?').slice(0, 3).join(', ');
          window.__tg.shifts.push({ phase: window.__tg.phase, value: +e.value.toFixed(4), src });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
};

async function newPage(vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: vp.mobile, userAgent: vp.mobile ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' : undefined });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const bytes = { total: 0, byType: {}, byUrl: new Map() };
  const reqType = new Map();
  cdp.on('Network.responseReceived', (e) => reqType.set(e.requestId, { type: e.type, url: e.response.url, mime: e.response.mimeType }));
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqType.get(e.requestId); if (!r) return;
    bytes.total += e.encodedDataLength;
    bytes.byType[r.type] = (bytes.byType[r.type] || 0) + e.encodedDataLength;
    bytes.byUrl.set(r.url, (bytes.byUrl.get(r.url) || 0) + e.encodedDataLength);
  });
  return { ctx, page, cdp, bytes };
}

async function settle(page, ms) { await page.waitForTimeout(ms); }

async function scrollThrough(page, step, pause) {
  return page.evaluate(async ({ step, pause }) => {
    const frames = []; let last = performance.now(), run = true;
    const tick = (t) => { frames.push(t - last); last = t; if (run) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const H = () => document.documentElement.scrollHeight;
    for (let y = 0; y < H(); y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, pause)); }
    run = false;
    const f = frames.slice(2);
    const long = f.filter((d) => d > 50).length;
    return { frames: f.length, long, p95: f.sort((a, b) => a - b)[Math.floor(f.length * 0.95)] || 0 };
  }, { step, pause });
}

// ───────── проход по экрану ─────────
async function audit(vp) {
  const { ctx, page, cdp, bytes } = await newPage(vp);
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  if (vp.throttle && NETS[NET]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NETS[NET] });
  if (vp.throttle && CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });

  const t0 = Date.now();
  await page.goto(baseUrl, { waitUntil: 'load', timeout: 90000 }).catch((e) => B(vp.name, 'Страница не загрузилась', e.message));
  await settle(page, 2500);
  const loadMs = Date.now() - t0;
  const firstBytes = bytes.total;
  const firstByType = { ...bytes.byType };
  const tg = await page.evaluate(() => ({ ...window.__tg }));
  const m = { loadMs, firstScreenBytes: firstBytes, lcp: tg.lcp, lcpEl: tg.lcpEl, clsLoad: +tg.clsLoad.toFixed(3) };

  if (vp.throttle) {
    if (tg.lcp == null) W(vp.name, 'LCP не измерен', 'браузер не отдал запись LCP — проверь вручную');
    else if (tg.lcp > 2500) B(vp.name, `LCP ${(tg.lcp / 1000).toFixed(2)} c на ${NET.toUpperCase()} (норма ≤ 2.5 c)`, `элемент: ${tg.lcpEl}. Сожми/уменьши hero, preload + fetchpriority="high", убери блокирующие скрипты/шрифты, не прячь hero за JS-заставкой`);
    else if (tg.lcp > 2000) W(vp.name, `LCP ${(tg.lcp / 1000).toFixed(2)} c на ${NET.toUpperCase()}`, `элемент: ${tg.lcpEl}`);
    if (tg.lcpLazy) B(vp.name, 'LCP-картинка с loading="lazy"', 'у главной картинки первого экрана — loading="eager" fetchpriority="high"');
    if (firstBytes > 1.6 * 1024 * 1024) B(vp.name, `Вес первого экрана ${mb(firstBytes)} (норма ≤ 1.6 МБ)`, Object.entries(firstByType).map(([k, v]) => `${k}: ${kb(v)}`).join(', '));
    else if (firstBytes > 1.0 * 1024 * 1024) W(vp.name, `Вес первого экрана ${mb(firstBytes)}`, Object.entries(firstByType).map(([k, v]) => `${k}: ${kb(v)}`).join(', '));
  }
  if (tg.clsLoad > 0.1) B(vp.name, `CLS при загрузке ${tg.clsLoad.toFixed(3)} (норма ≤ 0.1)`, tg.shifts.filter((s) => s.phase === 'load').slice(0, 5).map((s) => `${s.src} (${s.value})`).join('; ') + ' — задай width/height/aspect-ratio картинкам и блокам, резерв места под шрифты/виджеты');
  else if (tg.clsLoad > 0.05) W(vp.name, `CLS при загрузке ${tg.clsLoad.toFixed(3)}`, tg.shifts.filter((s) => s.phase === 'load').slice(0, 3).map((s) => s.src).join('; '));

  // ── шрифты ──
  const fonts = await page.evaluate(() => {
    const fams = new Set(); const displays = [];
    for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; }
      for (const r of rules) if (r.type === 5 /* font-face */) { fams.add(r.style.getPropertyValue('font-family').replace(/["']/g, '').trim()); displays.push(r.style.getPropertyValue('font-display') || 'auto'); } }
    const used = new Set(); for (const el of document.querySelectorAll('body *')) { const f = getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim(); if (f) used.add(f); }
    return { faces: [...fams], displays, used: [...used] };
  });
  const fontBytes = [...bytes.byUrl.entries()].filter(([u]) => /\.(woff2?|ttf|otf)(\?|$)/.test(u)).reduce((a, [, v]) => a + v, 0);
  m.fontBytes = fontBytes; m.fontFamiliesUsed = fonts.used.length;
  if (vp.throttle) {
    if (fontBytes > 300 * 1024) W(vp.name, `Шрифты ${kb(fontBytes)} (норма ≤ 300 КБ)`, 'subset под нужные языки, woff2, только используемые начертания');
    const bad = fonts.displays.filter((d) => d === 'block' || d === 'auto').length;
    if (bad) W(vp.name, `${bad} @font-face без font-display: swap/optional`, 'невидимый текст при загрузке (FOIT)');
    if (fonts.used.length > 3) W(vp.name, `${fonts.used.length} семейств шрифтов в работе: ${fonts.used.join(', ')}`, 'обычно хватает 2: акцидентный + текстовый');
  }

  // ── статический разбор CSS: dvh, fixed-фон, тяжёлые фильтры ──
  const cssScan = await page.evaluate(() => {
    const out = { dvh: [], bgFixed: [] };
    const walk = (rules) => { for (const r of rules) {
      if (r.cssRules) walk(r.cssRules);
      if (!r.style) continue;
      for (const p of ['height', 'min-height', 'max-height']) { const v = r.style.getPropertyValue(p); if (/\d\s*dvh/.test(v)) out.dvh.push(`${r.selectorText} { ${p}: ${v} }`); }
      if (/fixed/.test(r.style.getPropertyValue('background-attachment'))) out.bgFixed.push(r.selectorText);
    } };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch {} }
    return out;
  });
  if (vp.mobile) {
    if (cssScan.dvh.length) B(vp.name, `Высоты в dvh (${cssScan.dvh.length}) — блок прыгает, когда прячется адресная строка`, cssScan.dvh.slice(0, 4).join(' | ') + ' → используй svh (стабильно) или lvh; dvh только для полноэкранных модалок');
    if (cssScan.bgFixed.length) B(vp.name, 'background-attachment: fixed', `${cssScan.bgFixed.slice(0, 3).join(', ')} — на мобилках дёргается/перерисовывается при каждом кадре; делай parallax через transform`);
  }

  // ── адресная строка: меняем высоту окна как браузер при скролле ──
  // svh/lvh на телефоне не меняются при скрытии адресной строки, а в эмуляторе Chromium меняются вместе с окном.
  // Чтобы не ловить ложный скачок, замораживаем их в px по текущей высоте (как на реальном устройстве).
  if (vp.mobile) await page.evaluate(() => {
    const k = innerHeight / 100;
    const walk = (rules) => { for (const r of rules) {
      if (r.cssRules) walk(r.cssRules);
      if (!r.style) continue;
      for (let i = 0; i < r.style.length; i++) { const p = r.style[i], v = r.style.getPropertyValue(p);
        if (/[\d.]\s*[sl]vh/.test(v)) r.style.setProperty(p, v.replace(/([\d.]+)\s*[sl]vh/g, (_, n) => `${(+n * k).toFixed(2)}px`), r.style.getPropertyPriority(p)); }
    } };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch {} }
  });
  await page.evaluate(() => window.scrollTo(0, Math.min(document.documentElement.scrollHeight * 0.35, 3000)));
  await settle(page, 600);
  const before = await page.evaluate(() => {
    const els = [...document.querySelectorAll('h1,h2,h3,p,img')].filter((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight && r.height > 0; }).slice(0, 6);
    window.__probe = els;
    return { H: document.documentElement.scrollHeight, tops: els.map((e) => e.getBoundingClientRect().top + scrollY), styleMut: 0 };
  });
  await page.evaluate(() => { window.__mut = 0; new MutationObserver((l) => { window.__mut += l.length; }).observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true }); });
  if (vp.mobile) {
    await page.setViewportSize({ width: vp.w, height: vp.h + 90 });
    await settle(page, 500);
    const after = await page.evaluate(() => ({ H: document.documentElement.scrollHeight, tops: window.__probe.map((e) => e.getBoundingClientRect().top + scrollY), mut: window.__mut }));
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await settle(page, 300);
    const dH = Math.abs(after.H - before.H);
    const dTop = Math.max(0, ...after.tops.map((t, i) => Math.abs(t - before.tops[i])));
    m.addressBar = { dH, dTop, styleMutations: after.mut, resizeListeners: tg.resizeListeners };
    if (dH > 2 || dTop > 2) {
      const hint = cssScan.dvh.length ? 'dvh-высоты' : (after.mut > 0 ? `JS переписывает style на resize (${after.mut} изменений, слушателей resize: ${tg.resizeListeners})` : 'высоты секций в vh/процентах окна');
      const sev = cssScan.dvh.length || after.mut > 0 ? B : W;
      sev(vp.name, `Контент смещается на ${Math.round(Math.max(dH, dTop))}px при показе/скрытии адресной строки`, `${hint}. Высоты полноэкранных блоков — svh (или фиксированные px/aspect-ratio), без пересчёта в JS; ScrollTrigger: ignoreMobileResize: true`);
    }
  }

  // ── резкий переход к секциям: видно ли контент без «доезда» анимаций ──
  const hidden = await page.evaluate(async () => {
    const res = []; const H = document.documentElement.scrollHeight; const vh = innerHeight;
    const isHidden = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (+s.opacity < 0.15 || s.visibility === 'hidden') return true; if (s.clipPath && /inset\((4\d|[5-9]\d|100)%/.test(s.clipPath)) return true; } return false; };
    for (let y = vh * 1.5; y < H - vh; y += vh * 2.3) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 900));
      const texts = [...document.querySelectorAll('h1,h2,h3,p,li,img,blockquote')].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= vh && r.width > 40 && r.height > 8; });
      if (texts.length < 2) continue;
      let hid = texts.filter(isHidden);
      if (!hid.length) continue;
      await new Promise((r) => setTimeout(r, 2200));
      hid = hid.filter((e) => !isHidden(e)); // скрытые навсегда (декор, вторые логотипы) не считаем — только «доезжающие»
      if (hid.length / texts.length > 0.4) res.push({ y: Math.round(y), hidden: hid.length, total: texts.length, sample: hid.slice(0, 2).map((e) => e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className.split(' ')[0] : '')).join(', ') });
    }
    return res;
  });
  if (hidden.length) B(vp.name, `Пустые экраны: на ${hidden.length} позициях контент невидим через 0.9 с после перехода`, hidden.slice(0, 3).map((h) => `y=${h.y}: скрыто ${h.hidden}/${h.total} (${h.sample})`).join('; ') + ' — reveal должен срабатывать сразу для уже видимых элементов (IntersectionObserver без высокого threshold/rootMargin, длительность ≤ 600 мс), базовое состояние без JS — видимое');

  // ── прокрутка: CLS при скролле, длинные кадры, ленивые картинки ──
  await page.evaluate(() => { window.scrollTo(0, 0); window.__tg.phase = 'scroll'; });
  await settle(page, 400);
  const scroll = await scrollThrough(page, vp.mobile ? 220 : 300, vp.throttle ? 120 : 70);
  await settle(page, 1500);
  const tg2 = await page.evaluate(() => ({ clsScroll: window.__tg.clsScroll, shifts: window.__tg.shifts.filter((s) => s.phase === 'scroll') }));
  m.clsScroll = +tg2.clsScroll.toFixed(3);
  m.scrollFrames = scroll;
  m.totalBytes = bytes.total;
  if (tg2.clsScroll > 0.05) B(vp.name, `CLS при прокрутке ${tg2.clsScroll.toFixed(3)} — страница «скачет»`, tg2.shifts.slice(0, 5).map((s) => `${s.src} (${s.value})`).join('; ') + ' — ленивые картинки без размеров, вставка блоков, смена высоты шапки, анимация height/margin/top');
  if (vp.throttle && scroll.frames > 20) {
    const share = scroll.long / scroll.frames;
    m.longFrameShare = +share.toFixed(3);
    if (share > 0.25) W(vp.name, `Прокрутка тяжёлая: ${Math.round(share * 100)}% кадров > 50 мс при CPU×${CPU}`, 'ищи: blur/backdrop-filter на больших блоках, анимации top/left/height, scroll-обработчики без rAF, огромные картинки, много box-shadow в движении');
  }
  if (bytes.total > 8 * 1024 * 1024) B(vp.name, `Вес страницы ${mb(bytes.total)} после прокрутки (норма ≤ 8 МБ, цель ≤ 4)`, topHeavy(bytes));
  else if (bytes.total > 4 * 1024 * 1024) W(vp.name, `Вес страницы ${mb(bytes.total)} после прокрутки`, topHeavy(bytes));

  // ── тяжёлые фильтры на больших площадях ──
  const heavy = await page.evaluate(() => {
    const out = []; const A = innerWidth * innerHeight;
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el); const r = el.getBoundingClientRect(); const area = r.width * Math.min(r.height, innerHeight);
      if (area < A * 0.3) continue;
      const bf = s.backdropFilter || s.webkitBackdropFilter;
      if (bf && bf !== 'none' && /blur\((\d+)/.test(bf) && +bf.match(/blur\((\d+)/)[1] >= 8) out.push(`backdrop-filter ${bf} на ${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (${Math.round(area / A * 100)}% экрана)`);
      if (s.filter && /blur\((\d+)/.test(s.filter) && +s.filter.match(/blur\((\d+)/)[1] >= 8 && s.position !== 'fixed') out.push(`filter ${s.filter} на ${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
    }
    return [...new Set(out)].slice(0, 5);
  });
  if (heavy.length) W(vp.name, 'Тяжёлые фильтры на больших площадях (рывки при скролле на телефонах)', heavy.join('; ') + ' — замени на заранее размытую картинку/градиент; blur только на маленьких фиксированных элементах');

  // ── картинки: разрешение, перерасход, размеры ──
  const imgs = await page.evaluate(async () => {
    const dpr = devicePixelRatio; const out = [];
    const bgs = [];
    for (const el of document.querySelectorAll('body *')) {
      const bi = getComputedStyle(el).backgroundImage; const m = bi && bi.match(/url\(["']?([^"')]+)["']?\)/);
      if (m && !/^data:/.test(m[1]) && !/\.svg/.test(m[1])) { const r = el.getBoundingClientRect(); if (r.width > 120) bgs.push({ el, url: new URL(m[1], location.href).href, w: r.width, h: r.height, size: getComputedStyle(el).backgroundSize }); }
    }
    for (const img of document.querySelectorAll('img')) {
      const r = img.getBoundingClientRect(); const s = getComputedStyle(img);
      if (r.width < 60 || s.display === 'none' || s.visibility === 'hidden') continue;
      if (/\.svg(\?|$)/.test(img.currentSrc || img.src)) continue;
      const fit = s.objectFit;
      // какую ширину источника реально нужно при cover/contain
      let needW = r.width * dpr;

      // naturalWidth у <img srcset> поправлен на плотность (1300w в окне 390 → 390) — берём реальный размер файла
      let natW = img.naturalWidth, natH = img.naturalHeight;
      if (img.currentSrc && (img.getAttribute('srcset') || img.closest('picture'))) { const t = new Image(); t.src = img.currentSrc; try { await t.decode(); natW = t.naturalWidth; natH = t.naturalHeight; } catch {} }
      if (natW && natH && fit === 'cover') { const ir = natW / natH, br = r.width / r.height; if (ir > br) needW = r.height * dpr * ir; }
      out.push({ src: (img.currentSrc || img.src), cssW: Math.round(r.width), cssH: Math.round(r.height), natW, natH, needW: Math.round(needW), srcset: !!img.getAttribute('srcset') || !!img.closest('picture'), sized: !!(img.getAttribute('width') && img.getAttribute('height')) || s.aspectRatio !== 'auto', lazy: img.loading === 'lazy', complete: img.complete });
    }
    for (const b of bgs.slice(0, 40)) {
      const im = new Image(); im.src = b.url; try { await im.decode(); } catch { continue; }
      let needW = b.w * dpr;
      if (b.size === 'cover') { const ir = im.naturalWidth / im.naturalHeight, br = b.w / b.h; if (ir > br) needW = b.h * dpr * ir; }
      out.push({ src: b.url, cssW: Math.round(b.w), cssH: Math.round(b.h), natW: im.naturalWidth, natH: im.naturalHeight, needW: Math.round(needW), srcset: true, sized: true, bg: true, complete: true });
    }
    return { list: out, dpr };
  });
  const sizeOf = (u) => bytes.byUrl.get(u) || 0;
  let blurry = [], waste = [], unsized = [], noSrcset = [], heavyFmt = [];
  const dprNeed = Math.min(imgs.dpr, 2); // retina: достаточно 2x, 3x не требуем
  for (const i of imgs.list) {
    if (!i.natW) continue;
    const name = i.src.split('/').pop().split('?')[0];
    const enough = i.natW / Math.max(1, i.needW / imgs.dpr * dprNeed);
    if (enough < 0.75 && i.cssW >= 160) blurry.push(`${name}: ${i.natW}px на ${i.cssW}px окне (нужно ≥ ${Math.round(i.needW / imgs.dpr * dprNeed)}px)`);
    const bts = sizeOf(i.src);
    if (enough > 2.6 && bts > 150 * 1024) waste.push(`${name}: ${i.natW}px / ${kb(bts)} в окне ${i.cssW}px`);
    if (!i.sized && !i.bg) unsized.push(name);
    if (!i.srcset && i.cssW >= 500 && !i.bg) noSrcset.push(name);
    if (/\.(jpe?g|png)(\?|$)/i.test(i.src) && bts > 200 * 1024) heavyFmt.push(`${name} ${kb(bts)}`);
  }
  const uniq = (a) => [...new Set(a)];
  blurry = uniq(blurry); waste = uniq(waste); unsized = uniq(unsized); noSrcset = uniq(noSrcset); heavyFmt = uniq(heavyFmt);
  m.images = { checked: imgs.list.length, blurry: blurry.length, oversized: waste.length, unsized: unsized.length };
  if (blurry.length) B(vp.name, `Низкое разрешение: ${blurry.length} картинок будут мыльными на этом экране (DPR ${imgs.dpr})`, blurry.slice(0, 6).join('; ') + ' — нужна ширина файла ≥ 2× ширины окна; нет исходника крупнее — уменьши окно картинки, а не растягивай');
  if (waste.length) W(vp.name, `Перерасход: ${waste.length} картинок намного больше нужного`, waste.slice(0, 5).join('; ') + ' — сделай srcset (640/1080/1600/2400w) + sizes');
  if (unsized.length > 0) (vp.mobile ? B : W)(vp.name, `${unsized.length} <img> без width/height или aspect-ratio — источник скачков при загрузке`, unsized.slice(0, 6).join(', '));
  if (noSrcset.length) W(vp.name, `${noSrcset.length} крупных картинок без srcset`, noSrcset.slice(0, 6).join(', '));
  if (heavyFmt.length) W(vp.name, `Тяжёлые JPG/PNG (${heavyFmt.length})`, heavyFmt.slice(0, 5).join(', ') + ' — webp/avif, качество 70–80');
  if (consoleErrors.length) W(vp.name, `JS-ошибки: ${consoleErrors.length}`, consoleErrors.slice(0, 3).join(' | '));

  metrics[vp.name] = m;
  await ctx.close();
}

function topHeavy(bytes) {
  return [...bytes.byUrl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, v]) => `${u.split('/').pop().split('?')[0]} ${kb(v)}`).join(', ');
}

// ───────── безопасность статического сайта (по файлам папки) ─────────
function securityScan(rootDir) {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'node_modules') continue; walk(f); } else files.push(f); } };
  walk(rootDir);
  const rel = (f) => path.relative(rootDir, f);
  // 1. служебные файлы, которые не должны уехать на прод
  const leak = files.filter((f) => /(^|\/)(\.env[^/]*|\.git\/|\.vercel\/|.*\.(pem|key|p12|sqlite|bak|log)$|id_rsa)/.test(rel(f)));
  if (leak.length) B('security', `Служебные файлы в папке сайта (${leak.length}) — уедут на прод`, leak.slice(0, 6).map(rel).join(', '));
  const SECRET = [/sk-(ant-|proj-)?[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{35}/, /ghp_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{30,}/, /xox[bap]-[A-Za-z0-9-]{20,}/, /AKIA[0-9A-Z]{16}/, /apify_api_[A-Za-z0-9]{20,}/, /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /service_role/];
  const secretHits = [], blankNoRel = [], httpRes = [], inlineHandlers = [];
  for (const f of files) {
    if (!/\.(html?|js|mjs|css|json|txt|xml|webmanifest)$/.test(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    for (const re of SECRET) { const m = t.match(re); if (m) secretHits.push(`${rel(f)}: ${m[0].slice(0, 12)}…`); }
    if (/\.html?$/.test(f)) {
      for (const m of t.matchAll(/<a\b[^>]*target=["']?_blank[^>]*>/gi)) if (!/rel=["'][^"']*noopener|rel=["'][^"']*noreferrer/i.test(m[0])) blankNoRel.push(rel(f));
      for (const m of t.matchAll(/<(script|link|img|iframe|source|video)\b[^>]*(src|href)=["']http:\/\/[^"']+/gi)) httpRes.push(`${rel(f)}: ${m[0].slice(0, 80)}`);
      if (/<form\b[^>]*action=["']http:\/\//i.test(t)) httpRes.push(`${rel(f)}: форма отправляет по http`);
    }
  }
  if (secretHits.length) B('security', `Похоже на ключ/токен в коде сайта (${secretHits.length}) — виден всем в браузере`, secretHits.slice(0, 4).join(' | ') + ' → убрать, ключи только на сервере/в настройках среды');
  if (httpRes.length) B('security', `Ресурсы по http:// (${httpRes.length}) — смешанный контент, браузер блокирует`, httpRes.slice(0, 3).join(' | '));
  if (blankNoRel.length) W('security', `target="_blank" без rel="noopener" (${blankNoRel.length})`, [...new Set(blankNoRel)].slice(0, 4).join(', '));
  // 2. заголовки безопасности в vercel.json (рядом с папкой сайта или в ней)
  const vj = [path.join(rootDir, '..', 'vercel.json'), path.join(rootDir, 'vercel.json')].find((f) => fs.existsSync(f));
  if (!vj) W('security', 'Нет vercel.json — не заданы заголовки безопасности и кэш', 'добавь headers: X-Content-Type-Options, Referrer-Policy, X-Frame-Options/CSP frame-ancestors, Permissions-Policy');
  else {
    const v = fs.readFileSync(vj, 'utf8');
    const need = ['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options|frame-ancestors', 'Permissions-Policy'].filter((h) => !new RegExp(h, 'i').test(v));
    if (need.length) W('security', `vercel.json: нет заголовков ${need.join(', ')}`, 'headers для source "/(.*)": nosniff, strict-origin-when-cross-origin, DENY (или CSP frame-ancestors \'none\'), camera=(), microphone=(), geolocation=()');
  }
  metrics.security = { files: files.length, secrets: secretHits.length, leaks: leak.length, httpResources: httpRes.length, blankNoRel: blankNoRel.length };
}
if (!/^https?:\/\//.test(target)) securityScan(path.resolve(target));

const VPS = [
  { name: 'mobile-390', w: 390, h: 844, dpr: 3, mobile: true, throttle: NET !== 'none' },
  { name: 'desktop-1440', w: 1440, h: 900, dpr: 2, mobile: false, throttle: false },
];
try {
  for (const vp of VPS) { process.stdout.write(`… ${vp.name}\n`); await audit(vp); }
} catch (e) { console.error('Сбой:', e); await browser.close(); server?.close(); process.exit(2); }
await browser.close(); server?.close();

// ───────── отчёт ─────────
const L = [];
L.push(`# tech-gate — ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, '', `Цель: ${target} · сеть мобилки: ${NET} · CPU×${CPU}`, '');
L.push('| Метрика | mobile-390 | desktop-1440 |', '|---|---|---|');
const g = (k, f = (x) => x) => VPS.map((v) => metrics[v.name] && metrics[v.name][k] != null ? f(metrics[v.name][k]) : '—').join(' | ');
L.push(`| LCP | ${g('lcp', (x) => (x / 1000).toFixed(2) + ' c')} |`);
L.push(`| Вес первого экрана | ${g('firstScreenBytes', mb)} |`);
L.push(`| Вес после прокрутки | ${g('totalBytes', mb)} |`);
L.push(`| CLS загрузка / прокрутка | ${VPS.map((v) => metrics[v.name] ? `${metrics[v.name].clsLoad} / ${metrics[v.name].clsScroll}` : '—').join(' | ')} |`);
L.push(`| Шрифты | ${g('fontBytes', kb)} |`);
L.push(`| Картинки: мыло / перерасход / без размеров | ${VPS.map((v) => metrics[v.name]?.images ? `${metrics[v.name].images.blurry} / ${metrics[v.name].images.oversized} / ${metrics[v.name].images.unsized}` : '—').join(' | ')} |`);
L.push('');
L.push(`## Блокеры (${blockers.length})`, ...(blockers.length ? blockers.map((b) => `- **[${b.vp}] ${b.what}** — ${b.detail}`) : ['нет']), '');
L.push(`## Предупреждения (${warnings.length})`, ...(warnings.length ? warnings.map((b) => `- [${b.vp}] ${b.what} — ${b.detail}`) : ['нет']), '');
L.push(blockers.length ? '## ❌ НЕ ГОТОВО — исправь блокеры и запусти снова' : '## ✅ ТЕХ. ВОРОТА ПРОЙДЕНЫ');
fs.writeFileSync(path.join(OUT, 'report.md'), L.join('\n'));
fs.writeFileSync(path.join(OUT, 'metrics.json'), JSON.stringify({ metrics, blockers, warnings }, null, 2));
console.log(L.join('\n'));
process.exit(blockers.length ? 1 : 0);
