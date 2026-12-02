from base64 import b64decode
from binascii import Error as Base64Error

from fastapi import Depends, HTTPException

from ..common import fail
from ..middleware.request_body import MAX_IMAGE, read_image
from ..services.storage import upload_image


def uploaded_image(body, image, *, max_bytes=MAX_IMAGE):
    if image is None and "imageBase64" in body:
        encoded = body["imageBase64"]
        if not isinstance(encoded, str) or not encoded:
            fail(400, "Invalid imageBase64.")
        if len(encoded) > ((max_bytes + 2) // 3) * 4:
            fail(413, "File too large")
        try:
            raw = b64decode(encoded, validate=True)
        except (Base64Error, ValueError):
            fail(400, "Invalid imageBase64.")
        if len(raw) > max_bytes:
            fail(413, "File too large")
        if not raw.startswith(b"\xff\xd8\xff"):
            fail(415, "The prepared photo must be JPEG.")
        image = (raw, "cake.jpg", "image/jpeg")
    return image


def upload(submission=Depends(read_image), prepare_mask: bool = False):
    body, image = submission
    image = uploaded_image(body, image)
    if not image:
        fail(400, "No image file uploaded. Key 'image' expected.")
    recognition = {}
    if prepare_mask:
        from ..services.cake_segmentation import segment_photo

        try:
            recognition["segmentation"] = segment_photo(image[0], retry_center=True)
        except HTTPException as exc:
            recognition["maskError"] = exc.detail

    folder = body.get("folder") or "cakes"
    url, provider = upload_image(image, folder)
    raw, filename, mimetype = image
    return {
        "success": True, "url": url, "provider": provider, "fileName": filename,
        "size": len(raw), "mimetype": mimetype, **recognition,
    }
