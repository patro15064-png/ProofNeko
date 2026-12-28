import {
  AnalyzeResponseSchema,
  ReplyResponseSchema,
  type ApiErrorCode,
  type Point,
  type ProjectType,
} from '../../shared/schema';
import { verifyPoints } from '../../shared/verify';

const API_TIMEOUT_MS = 20_000;

export type AnalyzeApiResult =
  | { ok: true; points: Point[]; engine: 'ai' | 'rules' }
  | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' };

export type ReplyApiResult =
  | { ok: true; updates: Array<{ id: string; answer: string; quote: string }> }
  | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' };

export async function callAnalyzeApi(
  text: string,
  type: ProjectType,
  turnstileToken: string
): Promise<AnalyzeApiResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, type, turnstileToken }),
      signal: controller.signal,
    });
    if (res.status === 403) {
      return { ok: false, error: 'verification_needed' };
    }
    const raw: unknown = await res.json().catch(() => null);
    const parsed = AnalyzeResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'ai_unavailable' };
    }
    if ('error' in parsed.data) {
      return { ok: false, error: parsed.data.error };
    }
    if (!res.ok) {
      return { ok: false, error: 'ai_unavailable' };
    }
    // Always re-verify quotes in the browser (defence in depth)
    const verified = verifyPoints(parsed.data.points, text);
    return { ok: true, points: verified, engine: parsed.data.engine ?? 'ai' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function callReplyApi(
  text: string,
  points: Array<{ id: string; title: string; question: string }>,
  turnstileToken: string
): Promise<ReplyApiResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch('/api/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, points, turnstileToken }),
      signal: controller.signal,
    });
    if (res.status === 403) {
      return { ok: false, error: 'verification_needed' };
    }
    const raw: unknown = await res.json().catch(() => null);
    const parsed = ReplyResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'ai_unavailable' };
    }
    if ('error' in parsed.data) {
      return { ok: false, error: parsed.data.error };
    }
    if (!res.ok) {
      return { ok: false, error: 'ai_unavailable' };
    }
    return { ok: true, updates: parsed.data.updates };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function callTranscribeApi(
  audioBase64: string,
  turnstileToken: string
): Promise<{ ok: true; text: string } | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, turnstileToken }),
      signal: controller.signal,
    });
    if (res.status === 403) {
      return { ok: false, error: 'verification_needed' };
    }
    const raw = (await res.json().catch(() => null)) as { text?: string; error?: ApiErrorCode } | null;
    if (!res.ok || !raw || typeof raw.text !== 'string') {
      return { ok: false, error: raw?.error ?? 'ai_unavailable' };
    }
    return { ok: true, text: raw.text };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function callOcrApi(
  imageDataUrl: string,
  turnstileToken: string
): Promise<{ ok: true; text: string } | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl, turnstileToken }),
      signal: controller.signal,
    });
    if (res.status === 403) {
      return { ok: false, error: 'verification_needed' };
    }
    const raw = (await res.json().catch(() => null)) as { text?: string; error?: ApiErrorCode } | null;
    if (!res.ok || !raw || typeof raw.text !== 'string') {
      return { ok: false, error: raw?.error ?? 'ai_unavailable' };
    }
    return { ok: true, text: raw.text };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}
