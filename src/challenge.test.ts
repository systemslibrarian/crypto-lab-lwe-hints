import { describe, it, expect } from 'vitest';
import {
  CH_Q,
  CH_ERROR_BOUND,
  measureSuccess,
  nonzeroEntryGuess,
  paperHintSetting,
  runChallenge,
  sampleChallenge,
  verifyResidual,
} from './challenge';

describe('approximate-hint instance', () => {
  it('plants exactly h ternary nonzeros and integer (unreduced) hints', () => {
    const inst = sampleChallenge(128, 4, 7, 16);
    expect(inst.secret.filter((x) => x !== 0)).toHaveLength(4);
    expect(inst.secret.every((x) => x === -1 || x === 0 || x === 1)).toBe(true);
    for (const { v, l } of inst.hints) {
      expect(v).toHaveLength(128);
      expect(v.every((x) => x >= -2046 && x <= 2046)).toBe(true);
      const exact = v.reduce((sum, x, j) => sum + x * inst.secret[j], 0);
      // l - <v,s> is the Gaussian error, small, never a multiple of q.
      expect(Math.abs(l - exact)).toBeLessThan(25);
    }
  });

  it('is reproducible from its seed and differs across seeds', () => {
    expect(sampleChallenge(64, 2, 11, 4)).toEqual(sampleChallenge(64, 2, 11, 4));
    expect(sampleChallenge(64, 2, 11, 4).secret).not.toEqual(sampleChallenge(64, 2, 12, 4).secret);
  });

  it('the planted secret passes the verification samples; a shifted one fails', () => {
    const inst = sampleChallenge(128, 4, 7, 1);
    expect(verifyResidual(inst, inst.secret)).toBeLessThanOrEqual(CH_ERROR_BOUND);
    const shifted = [...inst.secret.slice(1), inst.secret[0]];
    expect(verifyResidual(inst, shifted)).toBeGreaterThan(CH_ERROR_BOUND);
  });

  it('rejects out-of-range parameters', () => {
    expect(() => sampleChallenge(128, 4, 7, 0)).toThrow();
    expect(() => sampleChallenge(128, 4, 7, 257)).toThrow();
    expect(() => sampleChallenge(128, 4, 0, 16)).toThrow();
    expect(() => sampleChallenge(4, 2, 7, 16)).toThrow();
  });
});

describe('Algorithm 3 (NONZEROENTRYGUESS)', () => {
  it('recovers the default seed exactly, in the published round order', () => {
    const r = runChallenge(128, 4, 7, 16);
    expect(r.exact).toBe(true);
    expect(r.rounds.map((x) => x.index)).toEqual([8, 1, 125, 90]);
    expect(r.rounds.map((x) => x.sign)).toEqual([-1, 1, -1, -1]);
    const scale = (16 * CH_Q * CH_Q) / 12;
    expect((r.rounds[0].score / scale).toFixed(3)).toBe('-2.037');
    expect(r.maxResidual).toBeLessThanOrEqual(CH_ERROR_BOUND);
  });

  it('reports a failure as a failure (seed 8 at the same budget)', () => {
    const r = runChallenge(128, 4, 8, 16);
    expect(r.exact).toBe(false);
    expect(r.correctIndices).toHaveLength(0);
    expect(r.correctCoordinates).toBe(120);
    expect(r.maxResidual).toBeGreaterThan(CH_ERROR_BOUND);
  });

  it('with perfect, plentiful hints the peel is exact', () => {
    const inst = sampleChallenge(64, 4, 3, 200);
    const perfect = inst.hints.map(({ v }) => ({ v, l: v.reduce((s, x, j) => s + x * inst.secret[j], 0) }));
    expect(nonzeroEntryGuess(perfect, 64, 4).recovered).toEqual(inst.secret);
  });

  it('the default budget succeeds on roughly one seed in five, as the page states', () => {
    const rate = measureSuccess(128, 4, 7, 16, 40);
    expect(rate.successes).toBe(7);
    expect(rate.meanCorrect).toBeCloseTo(122.5, 1);
  });

  it('more hints raise the success rate', () => {
    const low = measureSuccess(128, 4, 7, 16, 40).successes;
    const high = measureSuccess(128, 4, 7, 96, 40).successes;
    expect(high).toBeGreaterThan(low);
  });

  it('uses the paper setting m = round(2h·log₂h)', () => {
    expect(paperHintSetting(4)).toBe(16);
    expect(paperHintSetting(8)).toBe(48);
    expect(paperHintSetting(32)).toBe(320);
  });
});
