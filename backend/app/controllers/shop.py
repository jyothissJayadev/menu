from fastapi import Depends

from ..common import fail
from ..middleware.request_body import read_body
from ..models.database import db
from ..models.shop import set_shop_status, shop_status


def get_status(database=Depends(db)):
    return shop_status(database)


def update_status(body=Depends(read_body), database=Depends(db)):
    if not isinstance(body.get("isOpen"), bool):
        fail(400, "isOpen must be true or false.")
    return set_shop_status(database, body["isOpen"])
