from datetime import datetime, timedelta, timezone
import hashlib
import json
import re

from fastapi import Depends
from bson import ObjectId
from pymongo import ReturnDocument
from ..middleware.auth import staff_account
from ..services.production import atomic, checkpoint, reconcile, demand, key, save
from ..services.billing import price, balance, record

from ..common import fail, now, oid, response, text_value
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.orders import next_number, snapshot_items, visible_orders
from ..models.shop import shop_status


def formatted_phone(value):
    phone = text_value(value).strip() if value else ""
    if not phone:
        return ""
    digits = re.sub(r"[^0-9]", "", phone)
    if phone.startswith("+"):
        if len(digits) == 12 and digits.startswith("91"):
            return f"+91 {digits[2:]}"
        return re.sub(r"\s+", " ", phone)
    if len(digits) == 12 and digits.startswith("91"):
        return f"+91 {digits[2:]}"
    if len(digits) == 10:
        return f"+91 {digits}"
    return phone


def create_order(body=Depends(read_body), database=Depends(db)):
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
    if mode == "direct":
        return
    date = values.get("date", "Today" if mode == "pickup" else "")
    time = values.get("time", "ASAP" if mode == "pickup" else "")
    if not isinstance(date, str) or not isinstance(time, str):
        fail(400, "Choose a pickup date and time.")
    date, time = date.strip(), time.strip().upper()
    if mode == "pickup" and time == "ASAP" and date.lower() == "today":
        return
    local = now().astimezone(timezone(timedelta(hours=5, minutes=30)))
    try:
        if date.lower() in ("today", "tomorrow"):
            day = local.date() + timedelta(days=int(date.lower() == "tomorrow"))
        else:
            day = datetime.strptime(date, "%Y-%m-%d").date()
            if day.isoformat() != date:
                raise ValueError
        if not re.fullmatch(r"[0-9]{1,2}:[0-9]{2}(?: *(?:AM|PM))?", time):
            raise ValueError
        fmt = "%I:%M%p" if time.endswith(("AM", "PM")) else "%H:%M"
        slot = datetime.strptime(time.replace(" ", ""), fmt).time()
    except ValueError:
        fail(400, "Choose a valid pickup date and time.")
    if datetime.combine(day, slot, tzinfo=local.tzinfo) <= local:
        fail(400, "Choose a future pickup date and time.")


FINISH_BEFORE_PICKUP = 30


def order_response(order, user, status=200):
    if user and user["role"] == "staff":
        order = {k: v for k, v in order.items() if k not in ("history", "submission")}
    return response(order, status)


STOCK_OVERRIDE_REASONS = frozenset({"Missing in Main", "Missing in New", "Wrong weight logged", "Extra bake"})


def save_order(body, database, staff=False):
    if not isinstance(body.get("items"), list) or not body["items"]:
        fail(400, "No items provided in order")
    user = staff or {"id": None, "name": "Online customer"}
    token = body.get("requestId")
    if token is not None:
        if not isinstance(token, str) or not 1 <= len(token) <= 128:
            fail(400, "Invalid order request identifier.")
        # A retry can arrive after closing time, a menu change or the pickup slot.
        raw = json.dumps([user["id"], body], sort_keys=True)
        submission = hashlib.sha256(raw.encode()).hexdigest()
        checkpoint(database)
        projection = None if staff else {"history": 0, "submission": 0, "payments": 0, "discount.reason": 0}
        duplicate = database.orders.find_one({"submission": submission}, projection)
        if duplicate:
            return order_response(duplicate, staff, 201)
    if not staff and not shop_status(database)["isOpen"]:
        fail(409, "Lavino is currently paused for online orders.")
    items = snapshot_items(database, body["items"], allow_unavailable=staff, allow_custom=bool(staff))
    mode = body.get("pickupType", "pickup") if staff else "pickup"
    if mode not in ("direct", "scheduled", "pickup"):
        fail(400, "Invalid pickup type.")
    validate_pickup(mode, body)
    if mode == "pickup" and body.get("time", "ASAP").strip().upper() == "ASAP":
        body = {**body, "time": "ASAP"}
    location = body.get("location", user.get("activeShop", "main")) if staff else "main"
    if location not in ("main", "new"):
        fail(400, "Choose Main or New.")
    order_number = next_number(database)
    template = {
        "_id": ObjectId(), "createdAt": now(), "pickupType": mode, "location": location,
        "orderNumber": order_number, "orderNo": f"ORD-{order_number}",
        "items": items,
        "table": text_value(body.get("table") or "Takeaway"),
        "name": text_value(body.get("name", "Guest") or "Customer"),
        "phone": formatted_phone(body.get("phone")),
        "additionalPhone": formatted_phone(body.get("additionalPhone")),
        "date": text_value(body.get("date") or "Today"),
        "time": text_value(body.get("time") or "ASAP"),
        "notes": text_value(body.get("notes") or ""),
        "bufferMinutes": FINISH_BEFORE_PICKUP,
        "status": "pending", "startTime": now(),
    }
    template["payments"] = []
    price(template, body.get("discount") if staff else None)
    if staff and body.get("payment") is not None:
        record(template, body["payment"], user)
    if token:
        template["submission"] = submission
    if mode == "direct":
        template.update(date="Today", time="ASAP")
    # Cake writing or a custom design defaults to a fresh bake.
    use_stock = not template["notes"].strip()
    if staff and type(body.get("useStock")) is bool:
        use_stock = body["useStock"]
    stock_override = None
    if staff and body.get("stockOverride"):
        raw_override = body.get("stockOverride")
        if not isinstance(raw_override, str) or raw_override.strip() not in STOCK_OVERRIDE_REASONS:
            fail(400, "Choose a valid stock override reason.")
        if mode == "scheduled" or (mode == "pickup" and template["time"] != "ASAP"):
            fail(400, "Stock override is only for takeaway orders.")
        stock_override = raw_override.strip()

    def create():
        if token:
            duplicate = database.orders.find_one({"submission": template["submission"]})
            if duplicate:
                return duplicate, []
        return reconcile(database, template.copy(), user, "Created",
                         use_stock=use_stock, initial=template,
                         stock_override=stock_override,
                         choices={key(i): raw["useExisting"] for i, raw in zip(items, body["items"])
                                  if isinstance(raw.get("useExisting"), bool)})
    saved = atomic(database, create)
    if not staff:
        saved.pop("payments", None)
        saved.pop("history", None)
        saved.pop("submission", None)
    return order_response(saved, staff, 201)


def list_orders(database=Depends(db), user=Depends(staff_account)):
    checkpoint(database)
    return response(list(visible_orders(database, user).limit(300)))


def get_order(orderId: str, database=Depends(db)):
    checkpoint(database)
    order = database.orders.find_one({"_id": oid(orderId)}, {"companyId": 0, "history": 0, "submission": 0, "payments": 0, "discount.reason": 0})
    if not order:
        fail(404, "Order not found")
    return response(order)


def check_order_access(order, user):
    if user and user.get("role") == "staff" and order["status"] in ("delivered", "cancelled"):
        fail(403, "Staff can view completed and cancelled orders but cannot change them.")


def update_order(orderId: str, body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    if isinstance(user, dict):
        return order_response(atomic(database, lambda: edit(orderId, body, database, user)), user)
    return edit(orderId, body, database, None)


def edit(orderId, body, database, user):
    query = {"_id": oid(orderId)}
    existing = database.orders.find_one(query)
    if not existing:
        fail(404, "Order not found")

    check_order_access(existing, user)
    updates = {}
    if "name" in body or "customerName" in body:
        raw_name = body["name"] if "name" in body else body.get("customerName")
        name = text_value(raw_name if raw_name is not None else "").strip()
        if not name:
            if not user:
                fail(400, "Customer name is required")
            name = "Customer"
        updates["name"] = name

    if "phone" in body:
        phone = formatted_phone(body.get("phone"))
        if not phone and not user:
            fail(400, "Customer phone is required")
        updates["phone"] = phone

    if "additionalPhone" in body:
        updates["additionalPhone"] = formatted_phone(body.get("additionalPhone"))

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
            allow_unavailable=True, allow_custom=bool(user),
            existing_items=existing.get("items"),
        )
        updates["items"] = items

    if "discount" in body or "items" in updates:
        priced = {**existing, **updates}
        price(priced, body.get("discount", existing.get("discount")))
        for field in ("subtotal", "discount", "total", "balanceDue", "refundDue", "paymentStatus"):
            if field in priced:
                updates[field] = priced[field]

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
        if any(k in updates and updates[k] != existing.get(k) for k in ("pickupType", "date", "time")):
            validate_pickup(updates.get("pickupType", existing.get("pickupType", "pickup")), {**existing, **updates})
            if updates.get("time", "").upper() == "ASAP":
                updates["time"] = "ASAP"
        updates["bufferMinutes"] = FINISH_BEFORE_PICKUP
        existing.update(updates)
        existing.pop("customerName", None)
        if existing["status"] in ("completed", "served"):
            existing["status"] = "ready"
        return reconcile(database, existing, user, "Edited", changes=updates,
                         use_stock=body.get("useStock") is True,
                         choices={key(i): raw["useExisting"] for i, raw in zip(
                             updates.get("items", []), body.get("items", []))
                                  if isinstance(raw.get("useExisting"), bool)})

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
        "pending": ("cancelled",),
        "cooking": ("cancelled",),
        "ready": ("delivered", "cancelled"),
        "delivered": ("ready", "cancelled"),
        "cancelled": ("pending",),
    }

    def change():
        order = database.orders.find_one({"_id": oid(orderId)})
        if not order:
            fail(404, "Order not found")
        check_order_access(order, user)
        status = order["status"] = aliases.get(order["status"], order["status"])
        if status == target:
            return order, []
        if target not in transitions.get(status, ()):
            fail(409, "Refresh the order and choose its next stage.")
        if status == "cancelled" and order.get("pickupType") == "direct":
            fail(409, "Create a new sale for returned stock.")
        if status == "delivered":
            if user.get("role") not in ("admin", "manager"):
                fail(403, "Only an owner or manager can reverse delivery.")
            if target == "cancelled" and (order.get("pickupType") != "direct" or not body.get("reason")):
                fail(409, "Only returned takeaway sales can go directly back to stock.")
        if target == "cancelled":
            order["cancelReason"] = text_value(body.get("reason") or "Cancelled by shop")
        if "revision" in body and body["revision"] != order.get("revision"):
            fail(409, "Order changed. Reopen the order to check the balance.")
        if target == "delivered" and "discount" in body:
            price(order, body.get("discount"))
            if order.get("refundDue"):
                fail(409, "Discount cannot reduce total below the paid amount.")
        if target == "delivered" and order.get("balanceDue") and body.get("credit") is not True:
            fail(409, "Collect the balance or confirm delivery on credit.")
        balance(order, target)
        return reconcile(database, order, user, "Status changed", target,
                         use_stock=not order.get("notes", "").strip(),
                         reason=order.get("cancelReason"))
    return order_response(atomic(database, change), user)


def payment(orderId: str, body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    def change():
        order = database.orders.find_one({"_id": oid(orderId)})
        if not order:
            fail(404, "Order not found")
        check_order_access(order, user)
        if not record(order, body, user, existing=True):
            return order, []
        if body.get("deliver"):
            if order["status"] != "ready" or order["paymentStatus"] != "paid" or body["type"] != "payment":
                fail(409, "Finish preparation and collect the full balance first.")
            return reconcile(database, order, user, "Paid and delivered", "delivered")
        # Keep the archive grouped by the order event, not a later collection.
        archived_at = order.get("updatedAt")
        result = save(order, [], user, "Refund recorded" if body["type"] == "refund" else "Payment recorded")
        if archived_at and order["status"] in ("delivered", "cancelled"):
            order["updatedAt"] = archived_at
        return result
    return order_response(atomic(database, change), user)
