import { describe, expect, it } from 'vitest';
import {
  analyzeWithRules,
  checkRequestProblem,
  mergeAndVerifyPoints,
  resolveType,
  sortOpenPoints,
} from '../../src/shared/rules';
import { normalizeForProof } from '../../src/shared/verify';
import { REQUEST_FIXTURES } from '../fixtures/requests';

describe('rules.ts — fixtures, domains, and invariants', () => {
  it('contains at least 20 fixtures', () => {
    expect(REQUEST_FIXTURES.length).toBeGreaterThanOrEqual(20);
  });

  for (const fx of REQUEST_FIXTURES) {
    it(`handles fixture ${fx.id} (${fx.category})`, () => {
      const problem = checkRequestProblem(fx.text);
      if (fx.expectProblem) {
        expect(problem.length).toBeGreaterThan(0);
        return;
      }

      expect(problem).toBe('');
      const type = resolveType(fx.text, fx.type);
      if (fx.expectDomain) {
        expect(type).toBe(fx.expectDomain);
      }

      const points = analyzeWithRules(fx.text, type);
      expect(points.length).toBeGreaterThan(0);

      // Every ID is unique (UUID)
      const ids = new Set(points.map((p) => p.id));
      expect(ids.size).toBe(points.length);

      // Every Confirmed point has at least one exact substring quote
      const normText = normalizeForProof(fx.text);
      for (const p of points) {
        if (p.status === 'confirmed') {
          expect(p.quotes.length).toBeGreaterThan(0);
          for (const q of p.quotes) {
            expect(normText.includes(normalizeForProof(q).trim())).toBe(true);
          }
        }
      }

      if (fx.expectUnclearTitleIncludes) {
        const hit = points.find(
          (p) =>
            p.status === 'unclear' &&
            p.title.toLowerCase().includes(fx.expectUnclearTitleIncludes!.toLowerCase())
        );
        expect(hit, `expected unclear point containing "${fx.expectUnclearTitleIncludes}"`).toBeTruthy();
      }
    });
  }

  it('produces deterministic risk-sorted open items', () => {
    const points = analyzeWithRules('Build a modern website quickly.', 'Website');
    const a = sortOpenPoints(points).map((p) => `${p.risk}:${p.status}:${p.title}`);
    const b = sortOpenPoints([...points].reverse()).map((p) => `${p.risk}:${p.status}:${p.title}`);
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) {
      expect(Number(a[i - 1].split(':')[0])).toBeGreaterThanOrEqual(Number(a[i].split(':')[0]));
    }
  });

  it('merges AI and rule points, dedupes, and downgrades hallucinated AI quotes', () => {
    const text = 'Build a website with a contact page.';
    const rulePts = analyzeWithRules(text, 'Website');
    const aiPts = [
      {
        id: 'ai-1',
        status: 'confirmed' as const,
        title: 'Hallucinated payment',
        quotes: ['Stripe integration included'],
        risk: 1 as const,
        impact: 'Stated',
        question: 'Confirm?',
        why: 'AI guessed',
        answer: '',
        done: false,
        ask: false,
      },
      {
        id: 'ai-2',
        status: 'confirmed' as const,
        title: 'Contact page',
        quotes: ['contact page'],
        risk: 1 as const,
        impact: 'Stated',
        question: 'Confirm contact page?',
        why: 'Found verbatim',
        answer: '',
        done: false,
        ask: false,
      },
    ];
    const merged = mergeAndVerifyPoints(aiPts, rulePts, text);
    const hallucinated = merged.find((p) => p.title === 'Hallucinated payment');
    expect(hallucinated?.status).toBe('unclear');
    const contact = merged.find((p) => p.title === 'Contact page');
    expect(contact?.status).toBe('confirmed');
  });
});
