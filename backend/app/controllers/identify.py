from collections import deque
from time import monotonic

import numpy as np
from fastapi import Depends, Request
from pymongo.errors import PyMongoError
from starlette.concurrency import run_in_threadpool

from ..common import fail, log
from ..middleware.request_body import read_image
from ..models.database import db
from ..services.cake_search import identify_cake, load_references
from ..services.embeddings import MAX_BYTES, embed_image, prepare_image
from .uploads import uploaded_image

PUBLIC_SEARCHES_PER_MINUTE = 60
PUBLIC_CONCURRENT_SEARCHES = 4
public_searches = deque()
public_searches_in_flight = 0


async def public_search_slot():
    global public_searches_in_flight
    now = monotonic()
    while public_searches and public_searches[0] <= now - 60:
        public_searches.popleft()
    if len(public_searches) >= PUBLIC_SEARCHES_PER_MINUTE or public_searches_in_flight >= PUBLIC_CONCURRENT_SEARCHES:
        fail(429, "Cake search is busy. Please try again shortly.")
    public_searches.append(now)
    public_searches_in_flight += 1
    try:
        yield
    finally:
        public_searches_in_flight -= 1


async def identify(request: Request, submission=Depends(read_image), database=Depends(db)):
    body, file = submission
    image = uploaded_image(body, file, max_bytes=MAX_BYTES)
    if image is None:
        fail(400, "Send multipart field 'image' or JSON field 'imageBase64'.")
    jpeg, _, _ = await run_in_threadpool(prepare_image, image[0])
    try:
        matrix, references = await run_in_threadpool(load_references, database.cakes)
    except PyMongoError as exc:
        log.warning("Could not load cake references (%s)", type(exc).__name__)
        fail(503, "Cake search is unavailable.")
    query = None
    if references:
        vector = await embed_image(request.app.state.voyage, jpeg, "query")
        query = np.asarray(vector, dtype=np.float32)
    return await run_in_threadpool(identify_cake, query, matrix, references)


async def public_identify(request: Request, submission=Depends(read_image), database=Depends(db)):
    result = await identify(request, submission, database)
    return {"status": result["status"], "cake": result["cake"]}


async def segment(submission=Depends(read_image)):
    return await segment_submission(submission, retry_center=True)


async def public_segment(submission=Depends(read_image)):
    return await segment_submission(submission, retry_center=False)


async def segment_submission(submission, *, retry_center):
    from ..services.cake_segmentation import segment_photo

    body, file = submission
    image = uploaded_image(body, file, max_bytes=MAX_BYTES)
    if image is None:
        fail(400, "Send multipart field 'image' or JSON field 'imageBase64'.")
    return await run_in_threadpool(segment_photo, image[0], retry_center=retry_center)
