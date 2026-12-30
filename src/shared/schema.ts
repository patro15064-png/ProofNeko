import { z } from 'zod';

export const MAX_TEXT_LENGTH = 8000;
export const MIN_TEXT_LENGTH = 20;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_LINK_JSON_BYTES = 24 * 1024;

export const PointStatusSchema = z.enum(['confirmed', 'unclear', 'missing', 'added']);
export type PointStatus = z.infer<typeof PointStatusSchema>;

export const ProjectTypeSchema = z.enum([
  'Auto',
  'Website',
  'App',
  'Design',
  'Software',
  'Media',
  'Physical',
  'Event',
  'General',
]);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ConcreteProjectTypeSchema = z.enum([
  'Website',
  'App',
  'Design',
  'Software',
  'Media',
  'Physical',
  'Event',
  'General',
]);
export type ConcreteProjectType = z.infer<typeof ConcreteProjectTypeSchema>;

export const EngineSchema = z.enum(['ai', 'rules']);
export type Engine = z.infer<typeof EngineSchema>;

export const RiskSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Risk = z.infer<typeof RiskSchema>;

export const PointSchema = z.object({
  id: z.string().min(1).max(120),
  status: PointStatusSchema,
  title: z.string().min(1).max(300),
  quotes: z.array(z.string().max(1000)).max(10),
  risk: RiskSchema,
  impact: z.string().max(300),
  question: z.string().max(400),
  why: z.string().max(600),
  answer: z.string().max(2000).default(''),
  done: z.boolean().default(false),
  ask: z.boolean().default(false),
  isAssumption: z.boolean().optional(),
});
export type Point = z.infer<typeof PointSchema>;

export const ReplyAnswerSchema = z.object({
  id: z.string().min(1).max(120),
  a: z.string().max(2000),
  quote: z.string().max(1000).optional(),
  verified: z.boolean().optional(),
  source: z.enum(['link', 'paste']).optional(),
});
export type ReplyAnswer = z.infer<typeof ReplyAnswerSchema>;

export const ReplyPayloadSchema = z.object({
  case: z.string().min(1).max(120),
  answers: z.array(ReplyAnswerSchema).max(50),
  name: z.string().max(120).default(''),
  approve: z.boolean().default(false),
  at: z.string().max(120).default(''),
  source: z.enum(['link', 'paste']).optional(),
});
export type ReplyPayload = z.infer<typeof ReplyPayloadSchema>;

export const ClientPayloadSchema = z.object({
  case: z.string().min(1).max(120),
  title: z.string().max(200),
  exp: z.number().finite(),
  ok: z.array(z.string().max(300)).max(50),
  added: z.array(z.string().max(300)).max(50).optional(),
  q: z.array(z.tuple([z.string().min(1).max(120), z.string().max(400)])).max(20),
});
export type ClientPayload = z.infer<typeof ClientPayloadSchema>;

export const ScopeChangeKindSchema = z.enum(['new', 'changed', 'dropped']);
export type ScopeChangeKind = z.infer<typeof ScopeChangeKindSchema>;

export const ScopeChangeSchema = z.object({
  id: z.string().min(1).max(120),
  kind: ScopeChangeKindSchema,
  title: z.string().min(1).max(300),
  quote: z.string().min(1).max(1000),
  beforeQuote: z.string().max(1000).default(''),
  risk: RiskSchema,
  impact: z.string().max(300),
  question: z.string().max(400),
  verified: z.boolean().default(false),
  addedToBrief: z.boolean().default(false),
});
export type ScopeChange = z.infer<typeof ScopeChangeSchema>;

export const ProofStatsSchema = z.object({
  verified: z.number().int().min(0).max(500).default(0),
  downgraded: z.number().int().min(0).max(500).default(0),
});
export type ProofStats = z.infer<typeof ProofStatsSchema>;

export const MAX_SNAPSHOTS_PER_CASE = 10;

export const CaseSnapshotSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  at: z.string().max(80),
  title: z.string().max(200),
  type: ConcreteProjectTypeSchema,
  engine: EngineSchema,
  text: z.string().max(MAX_TEXT_LENGTH),
  points: z.array(PointSchema).max(120),
  proofStats: ProofStatsSchema.optional(),
  scopeChanges: z.array(ScopeChangeSchema).max(60).optional(),
  isScopeFreeze: z.boolean().optional(),
});
export type CaseSnapshot = z.infer<typeof CaseSnapshotSchema>;

export const ReplyDiffSupportedItemSchema = z.object({
  pointId: z.string().min(1).max(120),
  pointTitle: z.string().max(300),
  quote: z.string().min(1).max(1000),
  canPromoteToConfirmed: z.boolean(),
  reason: z.string().max(300),
});
export type ReplyDiffSupportedItem = z.infer<typeof ReplyDiffSupportedItemSchema>;

export const ReplyDiffContradictionSchema = z.object({
  pointId: z.string().min(1).max(120),
  pointTitle: z.string().max(300),
  priorQuote: z.string().max(1000),
  replyQuote: z.string().min(1).max(1000),
  topic: z.string().max(120),
});
export type ReplyDiffContradiction = z.infer<typeof ReplyDiffContradictionSchema>;

export const ReplyProofDiffSchema = z.object({
  at: z.string().max(80),
  replyText: z.string().max(MAX_TEXT_LENGTH),
  newlySupported: z.array(ReplyDiffSupportedItemSchema).max(50),
  stillOpen: z.array(z.string().max(300)).max(60),
  contradictsConfirmed: z.array(ReplyDiffContradictionSchema).max(30),
});
export type ReplyProofDiff = z.infer<typeof ReplyProofDiffSchema>;

export const SharePayloadSchema = z.object({
  v: z.literal(1).default(1),
  title: z.string().max(200),
  date: z.string().max(80),
  type: ConcreteProjectTypeSchema,
  engine: EngineSchema,
  proofLine: z.string().max(200),
  confirmed: z.array(z.object({ title: z.string().max(300), quote: z.string().max(500) })).max(50),
  questions: z.array(z.string().max(400)).max(20),
  assumptions: z.array(z.object({ title: z.string().max(300), answer: z.string().max(500) })).max(30),
  approved: z.string().max(120).optional(),
  scopeFrozenAt: z.string().max(80).optional(),
});
export type SharePayload = z.infer<typeof SharePayloadSchema>;

export const CaseRecordSchema = z.object({
  version: z.literal(1).default(1),
  engine: EngineSchema.default('rules'),
  id: z.string().min(1).max(120),
  title: z.string().max(200),
  date: z.string().max(80),
  text: z.string().max(MAX_TEXT_LENGTH),
  type: ConcreteProjectTypeSchema,
  points: z.array(PointSchema).max(120),
  edited: z.boolean().default(false),
  approved: z.string().max(120).default(''),
  scopeFrozenAt: z.string().max(80).optional(),
  before: z.array(PointSchema).max(120).nullable().default(null),
  reply: ReplyPayloadSchema.nullable().default(null),
  replyDiff: ReplyProofDiffSchema.optional(),
  proofStats: ProofStatsSchema.optional(),
  scopeChanges: z.array(ScopeChangeSchema).max(60).optional(),
  snapshots: z.array(CaseSnapshotSchema).max(MAX_SNAPSHOTS_PER_CASE).optional(),
  aiLocked: z.boolean().optional(),
  aiLockedDismissed: z.boolean().optional(),
});
export type CaseRecord = z.infer<typeof CaseRecordSchema>;

export const ApiErrorCodeSchema = z.enum([
  'bad_input',
  'too_long',
  'rate_limited',
  'ai_unavailable',
  'not_a_request',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const AnalyzeRequestSchema = z.object({
  text: z.string().min(MIN_TEXT_LENGTH).max(MAX_TEXT_LENGTH),
  type: ProjectTypeSchema,
  turnstileToken: z.string().max(4096).default(''),
  demo: z.boolean().optional(),
});

export const AiPointSchema = z.object({
  status: z.enum(['confirmed', 'unclear', 'missing']),
  title: z.string().min(1).max(300),
  quotes: z.array(z.string().max(1000)).max(10),
  risk: RiskSchema,
  impact: z.string().min(1).max(300),
  question: z.string().min(1).max(400),
  why: z.string().min(1).max(600),
});

export const AiAnalyzeOutputSchema = z.object({
  points: z.array(AiPointSchema).max(80),
});

export const AnalyzeResponseSchema = z.union([
  z.object({
    points: z.array(PointSchema).max(80),
    engine: EngineSchema.optional(),
    proofStats: ProofStatsSchema.optional(),
    provider: z.enum(['groq', 'workers-ai']).optional(),
  }),
  z.object({
    error: ApiErrorCodeSchema,
  }),
]);

export const DiffRequestSchema = z.object({
  baseText: z.string().max(MAX_TEXT_LENGTH),
  points: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        status: PointStatusSchema,
        title: z.string().max(300),
      })
    )
    .max(80),
  newText: z.string().min(5).max(MAX_TEXT_LENGTH),
  turnstileToken: z.string().max(4096).default(''),
});

export const AiDiffItemSchema = z.object({
  kind: ScopeChangeKindSchema,
  title: z.string().min(1).max(300),
  quote: z.string().min(1).max(1000),
  beforeQuote: z.string().max(1000).default(''),
  risk: RiskSchema,
  impact: z.string().max(300).default(''),
  question: z.string().max(400).default(''),
});

export const AiDiffOutputSchema = z.object({
  changes: z.array(AiDiffItemSchema).max(40),
});

export const DiffResponseSchema = z.union([
  z.object({
    changes: z.array(ScopeChangeSchema).max(40),
    engine: EngineSchema.optional(),
  }),
  z.object({
    error: ApiErrorCodeSchema,
  }),
]);

export const ReplyRequestSchema = z.object({
  text: z.string().min(1).max(MAX_TEXT_LENGTH),
  points: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        title: z.string().max(300),
        question: z.string().max(400),
      })
    )
    .max(50),
  turnstileToken: z.string().max(4096).default(''),
});

export const ReplyUpdateSchema = z.object({
  id: z.string().min(1).max(120),
  answer: z.string().min(1).max(1000),
  quote: z.string().min(1).max(1000),
});

export const ReplyResponseSchema = z.union([
  z.object({
    updates: z.array(ReplyUpdateSchema).max(40),
  }),
  z.object({
    error: ApiErrorCodeSchema,
  }),
]);

export const MAX_STORED_CASES = 200;
export const MAX_STORED_RAW_BYTES = 2 * 1024 * 1024;

/**
 * Safely parse and migrate stored cases from localStorage key `pn2`.
 * Invalid records are discarded instead of crashing the UI.
 */
export function parseStoredCases(raw: unknown): CaseRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: CaseRecord[] = [];
  for (const item of raw.slice(0, MAX_STORED_CASES)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = {
      version: 1,
      engine: 'rules',
      ...(item as Record<string, unknown>),
    };
    const parsed = CaseRecordSchema.safeParse(candidate);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

/**
 * Safely decode a base64url JSON payload with byte-size cap and Zod validation.
 */
export function decodeBase64UrlJson<T>(
  encoded: string,
  schema: z.ZodType<T>,
  maxBytes = MAX_LINK_JSON_BYTES
): T | null {
  try {
    if (!encoded || encoded.length > maxBytes * 2) return null;
    if (!/^[A-Za-z0-9\-_=]+$/.test(encoded)) return null;
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const binary = atob(padded);
    if (binary.length > maxBytes) return null;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsedJson: unknown = JSON.parse(json);
    const res = schema.safeParse(parsedJson);
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

export function encodeBase64UrlJson(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
