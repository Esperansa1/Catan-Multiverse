import { describe, it } from 'vitest';
import { casesFor } from './helpers.js';
import { REPLAYS, expectReplay } from './record.js';

/** Apart from replay.test.ts only so that the two run side by side: these are the longest games. */
describe('replay of Explorers & Pirates', { timeout: 60_000 }, () => {
  for (const testCase of casesFor(3).filter(([, , , expansions]) => expansions.includes('explorersPirates')))
    it(`${testCase[0]}: ${REPLAYS}`, () => expectReplay(testCase));
});
