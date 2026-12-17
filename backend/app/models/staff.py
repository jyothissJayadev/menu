from uuid import uuid4


ACCOUNT_ID = "lavino"
ROLES = frozenset({"admin", "chef", "manager"})
PERMISSIONS = {
    "menu": ROLES,
    "orders": ROLES,
    "shop": ROLES,
    "uploads": ROLES,
    "users.read": ROLES,
    "users.create": {"admin"},
}


def initialize_staff(database):
    database.staff_access.create_index("phone", unique=True, sparse=True)
    # Invalidate shared sessions exactly once before granting admin rights.
    database.staff_access.update_one(
        {"_id": ACCOUNT_ID, "phone": {"$exists": True}, "role": {"$exists": False}},
        {"$set": {"role": "admin", "version": uuid4().hex}},
    )


def by_id(database, identifier):
    if isinstance(identifier, str):
        return database.staff_access.find_one({"_id": identifier, "role": {"$in": list(ROLES)}})


def provision(database, account):
    initialize_staff(database)
    database.staff_access.update_one(
        {"_id": ACCOUNT_ID},
        {"$set": {**account, "role": "admin", "version": uuid4().hex}},
        upsert=True,
    )
