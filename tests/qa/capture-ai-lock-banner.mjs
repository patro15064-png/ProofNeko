/** Capture the non-demo AI-locked banner at the top of #/review (visual proof). */
import { chromium } from 'playwright-core';

const BASE = process.env.BASE ?? 'https://proofneko.patro15064.workers.dev';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/#/new`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#msg');
await page.click('[data-preset="whatsapp"]');
await page.check('#ok');
await page.click('[data-a="run"]');
await page.waitForFunction(() => window.location.hash === '#/review', null, { timeout: 45000 });
await page.waitForTimeout(1200);
await page.evaluate(() => window.scrollTo(0, 0));
const box = await page.locator('.ai-lock-banner').boundingBox();
console.log('banner box:', JSON.stringify(box));
await page.screenshot({ path: 'tests/qa/artifacts/demo-prod-ai-locked-banner.png', animations: 'disabled' });
await browser.close();
