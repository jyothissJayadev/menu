import os
import re

import jwt

from ..common import now, response


def secret():
    value = os.getenv("JWT_SECRET")
    if not value or len(value.encode()) < 32:
        raise RuntimeError("Set JWT_SECRET to a random value of at least 32 bytes.")
    return value


def expiration_seconds():
    setting = os.getenv("JWT_EXPIRES_IN", "15m").strip().lower()
    match = re.fullmatch(
        r"([+-]?[0-9]+(?:\.[0-9]+)?)\s*(ms|s|m|h|d|w|y|seconds?|minutes?|hours?|days?|weeks?|years?|milliseconds?)?",
        setting,
    )
    if not match:
        raise ValueError("Invalid JWT_EXPIRES_IN")
    amount, unit = match.groups()
    seconds = {"s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800, "y": 31557600}
    scale = 0.001 if not unit or unit == "ms" or unit.startswith("millisecond") else seconds[unit[0]]
    return float(amount) * scale


def user_profile(account):
    return {
        "id": account["_id"], "name": account["name"], "phone": account["phone"],
        "role": account["role"], "photo": account.get("photo"), "lastLogin": account.get("lastLogin"),
        "activeShop": account.get("activeShop", "main"), "shopRevision": account.get("shopRevision", 0),
    }


def session(account, session_id, refresh_token=None):
    issued_at = int(now().timestamp())
    token = jwt.encode(
        {
            "sub": account["_id"], "aud": "lavino-staff", "version": account["version"],
            "sid": session_id,
            "iat": issued_at, "exp": int(issued_at + expiration_seconds()),
        },
        secret(),
        algorithm="HS256",
    )
    payload = {"token": token, "user": user_profile(account)}
    if refresh_token is not None:
        payload["refreshToken"] = refresh_token
    result = response(payload)
    result.headers["Cache-Control"] = "no-store"
    return result
