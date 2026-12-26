import { defineConfig } from '@playwright/test';

// Another checkout's dev servers may hold the default ports: set E2E_CLIENT_PORT and E2E_SERVER_PORT to run beside them.
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? 5173);
const serverPort = process.env.E2E_SERVER_PORT;

const PICTURES = process.env.npm_lifecycle_event === 'test:pictures';

export default defineConfig({
  testDir: './tests/e2e',
  tsconfig: './tests/e2e/tsconfig.json',
  timeout: 90_000,
  fullyParallel: true,
  // More than this only makes the tests wait for each other: each one drives a browser that uses two cores.
  workers: 5,
  use: { baseURL: `http://127.0.0.1:${clientPort}`, browserName: 'chromium', headless: true, actionTimeout: 10_000, contextOptions: { reducedMotion: 'reduce' }, screenshot: 'only-on-failure',
    // Painting the art took 40% of the browser's CPU. assets.spec.ts turns it back on and checks it.
    launchOptions: { args: PICTURES ? [] : ['--blink-settings=imagesEnabled=false', '--disable-remote-fonts'] } },
  webServer: {
    command: 'node tests/e2e/serve.mjs',
    env: { ...process.env as Record<string, string>, CLIENT_PORT: String(clientPort), ...(serverPort ? { PORT: serverPort, VITE_SERVER_URL: `ws://127.0.0.1:${serverPort}` } : {}) },
    url: `http://127.0.0.1:${clientPort}`,
    wait: { stdout: /Ready for the browser tests/ }, // sooner than polling the url, which looks only once a second
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
});
