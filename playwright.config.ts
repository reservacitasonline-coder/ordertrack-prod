import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { defineConfig, devices, chromium } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 3100);
const MOCK_AUTH_PORT = Number(process.env.MOCK_SUPABASE_PORT || 54399);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const isLive = process.env.E2E_LIVE === '1';

function resolveChromiumExecutable(): string | undefined {
  try {
    const defaultExe = chromium.executablePath();
    if (defaultExe && existsSync(defaultExe)) return undefined;
  } catch {
    // fallback search below
  }

  const cacheDir = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cacheDir)) {
    const dirs = readdirSync(cacheDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const d of dirs) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = join(cacheDir, d, sub);
        if (existsSync(candidate)) return candidate;
      }
    }
  }

  for (const sysPath of ['/usr/bin/chromium', '/usr/bin/google-chrome', '/snap/bin/chromium']) {
    if (existsSync(sysPath)) return sysPath;
  }
  return undefined;
}

const detectedExecutable = resolveChromiumExecutable();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    launchOptions: detectedExecutable ? { executablePath: detectedExecutable } : undefined,
  },
  projects: isLive
    ? [
        {
          name: 'live-empresa-demo',
          testMatch: /.*\.live\.spec\.ts/,
          use: { ...devices['Desktop Chrome'] },
        },
      ]
    : [
        {
          name: 'deterministic-chromium',
          testIgnore: /.*\.live\.spec\.ts/,
          use: { ...devices['Desktop Chrome'] },
        },
      ],
  webServer: isLive
    ? {
        // Live mode: uses real Supabase credentials from .env.local
        command: process.env.CI
          ? `npx next start -H 127.0.0.1 -p ${PORT}`
          : `npx next dev -H 127.0.0.1 -p ${PORT}`,
        url: `${BASE_URL}/login`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : [
        {
          // Local deterministic Supabase Auth stub on 127.0.0.1
          command: `node e2e/helpers/mock-supabase-auth.mjs`,
          url: `http://127.0.0.1:${MOCK_AUTH_PORT}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 15_000,
        },
        {
          // Next.js production build listening strictly on 127.0.0.1, pointing server auth to local stub
          command: `npx next start -H 127.0.0.1 -p ${PORT}`,
          url: `${BASE_URL}/login`,
          reuseExistingServer: false,
          timeout: 60_000,
          env: {
            ...process.env,
            SUPABASE_SERVER_URL: `http://127.0.0.1:${MOCK_AUTH_PORT}`,
          },
        },
      ],
});
