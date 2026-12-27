"""Reference solution: Hhan et al. Algorithm 3, NONZEROENTRYGUESS."""

import argparse
import math
from typing import List, Sequence, Tuple

from lwe_hints import HintLab

Hint = Tuple[Sequence[int], int]


def nonzero_entry_guess(hints: Sequence[Hint], n: int, h: int) -> Tuple[List[int], List[dict]]:
    """Recover a weight-h ternary secret by iterative correlation and peeling."""
    if not hints:
        raise ValueError("at least one hint is required")
    m = len(hints)
    active = list(range(n))
    response = [l for _, l in hints]
    recovered = [0] * n
    trace = []

    for step in range(h):
        scores = []
        for j in active:
            score = sum(hints[k][0][j] * response[k] for k in range(m))
            scores.append((j, score))
        scores.sort(key=lambda item: (-abs(item[1]), item[0]))
        j, score = scores[0]
        sign = 1 if score >= 0 else -1
        recovered[j] = sign
        trace.append({
            "round": step + 1,
            "index": j,
            "sign": sign,
            "score": score,
            "runner_up_abs": abs(scores[1][1]) if len(scores) > 1 else 0,
        })
        for k in range(m):
            response[k] -= sign * hints[k][0][j]
        active.remove(j)

    return recovered, trace


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--n", type=int, default=128)
    parser.add_argument("--h", type=int, default=4)
    parser.add_argument("--m", type=int, default=16, help="number of hints to request")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--sigma", type=float, default=3.19, help="0 gives perfect hints")
    args = parser.parse_args()

    lab = HintLab(n=args.n, h=args.h, seed=args.seed, sigma=args.sigma)
    hints = [lab.hint() for _ in range(args.m)]
    candidate, trace = nonzero_entry_guess(hints, args.n, args.h)
    result = lab.submit(candidate)

    scale = args.m * lab.q * lab.q / 12
    print(f"Algorithm 3: n={args.n}, h={args.h}, m={args.m}, seed={args.seed}, sigma={args.sigma}")
    print(f"paper's setting ⌊2h·log₂h⌉ (m = C·h·log₂h, C=2) = {round(2 * args.h * math.log2(args.h))}; prior n/2 = {args.n // 2}")
    for row in trace:
        normalized = row["score"] / scale
        print(
            f"round {row['round']}: index={row['index']:3d}, sign={row['sign']:+d}, "
            f"normalized score={normalized:+.3f}, runner-up={row['runner_up_abs'] / scale:.3f}"
        )
    print(dict(result))
    print("SECRET RECOVERED" if result["exact"] else "RECOVERY FAILED — try more hints or another seed")


if __name__ == "__main__":
    main()
