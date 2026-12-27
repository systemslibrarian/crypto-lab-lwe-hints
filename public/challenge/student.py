"""Starter for the LWE Hints Challenge. Replace the TODO with your solver."""

from typing import List, Sequence, Tuple

from lwe_hints import HintLab

Hint = Tuple[Sequence[int], int]


def recover(hints: Sequence[Hint], n: int, h: int) -> List[int]:
    """Return a ternary vector of length n and Hamming weight h.

    Each hint is (v, l), satisfying l = <v,s> + e over the integers.
    You may use only these hints and the public parameters n and h.
    """
    raise NotImplementedError("Your recovery algorithm goes here")


def main() -> None:
    lab = HintLab(n=128, h=4, seed=7, sigma=3.19)
    hints = [lab.hint() for _ in range(16)]  # The reference succeeds on ~18% of seeds at 16 hints. Can you beat its success rate at this budget, or match it with fewer?
    candidate = recover(hints, lab.n, lab.h)
    result = lab.submit(candidate)
    print(result)
    if result["exact"]:
        print(f"Recovered with {result['hints_used']} hints; prior n/2 baseline = {lab.n // 2}")
    else:
        print(f"Not exact: {result['correct_coordinates']} of {lab.n} coordinates correct")


if __name__ == "__main__":
    main()
