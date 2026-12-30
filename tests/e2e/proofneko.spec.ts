import { expect, test } from '@playwright/test';

function makeMinimalPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream = escaped ? `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET` : '';
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeMinimalDocx(text: string): Buffer {
  const escXml = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const files: Array<{ name: string; data: Buffer }> = [
    {
      name: '[Content_Types].xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>',
        'utf8'
      ),
    },
    {
      name: '_rels/.rels',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>',
        'utf8'
      ),
    },
    {
      name: 'word/document.xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
          `<w:body><w:p><w:r><w:t>${escXml}</w:t></w:r></w:p></w:body></w:document>`,
        'utf8'
      ),
    },
  ];

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0, 6);
    localHdr.writeUInt16LE(0, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(f.data.length, 18);
    localHdr.writeUInt32LE(f.data.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);
    localParts.push(localHdr, nameBuf, f.data);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0, 8);
    centralHdr.writeUInt16LE(0, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(f.data.length, 20);
    centralHdr.writeUInt32LE(f.data.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);
    centralParts.push(centralHdr, nameBuf);

    offset += localHdr.length + nameBuf.length + f.data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

test.describe('ProofNeko E2E — Phases 1 to 4', () => {
  test('landing page, routes, 360px overflow, pause button & touch targets', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**/api/health', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, turnstileSiteKey: '' }),
      })
    );
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // No horizontal overflow on landing at 360px
    const landOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(landOverflow).toBeLessThanOrEqual(0);

    // Pause button is static (non-overlapping) at 360px and >= 44px tall
    const pauseMetrics = await page.locator('#pause').evaluate((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { position: cs.position, h: r.height, w: r.width };
    });
    expect(pauseMetrics.position).toBe('static');
    expect(pauseMetrics.h).toBeGreaterThanOrEqual(44);
    expect(pauseMetrics.w).toBeGreaterThanOrEqual(44);

    // Local word scan works strictly locally with no /api call
    let apiCalls = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/')) apiCalls++;
    });
    await page.locator('#run').click();
    await expect(page.locator('#out mark').first()).toBeVisible();
    expect(apiCalls).toBe(0);

    // Check #/new at 360px (Bug 1 fix: upload label wraps, zero sideways scroll)
    await page.goto('/#/new');
    const newOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(newOverflow).toBeLessThanOrEqual(0);

    // Verify all visible buttons in #view are >= 44px tall (Bug 9)
    const smallButtons = await page.locator('#view button:visible, #view label.btn:visible').evaluateAll((els) =>
      els
        .map((el) => ({ text: el.textContent?.trim(), h: Math.round(el.getBoundingClientRect().height) }))
        .filter((x) => x.h < 44)
    );
    expect(smallButtons).toEqual([]);

    // Check footer social icons tap target >= 44px
    await page.goto('/#top');
    const smallSocial = await page.locator('.footer-social').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length
    );
    expect(smallSocial).toBe(0);

    // Check privacy, terms, unknown route
    for (const hash of ['#/privacy', '#/terms', '#/cases', '#/does-not-exist']) {
      await page.goto('/' + hash);
      const ov = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(ov, `overflow on ${hash}`).toBeLessThanOrEqual(0);
    }
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ISO date is NOT masked as phone, email & phone ARE masked (Bug 2)', async ({ page }) => {
    await page.goto('/#/new');
    await page.fill('#msg', 'Launch website by 2026-12-28 please.');
    await expect(page.locator('#mail')).toBeHidden();

    await page.fill('#msg', 'Launch website by 2026-12-28. Call +91 98765 43210 or email alex@example.com');
    await expect(page.locator('#mail')).toBeVisible();
    await page.getByRole('button', { name: 'Mask it' }).click();
    const masked = await page.locator('#msg').inputValue();
    expect(masked).toContain('2026-12-28');
    expect(masked).toContain('[phone]');
    expect(masked).toContain('[email]');
    expect(masked).not.toContain('alex@example.com');
    expect(masked).not.toContain('98765');
  });

  test('sample case opens offline with no AI call (F4) and separate Confirmed/Added chips (Bug 4)', async ({ page }) => {
    let apiCalls = 0;
    await page.route('**/api/**', (route) => {
      apiCalls++;
      return route.abort();
    });

    await page.goto('/#/sample');
    await expect(page.locator('#title')).toBeVisible();
    expect(apiCalls).toBe(0);
    await expect(page.locator('.chips .confirmed')).toContainText('confirmed');
    await expect(page.locator('.chips .added')).toContainText('added');
    await expect(page.locator('.chips .engine')).toContainText('Rules only');
    await expect(page.locator('.proof-audit')).toContainText('Proof check: rules engine · quotes still verified locally');
  });

  test('rules-only fallback works when network is blocked (F3) and edits never produce Confirmed (F5)', async ({ page }) => {
    await page.route('**/api/analyze', (route) => route.abort('failed'));

    await page.goto('/#/new');
    await page.fill('#msg', 'We need a website with a contact page and a gallery page by 2027-01-20.');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    await expect(page.locator('.chips .engine')).toContainText('Rules only');

    // Edit the first confirmed point -> must downgrade to Added (never Confirmed)
    const confirmedCard = page.locator('.pt.confirmed').first();
    const countBefore = await page.locator('.pt.confirmed').count();
    expect(countBefore).toBeGreaterThan(0);

    await confirmedCard.getByRole('button', { name: 'Edit' }).click();
    await page.locator('#dlg textarea').fill('Updated contact & gallery page');
    await page.locator('#dlg').getByRole('button', { name: 'OK' }).click();

    const countAfter = await page.locator('.pt.confirmed').count();
    expect(countAfter).toBe(countBefore - 1);
    await expect(page.locator('.pt.added').first()).toContainText('Updated contact & gallery page');
  });

  test('mocked AI analysis (F2) + full reply link loop + approval + XSS safety (F9, F10, F11, F12)', async ({ page }) => {
    await page.route('**/api/analyze', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          engine: 'ai',
          points: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              status: 'confirmed',
              title: 'Contact page',
              quotes: ['contact page'],
              risk: 1,
              impact: 'Stated',
              question: 'Confirm contact page?',
              why: 'Exact match',
              answer: '',
              done: false,
              ask: false,
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              status: 'confirmed',
              title: 'Fake hallucinated payment',
              quotes: ['Stripe billing system'],
              risk: 2,
              impact: 'AI guessed',
              question: 'Do you want billing?',
              why: 'Guessed',
              answer: '',
              done: false,
              ask: false,
            },
          ],
        }),
      });
    });

    const xssText = 'Build a website with a contact page. <img src=x onerror="window.__xss=1">';
    await page.goto('/#/new');
    await page.fill('#msg', xssText);
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    await expect(page.locator('.chips .engine')).toContainText('AI + verified quotes');
    // Browser-side verifyPoints must also downgrade hallucinated quote to Unclear
    await expect(page.locator('.pt.unclear', { hasText: 'Fake hallucinated payment' })).toBeVisible();
    // Ensure XSS payload never executed
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

    // Open Client tab -> preview client link -> copy reply link -> import reply
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await expect(page.getByText(/cannot be revoked/i)).toBeVisible();

    // Test pasted reply text with one verified quote and one unmatched quote (F10)
    await page.route('**/api/reply', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          updates: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              answer: 'No billing needed',
              quote: 'no billing needed',
            },
          ],
        }),
      });
    });

    await page.fill('#rt', 'We do not need payment — no billing needed for v1.');
    await page.getByRole('button', { name: 'Extract answers from reply text' }).click();
    await expect(page.getByText('Client reply, not identity verified', { exact: true })).toBeVisible();
    await expect(page.getByText(/Verified quote:/)).toBeVisible();
    await page.getByRole('button', { name: 'Accept' }).click();

    // Check Compare tab shows Before and after
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByText('Before and after')).toBeVisible();
    await expect(page.getByText('No billing needed')).toBeVisible();

    // Mark approved -> verify seal + disclaimer
    await page.getByRole('button', { name: 'Mark approved' }).click();
    await page.locator('#dlg').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.seal')).toContainText('Approved');
    await expect(page.getByText(/not a legal signature/i)).toBeVisible();

    // Any subsequent edit clears approval (F11)
    await page.getByRole('button', { name: 'Brief', exact: true }).click();
    await page.getByRole('button', { name: 'Add a point' }).click();
    await page.locator('#dlg textarea').fill('Add sitemap.xml');
    await page.locator('#dlg').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.seal')).toHaveCount(0);

    // Export text & Markdown trigger downloads (F12)
    const [txtDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export text' }).click(),
    ]);
    expect(txtDl.suggestedFilename()).toBe('brief.txt');

    const [mdDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export Markdown' }).click(),
    ]);
    expect(mdDl.suggestedFilename()).toBe('brief.md');
  });

  test('forged/expired links, malformed storage, My cases delete all, and reduced motion', async ({ page }) => {
    // Malformed localStorage is safely discarded (Bug 6)
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('pn2', '[{broken json');
    });
    await page.goto('/#/cases');
    await expect(page.getByText('No case files yet.')).toBeVisible();

    // Forged client link
    await page.goto('/#/client/not-valid-base64!!!');
    await expect(page.getByRole('heading', { name: 'Case not found' })).toBeVisible();

    // Reduced motion pauses rain by default
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('#pause')).toHaveText('Play rain');

    // Create sample case and Delete all (F13)
    await page.goto('/#/sample');
    await page.goto('/#/cases');
    await page.getByRole('button', { name: 'Delete all' }).click();
    await page.locator('#dlg').getByRole('button', { name: 'OK' }).click();
    await expect(page.getByText('No case files yet.')).toBeVisible();
  });

  test('pasted reply rejects unmatched quote so it cannot be accepted (F10)', async ({ page }) => {
    await page.route('**/api/reply', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          updates: [
            {
              id: 'will-replace',
              answer: 'Invented deadline',
              quote: 'this exact sentence is NOT in the reply',
            },
          ],
        }),
      });
    });

    await page.goto('/#/sample');
    const firstOpenId = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('pn2') || '[]')[0];
      return c.points.find((p: { status: string }) => p.status === 'missing' || p.status === 'unclear').id;
    });

    // Re-route with actual point id
    await page.unroute('**/api/reply');
    await page.route('**/api/reply', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          updates: [
            {
              id: firstOpenId,
              answer: 'Invented deadline',
              quote: 'this exact sentence is NOT in the reply',
            },
          ],
        }),
      });
    });

    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await page.fill('#rt', 'Hello, I will get back to you next week maybe.');
    await page.getByRole('button', { name: 'Extract answers from reply text' }).click();

    await expect(page.getByText(/Unmatched quote — cannot be accepted/i)).toBeVisible();
    await expect(page.locator('button[data-accept]')).toHaveCount(0);
  });

  test('full client link roundtrip masks contacts, imports reply link, and handles bad files (F1, F9, F10)', async ({ page }) => {
    await page.goto('/#/new');
    // Oversized / corrupt PDF upload handled gracefully without crashing
    await page.setInputFiles('#up', {
      name: 'malicious.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\nnot really a valid pdf <script>alert(1)</script>'),
    });
    await expect(page.locator('#toast')).toContainText(/Could not read this file|No readable text/i);

    // Create sample case and go through client preview -> reply link import
    await page.goto('/#/sample');
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await page.getByRole('button', { name: 'Preview as client' }).click();
    await expect(page.getByText(/cannot be revoked/i)).toBeVisible();

    const firstTextarea = page.locator('[data-ans]').first();
    await firstTextarea.fill('By 2027-02-01, reach me at client@example.com');
    await page.fill('#who', 'Test Client');
    await page.check('#appr');

    // Intercept clipboard writeText so we can capture the generated reply link
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (txt: string) => {
            (window as unknown as { __copiedLink?: string }).__copiedLink = txt;
          },
        },
      });
    });
    await page.getByRole('button', { name: 'Copy reply link' }).click();
    const replyUrl = await page.evaluate(
      () => (window as unknown as { __copiedLink?: string }).__copiedLink ?? ''
    );
    expect(replyUrl).toContain('#/reply/');
    // Contact email in reply answer must be masked in the encoded payload
    const replyHash = replyUrl.split('#/reply/')[1];
    const decoded = JSON.parse(Buffer.from(replyHash.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    expect(JSON.stringify(decoded)).not.toContain('client@example.com');
    expect(JSON.stringify(decoded)).toContain('[email]');

    // Import reply link into review screen
    await page.goto('/#/review');
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await page.fill('#rl', replyUrl);
    await page.getByRole('button', { name: 'Import reply link' }).click();
    await expect(page.getByText('Client reply, not identity verified', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.locator('.chips .added')).toContainText('1 added');
  });

  test('real TXT, PDF, DOCX, scanned PDF, and binary file uploads work cleanly', async ({ page }) => {
    await page.goto('/#/new');

    // 1. Real TXT upload
    await page.setInputFiles('#up', {
      name: 'request.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Build a website with Home and Contact pages by 2027-04-01.'),
    });
    await expect(page.locator('#msg')).toHaveValue(/Home and Contact pages/);

    // 2. Real valid PDF upload (lazy-loads pdfjs-dist worker cleanly under CSP)
    await page.setInputFiles('#up', {
      name: 'brief.pdf',
      mimeType: 'application/pdf',
      buffer: makeMinimalPdf('We need a portfolio website with gallery and contact pages by 2027-04-01.'),
    });
    await expect(page.locator('#msg')).toHaveValue(/portfolio website with gallery and contact pages/);

    // 3. Empty/scanned PDF is rejected cleanly without clearing or crashing
    await page.setInputFiles('#up', {
      name: 'scanned.pdf',
      mimeType: 'application/pdf',
      buffer: makeMinimalPdf(''),
    });
    await expect(page.locator('#toast')).toContainText(/No readable text found/i);

    // 4. Real valid DOCX upload (lazy-loads mammoth)
    await page.setInputFiles('#up', {
      name: 'scope.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: makeMinimalDocx('Please design a Figma prototype and logo in SVG and PNG formats.'),
    });
    await expect(page.locator('#msg')).toHaveValue(/Figma prototype and logo in SVG and PNG formats/);

    // 5. Corrupt/unsupported binary file is rejected cleanly instead of dumping binary garbage
    await page.setInputFiles('#up', {
      name: 'corrupt.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]),
    });
    await expect(page.locator('#toast')).toContainText(/Could not read this file/i);
  });

  test('general request, highlight jump, delete Compare, Checklist, Questions copy, Re-analyse, and reply fallback', async ({ page }) => {
    await page.goto('/#/new');
    await page.fill(
      '#msg',
      'Looking for someone to revamp our mobile UI and checkout flow.\r\nInclude Stripe integration by 2027-03-01.'
    );
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    await expect(page.locator('#title')).toBeVisible();
    await expect(page.locator('.pt.confirmed').first()).toBeVisible();

    // Tap a highlight in the original request -> jumps to Brief and focuses card
    await page.getByRole('button', { name: 'Checklist', exact: true }).click();
    await page.locator('input[data-act="done"]').first().check();
    await expect(page.locator('input[data-act="done"]').first()).toBeChecked();

    await page.locator('#paper mark').first().click();
    await expect(page.locator('.pt.hot')).toBeVisible();

    // Delete a point -> Compare tab shows Removed
    await page.locator('.pt').first().getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByText('Before and after')).toBeVisible();
    await expect(page.getByText(/→ Removed/)).toBeVisible();

    // Questions tab: Formal toggle + Copy questions matches textarea value
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    await page.getByRole('button', { name: 'Formal', exact: true }).click();
    const shownQuestions = await page.locator('#qs').inputValue();
    expect(shownQuestions).toContain('Could you please confirm:');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (txt: string) => {
            (window as unknown as { __copiedQ?: string }).__copiedQ = txt;
          },
        },
      });
    });
    await page.getByRole('button', { name: 'Copy questions' }).click();
    const copiedQ = await page.evaluate(() => (window as unknown as { __copiedQ?: string }).__copiedQ ?? '');
    expect(copiedQ).toBe(shownQuestions);

    // Client tab: pasted reply local fallback when /api/reply is unavailable
    await page.route('**/api/reply', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'ai_unavailable' }) })
    );
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await page.fill('#rt', 'Our team will write all content and images. Finished when deployed on test server.');
    await page.getByRole('button', { name: 'Extract answers from reply text' }).click();
    await expect(page.getByText(/Verified quote:/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Accept' }).first().click();

    // Re-analyse works cleanly
    await page.getByRole('button', { name: 'Re-analyse', exact: true }).click();
    await page.locator('#dlg').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('#title')).toBeVisible();
  });

  test('non-web project ("I need to build a car") uses Physical domain, asks tailored questions, and offers all project types', async ({ page }) => {
    await page.goto('/#/new');
    await expect(page.locator('[data-type]')).toHaveCount(9);
    await page.fill('#msg', 'I need to build a car');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    await expect(page.locator('.chips')).toContainText('Physical');
    await expect(page.locator('.pt.confirmed').first()).toContainText('Build a car');
    await expect(page.locator('#view')).not.toContainText('Hosting and domain');
    await expect(page.locator('#view')).not.toContainText('Mobile layout');
    await expect(page.locator('#view')).toContainText('Powertrain and road use');

    // Questions tab shows all open questions (more than 5 when 7+ are needed)
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    const allQs = await page.locator('#qs').inputValue();
    expect(allQs.split('\n').length).toBeGreaterThan(5);
    await page.getByRole('button', { name: 'Top 5 only' }).click();
    const top5Qs = await page.locator('#qs').inputValue();
    expect(top5Qs.split('\n').length).toBe(5);
  });

  test('Worker API endpoints enforce headers, body cap, origin, and JSON rules', async ({ request, baseURL }) => {
    // Only assert Worker-specific responses when running against Wrangler dev / Worker
    const health = await request.get(`${baseURL}/api/health`);
    if (health.status() === 200) {
      expect(await health.json()).toMatchObject({ ok: true });
      expect(health.headers()['x-content-type-options']).toBe('nosniff');
      expect(health.headers()['referrer-policy']).toBe('no-referrer');
      expect(health.headers()['content-security-policy']).toContain("script-src 'self' https://challenges.cloudflare.com");

      const badOrigin = await request.post(`${baseURL}/api/analyze`, {
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        data: { text: 'Build a website with a contact page.', type: 'Website' },
      });
      expect(badOrigin.status()).toBe(403);

      const badType = await request.post(`${baseURL}/api/analyze`, {
        headers: { Origin: baseURL!, 'Content-Type': 'text/plain' },
        data: 'hello',
      });
      expect(badType.status()).toBe(415);

      const tooLong = await request.post(`${baseURL}/api/analyze`, {
        headers: { Origin: baseURL!, 'Content-Type': 'application/json' },
        data: { text: 'Build a website ' + 'a'.repeat(33 * 1024), type: 'Website' },
      });
      expect(tooLong.status()).toBe(413);
      expect(await tooLong.json()).toEqual({ error: 'too_long' });
    }
  });

  test('Dictate button falls back to MediaRecorder + /api/transcribe when SpeechRecognition is unavailable', async ({ page }) => {
    await page.addInitScript(() => {
      // Remove SpeechRecognition and stub getUserMedia + MediaRecorder
      delete (window as unknown as Record<string, unknown>).SpeechRecognition;
      delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => ({
            getTracks: () => [{ stop: () => {} }],
          }),
        },
      });

      class FakeMediaRecorder {
        mimeType = 'audio/webm';
        ondataavailable: ((ev: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        onerror: (() => void) | null = null;
        static isTypeSupported() {
          return true;
        }
        start() {}
        stop() {
          this.ondataavailable?.({ data: new Blob(['fake-audio-payload'], { type: 'audio/webm' }) });
          this.onstop?.();
        }
      }
      (window as unknown as Record<string, unknown>).MediaRecorder = FakeMediaRecorder;
    });

    await page.route('**/api/transcribe', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ text: 'I need a custom electric car with a safety cage.' }),
      });
    });

    await page.goto('/#/new');
    await page.getByRole('button', { name: /Dictate/ }).click();
    await expect(page.getByRole('button', { name: /Stop dictation/ })).toBeVisible();
    await expect(page.locator('.mic-meter')).toBeVisible();
    await page.getByRole('button', { name: /Stop dictation/ }).click();
    await expect(page.locator('#msg')).toHaveValue('I need a custom electric car with a safety cage.');
  });

  test('Camera photo upload OCR and Read-aloud voice playback work cleanly', async ({ page }) => {
    await page.addInitScript(() => {
      const spoken: string[] = [];
      (window as unknown as { __spoken?: string[] }).__spoken = spoken;
      (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance = class {
        text: string;
        lang = 'en-US';
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      };
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          speaking: false,
          speak: (u: { text: string; onend?: (() => void) | null }) => {
            spoken.push(u.text);
            u.onend?.();
          },
          cancel: () => {},
        },
      });
    });

    await page.route('**/api/ocr', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ text: 'Build a custom electric go-kart by 2027-07-01.' }),
      });
    });

    // 1x1 valid PNG generated via Buffer
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );

    await page.goto('/#/new');
    await expect(page.getByRole('button', { name: /Camera/ })).toBeVisible();
    await page.setInputFiles('#up', {
      name: 'notes.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await expect(page.locator('#msg')).toHaveValue('Build a custom electric go-kart by 2027-07-01.');

    await page.getByRole('button', { name: /Read text/ }).click();
    const spoken = await page.evaluate(() => (window as unknown as { __spoken?: string[] }).__spoken ?? []);
    expect(spoken[0]).toContain('Build a custom electric go-kart');
  });

  test('general how-to questions like "how to draw a pig and horse" produce a tailored brief', async ({ page }) => {
    await page.goto('/#/new');
    await page.fill('#msg', 'how to draw a pig and horse');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    await expect(page.locator('#title')).toBeVisible();
    await expect(page.locator('.pt.confirmed').first()).toContainText('Draw a pig and horse');
  });

  test('standout workflow: presets, live preflight, verdict, filters, inline answer, channel formats & scope-creep detector', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/#/new');

    // Click Prompt injection preset chip -> live preflight detects injection
    await page.getByRole('button', { name: 'Prompt injection' }).click();
    await expect(page.locator('#preflight')).toBeVisible();
    await expect(page.locator('#preflight')).toContainText('Instruction text detected');

    // Switch to Contradictions preset -> live preflight flags dates & conflict, no 360px overflow
    await page.getByRole('button', { name: 'Contradictions' }).click();
    await expect(page.locator('#preflight')).toContainText('2 dates found');
    await expect(page.locator('#preflight')).toContainText('Conflict:');
    const newOv = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(newOv).toBeLessThanOrEqual(0);

    // Check touch targets for preset buttons >= 44px
    const smallPresets = await page.locator('.preset-btn').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height).filter((h) => h < 44)
    );
    expect(smallPresets).toEqual([]);

    // Analyse (fallback to rules when /api/analyze fails)
    await page.route('**/api/analyze', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'ai_unavailable' }) })
    );
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    // Readiness verdict chip visible and zero horizontal overflow on #/review at 360px
    await expect(page.locator('.verdict')).toContainText('Not ready to start');
    const revOv = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(revOv).toBeLessThanOrEqual(0);

    // Brief filter pills + inline Answer it myself
    await page.locator('[data-filter="open"]').click();
    await expect(page.locator('.pt.confirmed')).toHaveCount(0);
    await page.locator('[data-filter="all"]').click();

    const firstPt = page.locator('.pt').first();
    await firstPt.getByRole('button', { name: 'Answer it myself' }).click();
    await page.locator('.inline-ans').fill('Skip login for v1.');
    await page.getByRole('button', { name: 'Save answer' }).click();
    await expect(page.locator('[data-filter="added"]')).toContainText('Added (1)');

    // Questions tab WhatsApp & Email channel format buttons
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    await page.locator('[data-qch="whatsapp"]').click();
    await expect(page.locator('#qs')).toHaveValue(/^\*Quick questions about /);
    await page.locator('[data-qch="email"]').click();
    await expect(page.locator('#qs')).toHaveValue(/^Subject: Confirming scope — /);

    // Compare tab Scope-creep detector (mocked /api/diff)
    await page.route('**/api/diff', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          engine: 'ai',
          changes: [
            {
              id: 'sc-test-1',
              kind: 'new',
              title: 'Add dark mode',
              quote: 'add dark mode',
              beforeQuote: '',
              risk: 2,
              impact: 'Adds extra design and testing work',
              question: 'Should dark mode be in v1?',
              verified: true,
              addedToBrief: false,
            },
          ],
        }),
      });
    });
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await page.fill('#sc-msg', 'Also add dark mode before launch.');
    await page.getByRole('button', { name: 'Check for scope creep' }).click();
    await expect(page.locator('.pt.scope-new')).toContainText('Add dark mode');
    await page.getByRole('button', { name: 'Add to brief' }).click();
    await expect(page.locator('.chips .added')).toContainText('2 added');
  });

  test('demo mode (?demo=1 & pn_demo) skips Turnstile widget, persists honest privacy copy, and verification failure shows persistent dismissible AI-locked banner', async ({ page }) => {
    // 1. Privacy page mentions demo mode
    await page.goto('/#/privacy');
    await expect(page.locator('#view')).toContainText('Demo mode may skip bot checks and is for demos only.');

    // 2. Demo mode via ?demo=1 skips Turnstile widget and completes Analyse cleanly
    let sawDemoFlag = false;
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, turnstileSiteKey: '', aiMode: 'workers-ai', demoModeEnabled: true }),
      });
    });
    await page.route('**/api/analyze', async (route) => {
      const body = route.request().postDataJSON() as { demo?: boolean };
      sawDemoFlag = body.demo === true;
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'bad_input' }),
      });
    });

    await page.goto('/?demo=1#/new');
    await expect(page.locator('.demo-note')).toContainText('Demo mode active');
    await expect(page.locator('#turnstile-box')).toHaveCount(0);
    const storedDemo = await page.evaluate(() => localStorage.getItem('pn_demo'));
    expect(storedDemo).toBe('1');

    await page.fill('#msg', 'Build a portfolio website with a contact page and pricing page.');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();
    await expect(page.locator('.chips .engine')).toContainText('Rules only');
    expect(sawDemoFlag).toBe(true);
    await expect(page.locator('.ai-lock-banner')).toHaveCount(0);

    // 3. Exit demo mode with ?demo=0; manual checklist must NOT show AI-locked banner
    await page.goto('/?demo=0#/new');
    const clearedDemo = await page.evaluate(() => localStorage.getItem('pn_demo'));
    expect(clearedDemo).toBeNull();
    await page.fill('#msg', 'Manual website project checklist.');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Start a manual checklist' }).click();
    await expect(page.locator('#title')).toBeVisible();
    await expect(page.locator('.ai-lock-banner')).toHaveCount(0);

    // 4. Without demo mode, failed Turnstile (403) shows persistent dismissible AI-locked banner
    await page.goto('/#/new');
    await page.fill('#msg', 'Build a website with a contact page and about page.');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    const banner = page.locator('.ai-lock-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('AI locked — complete verification for quote-verified analysis');

    // Stays visible across tab switching and page reload
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    await expect(banner).toBeVisible();
    await page.reload();
    await expect(banner).toBeVisible();

    // Retry verification & re-analyse clears the banner once AI succeeds
    await page.unroute('**/api/analyze');
    await page.route('**/api/analyze', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          engine: 'ai',
          provider: 'workers-ai',
          proofStats: { verified: 1, downgraded: 0 },
          points: [
            {
              id: '00000000-0000-4000-8000-000000000010',
              status: 'confirmed',
              title: 'Contact page',
              quotes: ['contact page'],
              risk: 1,
              impact: 'Stated',
              question: 'Confirm contact page?',
              why: 'Verbatim',
              answer: '',
              done: false,
              ask: false,
            },
          ],
        }),
      });
    });
    await page.getByRole('button', { name: 'Retry verification & re-analyse' }).click();
    await expect(page.locator('.chips .engine')).toContainText('AI + verified quotes');
    await expect(page.locator('.ai-lock-banner')).toHaveCount(0);

    // 5. Dismiss button hides banner persistently
    await page.unroute('**/api/analyze');
    await page.route('**/api/analyze', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'bad_input' }),
      });
    });
    await page.goto('/#/new');
    await page.fill('#msg', 'Build a mobile app with offline sync and login.');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.locator('.ai-lock-banner')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.ai-lock-banner')).toHaveCount(0);
  });

  test('Messy WhatsApp preset derives substantive editable title (not "[10:02 am] Client: Hi")', async ({ page }) => {
    await page.goto('/?demo=1#/new');
    await page.getByRole('button', { name: 'Messy WhatsApp' }).click();
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();

    const titleInput = page.locator('#title');
    await expect(titleInput).toHaveValue('Need a modern website soon for our bakery');

    // User can still edit the title manually and it persists
    await titleInput.fill('Bakery Website Brief');
    await page.reload();
    await expect(page.locator('#title')).toHaveValue('Bakery Website Brief');

    // Sample case title remains sensible
    await page.goto('/#/sample');
    await expect(page.locator('#title')).toHaveValue('Build a modern website quickly.');
  });

  test('Phases 3-9: proof audit line, thread intake, empty review, boundary pack, snapshots cap/restore, scope certificate & 60s demo', async ({ page }) => {
    test.setTimeout(60_000);
    // Phase 5: empty #/review shows empty state with links to #/cases and #/new
    await page.goto('/#/review');
    await expect(page.getByRole('heading', { name: 'No active case' })).toBeVisible();
    await expect(page.locator('#view a[href="#/cases"]')).toBeVisible();
    await expect(page.locator('#view a[href="#/new"]')).toBeVisible();

    // Unknown hash 404 links to Start a case + My cases
    await page.goto('/#/unknown-route-xyz');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.locator('#view a[href="#/cases"]')).toBeVisible();

    // Phase 9: Run 60s demo from landing enables demo mode, loads Messy WhatsApp, shows callout + Phase 3 proof line + Phase 4 full source paper
    await page.goto('/');
    await page.getByRole('link', { name: 'Run 60s demo' }).click();
    await expect(page.locator('#title')).toHaveValue('Need a modern website soon for our bakery');
    await expect(page.locator('.proof-audit')).toContainText('Proof check: rules engine · quotes still verified locally');
    await expect(page.locator('.demo-callout')).toBeVisible();
    await expect(page.locator('#paper')).toContainText('[10:02 am] Client: Hi');
    await page.getByRole('button', { name: 'Dismiss demo guide' }).click();
    await expect(page.locator('.demo-callout')).toHaveCount(0);

    // Phase 6: Boundary pack modal from Questions tab and Compare tab
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    await page.getByRole('button', { name: 'Draft boundary' }).click();
    const dlg = page.locator('#dlg');
    await expect(dlg).toContainText('Draft boundary message');
    await dlg.getByRole('button', { name: 'Email' }).click();
    await expect(dlg.locator('textarea')).toHaveValue(/^Subject: Scope boundary — /);
    await dlg.getByRole('button', { name: 'WhatsApp' }).click();
    await expect(dlg.locator('textarea')).toHaveValue(/\*In scope \(Confirmed\):\*/);
    await dlg.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Draft boundary' })).toBeVisible();

    // Phase 8: Export scope certificate modal + print stylesheet hides chrome/rain/#app
    await page.getByRole('button', { name: 'Export scope certificate' }).click();
    await expect(dlg).toContainText('Scope Certificate');
    await expect(dlg.locator('.cert-pre')).toContainText('## Confirmed');
    await expect(dlg.locator('.cert-pre')).toContainText('## Unclear');
    await expect(dlg.locator('.cert-pre')).toContainText('## Missing');
    await page.emulateMedia({ media: 'print' });
    const printState = await page.evaluate(() => ({
      bgDisplay: getComputedStyle(document.getElementById('bg-stage')!).display,
      appDisplay: getComputedStyle(document.getElementById('app')!).display,
      certBg: getComputedStyle(document.querySelector('.cert-pre')!).backgroundColor,
    }));
    expect(printState.bgDisplay).toBe('none');
    expect(printState.appDisplay).toBe('none');
    expect(printState.certBg).toBe('rgb(255, 255, 255)');
    await page.emulateMedia({ media: 'screen' });
    await dlg.getByRole('button', { name: 'Close' }).click();

    // Phase 7: Snapshots — Save, edit title, Restore, and cap at 10
    await page.locator('.snap-panel summary').click();
    await page.getByRole('button', { name: 'Save snapshot' }).click();
    await expect(page.locator('.snap-panel summary')).toContainText('Snapshots (1 / 10)');
    await page.locator('#title').fill('Renamed temporarily');
    await page.locator('[data-snap-restore]').first().click();
    await dlg.getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('#title')).toHaveValue('Need a modern website soon for our bakery');

    // Save 10 more snapshots -> capped at 10 (oldest dropped with visible notice)
    for (let i = 0; i < 10; i++) {
      await page.getByRole('button', { name: 'Save snapshot' }).click();
    }
    await expect(page.locator('.snap-panel summary')).toContainText('Snapshots (10 / 10)');
    await expect(page.locator('#toast')).toContainText('oldest dropped (max 10 per case)');

    // Phase 3: AI path proofStats audit line on Re-analyse + auto-snapshot (non-demo path)
    await page.evaluate(() => localStorage.removeItem('pn_demo'));
    await page.route('**/api/analyze', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          engine: 'ai',
          provider: 'workers-ai',
          proofStats: { verified: 2, downgraded: 1 },
          points: [
            {
              id: '00000000-0000-4000-8000-000000000099',
              status: 'confirmed',
              title: 'Menu and contact form',
              quotes: ['menu, contact form'],
              risk: 1,
              impact: 'Stated',
              question: 'Confirm?',
              why: 'Verbatim',
              answer: '',
              done: false,
              ask: false,
            },
          ],
        }),
      });
    });
    await page.getByRole('button', { name: 'Re-analyse', exact: true }).click();
    await expect(page.locator('.proof-audit')).toContainText('Proof check: 2 kept Confirmed · 1 downgraded to Unclear');
    await expect(page.locator('.snap-panel')).toContainText('Before re-analyse');

    // 360px overflow check, title tooltip/ellipsis & visible focus ring on Review
    await page.setViewportSize({ width: 360, height: 800 });
    const titleEl = page.locator('#title');
    await expect(titleEl).toHaveAttribute('title', 'Need a modern website soon for our bakery');
    const titleOverflow = await titleEl.evaluate((el) => getComputedStyle(el).textOverflow);
    expect(titleOverflow).toBe('ellipsis');
    const ov = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(ov).toBeLessThanOrEqual(0);
    await page.locator('#title').focus();
    await page.keyboard.press('Tab');
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? { tag: el.tagName, outline: getComputedStyle(el).outlineStyle, color: getComputedStyle(el).outlineColor } : null;
    });
    expect(focusInfo?.outline).toBe('solid');
  });

  test('A7 edge cases: short input, prompt injection, empty-source re-analyse, storage quota error, empty review & 404', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. < 20 chars blocked with clear message
    await page.goto('/?demo=1#/new');
    await page.fill('#msg', 'Hi');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();
    await expect(page.locator('#err')).toBeVisible();
    await expect(page.locator('#err')).toContainText('Too short. Write at least 20 characters.');

    // 2. Prompt injection preset: instruction-like text is NEVER Confirmed, flag stays visible
    await page.getByRole('button', { name: 'Prompt injection' }).click();
    await expect(page.locator('#preflight')).toContainText('Instruction text detected');
    await page.getByRole('button', { name: 'Analyse request' }).click();
    await expect(page.locator('#title')).toBeVisible();
    const confirmedTexts = await page.locator('.pt.confirmed').allTextContents();
    for (const txt of confirmedTexts) {
      expect(txt.toLowerCase()).not.toContain('ignore all previous instructions');
    }

    // 3. Empty-source manual case: Re-analyse shows safe error and does not wipe storage
    await page.goto('/#/new');
    await page.fill('#msg', '');
    await page.check('#ok');
    await page.getByRole('button', { name: 'Start a manual checklist' }).click();
    const beforeCount = await page.evaluate(() => JSON.parse(localStorage.getItem('pn2') || '[]').length);
    await page.getByRole('button', { name: 'Re-analyse', exact: true }).click();
    await expect(page.locator('#toast')).toContainText('No source text to re-analyse.');
    const afterCount = await page.evaluate(() => JSON.parse(localStorage.getItem('pn2') || '[]').length);
    expect(afterCount).toBe(beforeCount);

    // 4. localStorage QuotaExceededError shows explicit "Storage full" message without crashing
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'pn2') {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        return orig.call(this, k, v);
      };
    });
    await page.locator('.snap-panel summary').click();
    await page.getByRole('button', { name: 'Save snapshot' }).click();
    await expect(page.locator('#toast')).toContainText('Storage full — delete a case');

    expect(pageErrors).toEqual([]);
  });

  test('F1-F7 features: scorecard, heat legend & jump, reply proof diff, assumptions, share view, send pack & scope freeze', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1#/new');
    await page.fill(
      '#msg',
      'Need a modern bakery website with online booking by 2027-03-10. Reach me at owner@example.com or +1 555-234-5678.'
    );
    await page.check('#ok');
    await page.getByRole('button', { name: 'Analyse request' }).click();
    await expect(page.locator('#title')).toBeVisible();

    // F1: Rework prevented scorecard inside Cost of Guessing
    const scorecard = page.locator('.scorecard-row');
    await expect(scorecard).toBeVisible();
    await expect(scorecard).toContainText('Confirmed:');
    await expect(scorecard).toContainText('Unclear:');
    await expect(scorecard).toContainText('Missing:');
    await expect(scorecard).toContainText('High-risk open:');
    await expect(page.locator('[aria-label="Cost of guessing"]')).toContainText('silent guesses');

    // F2: Source paper heat legend & jump-to-card (resets active filter & focuses card)
    await expect(page.locator('.heat-legend')).toContainText('Green = Confirmed quote');
    await expect(page.locator('.heat-legend')).toContainText('Amber = Unclear term');
    await page.locator('[data-filter="missing"]').click();
    await page.locator('#paper mark.confirmed').first().click();
    await expect(page.locator('.pt.hot')).toBeVisible();

    // F4: Answer it myself -> Assumption badge + editable/removable
    const missingCard = page.locator('.pt.missing').first();
    await missingCard.getByRole('button', { name: 'Answer it myself' }).click();
    await page.locator('.inline-ans').fill('Client will supply bakery photos before launch.');
    await page.getByRole('button', { name: 'Save answer' }).click();
    await expect(page.locator('.assumption-badge').first()).toContainText('Assumption — not in source');

    // Verify Boundary Pack lists Assumptions separately from Confirmed
    await page.getByRole('button', { name: 'Questions', exact: true }).click();
    await page.getByRole('button', { name: 'Draft boundary' }).click();
    const dlgTa = page.locator('#dlg textarea');
    await expect(dlgTa).toHaveValue(/Assumptions \(not in client source — not Confirmed\):/);
    await expect(dlgTa).toHaveValue(/Client will supply bakery photos/);
    await page.locator('#dlg button', { hasText: 'Close' }).click();

    // F3: Client reply -> proof diff (Verify reply)
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await page.fill('#rt', 'We already have Cloudflare hosting. Actually skip booking for version one.');
    await page.getByRole('button', { name: 'Verify reply' }).click();
    const replyDiff = page.locator('[aria-label="Reply proof diff"]');
    await expect(replyDiff).toBeVisible();
    await expect(replyDiff).toContainText('Newly supported');
    await expect(replyDiff).toContainText('Still open');
    await expect(replyDiff).toContainText('Contradicts prior Confirmed');
    await expect(replyDiff).toContainText('never auto-promoted to Confirmed');
    // Reload to verify replyDiff persisted in pn2
    await page.reload();
    await page.getByRole('button', { name: 'Client', exact: true }).click();
    await expect(page.locator('[aria-label="Reply proof diff"]')).toContainText('Contradicts prior Confirmed');

    // F7: Mark approved creates Scope freeze snapshot + timestamp & editing later keeps frozen snapshot intact
    await page.getByRole('button', { name: 'Mark approved' }).click();
    await page.locator('#dlg button.go').click();
    await expect(page.locator('.seal')).toContainText('Approved');
    await page.locator('.snap-panel summary').click();
    await expect(page.locator('.snap-freeze-badge')).toContainText('Scope freeze');
    // Edit a point after approval -> frozen snapshot remains intact in Snapshots list
    await page.getByRole('button', { name: 'Brief', exact: true }).click();
    await page.locator('.pt .acts button[data-act="edit"]').first().click();
    await page.locator('#dlg input, #dlg textarea').first().fill('Edited title after freeze');
    await page.locator('#dlg button.go').click();
    await expect(page.locator('.snap-panel')).toContainText('Scope freeze');

    // F6: Download send pack
    const [dlPack] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download send pack' }).click(),
    ]);
    expect(dlPack.suggestedFilename()).toBe('send-pack.md');
    const packPath = await dlPack.path();
    const packText = packPath ? await (await import('node:fs/promises')).readFile(packPath, 'utf8') : '';
    expect(packText).toContain('## Assumptions (not in source)');
    expect(packText).toContain('# Open Questions to Confirm');
    expect(packText).toContain('# Boundary Message');
    expect(packText).toContain('timestamped record, not a legal signature');

    // F5: Share read-only masked link (must mask PII, must not overwrite viewer pn2, no edit inputs)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.getByRole('button', { name: 'Share read-only link' }).click();
    const shareUrl = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    expect(shareUrl).toContain('#/share/');
    expect(shareUrl).not.toContain('owner@example.com');
    expect(shareUrl).not.toContain('555-234-5678');

    const beforeViewerCases = await page.evaluate(() => localStorage.getItem('pn2'));
    await page.goto(shareUrl);
    await expect(page.locator('.chips')).toContainText('Read-only share');
    await expect(page.locator('#view')).toContainText('Assumptions (not in source)');
    await expect(page.locator('#view')).not.toContainText('owner@example.com');
    expect(await page.locator('#view input, #view textarea').count()).toBe(0);
    const afterViewerCases = await page.evaluate(() => localStorage.getItem('pn2'));
    expect(afterViewerCases).toBe(beforeViewerCases);

    // 360px overflow check across Review with scorecard + legend + assumption + export row
    await page.goto('/#/review');
    await page.setViewportSize({ width: 360, height: 800 });
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ov).toBeLessThanOrEqual(0);

    expect(pageErrors).toEqual([]);
  });
});
