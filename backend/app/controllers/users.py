import re
from uuid import uuid4

import bcrypt
from fastapi import Depends
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from ..common import fail, response
from ..middleware.auth import staff_account
from ..middleware.request_body import read_body, read_image
from ..models.database import db
from ..models.staff import ROLES
from ..services.security import user_profile
from ..services.storage import upload_image
from .uploads import uploaded_image


def current_user(user=Depends(staff_account)):
    return response(user)


def list_users(database=Depends(db)):
    accounts = database.staff_access.find({"role": {"$in": list(ROLES)}}, {"password": 0}).sort("name")
    return response([user_profile(account) for account in accounts])


def create_user(body=Depends(read_body), database=Depends(db)):
    name, phone, password, role, photo = (
        body.get(key) for key in ("name", "phone", "password", "role", "photo")
    )
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 120:
        fail(400, "Provide a full name up to 120 characters.")
    if not isinstance(phone, str) or not re.fullmatch(r"\+?[0-9]{7,15}", phone.strip()):
        fail(400, "Provide a phone number with 7 to 15 digits.")
    if not isinstance(role, str) or role not in ROLES:
        fail(400, "Choose staff, admin, chef or manager.")
    if not isinstance(password, str) or len(password.strip()) < 8 or len(password.encode()) > 72:
        fail(400, "Use at least 8 characters and at most 72 UTF-8 bytes.")
    if photo is not None and (
        not isinstance(photo, str) or len(photo) > 2048
        or not re.fullmatch(r"(?:https?://[^/\s]+/|/uploads/)\S+", photo)
    ):
        fail(400, "Provide a photo URL from the upload endpoint.")
    account = {
        "_id": uuid4().hex, "version": uuid4().hex,
        "name": name.strip(), "phone": phone.strip(), "role": role,
        "photo": photo, "lastLogin": None,
        "password": bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(),
    }
    try:
        database.staff_access.insert_one(account)
    except DuplicateKeyError:
        fail(409, "Phone number already registered.")
    return response(user_profile(account), 201)


def set_active_shop(body=Depends(read_body), database=Depends(db), user=Depends(staff_account)):
    shop = body.get("activeShop")
    if shop not in ("main", "new"):
        fail(400, "Choose Main or New.")
    account = database.staff_access.find_one_and_update(
        {"_id": user["id"]}, {"$set": {"activeShop": shop}, "$inc": {"shopRevision": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if not account:
        fail(401, "Sign in again.")
    return response(user_profile(account))


def update_my_photo(submission=Depends(read_image), database=Depends(db), user=Depends(staff_account)):
    body, image = submission
    image = uploaded_image(body, image)
    if not image:
        fail(400, "No image file uploaded. Key 'image' expected.")
    url, _ = upload_image(image, "profiles")
    account = database.staff_access.find_one_and_update(
        {"_id": user["id"]}, {"$set": {"photo": url}},
        return_document=ReturnDocument.AFTER,
    )
    if not account:
        fail(401, "Sign in again.")
    return response(user_profile(account))


def delete_my_photo(database=Depends(db), user=Depends(staff_account)):
    account = database.staff_access.find_one_and_update(
        {"_id": user["id"]}, {"$set": {"photo": None}},
        return_document=ReturnDocument.AFTER,
    )
    if not account:
        fail(401, "Sign in again.")
    return response(user_profile(account))
