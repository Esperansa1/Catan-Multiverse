/** How finely the 3D table is drawn, learned from how long its frames take on this computer. */

/** Step 0 is the finest picture. Every later one is a share of the screen's own pixels. */
export const STEPS = [1, .75, .5, .35, .25] as const;
/** Frames that count together, the milliseconds the middle one of them may take, and the share of its time a step must bring it down to. */
const SLOW = { frames: 8, ms: 22, gain: .9 } as const;
/** Computers with no more processor threads than this start without the finest picture. */
const WEAK = 4;

export function newPace(threads: number) {
  let gaps: number[] = [], before = Infinity, settled = false;
  const pace = {
    step: threads <= WEAK ? 1 : 0,
    /** Shadows are not drawn again until nothing moves. */
    shadowsWait: false,
    /** Told how long each frame of a movement took. */
    frame: (ms: number) => {
      gaps.push(ms); if (settled || gaps.length < SLOW.frames) return;
      const typical = gaps.sort((a, b) => a - b)[SLOW.frames / 2]!; gaps = [];
      if (typical <= SLOW.ms) return;
      pace.shadowsWait = true;
      // Fewer pixels did not help, so it is not the graphics card that is slow.
      if (typical > before * SLOW.gain) { pace.step--; settled = true; }
      else if (pace.step < STEPS.length) { before = typical; pace.step++; }
    }
  };
  return pace;
}
