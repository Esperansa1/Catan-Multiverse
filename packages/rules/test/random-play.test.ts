import { describe, it } from 'vitest';
import { casesFor } from './helpers.js';
import { expectTablePlays } from './record.js';

/** Three players are covered by the replay tests, which play every scenario to a winner. */
describe('random play with four to six players', { timeout: 60_000 }, () => {
  for (const testCase of [4, 5, 6].flatMap(casesFor)) it(testCase[0], () => expectTablePlays(testCase));
});
