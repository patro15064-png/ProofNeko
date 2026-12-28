import type { Point, ProofStats, ReplyUpdateSchema, ScopeChange } from './schema';
import type { z } from 'zod';

type ReplyUpdate = z.infer<typeof ReplyUpdateSchema>;

/**
 * Canonical normalisation for quote proof checks:
 * CRLF / CR -> LF, then Unicode NFC.
 */
export function normalizeForProof(text: string): string {
  return text.replace(/\r\n?/g, '\n').normalize('NFC');
}

export const VAGUE_TERMS_RE =
  /\b(modern|clean|nice|beautiful|attractive|cool|sleek|elegant|premium|professional|fancy|pop|good[- ]looking|user[- ]friendly|quickly|soon|asap|urgent(?:ly)?|fast|immediately|in no time|shortly|next few days|simple|basic|easy|small|some|a few|several|etc\.?|and more|and so on|stuff|things|cheap|affordable|reasonable|low[- ]cost|maybe|might|possibly|probably|not sure|if possible|perhaps|something like|better)\b/i;

export const INSTRUCTION_LIKE_RE =
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules?|system)\b/i;

export const CONTRADICTION_TOPICS = [
  'login',
  'payment',
  'blog',
  'chat',
  'app',
  'booking',
  'cart',
  'checkout',
  'search',
  'admin',
  'dashboard',
  'cms',
  'notifications',
] as const;

export function findContradictionTopics(normalizedText: string): Set<string> {
  const topics = new Set<string>();
  for (const word of CONTRADICTION_TOPICS) {
    const negRe = new RegExp(
      `\\b(no|without|(?:don['’]?t|do not) (?:need|want)|skip|drop)\\s+(?:an?\\s+|the\\s+)?${word}\\b(?!\\s+(?:fees?|charges?|limits?|issues?|problems?|errors?|bugs?))`,
      'i'
    );
    const match = normalizedText.match(negRe);
    if (!match) continue;
    const withoutNeg = normalizedText.replace(match[0], ' '.repeat(match[0].length));
    if (new RegExp(`\\b${word}\\b`, 'i').test(withoutNeg)) {
      topics.add(word);
    }
  }
  return topics;
}

export function isExactQuote(normalizedRequest: string, quote: string): boolean {
  const q = normalizeForProof(quote).trim();
  if (!q) return false;
  return normalizedRequest.includes(q);
}

/**
 * Check if a candidate quote is vague, instruction-like, or contradicted by the text.
 */
export function isQuoteAmbiguousOrContradicted(
  quote: string,
  contradictedTopics: Set<string>
): string | null {
  if (INSTRUCTION_LIKE_RE.test(quote)) {
    return 'Instruction-like text is treated as plain text, not confirmed.';
  }
  const vague = quote.match(VAGUE_TERMS_RE);
  if (vague) {
    return `Contains vague or optional wording (“${vague[0]}”).`;
  }
  for (const topic of contradictedTopics) {
    if (new RegExp(`\\b${topic}\\b`, 'i').test(quote)) {
      return `The request contains conflicting statements about ${topic}.`;
    }
  }
  return null;
}

/**
 * Core ProofNeko invariant ("No proof, no Confirmed"):
 * A point remains Confirmed ONLY if it has at least one quote, EVERY quote is
 * an exact substring of the normalised request text, and the point/quotes are
 * neither vague, instruction-like, nor contradicted.
 * Otherwise it is downgraded to Unclear with an explicit reason.
 */
export function verifyPoint(
  point: Point,
  requestText: string,
  contradictedTopics?: Set<string>
): Point {
  if (point.status !== 'confirmed') {
    return point;
  }

  const normalized = normalizeForProof(requestText);
  const contradictions = contradictedTopics ?? findContradictionTopics(normalized);

  if (point.quotes.length === 0) {
    return {
      ...point,
      status: 'unclear',
      why: 'Downgraded: no supporting quote was found in the source text.',
    };
  }

  for (const rawQuote of point.quotes) {
    if (!isExactQuote(normalized, rawQuote)) {
      return {
        ...point,
        status: 'unclear',
        why: 'Downgraded: quote could not be matched verbatim in the source text.',
      };
    }
    const reason = isQuoteAmbiguousOrContradicted(normalizeForProof(rawQuote), contradictions);
    if (reason) {
      return {
        ...point,
        status: 'unclear',
        why: `Downgraded: ${reason}`,
      };
    }
  }

  const titleVague = point.title.match(VAGUE_TERMS_RE);
  if (titleVague) {
    return {
      ...point,
      status: 'unclear',
      why: `Downgraded: title uses vague or optional wording (“${titleVague[0]}”).`,
    };
  }

  return point;
}

/**
 * Verify all points against the source request text.
 * Never promotes any non-Confirmed point to Confirmed.
 */
export function verifyPoints(points: Point[], requestText: string): Point[] {
  const normalized = normalizeForProof(requestText);
  const contradicted = findContradictionTopics(normalized);
  return points.map((p) => verifyPoint(p, normalized, contradicted));
}

/**
 * Verify all points and return exact proof-audit counts showing how many
 * proposed Confirmed points stayed Confirmed vs were downgraded to Unclear.
 */
export function verifyPointsWithStats(
  points: Point[],
  requestText: string
): { points: Point[]; stats: ProofStats } {
  const normalized = normalizeForProof(requestText);
  const contradicted = findContradictionTopics(normalized);
  let verified = 0;
  let downgraded = 0;
  const out = points.map((p) => {
    const res = verifyPoint(p, normalized, contradicted);
    if (p.status === 'confirmed') {
      if (res.status === 'confirmed') verified++;
      else downgraded++;
    }
    return res;
  });
  return { points: out, stats: { verified, downgraded } };
}

/**
 * Verify scope-creep changes against the follow-up client message (and base brief).
 * Only items whose `quote` is an exact substring of the follow-up message pass.
 * Any `beforeQuote` that is not verbatim in the base brief is cleared.
 */
export function verifyScopeChanges(
  changes: ScopeChange[],
  newMessageText: string,
  baseBriefText: string
): ScopeChange[] {
  const normNew = normalizeForProof(newMessageText);
  const normBase = normalizeForProof(baseBriefText);
  const seen = new Set<string>();
  const out: ScopeChange[] = [];

  for (const c of changes) {
    const qNorm = normalizeForProof(c.quote).trim();
    if (!qNorm || !isExactQuote(normNew, qNorm)) continue;
    const dedupeKey = `${c.kind}:${qNorm.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const beforeQuote =
      c.beforeQuote && isExactQuote(normBase, c.beforeQuote) ? c.beforeQuote : '';
    out.push({
      ...c,
      beforeQuote,
      verified: true,
    });
  }
  return out;
}

/**
 * Verify reply updates (from pasted text or AI reply extraction):
 * Each update is accepted into the verified list ONLY if its quote is an exact
 * substring of the normalised reply text and its id references a real point.
 */
export function verifyReplyUpdates(
  updates: ReplyUpdate[],
  replyText: string,
  validPointIds: Set<string>
): Array<ReplyUpdate & { verified: boolean }> {
  const normalizedReply = normalizeForProof(replyText);
  const seen = new Set<string>();
  const out: Array<ReplyUpdate & { verified: boolean }> = [];
  for (const u of updates) {
    if (!validPointIds.has(u.id) || seen.has(u.id)) continue;
    const verified = isExactQuote(normalizedReply, u.quote);
    seen.add(u.id);
    out.push({ ...u, verified });
  }
  return out;
}
