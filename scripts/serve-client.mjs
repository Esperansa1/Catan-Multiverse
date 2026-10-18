import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../apps/client/dist/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const port = Number(process.env.CLIENT_PORT ?? 5173);
createServer(async (request, response) => {
  const relative = normalize(decodeURIComponent((request.url ?? '/').split('?')[0])).replace(/^[/\\]+/, '');
  const path = join(root, relative || 'index.html');
  try {
    if (!path.startsWith(root)) throw new Error('Invalid path');
    const target = (await stat(path)).isDirectory() ? join(path, 'index.html') : path;
    response.writeHead(200, { 'content-type': types[extname(target)] ?? 'application/octet-stream' });
    response.end(await readFile(target));
  } catch {
    response.writeHead(404); response.end('Not found');
  }
}).listen(port, () => console.log(`Client preview listening on ${port}`));
