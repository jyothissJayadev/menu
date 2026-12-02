from fastapi import APIRouter

from ..controllers import auth

router = APIRouter(prefix="/api/auth")

router.add_api_route("/login", auth.login, methods=["POST"])
router.add_api_route("/refresh", auth.refresh, methods=["POST"])
router.add_api_route("/logout", auth.logout, methods=["POST"])
