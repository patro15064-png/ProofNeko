/**
 * ProofNeko QA: demo mode vs production Turnstile.
 *
 * Non-demo must stay protected (403 without a human token) and, when verification
 * fails, Review must show a PERSISTENT dismissible "AI locked" banner.
 * Demo must complete analysis without a human check.
 *
 * Run: node tests/qa/demo-turnstile-audit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE ?? 'https://proofneko.patro15064.workers.dev';
const ART = path.join('tests', 'qa', 'artifacts');
fs.mkdirSync(ART, { recursive: true });

const results = [];
const notes = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
};
const note = (name, detail) => {
  notes.push({ name, detail });
  console.log(`NOTE  ${name}  ${detail}`);
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const pageErrors = [];
const consoleErrors = [];
const requests = [];
const apiResponses = [];
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});
page.on('request', (r) => requests.push(r.url()));
page.on('response', (r) => {
  if (/\/api\//.test(r.url())) apiResponses.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
});

const turnstileReqs = (from = 0) => requests.slice(from).filter((u) => /challenges\.cloudflare\.com/.test(u));

async function loadPresetAndRun() {
  await page.click('[data-preset="whatsapp"]');
  const filled = await page.inputValue('#msg');
  await page.check('#ok');
  const mark = requests.length;
  const respMark = apiResponses.length;
  await page.click('[data-a="run"]');
  await page.waitForFunction(() => window.location.hash === '#/review', null, { timeout: 45000 });
  await page.waitForTimeout(400);
  return { filled, mark, respMark };
}

const review = () =>
  page.evaluate(() => {
    const banner = document.querySelector('.ai-lock-banner');
    const toastEl = document.getElementById('toast');
    return {
      banner: Boolean(banner),
      bannerText: banner ? banner.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
      bannerRole: banner ? banner.getAttribute('role') : null,
      bannerHasWidget: banner ? Boolean(banner.querySelector('#turnstile-box')) : false,
      hasRetry: Boolean(document.querySelector('[data-a="retry-verify"]')),
      hasDismiss: Boolean(document.querySelector('[data-a="dismiss-ai-lock"]')),
      toast: toastEl && toastEl.classList.contains('show') ? toastEl.textContent.trim() : '',
      engineLine: document.querySelector('.proof-audit')?.textContent?.trim() ?? '',
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
      chars: document.querySelector('#view')?.textContent?.length ?? 0,
    };
  });

/* ---------------- 1-3. production / non-demo ---------------- */
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/#/new`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#msg', { timeout: 20000 });

const intakeState = await page.evaluate(() => ({
  demoNote: Boolean(document.querySelector('.demo-note')),
  widgetBox: Boolean(document.getElementById('turnstile-box')),
  demoStorage: localStorage.getItem('pn_demo'),
}));
record(
  'prod.no-demo-marker',
  !intakeState.demoNote && intakeState.widgetBox && intakeState.demoStorage === null,
  `demo-note=${intakeState.demoNote} turnstile-box=${intakeState.widgetBox} pn_demo=${intakeState.demoStorage}`
);

const mark0 = requests.length;
await page.waitForTimeout(3500);
const tsReqs = turnstileReqs(mark0);
const widgetFrames = await page.evaluate(() => document.querySelectorAll('#turnstile-box iframe').length);
record(
  'prod.turnstile-present',
  tsReqs.length > 0 || widgetFrames > 0,
  `turnstile script/network=${tsReqs.length} widget-iframes=${widgetFrames}`
);

const run1 = await loadPresetAndRun();
const r1 = await review();
const api1 = apiResponses.slice(run1.respMark);
record(
  'prod.analyse-falls-back-to-rules',
  r1.h1.length > 0 && /rules engine/i.test(r1.engineLine) && api1.some((x) => x.startsWith('403')),
  `presetChars=${run1.filled.length} api=${JSON.stringify(api1)} engine="${r1.engineLine}" h1="${r1.h1}"`
);
record(
  'prod.ai-lock-banner-persistent-element',
  r1.banner && r1.bannerRole === 'alert' && /AI locked/i.test(r1.bannerText) && r1.hasRetry && r1.hasDismiss && r1.bannerHasWidget,
  `banner=${r1.banner} role=${r1.bannerRole} widget=${r1.bannerHasWidget} retry=${r1.hasRetry} dismiss=${r1.hasDismiss} text="${r1.bannerText.slice(0, 90)}"`
);
note('prod.toast', `toast="${r1.toast}"`);

// persistence across re-render (tab switch) and reload
await page.click('[data-tab="Checklist"]');
await page.waitForTimeout(250);
const afterTab = await page.evaluate(() => Boolean(document.querySelector('.ai-lock-banner')));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
const afterReload = await page.evaluate(() => ({
  banner: Boolean(document.querySelector('.ai-lock-banner')),
  hash: window.location.hash,
}));
record(
  'prod.banner-survives-rerender-and-reload',
  afterTab && afterReload.banner,
  `afterTabSwitch=${afterTab} afterReload=${afterReload.banner} hash=${afterReload.hash}`
);
await page.screenshot({ path: `${ART}/demo-prod-ai-locked-banner.png`, animations: 'disabled' });

// dismissible
await page.click('[data-a="dismiss-ai-lock"]');
await page.waitForTimeout(300);
const afterDismiss = await page.evaluate(() => Boolean(document.querySelector('.ai-lock-banner')));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
const dismissedAfterReload = await page.evaluate(() => Boolean(document.querySelector('.ai-lock-banner')));
record(
  'prod.banner-dismissible',
  !afterDismiss && !dismissedAfterReload,
  `afterDismiss=${afterDismiss} afterReloadStillGone=${!dismissedAfterReload}`
);

/* ---------------- 4-6. demo via ?demo=1 ---------------- */
const markDemo = requests.length;
await page.goto(`${BASE}/?demo=1#/new`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#msg', { timeout: 20000 });
const demoState = await page.evaluate(() => ({
  demoNote: document.querySelector('.demo-note')?.textContent?.trim() ?? '',
  widgetBox: Boolean(document.getElementById('turnstile-box')),
  demoStorage: localStorage.getItem('pn_demo'),
}));
record(
  'demo.query-param-enables',
  Boolean(demoState.demoNote) && !demoState.widgetBox && demoState.demoStorage === '1',
  `note="${demoState.demoNote}" turnstile-box=${demoState.widgetBox} pn_demo=${demoState.demoStorage}`
);
await page.waitForTimeout(2000);
record(
  'demo.no-turnstile-widget-load',
  turnstileReqs(markDemo).length === 0,
  `turnstile requests after enabling demo=${turnstileReqs(markDemo).length}`
);

const run2 = await loadPresetAndRun();
const r2 = await review();
const api2 = apiResponses.slice(run2.respMark);
record(
  'demo.analyse-completes',
  r2.h1.length > 0 && r2.chars > 500,
  `hash=#/review h1="${r2.h1}" chars=${r2.chars} api=${JSON.stringify(api2)}`
);
record(
  'demo.no-ai-lock-banner',
  !r2.banner,
  `banner=${r2.banner} (demo deliberately does not show the AI-locked banner)`
);
note('demo.toast', `toast="${r2.toast}" engine="${r2.engineLine}"`);
const demoBody = await page.evaluate(() => {
  try {
    const all = JSON.parse(localStorage.getItem('pn2') ?? '[]');
    const latest = Array.isArray(all) ? all[all.length - 1] : null;
    return latest ? `latest case aiLocked=${Boolean(latest.aiLocked)} engine=${latest.engine}` : 'no cases';
  } catch {
    return 'unreadable pn2';
  }
});
note('demo.stored-case', demoBody);
await page.screenshot({ path: `${ART}/demo-mode-review.png`, animations: 'disabled' });

/* ---------------- 4b. demo via localStorage only ---------------- */
await page.goto(`${BASE}/#/new`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#msg', { timeout: 20000 });
const storedDemo = await page.evaluate(() => ({
  demoNote: Boolean(document.querySelector('.demo-note')),
  widgetBox: Boolean(document.getElementById('turnstile-box')),
  pn: localStorage.getItem('pn_demo'),
}));
record(
  'demo.localstorage-enables',
  storedDemo.demoNote && !storedDemo.widgetBox && storedDemo.pn === '1',
  `demo-note=${storedDemo.demoNote} turnstile-box=${storedDemo.widgetBox} pn_demo=${storedDemo.pn}`
);

/* ---------------- 7. privacy copy ---------------- */
await page.goto(`${BASE}/#/privacy`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#view h1', { timeout: 15000 });
const privacy = await page.evaluate(() => document.querySelector('#view')?.textContent ?? '');
record(
  'privacy.mentions-demo',
  /Demo mode/i.test(privacy) && /skip bot checks/i.test(privacy),
  `contains demo sentence=${/Demo mode[^.]*skip bot checks/i.test(privacy.replace(/\s+/g, ' '))}`
);
await page.screenshot({ path: `${ART}/demo-privacy.png`, animations: 'disabled' });

/* ---------------- no crash ---------------- */
record('demo.no-crash', pageErrors.length === 0, `pageerrors=${JSON.stringify(pageErrors)}`);
note('console-errors', JSON.stringify(consoleErrors.slice(0, 8)));
note('api-responses', JSON.stringify(apiResponses));

const pass = results.filter((r) => r.ok).length;
const fail = results.filter((r) => !r.ok).length;
console.log(`\n=== ${pass} pass / ${fail} fail / ${notes.length} notes ===`);
fs.writeFileSync(
  `${ART}/demo-turnstile-audit.json`,
  JSON.stringify({ BASE, results, notes, pageErrors, consoleErrors, apiResponses }, null, 2)
);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
