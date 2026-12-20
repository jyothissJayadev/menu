from datetime import datetime
from fastapi import APIRouter, Depends

from ..common import response, fail
from ..middleware.auth import require_permission
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.orders import snapshot_items, order_id
from ..services.production import atomic, batch, checkpoint, event, key, move, reconcile, save

router = APIRouter(prefix="/api/kitchen")
staff = require_permission("orders")


@router.get("")
def board(since: int = -1, database=Depends(db), user=Depends(staff)):
    def read():
        revision = checkpoint(database)
        if revision == since:
            return {"revision": revision}, []
        orders = list(database.orders.find({}, {"companyId": 0, "submission": 0}).sort("createdAt", -1))
        return {"revision": revision, "orders": orders, "batches": list(database.kitchen.find().sort("_id", -1))}, []
    return response(atomic(database, read))


@router.post("")
def create(body=Depends(read_body), database=Depends(db), user=Depends(staff)):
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
def advance(identifier: str, body=Depends(read_body), database=Depends(db), user=Depends(staff)):
    if body.get("action", "advance") != "advance":
        fail(400, "Use the correction endpoint for reversals and removals.")
    return change_batch(identifier, body, database, user)


@router.patch("/{identifier}/corrections")
def correct(identifier: str, body=Depends(read_body), database=Depends(db), user=Depends(staff)):
    if body.get("action") not in ("remove", "revert"):
        fail(400, "Choose a reversal or removal.")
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
    return response(atomic(database, change))
