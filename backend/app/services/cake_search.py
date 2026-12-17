from threading import Lock
from time import monotonic

import numpy as np

from ..common import log
from .embeddings import DIMENSIONS, MODEL, PREPROCESS_VERSION

MIN_SCORE = 0.60
MIN_GAP = 0.05
SINGLE_CAKE_MIN_SCORE = 0.75


# Single shop per process. Expiry also covers edits from other workers.
_cache_lock = Lock()
_cache = None


def invalidate_references():
    global _cache
    # A fresh sentinel prevents a concurrent load from publishing stale data.
    _cache = (object(), 0, None)


def cached_references(collection):
    global _cache
    with _cache_lock:
        cached = _cache
        if cached and cached[0] == collection and monotonic() < cached[1]:
            return cached[2]
        result = load_references(collection)
        if _cache is cached:
            _cache = (collection, monotonic() + 30, result)
        return result


def load_references(collection):
    cakes = collection.find({
        "is_active": True,
        "model": MODEL,
        "embedding_dim": DIMENSIONS,
        "preprocess_version": PREPROCESS_VERSION,
        "embedding_role": "document",
        "images.0": {"$exists": True},
    }, {
        "name": 1, "description": 1, "price_per_kg_paise": 1, "images.embedding": 1,
    })
    vectors = []
    references = []
    invalid = 0
    for cake in cakes:
        for image in cake["images"]:
            try:
                if not isinstance(image.get("embedding"), list):
                    raise ValueError
                vector = np.asarray(image["embedding"], dtype=np.float64)
                if vector.shape != (DIMENSIONS,) or not np.isfinite(vector).all():
                    raise ValueError
                norm = np.linalg.norm(vector)
                if not np.isfinite(norm) or norm == 0:
                    raise ValueError
            except (AttributeError, TypeError, ValueError, OverflowError):
                invalid += 1
                continue
            vectors.append((vector / norm).astype(np.float32))
            references.append({
                "id": str(cake["_id"]),
                "name": cake["name"],
                "description": cake["description"],
                "price_per_kg_paise": cake["price_per_kg_paise"],
            })
    if invalid:
        log.warning("Skipped %s invalid cake reference embeddings", invalid)
    return np.asarray(vectors, dtype=np.float32).reshape(-1, DIMENSIONS), references


def identify_cake(query_vector, matrix, references):
    scores_by_cake = {}
    scores = np.clip(matrix @ query_vector, -1, 1) if references else ()
    for cake, score in zip(references, scores):
        previous = scores_by_cake.get(cake["id"])
        if previous is None or score > previous[1]:
            scores_by_cake[cake["id"]] = (cake, float(score))
    ranked = sorted(scores_by_cake.values(), key=lambda entry: (-entry[1], entry[0]["id"]))
    top_cake, top_score = ranked[0] if ranked else (None, None)
    matched = False
    if len(ranked) == 1:
        matched = top_score >= SINGLE_CAKE_MIN_SCORE
    elif len(ranked) > 1:
        matched = top_score >= MIN_SCORE and top_score - ranked[1][1] >= MIN_GAP
    return {
        "status": "matched" if matched else "not_found",
        "cake": top_cake if matched else None,
        "similarity": top_score,
        "frames_processed": int(query_vector is not None),
        "candidates": [{"cake_id": cake["id"], "score": score} for cake, score in ranked[:3]],
    }
