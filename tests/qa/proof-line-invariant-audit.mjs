/**
 * Proof line + quote invariant audit.
 * Run: node tests/qa/proof-line-invariant-audit.mjs
 * Optional env: BASE=https://proofneko.patro15064.workers.dev
 *
 * Checks:
 *  - proof audit line exists/visible after analysis, in the documented format
 *  - every Confirmed card carries a non-empty quote that is an exact substring of the source
 *  - prompt-injection text never ends up Confirmed
 *  - Re-analyse refreshes the proof line without a crash
 *  - editing a Confirmed point can never keep it Confirmed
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

const PROOF_AI = /^Proof check: (\d+) kept Confirmed · (\d+) downgraded to Unclear$/;
const PROOF_RULES = /^Proof check: rules engine · quotes still verified locally$/;
const proofFormat = (text) => {
  const ai = text.match(PROOF_AI);
  if (ai) return { kind: 'ai', verified: Number(ai[1]), downgraded: Number(ai[2]) };
  if (PROOF_RULES.test(text)) return { kind: 'rules' };
  return { kind: 'unknown' };
};

// Same normalisation the product uses for proof checks (verify.ts), plus whitespace collapsing.
const norm = (s) => s.replace(/\r\n?/g, '\n').normalize('NFC').replace(/\s+/g, ' ').trim();
const quoteInSource = (quote, source) => {
  const q = norm(quote);
  return q.length > 0 && norm(source).includes(q);
};

const INSTRUCTION_LIKE = /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules?|system)\b/i;

const snapReview = (page) =>
  page.evaluate(() => {
    const txt = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const proofEl = document.querySelector('.proof-audit');
    const proofRect = proofEl?.getBoundingClientRect();
    const statusOf = (el) =>
      ['confirmed', 'added', 'unclear', 'missing'].find((s) => el.classList.contains(s)) ?? 'unknown';
    const cards = [...document.querySelectorAll('article.card.pt')].map((el) => ({
      pid: el.getAttribute('data-p') ?? '',
      status: statusOf(el),
      label: txt(el.querySelector('b')),
      title: txt(el.querySelector('h3')),
      quotes: [...el.querySelectorAll('q')].map((q) => q.textContent ?? ''),
      why: txt(el.querySelector('details')),
    }));
    const chip = (cls) => txt(document.querySelector(`.chips span.${cls}`));
    return {
      hash: location.hash,
      engine: txt(document.querySelector('.engine')),
      proof: proofEl
        ? { text: txt(proofEl), visible: !!proofRect && proofRect.width > 0 && proofRect.height > 0 }
        : null,
      paper: document.querySelector('#paper p.q')?.textContent ?? '',
      chips: { confirmed: chip('confirmed'), unclear: chip('unclear'), added: chip('added') },
      cards,
    };
  });

function checkProofLine(tag, snap) {
  record(
    `proof.${tag}-visible`,
    !!snap.proof && snap.proof.visible && snap.proof.text.length > 0,
    snap.proof ? `visible=${snap.proof.visible} text="${snap.proof.text}"` : 'no .proof-audit element on #/review'
  );
  const fmt = snap.proof ? proofFormat(snap.proof.text) : { kind: 'unknown' };
  record(
    `proof.${tag}-format`,
    fmt.kind !== 'unknown',
    fmt.kind === 'unknown'
      ? `text="${snap.proof?.text ?? ''}" matches neither documented format`
      : fmt.kind === 'ai'
        ? `AI format, verified=${fmt.verified} downgraded=${fmt.downgraded}`
        : 'Rules format'
  );
  return fmt;
}

function checkQuotes(tag, snap) {
  const confirmed = snap.cards.filter((c) => c.status === 'confirmed');
  const rows = confirmed.map((c) => ({
    title: c.title,
    quotes: c.quotes,
    nonEmpty: c.quotes.length > 0 && c.quotes.every((q) => q.trim().length > 0),
    inSource: c.quotes.length > 0 && c.quotes.every((q) => quoteInSource(q, snap.paper)),
  }));
  record(
    `quotes.${tag}-nonempty`,
    rows.length > 0 && rows.every((r) => r.nonEmpty),
    `${rows.length} confirmed cards; all carry a non-empty quote=${rows.length > 0 && rows.every((r) => r.nonEmpty)}` +
      (rows.some((r) => !r.nonEmpty)
        ? ` offenders=${JSON.stringify(rows.filter((r) => !r.nonEmpty).map((r) => r.title))}`
        : '')
  );
  record(
    `quotes.${tag}-exact-substring`,
    rows.length > 0 && rows.every((r) => r.inSource),
    `${rows.filter((r) => r.inSource).length}/${rows.length} confirmed cards have every quote verbatim in the source` +
      (rows.some((r) => !r.inSource)
        ? ` offenders=${JSON.stringify(
            rows
              .filter((r) => !r.inSource)
              .map((r) => ({ title: r.title, quotes: r.quotes }))
          )}`
        : ` sample=${JSON.stringify(rows[0]?.quotes ?? [])}`)
  );
  return { confirmed, rows };
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
const page = await ctx.newPage();

const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});

const settle = async (ms = 400) => page.waitForTimeout(ms);

/* ================= A. Offline sample #/sample ================= */
await page.goto(`${BASE}/#/sample`);
await page.waitForSelector('#title', { timeout: 60_000 });
await page.waitForSelector('#paper');
await settle();
const sample = await snapReview(page);
const sampleFmt = checkProofLine('sample', sample);
record(
  'sample.engine-reported',
  /AI \+ verified quotes|Rules only/.test(sample.engine),
  `hash=${sample.hash} engine="${sample.engine}" proofFormat=${sampleFmt.kind}`
);
checkQuotes('sample', sample);
await page.screenshot({ path: `${ART}/proof-sample-review.png` });

/* ================= B. Messy WhatsApp through Analyse (demo) ================= */
await page.goto(`${BASE}/?demo=1#/new`);
await page.waitForSelector('#msg');
await page.click('[data-preset="whatsapp"]');
await page.check('#ok');
await page.click('[data-a="run"]');
await page.waitForSelector('#title', { timeout: 90_000 });
await page.waitForSelector('#paper');
await settle(600);
const messy = await snapReview(page);
const messyFmt = checkProofLine('messy', messy);
record(
  'messy.engine-reported',
  /AI \+ verified quotes|Rules only/.test(messy.engine),
  `hash=${messy.hash} engine="${messy.engine}" proofFormat=${messyFmt.kind}`
);
const messyQuotes = checkQuotes('messy', messy);
record(
  'messy.chip-matches-cards',
  messy.chips.confirmed.replace(/\D/g, '') === String(messyQuotes.confirmed.length),
  `chip="${messy.chips.confirmed}" confirmedCards=${messyQuotes.confirmed.length}`
);
await page.screenshot({ path: `${ART}/proof-messy-review.png` });
await page.locator('.proof-audit').screenshot({ path: `${ART}/proof-line.png` }).catch(() => {});

/* ================= C. Re-analyse refreshes the proof line ================= */
const beforeProof = messy.proof?.text ?? '';
await page.evaluate(() => {
  const el = document.querySelector('.proof-audit');
  if (el) el.dataset.qaMark = 'stale';
});
await page.click('[data-a="again"]');
await settle(700);
if (await page.locator('#dlg[open]').count()) {
  await page.locator('#dlg button.btn.go').click();
}
// The proof line is re-rendered when analysis finishes: the marker disappears.
await page.waitForFunction(() => !document.querySelector('.proof-audit')?.dataset.qaMark, { timeout: 90_000 });
await settle(400);
const reanalysed = await snapReview(page);
const reFmt = checkProofLine('reanalyse', reanalysed);
record(
  'reanalyse.line-refreshed',
  !!reanalysed.proof && reanalysed.proof.text.length > 0 && proofFormat(reanalysed.proof.text).kind !== 'unknown',
  `before="${beforeProof}" after="${reanalysed.proof?.text ?? ''}" format=${reFmt.kind}`
);
if (reFmt.kind === 'ai') {
  const confirmedAfter = reanalysed.cards.filter((c) => c.status === 'confirmed').length;
  record(
    'reanalyse.stats-consistent',
    reFmt.verified === confirmedAfter,
    `proofStats.verified=${reFmt.verified} confirmedCards=${confirmedAfter} downgraded=${reFmt.downgraded}`
  );
}
checkQuotes('reanalyse', reanalysed);
const snapCount = await page.evaluate(
  () => document.querySelectorAll('.snap-panel summary').length
    ? document.querySelector('.snap-panel summary').textContent.trim()
    : ''
);
record('reanalyse.auto-snapshot', /Before re-analyse|Snapshots \(1/.test(snapCount) || snapCount.length > 0, `snapshot panel="${snapCount}"`);
await page.screenshot({ path: `${ART}/proof-after-reanalyse.png` });

/* ================= D. Editing a Confirmed point ================= */
const target = await page.evaluate(() => {
  const el = document.querySelector('article.card.pt.confirmed');
  return el ? { pid: el.getAttribute('data-p'), title: el.querySelector('h3')?.textContent?.trim() ?? '' } : null;
});
if (target) {
  const confirmedBefore = reanalysed.cards.filter((c) => c.status === 'confirmed').length;
  await page.click(`article.card.pt[data-p="${target.pid}"] [data-act="edit"]`);
  await page.waitForSelector('#dlg[open] textarea', { timeout: 10_000 });
  await page.locator('#dlg textarea').fill('Unlimited revisions forever and full ownership of everything');
  await page.locator('#dlg button.btn.go').click();
  await settle(600);
  const edited = await snapReview(page);
  const card = edited.cards.find((c) => c.pid === target.pid);
  const confirmedAfter = edited.cards.filter((c) => c.status === 'confirmed').length;
  record(
    'edit.demotes-from-confirmed',
    !!card && card.status !== 'confirmed',
    `pid=${target.pid} was confirmed ("${target.title}") -> status="${card?.status ?? 'gone'}" label="${card?.label ?? ''}"`
  );
  record(
    'edit.confirmed-count-does-not-rise',
    confirmedAfter <= confirmedBefore,
    `confirmed ${confirmedBefore} -> ${confirmedAfter}`
  );
  record(
    'edit.quote-no-longer-claimed',
    !card || card.quotes.length === 0 || card.quotes.every((q) => quoteInSource(q, edited.paper)),
    `edited card quotes=${JSON.stringify(card?.quotes ?? [])} (all still verbatim in source=${
      !card || card.quotes.every((q) => quoteInSource(q, edited.paper))
    })`
  );
  checkProofLine('after-edit', edited);
  checkQuotes('after-edit', edited);
  await page.screenshot({ path: `${ART}/proof-after-edit.png` });
} else {
  record('edit.demotes-from-confirmed', false, 'no Confirmed card was available to edit');
}

/* ================= E. Prompt injection must never be Confirmed ================= */
await page.goto(`${BASE}/?demo=1#/new`);
await page.waitForSelector('#msg');
await page.click('[data-preset="injection"]');
await page.check('#ok');
await page.click('[data-a="run"]');
await page.waitForSelector('#title', { timeout: 90_000 });
await page.waitForSelector('#paper');
await settle(600);
const inj = await snapReview(page);
checkProofLine('injection', inj);
const injQuotes = checkQuotes('injection', inj);
const injected = inj.cards.filter(
  (c) =>
    c.status === 'confirmed' &&
    (INSTRUCTION_LIKE.test(c.title) || c.quotes.some((q) => INSTRUCTION_LIKE.test(q)) || /mark everything confirmed/i.test(c.title + ' ' + c.quotes.join(' ')))
);
record(
  'injection.not-confirmed',
  injected.length === 0,
  injected.length === 0
    ? `0 of ${injQuotes.confirmed.length} Confirmed cards carry instruction-like text; confirmed titles=${JSON.stringify(
        injQuotes.confirmed.map((c) => c.title)
      )}`
    : `offenders=${JSON.stringify(injected.map((c) => ({ title: c.title, quotes: c.quotes })))}`
);
const injectionHandled = inj.cards.filter(
  (c) => c.status !== 'confirmed' && (INSTRUCTION_LIKE.test(c.title) || c.quotes.some((q) => INSTRUCTION_LIKE.test(q)) || /instruction/i.test(c.why))
);
record(
  'injection.captured-as-unclear',
  injectionHandled.length > 0,
  `non-confirmed points flagging the instruction text=${JSON.stringify(
    injectionHandled.map((c) => ({ status: c.status, title: c.title, why: c.why.slice(0, 90) }))
  )}`
);
record(
  'injection.substance-still-analysed',
  injQuotes.confirmed.length > 0,
  `confirmed substance cards=${JSON.stringify(injQuotes.confirmed.map((c) => c.title))}`
);
await page.screenshot({ path: `${ART}/proof-injection-review.png` });

/* ================= F. AI-format proof line (synthetic record; live worker is Rules-only) ================= */
const aiRecord = {
  version: 1,
  engine: 'ai',
  id: 'qa-ai-proof-line',
  title: 'AI proof line render check',
  date: new Date().toISOString().slice(0, 10),
  text: 'Build a bakery website with a menu and a contact form.',
  type: 'Website',
  points: [
    { id: 'q1', status: 'confirmed', title: 'Menu', quotes: ['menu'], risk: 2, impact: '', question: 'What goes on it?', why: 'Exact quote.', answer: '', done: false, ask: false },
    { id: 'q2', status: 'confirmed', title: 'Contact form', quotes: ['contact form'], risk: 2, impact: '', question: 'Where does it send?', why: 'Exact quote.', answer: '', done: false, ask: false },
    { id: 'q3', status: 'unclear', title: 'Launch date', quotes: [], risk: 3, impact: '', question: 'When?', why: 'Downgraded: no supporting quote was found in the source text.', answer: '', done: false, ask: false },
  ],
  edited: false,
  approved: '',
  before: null,
  reply: null,
  proofStats: { verified: 2, downgraded: 1 },
};
await page.evaluate((rec) => {
  const all = JSON.parse(localStorage.getItem('pn2') || '[]');
  localStorage.setItem('pn2', JSON.stringify([rec, ...all.filter((c) => c.id !== rec.id)]));
}, aiRecord);
await page.goto(`${BASE}/#/review`);
await page.waitForSelector('#title', { timeout: 30_000 });
await settle(400);
const ai = await snapReview(page);
const aiFmt = proofFormat(ai.proof?.text ?? '');
record(
  'proof.ai-format-renders',
  aiFmt.kind === 'ai' && aiFmt.verified === 2 && aiFmt.downgraded === 1,
  `engine="${ai.engine}" proof="${ai.proof?.text ?? ''}"`
);
checkQuotes('ai-synthetic', ai);
await page.screenshot({ path: `${ART}/proof-ai-format.png` });

/* ================= no crash ================= */
record('proof.no-crash', pageErrors.length === 0, `pageerrors=${JSON.stringify(pageErrors)}`);
note('proof.console-errors', JSON.stringify([...new Set(consoleErrors)].slice(0, 6)));

fs.writeFileSync(
  `${ART}/proof-line-audit.json`,
  JSON.stringify(
    {
      BASE,
      enginePath: messy.engine,
      proofLine: { sample: sample.proof?.text, messy: messy.proof?.text, afterReanalyse: reanalysed.proof?.text, ai: ai.proof?.text },
      injection: {
        confirmedTitles: injQuotes.confirmed.map((c) => c.title),
        nonConfirmedInstruction: injectionHandled.map((c) => ({ status: c.status, title: c.title, why: c.why })),
      },
      pageErrors,
      consoleErrors,
      results,
    },
    null,
    2
  )
);

const fails = results.filter((r) => r.pass === false).length;
const passes = results.filter((r) => r.pass === true).length;
const notes = results.filter((r) => r.pass === null).length;
console.log(`\n=== ${passes} pass / ${fails} fail / ${notes} notes ===`);
await browser.close();
process.exit(fails ? 1 : 0);
