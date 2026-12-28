import {
  AnalyzeResponseSchema,
  DiffResponseSchema,
  ReplyResponseSchema,
  type ApiErrorCode,
  type Point,
  type ProjectType,
  type ProofStats,
  type ScopeChange,
} from '../../shared/schema';
import { verifyPoints, verifyScopeChanges } from '../../shared/verify';

const API_TIMEOUT_MS = 20_000;
const DIFF_TIMEOUT_MS = 45_000;

export type AnalyzeApiResult =
  | { ok: true; points: Point[]; engine: 'ai' | 'rules'; proofStats?: ProofStats; provider?: 'groq' | 'workers-ai' }
  | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' };

export type ReplyApiResult =
  | { ok: true; updates: Array<{ id: string; answer: string; quote: string }> }
  | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' };

export async function callAnalyzeApi(
  text: string,
  type: ProjectType,
  turnstileToken: string,
  demo = false
): Promise<AnalyzeApiResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(demo ? { text, type, turnstileToken, demo: true } : { text, type, turnstileToken }),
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
    return {
      ok: true,
      points: verified,
      engine: parsed.data.engine ?? 'ai',
      proofStats: parsed.data.proofStats,
      provider: parsed.data.provider,
    };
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

export type DiffApiResult =
  | { ok: true; changes: ScopeChange[]; engine: 'ai' | 'rules' }
  | { ok: false; error: ApiErrorCode | 'network' | 'timeout' | 'verification_needed' };

export async function callDiffApi(
  baseText: string,
  points: Array<{ id: string; status: Point['status']; title: string }>,
  newText: string,
  turnstileToken: string
): Promise<DiffApiResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), DIFF_TIMEOUT_MS);
  try {
    const res = await fetch('/api/diff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseText, points, newText, turnstileToken }),
      signal: controller.signal,
    });
    if (res.status === 403) {
      return { ok: false, error: 'verification_needed' };
    }
    const raw: unknown = await res.json().catch(() => null);
    const parsed = DiffResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'ai_unavailable' };
    }
    if ('error' in parsed.data) {
      return { ok: false, error: parsed.data.error };
    }
    if (!res.ok) {
      return { ok: false, error: 'ai_unavailable' };
    }
    const verified = verifyScopeChanges(parsed.data.changes, newText, baseText);
    return { ok: true, changes: verified, engine: parsed.data.engine ?? 'ai' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'timeout' };
    }
    return { ok: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}
