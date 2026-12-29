/**
 * Lazy Cloudflare Turnstile integration.
 * If no site key is configured (meta[name="turnstile-sitekey"] empty and /api/health returns ""), returns "".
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
  remove?: (widgetId: string) => void;
  getResponse: (widgetId: string) => string | undefined;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let cachedSiteKey: string | null = null;
let cachedDemoModeEnabled: boolean | null = null;
let loadPromise: Promise<void> | null = null;
let activeWidgetId: string | null = null;
let activeContainerId: string | null = null;
let lastToken = '';
let widgetRendered = false;

const DEMO_STORAGE_KEY = 'pn_demo';

function readDemoQueryParam(): string | null {
  try {
    const searchVal = new URLSearchParams(window.location.search).get('demo');
    if (searchVal !== null) return searchVal;
    const hash = window.location.hash;
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      return new URLSearchParams(hash.slice(qIdx + 1)).get('demo');
    }
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

export function syncDemoModeFromUrl(): void {
  const val = readDemoQueryParam();
  if (val === '1') {
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, '1');
    } catch {
      // Storage may be blocked; query param still enables demo mode for this tab
    }
  } else if (val === '0') {
    try {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      // Ignore blocked storage
    }
  }
}

export function isDemoMode(): boolean {
  const val = readDemoQueryParam();
  if (val === '1') return true;
  if (val === '0') return false;
  try {
    return localStorage.getItem(DEMO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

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
      const data = (await res.json()) as { turnstileSiteKey?: string; demoModeEnabled?: boolean };
      if (typeof data.demoModeEnabled === 'boolean') {
        cachedDemoModeEnabled = data.demoModeEnabled;
      }
      if (typeof data.turnstileSiteKey === 'string') {
        cachedSiteKey = data.turnstileSiteKey.trim();
        return cachedSiteKey;
      }
    }
  } catch {
    // Offline or no worker running — don't permanently cache failure
    return '';
  }
  return '';
}

/**
 * Checks whether the Worker explicitly opted into server-side demo AI bypass
 * (ALLOW_DEMO_MODE=true). Returns false on production default so demo mode
 * skips guaranteed-403 POST /api/analyze requests and avoids noisy console errors.
 */
export async function isServerDemoModeEnabled(): Promise<boolean> {
  if (cachedDemoModeEnabled !== null) return cachedDemoModeEnabled;
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = (await res.json()) as { turnstileSiteKey?: string; demoModeEnabled?: boolean };
      if (typeof data.turnstileSiteKey === 'string' && cachedSiteKey === null) {
        cachedSiteKey = data.turnstileSiteKey.trim();
      }
      cachedDemoModeEnabled = data.demoModeEnabled === true;
      return cachedDemoModeEnabled;
    }
  } catch {
    // Offline or unreachable — fall back cleanly to local Rules without POSTing
  }
  return false;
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
    s.onerror = () => {
      loadPromise = null;
      reject(new Error('turnstile load failed'));
    };
    document.head.append(s);
  });
  return loadPromise;
}

export async function mountTurnstile(containerId: string): Promise<boolean> {
  const sitekey = await getTurnstileSiteKey();
  const container = document.getElementById(containerId);
  if (!sitekey || !container) {
    widgetRendered = false;
    return false;
  }
  try {
    await loadTurnstileScript();
    if (!window.turnstile) return false;
    if (activeWidgetId && window.turnstile.remove) {
      try {
        window.turnstile.remove(activeWidgetId);
      } catch {
        // Ignore stale widget removal
      }
    }
    lastToken = '';
    activeWidgetId = null;
    activeContainerId = containerId;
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
    widgetRendered = true;
    return true;
  } catch {
    widgetRendered = false;
    return false;
  }
}

export function isTurnstileWaitingForToken(): boolean {
  if (!widgetRendered || !activeContainerId) return false;
  const el = document.getElementById(activeContainerId);
  if (!el || !el.isConnected) return false;
  return !getTurnstileToken();
}

export function getTurnstileToken(): string {
  if (activeWidgetId && window.turnstile) {
    try {
      return window.turnstile.getResponse(activeWidgetId) || lastToken;
    } catch {
      return lastToken;
    }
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
