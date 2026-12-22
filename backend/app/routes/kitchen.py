from datetime import datetime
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
                orderNumbers={k: v for k, v in row.get("orderNumbers", {}).items() if k in row["reserved"]})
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
            batches = list(database.kitchen.find().sort("_id", -1))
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


def available_lots(b):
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
    left = b["available"]
    for index, at, counts in lots:
        n = min(left, counts.get(("available", None), 0))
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
        writes, seen = [], set()
        total = 0
        for line in lines:
            if not isinstance(line, dict) or type(line.get("qty")) is not int or line["qty"] < 1:
                fail(400, "Choose a positive whole quantity.")
            bid = order_id(line.get("batchId"))
            if bid in seen:
                fail(400, "Select each batch once.")
            seen.add(bid)
            b = database.kitchen.find_one({"_id": bid})
            left = line["qty"]
            if (not b or b.get("location", "main") != source or b["revision"] != line.get("revision")
                    or left > b["available"]):
                fail(409, "Chiller stock changed. Refresh and select cakes again.")
            total += left
            for index, at, count in list(available_lots(b)):
                qty = min(left, count)
                incoming = batch(b, qty, user)
                origin = b.get("originBatch", bid)
                incoming.update(location=target, originBatch=origin, createdAt=at, pending=0,
                                available=qty, history=[event(user, "Received", qty=qty,
                                sourceBatch=bid, shopFrom=source, destination=target)])
                move(b, "available", "transferred", qty, user, completion=index,
                     destination=target, shopFrom=source, destinationBatch=incoming["_id"])
                writes.append(("kitchen", incoming))
                left -= qty
                if not left:
                    break
            writes.append(("kitchen", b))
        return {"qty": total, "location": target}, writes

    return response(atomic(database, commit))


@router.patch("/{identifier}/review")
def review_override(identifier: str, body=Depends(read_body), database=Depends(db), user=Depends(making)):
    resolution = body.get("resolution")
    if resolution not in ("approve", "link_other"):
        fail(400, "Choose approve or link_other.")

    def commit():
        b = database.kitchen.find_one({"_id": order_id(identifier)})
        if not b or b["revision"] != body.get("revision"):
            fail(409, "Batch changed. Refresh and try again.")
        if not b.get("needsReview"):
            fail(409, "This item has already been reviewed.")
        writes = []
        shop_loc = b.get("location", "main")
        other_loc = "new" if shop_loc == "main" else "main"
        if resolution == "link_other":
            needed = int(b.get("quantity") or 0)
            sources = list(
                database.kitchen.find({
                    "_id": {"$ne": b["_id"]},
                    "itemId": b["itemId"],
                    "variant": b.get("variant", ""),
                    "available": {"$gt": 0},
                }).sort("_id", 1)
            )
            matching = [s for s in sources if s.get("location", "main") == other_loc]
            if sum(s["available"] for s in matching) < needed:
                other_name = "New" if other_loc == "new" else "Main"
                fail(409, f"Not enough available stock in {other_name} chiller to deduct.")
            left = needed
            for src in matching:
                take = min(left, src["available"])
                if not take:
                    continue
                move(src, "available", "transferred", take, user,
                     destination=shop_loc, shopFrom=other_loc,
                     reason=f"Linked override {b.get('orderNo') or ''}".strip(),
                     destinationBatch=b["_id"])
                writes.append(("kitchen", src))
                left -= take
                if not left:
                    break
            b.update(
                needsReview=False,
                reviewResolution="linked",
                linkedFromShop=other_loc,
                reviewedBy=user["name"],
                reviewedAt=now(),
            )
            b["history"].append(event(user, "Override linked", qty=needed, shopFrom=other_loc, orderNo=b.get("orderNo")))
        else:
            b.update(
                needsReview=False,
                reviewResolution="approved",
                reviewedBy=user["name"],
                reviewedAt=now(),
            )
            b["history"].append(event(user, "Override approved", qty=b.get("quantity", 1), orderNo=b.get("orderNo")))
        writes.append(("kitchen", b))
        return b, writes

    return response(atomic(database, commit))
