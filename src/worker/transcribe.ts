import { z } from 'zod';
import { WORKERS_AI_WHISPER_MODEL } from './prompts';
import {
  type Env,
  getClientIp,
  jsonResponse,
  logEvent,
  readBoundedJson,
  verifyTurnstileToken,
} from './security';

const MAX_TRANSCRIBE_BODY_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BYTES = 1_500_000;

const TranscribeRequestSchema = z.object({
  audioBase64: z.string().min(16).max(2_000_000),
  turnstileToken: z.string().max(4096).default(''),
});

export async function handleTranscribe(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const body = await readBoundedJson(request, MAX_TRANSCRIBE_BODY_BYTES);
  if (!body.ok) {
    return jsonResponse({ error: body.error }, body.error === 'too_long' ? 413 : 400);
  }

  const parsed = TranscribeRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  const { audioBase64, turnstileToken } = parsed.data;
  const hostname = new URL(request.url).hostname;
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname);
  if (!humanOk) {
    logEvent('transcribe_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }

  if (!env.AI) {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  let bytes: Uint8Array;
  try {
    const clean = audioBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    const binary = atob(clean);
    if (binary.length === 0 || binary.length > MAX_AUDIO_BYTES) {
      return jsonResponse({ error: binary.length > MAX_AUDIO_BYTES ? 'too_long' : 'bad_input' }, binary.length > MAX_AUDIO_BYTES ? 413 : 400);
    }
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
  } catch {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  try {
    const res = (await env.AI.run(WORKERS_AI_WHISPER_MODEL, {
      audio: Array.from(bytes),
    })) as { text?: string };
    const text = typeof res?.text === 'string' ? res.text.trim() : '';
    logEvent('transcribe_ok', { chars: text.length });
    return jsonResponse({ text }, 200);
  } catch {
    logEvent('transcribe_ai_failed', { status: 503 });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }
}
