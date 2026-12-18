import re
from base64 import b64decode, b64encode
from contextlib import closing
from hashlib import sha256

from bson import ObjectId
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError, PyMongoError
from starlette.concurrency import run_in_threadpool

from ..services.cake_search import invalidate_references
from ..common import fail, log, now, response
from ..middleware.request_body import read_body, read_image
from ..models.database import db, insert
from ..models.menu import reference_photo_urls
from ..services.embeddings import DIMENSIONS, MAX_BYTES, MODEL, PREPROCESS_VERSION, prepare_image
from ..services.storage import delete_reference_image, r2_storage
from .embeddings import embed_reference
from .uploads import uploaded_image

MAX_REFERENCES = 10


def list_cakes(database=Depends(db)):
    cakes = database.cakes.find({}, {
        "name": 1,
        "description": 1,
        "price_per_kg_paise": 1,
        "images.image_id": 1,
    }).sort([("name", 1), ("_id", 1)])
    return response({"cakes": [{
        "id": cake["_id"],
        "name": cake["name"],
        "description": cake["description"],
        "price_per_kg_paise": cake["price_per_kg_paise"],
        "image_ids": [image["image_id"] for image in cake.get("images", [])],
    } for cake in cakes], "max_references": MAX_REFERENCES})


def list_images(cake_id: str, database=Depends(db), inline: bool = False):
    if not ObjectId.is_valid(cake_id):
        fail(400, "Invalid cake ID.")
    cake = database.cakes.find_one({"_id": ObjectId(cake_id)}, {
        "images.image_id": 1, "images.bucket": 1, "images.object_key": 1,
        "images.source_photo_url": 1,
    })
    if cake is None:
        fail(404, "Cake not found.")
    images = cake.get("images", [])
    if not images:
        return {"images": []}
    try:
        storage = r2_storage(reference=True)
        if storage is None:
            fail(503, "Cloudflare R2 storage is unavailable.")
        client, bucket = storage
        with closing(client):
            previews = []
            for image in images:
                params = {"Bucket": image.get("bucket") or bucket, "Key": image["object_key"]}
                preview = {"image_id": image["image_id"]}
                if image.get("source_photo_url"):
                    preview["source_photo_url"] = image["source_photo_url"]
                if inline:
                    try:
                        with closing(client.get_object(**params)["Body"]) as body:
                            jpeg, _, _ = prepare_image(body.read(MAX_BYTES + 1))
                        preview["url"] = "data:image/jpeg;base64," + b64encode(jpeg).decode("ascii")
                    except (BotoCoreError, ClientError, HTTPException) as exc:
                        log.warning("Could not load cake photo preview (%s)", type(exc).__name__)
                        preview["url"] = None
                else:
                    preview["url"] = client.generate_presigned_url(
                        "get_object", Params=params, ExpiresIn=300,
                    )
                previews.append(preview)
            result = response({"images": previews})
    except (BotoCoreError, ClientError, ValueError) as exc:
        log.warning("Could not sign cake photo previews (%s)", type(exc).__name__)
        fail(503, "Cake photo previews are unavailable.")
    result.headers["Cache-Control"] = "private, no-store"
    return result


def create_cake(body=Depends(read_body), database=Depends(db)):
    name = body.get("name")
    description = body.get("description")
    price = body.get("price_per_kg_paise")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 200:
        fail(400, "Cake name must contain 1 to 200 characters.")
    if not isinstance(description, str) or not 1 <= len(description.strip()) <= 2000:
        fail(400, "Description must contain 1 to 2000 characters.")
    if type(price) is not int or not 0 < price <= 2**53 - 1:
        fail(400, "price_per_kg_paise must be a positive integer in paise.")

    item_id = body.get("menu_item_id")
    identity = {}
    if item_id is not None:
        if not isinstance(item_id, str) or not ObjectId.is_valid(item_id):
            fail(400, "Invalid menu item ID.")
        identity = {"_id": ObjectId(item_id)}
        if database.items.find_one(identity, {"_id": 1}) is None:
            fail(404, "Menu item not found.")

    values = {
        **identity,
        "name": name.strip(),
        "description": description.strip(),
        "price_per_kg_paise": price,
        "is_active": True,
        "images": [],
        "model": MODEL,
        "embedding_dim": DIMENSIONS,
        "preprocess_version": PREPROCESS_VERSION,
        "embedding_role": "document",
    }
    try:
        cake = insert(database.cakes, values)
        invalidate_references()
        status = 201
    except DuplicateKeyError:
        cake = database.cakes.find_one(identity) if identity else None
        if cake is None:
            raise
        status = 200
    return response({
        "id": cake["_id"],
        "name": cake["name"],
        "description": cake["description"],
        "price_per_kg_paise": cake["price_per_kg_paise"],
        "image_ids": [image["image_id"] for image in cake.get("images", [])],
    }, status)


def attachment_status(cakes, query, digest, source_photo_url=None):
    cake = cakes.find_one(query, {"images.embedding": 0})
    if cake is None:
        fail(404, "Cake not found.")
    images = cake.get("images", [])
    for entry in images:
        if source_photo_url and entry.get("source_photo_url") == source_photo_url:
            if entry.get("sha256") != digest:
                fail(409, "A reference is already saved for this menu photo.")
            return entry
        if entry.get("sha256") == digest and not source_photo_url:
            return entry
    if len(images) >= MAX_REFERENCES:
        fail(409, f"A cake can have at most {MAX_REFERENCES} reference images.")
    return None


def image_response(cake_id, entry, status):
    return response({
        "cake_id": cake_id,
        "image_id": entry["image_id"],
        "object_key": entry["object_key"],
        "embedding_dim": DIMENSIONS,
    }, status)


def mask_reference_upload(image):
    from ..services.cake_segmentation import segment_photo

    cakes = segment_photo(image[0], retry_center=True)["cakes"]
    if not cakes:
        fail(422, "No cake outline found. Review the photo and use a manual crop.")
    if len(cakes) > 1:
        fail(422, "More than one cake was outlined. Review the photo and select the correct cake.")
    return b64decode(cakes[0]["crop"], validate=True), "masked-cake.jpg", "image/jpeg"


async def add_image(
    cake_id: str, request: Request, submission=Depends(read_image),
    database=Depends(db), prepared: bool = False, source_photo_url: str | None = None,
):
    if not ObjectId.is_valid(cake_id):
        fail(400, "Invalid cake ID.")
    query = {"_id": ObjectId(cake_id)}
    body, file = submission
    image = uploaded_image(body, file, max_bytes=MAX_BYTES)
    if image is None:
        fail(400, "Send multipart field 'image' or JSON field 'imageBase64'.")
    if len(image[0]) > MAX_BYTES:
        fail(413, "Image must be no larger than 5 MiB.")
    cakes = database.cakes
    if source_photo_url is not None:
        item = await run_in_threadpool(database.items.find_one, query, {"image": 1, "imageUrls": 1, "previewImageUrls": 1, "referenceImageUrls": 1})
        if not item or source_photo_url not in reference_photo_urls(item):
            fail(422, "This photo is no longer a reference image for this cake.")
    if not prepared:
        if not await run_in_threadpool(cakes.find_one, query, {"_id": 1}):
            fail(404, "Cake not found.")
        image = await run_in_threadpool(mask_reference_upload, image)
    digest = sha256(image[0]).hexdigest()
    existing = await run_in_threadpool(attachment_status, cakes, query, digest, source_photo_url)
    if existing:
        return image_response(cake_id, existing, 200)

    entry = await embed_reference(request, image, prefix=f"cake-identifier/cakes/{query['_id']}")
    entry.update({"image_id": ObjectId(), "sha256": digest, "created_at": now()})
    if source_photo_url:
        entry["source_photo_url"] = source_photo_url
    duplicate_filter = {"images.source_photo_url": {"$ne": source_photo_url}} if source_photo_url else {
        "images.sha256": {"$ne": digest},
    }
    try:
        result = await run_in_threadpool(cakes.update_one, {
            **query,
            "model": MODEL,
            "embedding_dim": DIMENSIONS,
            "preprocess_version": PREPROCESS_VERSION,
            "embedding_role": "document",
            **duplicate_filter,
            f"images.{MAX_REFERENCES - 1}": {"$exists": False},
        }, {"$push": {"images": entry}, "$set": {"updatedAt": now()}})
    except PyMongoError as exc:
        # A network error can occur after MongoDB commits the update.
        log.warning("Could not confirm cake image enrollment (%s)", type(exc).__name__)
        fail(503, "Could not confirm image enrollment. Retry with the same photo.")
    if result.matched_count:
        invalidate_references()
        if source_photo_url:
            # Masking and embedding can finish after an item edit removed the source.
            item = await run_in_threadpool(database.items.find_one, query, {"image": 1, "imageUrls": 1, "previewImageUrls": 1, "referenceImageUrls": 1})
            if not item or source_photo_url not in reference_photo_urls(item):
                await run_in_threadpool(cakes.update_one, query, {
                    "$pull": {"images": {"image_id": entry["image_id"], "source_photo_url": source_photo_url}},
                    "$set": {"updatedAt": now()},
                })
                invalidate_references()
                fail(422, "The original menu photo was removed before its reference was saved.")
        return image_response(cake_id, entry, 201)

    try:
        await run_in_threadpool(delete_reference_image, entry["bucket"], entry["object_key"])
    except Exception as exc:
        log.warning("Could not clean up unattached R2 object %s (%s)", entry["object_key"], type(exc).__name__)
    existing = await run_in_threadpool(attachment_status, cakes, query, digest, source_photo_url)
    if existing:
        return image_response(cake_id, existing, 200)
    fail(409, "Cake embedding configuration changed.")


async def replace_image(
    cake_id: str, image_id: str, request: Request,
    submission=Depends(read_image), database=Depends(db),
):
    if not ObjectId.is_valid(cake_id) or not ObjectId.is_valid(image_id):
        fail(400, "Invalid cake or image ID.")
    body, file = submission
    image = uploaded_image(body, file, max_bytes=MAX_BYTES)
    if image is None:
        fail(400, "Send multipart field 'image' or JSON field 'imageBase64'.")

    digest = sha256(image[0]).hexdigest()
    cakes = database.cakes
    target_id = ObjectId(image_id)
    query = {"_id": ObjectId(cake_id), "images.image_id": target_id}
    cake = await run_in_threadpool(cakes.find_one, query, {"images.embedding": 0})
    if cake is None:
        fail(404, "Reference photo not found.")
    previous = next(entry for entry in cake["images"] if entry["image_id"] == target_id)
    if previous.get("sha256") == digest:
        return image_response(cake_id, previous, 200)
    if any(entry.get("sha256") == digest for entry in cake["images"]):
        fail(409, "This photo is already saved on this cake.")

    entry = await embed_reference(request, image, prefix=f"cake-identifier/cakes/{cake_id}")
    entry.update({"image_id": target_id, "sha256": digest, "created_at": now()})
    if previous.get("source_photo_url"):
        entry["source_photo_url"] = previous["source_photo_url"]
    try:
        result = await run_in_threadpool(cakes.update_one, {
            "_id": query["_id"],
            "model": MODEL,
            "embedding_dim": DIMENSIONS,
            "preprocess_version": PREPROCESS_VERSION,
            "embedding_role": "document",
            "images.sha256": {"$ne": digest},
            "images": {"$elemMatch": {"image_id": target_id, "object_key": previous["object_key"]}},
        }, {"$set": {"images.$[target]": entry, "updatedAt": now()}},
            array_filters=[{"target.image_id": target_id, "target.object_key": previous["object_key"]}],
        )
    except PyMongoError as exc:
        log.warning("Could not confirm cake image replacement (%s)", type(exc).__name__)
        fail(503, "Could not confirm photo replacement. Retry with the same photo.")

    invalidate_references()
    obsolete = previous if result.matched_count else entry
    try:
        # Imported menu items can still use the previous reference as a public photo.
        menu_link = {"$regex": rf"/{re.escape(obsolete['object_key'])}(?:[?#]|$)"}
        in_menu = result.matched_count and await run_in_threadpool(
            database.items.find_one, {"$or": [{"image": menu_link}, {"imageUrls": menu_link}, {"previewImageUrls": menu_link}, {"referenceImageUrls": menu_link}]}, {"_id": 1},
        )
        if not in_menu:
            await run_in_threadpool(delete_reference_image, obsolete["bucket"], obsolete["object_key"])
    except Exception as exc:
        log.warning("Could not clean up replaced R2 object (%s)", type(exc).__name__)
    if result.matched_count:
        return image_response(cake_id, entry, 200)
    current = await run_in_threadpool(cakes.find_one, query, {"images.embedding": 0})
    for saved in (current or {}).get("images", []):
        if saved["image_id"] == target_id and saved.get("sha256") == digest:
            return image_response(cake_id, saved, 200)
    fail(409, "Reference photos changed. Reload the cake and try again.")
