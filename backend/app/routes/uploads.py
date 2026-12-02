from fastapi import APIRouter, Depends

from ..controllers import cakes, identify, uploads

from ..middleware.auth import staff_account

router = APIRouter(dependencies=[Depends(staff_account)])

router.add_api_route("/api/upload", uploads.upload, methods=["POST"])
router.add_api_route("/api/identify", identify.identify, methods=["POST"])
router.add_api_route("/api/admin/cakes", cakes.list_cakes, methods=["GET"])
router.add_api_route("/api/admin/cakes", cakes.create_cake, methods=["POST"], status_code=201)
router.add_api_route("/api/admin/cakes/{cake_id}/images", cakes.list_images, methods=["GET"])
router.add_api_route("/api/admin/cakes/{cake_id}/images", cakes.add_image, methods=["POST"], status_code=201)
router.add_api_route("/api/identify/segment", identify.segment, methods=["POST"])
router.add_api_route("/api/admin/cakes/{cake_id}/images/{image_id}", cakes.replace_image, methods=["PUT"])
