import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.middleware.auth import staff_account
from app.models.database import ensure_indexes
from app.routes import kitchen, orders, menu, users
from app.services.production import import_orders


@unittest.skipUnless(os.getenv("STAFF_TEST_PORT"), "Requires local test MongoDB")
class KitchenTests(unittest.TestCase):
    def setUp(self):
        mongo = MongoClient("127.0.0.1", int(os.environ["STAFF_TEST_PORT"]), tz_aware=True)
        self.db = mongo["kitchen_test_" + uuid4().hex]
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, self.db.name)
        ensure_indexes(self.db)
        app = FastAPI()
        app.state.db = self.db
        app.include_router(orders.router)
        app.include_router(kitchen.router)
        app.include_router(menu.router)
        app.include_router(users.router)
        self.user = {"id": "1", "name": "Chef", "role": "chef"}
        app.dependency_overrides[staff_account] = lambda: self.user
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        cake = self.db.items.insert_one({"name": "Cake", "price": 100,
                                         "variants": [{"weight": "1 kg", "price": 200}]}).inserted_id
        self.line = {"itemId": str(cake), "variant": "1 kg", "qty": 1}

    def board(self):
        return self.client.get("/api/kitchen").json()

    def create(self, qty=1, mode="scheduled", **extra):
        return self.client.post("/api/orders/manual", json={
            "items": [dict(self.line, qty=qty)], "pickupType": mode,
            "date": "Tomorrow", "time": "04:30 PM", **extra,
        })

    def status(self, order, status):
        return self.client.patch("/api/orders/" + order["_id"] + "/status", json={"status": status, "credit": True})

    def advance(self, b, stage, qty):
        return self.client.patch("/api/kitchen/" + b["_id"], json={
            "revision": b["revision"], "stage": stage, "qty": qty,
        })

    def stock(self, qty):
        data = dict(self.line, qty=qty, purpose="display", requestId=uuid4().hex)
        batch = self.client.post("/api/kitchen", json=data).json()
        self.assertEqual(batch, self.client.post("/api/kitchen", json=data).json())
        cooking = self.advance(batch, "pending", qty).json()
        self.assertEqual(self.advance(batch, "pending", 1).status_code, 409)
        self.assertEqual(self.advance(cooking, "cooking", qty).json()["available"], qty)

    def test_chiller_audit_weights_and_adjustments(self):
        def audit(variant, qty, reason="Count error"):
            line = dict(self.line, variant=variant, physicalQty=qty, reason=reason)
            return self.client.post("/api/kitchen/audit", json={"shop": "main", "lines": [line]})

        self.assertEqual(audit("", 1).status_code, 400)
        self.assertEqual(audit("1 kg", 2, "").status_code, 400)
        self.assertEqual(audit("1 kg", 2, "Extra bake").status_code, 201)
        self.assertEqual(self.board()["batches"][0]["history"][0]["reason"], "Extra bake")
        # Reducing/removing stock does not require a reason.
        self.assertEqual(audit("1 kg", 1, "").status_code, 201)
        self.assertEqual(self.board()["batches"][0]["available"], 1)
        self.db.items.update_one({}, {"$set": {"variants": []}})
        self.assertEqual(audit("bogus", 1).status_code, 400)
        self.assertEqual(audit("", 1, "Unlogged transfer").status_code, 201)
        self.assertEqual(self.db.chiller_audits.count_documents({}), 0)
        # The PATCH /{identifier} route matches this path, but there is no GET handler.
        self.assertEqual(self.client.get("/api/kitchen/audits").status_code, 405)

    def test_staff_can_deliver_ready_orders_only(self):
        self.stock(2)
        self.user["role"] = "staff"
        waiting = self.create(useStock=False).json()
        self.assertEqual(self.status(waiting, "delivered").status_code, 409)
        paid = self.create(payment=dict(id="advance", type="payment", method="cash", amount=200)).json()
        self.assertEqual(paid["status"], "ready")
        url = "/api/orders/" + paid["_id"] + "/status"
        self.assertEqual(self.client.patch(url, json={"status": "delivered"}).json()["status"], "delivered")
        due = self.create().json()
        self.assertEqual(due["status"], "ready")
        url = "/api/orders/" + due["_id"]
        self.assertEqual(self.client.patch(url + "/status", json={"status": "delivered"}).status_code, 409)
        result = self.client.post(url + "/payments", json=dict(
            id="collect", type="payment", method="cash", amount=200, revision=due["revision"], deliver=True))
        self.assertEqual(result.json()["status"], "delivered")
        self.assertEqual(result.json()["balanceDue"], 0)

    def test_regular_staff_access(self):
        self.stock(2)
        old = self.create(1, "direct").json()
        cancelled = self.create(1, useStock=False).json()
        self.assertEqual(self.status(cancelled, "cancelled").status_code, 200)
        active = self.create(1, useStock=False).json()
        pending = next(b for b in self.board()["batches"] if b["pending"])
        self.user["role"] = "staff"
        board = self.board()
        self.assertCountEqual([o["_id"] for o in board["orders"]], [active["_id"], old["_id"], cancelled["_id"]])
        self.assertTrue(all("history" not in order for order in board["orders"]))
        self.assertEqual(self.status(cancelled, "pending").status_code, 403)
        self.assertEqual(self.client.post("/api/orders/" + old["_id"] + "/payments", json={}).status_code, 403)
        self.assertEqual(len(board["batches"]), 1)
        self.assertEqual(board["batches"][0]["available"], 1)
        self.assertFalse(board["batches"][0]["history"])
        self.assertEqual(self.client.get("/api/orders").json(), board["orders"])
        self.assertEqual(self.client.put("/api/orders/" + old["_id"], json={"notes":"edit"}).status_code, 403)
        self.assertEqual(self.client.post("/api/kitchen", json=self.line).status_code, 403)
        self.assertEqual(self.advance(pending, "pending", 1).status_code, 403)
        self.assertEqual(self.client.patch("/api/kitchen/" + pending["_id"] + "/corrections",
                                           json={"action": "cancel"}).status_code, 403)
        self.assertEqual(self.client.post("/api/menu/items", json={}).status_code, 403)
        self.assertEqual(self.client.post("/api/users", json={}).status_code, 403)
        self.assertEqual(self.create(1, "direct").status_code, 201)

    def test_staff_chiller_and_order_responses_hide_production_details(self):
        from bson import ObjectId
        self.db.items.update_many({}, {"$set": {"categoryId": ObjectId(), "referenceImageUrls": ["private"]}})
        self.stock(2)
        self.client.post("/api/kitchen", json=dict(self.line, purpose="display", requestId="display"))
        self.assertEqual(self.client.get("/api/menu/staff").json()["allItems"][0]["variants"][0]["bakingStock"], 1)
        self.user["role"] = "staff"
        item = self.client.get("/api/menu/staff").json()["allItems"][0]
        self.assertNotIn("referenceImageUrls", item)
        self.assertEqual(item["variants"][0]["bakingStock"], 0)
        self.assertEqual(item["variants"][0]["stock"], 2)
        for method, url in [("put", "/api/menu/items/x"), ("delete", "/api/menu/items/x"),
                            ("patch", "/api/menu/categories/reorder")]:
            self.assertEqual(self.client.request(method, url, json={}).status_code, 403)
        batch, = self.board()["batches"]
        url = "/api/kitchen/" + batch["_id"] + "/corrections"
        data = dict(revision=batch["revision"], stage="available", qty=1, reason="Damaged")
        self.assertEqual(self.client.patch(url, json=dict(data, action="revert")).status_code, 403)
        card = self.client.patch(url, json=dict(data, action="remove")).json()
        self.assertEqual(card["available"], 1)
        self.assertEqual(card["history"], [])
        self.assertNotIn("sold", card)
        sale = self.create(1, "direct", requestId="staff-sale")
        self.assertEqual(sale.status_code, 201)
        self.assertNotIn("history", sale.json())
        self.assertNotIn("submission", sale.json())

    def test_cancel_display_request(self):
        def cancel(b, stage, qty, reason="Duplicate"):
            return self.client.patch("/api/kitchen/" + b["_id"] + "/corrections", json={
                "revision": b["revision"], "stage": stage, "qty": qty, "action": "cancel", "reason": reason,
            })

        data = dict(self.line, qty=4, purpose="display", requestId=uuid4().hex)
        b = self.client.post("/api/kitchen", json=data).json()
        b = self.advance(b, "pending", 2).json()
        b = self.advance(b, "cooking", 1).json()
        self.assertEqual(cancel(b, "pending", 1, " ").status_code, 400)
        self.assertEqual(cancel(b, "available", 1).status_code, 400)
        self.assertEqual(cancel(b, "pending", 3).status_code, 409)
        partial = cancel(b, "pending", 1).json()
        self.assertEqual(partial["pending"], 1)
        self.assertEqual(cancel(b, "pending", 1).status_code, 409)
        remaining = cancel(partial, "pending", 1).json()
        final = cancel(remaining, "cooking", 1).json()
        self.assertEqual((final["pending"], final["cooking"], final["cancelled"], final["available"]), (0, 0, 3, 1))
        self.assertTrue(final["history"][-1]["requestCancelled"])
        self.assertEqual(final["history"][-1]["reason"], "Duplicate")
        self.create(useStock=False)
        linked = next(row for row in self.board()["batches"] if row["orderId"])
        self.assertEqual(cancel(linked, "pending", 1).status_code, 409)

    def test_transfer_concurrent_opening_stock(self):
        self.stock(2)
        self.stock(1)
        self.db.kitchen.update_many({}, {"$set": {"history": []}})
        rows = self.board()["batches"]
        lines = [dict(batchId=b["_id"], revision=b["revision"], qty=b["available"]) for b in rows]

        def send(_):
            return self.client.post("/api/kitchen/transfer", json={"from": "main", "items": lines}).status_code

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(send, range(2))), [200, 409])
        after = self.board()["batches"]
        self.assertEqual(sum(b["available"] for b in after), 3)
        self.assertEqual(sorted(b["createdAt"] for b in after if b["location"] == "new"),
                         sorted(b["createdAt"] for b in rows))

    def test_account_shop_defaults_and_order_keeps_origin(self):
        self.user["activeShop"] = "new"
        order = self.create().json()
        self.assertEqual(order["location"], "new")
        self.user["activeShop"] = "main"
        edited = self.client.put("/api/orders/" + order["_id"], json={"notes": "Edit", "location": "main"}).json()
        self.assertEqual(edited["location"], "new")

    def test_new_pickup_ready_in_main_with_optional_transfer(self):
        self.user["activeShop"] = "new"
        for transferred in (0, 1, 2):
            order = self.create(2).json()
            oid = order["_id"]
            pending = next(b for b in self.board()["batches"] if b["pending"])
            cooking = self.advance(pending, "pending", 2).json()
            self.assertEqual(cooking["status"], "cooking")
            row = next(b for b in self.board()["batches"] if b["cooking"])
            ready = self.advance(row, "cooking", 2).json()
            self.assertEqual((ready["status"], ready["location"]), ("ready", "new"))
            self.user["role"] = "staff"
            main = self.board()["batches"][0]
            self.assertEqual((main["location"], main["reserved"], main["transferOrderId"]),
                             ("main", {oid: 2}, oid))
            if transferred:
                line = dict(batchId=main["_id"], revision=main["revision"], qty=transferred, orderId=oid)
                send = lambda: self.client.post("/api/kitchen/transfer", json={"from": "main", "items": [line]})
                self.assertEqual(send().status_code, 200)
                self.assertEqual(send().status_code, 409)
                rows = self.board()["batches"]
                self.assertEqual(sum(b["available"] for b in rows), 0)
                self.assertEqual(sum(b["reserved"][oid] for b in rows if b["location"] == "new"), transferred)
            self.assertEqual(self.status(ready, "delivered").json()["status"], "delivered")
            self.assertFalse(self.board()["batches"])
            self.user["role"] = "chef"

    def test_new_shop_does_not_reserve_main_for_scheduled_orders(self):
        self.stock(1)
        order = self.create(location="new").json()
        self.assertEqual(order["status"], "pending")
        rows = self.board()["batches"]
        self.assertEqual(sum(b["available"] for b in rows if b["location"] == "main"), 1)
        self.assertEqual(sum(b["pending"] for b in rows if b["location"] == "new"), 1)

    def test_chillers(self):
        self.stock(3)
        self.db.kitchen.update_many({}, {"$unset": {"location": ""}})
        b = self.board()["batches"][0]

        def send(batch, qty, source="main", extra=None):
            line = dict(batchId=batch["_id"], revision=batch["revision"], qty=qty)
            return self.client.post("/api/kitchen/transfer", json={"from": source, "items": [line]+(extra or [])})
        self.assertEqual(send(b, 4).status_code, 409)
        self.assertEqual(send(b, 2, extra=[{}]).status_code, 400)
        self.assertEqual(send(b, 2).status_code, 200)
        self.assertEqual(send(b, 2).status_code, 409)
        new = next(x for x in self.board()["batches"] if x.get("location") == "new")
        self.assertEqual(new["createdAt"], b["history"][-1]["at"])
        self.assertEqual(new["available"], 2)
        self.assertEqual(self.create(2, "direct").status_code, 409)
        self.assertEqual(self.create(1, "direct", location="new").status_code, 201)
        new = next(x for x in self.board()["batches"] if x.get("location") == "new")
        self.assertEqual(new["available"], 1)
        self.assertEqual(send(new, 1, "new").status_code, 200)
        self.assertEqual(self.create(1, "direct", location="new").status_code, 409)
        self.assertEqual(self.create(2, "direct").status_code, 201)

    def test_discount_edit_and_refund(self):
        advance = dict(id="a", type="payment", method="cash", amount=150)
        self.assertEqual(self.create(payment=dict(advance, amount=201)).status_code, 409)
        self.assertEqual(self.create(discount=dict(type="percentage", value=101)).status_code, 400)
        self.assertEqual(self.create(discount=dict(type="amount", value=201)).status_code, 400)
        self.assertEqual(self.create(payment=dict(advance, amount=1.001)).status_code, 400)
        order = self.create(payment=advance, discount=dict(type="amount", value=20)).json()
        url = "/api/orders/" + order["_id"]
        self.assertEqual(order["balanceDue"], 30)
        edited = self.client.put(url, json={"discount": {"type": "percentage", "value": 50}}).json()
        self.assertEqual(edited["refundDue"], 50)
        refund = dict(advance, id="b", amount=50, type="refund", revision=edited["revision"])
        self.assertEqual(self.client.post(url + "/payments", json=refund).status_code, 403)
        self.user["role"] = "manager"
        paid = self.client.post(url + "/payments", json=refund).json()
        self.assertEqual(paid["paymentStatus"], "paid")
        cancelled = self.status(paid, "cancelled").json()
        self.assertEqual(cancelled["refundDue"], 100)
        self.assertEqual(cancelled["balanceDue"], 0)
        self.assertEqual(self.client.post(url + "/payments", json=dict(refund, id="c")).status_code, 409)
        refunded = self.client.post(url + "/payments", json=dict(
            refund, id="c", amount=100, revision=cancelled["revision"])).json()
        self.assertEqual((refunded["amountPaid"], refunded["refundDue"]), (0, 0))

    def test_server_numbers_staff_and_online_orders(self):
        first = self.create(orderNumber=7, orderNo="ORD-7").json()
        self.assertEqual((first["orderNumber"], first["orderNo"]), (1000, "ORD-1000"))
        payload = {"name": "Customer", "phone": "9876543210", "date": "Tomorrow", "time": "16:00",
                   "items": [self.line], "requestId": "retry", "orderNumber": 42}
        for _ in range(2):
            result = self.client.post("/api/orders", json=payload)
            self.assertEqual(result.status_code, 201, result.text)
            online = result.json()
            self.assertEqual((online["orderNumber"], online["orderNo"]), (1001, "ORD-1001"))
        self.assertEqual(self.create().json()["orderNumber"], 1002)

    def test_order_number_upgrade_and_concurrent_allocations(self):
        from app.models.orders import next_number
        self.db.orders.insert_one({"orderNumber": 103})
        self.db.counters.insert_one({"key": "lavino_orders", "seq": 103})
        self.assertEqual(next_number(self.db), 1000)
        self.db.orders.insert_one({"orderNumber": 1250})
        with ThreadPoolExecutor(max_workers=6) as pool:
            numbers = list(pool.map(lambda _: next_number(self.db), range(12)))
        self.assertEqual(sorted(numbers), list(range(1251, 1263)))

    def test_payment_and_delivery(self):
        self.stock(1)
        advance = dict(id="a", type="payment", method="upi", amount=80)
        order = self.create(discount=dict(type="percentage", value=10), payment=advance).json()
        self.assertEqual((order["total"], order["balanceDue"]), (180, 100))
        url = "/api/orders/" + order["_id"]
        self.assertEqual(self.client.patch(url + "/status", json={"status": "delivered"}).status_code, 409)
        data = dict(advance, id="b", amount=100, revision=order["revision"], deliver=True)
        for _ in range(2):
            saved = self.client.post(url + "/payments", json=data).json()
            self.assertEqual((saved["status"], saved["amountPaid"]), ("delivered", 180))
        self.assertNotIn("payments", self.client.get(url).json())

    def test_scheduled_weight_reaches_kitchen_without_changing_menu(self):
        self.line["variant"] = "2.5 kg"
        order = self.create(2).json()
        self.assertEqual(order["total"], 1000)
        self.assertEqual(order["items"][0]["price"], 500)
        batch = self.board()["batches"][0]
        self.assertEqual((batch["variant"], batch["pending"]), ("2.5 kg", 2))
        self.assertEqual(self.db.items.find_one()["variants"], [{"weight": "1 kg", "price": 200}])

    def test_partial_customer_and_delivery(self):
        self.stock(1)
        order = self.create(3).json()
        self.assertEqual(order["status"], "pending")
        batch = self.board()["batches"][0]
        self.assertEqual(batch["pending"], 2)
        self.assertEqual(self.advance(batch, "pending", 3).status_code, 409)
        for stage in ["pending", "cooking", "pending", "cooking"]:
            result = self.advance(self.board()["batches"][0], stage, 1).json()
            if stage == "pending":
                self.assertEqual(result["status"], "cooking")
            if stage == "cooking" and self.board()["batches"][0]["pending"]:
                self.assertEqual(result["status"], "cooking")
        self.assertEqual(result["status"], "ready")
        self.assertEqual(self.status(order, "delivered").json()["status"], "delivered")
        self.assertEqual(sum(b["sold"][order["_id"]] for b in self.board()["batches"]), 3)
        self.assertEqual(self.status(order, "ready").status_code, 403)
        self.user["role"] = "manager"
        self.assertEqual(self.status(order, "ready").status_code, 200)
        self.assertEqual(self.status(order, "cancelled").status_code, 200)
        self.assertEqual(sum(b["available"] for b in self.board()["batches"]), 3)
        self.assertEqual(self.board()["orders"][0]["history"][-1]["by"], "Chef")
        self.assertNotIn("history", self.client.get("/api/orders/" + order["_id"]).json())

    def test_race(self):
        self.stock(1)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: self.create(mode="direct"), range(2)))
        self.assertEqual(sorted(r.status_code for r in results), [201, 409])
        self.assertEqual(self.board()["orders"][0]["status"], "delivered")
        self.assertEqual(self.board()["batches"][0]["available"], 0)

    def test_schedule_and_edit(self):
        self.stock(2)
        order = self.create(2, useStock=False).json()
        data = dict(self.line, purpose="customer", orderId=order["_id"],
                    requestId="unique", due="2027-01-01 02:00 PM")
        self.assertEqual(self.client.post("/api/kitchen", json=data).status_code, 201)
        self.assertEqual(self.client.post("/api/kitchen", json=data).status_code, 201)
        self.assertEqual(sum(b["pending"] for b in self.board()["batches"]), 2)
        self.client.put("/api/orders/" + order["_id"], json={"items": [self.line]})
        self.assertEqual(sum(b["pending"] for b in self.board()["batches"]), 1)
        self.assertEqual(self.status(order, "cooking").status_code, 409)
        for stage in ("cancelled", "pending"):
            self.assertEqual(self.status(order, stage).status_code, 200)
        self.assertEqual(self.board()["orders"][0]["status"], "ready")

    def test_legacy(self):
        self.db.orders.insert_one({"items": [dict(self.line, name="Cake")], "status": "completed"})
        import_orders(self.db)
        import_orders(self.db)
        self.assertEqual(len(self.board()["batches"]), 1)
        self.assertEqual(self.board()["orders"][0]["status"], "ready")

    def test_custom_cake_order(self):
        cake = {"custom": True, "name": "Rose", "kg": 1.25, "price": 1250, "qty": 2}
        order = self.create(items=[cake, self.line], requestId="custom").json()
        self.assertEqual(order["total"], 2700)
        self.assertEqual(order["_id"], self.create(items=[cake, self.line], requestId="custom").json()["_id"])
        self.assertEqual(self.db.items.count_documents({}), 1)
        custom = order["items"][0]
        self.assertEqual(custom["variant"], "1.25 kg")
        edited = self.client.put("/api/orders/" + order["_id"], json={"items": [custom]}).json()
        self.assertEqual(edited["items"], [custom])
        b = next(b for b in self.board()["batches"] if b["itemId"] == custom["itemId"])
        self.assertEqual((b["pending"], b["orderId"], b["name"]), (2, order["_id"], "Rose"))
        self.advance(b, "pending", 2)
        b = next(row for row in self.board()["batches"] if row["_id"] == b["_id"])
        self.assertEqual(self.advance(b, "cooking", 2).json()["status"], "ready")
        self.assertEqual(self.status(order, "delivered").json()["status"], "delivered")

    def test_custom_price_per_cake(self):
        line = {"custom": True, "name": "Rose", "kg": 0.5, "price": 750.10, "qty": 3}
        self.assertEqual(self.create(items=[line]).json()["total"], 2250.30)

    def test_custom_cake_validation(self):
        cake = {"custom": True, "name": "Rose", "kg": 0.5, "price": 750}
        for change in ({"kg": 0}, {"kg": 0.0001}, {"price": -1}, {"price": 1.123}, {"name": " "}):
            self.assertEqual(self.create(items=[{**cake, **change}]).status_code, 400)
        self.assertEqual(self.create(mode="direct", items=[cake]).status_code, 409)
        response = self.client.post("/api/orders", json={"items": [cake], "date": "Today",
            "phone": "9876543210", "name": "Customer", "time": "02:00 PM"})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(self.board()["batches"])

    def test_online_retry_and_menu(self):
        from app.controllers.menu import menu_response
        import json
        from bson import ObjectId
        self.db.items.update_many({}, {"$set": {"categoryId": ObjectId(), "available": False}})

        def stock():
            menu = menu_response(self.db, include_all=True)
            return json.loads(menu.body)["allItems"][0]["variants"][0]["stock"]

        self.stock(1)
        self.assertEqual(stock(), 1)
        payload = {"name": "Customer", "phone": "9876543210", "date": "Today",
                   "items": [self.line], "requestId": "retry"}
        first = self.client.post("/api/orders", json=payload).json()
        again = self.client.post("/api/orders", json=payload).json()
        self.assertEqual(first["_id"], again["_id"])
        self.assertEqual(first["status"], "ready")
        self.assertEqual(stock(), 0)
        self.status(first, "cancelled")
        self.assertEqual(stock(), 1)

    def test_extra_sale_only_records_history(self):
        result = self.create(mode="direct", stockOverride="Extra bake")
        self.assertEqual(result.status_code, 201, result.text)
        sale = self.db.kitchen.find_one()
        self.assertNotIn("needsReview", sale)
        self.assertEqual(sale["overrideReason"], "Extra bake")
        self.assertEqual(sale["recordedByName"], "Chef")
        self.db.kitchen.update_one({}, {"$set": {"needsReview": True}})
        self.assertNotIn("needsReview", self.board()["batches"][0])

    def test_takeaway_cannot_use_baking_or_reserved_stock(self):
        self.stock(1)
        self.create()
        self.client.post("/api/kitchen", json=dict(self.line, purpose="display", requestId=uuid4().hex))
        before = self.board()
        result = self.client.post("/api/orders", json={
            "name": "Customer", "phone": "9876543210", "date": "Today", "time": "ASAP", "items": [self.line]})
        self.assertEqual(result.status_code, 409)
        self.assertEqual(self.create(mode="direct").status_code, 409)
        self.assertEqual(self.board(), before)

    def test_per_line_reuse_and_partial_stock(self):
        self.stock(1)
        other = str(self.db.items.insert_one({"name": "Tart", "price": 80}).inserted_id)
        self.client.post("/api/kitchen", json={
            "itemId": other, "qty": 1, "purpose": "display", "requestId": uuid4().hex})
        order = self.create(items=[dict(self.line, qty=2, useExisting=True),
                                   {"itemId": other, "qty": 1, "useExisting": False}]).json()
        self.assertEqual((order["readyQty"], order["pendingQty"]), (1, 2))
        self.assertEqual(sum(b["pending"] for b in self.board()["batches"] if not b["orderId"]), 1)

    def test_stock_arrives_after_booking(self):
        order = self.create().json()
        self.stock(1)
        result = self.client.put("/api/orders/" + order["_id"], json={"items": [self.line], "useStock": True})
        self.assertEqual(result.json()["status"], "ready")
        self.assertEqual(sum(b["pending"] for b in self.board()["batches"]), 0)

    def test_multiple_lines_and_cancel_in_progress(self):
        other = str(self.db.items.insert_one({"name": "Tart", "price": 80}).inserted_id)
        order = self.create(items=[self.line, self.line, {"itemId": other, "qty": 1}]).json()
        self.assertEqual(len(self.board()["batches"]), 2)
        for row in self.board()["batches"]:
            self.assertEqual(self.advance(row, "pending", row["pending"]).status_code, 200)
        result = self.advance(self.board()["batches"][0], "cooking", 1)
        self.assertEqual(result.json()["status"], "cooking")
        self.status(order, "cancelled")
        rows = self.board()["batches"]
        self.assertEqual(sum(b["available"] for b in rows), 1)
        self.assertEqual(sum(b["cooking"] for b in rows), 2)
        self.assertFalse(any(b["pending"] or b["reserved"] for b in rows))
        for b in rows:
            if b["cooking"]:
                self.assertIsNone(b["orderId"])
                self.assertEqual(b["cancelledOrderNo"], order["orderNo"])
                self.assertEqual(self.advance(b, "cooking", b["cooking"]).status_code, 200)
        self.assertEqual(sum(b["available"] for b in self.board()["batches"]), 3)

    def test_assign_display_and_cancel(self):
        source = self.client.post("/api/kitchen", json=dict(
            self.line, qty=3, purpose="display", requestId=uuid4().hex)).json()
        self.advance(source, "pending", 2)
        self.assertEqual(self.create(mode="direct").status_code, 409)
        fresh = self.create(items=[dict(self.line, useExisting=False)]).json()
        self.assertEqual(fresh["status"], "pending")
        self.status(fresh, "cancelled")
        stopped = next(b for b in self.board()["batches"] if b["orderId"] == fresh["_id"])
        self.assertEqual(stopped["cancelled"], 1)
        self.assertTrue(any(e["action"] == "Order cancelled" for e in stopped["history"]))
        first = self.create(items=[dict(self.line, useExisting=True)], notes="Birthday").json()
        self.assertEqual(first["status"], "cooking")
        second = self.create(3).json()
        self.assertEqual(second["pendingQty"], 2)
        rows = self.board()["batches"]
        self.assertEqual(sum(b["cooking"] for b in rows if b["orderId"] == first["_id"]), 1)
        self.assertEqual(sum(b["cooking"] for b in rows if b["orderId"] == second["_id"]), 1)

    def test_interrupted_commit_replayed_once(self):
        self.stock(1)
        head = self.db.production.find_one({"_id": "head"})
        batch = self.db.kitchen.find_one()
        batch.update(available=0, cancelled=1)
        self.db.production.update_one({"_id": "head"}, {
            "$inc": {"revision": 1}, "$set": {"writes": [["kitchen", batch]]},
        })
        for _ in range(2):
            board = self.board()
            self.assertEqual(board["revision"], head["revision"] + 1)
            self.assertEqual(board["batches"][0]["available"], 0)
        self.assertNotIn("writes", self.db.production.find_one({"_id": "head"}))

    def test_wrong_variant_and_incomplete_pickup(self):
        self.stock(1)
        self.assertEqual(self.create(time="ASAP").status_code, 400)
        self.assertEqual(self.create(mode="direct", items=[dict(self.line, variant="")]).status_code, 409)
        self.assertEqual(self.board()["batches"][0]["available"], 1)
        self.assertFalse(self.board()["orders"])

    def correct(self, b, stage, qty=1, action="revert", **fields):
        return self.client.patch("/api/kitchen/" + b["_id"] + "/corrections", json={
            "stage": stage, "revision": b["revision"], "qty": qty, "action": action,
            "reason": "Correction", **fields,
        })

    def test_rework_and_delivery_guard(self):
        o = self.create(2).json()
        def latest():
            return self.board()["batches"][0]
        self.assertEqual(self.status(o, "delivered").status_code, 409)
        self.advance(latest(), "pending", 2)
        self.assertEqual(self.correct(latest(), "cooking", 2).json()["status"], "pending")
        self.advance(latest(), "pending", 2)
        self.advance(latest(), "cooking", 2)
        ready = latest()
        reverted = self.correct(ready, "reserved", orderId=o["_id"]).json()
        self.assertEqual((reverted["status"], reverted["readyQty"]), ("cooking", 1))
        self.assertEqual(self.correct(ready, "reserved", orderId=o["_id"]).status_code, 409)
        self.assertEqual(self.status(o, "delivered").status_code, 409)
        self.assertEqual(self.advance(latest(), "cooking", 1).json()["status"], "ready")
        self.status(o, "delivered")
        self.assertEqual(self.correct(latest(), "reserved", orderId=o["_id"]).status_code, 409)

    def test_partial_display_corrections(self):
        self.stock(5)
        o = self.create(2).json()
        b = self.board()["batches"][0]
        self.assertEqual(self.correct(b, "available", 4, "remove").status_code, 409)
        b = self.correct(b, "available", 1, "remove").json()
        self.assertEqual((b["available"], b["removed"]), (2, 1))
        b = self.correct(b, "available").json()
        self.assertEqual((b["available"], b["cooking"]), (1, 1))
        self.assertEqual(self.correct(b, "reserved", orderId=o["_id"]).json()["status"], "cooking")
        self.assertEqual(sum(r["cooking"] for r in self.board()["batches"]), 2)
        self.assertEqual(self.advance(self.board()["batches"][0], "cooking", 1).json()["status"], "ready")

    def test_custom_and_return(self):
        self.stock(2)
        self.assertEqual(self.create(notes="Custom design").json()["status"], "pending")
        self.assertEqual(self.create(notes="Custom design", useStock=True).json()["status"], "ready")
        sale = self.create(mode="direct").json()
        url = "/api/orders/" + sale["_id"] + "/status"
        payload = {"status": "cancelled", "reason": "Returned"}
        self.assertEqual(self.client.patch(url, json=payload).status_code, 403)
        self.user["role"] = "admin"
        self.assertEqual(self.client.patch(url, json=payload).status_code, 200)
        self.assertEqual(sum(b["available"] for b in self.board()["batches"]), 1)

    def test_switch_to_takeaway_requires_finished_stock(self):
        order = self.create().json()
        path = "/api/orders/" + order["_id"]
        change = {"pickupType": "pickup", "date": "Today", "time": "ASAP"}
        before = self.board()
        self.assertEqual(self.client.put(path, json=change).status_code, 409)
        self.assertEqual(self.board(), before)
        self.stock(1)
        updated = self.client.put(path, json=change).json()
        self.assertEqual((updated["status"], updated["readyQty"]), ("ready", 1))

    def test_reduce_order_keeps_surplus_in_oven(self):
        order = self.create(3).json()
        self.advance(self.board()["batches"][0], "pending", 2)
        result = self.client.put("/api/orders/" + order["_id"], json={"items": [self.line]})
        self.assertEqual(result.status_code, 200)
        rows = self.board()["batches"]
        self.assertEqual(sum(b["cooking"] for b in rows), 2)
        display = next(b for b in rows if not b["orderId"])
        self.assertEqual(self.advance(display, "cooking", 1).json()["available"], 1)
        self.assertEqual(self.board()["orders"][0]["status"], "cooking")

    def test_bad_pickup_slots(self):
        for date, time in [("2027-02-29", "1:00 PM"), ("2027-01-01", "25:01"), ("oops", "noon"), ("2001-01-01", "11:45 AM")]:
            with self.subTest(date=date, time=time):
                self.assertEqual(self.create(date=date, time=time).status_code, 400)
                payload = dict(name="Customer", phone="9876543210", items=[self.line], date=date, time=time)
                self.assertEqual(self.client.post("/api/orders", json=payload).status_code, 400)
        self.assertFalse(self.board()["orders"])

    def test_retry_after_shop_paused_and_item_removed(self):
        payload = dict(name="Customer", phone="9876543210", items=[self.line],
                       date="Tomorrow", time="16:00", requestId="same")
        first = self.client.post("/api/orders", json=payload).json()
        self.db.shop_settings.insert_one({"_id": "lavino", "isOpen": False})
        self.db.items.delete_many({})
        retry = self.client.post("/api/orders", json=payload).json()
        self.assertEqual(first["_id"], retry["_id"])
        self.assertNotIn("submission", retry)
        self.assertNotIn("history", retry)
        self.assertEqual(self.client.post("/api/orders", json=dict(payload, requestId="new")).status_code, 409)
        self.assertEqual(len(self.board()["orders"]), 1)

    def test_duplicate_submissions_under_contention(self):
        self.stock(2)
        with ThreadPoolExecutor(4) as pool:
            responses = list(pool.map(lambda _: self.create(mode="direct", requestId="same"), range(4)))
        self.assertTrue(all(r.status_code == 201 for r in responses))
        self.assertEqual(len({r.json()["_id"] for r in responses}), 1)
        self.assertEqual(self.board()["batches"][0]["available"], 1)

    def test_no_partial_sale_when_second_cake_missing(self):
        self.stock(2)
        other = str(self.db.items.insert_one({"name": "Tart", "price": 80}).inserted_id)
        before = self.board()
        result = self.create(mode="direct", items=[self.line, {"itemId": other, "qty": 1}])
        self.assertEqual(result.status_code, 409)
        self.assertEqual(self.board(), before)
