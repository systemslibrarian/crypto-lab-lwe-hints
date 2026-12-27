/**
 * challenge.ts — the approximate-hint challenge: Hhan et al.'s Algorithm 3
 * (NONZEROENTRYGUESS, ePrint 2026/1081) at toy parameters.
 *
 * Each hint is (v, l) with l = <v, s> + e over the INTEGERS — no reduction
 * mod q — and e a rounded Gaussian with sigma = 3.19. The secret is sparse
 * ternary with exactly h nonzeros. Recovery correlates every remaining column
 * with the residual, takes the largest |score|, fixes its sign, peels that
 * column off, and repeats h times.
 *
 * The random stream is drawn in the same order as public/challenge/lwe_hints.py
 * (secret, then the 12 verification samples, then hints), so a seed gives the
 * same instance in the browser and in the downloadable Python harness.
 *
 * Randomness here selects an experiment; it is not a cryptographic primitive.
 */
import { mulberry32, centered } from './attack';

export const CH_Q = 4093;
export const CH_SIGMA = 3.19;
export const CH_ERROR_BOUND = 2;
export const CH_VERIFY_SAMPLES = 12;
export const CH_MAX_HINTS = 256;
/** Seeds stride by this prime in a success-rate measurement. */
export const CH_SEED_STRIDE = 7919;

export interface ApproxHint {
  v: number[];
  l: number;
}

export interface ChallengeInstance {
  n: number;
  h: number;
  seed: number;
  secret: number[];
  hints: ApproxHint[];
  /** Ordinary mod-q LWE samples with errors in [-2, 2], used only to check a candidate. */
  verifyA: number[][];
  verifyB: number[];
}

export interface ScoredColumn {
  index: number;
  score: number;
}

export interface GuessRound {
  step: number;
  index: number;
  sign: 1 | -1;
  score: number;
  runnerUpAbs: number;
  leaders: ScoredColumn[];
}

export interface ChallengeResult {
  n: number;
  h: number;
  seed: number;
  m: number;
  recovered: number[];
  rounds: GuessRound[];
  exact: boolean;
  correctCoordinates: number;
  maxResidual: number;
  plantedSupport: number[];
  correctIndices: number[];
}

/** The paper's experimental setting m = round(2·h·log₂h), i.e. C = 2. */
export function paperHintSetting(h: number): number {
  return h < 2 ? 1 : Math.round(2 * h * Math.log2(h));
}

function checkParams(n: number, h: number, seed: number, m: number): void {
  if (!Number.isInteger(n) || n < 8 || n > 512) throw new RangeError('n must be an integer in 8..512');
  if (!Number.isInteger(h) || h < 1 || h > n) throw new RangeError('h must be an integer in 1..n');
  if (!Number.isInteger(seed) || seed < 1) throw new RangeError('seed must be a positive integer');
  if (!Number.isInteger(m) || m < 1 || m > CH_MAX_HINTS)
    throw new RangeError(`m must be an integer in 1..${CH_MAX_HINTS}`);
}

export function sampleChallenge(n: number, h: number, seed: number, m: number): ChallengeInstance {
  checkParams(n, h, seed, m);
  const rng = mulberry32(seed);

  const positions = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < h; i++) {
    const j = i + Math.floor(rng() * (n - i));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  const secret = new Array<number>(n).fill(0);
  for (let i = 0; i < h; i++) secret[positions[i]] = rng() < 0.5 ? -1 : 1;

  const verifyA: number[][] = [];
  const verifyB: number[] = [];
  for (let i = 0; i < CH_VERIFY_SAMPLES; i++) {
    const row = Array.from({ length: n }, () => Math.floor(rng() * CH_Q));
    let value = 0;
    for (let j = 0; j < n; j++) if (secret[j]) value += row[j] * secret[j];
    const error = Math.floor(rng() * 5) - 2;
    verifyA.push(row);
    verifyB.push((((value + error) % CH_Q) + CH_Q) % CH_Q);
  }

  const half = Math.floor(CH_Q / 2);
  const hints: ApproxHint[] = [];
  for (let k = 0; k < m; k++) {
    const v = Array.from({ length: n }, () => -half + Math.floor(rng() * CH_Q));
    let value = 0;
    for (let j = 0; j < n; j++) if (secret[j]) value += v[j] * secret[j];
    const u1 = Math.max(rng(), 1e-15);
    const u2 = rng();
    const e = Math.round(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * CH_SIGMA);
    hints.push({ v, l: value + e });
  }

  return { n, h, seed, secret, hints, verifyA, verifyB };
}

/**
 * Algorithm 3. Reads only the hints and the public n, h. Ties break toward the
 * lower index, matching reference.py.
 */
export function nonzeroEntryGuess(
  hints: readonly ApproxHint[],
  n: number,
  h: number,
  leaderCount = 12,
): { recovered: number[]; rounds: GuessRound[] } {
  if (hints.length === 0) throw new RangeError('at least one hint is required');
  const m = hints.length;
  const active = Array.from({ length: n }, (_, i) => i);
  const c = hints.map((x) => x.l);
  const recovered = new Array<number>(n).fill(0);
  const rounds: GuessRound[] = [];

  for (let step = 0; step < h; step++) {
    const scored: ScoredColumn[] = active.map((index) => {
      let score = 0;
      for (let k = 0; k < m; k++) score += hints[k].v[index] * c[k];
      return { index, score };
    });
    scored.sort((a, b) => Math.abs(b.score) - Math.abs(a.score) || a.index - b.index);
    const winner = scored[0];
    const sign: 1 | -1 = winner.score >= 0 ? 1 : -1;
    recovered[winner.index] = sign;
    rounds.push({
      step: step + 1,
      index: winner.index,
      sign,
      score: winner.score,
      runnerUpAbs: Math.abs(scored[1]?.score ?? 0),
      leaders: scored.slice(0, leaderCount),
    });
    for (let k = 0; k < m; k++) c[k] -= sign * hints[k].v[winner.index];
    active.splice(active.indexOf(winner.index), 1);
  }
  return { recovered, rounds };
}

export function verifyResidual(inst: ChallengeInstance, candidate: readonly number[]): number {
  let worst = 0;
  for (let i = 0; i < inst.verifyA.length; i++) {
    let value = 0;
    for (let j = 0; j < inst.n; j++) if (candidate[j]) value += inst.verifyA[i][j] * candidate[j];
    worst = Math.max(worst, Math.abs(centered(inst.verifyB[i] - value, CH_Q)));
  }
  return worst;
}

export function runChallenge(n: number, h: number, seed: number, m: number): ChallengeResult {
  const inst = sampleChallenge(n, h, seed, m);
  const { recovered, rounds } = nonzeroEntryGuess(inst.hints, n, h);
  const s = inst.secret;
  return {
    n,
    h,
    seed,
    m,
    recovered,
    rounds,
    exact: recovered.every((x, i) => x === s[i]),
    correctCoordinates: recovered.reduce((sum, x, i) => sum + (x === s[i] ? 1 : 0), 0),
    maxResidual: verifyResidual(inst, recovered),
    plantedSupport: s.flatMap((x, i) => (x ? [i] : [])),
    correctIndices: recovered.flatMap((x, i) => (x && x === s[i] ? [i] : [])),
  };
}

export interface SuccessRate {
  trials: number;
  successes: number;
  meanCorrect: number;
}

/** Run `trials` fresh seeds (seed, seed + 7919, …) and count exact recoveries. */
export function measureSuccess(n: number, h: number, seed: number, m: number, trials = 40): SuccessRate {
  let successes = 0;
  let correct = 0;
  for (let i = 0; i < trials; i++) {
    const r = runChallenge(n, h, seed + i * CH_SEED_STRIDE, m);
    if (r.exact) successes++;
    correct += r.correctCoordinates;
  }
  return { trials, successes, meanCorrect: correct / trials };
}
