from decimal import Decimal

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from ..common import fail
from .menu import custom_weights

FIRST_ORDER_NUMBER = 1000
ACTIVE = ("pending", "preparing", "cooking")
FINISHED = ("served", "completed", "delivered")


def next_number(database):
    latest = database.orders.find_one(
        {"orderNumber": {"$type": "number"}}, {"orderNumber": 1}, sort=[("orderNumber", -1)],
    )
    floor = max(FIRST_ORDER_NUMBER - 1, (latest or {}).get("orderNumber", 0))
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


def custom_cake(line, qty):
    name = line.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        fail(400, "Enter a custom cake name of up to 100 characters.")

    def amount(field, places, label):
        value = line.get(field)
        if type(value) not in (int, float) or not 0 < value < 1_000_000_000:
            fail(400, f"Enter a valid positive {label}.")
        number = Decimal(str(value)).normalize()
        if number.as_tuple().exponent < -places:
            fail(400, f"Use at most {places} decimal places for {label}.")
        return number

    kg = amount("kg", 3, "weight in kg")
    if kg > 5:
        fail(400, "Cake weight cannot exceed 5 kg.")
    amount("price", 2, "price")
    return {"itemId": ObjectId(), "custom": True, "name": name.strip(), "qty": qty,
            "variant": f"{kg:f} kg", "price": line["price"]}


def snapshot_items(database, items, *, allow_unavailable=False, existing_items=None, allow_custom=False):
    lines = []
    for line in items:
        if not isinstance(line, dict):
            fail(400, "Each order line must be an object.")
        qty = line.get("qty", 1)
        if type(qty) is not int or qty < 1:
            fail(400, "Item quantity must be a positive whole number.")
        if line.get("custom") and not line.get("itemId"):
            if not allow_custom:
                fail(400, "Custom cakes can only be added by staff.")
            lines.append(custom_cake(line, qty))
            continue
        variant = line.get("variant") or line.get("weight") or ""
        if not isinstance(variant, str):
            fail(400, "Invalid item weight.")
        lines.append((order_id(line.get("itemId")), qty, variant))

    item_ids = {entry[0] for entry in lines if isinstance(entry, tuple)}
    menu = {entry["_id"]: entry for entry in database.items.find({"_id": {"$in": list(item_ids)}})}
    existing_map = {
        (entry.get("itemId"), entry.get("variant") or ""): entry
        for entry in (existing_items or [])
        if isinstance(entry, dict)
    }
    result = []
    for entry in lines:
        if isinstance(entry, dict):
            result.append(entry)
            continue
        item_id, qty, weight = entry
        item = menu.get(item_id)
        if not item:
            fallback = existing_map.get((item_id, weight))
            if allow_unavailable and fallback:
                if fallback.get("custom"):
                    result.append({**fallback, "qty": qty})
                    continue
                result.append({
                    "itemId": item_id,
                    "name": fallback["name"],
                    "variant": weight,
                    "qty": qty,
                    "price": fallback["price"],
                })
                continue
            fail(409, "A cake in this order is no longer available. Refresh the menu and try again.")
        price = (item.get("offerPrice") if item.get("offer") else None) or item["price"]
        if weight:
            choices = custom_weights(item) + (item.get("variants") or [])
            variant = next((v for v in choices if v["weight"] == weight), None)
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


def visible_orders(database, user):
    query = {}
    projection = {"companyId": 0, "submission": 0}
    if user["role"] == "staff":
        query["status"] = {"$in": ["pending", "preparing", "cooking", "ready", "delivered", "cancelled"]}
        projection["history"] = 0
    return database.orders.find(query, projection).sort("createdAt", -1)
