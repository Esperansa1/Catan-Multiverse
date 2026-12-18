import { defineConfig } from '@playwright/test';

// Another checkout's dev servers may hold the default ports: set E2E_CLIENT_PORT and E2E_SERVER_PORT to run beside them.
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? 5173);
const serverPort = process.env.E2E_SERVER_PORT;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  use: { baseURL: `http://127.0.0.1:${clientPort}`, browserName: 'chromium', headless: true, actionTimeout: 10_000, contextOptions: { reducedMotion: 'reduce' }, screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run dev',
    env: { ...process.env as Record<string, string>, HEX_E2E_HOOKS: '1', CLIENT_PORT: String(clientPort), ...(serverPort ? { PORT: serverPort, VITE_SERVER_URL: `ws://127.0.0.1:${serverPort}` } : {}) },
    url: `http://127.0.0.1:${clientPort}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
});
