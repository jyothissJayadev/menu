import os
from base64 import b64encode
from io import BytesIO
from math import hypot, isfinite
from time import perf_counter

import httpx
from PIL import Image, ImageOps, UnidentifiedImageError

from ..common import fail, log

MODEL = "voyage-multimodal-3.5"
DIMENSIONS = 1024
IMAGE_SIZE = 336
PREPROCESS_VERSION = "336-jpeg85-v1"
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 16_000_000
FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


def voyage_key():
    return (os.getenv("VOYAGE_API_KEY") or os.getenv("VOYAGE_API") or "").strip()


def decode_image(raw):
    if len(raw) > MAX_BYTES:
        fail(413, "Image must be no larger than 5 MiB.")
    try:
        with Image.open(BytesIO(raw)) as source:
            mimetype = FORMATS.get(source.format)
            if mimetype is None:
                fail(415, "Choose a JPEG, PNG, or WebP photo.")
            if source.width * source.height > MAX_PIXELS:
                fail(413, "Image must contain at most 16 million pixels.")
            if min(source.size) < 160:
                fail(400, "Both image sides must be at least 160 pixels.")
            normalized = ImageOps.exif_transpose(source).convert("RGB")
    except Image.DecompressionBombError:
        fail(413, "Image must contain at most 16 million pixels.")
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError):
        fail(400, "Invalid or corrupt image.")
    return normalized, mimetype


def prepare_image(raw):
    normalized, mimetype = decode_image(raw)
    normalized.thumbnail((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.LANCZOS)
    output = BytesIO()
    normalized.save(output, format="JPEG", quality=85)
    return output.getvalue(), mimetype, normalized.size


async def embed_image(client, jpeg, input_type):
    key = voyage_key()
    if not key:
        fail(503, "Voyage API key is missing.")
    encoded = b64encode(jpeg).decode("ascii")
    start = perf_counter()
    try:
        result = await client.post(
            "/v1/multimodalembeddings",
            headers={"Authorization": f"Bearer {key}"},
            json={
                "model": MODEL,
                "input_type": input_type,
                "inputs": [{"content": [{
                    "type": "image_base64",
                    "image_base64": f"data:image/jpeg;base64,{encoded}",
                }]}],
            },
        )
        result.raise_for_status()
    except httpx.HTTPStatusError as exc:
        log.warning("Voyage embedding returned HTTP %s", exc.response.status_code)
        fail(503, "Voyage embedding service is unavailable.")
    except httpx.RequestError as exc:
        log.warning("Voyage embedding request failed (%s)", type(exc).__name__)
        fail(503, "Voyage embedding service is unavailable.")

    try:
        data = result.json()["data"]
        if len(data) != 1 or data[0]["index"] != 0:
            raise ValueError
        vector = data[0]["embedding"]
        if len(vector) != DIMENSIONS or not all(type(value) in (int, float) and isfinite(value) for value in vector):
            raise ValueError
        norm = hypot(*vector)
        if not isfinite(norm) or norm == 0:
            raise ValueError
    except (KeyError, TypeError, ValueError, OverflowError):
        log.warning("Voyage returned an invalid image embedding")
        fail(503, "Voyage returned an invalid image embedding.")

    log.info("Voyage image embedding completed in %.0f ms", (perf_counter() - start) * 1000)
    return [value / norm for value in vector]
