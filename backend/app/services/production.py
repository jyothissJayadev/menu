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
        "location": (order or line).get("location", "main"),
        "due": due, "createdAt": now(), "history": [event(user, "Requested", qty=qty, due=due)],
    }


def key(line):
    return str(line["itemId"]), line.get("variant") or ""


def demand(items):
    counts = Counter()
    for line in items:
        counts[key(line)] += line["qty"]
    return counts


def move(b, source, target, qty, user, order=None, **details):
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
                              orderNo=order and order["orderNo"], **details))


def save(order, batches, user, action, **details):
    order["updatedAt"] = now()
    order.setdefault("history", []).append(event(user, action, status=order["status"], **details))
    return order, [("orders", order)] + [("kitchen", b) for b in batches]


def schedule(order):
    return f'{order.get("date", "")} {order.get("time", "")}'.strip()


def reconcile(db, order, user, action, target=None, use_stock=True, choices=None, stock_override=None, **details):
    """Keep existing allocations and work in progress when editing quantities."""
    oid = order["_id"]
    ref = str(oid)
    location = order.get("location", "main")
    previous = order["status"]
    direct = order.get("pickupType") == "direct"
    takeaway = direct or (order.get("pickupType") == "pickup" and order.get("time") == "ASAP")

    def reuse(line):
        return takeaway or (choices or {}).get(key(line), use_stock)

    if takeaway and action in ("Created", "Edited") and any(i.get("custom") for i in order["items"]):
        fail(409, "Choose scheduled pickup for custom cakes.")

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

    if target == "cancelled" and previous != "delivered":
        for b in batches:
            qty = b["reserved"].get(ref, 0)
            if b["orderId"] == oid:
                qty += b["pending"] + b["cooking"]
            if qty:
                b["history"].append(event(user, "Order cancelled", qty=qty, orderId=oid,
                                          orderNo=order["orderNo"], reason=order.get("cancelReason")))
                changed[b["_id"]] = b
            if b["orderId"] == oid and b["cooking"]:
                # Finish started cakes for display, without keeping the cancelled reservation.
                transfer(b, "pending", "cancelled", b["pending"])
                b.update(orderId=None, orderNo=None, cancelledOrderNo=order["orderNo"])
                b.pop("pickup", None)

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
            if takeaway and action == "Edited" and stage in ("pending", "cooking"):
                keep = 0
            required[k] -= keep
            if stage in ("sold", "reserved"):
                transfer(b, stage, "available", qty - keep)
            else:
                if stage == "cooking" and qty > keep:
                    # Reducing a booking cannot remove cakes already in the oven.
                    surplus = qty - keep
                    display = batch(b, surplus, user)
                    move(display, "pending", "cooking", surplus, user, sourceBatch=b["_id"])
                    b["cooking"] -= surplus
                    b["quantity"] -= surplus
                    b["history"].append(event(user, "Split for display", qty=surplus,
                                               batchId=display["_id"]))
                    changed[b["_id"]] = b
                    changed[display["_id"]] = display
                else:
                    transfer(b, stage, "cancelled", qty - keep)
                if keep and b.get("pickup") != schedule(order):
                    b["pickup"] = schedule(order)
                    b["history"].append(event(user, "Pickup changed", due=b["pickup"]))
                    changed[b["_id"]] = b
    if any(required.values()):
        known = {b["_id"]: b for b in batches}
        for stock in db.kitchen.find({"available": {"$gt": 0}, "itemId": {
                "$in": [i["itemId"] for i in order["items"]]}}).sort("_id", 1):
            b = known.get(stock["_id"], stock)
            if b.get("location", "main") != location or not reuse(b):
                continue
            n = min(required[key(b)], b["available"])
            if n:
                transfer(b, "available", "reserved", n)
                required[key(b)] -= n
                if b is stock:
                    batches.append(b)
    if not takeaway and (action == "Created" or reopening) and any(required.values()):
        candidates = db.kitchen.find({
            "itemId": {"$in": [i["itemId"] for i in order["items"]]}, "orderId": None,
            "$or": [{"cooking": {"$gt": 0}}, {"pending": {"$gt": 0}}],
        }).sort("_id", 1)
        work = [changed.get(row["_id"], row) for row in candidates]
        for stage in ("cooking", "pending"):
            for source in work:
                k = key(source)
                n = min(required[k], source[stage])
                if not n or not reuse(source):
                    continue
                required[k] -= n
                if n == source["quantity"]:
                    b = source
                    b.update(orderId=oid, orderNo=order["orderNo"], due=None, location=location)
                    b.pop("cancelledOrderNo", None)
                else:
                    b = batch(source, n, user, order)
                    source[stage] -= n
                    source["quantity"] -= n
                    source["history"].append(event(user, "Split for order", qty=n, stage=stage,
                                                   orderNo=order["orderNo"], batchId=b["_id"]))
                    changed[source["_id"]] = source
                    if stage == "cooking":
                        move(b, "pending", "cooking", n, user, order, sourceBatch=source["_id"])
                b["pickup"] = schedule(order)
                b["history"].append(event(user, "Assigned to order", qty=n, orderNo=order["orderNo"]))
                batches.append(b)
                changed[b["_id"]] = b

    # Staff may allocate stock that arrived after scheduling. Only replace
    # pending demand, never work already in the oven.
    if action == "Edited" and use_stock and not direct and not cancelled:
        for work in list(batches):
            if work["orderId"] != oid or not work["pending"] or not reuse(work):
                continue
            known = {b["_id"]: b for b in batches}
            for stock in db.kitchen.find({"available": {"$gt": 0}, "itemId": work["itemId"],
                                          "variant": work["variant"]}).sort("_id", 1):
                b = known.get(stock["_id"], stock)
                if b.get("location", "main") != location:
                    continue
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
            if takeaway:
                if not stock_override:
                    fail(409, f'Insufficient stock for {line["name"]}. Choose scheduled pickup.')
                b = batch(line, n, user, order)
                b.update(
                    overrideReason=stock_override,
                    recordedByName=user["name"],
                    recordedById=user["id"],
                )
                move(b, "pending", "reserved", n, user, order, reason=stock_override)
                b["history"].append(event(user, "Stock override", qty=n, orderNo=order["orderNo"], reason=stock_override))
                order["stockOverride"] = stock_override
                batches.append(b)
                changed[b["_id"]] = b
                continue
            b = batch(line, n, user, order)
            b["pickup"] = schedule(order)
            batches.append(b)
            changed[b["_id"]] = b

    linked = [b for b in batches if b["orderId"] == oid]
    if "batchId" in details:
        b = next((row for row in batches if row["_id"] == details["batchId"]), None)
        if not b or b["revision"] != details["version"]:
            fail(409, "Batch changed. Refresh and try again.")
        src = details["stage"]
        dst = details["destination"]
        if dst == "reserved" and not takeaway and location == "new":
            # Only newly finished cakes enter Main. Keep earlier stock in its own shop.
            if b.get("location") == "new" and (b["available"] or b["reserved"] or b["sold"]):
                qty = details["qty"]
                fresh = batch(b, qty, user, order)
                fresh["pickup"] = schedule(order)
                move(b, "cooking", "split", qty, user, order, destinationBatch=fresh["_id"])
                changed[b["_id"]] = b
                move(fresh, "pending", "cooking", qty, user, order, sourceBatch=b["_id"])
                linked.append(fresh)
                batches.append(fresh)
                b = fresh
            b.update(location="main", transferOrderId=ref)
        if src == "reserved" and b["orderId"] != oid:
            # Rework only this reservation, never the other cakes in a display batch.
            replacement = batch(b, details["qty"], user, order)
            replacement["pickup"] = schedule(order)
            move(b, src, "cancelled", details["qty"], user, order,
                 reason=details["reason"], completion=details.get("completion"), reworkId=replacement["_id"])
            move(replacement, "pending", "cooking", details["qty"], user, order,
                 reason=details["reason"], sourceBatch=b["_id"])
            linked.append(replacement)
            changed[replacement["_id"]] = replacement
        else:
            move(b, src, dst, details["qty"], user, order, reason=details.get("reason"),
                 completion=details.get("completion"))
        changed[b["_id"]] = b

    status = "ready"
    if any(b["cooking"] for b in linked):
        status = "cooking"
    elif any(b["pending"] for b in linked):
        status = "cooking" if any(b["reserved"].get(ref) for b in linked) else "pending"
    direct_sale = direct and action in ("Created", "Edited")
    if cancelled:
        status = "cancelled"
    elif target == "delivered" or (not target and (previous == "delivered" or direct_sale)):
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
    order["readyQty"] = sum(b["reserved"].get(ref, 0) + b["sold"].get(ref, 0) for b in batches)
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


def release_orphaned_reservations(db):
    """Release reserved cakes whose order document was deleted directly from the database."""
    def cleanup():
        candidates = list(db.kitchen.find({"reserved": {"$ne": {}}}))
        if not candidates:
            return {"released": 0}, []
        ref_ids = {
            ObjectId(oid_str)
            for b in candidates
            for oid_str, qty in (b.get("reserved") or {}).items()
            if qty and ObjectId.is_valid(oid_str)
        }
        existing_ids = {
            str(doc["_id"])
            for doc in db.orders.find({"_id": {"$in": list(ref_ids)}}, {"_id": 1})
        } if ref_ids else set()
        system_user = {"name": "Order cleanup", "id": "system"}
        changed = []
        released = 0
        for b in candidates:
            dirty = False
            for oid_str, qty in list((b.get("reserved") or {}).items()):
                if not qty or oid_str in existing_ids:
                    continue
                order_oid = ObjectId(oid_str) if ObjectId.is_valid(oid_str) else oid_str
                order_ref = {
                    "_id": order_oid,
                    "orderNo": b.get("orderNumbers", {}).get(oid_str) or b.get("orderNo") or oid_str,
                }
                move(b, "reserved", "available", qty, system_user, order_ref, reason="Order deleted")
                b.get("orderNumbers", {}).pop(oid_str, None)
                if str(b.get("orderId")) == oid_str:
                    b["orderId"] = None
                    b["orderNo"] = None
                    b.pop("pickup", None)
                released += qty
                dirty = True
            if dirty:
                changed.append(("kitchen", b))
        return {"released": released}, changed

    return atomic(db, cleanup)
