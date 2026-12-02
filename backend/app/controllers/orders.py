import re

from fastapi import Depends
from pymongo import ReturnDocument

from ..common import fail, now, oid, response, text_value
from ..middleware.request_body import read_body
from ..models.database import db, insert
from ..models.orders import ACTIVE, FINISHED, next_number, snapshot_items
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
    return save_order(body, database)


def create_manual_order(body=Depends(read_body), database=Depends(db)):
    return save_order(body, database, staff=True)


def save_order(body, database, staff=False):
    if not isinstance(body.get("items"), list) or not body["items"]:
        fail(400, "No items provided in order")
    items = snapshot_items(database, body["items"], allow_unavailable=staff)
    order_number = next_number(database)
    return response(insert(database.orders, {
        "orderNumber": order_number, "orderNo": f"ORD-{order_number}",
        "items": items, "total": sum(item["price"] * item["qty"] for item in items),
        "table": text_value(body.get("table") or "Takeaway"),
        "name": text_value(body.get("name", "Guest") or "Customer"),
        "phone": formatted_phone(body.get("phone")),
        "date": text_value(body.get("date") or "Today"),
        "time": text_value(body.get("time") or "ASAP"),
        "notes": text_value(body.get("notes") or ""),
        "status": "pending", "startTime": now(),
    }), 201)


def list_orders(database=Depends(db)):
    return response(list(database.orders.find({}, {"companyId": 0}).sort("createdAt", -1).limit(300)))


def get_order(orderId: str, database=Depends(db)):
    order = database.orders.find_one({"_id": oid(orderId)}, {"companyId": 0})
    if not order:
        fail(404, "Order not found")
    return response(order)


def update_order(orderId: str, body=Depends(read_body), database=Depends(db)):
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

    if not updates:
        fail(400, "No order updates provided")

    order = database.orders.find_one_and_update(
        query,
        {"$set": {**updates, "updatedAt": now()}, "$unset": {"customerName": ""}},
        projection={"companyId": 0},
        return_document=ReturnDocument.AFTER,
    )
    if not order:
        fail(404, "Order not found")
    return response(order)


def order_status(orderId: str, body=Depends(read_body), database=Depends(db)):
    status = body.get("status")
    if status not in (*ACTIVE, *FINISHED, "cancelled"):
        fail(400, f"Invalid status: {body.get('status', 'undefined')}")
    query = {"_id": oid(orderId)}
    current_time = now()
    pipeline = [{"$set": {"status": status, "updatedAt": current_time}}]
    if status == "cancelled":
        reason = text_value(body.get("reason") or "Cancelled by shop")
        pipeline.append({"$set": {"cancelReason": {"$literal": reason}}})
    else:
        pipeline.append({"$unset": "cancelReason"})
    if status in FINISHED:
        pipeline.extend([
            {"$set": {"endTime": {"$ifNull": ["$endTime", current_time]}}},
            {"$set": {"durationMinutes": {"$cond": [
                {"$ne": [{"$ifNull": ["$startTime", None]}, None]},
                {"$max": [1, {"$floor": {"$add": [
                    {"$divide": [{"$subtract": ["$endTime", "$startTime"]}, 60000]}, 0.5,
                ]}}]},
                "$durationMinutes",
            ]}}},
        ])
    elif status in ACTIVE:
        pipeline.append({"$unset": ["endTime", "durationMinutes"]})
    order = database.orders.find_one_and_update(query, pipeline, projection={"companyId": 0}, return_document=ReturnDocument.AFTER)
    if not order:
        fail(404, "Order not found")
    return response(order)
