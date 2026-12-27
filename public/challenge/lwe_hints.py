"""Local oracle for the LWE Hints Challenge.

No third-party packages. The hidden secret and verification samples are private
only by convention: this is a downloadable teaching harness, not a cheat-proof
remote contest. Students should implement recovery using only public parameters
and the tuples returned by hint().
"""

from __future__ import annotations

import math
from typing import Dict, List, Sequence, Tuple


class Mulberry32:
    """Seeded PRNG for reproducible experiments, not cryptographic randomness."""

    def __init__(self, seed: int):
        self.a = seed & 0xFFFFFFFF

    def random(self) -> float:
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = self.a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296


class HintLab:
    """A seeded sparse-ternary secret with a one-hint-at-a-time interface.

    hint() returns (v, l), where v is uniform over centered Z_q entries and
    l = <v,s> + e over the INTEGERS, with e rounded from N(0, sigma^2).
    There is no modular reduction on hints. submit() separately checks the
    candidate against 12 ordinary modular LWE samples with errors in [-2, 2].
    """

    def __init__(
        self,
        n: int = 128,
        h: int = 4,
        seed: int = 7,
        sigma: float = 3.19,
        q: int = 4093,
        max_hints: int = 256,
    ):
        if not isinstance(n, int) or not 8 <= n <= 512:
            raise ValueError("n must be an integer in 8..512")
        if not isinstance(h, int) or not 1 <= h <= n:
            raise ValueError("h must be an integer in 1..n")
        if not isinstance(seed, int) or seed < 1:
            raise ValueError("seed must be a positive integer")
        if not isinstance(q, int) or q < 33 or q % 2 == 0:
            raise ValueError("q must be an odd integer of at least 33")
        if sigma < 0 or not math.isfinite(sigma):
            raise ValueError("sigma must be finite and non-negative")
        if not isinstance(max_hints, int) or max_hints < 1:
            raise ValueError("max_hints must be positive")

        self.n, self.h, self.seed = n, h, seed
        self.sigma, self.q, self.max_hints = float(sigma), q, max_hints
        self.hints_used = 0
        self.submitted = False
        self._rng = Mulberry32(seed)
        self._secret = self._sample_secret()
        self._lwe_a, self._lwe_b = self._sample_lwe(12)

    def _sample_secret(self) -> List[int]:
        positions = list(range(self.n))
        for i in range(self.h):
            j = i + int(self._rng.random() * (self.n - i))
            positions[i], positions[j] = positions[j], positions[i]
        secret = [0] * self.n
        for i in positions[: self.h]:
            secret[i] = -1 if self._rng.random() < 0.5 else 1
        return secret

    def _sample_lwe(self, samples: int) -> Tuple[List[List[int]], List[int]]:
        a_rows, b_values = [], []
        for _ in range(samples):
            row = [int(self._rng.random() * self.q) for _ in range(self.n)]
            value = sum(row[j] * self._secret[j] for j in range(self.n) if self._secret[j])
            error = int(self._rng.random() * 5) - 2
            a_rows.append(row)
            b_values.append((value + error) % self.q)
        return a_rows, b_values

    def hint(self) -> Tuple[List[int], int]:
        """Return one fresh approximate hint and increment hints_used once."""
        if self.submitted:
            raise RuntimeError("this run has already been submitted")
        if self.hints_used >= self.max_hints:
            raise RuntimeError(f"hint limit reached ({self.max_hints})")

        half = self.q // 2
        v = [-half + int(self._rng.random() * self.q) for _ in range(self.n)]
        value = sum(v[j] * self._secret[j] for j in range(self.n) if self._secret[j])
        u1 = max(self._rng.random(), 1e-15)
        u2 = self._rng.random()
        error = round(
            math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2) * self.sigma
        )
        self.hints_used += 1
        return v, value + error

    @staticmethod
    def _centered(value: int, q: int) -> int:
        value %= q
        return value - q if value > q / 2 else value

    def submit(self, candidate: Sequence[int]) -> Dict[str, object]:
        """Score one ternary weight-h candidate; a run accepts one submission."""
        if self.submitted:
            raise RuntimeError("this run has already been submitted")
        candidate = list(candidate)
        if len(candidate) != self.n:
            raise ValueError(f"candidate must contain exactly {self.n} coordinates")
        if any(not isinstance(x, int) or isinstance(x, bool) or x not in (-1, 0, 1) for x in candidate):
            raise ValueError("candidate entries must be integers in {-1, 0, +1}")
        if sum(x != 0 for x in candidate) != self.h:
            raise ValueError(f"candidate must have Hamming weight {self.h}")

        self.submitted = True
        residuals = []
        for row, b in zip(self._lwe_a, self._lwe_b):
            value = sum(row[j] * candidate[j] for j in range(self.n) if candidate[j])
            residuals.append(abs(self._centered(b - value, self.q)))
        return {
            "exact": candidate == self._secret,
            "correct_coordinates": sum(x == s for x, s in zip(candidate, self._secret)),
            "hints_used": self.hints_used,
            "max_residual": max(residuals),
            "error_bound": 2,
            # Revealed only after submission so a visual audit can mark the trace.
            "planted_support": [i for i, x in enumerate(self._secret) if x != 0],
            "correct_recovered_indices": [
                i for i, x in enumerate(candidate) if x != 0 and x == self._secret[i]
            ],
        }
