from fastapi import Request
from starlette.datastructures import UploadFile

from ..common import fail

MAX_IMAGE = 10 * 1024 * 1024


async def read_body(request: Request):
    content_type = request.headers.get("content-type", "").split(";", 1)[0].lower()
    if content_type == "application/x-www-form-urlencoded":
        async with request.form() as form:
            return dict(form)
    if content_type not in ("application/json",):
        return {}
    try:
        body = await request.json()
    except ValueError:
        fail(400, "Invalid JSON")
    if not isinstance(body, dict):
        fail(400, "Expected a JSON object")
    return body


async def read_image(request: Request):
    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        return await read_body(request), None
    async with request.form(max_files=1, max_fields=100) as form:
        fields = {}
        image = None
        for key, value in form.multi_items():
            if not isinstance(value, UploadFile):
                fields[key] = value
                continue
            if key != "image":
                fail(400, "Unexpected upload field. Use image.")
            if not (value.content_type or "").startswith("image/"):
                fail(415, "Unsupported image format. Choose a JPEG, PNG, or WebP photo.")
            raw = await value.read(MAX_IMAGE + 1)
            if len(raw) > MAX_IMAGE:
                fail(413, "File too large")
            image = (raw, value.filename or "cake.jpg", value.content_type)
        return fields, image
