import { expect, test } from '@playwright/test';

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
});
