from contextlib import closing

from botocore.exceptions import BotoCoreError, ClientError
from starlette.concurrency import run_in_threadpool

from ..common import fail, log
from ..services.embeddings import MODEL, PREPROCESS_VERSION, embed_image, prepare_image
from ..services.storage import r2_storage, store_reference_image


async def embed_reference(request, image, *, prefix="cake-identifier/stage-1"):
    raw, _, _ = image
    jpeg, mimetype, (width, height) = await run_in_threadpool(prepare_image, raw)
    try:
        storage = await run_in_threadpool(r2_storage, reference=True)
        if storage is None:
            fail(503, "Cloudflare R2 storage is unavailable.")
        with closing(storage[0]):
            input_type = "document"
            vector = await embed_image(request.app.state.voyage, jpeg, input_type)
            key = await run_in_threadpool(store_reference_image, storage, raw, mimetype, prefix=prefix)
    except (BotoCoreError, ClientError, ValueError) as exc:
        log.warning("R2 reference upload failed (%s)", type(exc).__name__)
        fail(503, "Cloudflare R2 storage is unavailable.")

    return {
        "provider": "cloudflare_r2",
        "bucket": storage[1],
        "object_key": key,
        "model": MODEL,
        "input_type": input_type,
        "embedding_dim": len(vector),
        "embedding": vector,
        "preprocess_version": PREPROCESS_VERSION,
        "prepared_image": {"width": width, "height": height},
    }
