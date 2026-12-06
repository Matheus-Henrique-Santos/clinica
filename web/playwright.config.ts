import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests against the real stack: the built API on a migrated and
 * seeded PostgreSQL, and the production build of the web app. CI prepares
 * the database (see .github/workflows/ci.yml); locally run
 * `npm run migration:run && npm run db:seed` in the repository root first.
 * The servers start from the existing builds (`dist/` in the root and in
 * web/), so run `npm run build` in both after changing code. Tests create
 * their own data and can run repeatedly against the same database.
 */
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8040';
const WEB_URL = 'http://localhost:4173';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // Screenshots for the README are generated on demand (npm run screenshots).
  grepInvert: process.env.SCREENSHOTS ? undefined : /@screenshots/,
  use: {
    baseURL: WEB_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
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
