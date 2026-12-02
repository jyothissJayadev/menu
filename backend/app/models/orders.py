from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from ..common import fail

ACTIVE = ("pending", "preparing", "cooking")
FINISHED = ("served", "completed", "delivered")


def next_number(database):
    latest = database.orders.find_one(
        {}, {"orderNumber": 1}, sort=[("orderNumber", -1)],
    )
    floor = (latest or {}).get("orderNumber") or 100
    query = {"key": "lavino_orders"}
    pipeline = [{"$set": {"seq": {"$add": [{"$max": ["$seq", floor]}, 1]}}}]
    try:
        counter = database.counters.find_one_and_update(
            query, pipeline, upsert=True, return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        counter = database.counters.find_one_and_update(
            query, pipeline, return_document=ReturnDocument.AFTER,
        )
    return counter["seq"]


def order_id(value):
    if not isinstance(value, str) or not ObjectId.is_valid(value):
        fail(400, "Invalid item ID.")
    return ObjectId(value)


def snapshot_items(database, items, *, allow_unavailable=False, existing_items=None):
    lines = []
    for line in items:
        if not isinstance(line, dict):
            fail(400, "Each order line must be an object.")
        qty = line.get("qty", 1)
        if type(qty) is not int or qty < 1:
            fail(400, "Item quantity must be a positive whole number.")
        variant = line.get("variant") or line.get("weight") or ""
        if not isinstance(variant, str):
            fail(400, "Invalid item weight.")
        lines.append((order_id(line.get("itemId")), qty, variant))

    item_ids = {item_id for item_id, _, _ in lines}
    menu = {entry["_id"]: entry for entry in database.items.find({"_id": {"$in": list(item_ids)}})}
    existing_map = {
        (entry.get("itemId"), entry.get("variant") or ""): entry
        for entry in (existing_items or [])
        if isinstance(entry, dict)
    }
    result = []
    for item_id, qty, weight in lines:
        item = menu.get(item_id)
        if not item:
            fallback = existing_map.get((item_id, weight))
            if allow_unavailable and fallback:
                result.append({
                    "itemId": item_id,
                    "name": fallback["name"],
                    "variant": weight,
                    "qty": qty,
                    "price": fallback["price"],
                })
                continue
            fail(409, "A cake in this order is no longer available. Refresh the menu and try again.")
        if not allow_unavailable and item.get("available") is False:
            fail(409, "A cake in this order is no longer available. Refresh the menu and try again.")
        price = (item.get("offerPrice") if item.get("offer") else None) or item["price"]
        if weight:
            variant = next((entry for entry in item.get("variants") or [] if entry["weight"] == weight), None)
            if variant is None:
                fallback = existing_map.get((item_id, weight))
                if allow_unavailable and fallback:
                    result.append({
                        "itemId": item_id,
                        "name": fallback["name"],
                        "variant": weight,
                        "qty": qty,
                        "price": fallback["price"],
                    })
                    continue
                fail(409, "The selected weight is no longer available. Refresh the menu and try again.")
            price = variant.get("offerPrice") or variant["price"]
        result.append({
            "itemId": item_id,
            "name": item["name"],
            "variant": weight,
            "qty": qty,
            "price": price,
        })
    return result
