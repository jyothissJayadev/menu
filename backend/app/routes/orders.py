from fastapi import APIRouter, Depends

from ..controllers import orders

from ..middleware.auth import staff_account

router = APIRouter(prefix="/api/orders")

router.add_api_route("", orders.create_order, methods=["POST"], status_code=201)
router.add_api_route("", orders.list_orders, methods=["GET"], dependencies=[Depends(staff_account)])
router.add_api_route(
    "/manual", orders.create_manual_order, methods=["POST"], status_code=201,
    dependencies=[Depends(staff_account)],
)
router.add_api_route("/{orderId}", orders.get_order, methods=["GET"])
router.add_api_route("/{orderId}", orders.update_order, methods=["PUT"], dependencies=[Depends(staff_account)])
router.add_api_route("/{orderId}/status", orders.order_status, methods=["PATCH"], dependencies=[Depends(staff_account)])
