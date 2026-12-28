import {
  AiAnalyzeOutputSchema,
  AnalyzeRequestSchema,
  type Point,
} from '../shared/schema';
import { maskContactInfo } from '../shared/mask';
import {
  analyzeWithRules,
  checkRequestProblem,
  makePoint,
  mergeAndVerifyPoints,
  resolveType,
} from '../shared/rules';
import {
  ANALYZE_JSON_SCHEMA,
  ANALYZE_SYSTEM_PROMPT,
  GROQ_API_URL,
  GROQ_MODEL,
  buildAnalyzeUserPrompt,
} from './prompts';
import {
  type Env,
  getClientIp,
  jsonResponse,
  logEvent,
  readBoundedJson,
  verifyTurnstileToken,
} from './security';

const TOTAL_GROQ_BUDGET_MS = 17_000;
const PER_ATTEMPT_MAX_MS = 9_500;
const MAX_COMPLETION_TOKENS = 3200;

async function callGroqJson(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  jsonSchema: unknown
): Promise<{ ok: true; content: string } | { ok: false; rateLimited: boolean }> {
  const deadline = Date.now() + TOTAL_GROQ_BUDGET_MS;
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 4_000) {
      return { ok: false, rateLimited: false };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(PER_ATTEMPT_MAX_MS, remaining));
    try {
      const res = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          temperature: 0,
          reasoning_effort: 'low',
          max_completion_tokens: MAX_COMPLETION_TOKENS,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: jsonSchema,
          },
        }),
        signal: controller.signal,
      });

      if (res.status === 429) {
        return { ok: false, rateLimited: true };
      }
      if (!res.ok) {
        if (attempt === 0 && res.status >= 500) continue;
        return { ok: false, rateLimited: false };
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim()) {
        return { ok: true, content };
      }
      return { ok: false, rateLimited: false };
    } catch {
      if (attempt === 0) continue;
      return { ok: false, rateLimited: false };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, rateLimited: false };
}

export async function handleAnalyze(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const body = await readBoundedJson(request);
  if (!body.ok) {
    return jsonResponse({ error: body.error }, body.error === 'too_long' ? 413 : 400);
  }

  const parsed = AnalyzeRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  const { text, type, turnstileToken } = parsed.data;
  const problem = checkRequestProblem(text);
  if (problem) {
    const code =
      problem.startsWith('Too long') ? 'too_long' : problem.includes('project request') ? 'not_a_request' : 'bad_input';
    return jsonResponse({ error: code }, code === 'too_long' ? 413 : 400);
  }

  const hostname = new URL(request.url).hostname;
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname);
  if (!humanOk) {
    logEvent('analyze_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }

  const concreteType = resolveType(text, type);
  const maskedText = maskContactInfo(text);
  const rulePoints = analyzeWithRules(maskedText, concreteType);

  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    logEvent('analyze_no_api_key', { engine: 'rules' });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const groq = await callGroqJson(
    apiKey,
    ANALYZE_SYSTEM_PROMPT,
    buildAnalyzeUserPrompt(maskedText, concreteType),
    ANALYZE_JSON_SCHEMA
  );

  if (!groq.ok) {
    logEvent('analyze_groq_failed', { rateLimited: groq.rateLimited });
    return jsonResponse(
      { error: groq.rateLimited ? 'rate_limited' : 'ai_unavailable' },
      groq.rateLimited ? 429 : 503
    );
  }

  let parsedAi: unknown;
  try {
    parsedAi = JSON.parse(groq.content);
  } catch {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const schemaRes = AiAnalyzeOutputSchema.safeParse(parsedAi);
  if (!schemaRes.success) {
    logEvent('analyze_schema_invalid', { count: schemaRes.error.issues.length });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const aiPoints: Point[] = schemaRes.data.points.map((p) =>
    makePoint(p.status, p.title, p.quotes, p.risk, p.impact, p.question, p.why)
  );
  const merged = mergeAndVerifyPoints(aiPoints, rulePoints, maskedText);

  logEvent('analyze_ok', { engine: 'ai', points: merged.length });
  return jsonResponse({ points: merged, engine: 'ai' }, 200);
}

export { callGroqJson };
