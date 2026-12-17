import os

from fastapi import Request
from pymongo import MongoClient, ReturnDocument

from ..common import now


def new_client():
    return MongoClient(
        os.getenv("MONGO_URI", "mongodb://localhost:27017/qr-menu-hub"),
        serverSelectionTimeoutMS=3000,
        tz_aware=True,
    )


def database(client):
    return client.get_default_database(default="qr-menu-hub")


def db(request: Request):
    return request.app.state.db


def insert(collection, values):
    timestamp = now()
    document = {"createdAt": timestamp, "updatedAt": timestamp, **values}
    collection.insert_one(document)
    return document


def update(collection, query, values):
    return collection.find_one_and_update(
        query,
        {"$set": {**values, "updatedAt": now()}},
        return_document=ReturnDocument.AFTER,
    )


def verify_single_shop(db):
    # Old single-shop records can be reused. Stop before serving a shared database.
    legacy_ids = {
        identifier
        for name in ("categories", "items", "orders")
        for identifier in db[name].distinct("companyId")
        if identifier is not None
    }
    if len(legacy_ids) > 1:
        raise RuntimeError("Use a database containing only Lavino's menu and orders.")


def ensure_indexes(db):
    db.staff_sessions.create_index("tokenHash", unique=True)
    db.staff_sessions.create_index("expiresAt", expireAfterSeconds=0)
    db.counters.create_index("key", unique=True)
    db.items.create_index("categoryId")
    db.orders.create_index("orderNo")
    db.orders.create_index("submission", sparse=True, unique=True)
    db.orders.create_index("orderNumber")
    db.kitchen.create_index("orderId")
    db.kitchen.create_index("requestId", unique=True, sparse=True)
    db.kitchen.create_index([("itemId", 1), ("available", 1)])
