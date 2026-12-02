from fastapi import APIRouter

from ..controllers import health

router = APIRouter()

router.add_api_route("/api/health", health.health, methods=["GET"])
router.add_api_route("/health", health.health, methods=["GET"])
