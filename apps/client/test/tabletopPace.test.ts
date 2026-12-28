import { expect, it } from 'vitest';
import { STEPS, newPace } from '../src/tabletopPace';

/** Plays a long movement on a computer whose frames take `ms(step)`. */
const play = (pace: ReturnType<typeof newPace>, ms: (step: number) => number) => { for (let i = 0; i < 200; i++) pace.frame(ms(pace.step)); return pace; };

it('keeps the finest picture on a computer that draws it in time, whatever one frame took', () => {
  expect(play(newPace(8), () => 16.7)).toMatchObject({ step: 0, shadowsWait: false });
  let i = 0; expect(play(newPace(8), () => i++ % 5 ? 16.7 : 200)).toMatchObject({ step: 0, shadowsWait: false });
});
it('draws coarser until a slow graphics card keeps up, and no further', () => {
  expect(play(newPace(8), step => [90, 40, 18][step]!)).toMatchObject({ step: 2, shadowsWait: true });
  expect(play(newPace(8), step => 1000 / (step + 1)).step).toBe(STEPS.length);
});
it('goes back when fewer pixels do not help, as with a slow processor or a browser held to 30 frames', () => {
  expect(play(newPace(8), () => 33)).toMatchObject({ step: 0, shadowsWait: true });
});
it('starts without the finest picture on few processor threads', () => expect(newPace(4).step).toBe(1));
