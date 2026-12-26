import { describe, it } from 'vitest';
import { casesFor } from './helpers.js';
import { expectTablePlays } from './record.js';

/** Apart from random-play.test.ts only so that the two run side by side. */
describe('random play with five and six players', { timeout: 60_000 }, () => {
  for (const testCase of [5, 6].flatMap(casesFor)) it(testCase[0], () => expectTablePlays(testCase));
});
