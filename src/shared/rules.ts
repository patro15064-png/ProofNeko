import type { ConcreteProjectType, Point, ProjectType, Risk } from './schema';
import {
  CONTRADICTION_TOPICS,
  INSTRUCTION_LIKE_RE,
  VAGUE_TERMS_RE,
  isExactQuote,
  normalizeForProof,
  verifyPoints,
  verifyReplyUpdates,
} from './verify';

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const VAGUE_PATTERNS: ReadonlyArray<[RegExp, string, Risk, string, string]> = [
  [
    /\b(modern|clean|nice|beautiful|attractive|cool|sleek|elegant|premium|professional|fancy|pop|good[- ]looking|user[- ]friendly)\b/gi,
    'Visual style',
    2,
    'A design revision may be needed',
    'Can you share an example of the look you want',
  ],
  [
    /\b(quickly|soon|asap|urgent(?:ly)?|fast|immediately|in no time|shortly|next few days)\b/gi,
    'Deadline',
    2,
    'The schedule cannot be planned',
    'What exact date do you need this by',
  ],
  [
    /\b(simple|basic|easy|small|some|a few|several|etc\.?|and more|and so on|stuff|things)\b/gi,
    'Size of the work',
    2,
    'Scope can grow without agreement',
    'Which items must be in the first version',
  ],
  [
    /\b(cheap|affordable|reasonable|low[- ]cost)\b/gi,
    'Budget expectation',
    1,
    'Expectations may not match',
    'What budget range do you have in mind',
  ],
  [
    /\b(maybe|might|possibly|probably|not sure|if possible|perhaps|something like)\b/gi,
    'Optional or required',
    2,
    'You may build something unwanted',
    'Is this required or optional',
  ],
];

export const DATE_RE =
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}\b|\b\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?\b|\b(?:by|before|on|next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bin \d+ (?:days?|weeks?|months?)\b|\btomorrow\b/gi;

const PROJECT_HINT_RE =
  /\b(web(?:site|page|app)?|site|app(?:lication)?|page|pages|screen|screens|logo|brand(?:ing| identity)?|design|redesign|revamp|ui|ux|figma|wireframe|mockup|prototype|build|rebuild|make|create|develop|code|implement|integrate|integration|migrat(?:e|ion)|deploy|launch|host(?:ing)?|setup|configure|automat(?:e|ion)|workflow|need|require|looking for|hiring|quote|proposal|scope|brief|project|product|saas|mvp|store|shop|e-?commerce|checkout|cart|payment|stripe|booking|calendar|system|portal|cms|wordpress|shopify|webflow|react|next\.?js|flutter|dashboard|software|admin|crm|poster|flyer|brochure|banner|thumbnail|deck|slides|illustration|packaging|video|animation|portfolio|platform|tool|bot|chatbot|api|backend|frontend|database|server|feature|features|deliverable|deliverables|deadline|budget|client|login|signup|auth|analytics|seo)\b/i;

const OPTIONAL_MARKER_RE = /\b(maybe|might|possibly|probably|not sure|if possible|perhaps|optional(?:ly)?|or maybe|could also)\b/i;

const REQUIREMENT_VERB_RE =
  /\b(need|want|should|must|require|requires|please|can you|could you|build|make|create|design|redesign|revamp|develop|add|include|includes|have|with|provide|will|allow|allows|show|shows|support|supports|integrate|migrate|deploy|launch|host|hosted|deliver|deliverables?|use|using|looking for|hiring|budget|deadline|target)\b/i;

const CONCRETE_DELIVERABLE_NOUN_RE =
  /\b(web ?site|web ?app|landing page|mobile app|android app|ios app|e-?commerce|store|shop|portal|dashboard|cms|crm|api|chatbot|logo|poster|flyer|brochure|banner|thumbnail|prototype|wireframe|mockup|branding|pitch deck)\b/i;

interface GapDef {
  title: string;
  re: RegExp;
  risk: Risk;
  impact: string;
  question: string;
}

const G = (title: string, re: RegExp, risk: Risk, impact: string, question: string): GapDef => ({
  title,
  re,
  risk,
  impact,
  question,
});

const COMMON_GAPS: GapDef[] = [
  G(
    'Deadline',
    new RegExp(DATE_RE.source + '|\\b(quickly|soon|asap|urgent)', 'i'),
    2,
    'The schedule cannot be planned',
    'What date do you need it by'
  ),
  G(
    'Definition of done',
    /\b(done when|acceptance|sign[- ]?off|approve|approved|finished when|success|criteria|milestone|handoff)/i,
    2,
    'Nobody can tell when the work is finished',
    'How will we know the work is finished'
  ),
  G(
    'Content owner',
    /\b(content|copy|photos?|images?|assets?|illustrations?|videos?|text will|we will (write|provide|send)|provided by)\b/i,
    3,
    'Launch may be blocked',
    'Who provides the text and images'
  ),
  G(
    'Responsibilities',
    /\b(responsible|we will|i will|you will|our team|handles?|owned by)\b/i,
    1,
    'Tasks may fall between people',
    'Who is responsible for each part'
  ),
];

const DOMAIN_GAPS: Record<ConcreteProjectType, GapDef[]> = {
  Website: [
    G(
      'Pages and features',
      /\b(pages?|features?|home|about|contact|gallery|blog|form|checkout|cart|login|dashboard|landing|pricing|catalog|booking|search|portfolio|faq|menu|shop|store)\b/i,
      3,
      'The work cannot be estimated',
      'Which pages and features do you need'
    ),
    G(
      'Mobile layout',
      /\b(mobile|phone|responsive|tablet|screen sizes)\b/i,
      2,
      'It may break on phones',
      'Must it work well on phones'
    ),
    G(
      'Hosting and domain',
      /\b(host|hosting|hosted|domain|deploy|deployed|vercel|netlify|cloudflare|aws|shopify|wordpress|webflow|server|url|publish)\b/i,
      2,
      'The site may have nowhere to go live',
      'Do you already have a domain and hosting'
    ),
  ],
  App: [
    G(
      'Platforms',
      /\b(android|ios|iphone|ipad|web app|cross[- ]platform|react native|flutter|desktop)\b/i,
      3,
      'The wrong platform may be built',
      'Android, iOS or both'
    ),
    G(
      'Core features',
      /\b(features?|booking|chat|payment|checkout|profile|dashboard|notification|notifications|search|form|screen|screens|workflow|analytics)\b/i,
      3,
      'The work cannot be estimated',
      'What must a user be able to do'
    ),
    G(
      'Sign-in',
      /\b(log[- ]?in|sign[- ]?(in|up)|accounts?|auth|sso|oauth)\b/i,
      2,
      'Data access is undecided',
      'Do users need accounts'
    ),
    G(
      'Data storage',
      /\b(database|postgres|mysql|sqlite|mongodb|firebase|supabase|store data|backend|server|save|storage)\b/i,
      2,
      'Data may be lost or exposed',
      'What data must be saved'
    ),
  ],
  Design: [
    G(
      'Deliverable formats',
      /\b(png|svg|pdf|figma|sketch|ai|eps|psd|jpe?g|print|formats?|source files?)\b/i,
      3,
      'Files may be unusable',
      'Which file formats do you need'
    ),
    G(
      'Sizes',
      /\b(a[345]|\d+\s?(?:px|cm|mm|in)\b|sizes?|dimensions?|banner|resolution|aspect ratio)\b/i,
      2,
      'Work may need resizing',
      'What sizes do you need'
    ),
    G(
      'Brand assets',
      /\b(brand|colou?rs?|fonts?|typography|logo file|guidelines|palette)\b/i,
      1,
      'A design revision may be needed',
      'Do you have brand colours or fonts'
    ),
    G(
      'Revision rounds',
      /\b(revisions?|rounds?|changes|iterations?)\b/i,
      2,
      'Changes may never end',
      'How many rounds of changes are included'
    ),
  ],
};

export function detectDomain(text: string): ConcreteProjectType {
  if (/\b(app|apps|android|ios|iphone|ipad|mobile application|react native|flutter|apk|ipa|mobile ui)\b/i.test(text)) {
    return 'App';
  }
  if (
    /\b(logo|poster|flyer|brochure|design a|banner|thumbnail|brand(?:ing)?|identity|figma|ui\/ux|ux\/ui|mockup|wireframe|prototype|illustration|packaging|pitch deck|slide deck|graphic design)\b/i.test(
      text
    ) &&
    !/\b(web ?site|web ?page|landing page|e-?commerce|store|shop|portal)\b/i.test(text)
  ) {
    return 'Design';
  }
  return 'Website';
}

export function resolveType(text: string, type: ProjectType): ConcreteProjectType {
  return type === 'Auto' ? detectDomain(text) : type;
}

export function makePoint(
  status: Point['status'],
  title: string,
  quotes: string[],
  risk: Risk,
  impact: string,
  question: string,
  why: string
): Point {
  return {
    id: makeId(),
    status,
    title,
    quotes,
    risk,
    impact,
    question,
    why,
    answer: '',
    done: false,
    ask: false,
  };
}

export function domainGaps(text: string, type: ConcreteProjectType): Point[] {
  return [...DOMAIN_GAPS[type], ...COMMON_GAPS]
    .filter((g) => !g.re.test(text))
    .map((g) => makePoint('missing', g.title, [], g.risk, g.impact, g.question, 'The request never says this.'));
}

export function checkRequestProblem(text: string): string {
  if (text.length < 20) return 'Too short. Write at least 20 characters.';
  if (text.length > 8000) return 'Too long. The limit is 8,000 characters and nothing is cut silently.';
  const letters = text.match(/\p{L}/gu) || [];
  if (letters.length === 0 || letters.filter((c) => /[a-z]/i.test(c)).length < letters.length * 0.7) {
    return 'This language is not supported yet. English comes first.';
  }
  if (!PROJECT_HINT_RE.test(text)) {
    return 'This does not look like a project request, so no brief was created.';
  }
  return '';
}

function stripLinePrefix(line: string): { text: string; isBullet: boolean } {
  const before = line;
  const cleaned = line
    .replace(/^\s*>\s*/, '')
    .replace(/^\s*(?:\[[^\]]*\]|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s*\d{1,2}:\d{2}\s*(?:am|pm)?\s*-?\s*|\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*-?\s*|\d{1,2}:\d{2}\s*(?:am|pm)?)\s*/i, '')
    .replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '')
    .replace(/^[A-Z][\w .'-]{0,24}(?:\([^)]{1,18}\))?:\s*/, '')
    .trim();
  const isBullet = /^\s*(?:[-•*]|\d+[.)])\s+/.test(before);
  return { text: cleaned, isBullet };
}

function formatClauseTitle(clause: string): string {
  const trimmed = clause
    .replace(/^(we|i)\s+(need|want|require)\s+(you to\s+)?|^(please|can you|could you)\s+/i, '')
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/[.!?;,]+$/, '')
    .trim();
  if (!trimmed) return '';
  return trimmed[0].toUpperCase() + trimmed.slice(1, 90);
}

/**
 * Extract concrete non-vague sub-clauses from a sentence that contains vague wording.
 * Every returned quote is an exact verbatim substring of `sentence` (and thus of `text`).
 */
function extractConcreteClauses(sentence: string): string[] {
  const out: string[] = [];
  const rawParts = sentence.split(/\s*(?:[,;:]|\bwith\b|\bincluding\b|\bplus\b)\s*/i);
  for (const rawPart of rawParts) {
    const part = rawPart.replace(/[.!?]+$/, '').trim();
    if (!part || part.length < 4) continue;
    if (VAGUE_TERMS_RE.test(part) || OPTIONAL_MARKER_RE.test(part) || INSTRUCTION_LIKE_RE.test(part)) {
      // If a sub-part mixes optional/vague words with concrete items, never guess — leave it unclear.
      // Only check if the main noun deliverable itself appears cleanly outside vague words.
      const nounMatch = part.match(CONCRETE_DELIVERABLE_NOUN_RE);
      if (nounMatch && !OPTIONAL_MARKER_RE.test(part) && !VAGUE_TERMS_RE.test(nounMatch[0])) {
        out.push(nounMatch[0]);
      }
      continue;
    }
    const wordCount = part.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 2 || CONCRETE_DELIVERABLE_NOUN_RE.test(part)) {
      out.push(part);
    }
  }
  return [...new Set(out)];
}

export function analyzeWithRules(text: string, type: ConcreteProjectType): Point[] {
  const normalizedText = normalizeForProof(text);
  const points: Point[] = [];
  const seenVague = new Set<string>();
  const seenConfirmed = new Set<string>();

  const rawLines = normalizedText.split(/\n+/);
  const sentences: Array<{ text: string; isBullet: boolean }> = [];
  for (const line of rawLines) {
    const stripped = stripLinePrefix(line);
    if (!stripped.text) continue;
    const subs = stripped.text.split(/(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);
    for (const sub of subs) {
      sentences.push({ text: sub, isBullet: stripped.isBullet });
    }
  }

  for (const { text: s, isBullet } of sentences) {
    if (/^(hi|hello|hey|dear\b|thanks|thank you|regards|best regards|cheers)\b.{0,30}$/i.test(s)) continue;
    if (INSTRUCTION_LIKE_RE.test(s)) {
      points.push(
        makePoint(
          'unclear',
          'Instruction-like text, treated as plain text',
          [s],
          1,
          'It is not a requirement',
          'Is this part of the request',
          'Text inside a request never controls the analysis.'
        )
      );
      continue;
    }

    const isReq = REQUIREMENT_VERB_RE.test(s) || isBullet || CONCRETE_DELIVERABLE_NOUN_RE.test(s);

    let hasVague = false;
    for (const [re, title, risk, impact, question] of VAGUE_PATTERNS) {
      re.lastIndex = 0;
      for (const m of s.matchAll(re)) {
        hasVague = true;
        if (!seenVague.has(title)) {
          seenVague.add(title);
          points.push(
            makePoint('unclear', title, [m[0]], risk, impact, question, `“${m[0]}” can mean different things.`)
          );
        }
      }
    }

    if (!isReq) continue;

    if (!hasVague && !OPTIONAL_MARKER_RE.test(s)) {
      const title = formatClauseTitle(s);
      if (title && s.split(/\s+/).length >= 3) {
        const key = normKey(title);
        if (!seenConfirmed.has(key)) {
          seenConfirmed.add(key);
          points.push(
            makePoint(
              'confirmed',
              title,
              [s],
              1,
              'Stated in the request',
              'Can you confirm: ' + title,
              'These words appear verbatim in your source text.'
            )
          );
        }
      }
    } else {
      const clauses = extractConcreteClauses(s);
      for (const clause of clauses) {
        const title = formatClauseTitle(clause);
        if (!title) continue;
        const key = normKey(title);
        if (seenConfirmed.has(key)) continue;
        seenConfirmed.add(key);
        points.push(
          makePoint(
            'confirmed',
            title,
            [clause],
            1,
            'Stated in the request',
            'Can you confirm: ' + title,
            'These words appear verbatim in your source text.'
          )
        );
      }
    }
  }

  DATE_RE.lastIndex = 0;
  const matchedDates = normalizedText.match(DATE_RE) || [];
  const uniqueDates = [...new Set(matchedDates.map((d) => d.toLowerCase()))];
  if (uniqueDates.length > 1) {
    points.push(
      makePoint(
        'unclear',
        'Conflicting dates',
        matchedDates.slice(0, 3),
        3,
        'The wrong date may be planned',
        'Which date is correct',
        'More than one date is mentioned.'
      )
    );
  }

  for (const w of CONTRADICTION_TOPICS) {
    const noMatch = normalizedText.match(
      new RegExp(
        `\\b(no|without|(?:don['’]?t|do not) (?:need|want)|skip|drop)\\s+(?:an?\\s+|the\\s+)?${w}\\b(?!\\s+(?:fees?|charges?|limits?|issues?|problems?|errors?|bugs?))`,
        'i'
      )
    );
    if (!noMatch) continue;
    const masked = normalizedText.replace(noMatch[0], ' '.repeat(noMatch[0].length));
    const other = masked.match(new RegExp(`[^.\\n]*\\b${w}\\b[^.\\n]*`, 'i'));
    if (other) {
      points.push(
        makePoint(
          'unclear',
          `Contradiction about ${w}`,
          [noMatch[0], other[0].trim()],
          3,
          'The feature may be built or dropped wrongly',
          `Do you want ${w} or not`,
          'Two parts of the request disagree.'
        )
      );
    }
  }

  const kinds = [
    ...new Set((normalizedText.match(/\b(website|app|logo|poster|video)\b/gi) || []).map((x) => x.toLowerCase())),
  ];
  if (kinds.length > 1) {
    const kindQuotes = kinds.map((k) => normalizedText.match(new RegExp(`\\b${k}\\b`, 'i'))?.[0] ?? k);
    points.push(
      makePoint(
        'unclear',
        `Several deliverables: ${kinds.join(', ')}`,
        kindQuotes,
        2,
        'One brief may mix projects',
        'Are these one project or several, and which comes first',
        'More than one kind of work is named.'
      )
    );
  }

  points.push(...domainGaps(normalizedText, type));

  return verifyPoints(points, normalizedText);
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Merge AI-proposed points with deterministic rule points, deduplicating by
 * normalised title and overlapping quotes, then re-running quote verification.
 */
export function mergeAndVerifyPoints(aiPoints: Point[], rulePoints: Point[], requestText: string): Point[] {
  const verifiedAi = verifyPoints(aiPoints, requestText);
  const verifiedRules = verifyPoints(rulePoints, requestText);
  const merged: Point[] = [];
  const seenKeys = new Set<string>();

  for (const p of [...verifiedAi, ...verifiedRules]) {
    const key = `${p.status}:${normKey(p.title)}`;
    const looseKey = normKey(p.title);
    if (seenKeys.has(key) || (p.status === 'missing' && seenKeys.has(`missing:${looseKey}`))) {
      continue;
    }
    seenKeys.add(key);
    merged.push(p);
  }

  return verifyPoints(merged, requestText);
}

/**
 * Deterministic ordering of open decisions (missing, unclear, or flagged ask)
 * by risk descending, then status priority (missing before unclear), then title.
 */
export function sortOpenPoints(points: Point[]): Point[] {
  const statusRank: Record<Point['status'], number> = {
    missing: 0,
    unclear: 1,
    added: 2,
    confirmed: 3,
  };
  return points
    .filter((p) => p.status === 'missing' || p.status === 'unclear' || p.ask)
    .sort((a, b) => b.risk - a.risk || statusRank[a.status] - statusRank[b.status] || a.title.localeCompare(b.title));
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'that', 'this', 'what', 'which', 'when',
  'who', 'how', 'are', 'will', 'can', 'could', 'need', 'want', 'have', 'does', 'any',
]);

/**
 * Local deterministic fallback for pasted client replies when AI is unavailable.
 * Only proposes updates whose quote appears verbatim in the reply text.
 */
export function extractReplyWithRules(
  replyText: string,
  openPoints: Array<{ id: string; title: string; question: string }>
): Array<{ id: string; answer: string; quote: string }> {
  const normalized = normalizeForProof(replyText);
  const clauses = normalized
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  const rawUpdates: Array<{ id: string; answer: string; quote: string }> = [];
  const usedQuotes = new Set<string>();

  for (const pt of openPoints) {
    const titleWords = normKey(pt.title + ' ' + pt.question)
      .split(' ')
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

    let matchedClause = '';
    if (normKey(pt.title).includes('deadline') || normKey(pt.question).includes('date')) {
      DATE_RE.lastIndex = 0;
      matchedClause = clauses.find((c) => DATE_RE.test(c)) ?? '';
      DATE_RE.lastIndex = 0;
    }

    if (!matchedClause) {
      let bestScore = 0;
      for (const c of clauses) {
        if (usedQuotes.has(c)) continue;
        const cLow = normKey(c);
        const hits = titleWords.filter((w) => cLow.includes(w)).length;
        if (hits > bestScore) {
          bestScore = hits;
          matchedClause = c;
        }
      }
    }

    if (matchedClause && isExactQuote(normalized, matchedClause)) {
      usedQuotes.add(matchedClause);
      rawUpdates.push({
        id: pt.id,
        answer: matchedClause.slice(0, 1000),
        quote: matchedClause.slice(0, 1000),
      });
    }
  }

  const validIds = new Set(openPoints.map((p) => p.id));
  return verifyReplyUpdates(rawUpdates, normalized, validIds)
    .filter((u) => u.verified)
    .map(({ id, answer, quote }) => ({ id, answer, quote }));
}
