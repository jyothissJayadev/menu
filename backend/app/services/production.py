"""Order and batch changes share one durable commit point, including on standalone MongoDB."""
from collections import Counter
from bson import ObjectId
from pymongo.errors import DuplicateKeyError
from fastapi import HTTPException

from ..common import now, fail


def checkpoint(db):
    # Finish any interrupted commit. Concurrent readers may replay it too.
    # Version guards keep a delayed replay from overwriting newer documents.
    while True:
        state = db.production.find_one({"_id": "head"})
        if not state:
            try:
                db.production.insert_one({"_id": "head", "revision": 0})
            except DuplicateKeyError:
                pass
            continue
        rev = state["revision"]
        if "writes" not in state:
            return rev
        for collection, doc in state["writes"]:
            query = {"_id": doc["_id"], "$or": [
                {"revision": {"$exists": False}}, {"revision": {"$lt": rev}},
            ]}
            try:
                db[collection].replace_one(query, dict(doc, revision=rev), upsert=True)
            except DuplicateKeyError:
                if not db[collection].find_one({"_id": doc["_id"], "revision": {"$gte": rev}}):
                    raise
        db.production.update_one({"_id": "head", "revision": rev}, {"$unset": {"writes": ""}})


def atomic(db, operation):
    for _ in range(20):
        rev = checkpoint(db)
        try:
            result, writes = operation()
        except HTTPException:
            if checkpoint(db) != rev:
                continue
            raise
        if not writes:
            if checkpoint(db) == rev:
                return result
            continue
        if db.production.update_one({"_id": "head", "revision": rev},
                                    {"$inc": {"revision": 1}, "$set": {"writes": writes}}).matched_count:
            checkpoint(db)
            result["revision"] = rev + 1
            return result
    fail(409, "Kitchen is busy. Refresh and retry.")


def event(user, action, **details):
    return {"at": now(), "by": user["name"], "staffId": user["id"], "action": action, **details}


def batch(line, qty, user, order=None, due=None):
    return {
        "_id": ObjectId(), "itemId": line["itemId"], "variant": line.get("variant", ""),
        "name": line["name"], "quantity": qty, "pending": qty, "cooking": 0,
        "available": 0, "reserved": {}, "sold": {}, "cancelled": 0,
        "orderId": order and order["_id"], "orderNo": order and order["orderNo"],
        "due": due, "createdAt": now(), "history": [event(user, "Requested", qty=qty, due=due)],
    }


def key(line):
    return str(line["itemId"]), line.get("variant") or ""


def demand(items):
    counts = Counter()
    for line in items:
        counts[key(line)] += line["qty"]
    return counts


def move(b, source, target, qty, user, order=None):
    if type(qty) is not int or qty <= 0:
        fail(400, "Choose a positive whole quantity.")
    for stage, delta in [(source, -qty), (target, qty)]:
        if stage in ("reserved", "sold"):
            bucket, field = b[stage], str(order["_id"])
            b.setdefault("orderNumbers", {})[field] = order["orderNo"]
        else:
            bucket, field = b, stage
        bucket[field] = bucket.get(field, 0) + delta
        if bucket[field] < 0:
            fail(409, "That quantity is no longer available.")
        if not bucket[field] and bucket is not b:
            del bucket[field]
    b["history"].append(event(user, f"{source} → {target}", qty=qty,
                              orderNo=order and order["orderNo"]))


def save(order, batches, user, action, **details):
    order["updatedAt"] = now()
    order.setdefault("history", []).append(event(user, action, status=order["status"], **details))
    return order, [("orders", order)] + [("kitchen", b) for b in batches]


def schedule(order):
    return f'{order.get("date", "")} {order.get("time", "")}'.strip()


def reconcile(db, order, user, action, target=None, use_stock=True, **details):
    """Keep existing allocations and work in progress when editing quantities."""
    oid = order["_id"]
    ref = str(oid)
    previous = order["status"]
    direct = order.get("pickupType") == "direct"
    reopening = previous == "cancelled" and target == "pending"
    cancelled = target == "cancelled" or (previous == "cancelled" and not reopening)
    required = Counter() if cancelled else demand(order["items"])
    batches = list(db.kitchen.find({"$or": [
        {"orderId": oid}, {f"reserved.{ref}": {"$exists": True}},
        {f"sold.{ref}": {"$exists": True}},
    ]}).sort("_id", 1))
    changed = {}

    def transfer(b, src, dst, n):
        if n:
            move(b, src, dst, n, user, order)
            changed[b["_id"]] = b

    # Retain finished cakes first, then cooking, then pending.
    for stage in ("sold", "reserved", "cooking", "pending"):
        for b in batches:
            if stage in ("sold", "reserved"):
                qty = b[stage].get(ref, 0)
            elif b["orderId"] == oid:
                qty = b[stage]
            else:
                continue
            if not qty:
                continue
            k = key(b)
            keep = min(required[k], qty)
            if direct and stage in ("pending", "cooking"):
                keep = 0
            required[k] -= keep
            if stage in ("sold", "reserved"):
                transfer(b, stage, "available", qty - keep)
            else:
                transfer(b, stage, "cancelled", qty - keep)
                if keep and b.get("pickup") != schedule(order):
                    b["pickup"] = schedule(order)
                    b["history"].append(event(user, "Pickup changed", due=b["pickup"]))
                    changed[b["_id"]] = b
    if (use_stock or direct) and any(required.values()):
        known = {b["_id"]: b for b in batches}
        for stock in db.kitchen.find({"available": {"$gt": 0}, "itemId": {
                "$in": [i["itemId"] for i in order["items"]]}}).sort("_id", 1):
            b = known.get(stock["_id"], stock)
            n = min(required[key(b)], b["available"])
            if n:
                transfer(b, "available", "reserved", n)
                required[key(b)] -= n
                if b is stock:
                    batches.append(b)
    # Staff may allocate stock that arrived after scheduling. Only replace
    # pending demand, never work already in the oven.
    if action == "Edited" and use_stock and not direct and not cancelled:
        for work in list(batches):
            if work["orderId"] != oid or not work["pending"]:
                continue
            known = {b["_id"]: b for b in batches}
            for stock in db.kitchen.find({"available": {"$gt": 0}, "itemId": work["itemId"],
                                          "variant": work["variant"]}).sort("_id", 1):
                b = known.get(stock["_id"], stock)
                n = min(work["pending"], b["available"])
                if n:
                    transfer(work, "pending", "cancelled", n)
                    transfer(b, "available", "reserved", n)
                    if b is stock:
                        batches.append(b)
                if not work["pending"]:
                    break
    for line in order["items"]:
        n = required.pop(key(line), 0)
        if n:
            if direct:
                fail(409, f'Insufficient stock for {line["name"]}. Choose scheduled pickup.')
            b = batch(line, n, user, order)
            b["pickup"] = schedule(order)
            batches.append(b)
            changed[b["_id"]] = b

    linked = [b for b in batches if b["orderId"] == oid]
    if "batchId" in details:
        b = next((row for row in linked if row["_id"] == details["batchId"]), None)
        if not b or b["revision"] != details["version"]:
            fail(409, "Batch changed. Refresh and try again.")
        src = details["stage"]
        transfer(b, src, "cooking" if src == "pending" else "reserved", details["qty"])
    if target == "pending" and previous == "cooking":
        for b in linked:
            transfer(b, "cooking", "pending", b["cooking"])
    if target == "cooking":
        if previous == "ready":
            # Undo completion only for cakes made for this order.
            for b in linked:
                transfer(b, "reserved", "cooking", b["reserved"].get(ref, 0))
            if not any(b["cooking"] for b in linked):
                fail(409, "This order was filled from prepared stock.")
        else:
            for b in linked:
                transfer(b, "pending", "cooking", b["pending"])
    if target == "ready" and previous == "cooking":
        for b in linked:
            if b["pending"]:
                fail(409, "Start the remaining quantities in Kitchen first.")
            transfer(b, "cooking", "reserved", b["cooking"])

    status = "ready"
    if any(b["cooking"] for b in linked):
        status = "cooking"
    elif any(b["pending"] for b in linked):
        status = "cooking" if previous == "cooking" and target != "pending" else "pending"
    if cancelled:
        status = "cancelled"
    elif target == "delivered" or (not target and (previous == "delivered" or direct)):
        if status != "ready":
            fail(409, "Prepare all cakes before delivery.")
        for b in batches:
            transfer(b, "reserved", "sold", b["reserved"].get(ref, 0))
        status = "delivered"
    elif previous == "delivered":
        for b in batches:
            transfer(b, "sold", "reserved", b["sold"].get(ref, 0))
    order["status"] = status
    order["pendingQty"] = sum(b["pending"] for b in linked)
    order["canUndoPreparation"] = any(b["reserved"].get(ref) for b in linked)
    if status != "cancelled":
        order.pop("cancelReason", None)
    if status in ("ready", "delivered"):
        end = order.setdefault("endTime", now())
        if order.get("startTime"):
            order["durationMinutes"] = max(1, int((end - order["startTime"]).total_seconds()/60 + .5))
    else:
        order.pop("endTime", None)
        order.pop("durationMinutes", None)
    return save(order, changed.values(), user, action, **details)


def import_orders(db):
    """Bring pre-kitchen orders forward without consuming newly made inventory."""
    checkpoint(db)
    for row in db.orders.find({"revision": {"$exists": False}, "items.0": {"$exists": True}}, {"_id": 1}):
        def migrate():
            order = db.orders.find_one({"_id": row["_id"]})
            if not order or "revision" in order:
                return order, []
            order.setdefault("orderNo", f'ORD-{order.get("orderNumber", row["_id"])}')
            status = order["status"] = {
                "completed": "ready", "served": "ready", "preparing": "cooking",
            }.get(order.get("status"), order.get("status", "pending"))
            user = {"name": "Legacy import", "id": None}
            batches = []
            if status != "cancelled":
                for line in order["items"]:
                    qty = line["qty"]
                    b = batch(line, qty, user, order)
                    b["pickup"] = schedule(order)
                    if status in ("ready", "delivered", "cooking"):
                        stage = {"ready": "reserved", "delivered": "sold", "cooking": "cooking"}[status]
                        move(b, "pending", stage, qty, user, order)
                    batches.append(b)
            return save(order, batches, user, "Imported", items=order["items"])
        atomic(db, migrate)
