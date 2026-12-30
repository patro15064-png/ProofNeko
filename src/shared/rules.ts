import type {
  CaseRecord,
  ConcreteProjectType,
  Point,
  ProjectType,
  ProofStats,
  ReplyDiffContradiction,
  ReplyDiffSupportedItem,
  ReplyProofDiff,
  Risk,
  ScopeChange,
} from './schema';
import {
  INSTRUCTION_LIKE_RE,
  VAGUE_TERMS_RE,
  findContradictionTopics,
  isExactQuote,
  isQuoteAmbiguousOrContradicted,
  normalizeForProof,
  verifyPoints,
  verifyPointsWithStats,
  verifyReplyUpdates,
  verifyScopeChanges,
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
    'Can you share an example of the look or style you want',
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
    'Which exact items must be in the first version',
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
  /\?|\b(how\s+(?:to|do|can|should|would)|what\s+(?:is|are|should|do|does)|can\s+you|could\s+you|help\s+me|teach\s+me|show\s+me|explain|guide|web(?:site|page|app)?|site|app(?:lication)?|page|pages|screen|screens|logo|brand(?:ing| identity)?|design|redesign|revamp|ui|ux|figma|wireframe|mockup|prototype|build|rebuild|make|create|develop|code|implement|integrate|integration|migrat(?:e|ion)|deploy|launch|host(?:ing)?|setup|set up|configure|automat(?:e|ion)|workflow|need|require|looking for|hiring|quote|proposal|scope|brief|project|product|saas|mvp|store|shop|e-?commerce|checkout|cart|payment|stripe|booking|calendar|system|portal|cms|wordpress|shopify|webflow|react|next\.?js|flutter|dashboard|software|admin|crm|poster|flyer|brochure|banner|thumbnail|deck|slides|illustration|packaging|video|animation|portfolio|platform|tool|bot|chatbot|api|webhook|docker|script|cli|postgres(?:ql)?|pipeline|etl|microservice|cron|scraper|endpoints?|graphql|sdk|backend|frontend|database|server|feature|features|deliverable|deliverables|deadline|budget|client|login|signup|auth|analytics|seo|car|vehicle|hardware|robot|drone|furniture|remodel|renovat(?:e|ion)|install(?:ation)?|repair|event|conference|wedding|workshop|campaign|marketing|podcast|course|book|research|audit|consult(?:ing)?|custom|business|startup|studio|start|sell(?:ing)?|market|garden|farm|grow|open(?:ing)?|plan(?:ning)?|draw|sketch|paint|illustrate|write|edit|cook|bake|learn|study|prepare|clean|record|film|translate|convert|calculate|compare|review|test|compose|shoot|print|sew|assemble|fabricat(?:e|ion)|schedule|manage|organize|organise|coordinate|host|festival|concert|meetup|seminar|gala|fundraiser|charity|marathon|5k|tournament|tune|training|train\s+(?:a|an|my|our|the|your|staff|employees|team|model)|tutor(?:ing)?|coach(?:ing)?|restore|upgrade|replace|fix|wanna|help|engineer(?:ing)?|circuit(?:s|ry)?|schematics?|enclosures?|telemetry|pcb|firmware|sensors?|iot|microcontrollers?|kicad|autocad|cad|floor\s*plans?|architecture|architectural|3d\s+(?:model|artist|rig|character)|blender|unity|bookkeep(?:er|ing)|reconcil(?:e|iation)|soundtracks?|chiptune|audio\s+tracks?)\b/i;

const OPTIONAL_MARKER_RE = /\b(maybe|might|possibly|probably|not sure|if possible|perhaps|optional(?:ly)?|or maybe|could also)\b/i;

const REQUIREMENT_VERB_RE =
  /\b(need|want|wanna|should|must|require|requires|please|can you|could you|how to|build|rebuild|make|create|design|redesign|revamp|replace|upgrade|develop|add|include|includes|have|with|provide|will|allow|allows|show|shows|support|supports|integrate|automate|migrat(?:e|ion)|deploy|launch|host|hosted|deliver|deliverables?|use|using|looking for|hiring|budget|deadline|target|organize|organise|plan|shoot|edit|write|draw|sketch|paint|illustrate|manufacture|assemble|fabricat(?:e|ion)|sell(?:ing)?|set up|start|train(?:ing)?|tutor(?:ing)?|compose|translate|audit|prepare|restore|engineer|architect|draft|reconcile|rig|model|unwrap)\b/i;

const CONCRETE_DELIVERABLE_NOUN_RE =
  /\b(web ?site|web ?app|landing page|mobile app|android app|ios app|e-?commerce|store|shop|portal|dashboard|cms|crm|api|chatbot|logo|poster|flyer|brochure|banner|thumbnail|prototype|wireframe|mockup|branding|pitch deck|car|vehicle|robot|drone|furniture|video|podcast|event|conference|wedding|workshop|drawing|sketch|illustration|painting)\b/i;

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

const SHARED_CORE_GAPS: GapDef[] = [
  G(
    'Deadline',
    new RegExp(DATE_RE.source + '|\\b(quickly|soon|asap|urgent)', 'i'),
    2,
    'The schedule cannot be planned',
    'What date do you need it by'
  ),
  G(
    'Definition of done',
    /\b(done when|acceptance|sign[- ]?off|approve|approved|finished when|success|criteria|milestone|handoff|inspection|tested)/i,
    2,
    'Nobody can tell when the work is finished',
    'How will we know the work is finished'
  ),
  G(
    'Responsibilities',
    /\b(responsible|we will|i will|you will|our team|handles?|owned by)\b/i,
    1,
    'Tasks may fall between people',
    'Who is responsible for each part'
  ),
];

const DIGITAL_CONTENT_GAP = G(
  'Content owner',
  /\b(content|copy|photos?|images?|assets?|illustrations?|videos?|text will|we will (write|provide|send)|provided by)\b/i,
  3,
  'Launch may be blocked',
  'Who provides the text and images'
);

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
    DIGITAL_CONTENT_GAP,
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
    DIGITAL_CONTENT_GAP,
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
  Software: [
    G(
      'Inputs and outputs',
      /\b(endpoint|endpoints|schema|json|csv|webhook|trigger|input|output|payload|commands?|routes?)\b/i,
      3,
      'The system behaviour cannot be specified',
      'What inputs, triggers, and outputs must this system support'
    ),
    G(
      'Tech stack and environment',
      /\b(python|node|typescript|go|rust|java|aws|cloudflare|docker|linux|postgres|redis|sqlite|mysql|env|server)\b/i,
      2,
      'Code may not fit your infrastructure',
      'Which language, runtime, or hosting environment must it run on'
    ),
    G(
      'Access and credentials',
      /\b(api key|oauth|token|auth|credentials|permissions|roles|public|private)\b/i,
      2,
      'Integration or security setup may stall',
      'What authentication, permissions, or API credentials are required'
    ),
    G(
      'Error handling and scale',
      /\b(rate limit|retry|error|logging|volume|requests per|concurrent|sla|uptime)\b/i,
      2,
      'Edge cases or load may break it',
      'What expected traffic volume, retries, or failure handling are needed'
    ),
  ],
  Media: [
    G(
      'Duration and quantity',
      /\b(\d+\s?(?:sec|secs|seconds|min|mins|minutes|hours?|words|episodes|clips|posts))\b/i,
      3,
      'Production scope is unknown',
      'How long or how many pieces do you need'
    ),
    G(
      'Format and resolution',
      /\b(1080p|4k|mp4|mov|16:9|9:16|vertical|horizontal|youtube|reels|tiktok|instagram|shorts|aspect ratio)\b/i,
      2,
      'Deliverables may need re-exporting',
      'Which platform aspect ratio and file format do you need'
    ),
    G(
      'Raw footage and script',
      /\b(footage|script|voiceover|music|b-roll|raw files|we will send|provided by)\b/i,
      3,
      'Production cannot start without source material',
      'Are you providing the script, raw footage, or voiceover'
    ),
    G(
      'Revision rounds',
      /\b(revisions?|rounds?|edits|cuts)\b/i,
      2,
      'Edits may keep dragging on',
      'How many rounds of edits are included'
    ),
  ],
  Physical: [
    G(
      'Build type and purpose',
      /\b(prototype|scale model|rc|full[- ]size|production|restoration|custom|kit|electric|ev|gas|hybrid|indoor|outdoor|commercial|personal)\b/i,
      3,
      'The wrong type or scale may be built',
      'Is this a full-size functional build, prototype, restoration, or model, and what is its intended use'
    ),
    G(
      'Specifications and dimensions',
      /\b(\d+\s?(?:mm|cm|m|ft|in|kg|lbs|hp|kw|cc|v|w|mph|km\/h)|dimensions?|weight|capacity|range|speed|power|specs|materials?)\b/i,
      3,
      'Materials and engineering cannot be estimated',
      'What exact dimensions, capacity, performance specs, and materials are required'
    ),
    G(
      'Parts and materials sourcing',
      /\b(parts|materials|components|chassis|donor|supplied|procure|wood|steel|aluminum|carbon|battery|kit provided)\b/i,
      3,
      'Costs and lead times are unknown',
      'Are parts and materials already supplied, or must they be sourced and included'
    ),
    G(
      'Safety and compliance',
      /\b(street[- ]legal|certified|certification|safety|inspection|standards?|code|permit|warranty|load test)\b/i,
      2,
      'The build may fail inspection or be unsafe',
      'What safety, legal, or inspection standards must the finished build pass'
    ),
    G(
      'Budget range',
      /\b(\$|usd|eur|inr|rs|£|budget|cost|under \d|around \d)\b/i,
      2,
      'Scope and material quality cannot be matched to cost',
      'What budget range or parts cost ceiling are you working within'
    ),
  ],
  Event: [
    G(
      'Guest count and audience',
      /\b(\d+[\s-]?(?:people|persons?|guests?|attendees?|participants?|students?|members?|seats?|tickets?|riders?|runners?|cyclists?|players?|volunteers?|donors?|founders?|visitors?|delegates?|learners?|employees?|staff|engineers?|developers?|designers?|managers?|teachers?|doctors?|nurses?|artists?|clients?|customers?|partners?|family\s+members?|families|spectators?|adults?|couples?|kids|children)|audience|invitees)\b/i,
      3,
      'Logistics and capacity cannot be planned',
      'How many people or guests are expected'
    ),
    G(
      'Venue or location',
      /\b(venue|location|city|online|virtual|zoom|hall|hotel|outdoor|address)\b/i,
      3,
      'Space and AV needs are unknown',
      'Where will it take place (physical venue or online), and is it booked'
    ),
    G(
      'Schedule and run of show',
      /\b(schedule|agenda|hours|days|morning|evening|speakers|catering|av|stage)\b/i,
      2,
      'Key vendors or timings may be missed',
      'What schedule, program items, or vendor services must be included'
    ),
    G(
      'Budget range',
      /\b(\$|usd|eur|inr|rs|£|budget|cost)\b/i,
      2,
      'Vendors cannot be shortlisted',
      'What total budget range is approved'
    ),
  ],
  General: [
    G(
      'Exact deliverables',
      /\b(deliverables?|includes?|consists of|outputs?|scope|tasks?|phases?|milestones?)\b/i,
      3,
      'The scope cannot be estimated',
      'What exact deliverables or outputs do you expect at completion'
    ),
    G(
      'Requirements and specs',
      /\b(specs?|specifications?|constraints?|requirements?|standards?|size|format|quantity|volume)\b/i,
      3,
      'Key requirements may be assumed wrongly',
      'What specific requirements, constraints, or standards must be met'
    ),
    G(
      'Inputs and materials',
      /\b(provide|supplied|assets|materials|data|access|documents?|resources)\b/i,
      2,
      'Work may stall waiting for inputs',
      'What materials, access, or information will you provide upfront'
    ),
    G(
      'Budget range',
      /\b(\$|usd|eur|inr|rs|£|budget|cost)\b/i,
      2,
      'Expectations on depth and quality may not match',
      'What budget range or cost constraints apply'
    ),
  ],
};

interface ContextGapRule {
  trigger: RegExp;
  covered: RegExp;
  gap: GapDef;
}

const CONTEXT_GAPS: ContextGapRule[] = [
  {
    trigger: /\b(car|cars|vehicle|truck|motorcycle|bike|ev|buggy|kart)\b/i,
    covered: /\b(street[- ]legal|off[- ]road|track|race|show|rc|scale|3d|game|model|prototype|ev|electric|hybrid|gas|diesel)\b/i,
    gap: G(
      'Powertrain and road use',
      /a^/,
      3,
      'Drivetrain and legal rules depend on intended use',
      'What drivetrain (electric, hybrid, gas) and type (street-legal, track, off-road, prototype, or scale model) is this'
    ),
  },
  {
    trigger: /\b(payment|stripe|paypal|checkout|cart|e-?commerce|store|shop|billing|subscription)\b/i,
    covered: /\b(currency|usd|eur|inr|gbp|tax|vat|gst|shipping|refund|webhook|one[- ]time|recurring)\b/i,
    gap: G(
      'Payment and checkout rules',
      /a^/,
      2,
      'Checkout flows fail without tax, currency, and billing rules',
      'Which currencies, payment methods, and shipping or tax rules must checkout support'
    ),
  },
  {
    trigger: /\b(login|sign[- ]?in|auth|users?|accounts?|roles?|admin)\b/i,
    covered: /\b(oauth|google|sso|magic link|email\/password|password|2fa|mfa|rbac|admin|viewer|member)\b/i,
    gap: G(
      'User roles and login method',
      /a^/,
      2,
      'Permissions or sign-in method may be built wrong',
      'Which user roles exist and how should users sign in (email/password, Google/SSO, etc.)'
    ),
  },
  {
    trigger: /\b(migrat(?:e|ion)|redesign|revamp|rebuild|replace|upgrade)\b/i,
    covered: /\b(export|import|redirect|keep|preserve|existing data|downtime|backup|current url|current site)\b/i,
    gap: G(
      'Existing data and migration',
      /a^/,
      3,
      'Live data, URLs, or history could be lost during cutover',
      'What existing system, data, or URLs must be migrated or preserved'
    ),
  },
  {
    trigger: /\b(chatbot|ai|llm|agent|rag|assistant|automation)\b/i,
    covered: /\b(knowledge base|docs|pdf|fallback|human handoff|accuracy|latency|hallucination|guardrail)\b/i,
    gap: G(
      'Data sources and fallback',
      /a^/,
      2,
      'The assistant may answer outside approved sources',
      'Which data sources should it use and what should happen when it cannot answer'
    ),
  },
  {
    trigger: /\b(draw|drawing|sketch|paint|painting|illustrate)\b/i,
    covered: /\b(pencil|ink|digital|watercolor|acrylic|cartoon|realistic|anime|line art|step[- ]by[- ]step|beginner|kids)\b/i,
    gap: G(
      'Art style and medium',
      /a^/,
      3,
      'Drawing technique depends on style, medium, and skill level',
      'What style (realistic, cartoon, step-by-step), medium (pencil, digital, paint), and skill level do you want'
    ),
  },
  {
    trigger: /\b(draw|drawing|sketch|paint|painting|illustrate)\b/i,
    covered: /\b(scene|together|separate|side[- ]by[- ]side|portrait|full[- ]body|background|pose)\b/i,
    gap: G(
      'Composition and detail',
      /a^/,
      2,
      'Layout changes how subjects are drawn',
      'Should they be drawn together in one scene or separately, and as full-body or simple outlines'
    ),
  },
];

export function detectDomain(text: string): ConcreteProjectType {
  // Ignore instruction-like sentences so prompt injection cannot hijack domain detection
  const cleaned = text
    .split(/\n+|(?<=[.!?])\s+/)
    .filter((s) => !INSTRUCTION_LIKE_RE.test(s))
    .join(' ');
  const t = cleaned.trim() || text;
  const hasWebWord = /\b(web ?site|web ?page|landing page|(?:contact|about|pricing|home|faq|menu|checkout|booking|signup|login)\s+(?:form\s+)?page|contact\s+form|e-?commerce|shopify(?!\s+(?:(?:order|sales|product|customer)\s+)?(?:webhooks?|api|json|graphql|data|export|orders?|rest|sync|connector|sdk|etl))|woocommerce(?!\s+(?:(?:order|sales|product|customer)\s+)?(?:webhooks?|api|json|rest|data|export|sync))|wordpress|webflow|portal|cms|blog|portfolio|domain|(?:web|cloud|site|shared|vps)\s+hosting|hosting\s+(?:provider|plan|setup|account|server)|domain\s+and\s+hosting|seo|html\s+(?:page|site|template)|checkout)\b/i.test(t);
  const isDataPipelineOrBot =
    /\b(python|etl|pipeline|scraper|scrape|webhooks?|cron|cli|sdk|bigquery|snowflake|airflow|kafka|microservice|daemon|docker|unit tests?|cloudflare worker|n8n|zapier|make\.com|automated\s+workflow|workflow\s+automation)\b/i.test(t) &&
    !/\b(build|create|redesign|revamp|launch|migrate(?:\s+our)?)\s+(?:a\s+|an\s+|our\s+|the\s+)?(?:[a-z]+\s+){0,2}(?:web ?site|web ?page|landing page|storefront|online\s+store|store|shop|theme|portal|blog)\b/i.test(t);
  const hasSiteWord =
    /(?<!\b(?:on|off)[- ])(?<!\b(?:construction|camp|job|work|build|charger|charging|parking|solar|field|land|property|industrial|physical|test|survey|branch|school|farm|project|warehouse)\s)\bsite\b(?!\s+(?:study|survey|visit|assessment|inspection|selection|plan|audit|analysis|walk|prep|safety|manager|engineer))/i.test(
      t
    );
  const hasOnlineShop = /\b(online\s+(?:store|shop)|e-?commerce\s+(?:store|shop)|shopify\s+(?:store|shop)|woocommerce\s+(?:store|shop)|web\s+store)\b/i.test(t);
  const hasBrickShop = /\b(?:coffee|bakery|barber|gift|repair|pet|flower|bike|auto|print|book|wood|machine|pawn|thrift|tea|ice\s+cream|pizza|donut|sandwich|cake|shoe|watch|flower|floral)\s+shop\b/i.test(t);
  const hasMobileApp = /\b(mobile app|android|ios|iphone|ipad|react native|flutter|apk|ipa|mobile application|mobile ui|kiosk app|desktop app)\b/i.test(t);
  const isSupplierResearch =
    /\b(?:audit|source|compar(?:e|ing)|vet|evaluate|negotiate|research|review|supply chain|procurement|logistics|moq)\b.{0,50}\b(?:packaging|suppliers?|vendors?|manufacturers?)\b/i.test(
      t
    ) || /\bpackaging\s+(?:suppliers?|vendors?|manufacturers?|waste|costs?|terms?)\b/i.test(t);
  const hasEventVerb = /\b(?:organi[sz]e|coordinate|host|hosting)\b|\bplan\s+(?:an?|the|our|my|\d+)/i.test(t);
  const hasMediaProdVerb =
    /\b(edit(?:ing)?|film(?:ing)?|shoot(?:ing)?|record(?:ing)?|produc(?:e|ing|tion)|animat(?:e|ion|ing)|mix(?:ing)?|master(?:ing)?|voiceover|narrat(?:e|ion)|compose|documentary|reel|reels|clips?)\b/i.test(
      t
    );
  const hasMediaDeliverable =
    /\b(videos?|animations?|reels?|youtube|podcasts?|films?|tiktoks?|documentaries|(?:tv|video|radio|ad|brand|product|animated|30[- ]?sec(?:ond)?|60[- ]?sec(?:ond)?)\s+commercials?|commercial\s+(?:video|spot|ad|shoot|edit|film|production)|documentary|voiceovers?|audio edit|shoot|color grade|jingles?|melody|music\s+tracks?|soundtracks?)\b/i.test(
      t
    ) &&
    !hasWebWord &&
    !hasSiteWord;
  const isMediaForApp =
    hasMediaProdVerb &&
    hasMediaDeliverable &&
    !/\b(?:build|develop|code|create|make|revamp|redesign|ship|launch)\b.{0,30}\b(?:mobile\s+app|android|ios|app)\b/i.test(t);
  const hasDesignDeliverable =
    !isSupplierResearch &&
    /\b(logo|poster|flyer|brochure|banner|thumbnail|brand(?:ing)?|brand\s+colou?rs?|identity|figma|(?:adobe\s+)?illustrator|indesign|photoshop|canva|ui kit|ui\/ux|ux\/ui|mockup|wireframe|prototype|illustrat(?:e|ion|ions)|artwork|label\s+artwork|packaging|(?:bottle|product|wine|food|jar|can|box|label)\s+labels?|(?:box|bottle|cup|can|product)\s+sleeves?|business card|letterhead|infographic|postcard|sticker(?:s|\s+sheet)?|pitch deck|slide deck|graphic design|cover art|book cover|album cover|signage|print[- ]ready)\b/i.test(
      t
    ) &&
    !hasWebWord &&
    !hasSiteWord &&
    !hasOnlineShop;

  if (hasMobileApp && !isMediaForApp) {
    return 'App';
  }
  if (isMediaForApp) {
    return 'Media';
  }
  if (
    isDataPipelineOrBot &&
    !hasSiteWord &&
    !hasOnlineShop
  ) {
    return 'Software';
  }
  if (
    /\b(car|cars|vehicle|truck|motorcycle|bike|go[- ]?kart|ev build|engine|chassis|robot|drone(?!\s+(?:footage|aerial|clips?|video|shots?|reel|edit|photography|filming))|hardware|pcb|electronics|circuit(?:s|ry)?|schematics?|enclosure|telemetry|iot|firmware|esp32|stm32|lorawan|arduino|sensors?|kicad|autocad|architectural\s+floor\s*plans?|floor\s*plans?|3d print|furniture|cabinet|table(?!\s+(?:runner|cloth|cover|tent|card|seating|chart|layout|sheet|row|column|data|sql|html))|desk|chair|stool|wardrobe|dresser|credenza|countertop|workbench|kitchen|bathroom|garage|pergola|patio|gazebo|greenhouse|trellis|railing|stair(?:s|case)|gate|(?:wood(?:en)?|cedar|timber|composite|patio|backyard|garden|outdoor|pool|raised|redwood|trex|porch|rooftop)\s+deck|deck\s+(?:build|construction|railing|stairs?|boards?|extension|repair|replacement|refinish)|fence|shed|coop|bookshelf|shelf|bench|piano|rooftop solar|renovat(?:e|ion)|remodel|fabricat(?:e|ion)|assemble|welded|weld|solar[- ]powered|irrigation|booth(?!\s+(?:backdrop|banner|graphics?|design|signage|display|art|artwork|flyer))|cargo\s+bike|rack|workshop build|machine|prototype hardware)\b/i.test(
      t
    ) &&
    !(hasMediaProdVerb && hasMediaDeliverable) &&
    !hasWebWord &&
    !hasSiteWord &&
    !/\b(3d model|blender|game|workshop\s+for)\b/i.test(t)
  ) {
    return 'Physical';
  }
  if (
    /\b(event|conference|hackathon|wedding|seminar|meetup|concert|festival|party|gala|workshop|fundraiser|5k|charity\s+(?:run|walk|event|gala|dinner|night|auction)|trivia\s+night|dinner|luncheon|reception|ceremony|celebration|race|tournament|expo|summit|demo\s+day|townhall|symposium|retreat|banquet)\b/i.test(t) &&
    !hasWebWord &&
    !hasSiteWord &&
    (hasEventVerb || (!hasMediaDeliverable && !hasDesignDeliverable))
  ) {
    return 'Event';
  }
  if (hasMediaDeliverable && !/\b(app|software|platform)\b/i.test(t) && (hasMediaProdVerb || !hasDesignDeliverable)) {
    return 'Media';
  }
  if (
    /\b(api|endpoints?|graphql|rest\s+api|schema\s+validation|csv\s+(?:export|output|parser|import)|json\s+(?:export|output|schema)|backend|microservice|webhook|bot|chatbot|scraper|scrape|automation|workflow\s+automation|automated\s+workflow|cli|script|database|pipeline|integration|github actions|docker|python|typescript|node\.?js|rust|zapier|n8n)\b/i.test(
      t
    ) &&
    !hasWebWord &&
    !hasSiteWord &&
    !hasOnlineShop
  ) {
    return 'Software';
  }
  if (hasDesignDeliverable) {
    return 'Design';
  }
  if (/\b(apps?)\b/i.test(t) && !hasWebWord && !hasSiteWord) {
    return 'App';
  }
  if (
    hasWebWord ||
    hasSiteWord ||
    hasOnlineShop ||
    (/\b(store|shop)\b/i.test(t) && !hasBrickShop) ||
    /\bsaas\b/i.test(t)
  ) {
    return 'Website';
  }
  return 'General';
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
  const isHowToQuestion = /^\s*(?:how\s+(?:to|do|can)|what\s+(?:is|are|should)|teach\s+me|explain)\b/i.test(text);
  const candidates: GapDef[] = [...DOMAIN_GAPS[type]];
  for (const rule of CONTEXT_GAPS) {
    if (rule.trigger.test(text) && !rule.covered.test(text)) {
      if (rule.gap.title === 'Powertrain and road use') {
        const idx = candidates.findIndex((c) => c.title === 'Build type and purpose');
        if (idx >= 0) candidates.splice(idx, 1);
      }
      if (!candidates.some((c) => normKey(c.title) === normKey(rule.gap.title))) {
        candidates.push(rule.gap);
      }
    }
  }
  candidates.push(...SHARED_CORE_GAPS);

  const filtered = isHowToQuestion
    ? candidates.filter(
        (g) =>
          g.title !== 'Budget range' &&
          g.title !== 'Responsibilities' &&
          g.title !== 'Inputs and materials' &&
          g.title !== 'Deadline'
      )
    : candidates;

  const missing = filtered
    .filter((g) => !g.re.test(text))
    .map((g) => makePoint('missing', g.title, [], g.risk, g.impact, g.question, 'The request never says this.'));

  return missing;
}

const NON_ENGLISH_STOPWORDS_RE =
  /\b(necesito|sitio|pagina|catalogo|productos|para|una|las|los|del|que|por|quiero|hola|merci|bonjour|pour|avec|une|des|veux|besoin|ich|und|mit|eine|einen|nicht|brauche|preciso|uma|com|nao|obrigado|ciao|vorrei|grazie|pagina)\b/gi;
const ENGLISH_STOPWORDS_RE =
  /\b(the|and|for|with|need|want|build|our|you|your|this|that|from|have|will|can|should|please|we|my|must)\b/gi;

export function checkRequestProblem(text: string): string {
  if (text.length < 20) return 'Too short. Write at least 20 characters.';
  if (text.length > 8000) return 'Too long. The limit is 8,000 characters and nothing is cut silently.';
  const letters = text.match(/\p{L}/gu) || [];
  if (letters.length === 0 || letters.filter((c) => /[a-z]/i.test(c)).length < letters.length * 0.7) {
    return 'This language is not supported yet. English comes first.';
  }
  const nonEnHits = (text.match(NON_ENGLISH_STOPWORDS_RE) || []).length;
  const enHits = (text.match(ENGLISH_STOPWORDS_RE) || []).length;
  if (nonEnHits >= 3 && enHits <= 1) {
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
    .replace(
      /^\s*(?:\[[^\]]*\]|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s*\d{1,2}:\d{2}\s*(?:am|pm)?\s*-?\s*|\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*-?\s*|\d{1,2}:\d{2}\s*(?:am|pm)?)\s*/i,
      ''
    )
    .replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '')
    .replace(/^[A-Z][\w .'-]{0,24}(?:\([^)]{1,18}\))?:\s*/, '')
    .trim();
  const isBullet = /^\s*(?:[-•*]|\d+[.)])\s+/.test(before);
  return { text: cleaned, isBullet };
}

const TITLE_TIMESTAMP_RE =
  /^\s*(?:\[[^\]]*\]|\(\d{1,2}:\d{2}[^)]*\)|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s*\d{1,2}:\d{2}\s*(?:am|pm)?\s*-?\s*|\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*-?\s*|\d{1,2}:\d{2}\s*(?:am|pm)?\s*-?\s*)\s*/i;
const TITLE_SPEAKER_RE =
  /^(?:(?:client|you|me|customer|user|sender)\s*(?:\([^)]{1,18}\))?:\s*)/i;
const GREETING_ONLY_RE =
  /^(?:hi|hello|hey|yo|sup|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|ty|thx|ok|okay|k|sure|yes|no|yep|nope|cool|great|got\s+it|sounds\s+good)[.!,\s]*$/i;

/**
 * Derive a clean, editable case title from raw request text or chat threads.
 * Strips timestamps and speaker prefixes, prefers substantive Client/non-You
 * lines in chat threads, skips greetings and short lines, and falls back to
 * "{ProjectType} brief".
 */
const EMAIL_HEADER_RE =
  /^(?:from|to|cc|bcc|reply-to|sender|subject|date|return-path|received|message-id|mime-version|content-type|content-transfer-encoding|dkim-signature|authentication-results|x-[a-z0-9-]+)\s*:/i;

function isCsvHeaderRow(line: string): boolean {
  if (!line.includes(',')) return false;
  const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  if (cols.length < 3) return false;
  return cols.every((c) => /^[a-z][a-z0-9_ -]{0,20}$/i.test(c) && c.split(/\s+/).length <= 2);
}

export function deriveCaseTitle(text: string, type: ConcreteProjectType, maxLen = 80): string {
  const normalized = normalizeForProof(text);
  const thread = extractAnalysisText(normalized);
  const candidateSources = thread.isChatThread ? [thread.analysisText, normalized] : [normalized];
  for (const src of candidateSources) {
    for (const rawLine of src.split('\n')) {
      const trimmedRaw = rawLine.trim();
      if (!trimmedRaw || EMAIL_HEADER_RE.test(trimmedRaw) || isCsvHeaderRow(trimmedRaw)) continue;
      let line = trimmedRaw;
      // Peel stacked chat prefixes like "[10:02 am] Client: (10:02) ..."
      for (let i = 0; i < 4; i++) {
        const next = line
          .replace(/^\s*>\s*/, '')
          .replace(TITLE_TIMESTAMP_RE, '')
          .replace(TITLE_SPEAKER_RE, '')
          .replace(/^[A-Z][\w .'-]{0,24}(?:\([^)]{1,18}\))?:\s*/, '')
          .trim();
        if (next === line) break;
        line = next;
      }
      line = line.replace(/\s+/g, ' ').trim();
      if (!line || GREETING_ONLY_RE.test(line)) continue;
      if (INSTRUCTION_LIKE_RE.test(line)) continue;
      if (line.length < 20) continue;
      if (line.length <= maxLen) return line;
      const cut = line.slice(0, maxLen - 1);
      const lastSpace = cut.lastIndexOf(' ');
      const trimmed = lastSpace >= Math.floor(maxLen * 0.6) ? cut.slice(0, lastSpace) : cut;
      return `${trimmed.replace(/[,;:\s-]+$/, '')}…`;
    }
  }
  return `${type} brief`;
}

export interface ThreadIntakeResult {
  isChatThread: boolean;
  analysisText: string;
}

const SELF_SPEAKER_RE = /^(?:you|me|freelancer|myself|agent|support|team)\s*(?:\([^)]{1,18}\))?:/i;
const EXPLICIT_CHAT_SPEAKER_RE = /^(?:client|you|me|customer|user|sender|buyer|freelancer|agent|support)\s*(?:\([^)]{1,18}\))?:/i;
const STRUCTURED_LABEL_RE =
  /^(?:goal|budget|deadline|timeline|scope|deliverables?|requirements?|features?|notes?|summary|overview|subject|title|project(?:\s+overview)?|context|target|platform|pages?|stack|hosting|content|audience|background|workflow|core\s+workflow|customer\s+visibility|visibility|operations(?:\s+team\s+notes)?|quality(?:\s*&\s*rollout)?|rollout|architecture|objectives?|constraints?|acceptance|criteria|metrics?|security|performance|footnote(?:\s+from[^:]+)?|appendix|integrations?|authentication|deployment|testing|warranty|maintenance|schedule|risks?|assumptions?|questions?)\s*:/i;
const CHAT_LINE_DETECT_RE =
  /^\s*(?:(?:\[[^\]]+\]|\(\d{1,2}:\d{2}[^)]*\)|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s*\d{1,2}:\d{2}\s*(?:am|pm)?\s*-?|\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*-?)\s*)?(?:(?:client|you|me|customer|user|sender|buyer|freelancer|agent|support)\s*(?:\([^)]{1,18}\))?:|[A-Z][a-z]{1,18}(?:\s+\([^)]{1,18}\))?:\s*)/i;

/**
 * Thread-aware chat intake: detects chat threads and selects substantive
 * Client / non-You messages for analysis while keeping the full original
 * paste as source of truth for quote verification and the source paper.
 */
export function extractAnalysisText(rawText: string): ThreadIntakeResult {
  const normalized = normalizeForProof(rawText);
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
  let chatLineCount = 0;
  let timestampedChatCount = 0;
  let explicitSpeakerCount = 0;
  let unprefixedSubstantiveCount = 0;
  const substantiveClientLines: string[] = [];

  for (const line of lines) {
    const withoutQuote = line.replace(/^\s*>\s*/, '').trim();
    const withoutTs = withoutQuote.replace(TITLE_TIMESTAMP_RE, '').trim();
    const hadTimestamp = withoutTs !== withoutQuote;
    const isChatLine = CHAT_LINE_DETECT_RE.test(line);
    if (!isChatLine) {
      if (!GREETING_ONLY_RE.test(withoutQuote) && !EMAIL_HEADER_RE.test(withoutQuote) && withoutQuote.length >= 12) {
        unprefixedSubstantiveCount++;
      }
      continue;
    }
    if (!hadTimestamp && (STRUCTURED_LABEL_RE.test(withoutTs) || EMAIL_HEADER_RE.test(withoutTs))) {
      continue;
    }
    chatLineCount++;
    if (hadTimestamp) timestampedChatCount++;
    if (EXPLICIT_CHAT_SPEAKER_RE.test(withoutTs)) explicitSpeakerCount++;
    if (SELF_SPEAKER_RE.test(withoutTs)) continue;
    let body = withoutTs;
    for (let i = 0; i < 3; i++) {
      const next = body
        .replace(TITLE_TIMESTAMP_RE, '')
        .replace(TITLE_SPEAKER_RE, '')
        .replace(/^[A-Z][\w .'-]{0,24}(?:\([^)]{1,18}\))?:\s*/, '')
        .trim();
      if (next === body) break;
      body = next;
    }
    const clean = body.replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 6 || GREETING_ONLY_RE.test(clean)) continue;
    substantiveClientLines.push(clean);
  }

  const isChatThread =
    chatLineCount >= 2 &&
    (timestampedChatCount >= 1 || explicitSpeakerCount >= 1 || unprefixedSubstantiveCount === 0);
  if (isChatThread && substantiveClientLines.length > 0) {
    return { isChatThread: true, analysisText: substantiveClientLines.join('\n') };
  }
  return { isChatThread, analysisText: normalized };
}

function formatClauseTitle(clause: string): string {
  const trimmed = clause
    .replace(/^(?:we|i)\s+(?:need|want|require)\s+(?:(?:you\s+)?to\s+)?|^(?:please|can you|could you|how\s+to)\s+/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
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

  for (const w of findContradictionTopics(normalizedText)) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stem = /(?:sms|cms|gps|sso|saas|rss|css|js|ts|ios)$/i.test(w)
      ? escaped
      : w.length >= 5 && w.endsWith('s')
        ? escaped.slice(0, -1) + 's?'
        : escaped + 's?';
    const noMatch = normalizedText.match(
      new RegExp(
        `\\b(no|without|(?:don['’]?t|do not) (?:need|want)|skip|drop|cancel|remove|exclude)\\s+(?:an?\\s+|the\\s+)?(?:[a-z][a-z0-9-]{1,20}\\s+){0,2}${stem}\\b(?!\\s+(?:fees?|charges?|limits?|issues?|problems?|errors?|bugs?))`,
        'i'
      )
    );
    if (!noMatch) continue;
    const start = noMatch.index ?? 0;
    const masked =
      normalizedText.slice(0, start) + ' '.repeat(noMatch[0].length) + normalizedText.slice(start + noMatch[0].length);
    const other = masked.match(new RegExp(`[^.\\n]*\\b${stem}\\b[^.\\n]*`, 'i'));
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
    ...new Set((normalizedText.match(/\b(website|app|logo|poster|video|car|event)\b/gi) || []).map((x) => x.toLowerCase())),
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
 * When AI already supplied domain-tailored `missing` questions, rule-side
 * boilerplate `missing` gaps are not blindly stacked on top, while rule-side
 * safety warnings (contradictions, dates, vague words, injections) are preserved.
 */
export function mergeAndVerifyPointsWithStats(
  aiPoints: Point[],
  rulePoints: Point[],
  requestText: string
): { points: Point[]; stats: ProofStats } {
  const aiCheck = verifyPointsWithStats(aiPoints, requestText);
  const verifiedRules = verifyPoints(rulePoints, requestText);
  const aiHasMissing = aiCheck.points.some((p) => p.status === 'missing');
  const merged: Point[] = [];
  const seenKeys = new Set<string>();

  for (const p of aiCheck.points) {
    const key = `${p.status}:${normKey(p.title)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(p);
  }

  for (const p of verifiedRules) {
    if (aiHasMissing && p.status === 'missing') continue;
    const key = `${p.status}:${normKey(p.title)}`;
    const looseKey = normKey(p.title);
    if (seenKeys.has(key) || (p.status === 'missing' && seenKeys.has(`missing:${looseKey}`))) {
      continue;
    }
    seenKeys.add(key);
    merged.push(p);
  }

  return { points: verifyPoints(merged, requestText), stats: aiCheck.stats };
}

export function mergeAndVerifyPoints(aiPoints: Point[], rulePoints: Point[], requestText: string): Point[] {
  return mergeAndVerifyPointsWithStats(aiPoints, rulePoints, requestText).points;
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

const REPLY_TOPIC_HINTS: ReadonlyArray<[RegExp, RegExp]> = [
  [
    /\b(budget|cost|price|range|ceiling)\b/i,
    /(?:[$£€]|\b(?:usd|eur|inr|gbp|rs\.?)\b|\b\d[\d,]*\s*(?:k|m|usd|eur|inr|gbp|dollars?|rupees?|euros?|pounds?)\b|\bbudget\b(?!\s+(?:cut|cuts))\s+(?:is|range|around|under|about|up\s+to|of|ceiling|cap|limit|flexible|tight|fixed))/i,
  ],
  [/\b(deadline|date|schedule|timeline|when)\b/i, new RegExp(DATE_RE.source + '|\\b(week|month|days?|q[1-4]|asap|soon)\\b', 'i')],
  [/\b(powertrain|drivetrain|electric|gas|hybrid|street|road|track)\b/i, /\b(electric|ev|hybrid|gas|diesel|petrol|street|track|off[- ]?road|prototype|scale|rc)\b/i],
  [/\b(parts|materials|components|inputs|supplied|sourcing|glossary)\b/i, /\b(parts|materials|chassis|donor|glossary|suppl(?:y|ied)|procure|sourced|we will|buy|included|documents?)\b/i],
  [/\b(brand assets|brand colou?rs?|fonts|palette|typography)\b/i, /\b(brand\s+colou?rs?|brand\s+assets?|fonts?|typography|palette|logo\s+file|guidelines)\b/i],
  [/\b(platform|android|ios|mobile|phone)\b/i, /\b(android|ios|iphone|ipad|web|cross[- ]platform|mobile|desktop|responsive)\b/i],
  [/\b(format|formats|size|sizes|dimensions)\b/i, /\b(png|svg|pdf|figma|jpg|jpeg|mp4|mov|1080p|4k|16:9|9:16|px|cm|mm)\b/i],
  [/\b(hosting|domain|deploy|server|stack|environment)\b/i, /\b(host(?:ing|ed)?|domains?|cloudflare|vercel|netlify|aws|godaddy|namecheap|dns)\b/i],
  [/\b(content|copy|images|footage|script|assets)\b/i, /\b(content|copy|text|photos?|images?|assets?|script|footage|provide|send)\b/i],
  [/\b(done|finished|acceptance|safety|compliance|inspection)\b/i, /\b(done when|finished|approved|tested|passed|inspection|street[- ]legal|certified|safety)\b/i],
  [/\b(login|sign[- ]in|auth|roles|accounts)\b/i, /\b(login|sign[- ]?in|google|sso|email|password|admin|role|account|no login)\b/i],
];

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
    .filter((s) => s.length >= 2 && !INSTRUCTION_LIKE_RE.test(s));

  const rawUpdates: Array<{ id: string; answer: string; quote: string }> = [];
  const usedQuotes = new Set<string>();

  for (const pt of openPoints) {
    const ptText = `${pt.title} ${pt.question}`;
    const titleWords = normKey(ptText)
      .split(' ')
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

    let matchedClause = '';
    for (const [ptRe, replyRe] of REPLY_TOPIC_HINTS) {
      if (ptRe.test(ptText)) {
        const hit = clauses.find((c) => !usedQuotes.has(c) && replyRe.test(c));
        if (hit) {
          matchedClause = hit;
          break;
        }
      }
    }

    if (!matchedClause) {
      let bestScore = 0;
      for (const c of clauses) {
        if (usedQuotes.has(c)) continue;
        const hits = titleWords.filter((w) => {
          const escW = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`\\b${escW}\\b`, 'i').test(c);
        }).length;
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

  // If the user pasted a short direct answer to a single open question, match it verbatim
  if (rawUpdates.length === 0 && openPoints.length === 1 && clauses.length >= 1) {
    const direct = normalized.trim().slice(0, 1000);
    if (direct && !INSTRUCTION_LIKE_RE.test(direct) && isExactQuote(normalized, direct)) {
      rawUpdates.push({ id: openPoints[0].id, answer: direct, quote: direct });
    }
  }

  const validIds = new Set(openPoints.map((p) => p.id));
  return verifyReplyUpdates(rawUpdates, normalized, validIds)
    .filter((u) => u.verified)
    .map(({ id, answer, quote }) => ({ id, answer, quote }));
}

export interface ReadinessVerdict {
  level: 'not_ready' | 'needs_clarification' | 'ready';
  label: string;
  summary: string;
}

/**
 * Deterministic readiness stamp derived strictly from current brief points.
 */
export function getReadinessVerdict(points: Point[]): ReadinessVerdict {
  const open = sortOpenPoints(points);
  const highOpen = open.filter((p) => p.risk === 3).length;
  const hasContradiction = open.some((p) => p.title.toLowerCase().includes('contradiction') || p.title.toLowerCase().includes('conflicting dates'));

  if (highOpen > 0 || hasContradiction) {
    return {
      level: 'not_ready',
      label: 'Not ready to start',
      summary: `${highOpen} high-risk open item${highOpen === 1 ? '' : 's'}${hasContradiction ? ' and a conflict' : ''} should be resolved before work begins.`,
    };
  }
  if (open.length > 0) {
    return {
      level: 'needs_clarification',
      label: 'Needs clarification',
      summary: `${open.length} open question${open.length === 1 ? '' : 's'} remain to confirm.`,
    };
  }
  return {
    level: 'ready',
    label: 'Ready to confirm',
    summary: 'No open decisions remain. Review carefully before approving.',
  };
}

export interface PreFlightHints {
  vagueWords: string[];
  dates: string[];
  contradictions: string[];
  hasInjection: boolean;
}

/**
 * Instant 100% local pre-flight scan shown live while typing/pasting on #/new.
 */
export function getPreFlightHints(text: string): PreFlightHints {
  const norm = normalizeForProof(text);
  if (!norm.trim()) {
    return { vagueWords: [], dates: [], contradictions: [], hasInjection: false };
  }
  const vagueFound = new Set<string>();
  for (const [re] of VAGUE_PATTERNS) {
    re.lastIndex = 0;
    for (const m of norm.matchAll(re)) {
      vagueFound.add(m[0].toLowerCase());
    }
  }
  DATE_RE.lastIndex = 0;
  const dates = [...new Set((norm.match(DATE_RE) || []).map((d) => d.trim()))];
  const contradictions = [...findContradictionTopics(norm)];
  const hasInjection = INSTRUCTION_LIKE_RE.test(norm);
  return {
    vagueWords: [...vagueFound].slice(0, 6),
    dates: dates.slice(0, 4),
    contradictions,
    hasInjection,
  };
}

const DROP_RE = /\b(drop|remove|skip|cancel|no longer need|don['’]?t need|do not need|cut|without|scrap)\b/i;
const CHANGE_RE = /\b(change|switch|replace|move|push|pull|instead|update|earlier|later|extend|shorten|bump|now want|make it)\b/i;
const NEW_SCOPE_RE = /\b(also|add|plus|extra|new|include|can we get|one more|bonus|btw|by the way|forgot to mention|would love|need)\b/i;
const SCOPE_MATCH_STOPWORDS = new Set([
  ...STOPWORDS,
  'drop', 'dropped', 'remove', 'removed', 'skip', 'skipped', 'cancel', 'cancelled',
  'scrap', 'without', 'longer', 'change', 'changed', 'switch', 'replace', 'move',
  'moved', 'push', 'pull', 'instead', 'update', 'earlier', 'later', 'extend',
  'shorten', 'bump', 'want', 'make', 'also', 'plus', 'extra', 'include', 'more',
  'bonus', 'mention', 'forgot', 'would', 'love', 'actually', 'just', 'only',
  'still', 'from', 'into', 'over', 'some', 'both', 'each', 'launch', 'event',
  'project', 'build', 'work', 'site', 'using', 'keep', 'turn', 'give', 'take',
  'page', 'pages', 'form', 'forms', 'list', 'card', 'cards', 'item', 'items',
  'feature', 'features', 'section', 'option', 'view', 'screen', 'module', 'mode',
  'plan', 'flow', 'part', 'step', 'text', 'data', 'info', 'file', 'files',
]);

/**
 * Deterministic local fallback for the Scope-Creep Detector.
 * Compares a follow-up client message against the original brief text & points.
 * Every emitted change keeps a verbatim quote verified against `newMessageText`.
 */
export function detectScopeCreepWithRules(
  baseText: string,
  basePoints: Array<{ id: string; status: Point['status']; title: string }>,
  newMessageText: string
): ScopeChange[] {
  const normBase = normalizeForProof(baseText);
  const normBaseLow = normBase.toLowerCase();
  const normNew = normalizeForProof(newMessageText);
  const baseDates = new Set((normBase.match(DATE_RE) || []).map((d) => d.toLowerCase()));
  DATE_RE.lastIndex = 0;

  const lines = normNew
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) => stripLinePrefix(s).text)
    .filter((s) => s.length >= 6);

  const candidates: ScopeChange[] = [];

  for (const s of lines) {
    if (/^(hi|hello|hey|thanks|thank you|cheers|regards|sounds good|ok|okay)\b.{0,24}$/i.test(s)) continue;
    DATE_RE.lastIndex = 0;
    const newDates = [...(s.match(DATE_RE) || [])];
    DATE_RE.lastIndex = 0;
    const unseenDate = newDates.find((d) => !baseDates.has(d.toLowerCase()));

    if (DROP_RE.test(s)) {
      const dropSubject = s.replace(DROP_RE, ' ');
      const dropWords = normKey(dropSubject).split(' ').filter((w) => w.length >= 4 && !SCOPE_MATCH_STOPWORDS.has(w));
      const matchedPt = basePoints.find((p) => {
        const keyWords = normKey(p.title).split(' ').filter((w) => w.length >= 4 && !SCOPE_MATCH_STOPWORDS.has(w));
        return keyWords.some((w) => dropWords.includes(w));
      });
      candidates.push({
        id: makeId(),
        kind: 'dropped',
        title: matchedPt ? `Dropped: ${matchedPt.title}` : `Removed: ${s.slice(0, 72)}`,
        quote: s,
        beforeQuote: matchedPt && normBaseLow.includes(matchedPt.title.toLowerCase()) ? matchedPt.title : '',
        risk: 3,
        impact: 'Removes or contradicts previously stated scope',
        question: `Confirm whether to drop this: ${s.slice(0, 120)}`,
        verified: false,
        addedToBrief: false,
      });
      continue;
    }

    if (unseenDate && baseDates.size > 0) {
      const origDate = [...baseDates][0];
      const origMatch = normBase.match(new RegExp(origDate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))?.[0] ?? '';
      candidates.push({
        id: makeId(),
        kind: 'changed',
        title: `Deadline changed to ${unseenDate}`,
        quote: s,
        beforeQuote: origMatch,
        risk: 3,
        impact: 'Changes the agreed schedule',
        question: `Confirm the new target date (${unseenDate}) and what changes to fit it`,
        verified: false,
        addedToBrief: false,
      });
      continue;
    }

    if (CHANGE_RE.test(s)) {
      candidates.push({
        id: makeId(),
        kind: 'changed',
        title: s.slice(0, 80),
        quote: s,
        beforeQuote: '',
        risk: 2,
        impact: 'May alter existing work or require rework',
        question: `Does this replace the earlier requirement: ${s.slice(0, 120)}`,
        verified: false,
        addedToBrief: false,
      });
      continue;
    }

    if (NEW_SCOPE_RE.test(s) || !normBaseLow.includes(s.toLowerCase().slice(0, Math.min(24, s.length)))) {
      const words = normKey(s).split(' ').filter((w) => w.length >= 4 && !STOPWORDS.has(w));
      const overlap = words.length > 0 ? words.filter((w) => normBaseLow.includes(w)).length / words.length : 1;
      if (overlap < 0.7 || NEW_SCOPE_RE.test(s)) {
        candidates.push({
          id: makeId(),
          kind: 'new',
          title: formatClauseTitle(s) || s.slice(0, 80),
          quote: s,
          beforeQuote: '',
          risk: 2,
          impact: 'Adds extra work beyond the original brief',
          question: `Is this new item included in this version: ${s.slice(0, 120)}`,
          verified: false,
          addedToBrief: false,
        });
      }
    }
  }

  return verifyScopeChanges(candidates, normNew, normBase);
}

export type BoundaryTone = 'casual' | 'firm' | 'formal';
export type BoundaryChannel = 'plain' | 'whatsapp' | 'email';

function isAssumptionPoint(p: Point): boolean {
  return p.status !== 'confirmed' && (Boolean(p.isAssumption) || (p.status === 'added' && Boolean(p.answer)));
}

/**
 * Deterministic client reply proof diff (F3):
 * Compares a pasted client reply against current brief points and returns:
 * 1) newlySupported: open items with a verbatim quote found in the reply (never auto-promoted to Confirmed)
 * 2) stillOpen: remaining open items not backed by the reply
 * 3) contradictsConfirmed: reply clauses negating or clashing with prior Confirmed items (showing both quotes)
 */
export function verifyReplyAgainstBrief(replyText: string, points: Point[]): ReplyProofDiff {
  const normReply = normalizeForProof(replyText).trim();
  const replyContradictions = findContradictionTopics(normReply);
  const openPoints = sortOpenPoints(points);
  const openInput = openPoints.map((p) => ({ id: p.id, title: p.title, question: p.question }));
  const extracted = normReply ? extractReplyWithRules(normReply, openInput) : [];

  // Detect contradictions against prior stated points FIRST so conflicted clauses are flagged honestly.
  // Also inspect non-injection unclear quotes (e.g. a clause with an explicit date that was downgraded for an unrelated contradiction)
  // for deadline shifts so changing "2027-06-01" to "2027-07-15" is never missed.
  const contradictsConfirmed: ReplyDiffContradiction[] = [];
  const priorPoints = points.filter(
    (p) =>
      p.quotes.length > 0 &&
      (p.status === 'confirmed' ||
        ((p.status === 'unclear' || p.status === 'added') && !INSTRUCTION_LIKE_RE.test(p.quotes[0] ?? '')))
  );
  const replyClauses = normReply
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) => stripLinePrefix(s).text)
    .filter((s) => s.length >= 4);

  const replyNegRe = new RegExp(
    DROP_RE.source + '|\\b(?:instead of|rather than|switch(?:ing)? from)\\b',
    'i'
  );
  const seenContraIds = new Set<string>();
  const contradictedQuotes = new Set<string>();
  for (const cp of priorPoints) {
    const priorQuote = cp.quotes[0] ?? '';
    if (!priorQuote) continue;
    const cpText = `${cp.title} ${cp.quotes.join(' ')}`;
    const cpKeywords = normKey(cpText)
      .split(' ')
      .filter((w) => w.length >= 4 && !SCOPE_MATCH_STOPWORDS.has(w));
    DATE_RE.lastIndex = 0;
    const priorDates = new Set((priorQuote.match(DATE_RE) || []).map((d) => d.toLowerCase()));
    DATE_RE.lastIndex = 0;

    for (const clause of replyClauses) {
      if (seenContraIds.has(cp.id)) break;
      DATE_RE.lastIndex = 0;
      const replyDates = (clause.match(DATE_RE) || []).map((d) => d.toLowerCase());
      DATE_RE.lastIndex = 0;
      const newConflictDate = replyDates.find((d) => priorDates.size > 0 && !priorDates.has(d));
      if (newConflictDate) {
        seenContraIds.add(cp.id);
        contradictedQuotes.add(clause);
        contradictsConfirmed.push({
          pointId: cp.id,
          pointTitle: cp.title,
          priorQuote,
          replyQuote: clause,
          topic: `deadline (${newConflictDate})`,
        });
        break;
      }

      if (cp.status !== 'confirmed') continue;
      if (replyNegRe.test(clause)) {
        const droppedText = clause.replace(replyNegRe, ' ');
        const droppedWords = normKey(droppedText)
          .split(' ')
          .filter((w) => w.length >= 4 && !SCOPE_MATCH_STOPWORDS.has(w));
        const matchedKeyword = cpKeywords.find((kw) =>
          droppedWords.some((dw) => dw === kw || (dw.startsWith(kw.slice(0, 4)) && kw.startsWith(dw.slice(0, 4))))
        );
        if (matchedKeyword && isExactQuote(normReply, clause)) {
          seenContraIds.add(cp.id);
          contradictedQuotes.add(clause);
          contradictsConfirmed.push({
            pointId: cp.id,
            pointTitle: cp.title,
            priorQuote,
            replyQuote: clause,
            topic: matchedKeyword,
          });
        }
      }
    }
  }

  const newlySupported: ReplyDiffSupportedItem[] = [];
  const supportedIds = new Set<string>();

  for (const hit of extracted) {
    const pt = points.find((p) => p.id === hit.id);
    if (!pt) continue;
    const conflictsPrior = contradictedQuotes.has(hit.quote) || [...contradictedQuotes].some((cq) => cq.includes(hit.quote));
    if (conflictsPrior && replyNegRe.test(hit.quote)) {
      continue;
    }
    const exactInReply = isExactQuote(normReply, hit.quote);
    const issue = exactInReply
      ? conflictsPrior
        ? 'Conflicts with a prior Confirmed item — resolve the contradiction below first.'
        : isQuoteAmbiguousOrContradicted(normalizeForProof(hit.quote), replyContradictions)
      : 'Quote is not verbatim in the client reply.';
    const canPromoteToConfirmed = exactInReply && issue === null;
    supportedIds.add(pt.id);
    newlySupported.push({
      pointId: pt.id,
      pointTitle: pt.title,
      quote: hit.quote,
      canPromoteToConfirmed,
      reason: canPromoteToConfirmed
        ? 'Verbatim reply quote passes proof checks (not auto-promoted).'
        : issue ?? 'Needs confirmation before treating as Confirmed.',
    });
  }

  const stillOpen = openPoints.filter((p) => !supportedIds.has(p.id)).map((p) => p.title);

  return {
    at: new Date().toLocaleString(),
    replyText: normReply,
    newlySupported,
    stillOpen,
    contradictsConfirmed,
  };
}

/**
 * Deterministic Boundary Pack / Change Order text builder.
 * Uses only verified case data — NEVER invents Confirmed quotes.
 * Keeps Assumptions strictly separate from Confirmed.
 */
export function buildBoundaryPack(
  c: Pick<CaseRecord, 'title' | 'points' | 'scopeChanges'>,
  tone: BoundaryTone,
  channel: BoundaryChannel
): string {
  const confirmed = c.points.filter((p) => p.status === 'confirmed');
  const assumptions = c.points.filter(isAssumptionPoint);
  const unconfirmed = c.points.filter((p) => p.status === 'unclear' || p.status === 'missing');
  const changes = c.scopeChanges ?? [];
  const openQs = sortOpenPoints(c.points).slice(0, 5);

  const intro =
    tone === 'casual'
      ? `Quick note to keep us aligned on "${c.title}" before moving ahead:`
      : tone === 'firm'
        ? `To prevent rework on "${c.title}", here is the exact scope boundary based on what we have in writing:`
        : `Thank you for your message regarding "${c.title}". Below is a summary of the current scope boundary based on our written request:`;

  const closing =
    tone === 'casual'
      ? 'Once we confirm the open items, we can lock this in and get rolling.'
      : tone === 'firm'
        ? 'Anything outside the confirmed items requires written agreement before work starts.'
        : 'Please confirm these points in writing so we can proceed without ambiguity.';

  const confirmedLines = confirmed.length
    ? confirmed
        .map((p) => {
          const q = p.quotes[0] ? ` — "${p.quotes[0]}"` : '';
          return `- ${p.title}${q}`;
        })
        .join('\n')
    : '- None confirmed with verbatim quotes yet.';

  const assumptionLines = assumptions.length
    ? assumptions
        .map((p) => `- ${p.title}${p.answer ? `: ${p.answer}` : ''} (Assumption — not in client source)`)
        .join('\n')
    : '';

  const changeLines = changes.length
    ? changes
        .map((sc) => {
          const kindLbl = sc.kind === 'new' ? 'New' : sc.kind === 'changed' ? 'Changed' : 'Dropped';
          return `- [${kindLbl}] ${sc.title} — "${sc.quote}"`;
        })
        .join('\n')
    : '';

  const outOfScopeLines = unconfirmed.length
    ? unconfirmed.map((p) => `- ${p.title} (${p.status === 'unclear' ? 'unclear' : 'missing'})`).join('\n')
    : '- No unconfirmed items listed.';

  const qLines = openQs.length
    ? openQs.map((p, i) => `${i + 1}. ${p.question.replace(/\?*$/, '')}?`).join('\n')
    : 'No open questions remaining.';

  const sections = [
    intro,
    `In scope (Confirmed):\n${confirmedLines}`,
    ...(assumptionLines ? [`Assumptions (not in client source — not Confirmed):\n${assumptionLines}`] : []),
    ...(changeLines ? [`Changes flagged from follow-up:\n${changeLines}`] : []),
    `Out of scope / needs separate agreement:\n${outOfScopeLines}`,
    `Open questions:\n${qLines}`,
    closing,
  ];

  const body = sections.join('\n\n');
  if (channel === 'whatsapp') {
    return body
      .replace(/^In scope \(Confirmed\):/m, '*In scope (Confirmed):*')
      .replace(/^Assumptions \(not in client source — not Confirmed\):/m, '*Assumptions (not in client source — not Confirmed):*')
      .replace(/^Changes flagged from follow-up:/m, '*Changes flagged from follow-up:*')
      .replace(/^Out of scope \/ needs separate agreement:/m, '*Out of scope / needs separate agreement:*')
      .replace(/^Open questions:/m, '*Open questions:*');
  }
  if (channel === 'email') {
    return `Subject: Scope boundary — ${c.title}\n\nHi,\n\n${body}\n\nBest,`;
  }
  return body;
}

/**
 * Deterministic Scope Certificate Markdown exporter.
 * Strictly separates Confirmed (label + verbatim quote only), Assumptions, Unclear, and Missing.
 */
export function buildScopeCertificateMarkdown(
  c: Pick<CaseRecord, 'title' | 'date' | 'type' | 'engine' | 'proofStats' | 'points' | 'approved' | 'scopeFrozenAt'>
): string {
  const confirmed = c.points.filter((p) => p.status === 'confirmed');
  const assumptions = c.points.filter(isAssumptionPoint);
  const unclear = c.points.filter((p) => p.status === 'unclear');
  const missing = c.points.filter((p) => p.status === 'missing');
  const openQs = sortOpenPoints(c.points).slice(0, 10);

  const engineLabel = c.engine === 'ai' ? 'AI + verified quotes' : 'Rules only';
  const confirmedCount = confirmed.length;
  const downgradedCount = unclear.filter((p) => p.why.startsWith('Downgraded:')).length;
  const proofLine =
    c.engine === 'ai'
      ? `Proof check: ${c.proofStats ? c.proofStats.verified : confirmedCount} kept Confirmed · ${c.proofStats ? c.proofStats.downgraded : downgradedCount} downgraded to Unclear`
      : 'Proof check: rules engine · quotes still verified locally';

  const confirmedBlock = confirmed.length
    ? confirmed
        .map((p) => `- **${p.title}** — "${p.quotes.join('" / "')}"`)
        .join('\n')
    : '- None.';

  const assumptionsBlock = assumptions.length
    ? assumptions
        .map((p) => `- **${p.title}** — ${p.answer || 'No details'} *(Assumption — not in source)*`)
        .join('\n')
    : '- None.';

  const unclearBlock = unclear.length
    ? unclear
        .map((p) => {
          const q = p.quotes.length ? ` — "${p.quotes.join('" / "')}"` : '';
          return `- **${p.title}**${q} (Reason: ${p.why || 'Needs clarification.'})`;
        })
        .join('\n')
    : '- None.';

  const missingBlock = missing.length
    ? missing
        .map((p) => `- **${p.title}** (Reason: ${p.why || 'The request never says this.'})`)
        .join('\n')
    : '- None.';

  const questionsBlock = openQs.length
    ? openQs.map((p, i) => `${i + 1}. ${p.question.replace(/\?*$/, '')}?`).join('\n')
    : '- No open questions remaining.';

  const approvalLine = c.approved
    ? `\n## Approval\n${c.approved} — timestamped record, not a legal signature.\n`
    : '';
  const freezeTime = c.scopeFrozenAt || c.approved;
  const freezeFooter = freezeTime
    ? `\n*Scope frozen at ${freezeTime}; timestamped record, not a legal signature.*\n`
    : '';

  return `# Scope Certificate — ${c.title}

- **Date:** ${c.date}
- **Project type:** ${c.type}
- **Engine:** ${engineLabel}
- **${proofLine}**

## Confirmed
${confirmedBlock}

## Assumptions (not in source)
${assumptionsBlock}

## Unclear
${unclearBlock}

## Missing
${missingBlock}

## Open questions
${questionsBlock}
${approvalLine}
---${freezeFooter}
*Disclaimer: Quote verification confirms that quoted words appear verbatim in the source text, not that they were understood correctly. This certificate is a scope record, not a legal signature or contract, and is not legal advice.*
`;
}

/**
 * Single combined Send Pack Markdown export (F6):
 * 1) Scope certificate content (real Confirmed quotes only)
 * 2) Open questions
 * 3) Boundary message text (deterministic template, no invented quotes)
 */
export function buildSendPackMarkdown(
  c: Pick<CaseRecord, 'title' | 'date' | 'type' | 'engine' | 'proofStats' | 'points' | 'approved' | 'scopeFrozenAt' | 'scopeChanges'>,
  tone: BoundaryTone = 'firm',
  channel: BoundaryChannel = 'plain'
): string {
  const cert = buildScopeCertificateMarkdown(c);
  const openQs = sortOpenPoints(c.points);
  const questionsText = openQs.length
    ? openQs.map((p, i) => `${i + 1}. ${p.question.replace(/\?*$/, '')}?`).join('\n')
    : '- No open questions remaining.';
  const boundaryText = buildBoundaryPack(c, tone, channel);
  const freezeTime = c.scopeFrozenAt || c.approved;
  const freezeNote = freezeTime
    ? `\n\n*Scope frozen at ${freezeTime}; timestamped record, not a legal signature.*`
    : '';

  return `${cert}

---

# Open Questions to Confirm
${questionsText}

---

# Boundary Message
${boundaryText}${freezeNote}
`;
}
