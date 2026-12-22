from fastapi import APIRouter, Depends

from ..controllers import identify, menu

from ..middleware.auth import require_permission

router = APIRouter(prefix="/api")

router.add_api_route("/menu", menu.get_menu, methods=["GET"])
router.add_api_route("/menu/staff", menu.get_staff_menu, methods=["GET"], dependencies=[Depends(require_permission("orders"))])
router.add_api_route("/menu/identify", identify.public_identify, methods=["POST"], dependencies=[Depends(identify.public_search_slot)])
router.add_api_route(
    "/menu/identify/segment", identify.public_segment, methods=["POST"],
    dependencies=[Depends(identify.public_search_slot)],
)
router.add_api_route(
    "/menu/identify/live", identify.public_live_scan, methods=["POST"],
    dependencies=[Depends(identify.public_search_slot)],
)
router.add_api_route("/menu/categories/reorder", menu.reorder, methods=["PATCH"], dependencies=[Depends(require_permission("menu"))])
router.add_api_route("/menu/items", menu.create_item, methods=["POST"], status_code=201, dependencies=[Depends(require_permission("menu"))])
router.add_api_route("/menu/items/{itemId}", menu.update_item, methods=["PUT"], dependencies=[Depends(require_permission("menu"))])
router.add_api_route("/menu/items/{itemId}", menu.delete_item, methods=["DELETE"], dependencies=[Depends(require_permission("menu"))])
