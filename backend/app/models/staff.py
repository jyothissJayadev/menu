from uuid import uuid4

ACCOUNT_ID = "lavino"


def credentials(database):
    return database.staff_access.find_one({"_id": ACCOUNT_ID, "phone": {"$exists": True}})


def provision(database, account):
    database.staff_access.replace_one(
        {"_id": ACCOUNT_ID},
        {**account, "_id": ACCOUNT_ID, "version": uuid4().hex},
        upsert=True,
    )
