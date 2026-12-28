/**
 * Lazy Cloudflare Turnstile integration.
 * If no site key is configured (meta[name="turnstile-sitekey"] empty), returns "".
 * In production, set the site key via Wrangler/HTML meta tag or public config endpoint.
 */

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
      theme?: 'dark' | 'light' | 'auto';
    }
  ) => string;
  reset: (widgetId: string) => void;
  getResponse: (widgetId: string) => string | undefined;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let cachedSiteKey: string | null = null;
let loadPromise: Promise<void> | null = null;
let activeWidgetId: string | null = null;
let lastToken = '';

export async function getTurnstileSiteKey(): Promise<string> {
  if (cachedSiteKey !== null) return cachedSiteKey;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="turnstile-sitekey"]');
  if (meta?.content?.trim()) {
    cachedSiteKey = meta.content.trim();
    return cachedSiteKey;
  }
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = (await res.json()) as { turnstileSiteKey?: string };
      if (typeof data.turnstileSiteKey === 'string' && data.turnstileSiteKey.trim()) {
        cachedSiteKey = data.turnstileSiteKey.trim();
        return cachedSiteKey;
      }
    }
  } catch {
    // Offline or no worker running
  }
  cachedSiteKey = '';
  return '';
}

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('turnstile load failed'));
    document.head.append(s);
  });
  return loadPromise;
}

export async function mountTurnstile(containerId: string): Promise<void> {
  const sitekey = await getTurnstileSiteKey();
  const container = document.getElementById(containerId);
  if (!sitekey || !container) return;
  try {
    await loadTurnstileScript();
    if (!window.turnstile) return;
    container.textContent = '';
    activeWidgetId = window.turnstile.render(container, {
      sitekey,
      theme: 'dark',
      callback: (token) => {
        lastToken = token;
      },
      'expired-callback': () => {
        lastToken = '';
      },
      'error-callback': () => {
        lastToken = '';
      },
    });
  } catch {
    // Ignore when offline or blocked; Worker enforces Turnstile when configured
  }
}

export function getTurnstileToken(): string {
  if (activeWidgetId && window.turnstile) {
    return window.turnstile.getResponse(activeWidgetId) || lastToken;
  }
  return lastToken;
}

export function resetTurnstile(): void {
  lastToken = '';
  if (activeWidgetId && window.turnstile) {
    try {
      window.turnstile.reset(activeWidgetId);
    } catch {
      // Ignore reset errors
    }
  }
}
