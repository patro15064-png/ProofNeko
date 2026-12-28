import path from 'node:path';
import { defineConfig } from '@playwright/test';

const baseURL = process.env.PW_BASE_URL || 'http://127.0.0.1:8787';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    headless: true,
    trace: 'off',
  },
  ...(process.env.PW_NO_SERVER
    ? {}
    : {
        webServer: {
          command:
            'node node_modules/wrangler/bin/wrangler.js dev --local --port 8787 --ip 127.0.0.1 --var ALLOW_DEV_NO_TURNSTILE:true --var TURNSTILE_SITE_KEY:',
          env: {
            ...process.env,
            XDG_CONFIG_HOME: path.resolve('.wrangler/xdg'),
            WRANGLER_WRITE_LOGS: 'false',
          },
          url: `${baseURL}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
      }),
});
