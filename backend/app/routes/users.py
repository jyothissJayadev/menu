from fastapi import APIRouter, Depends

from ..controllers import users
from ..middleware.auth import require_permission

router = APIRouter(prefix="/api/users")

router.add_api_route("/me", users.current_user, methods=["GET"])
router.add_api_route("/me", users.set_active_shop, methods=["PATCH"])
router.add_api_route("", users.list_users, methods=["GET"], dependencies=[Depends(require_permission("users.read"))])
router.add_api_route("", users.create_user, methods=["POST"], dependencies=[Depends(require_permission("users.create"))])
