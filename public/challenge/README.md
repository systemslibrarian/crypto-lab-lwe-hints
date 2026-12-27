# LWE Hints Challenge

The interactive version runs in the lab itself:
https://systemslibrarian.github.io/crypto-lab-lwe-hints/#challenge

Recover a hidden sparse-ternary secret from as few approximate hints as possible.
The oracle returns one hint per call:

    v, l = lab.hint()       # l = <v,s> + e over the integers

The secret `s` has length `n`, exactly `h` nonzero entries, and values in
`{-1, 0, +1}`. Hint errors are rounded Gaussian samples with standard deviation
`sigma=3.19`; use `sigma=0` for perfect hints. Hints are not reduced modulo q.

## Run

Requires Python 3.10+ and no third-party packages.

    python3 reference.py                 # default: n=128, h=4, m=16, seed=7
    python3 reference.py --m 24 --seed 4
    python3 reference.py --sigma 0 --m 16
    python3 -m unittest -v

To attempt the challenge, edit `recover()` in `student.py`, then run:

    python3 student.py

Your solver receives only the collected `(v, l)` tuples and public `n` and `h`.
Call `lab.submit(candidate)` once. The result reports exact recovery, correct
coordinates, hints used, and an independent modular-LWE residual check.

## Reference method

`reference.py` implements Hhan et al.'s Algorithm 3, NONZEROENTRYGUESS:

1. Treat hint vectors as columns `A_j` and hint values as the response `c`.
2. Compute every remaining score `X_j = <A_j,c>`.
3. Select `j` maximizing `|X_j|` and set `s_j = sign(X_j)`.
4. Update `c <- c - s_j*A_j`, remove column `j`, and repeat until h entries are set.

This is a genuine small-scale recovery algorithm, but recovery is probabilistic.
A failed run is a failed run; do not silently reroll it when reporting results.
The paper's experimental setting `m = round(2*h*log2(h))` (C = 2) is a
heuristic under its Gaussian Approximation Assumption, not a guarantee for every
seed: at the default n=128, h=4, m=16 the reference recovers the key on roughly
18% of seeds (40-seed run: 7/40), and seed 7 happens to be one of the successes.

The local source necessarily contains the planted secret. It is a teaching
harness, not a cheat-proof judging service; do not inspect `_secret` or the PRNG
state while solving. All secrets are synthetic and generated locally.
