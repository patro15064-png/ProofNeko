import { z } from 'zod';
import { ReplyRequestSchema, ReplyUpdateSchema } from '../shared/schema';
import { maskContactInfo } from '../shared/mask';
import { verifyReplyUpdates } from '../shared/verify';
import { runAiJson } from './analyze';
import {
  REPLY_JSON_SCHEMA,
  REPLY_SYSTEM_PROMPT,
  buildReplyUserPrompt,
} from './prompts';
import {
  type Env,
  getClientIp,
  jsonResponse,
  logEvent,
  readBoundedJson,
  verifyTurnstileToken,
} from './security';

const AiReplyOutputSchema = z.object({
  updates: z.array(ReplyUpdateSchema).max(40),
});

export async function handleReply(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const body = await readBoundedJson(request);
  if (!body.ok) {
    return jsonResponse({ error: body.error }, body.error === 'too_long' ? 413 : 400);
  }

  const parsed = ReplyRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  const { text, points, turnstileToken } = parsed.data;
  const hostname = new URL(request.url).hostname;
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname);
  if (!humanOk) {
    logEvent('reply_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }

  if (!env.GROQ_API_KEY?.trim() && !env.AI) {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const maskedReply = maskContactInfo(text);
  const maskedPoints = points.map((p) => ({
    id: p.id,
    title: maskContactInfo(p.title),
    question: maskContactInfo(p.question),
  }));
  const aiRes = await runAiJson(
    env,
    REPLY_SYSTEM_PROMPT,
    buildReplyUserPrompt(maskedReply, maskedPoints),
    REPLY_JSON_SCHEMA
  );

  if (!aiRes.ok) {
    logEvent('reply_ai_failed', { rateLimited: aiRes.rateLimited });
    return jsonResponse(
      { error: aiRes.rateLimited ? 'rate_limited' : 'ai_unavailable' },
      aiRes.rateLimited ? 429 : 503
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(aiRes.content);
  } catch {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const validated = AiReplyOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  const validIds = new Set(points.map((p) => p.id));
  const verified = verifyReplyUpdates(validated.data.updates, maskedReply, validIds)
    .filter((u) => u.verified)
    .map(({ id, answer, quote }) => ({ id, answer, quote }));

  logEvent('reply_ok', { updates: verified.length, provider: aiRes.provider });
  return jsonResponse({ updates: verified }, 200);
}
