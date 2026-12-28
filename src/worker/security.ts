export interface Env {
  ASSETS: Fetcher;
  RATE_LIMITER: RateLimit;
  AI?: Ai;
  GROQ_API_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  ALLOW_DEV_NO_TURNSTILE?: string;
  ALLOW_DEMO_MODE?: string;
}

export const BODY_LIMIT_BYTES = 32 * 1024;

export const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

export function securityHeaders(): Record<string, string> {
  return {
    'Content-Security-Policy': CSP_HEADER,
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=()',
    'X-Frame-Options': 'DENY',
  };
}

export function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...securityHeaders(),
      ...extraHeaders,
    },
  });
}

export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(securityHeaders())) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Strictly enforce same-origin POSTs and JSON content type. No permissive CORS.
 */
export function checkSameOriginJson(request: Request, url: URL): Response | null {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin) {
    return jsonResponse({ error: 'bad_input' }, 403);
  }
  const ct = request.headers.get('Content-Type') ?? '';
  if (!/^application\/json\b/i.test(ct)) {
    return jsonResponse({ error: 'bad_input' }, 415);
  }
  return null;
}

/**
 * Read request body stream with a strict byte cap (prevents unbounded buffering).
 */
export async function readBoundedJson(
  request: Request,
  maxBytes = BODY_LIMIT_BYTES
): Promise<{ ok: true; data: unknown } | { ok: false; error: 'too_long' | 'bad_input' }> {
  const declared = request.headers.get('Content-Length');
  if (declared !== null) {
    const n = Number(declared);
    if (Number.isFinite(n) && n > maxBytes) {
      return { ok: false, error: 'too_long' };
    }
  }

  if (!request.body) {
    return { ok: false, error: 'bad_input' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, error: 'too_long' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, error: 'bad_input' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(merged);
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'bad_input' };
  }
}

export async function verifyTurnstileToken(
  token: string,
  env: Env,
  remoteIp: string,
  expectedHostname?: string,
  isDemoMode = false
): Promise<boolean> {
  if (isDemoMode && env.ALLOW_DEMO_MODE === 'true') {
    return true;
  }
  const secret = env.TURNSTILE_SECRET?.trim();
  if (!secret) {
    return env.ALLOW_DEV_NO_TURNSTILE === 'true';
  }
  if (!token || token.length > 4096) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const form = new URLSearchParams({
      secret,
      response: token,
      remoteip: remoteIp,
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean; hostname?: string };
    if (data.success !== true) return false;
    if (
      expectedHostname &&
      expectedHostname !== 'localhost' &&
      expectedHostname !== '127.0.0.1' &&
      data.hostname &&
      data.hostname !== expectedHostname
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function getClientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || '127.0.0.1';
}

export function logEvent(event: string, meta: Record<string, string | number | boolean>): void {
  // Structured JSON logging — NEVER log user request text, reply text, or secrets.
  console.log(JSON.stringify({ event, ...meta, ts: new Date().toISOString() }));
}
