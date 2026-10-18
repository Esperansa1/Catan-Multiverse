import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

const source = resolve(process.argv[2] ?? 'references/colonist.io.har');
const destination = resolve(process.argv[3] ?? 'assets/colonist');
const entries = JSON.parse(readFileSync(source, 'utf8')).log?.entries ?? [];
const extracted = new Map();
const filenamePattern = /^([a-zA-Z0-9_-]+)\.[a-f0-9]{20,}\.(svg|png|gif|webp)$/;
mkdirSync(destination, { recursive: true });

for (const entry of entries) {
  let path;
  try { path = new URL(entry.request.url).pathname; } catch { continue; }
  if (!path.startsWith('/dist/assets/')) continue;
  const match = path.split('/').at(-1)?.match(filenamePattern);
  if (!match) continue;
  const content = entry.response?.content;
  if (!content?.text) continue;
  const name = `${match[1]}.${match[2]}`;
  const bytes = Buffer.from(content.text, content.encoding === 'base64' ? 'base64' : 'utf8');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const previous = extracted.get(name);
  if (previous && previous !== digest) throw new Error(`Conflicting versions of ${name}`);
  if (previous) continue;
  writeFileSync(join(destination, name), bytes);
  extracted.set(name, digest);
}

process.stdout.write(`Extracted ${extracted.size} distinct game assets into ${destination}\n`);
