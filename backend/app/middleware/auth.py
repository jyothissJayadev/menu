import jwt
from fastapi import Depends, Request

from ..common import fail
from ..models.database import db
from ..models.sessions import session_active
from ..models.staff import credentials
from ..services.security import secret, user_profile


def staff_account(request: Request, database=Depends(db)):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        fail(401, "Sign in to continue.")
    try:
        claims = jwt.decode(token, secret(), algorithms=["HS256"], audience="lavino-staff", options={"require": ["exp"]})
    except jwt.InvalidTokenError:
        fail(401, "Session expired. Sign in again.")
    account = credentials(database)
    if not account or claims.get("sub") != account["_id"] or claims.get("version") != account["version"]:
        fail(401, "Session expired. Sign in again.")
    session_id = claims.get("sid")
    if session_id is not None and not session_active(database, session_id, account["version"]):
        fail(401, "Session expired. Sign in again.")
    return user_profile(account)
