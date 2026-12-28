import type { ConcreteProjectType, Point, ProjectType, Risk } from './schema';
import { INSTRUCTION_LIKE_RE, verifyPoints } from './verify';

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
    /\b(done when|acceptance|sign[- ]?off|approve|finished when|success)/i,
    2,
    'Nobody can tell when the work is finished',
    'How will we know the work is finished'
  ),
  G(
    'Content owner',
    /\b(content|copy|photos?|images?|text will|we will (write|provide|send))/i,
    3,
    'Launch may be blocked',
    'Who provides the text and images'
  ),
  G(
    'Responsibilities',
    /\b(responsible|we will|i will|you will|our team|handles?)\b/i,
    1,
    'Tasks may fall between people',
    'Who is responsible for each part'
  ),
];

const DOMAIN_GAPS: Record<ConcreteProjectType, GapDef[]> = {
  Website: [
    G(
      'Pages and features',
      /\b(pages?|features?|home|about|contact|gallery|blog|form|checkout|cart|login)\b/i,
      3,
      'The work cannot be estimated',
      'Which pages and features do you need'
    ),
    G(
      'Mobile layout',
      /\b(mobile|phone|responsive)\b/i,
      2,
      'It may break on phones',
      'Must it work well on phones'
    ),
    G(
      'Hosting and domain',
      /\b(host|hosting|domain|deploy)/i,
      2,
      'The site may have nowhere to go live',
      'Do you already have a domain and hosting'
    ),
  ],
  App: [
    G(
      'Platforms',
      /\b(android|ios|iphone|web app|cross[- ]platform)\b/i,
      3,
      'The wrong platform may be built',
      'Android, iOS or both'
    ),
    G(
      'Core features',
      /\b(features?|booking|chat|payment|profile|dashboard|notification|search|form|screen)/i,
      3,
      'The work cannot be estimated',
      'What must a user be able to do'
    ),
    G(
      'Sign-in',
      /\b(log[- ]?in|sign[- ]?(in|up)|accounts?|auth)/i,
      2,
      'Data access is undecided',
      'Do users need accounts'
    ),
    G(
      'Data storage',
      /\b(database|store data|backend|server|save)/i,
      2,
      'Data may be lost or exposed',
      'What data must be saved'
    ),
  ],
  Design: [
    G(
      'Deliverable formats',
      /\b(png|svg|pdf|figma|jpe?g|print|formats?)\b/i,
      3,
      'Files may be unusable',
      'Which file formats do you need'
    ),
    G(
      'Sizes',
      /\b(a[345]|\d+\s?(px|cm|mm|in)\b|sizes?|dimensions?|banner)/i,
      2,
      'Work may need resizing',
      'What sizes do you need'
    ),
    G(
      'Brand assets',
      /\b(brand|colou?rs?|fonts?|logo file|guidelines)/i,
      1,
      'A design revision may be needed',
      'Do you have brand colours or fonts'
    ),
    G(
      'Revision rounds',
      /\b(revisions?|rounds?|changes)/i,
      2,
      'Changes may never end',
      'How many rounds of changes are included'
    ),
  ],
};

export function detectDomain(text: string): ConcreteProjectType {
  if (/\b(app|android|ios|mobile application)\b/i.test(text)) return 'App';
  if (
    /\b(logo|poster|flyer|brochure|design a|banner|thumbnail)\b/i.test(text) &&
    !/\b(web ?site|web ?page|landing page)\b/i.test(text)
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
  if (
    !/\b(web|site|app|page|logo|design|build|make|create|develop|need|want|project|store|shop|system|dashboard|software|poster|video|portfolio|platform|tool|bot|api)/i.test(
      text
    )
  ) {
    return 'This does not look like a project request, so no brief was created.';
  }
  return '';
}

export function analyzeWithRules(text: string, type: ConcreteProjectType): Point[] {
  const points: Point[] = [];
  const seenVague = new Set<string>();

  const sentences = text
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) =>
      s
        .replace(/^\s*(\[[^\]]*\]|\d{1,2}:\d{2}\s*(am|pm)?|[-•*]|\d+[.)])\s*/i, '')
        .replace(/^[A-Z][\w ]{0,20}:\s*/, '')
        .trim()
    )
    .filter(Boolean);

  for (const s of sentences) {
    if (/^(hi|hello|hey|thanks|thank you|regards|cheers)\b.{0,30}$/i.test(s)) continue;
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

    const isReq =
      /\b(need|want|should|must|require|please|can you|could you|build|make|create|design|develop|add|include|have|with|provide|will|allow|show|support)\b/i.test(
        s
      );

    let clean = s;
    for (const [re, title, risk, impact, question] of VAGUE_PATTERNS) {
      re.lastIndex = 0;
      for (const m of s.matchAll(re)) {
        clean = clean.replace(m[0], '');
        if (!seenVague.has(title)) {
          seenVague.add(title);
          points.push(
            makePoint('unclear', title, [m[0]], risk, impact, question, `“${m[0]}” can mean different things.`)
          );
        }
      }
    }

    clean = clean
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,!?])/g, '$1')
      .replace(/^(we|i)\s+(need|want)\s+(you to\s+)?|^(please|can you|could you)\s+/i, '')
      .replace(/[.!?;]+$/, '')
      .trim();

    if (isReq && clean.split(' ').length >= 3) {
      points.push(
        makePoint(
          'confirmed',
          clean[0].toUpperCase() + clean.slice(1, 90),
          [s],
          1,
          'Stated in the request',
          'Can you confirm: ' + clean.slice(0, 90),
          'These words appear in your source text.'
        )
      );
    }
  }

  DATE_RE.lastIndex = 0;
  const matchedDates = text.match(DATE_RE) || [];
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

  for (const w of ['login', 'payment', 'blog', 'chat', 'app']) {
    const noMatch = text.match(new RegExp(`\\b(no|without|(?:don['’]?t|do not) (?:need|want)|skip|drop)\\s+(?:an?\\s+|the\\s+)?${w}\\b`, 'i'));
    if (!noMatch) continue;
    const masked = text.replace(noMatch[0], ' '.repeat(noMatch[0].length));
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

  const kinds = [...new Set((text.match(/\b(website|app|logo|poster|video)\b/gi) || []).map((x) => x.toLowerCase()))];
  if (kinds.length > 1) {
    const kindQuotes = kinds
      .map((k) => text.match(new RegExp(`\\b${k}\\b`, 'i'))?.[0] ?? k);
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

  points.push(...domainGaps(text, type));

  return verifyPoints(points, text);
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
    // Keep rule-detected safety warnings (contradictions, instruction-like text, conflicting dates, several deliverables)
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
