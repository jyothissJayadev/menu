import json
import unittest

from unittest.mock import patch

from bson import ObjectId
from fastapi import HTTPException

from app.controllers.orders import edit, formatted_phone, order_status, payment, update_order


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    def find(self, query, projection=None):
        ids = query.get("_id", {}).get("$in")
        if ids is not None:
            return [doc for doc in self.docs if doc["_id"] in ids]
        return list(self.docs)

    def find_one(self, query, projection=None):
        target_id = query.get("_id")
        return next((doc for doc in self.docs if doc["_id"] == target_id), None)

    def find_one_and_update(self, query, update, projection=None, return_document=None):
        doc = self.find_one(query)
        if not doc:
            return None
        for key, value in update.get("$set", {}).items():
            doc[key] = value
        for key in update.get("$unset", {}):
            doc.pop(key, None)
        result = dict(doc)
        if projection and projection.get("companyId") == 0:
            result.pop("companyId", None)
        return result


class FakeDB:
    def __init__(self, orders=None, items=None):
        self.orders = FakeCollection(orders)
        self.items = FakeCollection(items)


class UpdateOrderTests(unittest.TestCase):
    def setUp(self):
        self.item_truffle_id = ObjectId()
        self.item_croissant_id = ObjectId()
        self.deleted_item_id = ObjectId()
        self.order_id = ObjectId()

        self.db = FakeDB(
            orders=[
                {
                    "_id": self.order_id,
                    "orderNumber": 101,
                    "orderNo": "ORD-101",
                    "name": "Aarav",
                    "customerName": "Aarav",
                    "phone": "+91 9847123456",
                    "date": "Today",
                    "time": "ASAP",
                    "table": "Takeaway",
                    "notes": "Old note",
                    "status": "pending",
                    "items": [
                        {
                            "itemId": self.item_truffle_id,
                            "name": "Truffle Cake",
                            "variant": "0.5 kg",
                            "qty": 1,
                            "price": 450,
                        },
                        {
                            "itemId": self.deleted_item_id,
                            "name": "Seasonal Tart",
                            "variant": "",
                            "qty": 1,
                            "price": 200,
                        },
                    ],
                    "total": 650,
                }
            ],
            items=[
                {
                    "_id": self.item_truffle_id,
                    "name": "Truffle Cake",
                    "price": 450,
                    "available": True,
                    "variants": [
                        {"weight": "0.5 kg", "price": 450},
                        {"weight": "1 kg", "price": 800},
                    ],
                },
                {
                    "_id": self.item_croissant_id,
                    "name": "Butter Croissant",
                    "price": 140,
                    "available": False,
                    "variants": [],
                },
            ],
        )

    def test_updates_customer_schedule_notes_and_recalculates_items_total(self):
        resp = update_order(
            str(self.order_id),
            body={
                "name": "Aarav Nair",
                "phone": "9876543210",
                "date": "Thu 4-Dec",
                "time": "05:30 PM",
                "notes": "Happy Birthday!",
                "items": [
                    {"itemId": str(self.item_truffle_id), "variant": "1 kg", "qty": 2},
                    {"itemId": str(self.item_croissant_id), "variant": "", "qty": 1},
                ],
            },
            database=self.db,
        )
        payload = json.loads(resp.body)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(payload["name"], "Aarav Nair")
        self.assertNotIn("customerName", payload)
        self.assertEqual(payload["phone"], "+91 9876543210")
        self.assertEqual(payload["date"], "Thu 4-Dec")
        self.assertEqual(payload["time"], "05:30 PM")
        self.assertEqual(payload["notes"], "Happy Birthday!")
        self.assertEqual(payload["total"], 1740)
        self.assertEqual(len(payload["items"]), 2)

    def test_preserves_removed_catalog_item_from_existing_order(self):
        resp = update_order(
            str(self.order_id),
            body={
                "name": "Aarav Updated",
                "items": [
                    {"itemId": str(self.deleted_item_id), "variant": "", "qty": 2},
                ],
            },
            database=self.db,
        )
        payload = json.loads(resp.body)
        self.assertEqual(payload["name"], "Aarav Updated")
        self.assertEqual(payload["total"], 400)
        self.assertEqual(payload["items"][0]["name"], "Seasonal Tart")

    def test_rejects_empty_name_or_empty_items_or_missing_order(self):
        with self.assertRaises(HTTPException) as ctx:
            update_order(str(self.order_id), body={"name": "   "}, database=self.db)
        self.assertEqual(ctx.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx:
            update_order(str(self.order_id), body={"items": []}, database=self.db)
        self.assertEqual(ctx.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx:
            update_order(str(ObjectId()), body={"name": "Test"}, database=self.db)
        self.assertEqual(ctx.exception.status_code, 404)

    def test_updates_and_clears_additional_phone_and_preserves_international_codes(self):
        self.assertEqual(formatted_phone("+65 91234567"), "+65 91234567")
        self.assertEqual(formatted_phone("+971 501234567"), "+971 501234567")
        self.assertEqual(formatted_phone("+91 98765 43210"), "+91 9876543210")
        self.assertEqual(formatted_phone("9876543210"), "+91 9876543210")
        self.assertEqual(formatted_phone(""), "")

        resp = update_order(
            str(self.order_id),
            body={
                "phone": "+971 501234567",
                "additionalPhone": "+65 91234567",
            },
            database=self.db,
        )
        payload = json.loads(resp.body)
        self.assertEqual(payload["phone"], "+971 501234567")
        self.assertEqual(payload["additionalPhone"], "+65 91234567")

        cleared = update_order(
            str(self.order_id),
            body={"additionalPhone": ""},
            database=self.db,
        )
        self.assertEqual(json.loads(cleared.body)["additionalPhone"], "")

    def test_staff_can_clear_phone_number_but_non_staff_cannot(self):
        with self.assertRaises(HTTPException) as ctx:
            edit(str(self.order_id), body={"phone": ""}, database=self.db, user=None)
        self.assertEqual(ctx.exception.status_code, 400)

        with patch("app.controllers.orders.reconcile", return_value={"ok": True}) as mock_reconcile:
            result = edit(
                str(self.order_id),
                body={"phone": ""},
                database=self.db,
                user={"id": "staff-1", "name": "Counter Staff", "role": "staff"},
            )
        self.assertEqual(result, {"ok": True})
        self.assertEqual(mock_reconcile.call_args.kwargs["changes"]["phone"], "")

    def test_staff_can_clear_customer_name_defaulting_to_customer(self):
        with patch("app.controllers.orders.reconcile", return_value={"ok": True}) as mock_reconcile:
            result = edit(
                str(self.order_id),
                body={"name": "   ", "phone": ""},
                database=self.db,
                user={"id": "staff-1", "name": "Counter Staff", "role": "staff"},
            )
        self.assertEqual(result, {"ok": True})
        changes = mock_reconcile.call_args.kwargs["changes"]
        self.assertEqual(changes["name"], "Customer")
        self.assertEqual(changes["phone"], "")

    def test_deliver_payment_applies_discount_and_rejects_discount_below_paid(self):
        order = self.db.orders.docs[0]
        order.update(status="ready", revision=3, payments=[], amountPaid=0, balanceDue=650, refundDue=0, paymentStatus="unpaid")
        staff = {"id": "staff-1", "name": "Counter Staff", "role": "staff"}

        with patch("app.controllers.orders.atomic", side_effect=lambda _db, fn: fn()[0]), \
             patch("app.controllers.orders.reconcile", side_effect=lambda _db, o, *_a, **_kw: (o, [])), \
             patch("app.controllers.orders.order_response", side_effect=lambda o, _u: o):
            saved = payment(
                str(self.order_id),
                body={
                    "id": "pay-1",
                    "type": "payment",
                    "amount": 600,
                    "method": "cash",
                    "revision": 3,
                    "deliver": True,
                    "discount": {"type": "amount", "value": 50, "reason": ""},
                },
                database=self.db,
                user=staff,
            )
        self.assertEqual(saved["total"], 600)
        self.assertEqual(saved["discount"]["amount"], 50)
        self.assertEqual(saved["amountPaid"], 600)
        self.assertEqual(saved["balanceDue"], 0)
        self.assertEqual(saved["paymentStatus"], "paid")

        # Full discount on status endpoint marks paid/delivered without cash collection.
        order.update(status="ready", revision=4, payments=[], amountPaid=0, balanceDue=650, refundDue=0, paymentStatus="unpaid", discount=None)
        with patch("app.controllers.orders.atomic", side_effect=lambda _db, fn: fn()[0]), \
             patch("app.controllers.orders.reconcile", side_effect=lambda _db, o, *_a, **_kw: (o, [])), \
             patch("app.controllers.orders.order_response", side_effect=lambda o, _u: o):
            full_disc = order_status(
                str(self.order_id),
                body={"status": "delivered", "revision": 4, "discount": {"type": "amount", "value": 650, "reason": ""}},
                database=self.db,
                user=staff,
            )
        self.assertEqual(full_disc["total"], 0)
        self.assertEqual(full_disc["balanceDue"], 0)
        self.assertEqual(full_disc["paymentStatus"], "paid")
