// Starts what the browser tests play on: the game server with its test hooks, and a built client.
// A built client loads in a fraction of the time and CPU that the dev server's separate modules take.
// Every test reads the rules' source, so nothing waits for a compile; `npm run test:all` checks their types meanwhile.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const path = file => fileURLToPath(new URL(`../../${file}`, import.meta.url));
const bin = createRequire(import.meta.url).resolve;
const outDir = path('node_modules/.cache/e2e-client'), stamp = join(outDir, '.built');
/** When a file, or anything in a folder (deletions included), last changed. */
const changed = file => Math.max(statSync(file).mtimeMs, ...(statSync(file).isDirectory() ? readdirSync(file, { recursive: true }).map(name => statSync(join(file, name)).mtimeMs) : []));
const sources = ['apps/client/src', 'apps/client/index.html', 'apps/client/vite.config.ts', 'packages/rules/src', 'package-lock.json', 'tests/e2e/serve.mjs'];
const stale = !existsSync(stamp) || Math.max(...sources.map(file => changed(path(file)))) > Number(readFileSync(stamp, 'utf8'));
const started = Date.now();
const server = spawn(process.execPath, [bin('tsx/cli'), '--tsconfig', path('tests/tsconfig.json'), 'src/index.ts'], { cwd: path('apps/server'), stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, HEX_E2E_HOOKS: '1' } })
  .on('exit', code => process.exit(code ?? 1));
const listening = new Promise(resolve => server.stdout.on('data', text => { if (String(text).includes('listening')) resolve(); }));
if (stale) {
  // Only the test browser loads this, so skip what makes a build small or old-browser safe: that is half its time.
  const { build } = await import('vite'); // here, because loading it takes a while
  await build({ root: path('apps/client'), mode: 'e2e', logLevel: 'warn', build: { outDir, emptyOutDir: true, copyPublicDir: false, minify: false, cssMinify: false, target: 'esnext', modulePreload: false, reportCompressedSize: false, rollupOptions: { treeshake: false } },
    // The one-file version of the icons: bundling its 1,600 modules takes longer than the whole client.
    resolve: { alias: { 'lucide-react': bin('lucide-react') } },
    define: { 'import.meta.env.VITE_SERVER_URL': 'window.e2eServer' } }); // set in the page below, so one build serves any port
  writeFileSync(stamp, String(started));
}
await listening;
// The tests read the page, not its pixels, and painting it took almost half of the browser's CPU. Unseen, everything can still be measured and clicked.
const page = readFileSync(join(outDir, 'index.html'), 'utf8').replace('<head>', `$&<script>window.e2eServer = 'ws://127.0.0.1:${process.env.PORT ?? 2567}'</script>`)
  .replace('</head>', process.env.E2E_PAINT ? '$&' : '<style>body { opacity: 0 !important; }</style>$&');
// The art is served from its own folder: copying it into the build took longer than anything else but the bundling.
express().get('/', (_request, response) => { response.type('html').send(page); }).use(express.static(outDir), express.static(path('assets')))
  .listen(Number(process.env.CLIENT_PORT ?? 5173), '127.0.0.1', error => {
    if (error) throw error;
    console.log('Ready for the browser tests'); // playwright.config.ts waits for this line
  });
