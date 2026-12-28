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
  mergeAndVerifyPointsWithStats,
  resolveType,
} from '../shared/rules';
import {
  ANALYZE_JSON_SCHEMA,
  ANALYZE_SYSTEM_PROMPT,
  GROQ_API_URL,
  GROQ_MODEL,
  WORKERS_AI_MODEL,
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

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) return fence[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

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

async function callWorkersAiJson(
  ai: Ai,
  systemPrompt: string,
  userPrompt: string,
  jsonSchema: { schema: unknown }
): Promise<{ ok: true; content: string } | { ok: false }> {
  const modes: Array<{ type: 'json_schema'; json_schema: unknown } | { type: 'json_object' }> = [
    { type: 'json_schema', json_schema: jsonSchema.schema },
    { type: 'json_object' },
  ];
  for (const responseFormat of modes) {
    try {
      const out = (await ai.run(WORKERS_AI_MODEL, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0,
        max_tokens: 2200,
        response_format: responseFormat,
      })) as { response?: unknown };

      if (out?.response && typeof out.response === 'object') {
        return { ok: true, content: JSON.stringify(out.response) };
      }
      if (typeof out?.response === 'string' && out.response.trim()) {
        const candidate = extractJsonText(out.response);
        JSON.parse(candidate);
        return { ok: true, content: candidate };
      }
      logEvent('workers_ai_empty', { mode: responseFormat.type, hasResponse: Boolean(out?.response) });
    } catch (err) {
      logEvent('workers_ai_mode_err', {
        mode: responseFormat.type,
        errName: err instanceof Error ? err.name : 'unknown',
        errMsg: err instanceof Error ? err.message.slice(0, 180) : String(err).slice(0, 180),
      });
    }
  }
  return { ok: false };
}

export async function runAiJson(
  env: Env,
  systemPrompt: string,
  userPrompt: string,
  jsonSchema: { name: string; strict: boolean; schema: unknown }
): Promise<{ ok: true; content: string; provider: 'groq' | 'workers-ai' } | { ok: false; rateLimited: boolean }> {
  const apiKey = env.GROQ_API_KEY?.trim();
  let groqRateLimited = false;
  if (apiKey) {
    const groq = await callGroqJson(apiKey, systemPrompt, userPrompt, jsonSchema);
    if (groq.ok) {
      return { ok: true, content: groq.content, provider: 'groq' };
    }
    groqRateLimited = groq.rateLimited;
  }

  if (env.AI) {
    const cf = await callWorkersAiJson(env.AI, systemPrompt, userPrompt, jsonSchema);
    if (cf.ok) {
      return { ok: true, content: cf.content, provider: 'workers-ai' };
    }
  }

  return { ok: false, rateLimited: groqRateLimited };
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

  const { text, type, turnstileToken, demo } = parsed.data;
  const problem = checkRequestProblem(text);
  if (problem) {
    const code =
      problem.startsWith('Too long') ? 'too_long' : problem.includes('project request') ? 'not_a_request' : 'bad_input';
    return jsonResponse({ error: code }, code === 'too_long' ? 413 : 400);
  }

  const hostname = new URL(request.url).hostname;
  const isDemoBypass = demo === true && env.ALLOW_DEMO_MODE === 'true';
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname, demo === true);
  if (!humanOk) {
    logEvent('analyze_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }
  if (isDemoBypass) {
    logEvent('analyze_demo_bypass', { mode: 'demo' });
  }

  const concreteType = resolveType(text, type);
  const maskedText = maskContactInfo(text);
  const rulePoints = analyzeWithRules(maskedText, concreteType);

  if (!env.GROQ_API_KEY?.trim() && !env.AI) {
    logEvent('analyze_no_ai_binding', { engine: 'rules' });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const aiRes = await runAiJson(
    env,
    ANALYZE_SYSTEM_PROMPT,
    buildAnalyzeUserPrompt(maskedText, concreteType),
    ANALYZE_JSON_SCHEMA
  );

  if (!aiRes.ok) {
    logEvent('analyze_ai_failed', { rateLimited: aiRes.rateLimited });
    return jsonResponse(
      { error: aiRes.rateLimited ? 'rate_limited' : 'ai_unavailable' },
      aiRes.rateLimited ? 429 : 503
    );
  }

  let parsedAi: unknown;
  try {
    parsedAi = JSON.parse(extractJsonText(aiRes.content));
  } catch {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const schemaRes = AiAnalyzeOutputSchema.safeParse(parsedAi);
  if (!schemaRes.success) {
    logEvent('analyze_schema_invalid', { count: schemaRes.error.issues.length, provider: aiRes.provider });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const aiPoints: Point[] = schemaRes.data.points.map((p) =>
    makePoint(
      p.status,
      p.title,
      p.status === 'missing' ? [] : p.quotes,
      p.risk,
      p.impact,
      p.question,
      p.why
    )
  );
  const { points: merged, stats } = mergeAndVerifyPointsWithStats(aiPoints, rulePoints, maskedText);

  logEvent('analyze_ok', {
    engine: 'ai',
    provider: aiRes.provider,
    points: merged.length,
    verified: stats.verified,
    downgraded: stats.downgraded,
  });
  return jsonResponse({ points: merged, engine: 'ai', provider: aiRes.provider, proofStats: stats }, 200);
}

export { callGroqJson };
