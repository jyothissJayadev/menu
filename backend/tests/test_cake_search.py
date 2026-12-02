import unittest

import numpy as np

from app.services.cake_search import identify_cake, load_references
from app.services.embeddings import DIMENSIONS


def vector(score):
    result = np.zeros(DIMENSIONS, dtype=np.float32)
    result[0] = score
    result[1] = np.sqrt(1 - score**2)
    return result


def search(*references):
    cakes = [{"id": cake_id} for cake_id, _ in references]
    matrix = np.array([vector(score) for _, score in references], dtype=np.float32)
    return identify_cake(vector(1), matrix, cakes)


class CakeSearchTests(unittest.TestCase):
    def test_uses_best_reference_per_cake_and_returns_distinct_candidates(self):
        result = search(("a", 0.9), ("a", 0.89), ("b", 0.72), ("c", 0.68), ("d", 0.61))
        self.assertEqual(result["status"], "matched")
        self.assertEqual(result["cake"]["id"], "a")
        self.assertEqual([candidate["cake_id"] for candidate in result["candidates"]], ["a", "b", "c"])

    def test_rejects_ambiguous_and_low_score_photos(self):
        for references in ((("a", 0.90), ("b", 0.88)), (("a", 0.48), ("b", 0.20))):
            with self.subTest(references=references):
                result = search(*references)
                self.assertEqual(result["status"], "not_found")
                self.assertIsNone(result["cake"])

    def test_single_cake_uses_a_stricter_score(self):
        self.assertEqual(search(("a", 0.70))["status"], "not_found")
        self.assertEqual(search(("a", 0.85))["status"], "matched")

    def test_empty_catalogue_has_no_candidates(self):
        result = identify_cake(None, np.empty((0, DIMENSIONS)), [])
        self.assertEqual(result, {
            "status": "not_found", "cake": None, "similarity": None,
            "frames_processed": 0, "candidates": [],
        })

    def test_invalid_vectors_are_skipped_and_valid_references_normalized(self):
        class Collection:
            def find(self, query, projection):
                return [{
                    "_id": "a", "name": "Cake", "description": "Example", "price_per_kg_paise": 10000,
                    "images": [
                        {"embedding": [1]},
                        {"embedding": [0.0] * DIMENSIONS},
                        {"embedding": [float("nan")] * DIMENSIONS},
                        {"embedding": (2 * vector(1)).tolist()},
                    ],
                }]

        with self.assertLogs("app.common", level="WARNING"):
            matrix, references = load_references(Collection())
        self.assertEqual(matrix.shape, (1, DIMENSIONS))
        self.assertEqual(references[0]["id"], "a")
        np.testing.assert_allclose(matrix[0], vector(1))
