import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve('apps/client/src/constants.ts'), 'utf8');
const DICE_FACES = 6;
const assets = [
  ...[...source.matchAll(/(?:\$\{ASSET_ROOT\}|['"])\/([\w-]+\.(?:svg|png|gif))/g)]
    .map(match => match[1]),
  ...Array.from({ length: DICE_FACES }, (_, index) => `dice_${index + 1}.svg`)
];
const missing = [...new Set(assets)].filter(name => !existsSync(resolve('assets', name)));

if (missing.length) {
  console.error(`Missing client assets: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`Checked ${new Set(assets).size} client assets.`);
}
