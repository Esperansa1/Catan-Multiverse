import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
// The default forks pool reports 'onTaskUpdate' timeouts as unhandled errors during the long random-play files; threads does not.
export default defineConfig({
  resolve: { alias: { '@hex/rules': fileURLToPath(new URL('./packages/rules/src/index.ts', import.meta.url)) } }, // the source, so that no compile has to come first
  test: { pool: 'threads', minWorkers: 1, maxWorkers: 2, // beside the browser tests these still finish first; more threads only make both slower
    include: ['apps/client/test/**/*.test.ts', 'packages/**/test/**/*.test.ts', 'apps/server/test/**/*.test.ts'] }
});
