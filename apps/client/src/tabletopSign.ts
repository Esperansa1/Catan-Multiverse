import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SIGN } from './handLayout';
import { WOOD_TOP } from './tabletopRoom';
import { spotIn, type Place } from './tabletopSeating';
import type { Shop } from './tabletopShop';

/** On the 3D table: the wooden sign behind the dice that says what the table waits for. */
export interface SignFacts {
  text: string; /** `mine`: it waits for this viewer. */ mine: boolean;
  /** The last event, below it. */
  note?: string; /** Time left, and whether it is nearly up. */ time?: string; urgent?: boolean;
}
/** The writing, in pixels of its picture: letters as large as fit, up to these. */
const INK = { width: 1024, height: 392, edge: 36, text: 88, alone: 220, note: 50, noteLines: 2, line: 1.12 } as const;
const LOOK = { mine: { wood: '#e9b34f', ink: '#2a1a0c' }, other: { wood: '#7a4719', ink: '#fff7e0' }, frame: '#4a2c0b', glow: '#ffe066', paper: '#fffdf2', urgent: '#b02a12' } as const;
const THICK = .07;
const HOP = { duration: 640, lift: .3 } as const;

/** Breaks a text at its spaces into lines no wider than `width`; what does not fit in `most` lines ends in dots. */
export function wrap(text: string, width: number, most: number, measure: (line: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) { const last = lines.at(-1); if (last !== undefined && measure(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); }
  if (lines.length <= most && lines.every(line => measure(line) <= width)) return lines;
  return lines.slice(0, most).map((line, i) => { const cut = i === most - 1 && lines.length > most; if (!cut && measure(line) <= width) return line;
    while (line && measure(`${line}…`) > width) line = line.slice(0, -1); return `${line.trimEnd()}…`; });
}

export function postSign({ scene, draw, move, slant }: Shop) {
  const sheet = document.createElement('canvas'); sheet.width = INK.width; sheet.height = INK.height;
  const ink = sheet.getContext('2d')!, writing = new CanvasTexture(sheet); writing.colorSpace = SRGBColorSpace; writing.anisotropy = slant;
  const board = new MeshStandardMaterial({ roughness: .6 }), post = new MeshStandardMaterial({ color: LOOK.frame, roughness: .7 }), group = new Group(), slope = new Group();
  const add = (parent: Group, mesh: Mesh, x: number, y: number, z: number) => { mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  add(slope, new Mesh(new RoundedBoxGeometry(SIGN.width, SIGN.height, THICK, 3, .03), post), 0, SIGN.height / 2, -THICK / 2);
  add(slope, new Mesh(new RoundedBoxGeometry(SIGN.width - .1, SIGN.height - .1, THICK, 3, .03), board), 0, SIGN.height / 2, -THICK / 2 + .025);
  add(slope, new Mesh(new PlaneGeometry(SIGN.width - .12, (SIGN.width - .12) * INK.height / INK.width), new MeshStandardMaterial({ map: writing, transparent: true, roughness: .8 })), 0, SIGN.height / 2, .03).castShadow = false;
  const glow = add(slope, new Mesh(new RoundedBoxGeometry(SIGN.width + .07, SIGN.height + .07, THICK * .6, 3, .02), new MeshBasicMaterial({ color: LOOK.glow, toneMapped: false })), 0, SIGN.height / 2, -THICK / 2); glow.castShadow = false;
  slope.rotation.x = -SIGN.lean; slope.position.y = SIGN.up; group.add(slope);
  // Two feet it stands on, and a leg behind each.
  for (const side of [-1, 1]) {
    add(group, new Mesh(new RoundedBoxGeometry(.14, .1, .62, 2, .03), post), side * SIGN.width * .36, .05, -.2);
    const leg = add(group, new Mesh(new RoundedBoxGeometry(.08, .78, .07, 2, .02), post), side * SIGN.width * .36, .36, -.42); leg.rotation.x = .12;
  }
  group.visible = false; scene.add(group);

  let written = '', facts: SignFacts | undefined;
  const font = (size: number, weight = 700) => { ink.font = `${weight} ${size}px 'Figtree Variable', 'Segoe UI', sans-serif`; };
  const paint = () => {
    if (!facts) return;
    const { text, note, time, mine, urgent } = facts, look = mine ? LOOK.mine : LOOK.other, room = INK.width - 2 * INK.edge;
    board.color.set(look.wood); glow.visible = mine; ink.clearRect(0, 0, INK.width, INK.height); ink.textBaseline = 'middle';
    // The time first: the words get what is left of the line.
    font(INK.text); const clock = time ? ink.measureText(time).width + 48 : 0, wide = room - (clock ? clock + 28 : 0);
    const high = note ? INK.height - INK.edge - INK.note * INK.noteLines * INK.line - 40 : INK.height - INK.edge, most = note ? INK.text : INK.alone;
    let size: number = most, lines: string[] = [];
    for (;; size -= 4) { font(size); lines = wrap(text, wide, Math.max(1, Math.floor(high / (size * INK.line))), line => ink.measureText(line).width); if (size <= 40 || !lines.some(line => line.endsWith('…'))) break; }
    const middle = note ? 22 + high / 2 : INK.height / 2, put = (rows: string[], size: number, y: number, x: number) => rows.forEach((row, i) => ink.fillText(row, x, y + (i - (rows.length - 1) / 2) * size * INK.line));
    ink.fillStyle = look.ink; ink.textAlign = clock ? 'left' : 'center'; put(lines, size, middle, clock ? INK.edge : INK.width / 2);
    if (time) { const left = INK.width - INK.edge - clock; ink.fillStyle = urgent ? LOOK.paper : mine ? 'rgb(42 26 12 / 14%)' : 'rgb(0 0 0 / 28%)'; ink.beginPath(); ink.roundRect(left, middle - 56, clock, 112, 24); ink.fill();
      font(INK.text); ink.fillStyle = urgent ? LOOK.urgent : look.ink; ink.textAlign = 'center'; ink.fillText(time, left + clock / 2, middle + 4); }
    if (note) { font(INK.note, 500); ink.fillStyle = look.ink; ink.textAlign = 'center'; const rows = wrap(note, room, INK.noteLines, line => ink.measureText(line).width);
      put(rows, INK.note, INK.height - INK.edge * .7 - INK.note * INK.noteLines * INK.line / 2, INK.width / 2); }
    writing.needsUpdate = true; draw();
  };
  void document.fonts.load("700 20px 'Figtree Variable'").then(paint);
  return {
    place: (dice: Place) => { const at = spotIn(dice, 0, SIGN.nearer); group.position.set(at.x, WOOD_TOP, at.y); group.rotation.y = dice.turn; },
    /** Writes these words; the same ones again cost nothing. */
    set: (next: SignFacts) => { const look = JSON.stringify(next); if (look === written) return; written = look;
      // It hops when it starts to wait for this viewer.
      if (facts && next.mine && !facts.mine) move(group, HOP.duration, t => { group.position.y = WOOD_TOP + Math.abs(Math.sin(2 * Math.PI * t)) * (1 - t) * HOP.lift; });
      facts = next; group.visible = true; paint(); },
    dispose: () => writing.dispose()
  };
}
