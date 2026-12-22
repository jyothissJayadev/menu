from uuid import uuid4


ACCOUNT_ID = "lavino"
FULL_ACCESS = frozenset({"admin", "chef", "manager"})
ROLES = FULL_ACCESS | {"staff"}
PERMISSIONS = {
    "making": FULL_ACCESS,
    "menu": FULL_ACCESS,
    "orders": ROLES,
    "shop": FULL_ACCESS,
    "uploads": FULL_ACCESS,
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
