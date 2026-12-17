from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe
from uuid import uuid4

from ..common import now

REFRESH_LIFETIME = timedelta(days=90)


def digest(token):
    return sha256(token.encode()).hexdigest()


def create_session(database, account):
    token = token_urlsafe(32)
    entry = {
        "_id": uuid4().hex,
        "tokenHash": digest(token),
        "userId": account["_id"],
        "version": account["version"],
        "expiresAt": now() + REFRESH_LIFETIME,
    }
    database.staff_sessions.insert_one(entry)
    return entry["_id"], token


def find_session(database, token):
    return database.staff_sessions.find_one(
        {"tokenHash": digest(token), "expiresAt": {"$gt": now()}},
        {"userId": 1, "version": 1},
    )


def session_active(database, session_id, account):
    return database.staff_sessions.find_one(
        {"_id": session_id, "userId": account["_id"], "version": account["version"], "expiresAt": {"$gt": now()}},
        {"userId": 1, "version": 1},
    ) is not None


def revoke_session(database, token):
    database.staff_sessions.delete_one({"tokenHash": digest(token)})
