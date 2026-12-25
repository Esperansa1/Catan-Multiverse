import { describe, expect, it, vi } from 'vitest';

// The client reads its server address from the page it runs on.
vi.stubGlobal('location', new URL('http://localhost'));
const { climbBetween } = await import('../src/ladders');

type Standing = Parameters<typeof climbBetween>[0];
const at = (a: number, b: number, owner?: string, permanent = false): Standing => ({
  levels: { ada: { trade: a, politics: 0, science: 0 }, bea: { trade: b, politics: 0, science: 0 } },
  metro: owner ? { trade: { owner, city: 'c', permanent } } : {}
});

describe('climbBetween', () => {
  it('finds one improvement and what it won', () => {
    expect(climbBetween(at(2, 0), at(3, 0))).toEqual({ player: 'ada', track: 'trade', level: 3, claim: undefined });
    expect(climbBetween(at(3, 0), at(4, 0, 'ada'))?.claim).toBe('new');
    expect(climbBetween(at(4, 0, 'ada'), at(5, 0, 'ada', true))?.claim).toBe('safe');
    expect(climbBetween(at(4, 4, 'ada'), at(4, 5, 'bea', true))?.claim).toBe('taken');
    expect(climbBetween(at(4, 3, 'ada'), at(4, 4, 'ada'))?.claim).toBeUndefined();
  });
  it('ignores a loaded, restarted or rewound game', () => {
    expect(climbBetween(at(2, 1), at(2, 1))).toBeUndefined();
    expect(climbBetween(at(2, 1), at(3, 2))).toBeUndefined();
    expect(climbBetween(at(1, 0), at(3, 0))).toBeUndefined();
    expect(climbBetween(at(3, 0), at(2, 0))).toBeUndefined();
    expect(climbBetween(at(0, 0), { levels: { cam: { trade: 1, politics: 0, science: 0 } }, metro: {} })).toBeUndefined();
  });
});
