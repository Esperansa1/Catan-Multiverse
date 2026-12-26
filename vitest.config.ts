import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
// The default forks pool reports 'onTaskUpdate' timeouts as unhandled errors during the long random-play files; threads does not.
export default defineConfig({
  resolve: { alias: { '@hex/rules': fileURLToPath(new URL('./packages/rules/src/index.ts', import.meta.url)) } }, // the source, so that no compile has to come first
  test: { pool: 'threads', minWorkers: 1, maxWorkers: 5, // as many as there are long files; more threads only cost start-up
    include: ['apps/client/test/**/*.test.ts', 'packages/**/test/**/*.test.ts', 'apps/server/test/**/*.test.ts'] }
});
