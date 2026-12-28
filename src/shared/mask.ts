const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// Matches candidate phone numbers with optional country code, spaces, dots, hyphens, or parens.
// Validation callback filters out ISO dates (2026-12-28), DMY/MDY dates, and short numeric tokens.
const PHONE_CANDIDATE_RE = /(?<![A-Za-z0-9])(?:\+\d|\(\d|\d)[\d\s().-]{6,}\d(?![A-Za-z0-9])/g;

const ISO_DATE_RE = /^\d{4}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])$/;
const DMY_OR_MDY_DATE_RE = /^(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:\d{2}|\d{4})$/;
const DATE_RANGE_RE = /^\d{4}\s*[-–]\s*\d{4}$/;

function isLikelyPhone(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (ISO_DATE_RE.test(trimmed)) return false;
  if (DMY_OR_MDY_DATE_RE.test(trimmed)) return false;
  if (DATE_RANGE_RE.test(trimmed)) return false;

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return false;

  // Reject pure 8-digit strings formatted with a single date separator or pure 8-digit YYYYMMDD
  if (/^\d{4}[-/.]\d{2}[-/.]\d{2}$/.test(trimmed)) return false;
  if (/^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(trimmed)) return false;
  if (/^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(digits)) return false;

  // Standard unprefixed phone numbers need at least 9 digits unless strongly formatted like 555-1234
  if (digits.length < 9 && !trimmed.startsWith('+') && !/[()]/.test(trimmed)) {
    return false;
  }

  return true;
}

/**
 * Returns true if the text contains an email address or likely phone number.
 * ISO dates such as 2026-12-28 are not flagged.
 */
export function hasContactInfo(text: string): boolean {
  if (EMAIL_RE.test(text)) {
    EMAIL_RE.lastIndex = 0;
    return true;
  }
  EMAIL_RE.lastIndex = 0;

  PHONE_CANDIDATE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PHONE_CANDIDATE_RE.exec(text)) !== null) {
    if (isLikelyPhone(match[0])) return true;
  }
  return false;
}

/**
 * Masks email addresses and likely phone numbers while preserving dates (e.g. 2026-12-28).
 */
export function maskContactInfo(text: string): string {
  const withoutEmails = text.replace(EMAIL_RE, '[email]');
  return withoutEmails.replace(PHONE_CANDIDATE_RE, (candidate) =>
    isLikelyPhone(candidate) ? '[phone]' : candidate
  );
}
