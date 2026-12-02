import logging
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import HTTPException
from fastapi.responses import JSONResponse

log = logging.getLogger(__name__)


def now():
    return datetime.now(timezone.utc)


def encode(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    if isinstance(value, dict):
        return {key: encode(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [encode(item) for item in value]
    return value


def response(value, status=200):
    return JSONResponse(encode(value), status_code=status)


def fail(status, message):
    raise HTTPException(status, message)


def oid(value):
    if isinstance(value, ObjectId):
        return value
    if not isinstance(value, str) or not ObjectId.is_valid(value):
        fail(500, "Server error")
    return ObjectId(value)


def number(value):
    if value is None or value == "":
        return 0
    if not isinstance(value, (str, int, float)):
        fail(500, "Server error")
    try:
        parsed = float(value)
    except ValueError:
        fail(500, "Server error")
    if not float("-inf") < parsed < float("inf"):
        fail(500, "Server error")
    return int(parsed) if parsed.is_integer() and abs(parsed) < 2**53 else parsed


def text_value(value):
    if isinstance(value, bool):
        return str(value).lower()
    if isinstance(value, (str, int, float)):
        return str(value)
    fail(500, "Server error")


def boolean(value):
    if value in (True, "true", "1", "yes"):
        return True
    if value in (False, "false", "0", "no"):
        return False
    fail(500, "Server error")


def clean_fields(source, conversions):
    return {
        key: convert(source[key]) if source[key] is not None else None
        for key, convert in conversions.items()
        if key in source
    }
