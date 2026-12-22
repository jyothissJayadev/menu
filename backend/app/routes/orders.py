from fastapi import APIRouter, Depends

from ..controllers import orders

from ..middleware.auth import require_permission

router = APIRouter(prefix="/api/orders")

router.add_api_route("", orders.create_order, methods=["POST"], status_code=201)
router.add_api_route("", orders.list_orders, methods=["GET"], dependencies=[Depends(require_permission("orders"))])
router.add_api_route(
    "/manual", orders.create_manual_order, methods=["POST"], status_code=201,
    dependencies=[Depends(require_permission("orders"))],
)
router.add_api_route("/{orderId}", orders.get_order, methods=["GET"])
router.add_api_route("/{orderId}", orders.update_order, methods=["PUT"], dependencies=[Depends(require_permission("orders"))])
router.add_api_route("/{orderId}/status", orders.order_status, methods=["PATCH"], dependencies=[Depends(require_permission("orders"))])
router.add_api_route("/{orderId}/payments", orders.payment, methods=["POST"], dependencies=[Depends(require_permission("orders"))])
