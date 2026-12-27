from datetime import datetime
from bson import ObjectId
from fastapi import APIRouter, Depends

from ..common import now, response, fail
from ..middleware.auth import require_permission
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.orders import snapshot_items, order_id, visible_orders
from ..services.production import atomic, batch, checkpoint, event, key, move, reconcile, save

router = APIRouter(prefix="/api/kitchen")
staff = require_permission("orders")
making = require_permission("making")


def chiller_card(row):
    # A batch may also contain unfinished and sold quantities. Return only live stock.
    card = {k: row[k] for k in ("_id", "name", "variant", "itemId", "revision", "createdAt", "available", "reserved")}
    card.update(location=row.get("location", "main"), pending=0, cooking=0, history=[],
                overrideReason=row.get("overrideReason"),
                orderNumbers={k: v for k, v in row.get("orderNumbers", {}).items() if k in row["reserved"]})
    if row.get("transferOrderId") in row["reserved"]:
        card["transferOrderId"] = row["transferOrderId"]
    return card


@router.get("")
def board(since: int = -1, database=Depends(db), user=Depends(staff)):
    def read():
        revision = checkpoint(database)
        if revision == since:
            return {"revision": revision}, []
        orders = list(visible_orders(database, user))
        if user["role"] == "staff":
            batches = []
            for row in database.kitchen.find({"$or": [{"available": {"$gt": 0}}, {"reserved": {"$ne": {}}}]}).sort("_id", -1):
                if not row["available"] and not row.get("reserved"):
                    continue
                batches.append(chiller_card(row))
        else:
            batches = list(database.kitchen.find({}, {"needsReview": 0}).sort("_id", -1))
        return {"revision": revision, "orders": orders, "batches": batches}, []
    return response(atomic(database, read))


@router.post("")
def create(body=Depends(read_body), database=Depends(db), user=Depends(making)):
    line = snapshot_items(database, [body], allow_unavailable=True)[0]
    qty = line["qty"]
    due = body.get("due")
    if due:
        try:
            datetime.strptime(due, "%Y-%m-%d %I:%M %p")
        except (ValueError, TypeError):
            fail(400, "Invalid completion date or time.")
    purpose = body.get("purpose")
    if purpose not in ("display", "customer"):
        fail(400, "Select a purpose.")
    token = body.get("requestId")
    if not isinstance(token, str) or not 1 <= len(token) <= 100:
        fail(400, "Missing request identifier.")

    def request():
        existing = database.kitchen.find_one({"requestId": token})
        if existing:
            return existing, []
        if purpose == "display":
            b = batch(line, qty, user, due=due)
            b["requestId"] = token
            return b, [("kitchen", b)]
        order = database.orders.find_one({"_id": order_id(body.get("orderId"))})
        if not order or order["status"] not in ("pending", "cooking"):
            fail(409, "Choose an open customer order.")
        # Schedule part or all of the automatic request without adding demand.
        source = next((b for b in database.kitchen.find({
            "orderId": order["_id"], "pending": {"$gte": qty}, "requestId": {"$exists": False},
        }) if key(b) == key(line)), None)
        if not source:
            fail(409, "No matching unscheduled quantity remains.")
        rows = [source]
        if qty == source["pending"] == source["quantity"]:
            source["due"] = due
        else:
            source["pending"] -= qty
            source["quantity"] -= qty
            rows.append(batch(line, qty, user, order, due))
            rows[-1]["pickup"] = source.get("pickup")
        rows[-1]["requestId"] = token
        source["history"].append(event(user, "Scheduled", qty=qty, due=due, batchId=rows[-1]["_id"]))
        _, writes = save(order, rows, user, "Production scheduled", qty=qty, due=due, batchId=rows[-1]["_id"])
        return rows[-1], writes
    return response(atomic(database, request), 201)


@router.patch("/{identifier}")
def advance(identifier: str, body=Depends(read_body), database=Depends(db), user=Depends(making)):
    if body.get("action", "advance") != "advance":
        fail(400, "Use the correction endpoint for reversals and removals.")
    return change_batch(identifier, body, database, user)


@router.patch("/{identifier}/corrections")
def correct(identifier: str, body=Depends(read_body), database=Depends(db), user=Depends(staff)):
    if user["role"] == "staff" and body.get("action") != "remove":
        fail(403, "Kitchen preparation is restricted.")
    if body.get("action") not in ("remove", "revert", "cancel"):
        fail(400, "Choose a reversal, removal or cancellation.")
    return change_batch(identifier, body, database, user)


def change_batch(identifier, body, database, user):
    stage, qty = body.get("stage"), body.get("qty")
    action = body.get("action", "advance")
    if type(qty) is not int or qty < 1:
        fail(400, "Choose a positive whole quantity.")
    reason = body.get("reason", "")
    if not isinstance(reason, str) or len(reason) > 240 or (action != "advance" and not reason.strip()):
        fail(400, "Give a reason for this correction.")
    if not isinstance(stage, str) or not isinstance(action, str):
        fail(400, "Invalid kitchen action.")

    def change():
        b = database.kitchen.find_one({"_id": order_id(identifier)})
        if not b or b["revision"] != body.get("revision"):
            fail(409, "Batch changed. Refresh and try again.")
        if action == "cancel":
            if stage not in ("pending", "cooking"):
                fail(400, "Only unfinished requests can be cancelled.")
            if b.get("orderId"):
                fail(409, "Edit or cancel the customer order instead.")
            move(b, stage, "cancelled", qty, user, reason=reason.strip(), requestCancelled=True)
            return b, [("kitchen", b)]
        destination = {
            ("advance", "pending"): "cooking",
            ("advance", "cooking"): "reserved" if b["orderId"] else "available",
            ("revert", "cooking"): "pending",
            ("revert", "reserved"): "cooking",
            ("revert", "available"): "cooking",
            ("remove", "available"): "removed",
        }.get((action, stage))
        if not destination:
            fail(400, "Choose a valid kitchen action.")
        completion = body.get("completion")
        if completion is not None and (
            stage not in ("available", "reserved") or type(completion) is not int
            or not 0 <= completion < len(b["history"])
            or b["history"][completion]["action"] not in (
                "cooking → available", "cooking → reserved", "pending → reserved", "pending → sold"
            )
        ):
            fail(409, "Refresh the batch and select a completed cake.")
        if stage == "available":
            # A cancelled order can also release finished cakes to display.
            if action == "revert" and b["orderId"]:
                move(b, stage, "cancelled", qty, user, reason=reason, completion=completion)
                fresh = batch(b, qty, user)
                move(fresh, "pending", "cooking", qty, user, sourceBatch=b["_id"])
                b["history"][-1]["reworkId"] = fresh["_id"]
                return b, [("kitchen", b), ("kitchen", fresh)]
            move(b, stage, destination, qty, user, reason=reason, completion=completion)
            return b, [("kitchen", b)]
        oid = order_id(body.get("orderId")) if stage == "reserved" else b["orderId"]
        if oid:
            order = database.orders.find_one({"_id": oid})
            if not order or order["status"] not in ("pending", "cooking", "ready"):
                fail(409, "Order is no longer in production.")
            if stage == "reserved" and b["reserved"].get(str(oid), 0) < qty:
                fail(409, "This quantity is no longer reserved.")
            if order.get("pickupType") == "direct":
                order["pickupType"] = "pickup"
            return reconcile(database, order, user, "Kitchen progress", batchId=b["_id"],
                             stage=stage, destination=destination, qty=qty,
                             version=b["revision"], reason=reason, completion=completion)
        move(b, stage, destination, qty, user, reason=reason, completion=completion)
        return b, [("kitchen", b)]
    updated = atomic(database, change)
    return response(chiller_card(updated) if user["role"] == "staff" else updated)


def available_lots(b, owner=None):
    """Replay completion movements in the same order as the chiller cards."""
    lots = []
    for index, e in enumerate(b["history"]):
        src, _, dst = e["action"].partition(" → ")
        if not dst:
            continue
        def bucket(stage):
            return (stage, e.get("orderNo") if stage in ("reserved", "sold") else None)
        if src in ("pending", "cooking") and dst in ("available", "reserved", "sold"):
            lots.append((index, e["at"], {bucket(dst): e["qty"]}))
        elif src in ("available", "reserved", "sold"):
            left = e["qty"]
            for _, _, counts in sorted(lots, key=lambda lot: lot[0] != e.get("completion")):
                n = min(left, counts.get(bucket(src), 0))
                if n:
                    counts[bucket(src)] -= n
                    counts[bucket(dst)] = counts.get(bucket(dst), 0) + n
                    left -= n
                if not left:
                    break
    slot = ("reserved", b["orderNumbers"][owner]) if owner else ("available", None)
    left = b["reserved"][owner] if owner else b["available"]
    for index, at, counts in lots:
        n = min(left, counts.get(slot, 0))
        if n:
            yield index, at, n
            left -= n
    if left:  # Opening balances and received stock have no production event.
        yield None, b["createdAt"], left


@router.post("/transfer")
def transfer(body=Depends(read_body), database=Depends(db), user=Depends(staff)):
    source = body.get("from")
    lines = body.get("items")
    if source not in ("main", "new") or not isinstance(lines, list) or not 1 <= len(lines) <= 100:
        fail(400, "Choose a shop and up to 100 batches.")
    target = "new" if source == "main" else "main"

    def commit():
        writes, seen, sources = [], set(), {}
        total = 0
        for line in lines:
            if not isinstance(line, dict) or type(line.get("qty")) is not int or line["qty"] < 1:
                fail(400, "Choose a positive whole quantity.")
            bid = order_id(line.get("batchId"))
            owner = str(order_id(line["orderId"])) if "orderId" in line else None
            if (bid, owner) in seen:
                fail(400, "Select each batch once.")
            seen.add((bid, owner))
            if bid not in sources:
                sources[bid] = database.kitchen.find_one({"_id": bid})
            b = sources[bid]
            left = line["qty"]
            if not b or b.get("location", "main") != source or b["revision"] != line.get("revision"):
                fail(409, "Chiller stock changed. Refresh and select cakes again.")
            order = None
            if owner:
                if (source != "main" or owner != b.get("transferOrderId")
                        or left > b["reserved"].get(owner, 0)):
                    fail(409, "This reservation cannot be transferred.")
                order = database.orders.find_one({"_id": ObjectId(owner), "location": "new",
                                                  "status": {"$in": ["pending", "cooking", "ready"]}})
                if not order:
                    fail(409, "The pickup order changed. Refresh and try again.")
            elif left > b["available"]:
                fail(409, "Chiller stock changed. Refresh and select cakes again.")
            total += left
            for index, at, count in list(available_lots(b, owner)):
                qty = min(left, count)
                incoming = batch(b, qty, user, order)
                incoming.update(location=target, originBatch=b.get("originBatch", bid), createdAt=at,
                                pending=0, history=[event(user, "Received", qty=qty,
                                sourceBatch=bid, shopFrom=source, destination=target)])
                if owner:
                    incoming.update(reserved={owner: qty}, orderNumbers={owner: order["orderNo"]},
                                    pickup=b.get("pickup"))
                else:
                    incoming["available"] = qty
                move(b, "reserved" if owner else "available", "transferred", qty, user, order,
                     completion=index, destination=target, shopFrom=source, destinationBatch=incoming["_id"])
                writes.append(("kitchen", incoming))
                left -= qty
                if not left:
                    break
        writes.extend(("kitchen", b) for b in sources.values())
        return {"qty": total, "location": target}, writes

    return response(atomic(database, commit))


EXTRA_AUDIT_REASONS = frozenset({
    "Unlogged transfer",
    "Extra bake",
    "Count error",
})


@router.post("/audit")
def submit_audit(body=Depends(read_body), database=Depends(db), user=Depends(staff)):
    shop = body.get("shop")
    if shop not in ("main", "new"):
        fail(400, "Choose Main or New.")
    active_shop = user.get("activeShop", "main")
    if shop != active_shop:
        target_name = "New" if shop == "new" else "Main"
        fail(403, f"Switch active shop to {target_name} before auditing.")
    raw_lines = body.get("lines")
    if not isinstance(raw_lines, list):
        fail(400, "Provide audit lines.")
    if len(raw_lines) > 200:
        fail(400, "Too many audit lines.")
    base_revision = body.get("baseRevision")
    if base_revision is not None and type(base_revision) is not int:
        fail(400, "Invalid base revision.")

    # Parse & deduplicate submitted physical counts
    submitted = {}
    for entry in raw_lines:
        if not isinstance(entry, dict):
            fail(400, "Invalid audit line.")
        raw_id = entry.get("itemId")
        item_oid = order_id(raw_id)
        variant = (entry.get("variant") or "").strip() if isinstance(entry.get("variant", ""), str) else ""
        phys = entry.get("physicalQty")
        if type(phys) is not int or phys < 0 or phys > 500:
            fail(400, "Physical count must be a whole number between 0 and 500.")
        reason = (entry.get("reason") or "").strip() if isinstance(entry.get("reason", ""), str) else ""
        lk = (str(item_oid), variant)
        if lk in submitted:
            fail(400, "Each cake and weight can only appear once.")
        submitted[lk] = {"itemId": item_oid, "variant": variant, "physicalQty": phys, "reason": reason}

    def commit():
        if base_revision is not None and checkpoint(database) != base_revision:
            fail(409, "Chiller stock changed during audit. Refresh and try again.")
        audit_time = now()
        all_shop_batches = [
            b for b in database.kitchen.find({
                "$or": [{"available": {"$gt": 0}}, {"reserved": {"$ne": {}}}]
            }).sort("_id", 1)
            if b.get("location", "main") == shop
        ]
        by_key = {}
        for b in all_shop_batches:
            k = (str(b["itemId"]), b.get("variant") or "")
            if b.get("available", 0) > 0:
                by_key.setdefault(k, []).append(b)

        # Include all keys with available stock even if omitted (omitted treated as unchanged)
        all_keys = list(by_key.keys()) + [k for k in submitted if k not in by_key]
        item_oids = list({ObjectId(k[0]) for k in all_keys if ObjectId.is_valid(k[0])})
        catalog = {str(it["_id"]): it for it in database.items.find({"_id": {"$in": item_oids}})} if item_oids else {}

        writes = []
        matched = 0
        missing_qty = 0
        extra_qty = 0
        changed_count = 0

        for k in all_keys:
            batches_for_key = by_key.get(k, [])
            app_qty = sum(b["available"] for b in batches_for_key)
            entry = submitted.get(k)
            phys_qty = entry["physicalQty"] if entry else app_qty
            delta = phys_qty - app_qty
            item_doc = catalog.get(k[0])
            cake_name = (
                (batches_for_key[0]["name"] if batches_for_key else None)
                or (item_doc["name"] if item_doc else None)
            )
            if not cake_name:
                fail(400, "Unknown cake in audit. Refresh menu and try again.")
            if not batches_for_key and item_doc:
                variants = item_doc.get("variants") or []
                valid_weights = {(v.get("weight") or "").strip() for v in variants} or {""}
                if delta > 0 and k[1] not in valid_weights:
                    fail(400, f"Invalid weight '{k[1]}' for {cake_name}.")

            if delta == 0:
                matched += 1
            elif delta < 0:
                left = -delta
                for b in batches_for_key:
                    take = min(left, b["available"])
                    if not take:
                        continue
                    move(b, "available", "removed", take, user)
                    writes.append(("kitchen", b))
                    left -= take
                    if not left:
                        break
                missing_qty += -delta
                changed_count += 1
            else:
                reason = entry["reason"] if entry else ""
                if reason not in EXTRA_AUDIT_REASONS:
                    fail(400, f"Choose a reason for extra {cake_name}.")
                extra_batch = batch(
                    {"itemId": ObjectId(k[0]), "variant": k[1], "name": cake_name, "location": shop},
                    delta, user,
                )
                extra_batch.update(
                    pending=0,
                    cooking=0,
                    available=delta,
                    location=shop,
                    createdAt=audit_time,
                    history=[event(user, "Added", qty=delta, reason=reason)],
                )
                writes.append(("kitchen", extra_batch))
                extra_qty += delta
                changed_count += 1

        return {
            "shop": shop,
            "createdAt": audit_time,
            "summary": {
                "matched": matched,
                "missingQty": missing_qty,
                "extraQty": extra_qty,
                "changedCount": changed_count,
                "totalLines": len(all_keys),
            },
        }, writes

    return response(atomic(database, commit), 201)
