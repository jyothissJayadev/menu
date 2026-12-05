import os
from base64 import b64encode
from io import BytesIO
from threading import Lock

import numpy as np
from PIL import Image, ImageDraw, ImageOps

from ..common import fail, log
from .embeddings import IMAGE_SIZE, decode_image

PALETTE = ("#00dcb4", "#ffc857", "#ff83b2", "#a8baff")
inference_lock = Lock()
model = None


def jpeg_base64(image):
    output = BytesIO()
    image.save(output, format="JPEG", quality=85)
    return b64encode(output.getvalue()).decode("ascii")


def render_masks(photo, masks, *, include_preview=True):
    import cv2

    annotated = photo.copy() if include_preview else None
    draw = ImageDraw.Draw(annotated) if annotated is not None else None
    detections = []
    for mask in masks:
        mask = np.ascontiguousarray(mask > 0.5, dtype=np.uint8)
        matte = Image.fromarray(mask * 255)
        bounds = matte.getbbox()
        if bounds is None:
            continue

        gray = (128, 128, 128)
        cake = photo.crop(bounds)
        isolated = Image.composite(cake, Image.new("RGB", cake.size, gray), matte.crop(bounds))
        prepared = ImageOps.pad(isolated, (IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.LANCZOS, color=gray)

        number = len(detections) + 1
        color = PALETTE[(number - 1) % len(PALETTE)]
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        outlines = []
        for contour in contours:
            if len(contour) >= 3:
                if draw is not None:
                    points = [tuple(point) for point in contour.reshape(-1, 2).tolist()]
                    draw.line(points + points[:1], fill=color, width=max(2, round(max(photo.size) / 240)))
                simplified = cv2.approxPolyDP(contour, 1.5, closed=True).reshape(-1, 2)
                if len(simplified) >= 3:
                    outlines.append([
                        [round(x / photo.width, 4), round(y / photo.height, 4)]
                        for x, y in simplified.tolist()
                    ])
        # Place the selector on a foreground pixel, including for concave masks.
        distance = cv2.distanceTransform(mask, cv2.DIST_L2, 3)
        y, x = np.unravel_index(distance.argmax(), distance.shape)
        detections.append({
            "id": number,
            "color": color,
            "center": [float(x / photo.width), float(y / photo.height)],
            "crop": jpeg_base64(prepared),
            "outlines": outlines,
        })

    return {"preview": jpeg_base64(annotated) if detections and annotated is not None else None, "cakes": detections}


def predict_masks(detector, photo, classes):
    result = detector.predict(
        photo, classes=classes, imgsz=640, conf=0.4,
        retina_masks=True, max_det=12, verbose=False,
    )[0]
    masks = result.masks.data.cpu().numpy() if result.masks is not None else ()
    if len(masks) and masks.shape[1:] != (photo.height, photo.width):
        raise ValueError("Segmentation masks do not align with the photo")
    return masks


def retry_center_masks(detector, photo, classes):
    margin_x = round(photo.width / 8)
    margin_y = round(photo.height / 8)
    center = photo.crop((margin_x, margin_y, photo.width - margin_x, photo.height - margin_y))
    masks = predict_masks(detector, center, classes)
    return [
        np.pad(mask, ((margin_y, margin_y), (margin_x, margin_x)))
        for mask in masks
        if not (mask[[0, -1], :].any() or mask[:, [0, -1]].any())
    ]


def segment_photo(raw, *, retry_center=False, include_preview=True):
    global model
    photo, _ = decode_image(raw)
    photo.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
    weights = os.getenv("CAKE_SEGMENTATION_WEIGHTS")
    if not weights or not os.path.isfile(weights):
        fail(503, "Cake segmentation is unavailable. Use manual crop.")
    try:
        from ultralytics import YOLO

        with inference_lock:
            if model is None:
                model = YOLO(weights, task="segment")
            classes = [index for index, name in model.names.items() if name == "cake"]
            if not classes:
                raise ValueError("Segmentation model has no cake class")
            masks = predict_masks(model, photo, classes)
            if retry_center and not len(masks):
                masks = retry_center_masks(model, photo, classes)
        return render_masks(photo, masks, include_preview=include_preview)
    except Exception as exc:
        log.warning("Cake segmentation failed (%s)", type(exc).__name__)
        fail(503, "Cake segmentation is unavailable. Use manual crop.")
