import unittest

from bson import ObjectId

from app.add_2kg_variant import add_2kg_variants


class FakeItems:
    def __init__(self, docs):
        self.docs = [dict(d, variants=[dict(v) for v in d.get("variants", [])]) for d in docs]

    def find(self, query):
        return list(self.docs)

    def update_one(self, query, update):
        for doc in self.docs:
            if doc["_id"] == query["_id"]:
                if "$push" in update:
                    for key, value in update["$push"].items():
                        doc.setdefault(key, []).append(value)
                for key, value in update.get("$set", {}).items():
                    doc[key] = value
                return


class FakeDB:
    def __init__(self, docs):
        self.items = FakeItems(docs)


class Add2KgVariantTests(unittest.TestCase):
    def setUp(self):
        self.docs = [
            {
                "_id": ObjectId(),
                "name": "Blueberry Cheesecake",
                "variants": [
                    {"weight": "0.5 kg", "price": 480},
                    {"weight": "1 kg", "price": 900},
                ],
            },
            {
                "_id": ObjectId(),
                "name": "Belgian Truffle",
                "variants": [
                    {"weight": "1 kg", "price": 750},
                    {"weight": "2 kg", "price": 1450},
                ],
            },
            {
                "_id": ObjectId(),
                "name": "Mini Jar",
                "variants": [{"weight": "250 g", "price": 300}],
            },
            {
                "_id": ObjectId(),
                "name": "Croissant",
                "variants": [],
                "price": 140,
            },
        ]

    def test_dry_run_does_not_mutate_items(self):
        db = FakeDB(self.docs)
        result = add_2kg_variants(db, dry_run=True)
        self.assertEqual(result["updated"], [("Blueberry Cheesecake", 1800)])
        self.assertEqual(result["already_present"], ["Belgian Truffle"])
        self.assertEqual(result["skipped_no_1kg"], ["Mini Jar"])
        self.assertEqual(result["skipped_single_price"], 1)
        self.assertEqual(len(db.items.docs[0]["variants"]), 2)

    def test_apply_is_idempotent(self):
        db = FakeDB(self.docs)
        first = add_2kg_variants(db, dry_run=False)
        self.assertEqual(first["updated"], [("Blueberry Cheesecake", 1800)])
        added = db.items.docs[0]["variants"][-1]
        self.assertEqual(added["weight"], "2 kg")
        self.assertEqual(added["price"], 1800)
        self.assertIsNone(added["offerPrice"])
        self.assertIn("_id", added)

        second = add_2kg_variants(db, dry_run=False)
        self.assertEqual(second["updated"], [])
        self.assertEqual(sorted(second["already_present"]), ["Belgian Truffle", "Blueberry Cheesecake"])
