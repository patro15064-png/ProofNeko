/**
 * Smart titles + thread-aware intake audit.
 * Run: node tests/qa/titles-thread-audit.mjs
 * Optional env: BASE=https://proofneko.patro15064.workers.dev
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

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

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
const page = await ctx.newPage();

const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});

const PRESET_LINES = [
  '[10:02 am] Client: Hi',
  '[10:03 am] Client: Need a modern website soon for our bakery',
  '[10:04 am] Client: Include menu, contact form, and maybe online ordering if possible',
  '[10:05 am] Client: Make it pop! Thanks',
];

/* ---------- 1-2. demo mode, preset, analyse ---------- */
await page.goto(`${BASE}/?demo=1#/new`);
await page.waitForSelector('#msg');
await page.getByRole('button', { name: 'Messy WhatsApp' }).click();
const presetText = await page.inputValue('#msg');
record(
  'intake.preset-loaded',
  presetText.includes('[10:02 am] Client: Hi') && presetText.includes('bakery'),
  `preset ${presetText.length} chars, starts="${presetText.split('\n')[0]}"`
);
const demoBadge = await page.locator('.demo-note').count();
record('intake.demo-mode', demoBadge > 0, `demo note shown=${demoBadge > 0}`);

await page.check('#ok');
await page.getByRole('button', { name: 'Analyse request' }).click();
await page.waitForSelector('#title', { timeout: 60_000 });
await page.waitForSelector('#paper');
const hash = await page.evaluate(() => location.hash);
const engine = await page.evaluate(() => document.querySelector('.engine')?.textContent?.trim() ?? '');

/* ---------- 3-4. title quality ---------- */
const title = await page.inputValue('#title');
record('title.not-greeting', !/^\s*(hi|hello|hey|thanks|thank you)\s*[.!]*$/i.test(title), `title="${title}"`);
record(
  'title.not-timestamp-speaker-hi',
  !/^\[?[^\]\s]*\s*(?:am|pm)?\]?\s*client\s*:\s*hi\b/i.test(title) && !/client:\s*hi/i.test(title),
  `title="${title}"`
);
const TITLE_SUBSTANCE = /(bakery|website|site|menu|contact|ordering|web)/i;
const fallback = /^[A-Za-z /]+ brief$/i.test(title);
record(
  'title.substantive',
  TITLE_SUBSTANCE.test(title) || fallback,
  `title="${title}" substantive=${TITLE_SUBSTANCE.test(title)} fallback=${fallback}`
);
record('title.length', title.length > 0 && title.length <= 200, `len=${title.length}`);

/* ---------- 5. editable ---------- */
await page.fill('#title', 'Bakery Website Brief');
await page.evaluate(() => document.getElementById('title').blur());
await page.waitForTimeout(300);
await page.reload();
await page.waitForSelector('#title');
const afterEdit = await page.inputValue('#title');
record('title.editable-persists', afterEdit === 'Bakery Website Brief', `after reload="${afterEdit}"`);
// restore the derived title so later checks/screenshots show the product's own output
await page.fill('#title', title);
await page.evaluate(() => document.getElementById('title').blur());
await page.waitForTimeout(300);

/* ---------- 6. full source paper ---------- */
const paperText = await page.locator('#paper p.q').textContent();
const paperLines = PRESET_LINES.map((l) => ({ line: l, present: paperText.includes(l) }));
record(
  'source.full-thread',
  paperLines.every((x) => x.present),
  `all 4 original lines present=${paperLines.every((x) => x.present)} paper=${paperText.length} chars missing=${JSON.stringify(
    paperLines.filter((x) => !x.present).map((x) => x.line)
  )}`
);
record(
  'source.keeps-greetings',
  /Client:\s*Hi\b/i.test(paperText) && /Thanks/.test(paperText),
  `greeting line present=${/Client:\s*Hi\b/i.test(paperText)}, Thanks present=${/Thanks/.test(paperText)}`
);
const paperFirstLine = paperText.trim().split('\n')[0].trim();
record('source.not-stripped-to-client-only', paperText.includes('[10:02 am]'), `first rendered line="${paperFirstLine}"`);

/* ---------- 7-8. Confirmed substance + quote verification ---------- */
const confirmed = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('article.card.pt.confirmed')];
  return cards.map((el) => ({
    title: el.querySelector('h3')?.textContent?.trim() ?? '',
    quotes: [...el.querySelectorAll('q')].map((q) => q.textContent ?? ''),
  }));
});
record('brief.has-confirmed', confirmed.length > 0, `confirmed cards=${confirmed.length}`);
const SUBSTANCE = /(bakery|website|menu|contact|ordering|online|web|site)/i;
const substantiveCards = confirmed.filter((c) => SUBSTANCE.test(c.title));
record(
  'brief.substance-emphasised',
  substantiveCards.length > 0,
  `${substantiveCards.length}/${confirmed.length} confirmed cards mention client substance: ${JSON.stringify(
    confirmed.map((c) => c.title)
  )}`
);
const greetingOnly = confirmed.filter((c) => /^\s*(hi|hello|hey|thanks|thank you|ok|okay)\s*[.!]*$/i.test(c.title));
record('brief.not-greeting-only', greetingOnly.length === 0, `greeting-only confirmed=${greetingOnly.length}`);

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const allQuotes = confirmed.flatMap((c) => c.quotes.map((q) => ({ title: c.title, quote: q })));
const quoteChecks = allQuotes.map((q) => ({
  ...q,
  inSource: norm(paperText).includes(norm(q.quote)),
}));
record(
  'quotes.exact-substring',
  quoteChecks.length > 0 && quoteChecks.every((q) => q.inSource),
  `${quoteChecks.filter((q) => q.inSource).length}/${quoteChecks.length} confirmed quotes found verbatim in the full source; sample=${
    quoteChecks[0] ? `"${quoteChecks[0].quote}" -> ${quoteChecks[0].inSource}` : 'none'
  }`
);
if (quoteChecks.length === 0) {
  note('quotes.none', 'no confirmed card carried a quote');
}

/* ---------- no crash ---------- */
record('titles.no-crash', pageErrors.length === 0, `pageerrors=${JSON.stringify(pageErrors)}`);
note('titles.console-errors', JSON.stringify(consoleErrors.slice(0, 6)));
note('titles.engine', `hash=${hash} engine="${engine}" title="${title}"`);

/* ---------- screenshots ---------- */
await page.screenshot({ path: `${ART}/titles-review-desktop.png`, fullPage: false });
await page.locator('#paper').screenshot({ path: `${ART}/titles-source-paper.png` }).catch(() => {});
const mobile = await ctx.newPage();
await mobile.setViewportSize({ width: 360, height: 780 });
await mobile.goto(page.url());
await mobile.waitForSelector('#title');
await mobile.screenshot({ path: `${ART}/titles-review-360.png`, fullPage: false });

fs.writeFileSync(
  `${ART}/titles-audit.json`,
  JSON.stringify({ BASE, title, hash, engine, confirmed, quoteChecks, pageErrors, consoleErrors, results }, null, 2)
);

const fails = results.filter((r) => r.pass === false).length;
const passes = results.filter((r) => r.pass === true).length;
const notes = results.filter((r) => r.pass === null).length;
console.log(`\n=== ${passes} pass / ${fails} fail / ${notes} notes ===`);
await browser.close();
process.exit(fails ? 1 : 0);
