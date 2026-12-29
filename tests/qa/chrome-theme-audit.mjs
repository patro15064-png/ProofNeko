/**
 * Landing + chrome + theme + reduced-motion + nav audit.
 * Run: node tests/qa/chrome-theme-audit.mjs
 * Optional env: BASE=https://proofneko.patro15064.workers.dev
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'https://proofneko.patro15064.workers.dev';
const ART = 'tests/qa/artifacts';
fs.mkdirSync(ART, { recursive: true });

const results = [];
const record = (id, pass, detail) => {
  results.push({ id, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${detail}`);
};
const note = (id, detail) => {
  results.push({ id, pass: null, detail });
  console.log(`NOTE  ${id}  ${detail}`);
};

const FONT_CDN = /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fast\.fonts\.net|fonts\.cdnfonts\.com|api\.fontshare\.com|cdn\.jsdelivr\.net\/npm\/@fontsource/i;

async function settle(page) {
  // typewriter headings finish on their own; wait for them, then let rain settle
  await page
    .waitForFunction(() => document.querySelectorAll('.type:not(.done)').length === 0, null, { timeout: 9000 })
    .catch(() => {});
  await page.waitForTimeout(700);
}

async function frozen(page, gap = 650) {
  const a = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  await page.waitForTimeout(gap);
  const b = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  return { still: a.equals(b), bytes: [a.length, b.length] };
}

async function overflow(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = window.innerWidth;
    window.scrollTo(400, 0);
    const scrolledX = window.scrollX;
    window.scrollTo(0, 0);
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right > vw + 1 || r.left < -1) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          cls: (el.className && String(el.className).slice(0, 40)) || '',
          left: Math.round(r.left),
          right: Math.round(r.right),
        });
      }
    }
    return {
      vw,
      docScrollWidth: de.scrollWidth,
      docClientWidth: de.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      scrolledX,
      offenders: offenders.slice(0, 12),
      offenderCount: offenders.length,
    };
  });
}

async function primaryButtons(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const out = [];
    for (const el of document.querySelectorAll('.btn.go')) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || r.width < 1) continue;
      out.push({
        text: (el.textContent || '').trim().slice(0, 28),
        w: Math.round(r.width),
        h: Math.round(r.height),
        left: Math.round(r.left),
        right: Math.round(r.right),
        inViewport: r.left >= -1 && r.right <= vw + 1,
        bg: style.backgroundColor,
        color: style.color,
      });
    }
    return out;
  });
}

const browser = await chromium.launch();
const summary = { BASE, externalHosts: [], fontCdnHits: [], consoleErrors: [], pageErrors: [] };

/* ---------- 1/2/3: desktop landing, theme, pause rain ---------- */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const requests = [];
const consoleErrors = [];
const pageErrors = [];
page.on('request', (r) => requests.push(r.url()));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));

await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 45000 });
await page.waitForSelector('#pause', { state: 'visible', timeout: 15000 });
await settle(page);

const theme = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color, font: s.fontFamily };
  };
  const navCta = pick('nav .btn.go');
  const heroCta = pick('.hero .btn.go');
  const appCta = pick('#app .btn.go');
  const body = pick('body');
  const stage = document.querySelector('#bg-stage img');
  const cvs = document.querySelector('#leaves-canvas');
  const allGo = [...document.querySelectorAll('.btn.go')]
    .map((el) => getComputedStyle(el).backgroundColor)
    .filter((v, i, a) => a.indexOf(v) === i);
  const allBtn = [...document.querySelectorAll('.btn')]
    .map((el) => getComputedStyle(el).backgroundColor)
    .filter((v, i, a) => a.indexOf(v) === i);
  const fontsLoaded = [...document.fonts].map((f) => `${f.family}:${f.status}`);
  const palette = {};
  for (const sel of ['.brand', 'nav a:not(.btn)', '.stamp', '.pin .g', '.pin .y', '.pin .r', '.slip', '.file .tab', '.pause-dock button', '#bar']) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const s = getComputedStyle(el);
    palette[sel] = `${s.color} on ${s.backgroundColor}`;
  }
  return {
    palette,
    bodyBg: body?.bg,
    bodyColor: body?.color,
    fontFamily: body?.font,
    navCta,
    heroCta,
    appCta,
    distinctGo: allGo,
    distinctBtn: allBtn,
    stage: stage ? { loaded: stage.complete && stage.naturalWidth > 0, w: stage.naturalWidth } : null,
    canvas: cvs ? { w: cvs.width, h: cvs.height } : null,
    h1: document.querySelector('h1')?.textContent?.trim() ?? '',
    title: document.title,
    fontsLoaded,
  };
});

const lum = (rgb) => {
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(rgb || '');
  if (!m) return null;
  return Math.round((0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) * 10) / 10;
};
record('landing.loads', true, `title="${theme.title}" h1="${theme.h1}"`);
record(
  'theme.dark-stage',
  lum(theme.bodyBg) !== null && lum(theme.bodyBg) < 40,
  `body bg ${theme.bodyBg} (luminance ${lum(theme.bodyBg)}), text ${theme.bodyColor}, stage image loaded=${theme.stage?.loaded}`
);
const orange = (v) => /(\d+)\D+(\d+)\D+(\d+)/.exec(v || '')?.slice(1).map(Number) ?? null;
const nav = orange(theme.navCta?.bg);
const isOrange = (c) => !!c && c[0] > 200 && c[1] > 70 && c[1] < 160 && c[2] < 80;
record('theme.orange-cta', isOrange(nav), `primary CTA bg ${theme.navCta?.bg} text ${theme.navCta?.color}`);
record(
  'theme.consistent-cta',
  theme.distinctGo.length === 1,
  `distinct .btn.go backgrounds: ${JSON.stringify(theme.distinctGo)}; .btn: ${JSON.stringify(theme.distinctBtn)}`
);
record('chrome.rain-canvas', !!theme.canvas && theme.canvas.w > 0, `canvas ${theme.canvas?.w}x${theme.canvas?.h}`);
note('chrome.fonts', `body font stack: ${theme.fontFamily}; loaded faces: ${JSON.stringify(theme.fontsLoaded)}`);
note('theme.palette', JSON.stringify(theme.palette));

const hosts = [...new Set(requests.map((u) => new URL(u).host))];
summary.externalHosts = hosts;
summary.fontCdnHits = requests.filter((u) => FONT_CDN.test(u));
record(
  'network.no-font-cdn',
  summary.fontCdnHits.length === 0,
  `hosts contacted: ${JSON.stringify(hosts)}; font-CDN requests: ${summary.fontCdnHits.length}`
);
record('console.landing-clean', pageErrors.length === 0 && consoleErrors.length === 0, `pageerrors=${JSON.stringify(pageErrors)} consoleErrors=${JSON.stringify(consoleErrors)}`);

// pause / resume
const before = await frozen(page);
record('rain.animating-by-default', !before.still, `two screenshots 650ms apart identical=${before.still}`);
const initialBtn = await page.evaluate(() => {
  const b = document.getElementById('pause');
  return { text: b.textContent, pressed: b.getAttribute('aria-pressed') };
});
await page.click('#pause');
await page.waitForTimeout(400);
const pausedBtn = await page.evaluate(() => {
  const b = document.getElementById('pause');
  return { text: b.textContent, pressed: b.getAttribute('aria-pressed') };
});
const afterPause = await frozen(page);
record(
  'rain.pause-button',
  pausedBtn.pressed === 'true' && /play/i.test(pausedBtn.text) && afterPause.still,
  `initial "${initialBtn.text}" aria-pressed=${initialBtn.pressed} -> "${pausedBtn.text}" aria-pressed=${pausedBtn.pressed}; screenshots identical while paused=${afterPause.still}`
);
await page.click('#pause');
await page.waitForTimeout(400);
const resumedBtn = await page.evaluate(() => {
  const b = document.getElementById('pause');
  return { text: b.textContent, pressed: b.getAttribute('aria-pressed') };
});
const afterResume = await frozen(page);
record(
  'rain.resume-button',
  resumedBtn.pressed === 'false' && /pause/i.test(resumedBtn.text) && !afterResume.still,
  `after second click "${resumedBtn.text}" aria-pressed=${resumedBtn.pressed}; animating again=${!afterResume.still}`
);

await page.screenshot({ path: `${ART}/desktop-landing.png`, animations: 'disabled' });
await page.screenshot({ path: `${ART}/desktop-landing-full.png`, fullPage: true, animations: 'disabled' });

/* ---------- 4: prefers-reduced-motion ---------- */
const rmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const rmPage = await rmCtx.newPage();
const rmErrors = [];
rmPage.on('pageerror', (e) => rmErrors.push(String(e).slice(0, 200)));
await rmPage.goto(`${BASE}/`, { waitUntil: 'load', timeout: 45000 });
await rmPage.waitForSelector('#pause', { state: 'visible', timeout: 15000 });
await rmPage.waitForTimeout(1200);
const rmState = await rmPage.evaluate(() => {
  const b = document.getElementById('pause');
  return {
    text: b.textContent,
    pressed: b.getAttribute('aria-pressed'),
    typeDone: document.querySelectorAll('.type:not(.done)').length === 0,
  };
});
const rmFrozen = await frozen(rmPage, 800);
record(
  'reduced-motion.rain-paused',
  rmState.pressed === 'true' && rmFrozen.still,
  `aria-pressed=${rmState.pressed} label="${rmState.text}" screenshots identical over 800ms=${rmFrozen.still}`
);
record('reduced-motion.typewriter-off', rmState.typeDone, `all .type headings resolved without typing: ${rmState.typeDone}`);
record('reduced-motion.no-crash', rmErrors.length === 0, `pageerrors=${JSON.stringify(rmErrors)}`);
await rmPage.screenshot({ path: `${ART}/reduced-motion.png`, animations: 'disabled' });
await rmCtx.close();

// live toggle on an already-loaded page (secondary finding)
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.waitForTimeout(900);
const liveToggle = await page.evaluate(() => {
  const b = document.getElementById('pause');
  return { text: b.textContent, pressed: b.getAttribute('aria-pressed') };
});
const liveFrozen = await frozen(page, 700);
note(
  'reduced-motion.live-toggle',
  `switching OS setting mid-session: aria-pressed=${liveToggle.pressed} ("${liveToggle.text}"), rain still animating=${!liveFrozen.still}`
);
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.waitForTimeout(200);

/* ---------- 5/6: routes ---------- */
const routes = [
  { hash: '#/new', label: 'New case', expect: /Open a new case/i },
  { hash: '#/cases', label: 'My cases', expect: /My cases/i },
  { hash: '#/sample', label: 'Offline sample', expect: /Scope settled|Readiness|Original request/i, lands: '#/review' },
  { hash: '#/privacy', label: 'Privacy', expect: /Privacy/ },
  { hash: '#/terms', label: 'Terms', expect: /Terms/ },
];
for (const r of routes) {
  const errsBefore = pageErrors.length + consoleErrors.length;
  await page.evaluate((h) => {
    window.location.hash = h;
  }, r.hash);
  const ok = await page
    .waitForFunction(
      (pat) => {
        const v = document.getElementById('view');
        return v && new RegExp(pat).test(v.textContent || '') && v.textContent.trim().length > 40;
      },
      r.expect.source,
      { timeout: 8000 }
    )
    .then(() => true)
    .catch(() => false);
  const state = await page.evaluate(() => ({
    hash: window.location.hash,
    appHidden: document.getElementById('app').hidden,
    landingHidden: document.querySelector('.page:not(#app)').hidden,
    viewLen: (document.getElementById('view').textContent || '').trim().length,
    h1: document.querySelector('#view h1')?.textContent?.trim() ?? '',
  }));
  const newErrs = pageErrors.length + consoleErrors.length - errsBefore;
  const pass = ok && !state.appHidden && state.landingHidden && state.viewLen > 40 && newErrs === 0;
  record(
    `route.${r.hash.replace('#/', '')}`,
    pass,
    `${r.label} -> hash=${state.hash} appVisible=${!state.appHidden} h1="${state.h1}" viewChars=${state.viewLen} newErrors=${newErrs}`
  );
  if (r.lands) {
    record(`route.sample-redirect`, state.hash === r.lands, `#/sample redirected to ${state.hash}`);
  }
}

// literal '#/top' from the test brief
await page.evaluate(() => {
  window.location.hash = '#/top';
});
await page.waitForTimeout(600);
const topHash = await page.evaluate(() => ({
  hash: window.location.hash,
  appHidden: document.getElementById('app').hidden,
  h1: document.querySelector('#app h1')?.textContent?.trim() ?? '',
  landingVisible: !document.querySelector('.page:not(#app)').hidden,
}));
note(
  'nav.hash-top',
  `#/top -> appVisible=${!topHash.appHidden} landingVisible=${topHash.landingVisible} h1="${topHash.h1}" (landing lives at / and #top; '#/top' is parsed as an app route)`
);

// unknown route / 404
const errsBefore404 = pageErrors.length + consoleErrors.length;
await page.evaluate(() => {
  window.location.hash = '#/this-does-not-exist';
});
await page.waitForTimeout(700);
const nf = await page.evaluate(() => {
  const v = document.getElementById('view');
  const links = [...v.querySelectorAll('a')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }));
  return {
    h1: v.querySelector('h1')?.textContent?.trim() ?? '',
    body: (v.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    links,
    appHidden: document.getElementById('app').hidden,
  };
});
const hasNew = nf.links.some((l) => l.href === '#/new');
const hasCases = nf.links.some((l) => l.href === '#/cases');
record(
  'route.404',
  /not found/i.test(nf.h1) && hasNew && hasCases && !nf.appHidden && pageErrors.length + consoleErrors.length === errsBefore404,
  `h1="${nf.h1}" links=${JSON.stringify(nf.links)}`
);
await page.screenshot({ path: `${ART}/desktop-404.png`, animations: 'disabled' });
await ctx.close();

/* ---------- 7: 360px viewport ---------- */
const mCtx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mPage = await mCtx.newPage();
const mErrors = [];
mPage.on('pageerror', (e) => mErrors.push(String(e).slice(0, 200)));

await mPage.goto(`${BASE}/`, { waitUntil: 'load', timeout: 45000 });
await mPage.waitForSelector('#pause', { state: 'visible', timeout: 15000 });
await settle(mPage);
const mOverflow = await overflow(mPage);
const mButtons = await primaryButtons(mPage);
const pauseDock = await mPage.evaluate(() => {
  const b = document.getElementById('pause');
  const r = b.getBoundingClientRect();
  return { text: b.textContent, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), inViewport: r.left >= -1 && r.right <= window.innerWidth + 1 };
});
record('mobile.pause-dock', pauseDock.inViewport && pauseDock.h >= 32, JSON.stringify(pauseDock));
const noHScroll = mOverflow.scrolledX === 0 && mOverflow.docScrollWidth <= mOverflow.docClientWidth + 1;
record(
  'mobile.landing-no-hscroll',
  noHScroll,
  `vw=${mOverflow.vw} scrollWidth=${mOverflow.docScrollWidth} clientWidth=${mOverflow.docClientWidth} bodyScrollWidth=${mOverflow.bodyScrollWidth} horizontalScrollX=${mOverflow.scrolledX} offenders=${mOverflow.offenderCount} ${JSON.stringify(mOverflow.offenders.slice(0, 5))}`
);
record(
  'mobile.landing-cta',
  mButtons.length > 0 && mButtons.every((b) => b.inViewport && b.h >= 32),
  `primary buttons: ${JSON.stringify(mButtons)}`
);
await mPage.screenshot({ path: `${ART}/mobile-360-landing.png`, animations: 'disabled' });
await mPage.screenshot({ path: `${ART}/mobile-360-landing-full.png`, fullPage: true, animations: 'disabled' });

// primary CTA must actually work with touch
const firstCta = mPage.locator('.hero .btn.go').first();
const ctaBox = await firstCta.boundingBox();
await firstCta.tap();
const ctaWorked = await mPage
  .waitForFunction(() => window.location.hash.startsWith('#/new') && (document.getElementById('view').textContent || '').length > 40, null, { timeout: 8000 })
  .then(() => true)
  .catch(() => false);
record('mobile.cta-usable', ctaWorked, `tapped hero CTA at ${JSON.stringify(ctaBox)} -> hash=${await mPage.evaluate(() => location.hash)}`);

for (const hash of ['#/new', '#/cases', '#/privacy', '#/terms', '#/this-does-not-exist']) {
  await mPage.evaluate((h) => {
    window.location.hash = h;
  }, hash);
  await mPage.waitForTimeout(600);
  const o = await overflow(mPage);
  const b = await primaryButtons(mPage);
  const ok = o.scrolledX === 0 && o.docScrollWidth <= o.docClientWidth + 1;
  record(
    `mobile.${hash.replace('#/', '')}-no-hscroll`,
    ok,
    `scrollWidth=${o.docScrollWidth} clientWidth=${o.docClientWidth} scrollX=${o.scrolledX} offenders=${o.offenderCount} ${JSON.stringify(o.offenders.slice(0, 4))}`
  );
  if (b.length) note(`mobile.${hash.replace('#/', '')}-cta`, JSON.stringify(b));
}

await mPage.evaluate(() => {
  window.location.hash = '#/new';
});
await mPage.waitForTimeout(500);
await mPage.screenshot({ path: `${ART}/mobile-360-new-case.png`, animations: 'disabled' });
await mPage.evaluate(() => {
  window.location.hash = '#/this-does-not-exist';
});
await mPage.waitForTimeout(500);
await mPage.screenshot({ path: `${ART}/mobile-360-404.png`, animations: 'disabled' });
record('mobile.no-crash', mErrors.length === 0, `pageerrors=${JSON.stringify(mErrors)}`);
await mCtx.close();

/* ---------- report ---------- */
summary.consoleErrors = consoleErrors;
summary.pageErrors = pageErrors;
summary.results = results;
fs.writeFileSync(`${ART}/audit.json`, JSON.stringify(summary, null, 2));

const fails = results.filter((r) => r.pass === false);
const passes = results.filter((r) => r.pass === true);
console.log(`\n=== ${passes.length} pass / ${fails.length} fail / ${results.filter((r) => r.pass === null).length} notes ===`);
if (fails.length) console.log('FAILED:', fails.map((f) => f.id).join(', '));
await browser.close();
process.exit(fails.length ? 1 : 0);
