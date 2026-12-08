import { defineConfig } from 'vitest/config';
// The default forks pool reports 'onTaskUpdate' timeouts as unhandled errors during the long random-play files; threads does not.
export default defineConfig({
  test: { pool: 'threads', include: ['packages/**/test/**/*.test.ts', 'apps/server/test/**/*.test.ts'] }
});
