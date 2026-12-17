from fastapi import APIRouter, Depends

from ..controllers import shop
from ..middleware.auth import require_permission

router = APIRouter(prefix="/api/shop")
router.add_api_route("", shop.get_status, methods=["GET"])
router.add_api_route("", shop.update_status, methods=["PUT"], dependencies=[Depends(require_permission("shop"))])
