import { z } from 'zod';
import { MAX_TEXT_LENGTH } from '../shared/schema';
import { WORKERS_AI_MODEL } from './prompts';
import {
  type Env,
  getClientIp,
  jsonResponse,
  logEvent,
  readBoundedJson,
  verifyTurnstileToken,
} from './security';

const MAX_OCR_BODY_BYTES = 2 * 1024 * 1024;

const OcrRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .regex(/^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i)
    .max(2_000_000),
  turnstileToken: z.string().max(4096).default(''),
});

export async function handleOcr(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const body = await readBoundedJson(request, MAX_OCR_BODY_BYTES);
  if (!body.ok) {
    return jsonResponse({ error: body.error }, body.error === 'too_long' ? 413 : 400);
  }

  const parsed = OcrRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'bad_input' }, 400);
  }

  const { imageDataUrl, turnstileToken } = parsed.data;
  const hostname = new URL(request.url).hostname;
  const humanOk = await verifyTurnstileToken(turnstileToken, env, ip, hostname);
  if (!humanOk) {
    logEvent('ocr_turnstile_failed', { status: 403 });
    return jsonResponse({ error: 'bad_input' }, 403);
  }

  if (!env.AI) {
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }

  try {
    const out = (await env.AI.run(WORKERS_AI_MODEL, {
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Read all visible text in this image verbatim (notes, chat screenshot, document, or brief). If there is no readable text, briefly describe what project or item the user wants built/worked on based on the image. Return only the extracted text or plain description without commentary.',
            },
            {
              type: 'image_url',
              image_url: { url: imageDataUrl },
            },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 1200,
    })) as { response?: unknown };

    const raw = typeof out?.response === 'string' ? out.response.trim() : '';
    const text = raw.slice(0, MAX_TEXT_LENGTH);
    logEvent('ocr_ok', { chars: text.length });
    return jsonResponse({ text }, 200);
  } catch {
    logEvent('ocr_ai_failed', { status: 503 });
    return jsonResponse({ error: 'ai_unavailable' }, 503);
  }
}
