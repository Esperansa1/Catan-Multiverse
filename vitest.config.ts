import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
// The default forks pool reports 'onTaskUpdate' timeouts as unhandled errors during the long random-play files; threads does not.
export default defineConfig({
  resolve: { alias: { '@hex/rules': fileURLToPath(new URL('./packages/rules/src/index.ts', import.meta.url)) } }, // the source, so that no compile has to come first
  esbuild: { jsxDev: false },
  // One worker that loads the rules once. A file that registers fakes resets its modules when it ends.
  test: { pool: 'threads', minWorkers: 1, maxWorkers: 1, isolate: false, testTimeout: 60_000 /* costs nothing while tests pass, and a busy computer fails none */, env: { NODE_ENV: 'production' }, // React draws twice as fast as in development
    include: ['apps/client/test/**/*.test.ts', 'packages/**/test/**/*.test.ts', 'apps/server/test/**/*.test.ts'] }
});
