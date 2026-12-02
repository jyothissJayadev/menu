import json
import re

from bson import ObjectId

from ..common import boolean, clean_fields, fail, now, number, oid, text_value
from .database import insert

CATEGORY_ORDER = [("position", 1), ("createdAt", 1)]


def by_name(database, name, position):
    category = database.categories.find_one({
        "name": {"$regex": f"^{re.escape(name)}$", "$options": "i"},
    })
    return category or insert(database.categories, {
        "name": name, "position": number(position),
    })


def variants(values):
    if not isinstance(values, list):
        fail(400, "Variants must be a list")
    result = []
    for value in values:
        if not isinstance(value, dict):
            fail(400, "Each variant must be an object")
        entry = clean_fields(value, {"weight": lambda val: text_value(val).strip(), "price": number})
        if not entry.get("weight") or entry.get("price") is None or entry["price"] <= 0:
            fail(400, "Each variant must have a weight and a price greater than 0")
        result.append({
            "_id": oid(value["_id"]) if "_id" in value else ObjectId(),
            **entry,
            "offerPrice": None,
        })
    return result


def is_device_image(value):
    return isinstance(value, str) and bool(re.match(r"(file|content|blob|data|ph|assets-library):", value.strip(), re.I))


def image_url(value):
    value = text_value(value).strip()
    if is_device_image(value):
        fail(400, "Upload the image before saving the item.")
    return value


def image_urls(values):
    if not isinstance(values, list) or len(values) > 10:
        fail(400, "imageUrls must contain up to 10 image URLs.")
    if any(not isinstance(value, str) or not value.strip() for value in values):
        fail(400, "Each photo must have an image URL.")
    return list(dict.fromkeys(image_url(value) for value in values))


ITEM_FIELDS = {
    "categoryId": oid, "name": lambda value: text_value(value).strip(), "description": text_value,
    "price": number, "image": image_url, "offer": boolean, "offerPrice": number,
    "available": boolean, "variants": variants,
}


def item_values(body, creating=False):
    body = dict(body)
    if isinstance(body.get("variants"), str):
        try:
            body["variants"] = json.loads(body["variants"])
        except ValueError:
            body.pop("variants")
    if creating and not isinstance(body.get("variants"), list):
        body.pop("variants", None)
    for key in ("offer", "available"):
        if key in body:
            body[key] = body[key] is True or body[key] == "true"
    values = clean_fields(body, ITEM_FIELDS)
    if "imageUrls" in body:
        photos = image_urls(body["imageUrls"])
        values.update(imageUrls=photos, image=photos[0] if photos else "")
    return values


def menu_photo_urls(item):
    return {url for url in [item.get("image"), *(item.get("imageUrls") or [])] if url}


def remove_missing_photo_references(database, item):
    missing_source = {
        "source_photo_url": {"$type": "string", "$nin": sorted(menu_photo_urls(item))},
    }
    return database.cakes.update_one(
        {"_id": item["_id"], "images": {"$elemMatch": missing_source}},
        {"$pull": {"images": missing_source}, "$set": {"updatedAt": now()}},
    )


def prune_categories(database):
    active = database.items.distinct("categoryId")
    database.categories.delete_many({"_id": {"$nin": active}})
