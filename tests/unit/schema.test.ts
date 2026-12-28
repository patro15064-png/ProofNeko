import { describe, expect, it } from 'vitest';
import {
  ClientPayloadSchema,
  ReplyPayloadSchema,
  decodeBase64UrlJson,
  encodeBase64UrlJson,
  parseStoredCases,
} from '../../src/shared/schema';

describe('schema.ts — safe storage & link validation', () => {
  it('migrates legacy pn2 cases without version/engine and discards malformed entries', () => {
    const raw = [
      {
        id: 'legacy-1',
        title: 'Legacy website',
        date: '12/28/2026',
        text: 'Build a website with a contact page.',
        type: 'Website',
        points: [
          {
            id: 'p1',
            status: 'confirmed',
            title: 'Contact page',
            quotes: ['contact page'],
            risk: 1,
            impact: 'Stated',
            question: 'Confirm?',
            why: 'Quoted',
          },
        ],
        edited: false,
        approved: '',
        before: null,
        reply: null,
      },
      null,
      { broken: true },
      { id: 'bad-status', type: 'Website', points: [{ status: 'godmode' }] },
    ];
    const parsed = parseStoredCases(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].version).toBe(1);
    expect(parsed[0].engine).toBe('rules');
    expect(parsed[0].points[0].done).toBe(false);
  });

  it('rejects non-array stored values safely', () => {
    expect(parseStoredCases('oops')).toEqual([]);
    expect(parseStoredCases({})).toEqual([]);
    expect(parseStoredCases(null)).toEqual([]);
  });

  it('round-trips valid client and reply payloads and rejects tampered/oversized links', () => {
    const client = {
      case: 'c1',
      title: 'Site brief',
      exp: Date.now() + 10000,
      ok: ['Contact page'],
      q: [['p1', 'When is launch']] as Array<[string, string]>,
    };
    const enc = encodeBase64UrlJson(client);
    expect(decodeBase64UrlJson(enc, ClientPayloadSchema)).toEqual(client);
    expect(decodeBase64UrlJson(enc + '!!!', ClientPayloadSchema)).toBeNull();
    expect(decodeBase64UrlJson('a'.repeat(60000), ClientPayloadSchema)).toBeNull();

    const reply = {
      case: 'c1',
      answers: [{ id: 'p1', a: '2027-01-10' }],
      name: 'Client',
      approve: false,
      at: '2026-12-28',
    };
    expect(decodeBase64UrlJson(encodeBase64UrlJson(reply), ReplyPayloadSchema)).toEqual(reply);
    expect(decodeBase64UrlJson(encodeBase64UrlJson({ nope: 1 }), ReplyPayloadSchema)).toBeNull();
  });

  it('caps stored cases at MAX_STORED_CASES (200)', () => {
    const many = Array.from({ length: 225 }, (_, i) => ({
      id: `case-${i}`,
      title: `Case ${i}`,
      date: '2026-12-28',
      text: 'Build a website with a contact page.',
      type: 'Website',
      points: [],
    }));
    const parsed = parseStoredCases(many);
    expect(parsed).toHaveLength(200);
  });
});
