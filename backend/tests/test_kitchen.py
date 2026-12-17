import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.middleware.auth import staff_account
from app.models.database import ensure_indexes
from app.routes import kitchen, orders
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
        app.dependency_overrides[staff_account] = lambda: {"id": "1", "name": "Chef", "role": "chef"}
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
            "date": "2027-01-01", "time": "04:30 PM", **extra,
        })

    def status(self, order, status):
        return self.client.patch("/api/orders/" + order["_id"] + "/status", json={"status": status})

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
        for stage in ("cooking", "ready", "cooking", "pending", "cancelled", "pending"):
            self.assertEqual(self.status(order, stage).status_code, 200)
        self.assertEqual(self.board()["orders"][0]["status"], "ready")

    def test_legacy(self):
        self.db.orders.insert_one({"items": [dict(self.line, name="Cake")], "status": "completed"})
        import_orders(self.db)
        import_orders(self.db)
        self.assertEqual(len(self.board()["batches"]), 1)
        self.assertEqual(self.board()["orders"][0]["status"], "ready")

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
        self.status(order, "cooking")
        result = self.advance(self.board()["batches"][0], "cooking", 1)
        self.assertEqual(result.json()["status"], "cooking")
        self.status(order, "cancelled")
        rows = self.board()["batches"]
        self.assertEqual(sum(b["available"] for b in rows), 1)
        self.assertEqual(sum(b["cancelled"] for b in rows), 2)
        self.assertFalse(any(b["pending"] or b["cooking"] or b["reserved"] for b in rows))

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
