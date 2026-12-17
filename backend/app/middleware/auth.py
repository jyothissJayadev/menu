import jwt
from fastapi import Depends, Request

from ..common import fail
from ..models.database import db
from ..models.sessions import session_active
from ..models.staff import PERMISSIONS, by_id
from ..services.security import secret, user_profile


def staff_account(request: Request, database=Depends(db)):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        fail(401, "Sign in to continue.")
    try:
        claims = jwt.decode(token, secret(), algorithms=["HS256"], audience="lavino-staff", options={"require": ["exp"]})
    except jwt.InvalidTokenError:
        fail(401, "Session expired. Sign in again.")
    account = by_id(database, claims.get("sub"))
    if not account or claims.get("sub") != account["_id"] or claims.get("version") != account["version"]:
        fail(401, "Session expired. Sign in again.")
    session_id = claims.get("sid")
    if not isinstance(session_id, str) or not session_active(database, session_id, account):
        fail(401, "Session expired. Sign in again.")
    return user_profile(account)


def require_permission(permission):
    def authorize(user=Depends(staff_account)):
        if user["role"] not in PERMISSIONS[permission]:
            fail(403, "Permission denied.")
        return user

    return authorize
