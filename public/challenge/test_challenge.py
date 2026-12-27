import unittest

from lwe_hints import HintLab
from reference import nonzero_entry_guess


class ChallengeTests(unittest.TestCase):
    def test_reference_default_recovers(self):
        lab = HintLab(n=128, h=4, seed=7)
        hints = [lab.hint() for _ in range(16)]
        candidate, trace = nonzero_entry_guess(hints, lab.n, lab.h)
        result = lab.submit(candidate)
        self.assertTrue(result["exact"])
        self.assertEqual(result["correct_coordinates"], 128)
        self.assertEqual(result["hints_used"], 16)
        self.assertLessEqual(result["max_residual"], 2)
        self.assertEqual(len(trace), 4)

    def test_oracle_is_reproducible_and_counts_calls(self):
        a = HintLab()
        b = HintLab()
        self.assertEqual(a.hint(), b.hint())
        self.assertEqual(a.hints_used, 1)
        self.assertEqual(a.hint(), b.hint())
        self.assertEqual(a.hints_used, 2)

    def test_bad_candidate_is_rejected(self):
        lab = HintLab()
        lab.hint()
        with self.assertRaises(ValueError):
            lab.submit([0] * lab.n)

    def test_only_one_submission(self):
        lab = HintLab()
        candidate = [0] * lab.n
        for i in range(lab.h):
            candidate[i] = 1 if i % 2 == 0 else -1
        lab.submit(candidate)
        with self.assertRaises(RuntimeError):
            lab.hint()
        with self.assertRaises(RuntimeError):
            lab.submit(candidate)


if __name__ == "__main__":
    unittest.main()
