import { AiDiffOutputSchema, DiffRequestSchema, type ScopeChange } from '../shared/schema';
import { maskContactInfo } from '../shared/mask';
import { makeId } from '../shared/rules';
import { verifyScopeChanges } from '../shared/verify';
import { extractJsonText, runAiJson } from './analyze';
import { DIFF_JSON_SCHEMA, DIFF_SYSTEM_PROMPT, buildDiffUserPrompt } from './prompts';
import {
  type Env,
  getClientIp,
  jsonResponse,
  logEvent,
  readBoundedJson,
  verifyTurnstileToken,
} from './security';

export async function handleDiff(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const body = await readBoundedJson(request);
  if (!body.ok) {
    return jsonResponse({ error: body.error }, body.error === 'too_long' ? 413 : 400);
  }

  const parsed = DiffRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  const { baseText, points, newText, turnstileToken } = parsed.data;
  const hostname = new URL(request.url).hostname;
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname);
  if (!humanOk) {
    logEvent('diff_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }

  if (!env.GROQ_API_KEY?.trim() && !env.AI) {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const maskedBase = maskContactInfo(baseText);
  const maskedNew = maskContactInfo(newText);
  const maskedPoints = points.map((p) => ({
    id: p.id,
    status: p.status,
    title: maskContactInfo(p.title),
  }));

  const aiRes = await runAiJson(
    env,
    DIFF_SYSTEM_PROMPT,
    buildDiffUserPrompt(maskedBase, maskedPoints, maskedNew),
    DIFF_JSON_SCHEMA
  );

  if (!aiRes.ok) {
    logEvent('diff_ai_failed', { rateLimited: aiRes.rateLimited });
    return jsonResponse(
      { error: aiRes.rateLimited ? 'rate_limited' : 'ai_unavailable' },
      aiRes.rateLimited ? 429 : 503
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonText(aiRes.content));
  } catch {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const validated = AiDiffOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    logEvent('diff_schema_invalid', {
      count: validated.error.issues.length,
      firstPath: validated.error.issues[0]?.path.join('.') ?? '',
      firstCode: validated.error.issues[0]?.code ?? '',
      provider: aiRes.provider,
    });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const candidates: ScopeChange[] = validated.data.changes.map((c) => ({
    id: makeId(),
    kind: c.kind,
    title: c.title,
    quote: c.quote,
    beforeQuote: c.beforeQuote,
    risk: c.risk,
    impact:
      c.impact.trim() ||
      (c.kind === 'dropped'
        ? 'Removes or contradicts earlier scope'
        : c.kind === 'changed'
          ? 'Changes an earlier requirement'
          : 'Adds work beyond the original brief'),
    question: c.question.trim() || `Can you confirm: ${c.title.slice(0, 120)}`,
    verified: false,
    addedToBrief: false,
  }));

  const verified = verifyScopeChanges(candidates, maskedNew, maskedBase);
  logEvent('diff_ok', { changes: verified.length, provider: aiRes.provider });
  return jsonResponse({ changes: verified, engine: 'ai' }, 200);
}
