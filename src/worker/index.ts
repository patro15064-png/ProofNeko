import { handleAnalyze } from './analyze';
import { handleDiff } from './diff';
import { handleOcr } from './ocr';
import { handleReply } from './reply';
import { handleTranscribe } from './transcribe';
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
      const aiMode = env.GROQ_API_KEY?.trim() ? 'groq' : env.AI ? 'workers-ai' : 'rules';
      return jsonResponse(
        {
          ok: true,
          turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
          aiMode,
          demoModeEnabled: env.ALLOW_DEMO_MODE === 'true',
        },
        200
      );
    }

    if (
      url.pathname === '/api/analyze' ||
      url.pathname === '/api/reply' ||
      url.pathname === '/api/transcribe' ||
      url.pathname === '/api/ocr' ||
      url.pathname === '/api/diff'
    ) {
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
        if (url.pathname === '/api/analyze') return await handleAnalyze(request, env);
        if (url.pathname === '/api/reply') return await handleReply(request, env);
        if (url.pathname === '/api/transcribe') return await handleTranscribe(request, env);
        if (url.pathname === '/api/ocr') return await handleOcr(request, env);
        return await handleDiff(request, env);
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
