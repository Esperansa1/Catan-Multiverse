import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import type { Board } from '@hex/rules';
import { headingOf } from '../src/art';

it('a ship lies along its edge, whichever corner the edge names first', () => {
  const corners = { top: { x: 0, y: -1 }, right: { x: .87, y: -.5 }, low: { x: .87, y: .5 }, bottom: { x: 0, y: 1 } };
  const heading = (a: string, b: string) => headingOf({ vertices: corners, edges: { e: { a, b } } } as unknown as Board, 'e');
  for (const [a, b, expected] of [['top', 'right', 'falling'], ['right', 'low', 'vertical'], ['low', 'bottom', 'rising']] as const)
    expect([heading(a, b), heading(b, a)]).toEqual([expected, expected]);
});

it('no picture has letters: a page shows it as an image, which cannot load their font', () => {
  const at = fileURLToPath(new URL('../../../assets', import.meta.url));
  const files = ['', 'exp'].flatMap(folder => readdirSync(join(at, folder)).filter(name => name.endsWith('.svg')).map(name => join(folder, name)));
  expect(files.filter(file => readFileSync(join(at, file), 'utf8').includes('<text'))).toEqual([]);
});

it('every picture and sound the client names exists, and none is left over', () => {
  const at = (path: string) => fileURLToPath(new URL(path, import.meta.url)), src = at('../src');
  const code = [at('../index.html'), ...readdirSync(src).map(file => join(src, file))].map(file => readFileSync(file, 'utf8')).join('\n');
  const isMedia = (name: string) => /\.(svg|png|ogg)$/.test(name);
  const named = new Set([...code.matchAll(/\/([\w-]+\.\w+)\b/g)].map(match => match[1]!).filter(isMedia));
  for (let face = 1; face <= 6; face++) named.add(`dice_${face}.svg`);
  const files = ['', 'sounds', 'exp'].map(folder => readdirSync(at(`../../../assets/${folder}`)).filter(isMedia));
  expect([...named].filter(name => !files.flat().includes(name)), 'missing').toEqual([]);
  // The names in assets/exp are put together from pieces and colours: the pictures in tests/e2e/assets.spec.ts check those.
  expect([...files[0]!, ...files[1]!].filter(name => !named.has(name)), 'unused').toEqual([]);
});
