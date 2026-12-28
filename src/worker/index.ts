import { handleAnalyze } from './analyze';
import { handleReply } from './reply';
import {
  type Env,
  checkSameOriginJson,
  getClientIp,
  jsonResponse,
  logEvent,
  withSecurityHeaders,
} from './security';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'bad_input' }, 405);
      }
      return jsonResponse(
        {
          ok: true,
          turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
        },
        200
      );
    }

    if (url.pathname === '/api/analyze' || url.pathname === '/api/reply') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'bad_input' }, 405);
      }

      const originErr = checkSameOriginJson(request, url);
      if (originErr) return originErr;

      if (env.RATE_LIMITER) {
        const { success } = await env.RATE_LIMITER.limit({ key: getClientIp(request) });
        if (!success) {
          return jsonResponse({ error: 'rate_limited' }, 429);
        }
      } else if (env.ALLOW_DEV_NO_TURNSTILE !== 'true') {
        logEvent('rate_limiter_missing', { status: 503 });
        return jsonResponse({ error: 'ai_unavailable' }, 503);
      }

      try {
        return url.pathname === '/api/analyze'
          ? await handleAnalyze(request, env)
          : await handleReply(request, env);
      } catch {
        return jsonResponse({ error: 'ai_unavailable' }, 503);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'bad_input' }, 404);
    }

    const assetRes = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetRes);
  },
};
