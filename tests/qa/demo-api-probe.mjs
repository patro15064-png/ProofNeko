/**
 * Direct API probe: does the deployed worker honour demo bypass?
 * Non-demo must stay protected (403 without a Turnstile token).
 */
const BASE = process.env.BASE ?? 'https://proofneko.patro15064.workers.dev';

const TEXT =
  'Need a bakery website. Make it modern and pop, launch soon. Budget around 500. Actually skip login, keep login.';

async function post(path, body) {
  const started = Date.now();
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    /* non-json */
  }
  return {
    status: res.status,
    ms: Date.now() - started,
    engine: parsed?.engine ?? null,
    error: parsed?.error ?? null,
    points: Array.isArray(parsed?.points) ? parsed.points.length : null,
    raw: raw.slice(0, 160),
  };
}

const results = [];
results.push(['non-demo no token', await post('/api/analyze', { text: TEXT, type: 'website', turnstileToken: '' })]);
results.push(['demo:true no token', await post('/api/analyze', { text: TEXT, type: 'website', turnstileToken: '', demo: true })]);
results.push(['demo:false no token', await post('/api/analyze', { text: TEXT, type: 'website', turnstileToken: '', demo: false })]);
results.push(['demo:"1" string', await post('/api/analyze', { text: TEXT, type: 'website', turnstileToken: '', demo: '1' })]);

for (const [label, r] of results) {
  console.log(
    `${label.padEnd(22)} status=${r.status} engine=${r.engine} error=${r.error} points=${r.points} ${r.ms}ms`
  );
}

// replay endpoint + diff/reply must also stay protected
console.log('--- other endpoints (no token, no demo) ---');
for (const p of ['/api/reply', '/api/diff']) {
  const r = await post(p, { text: TEXT, points: [], baseText: TEXT, newText: TEXT, turnstileToken: '' });
  console.log(`${p.padEnd(22)} status=${r.status} error=${r.error}`);
}
