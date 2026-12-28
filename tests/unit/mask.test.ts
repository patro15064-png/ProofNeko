import { describe, expect, it } from 'vitest';
import { hasContactInfo, maskContactInfo } from '../../src/shared/mask';

describe('mask.ts — contact masking without breaking dates', () => {
  it('does NOT treat ISO dates like 2026-12-28 as phone numbers', () => {
    const text = 'Launch date is 2026-12-28 and review is 2027-01-15.';
    expect(hasContactInfo(text)).toBe(false);
    expect(maskContactInfo(text)).toBe(text);
  });

  it('does NOT mask DD-MM-YYYY, DD/MM/YYYY, or YYYYMMDD dates', () => {
    const text = 'Deadlines: 28-12-2026, 28/12/2026, and 20261228.';
    expect(hasContactInfo(text)).toBe(false);
    expect(maskContactInfo(text)).toBe(text);
  });

  it('masks emails and phone numbers while keeping ISO dates intact', () => {
    const text = 'Deadline 2026-12-28. Email jane.doe@example.com or call +91 98765 43210.';
    expect(hasContactInfo(text)).toBe(true);
    expect(maskContactInfo(text)).toBe('Deadline 2026-12-28. Email [email] or call [phone].');
  });

  it('masks US and plain 10-digit phone numbers', () => {
    expect(maskContactInfo('Call 555-123-4567 today')).toBe('Call [phone] today');
    expect(maskContactInfo('Call (555) 123-4567 today')).toBe('Call [phone] today');
    expect(maskContactInfo('Mobile 9876543210')).toBe('Mobile [phone]');
  });

  it('does not mask short numeric ranges like 2026-2027', () => {
    const text = 'Plan for fiscal year 2026-2027.';
    expect(hasContactInfo(text)).toBe(false);
    expect(maskContactInfo(text)).toBe(text);
  });
});
