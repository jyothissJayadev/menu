import hashlib
import json
import re

from fastapi import Depends
from bson import ObjectId
from pymongo import ReturnDocument
from ..middleware.auth import staff_account
from ..services.production import atomic, checkpoint, reconcile, demand

from ..common import fail, now, oid, response, text_value
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.orders import next_number, snapshot_items
from ..models.shop import shop_status


def formatted_phone(value):
    phone = text_value(value).strip() if value else ""
    digits = re.sub(r"[^0-9]", "", phone)
    if len(digits) == 12 and digits.startswith("91"):
        return f"+91 {digits[2:]}"
    if len(digits) == 10:
        return f"+91 {digits}"
    return phone


def create_order(body=Depends(read_body), database=Depends(db)):
    if not shop_status(database)["isOpen"]:
        fail(409, "Lavino is currently paused for online orders.")
    name = body.get("name")
    if not isinstance(name, str) or not name.strip():
        fail(400, "Customer name is required")
    phone = body.get("phone")
    digits = re.sub(r"[\s()-]", "", phone) if isinstance(phone, str) else ""
    mobile = re.fullmatch(r"(?:\+?91|0)?([6-9][0-9]{9})", digits)
    if not mobile:
        fail(400, "Enter a valid 10-digit Indian mobile number")
    date = body.get("date")
    if not isinstance(date, str) or not date.strip():
        fail(400, "Pickup date is required")
    return save_order({
        **body, "name": name.strip(), "phone": f"+91 {mobile[1]}", "date": date.strip(),
    }, database)


def create_manual_order(body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    return save_order(body, database, staff=user)


def validate_pickup(mode, values):
    if mode == "scheduled" and (
        any(not isinstance(values.get(k), str) or not values[k].strip() for k in ("date", "time"))
        or values["time"].strip().upper() == "ASAP"
    ):
        fail(400, "Choose a pickup date and time.")


def save_order(body, database, staff=False):
    if not isinstance(body.get("items"), list) or not body["items"]:
        fail(400, "No items provided in order")
    items = snapshot_items(database, body["items"], allow_unavailable=staff)
    order_number = next_number(database)
    mode = body.get("pickupType", "pickup") if staff else "pickup"
    if mode not in ("direct", "scheduled", "pickup"):
        fail(400, "Invalid pickup type.")
    validate_pickup(mode, body)
    user = staff or {"id": None, "name": "Online customer"}
    template = {
        "_id": ObjectId(), "createdAt": now(), "pickupType": mode,
        "orderNumber": order_number, "orderNo": f"ORD-{order_number}",
        "items": items, "total": sum(item["price"] * item["qty"] for item in items),
        "table": text_value(body.get("table") or "Takeaway"),
        "name": text_value(body.get("name", "Guest") or "Customer"),
        "phone": formatted_phone(body.get("phone")),
        "date": text_value(body.get("date") or "Today"),
        "time": text_value(body.get("time") or "ASAP"),
        "notes": text_value(body.get("notes") or ""),
        "status": "pending", "startTime": now(),
    }
    token = body.get("requestId")
    if token is not None:
        if not isinstance(token, str) or not 1 <= len(token) <= 128:
            fail(400, "Invalid order request identifier.")
        # Bind retries to the submitting actor and original order contents.
        raw = json.dumps([user["id"], body], sort_keys=True)
        template["submission"] = hashlib.sha256(raw.encode()).hexdigest()
    if mode == "direct":
        template.update(date="Today", time="ASAP")
    def create():
        if token:
            duplicate = database.orders.find_one({"submission": template["submission"]})
            if duplicate:
                return duplicate, []
        return reconcile(database, template.copy(), user, "Created",
                         use_stock=not staff or body.get("useStock") is not False,
                         initial=template)
    saved = atomic(database, create)
    if not staff:
        saved.pop("history", None)
        saved.pop("submission", None)
    return response(saved, 201)


def list_orders(database=Depends(db)):
    checkpoint(database)
    return response(list(database.orders.find({}, {"companyId": 0}).sort("createdAt", -1).limit(300)))


def get_order(orderId: str, database=Depends(db)):
    checkpoint(database)
    order = database.orders.find_one({"_id": oid(orderId)}, {"companyId": 0, "history": 0, "submission": 0})
    if not order:
        fail(404, "Order not found")
    return response(order)


def update_order(orderId: str, body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    if isinstance(user, dict):
        return response(atomic(database, lambda: edit(orderId, body, database, user)))
    return edit(orderId, body, database, None)


def edit(orderId, body, database, user):
    query = {"_id": oid(orderId)}
    existing = database.orders.find_one(query)
    if not existing:
        fail(404, "Order not found")

    updates = {}
    if "name" in body or "customerName" in body:
        raw_name = body["name"] if "name" in body else body.get("customerName")
        name = text_value(raw_name if raw_name is not None else "").strip()
        if not name:
            fail(400, "Customer name is required")
        updates["name"] = name

    if "phone" in body:
        phone = formatted_phone(body.get("phone"))
        if not phone:
            fail(400, "Customer phone is required")
        updates["phone"] = phone

    if "date" in body:
        updates["date"] = text_value(body.get("date") or "Today").strip() or "Today"

    if "time" in body:
        updates["time"] = text_value(body.get("time") or "ASAP").strip() or "ASAP"

    if "table" in body:
        updates["table"] = text_value(body.get("table") or "Takeaway").strip() or "Takeaway"

    if "notes" in body:
        updates["notes"] = text_value(body.get("notes") if body.get("notes") is not None else "").strip()

    if "items" in body:
        if not isinstance(body["items"], list) or not body["items"]:
            fail(400, "No items provided in order")
        items = snapshot_items(
            database,
            body["items"],
            allow_unavailable=True,
            existing_items=existing.get("items"),
        )
        updates["items"] = items
        updates["total"] = sum(item["price"] * item["qty"] for item in items)

    if "pickupType" in body:
        if body["pickupType"] not in ("direct", "scheduled", "pickup"):
            fail(400, "Invalid pickup type.")
        updates["pickupType"] = body["pickupType"]
        if body["pickupType"] == "direct":
            updates.update(date="Today", time="ASAP")
    if not updates:
        fail(400, "No order updates provided")

    if user:
        if existing.get("status") == "delivered" and demand(existing["items"]) != demand(updates.get("items", existing["items"])):
            fail(409, "Revert delivery before changing cakes.")
        validate_pickup(updates.get("pickupType", existing.get("pickupType")), {**existing, **updates})
        existing.update(updates)
        existing.pop("customerName", None)
        if existing["status"] in ("completed", "served"):
            existing["status"] = "ready"
        return reconcile(database, existing, user, "Edited", changes=updates,
                         use_stock=body.get("useStock") is True)

    order = database.orders.find_one_and_update(
        query,
        {"$set": {**updates, "updatedAt": now()}, "$unset": {"customerName": ""}},
        projection={"companyId": 0},
        return_document=ReturnDocument.AFTER,
    )
    if not order:
        fail(404, "Order not found")
    return response(order)


def order_status(orderId: str, body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    aliases = {"preparing": "cooking", "completed": "ready", "served": "ready"}
    requested = body.get("status")
    if not isinstance(requested, str):
        fail(400, "Invalid status.")
    target = aliases.get(requested, requested)
    transitions = {
        "pending": ("cooking", "cancelled"),
        "cooking": ("pending", "ready", "cancelled"),
        "ready": ("cooking", "delivered", "cancelled"),
        "delivered": ("ready",), "cancelled": ("pending",),
    }

    def change():
        order = database.orders.find_one({"_id": oid(orderId)})
        if not order:
            fail(404, "Order not found")
        status = order["status"] = aliases.get(order["status"], order["status"])
        if status == target and not (status == "cooking" and order.get("pendingQty")):
            return order, []
        if target not in transitions.get(status, ()):
            fail(409, "Refresh the order and choose its next stage.")
        if target == "cancelled":
            order["cancelReason"] = text_value(body.get("reason") or "Cancelled by shop")
        return reconcile(database, order, user, "Status changed", target,
                         reason=order.get("cancelReason"))
    return response(atomic(database, change))
