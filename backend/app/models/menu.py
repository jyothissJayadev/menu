from decimal import Decimal, ROUND_HALF_UP
import json
import re

from bson import ObjectId

from ..common import boolean, clean_fields, fail, now, number, oid, text_value
from .database import insert

CATEGORY_ORDER = [("position", 1), ("createdAt", 1)]


def custom_weights(item):
    """Transient order choices. Never add these to the editable menu variants."""
    base = next((v for v in item.get("variants") or [] if v["weight"] == "1 kg"), None)
    if not base:
        return []
    rate = Decimal(str(base.get("offerPrice") or base["price"]))
    choices = []
    for halves in range(3, 11):
        price = (rate * halves / 2).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        choices.append({"weight": f"{halves / 2:g} kg", "price": float(price)})
    return choices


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


def image_urls(values, field="imageUrls"):
    if not isinstance(values, list) or len(values) > 10:
        fail(400, f"{field} must contain up to 10 image URLs.")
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
    if "previewImageUrls" in body:
        values["previewImageUrls"] = image_urls(body["previewImageUrls"], "previewImageUrls")
    if "referenceImageUrls" in body:
        values["referenceImageUrls"] = image_urls(body["referenceImageUrls"], "referenceImageUrls")
        if "image" in body:
            values["image"] = image_url(body["image"])
    return values


def set_cover_image(values, existing_item=None):
    item = {**(existing_item or {}), **values}
    # Older clients only send the cover. Preserve the remaining preview angles.
    if "previewImageUrls" in values:
        gallery = values["previewImageUrls"]
        values["image"] = gallery[0] if gallery else ""
    elif "previewImageUrls" in item and "image" in values:
        cover = values["image"]
        gallery = [cover, *item["previewImageUrls"][1:]] if cover else []
        values["previewImageUrls"] = list(dict.fromkeys(gallery))
    else:
        gallery = item.get("previewImageUrls", [])
    cover = values.get("image", item.get("image")) or ""
    if "referenceImageUrls" not in item and "previewImageUrls" not in item:
        return
    if set([cover, *gallery]).intersection(item.get("referenceImageUrls", [])):
        fail(400, "Use separate photos for menu previews and recognition references.")
    if "image" in values or "referenceImageUrls" in values:
        values["imageUrls"] = [cover] if cover else []


def reference_photo_urls(item):
    previews = set(item.get("previewImageUrls", []))
    if "referenceImageUrls" in item or "previewImageUrls" in item:
        return set(item.get("referenceImageUrls", [])) - previews - {item.get("image")}
    return {url for url in [item.get("image"), *(item.get("imageUrls") or [])] if url}


def remove_missing_photo_references(database, item):
    missing_source = {
        "source_photo_url": {"$type": "string", "$nin": sorted(reference_photo_urls(item))},
    }
    return database.cakes.update_one(
        {"_id": item["_id"], "images": {"$elemMatch": missing_source}},
        {"$pull": {"images": missing_source}, "$set": {"updatedAt": now()}},
    )


def prune_categories(database):
    active = database.items.distinct("categoryId")
    database.categories.delete_many({"_id": {"$nin": active}})
