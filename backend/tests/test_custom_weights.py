import unittest
from unittest.mock import Mock

from bson import ObjectId
from fastapi import HTTPException

from app.models.menu import custom_weights
from app.models.orders import snapshot_items


class WeightTests(unittest.TestCase):
    def setUp(self):
        self.item = {"_id": ObjectId(), "name": "Vanchoo", "price": 450,
                     "variants": [{"weight": "0.5 kg", "price": 460},
                                  {"weight": "1 kg", "price": 900}]}
        self.db = Mock()
        self.db.items.find.return_value = [self.item]

    def line(self, weight, qty=1):
        return {"itemId": str(self.item["_id"]), "variant": weight, "qty": qty, "price": 1}

    def test_custom_prices_and_quantities(self):
        choices = custom_weights(self.item)
        self.assertEqual([v["weight"] for v in choices],
                         ["1.5 kg", "2 kg", "2.5 kg", "3 kg", "3.5 kg", "4 kg", "4.5 kg", "5 kg"])
        for staff in (False, True):
            lines = snapshot_items(self.db, [self.line("2.5 kg", 2), self.line("5 kg"),
                                             self.line("0.5 kg")], allow_custom=staff)
            self.assertEqual([(v["price"], v["qty"]) for v in lines], [(2250, 2), (4500, 1), (460, 1)])
        self.assertEqual(len(self.item["variants"]), 2)

    def test_unavailable_weights(self):
        for weight in ("1.25 kg", "5.5 kg", "0 kg", "-1 kg"):
            with self.assertRaises(HTTPException):
                snapshot_items(self.db, [self.line(weight)])
        self.item["variants"].pop()
        self.assertEqual(custom_weights(self.item), [])
        with self.assertRaises(HTTPException):
            snapshot_items(self.db, [self.line("2 kg")])

    def test_offer_price(self):
        self.item["variants"][1]["offerPrice"] = 801
        self.assertEqual(snapshot_items(self.db, [self.line("1.5 kg")])[0]["price"], 1201.5)
