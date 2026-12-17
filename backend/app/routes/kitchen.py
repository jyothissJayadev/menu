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
    stage, qty = body.get("stage"), body.get("qty")
    if stage not in ("pending", "cooking") or type(qty) is not int or qty < 1:
        fail(400, "Choose a valid stage and positive whole quantity.")

    def change():
        b = database.kitchen.find_one({"_id": order_id(identifier)})
        if not b or b["revision"] != body.get("revision"):
            fail(409, "Batch changed. Refresh and try again.")
        if b["orderId"]:
            order = database.orders.find_one({"_id": b["orderId"]})
            if not order or order["status"] not in ("pending", "cooking"):
                fail(409, "Order is no longer in production.")
            return reconcile(database, order, user, "Kitchen progress", batchId=b["_id"],
                             stage=stage, qty=qty, version=b["revision"])
        move(b, stage, "cooking" if stage == "pending" else "available", qty, user)
        return b, [("kitchen", b)]
    return response(atomic(database, change))
