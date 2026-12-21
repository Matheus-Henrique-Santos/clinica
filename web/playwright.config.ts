import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

/**
 * Browser tests against the real stack: the built API on a migrated and
 * seeded PostgreSQL, and the production build of the web app. CI prepares
 * the database (see .github/workflows/ci.yml); locally run
 * `npm run migration:run && npm run db:seed` in the repository root first.
 * The servers start from the existing builds (`dist/` in the root and in
 * web/), so run `npm run build` in both after changing code. Tests create
 * their own data and can run repeatedly against the same database.
 *
 * BASE_URL points the tests at a web app that is already up, so nothing is
 * started here. VALIDATE_OUT (set by e2e/validate.mjs, behind `dev.sh validate`
 * and `dev.ps1 Validate`) sends the HTML report, the JSON results and the
 * failure traces to that folder. VALIDATE_VIDEO (`dev.sh validate video`) records one video
 * per flow, at a pace a person can follow; the browser stays headless.
 */
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8040';
const WEB_URL = 'http://localhost:4173';
const running = process.env.BASE_URL;
const out = process.env.VALIDATE_OUT;
const recording = process.env.VALIDATE_VIDEO === '1';

export default defineConfig({
  testDir: './e2e',
  // e2e/validate.test.mjs is a plain node:test file, not a browser test.
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI && !out ? 1 : 0,
  // The dev servers compile each screen on its first visit.
  timeout: recording ? 300_000 : running ? 60_000 : 30_000,
  expect: { timeout: running ? 10_000 : 5_000 },
  outputDir: out ? join(out, 'falhas') : 'test-results',
  reporter: out
    ? [
        ['list'],
        ['html', { open: 'never', outputFolder: join(out, 'relatorio') }],
        ['json', { outputFile: join(out, 'resultado.json') }],
      ]
    : process.env.CI
      ? [['list'], ['html', { open: 'never' }]]
      : 'list',
  // Screenshots for the README are generated on demand (npm run screenshots).
  grepInvert: process.env.SCREENSHOTS ? undefined : /@screenshots/,
  use: {
    baseURL: running ?? WEB_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(recording ? { video: { mode: 'on' as const, size: { width: 1280, height: 720 } }, launchOptions: { slowMo: 350 } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: running ? undefined : [
    {
      command: 'node dist/main',
      cwd: '..',
      // Process env wins over the root .env: the API listens where the tests
      // look for it and accepts the preview origin, whatever the dev ports are.
      env: { PORT: new URL(API_URL).port, CORS_ORIGINS: WEB_URL },
      url: `${API_URL}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
