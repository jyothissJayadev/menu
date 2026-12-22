from collections import defaultdict

from fastapi import Depends
from pymongo import UpdateOne

from ..services.cake_search import invalidate_references
from ..common import fail, now, oid, response
from ..middleware.auth import staff_account
from ..models.staff import PERMISSIONS
from ..middleware.request_body import read_body, read_image
from ..models.database import db, insert, update
from ..models.menu import (
    CATEGORY_ORDER, custom_weights, by_name, is_device_image, item_values, prune_categories,
    reference_photo_urls, remove_missing_photo_references, set_cover_image,
)
from ..services.storage import upload_image
from ..services.production import atomic


def get_menu(all: str = "", database=Depends(db)):
    return menu_response(database, include_all=all == "true")


def get_staff_menu(database=Depends(db), user=Depends(staff_account)):
    return menu_response(database, include_all=True, include_references=user["role"] in PERMISSIONS["menu"],
                         include_making=user["role"] in PERMISSIONS["making"])


def menu_response(database, *, include_all, include_references=False, include_making=True):
    categories = database.categories.find({}, {"companyId": 0}).sort(CATEGORY_ORDER)
    projection = {"companyId": 0}
    if not include_references:
        projection["referenceImageUrls"] = 0
    items = list(database.items.find({}, projection))
    if include_references:
        add_legacy_reference_urls(database, items)
    def available():
        stock = defaultdict(int)
        for b in database.kitchen.find({"$or": [
            {"available": {"$gt": 0}}, {"orderId": None, "pending": {"$gt": 0}},
            {"orderId": None, "cooking": {"$gt": 0}},
        ]}, {"location": 1, "itemId": 1, "variant": 1, "available": 1, "pending": 1, "cooking": 1, "orderId": 1}):
            if b.get("location", "main") != "main":
                continue
            if include_making and not b.get("orderId"):
                stock[b["itemId"], b["variant"], "baking"] += b["pending"] + b["cooking"]
            stock[b["itemId"], b["variant"]] += b["available"]
        return stock, []

    stock = atomic(database, available)
    grouped = defaultdict(list)
    for item in items:
        name = item.get("name") or ""
        if name.lower().endswith(" cake"):
            item["name"] = name[:-5].rstrip() or name
        item["bakingStock"] = stock[item["_id"], "", "baking"]
        item["stock"] = stock[item["_id"], ""]
        item["customWeights"] = custom_weights(item)
        stored = item.get("variants") or []
        counted = set()
        for variant in stored + item["customWeights"]:
            variant["bakingStock"] = stock[item["_id"], variant["weight"], "baking"]
            variant["stock"] = stock[item["_id"], variant["weight"]]
            if variant["weight"] not in counted:
                counted.add(variant["weight"])
                item["stock"] += variant["stock"]
        if is_device_image(item.get("image")):
            item["image"] = ""
        grouped[item["categoryId"]].append(item)
    return response({
        "categories": [
            {**category, "items": grouped[category["_id"]]}
            for category in categories if include_all or category["_id"] in grouped
        ],
        "allItems": items,
    })


def add_legacy_reference_urls(database, items):
    legacy = {
        item["_id"]: item for item in items
        if "referenceImageUrls" not in item
    }
    if not legacy:
        return
    sources = {
        cake["_id"]: {
            image.get("source_photo_url") for image in cake.get("images", [])
        }
        for cake in database.cakes.find(
            {"_id": {"$in": list(legacy)}}, {"images.source_photo_url": 1},
        )
    }
    for item_id, item in legacy.items():
        gallery = item.get("imageUrls") or []
        cover = item.get("image") or next(iter(gallery), None)
        linked = sources.get(item_id, set()) & reference_photo_urls(item)
        item["referenceImageUrls"] = [url for url in gallery if url in linked and url != cover]


def reorder(body=Depends(read_body), database=Depends(db)):
    ids = body.get("orderedIds")
    if not isinstance(ids, list):
        fail(400, "orderedIds array is required")
    updates = [
        UpdateOne({"_id": oid(value)}, {"$set": {"position": index, "updatedAt": now()}})
        for index, value in enumerate(ids, 1)
    ]
    if updates:
        database.categories.bulk_write(updates)
    return response({
        "success": True, "categories": list(database.categories.find({}, {"companyId": 0}).sort(CATEGORY_ORDER)),
    })


def normalize_pricing(values, existing_item=None):
    """Enforce mutually exclusive pricing: offers only apply to single-price items."""
    base = existing_item or {}
    has_variants_key = "variants" in values
    effective_variants = values["variants"] if has_variants_key else (base.get("variants") or [])

    if effective_variants:
        values["offer"] = False
        values["offerPrice"] = None
        if has_variants_key and (not values.get("price") or values["price"] <= 0):
            values["price"] = min(variant["price"] for variant in effective_variants)
        return

    pricing_touched = any(k in values for k in ("price", "offer", "offerPrice", "variants"))
    if not pricing_touched:
        return

    effective_price = values["price"] if "price" in values else base.get("price")
    if effective_price is None or effective_price <= 0:
        fail(400, "Price must be greater than 0")

    effective_offer = values["offer"] if "offer" in values else bool(base.get("offer"))
    if not effective_offer:
        values["offer"] = False
        values["offerPrice"] = None
        return

    effective_offer_price = values["offerPrice"] if "offerPrice" in values else base.get("offerPrice")
    if effective_offer_price is None or effective_offer_price <= 0:
        fail(400, "Offer price must be greater than 0 when offer is enabled")
    if effective_offer_price >= effective_price:
        fail(400, "Offer price must be less than the regular price")
    values["offer"] = True
    values["offerPrice"] = effective_offer_price


def create_item(submission=Depends(read_image), database=Depends(db)):
    body, image = submission
    if not body.get("name"):
        fail(400, "Item name is required")
    category_name = (body.get("categoryName") or "").strip()
    category_id = body.get("categoryId")
    if not category_name and not category_id:
        fail(400, "Valid categoryId or categoryName is required")
    values = item_values({**body, "categoryId": None} if category_name else body, creating=True)
    if not values.get("name"):
        fail(400, "Item name is required")
    values["description"] = (values.get("description") or "").strip()
    values.setdefault("variants", [])
    if not values["variants"] and "price" not in values:
        fail(400, "Price or at least one weight variant is required")
    normalize_pricing(values)
    if image:
        values["image"], _ = upload_image(image, "cakes")
    set_cover_image(values)
    if category_name:
        values["categoryId"] = by_name(database, category_name, 99)["_id"]
    return response(insert(database.items, {
        "image": "", "offer": False, "available": True, "variants": [],
        **values,
    }), 201)


def update_item(itemId: str, submission=Depends(read_image), database=Depends(db)):
    body, image = submission
    query = {"_id": oid(itemId)}
    existing_item = database.items.find_one(query)
    if not existing_item:
        fail(404, "Item not found")
    category_name = (body.get("categoryName") or "").strip()
    values = item_values({**body, "categoryId": None} if category_name else body)
    normalize_pricing(values, existing_item=existing_item)
    if image:
        values["image"], _ = upload_image(image, "cakes")
    set_cover_image(values, existing_item)
    if category_name:
        values["categoryId"] = by_name(database, category_name, 99)["_id"]
    item = update(database.items, query, values)
    if not item:
        fail(404, "Item not found")
    if any(field in values for field in ("image", "imageUrls", "referenceImageUrls")):
        remove_missing_photo_references(database, item)
        invalidate_references()
    prune_categories(database)
    item.pop("companyId", None)
    return response(item)


def delete_item(itemId: str, database=Depends(db)):
    if not database.items.delete_one({"_id": oid(itemId)}).deleted_count:
        fail(404, "Item not found")
    prune_categories(database)
    return {"success": True, "deletedId": itemId}
