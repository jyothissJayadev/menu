from pymongo import ReturnDocument
import bcrypt
from fastapi import Depends

from ..common import fail, now
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.sessions import create_session, find_session, revoke_session
from ..models.staff import ROLES, by_id
from ..services.security import session


def login(body=Depends(read_body), database=Depends(db)):
    phone, password = body.get("phone"), body.get("password")
    if not isinstance(phone, str) or not phone.strip() or not isinstance(password, str) or not password:
        fail(400, "Missing fields")
    raw = password.encode()
    account = database.staff_access.find_one({"phone": phone.strip(), "role": {"$in": list(ROLES)}})
    if account and len(raw) <= 72:
        if bcrypt.checkpw(raw, account["password"].encode()):
            account = database.staff_access.find_one_and_update(
                {"_id": account["_id"], "version": account["version"]},
                {"$set": {"lastLogin": now()}}, return_document=ReturnDocument.AFTER,
            )
            if not account:
                fail(401, "Invalid credentials")
            session_id, token = create_session(database, account)
            return session(account, session_id, token)
    fail(401, "Invalid credentials")


def refresh_token(body):
    token = body.get("refreshToken")
    if not isinstance(token, str) or len(token) != 43 or not token.isascii():
        fail(401, "Session expired. Sign in again.")
    return token


def refresh(body=Depends(read_body), database=Depends(db)):
    token = refresh_token(body)
    entry = find_session(database, token)
    account = by_id(database, entry.get("userId")) if entry else None
    if not account or entry["version"] != account["version"]:
        fail(401, "Session expired. Sign in again.")
    return session(account, entry["_id"])


def logout(body=Depends(read_body), database=Depends(db)):
    revoke_session(database, refresh_token(body))
    return {"ok": True}
