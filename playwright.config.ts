import { defineConfig } from '@playwright/test';

// Another checkout's dev servers may hold the default ports: set E2E_CLIENT_PORT and E2E_SERVER_PORT to run beside them.
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? 5173);
const serverPort = process.env.E2E_SERVER_PORT;

const PICTURES = process.env.npm_lifecycle_event === 'test:pictures';
/** Someone is looking, so serve.mjs has to let the browser paint the page. */
const WATCHED = PICTURES || Boolean(process.env.PWDEBUG) || process.argv.some(arg => /^--(headed|ui|debug)/.test(arg));

export default defineConfig({
  testDir: './tests/e2e',
  tsconfig: './tests/e2e/tsconfig.json',
  timeout: 90_000,
  expect: { timeout: 20_000 }, // costs nothing while tests pass, and a busy computer fails none
  fullyParallel: true,
  // One takes twice as long, and a third saves five seconds for a seventh more CPU: each one drives a browser that uses two cores.
  workers: 2,
  use: { baseURL: `http://127.0.0.1:${clientPort}`, browserName: 'chromium', headless: true, actionTimeout: 10_000, contextOptions: { reducedMotion: 'reduce' },
    screenshot: { mode: 'only-on-failure', style: 'body { opacity: 1 !important; }' } as { mode: 'only-on-failure' }, // Playwright passes the style on, but its type leaves it out
    // Painting the art took 40% of the browser's CPU. assets.spec.ts turns it back on and checks it.
    launchOptions: { args: PICTURES ? [] : ['--blink-settings=imagesEnabled=false', '--disable-remote-fonts'] } },
  webServer: {
    command: 'node tests/e2e/serve.mjs',
    env: { ...process.env as Record<string, string>, CLIENT_PORT: String(clientPort), ...(WATCHED ? { E2E_PAINT: '1' } : {}), ...(serverPort ? { PORT: serverPort, VITE_SERVER_URL: `ws://127.0.0.1:${serverPort}` } : {}) },
    url: `http://127.0.0.1:${clientPort}`,
    wait: { stdout: /Ready for the browser tests/ }, // sooner than polling the url, which looks only once a second
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
});
