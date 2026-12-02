# Cake recognition: lightweight instance segmentation and live video processing

## 1. Objective

Identify multiple cakes in a live mobile camera preview while sending only isolated cake images to Voyage AI. Remove neighboring cakes, plates and background as far as possible without losing toppings, texture or shape. Avoid transmitting full video and repeatedly embedding the same cake.

Initial scope: one shop, 50 cake varieties, 8–10 reference images per variety, FastAPI, MongoDB Atlas and Voyage Multimodal 3.5. Recognition accuracy of 95% is a target, not a verified result.

## 2. Recommended architecture

```mermaid
flowchart TD
 A[Mobile camera: 30 FPS] --> B[Sample latest frame: 3–5 FPS]
 B --> C[YOLO11n-seg: cake instances]
 C --> D[ByteTrack: persistent track IDs]
 D --> E[Quality gate and recognition state]
 E --> F[Apply individual mask and tight crop]
 F --> G[Aspect-preserving resize and JPEG]
 G --> H[FastAPI: batch independent crops]
 H --> I[Voyage multimodal embeddings]
 I --> J[NumPy cosine similarity]
 K[(MongoDB reference embeddings)] --> J
 J --> L[Multi-view decision]
 L --> M[Mobile labels by track ID]
```

| Component | Starting choice |
|---|---|
| Camera | React Native VisionCamera, native frame processor |
| Segmentation | YOLO11n-seg |
| Runtime | ONNX Runtime Mobile or compatible native accelerator |
| Tracking | ByteTrack |
| Mask operations | OpenCV / native array operations |
| Backend | FastAPI, async HTTP client |
| Embedding | voyage-multimodal-3.5, 1024 dimensions |
| Database | MongoDB Atlas |
| Search | Exact normalized NumPy matrix multiplication |
| Reference storage | Private S3 or Cloudinary |
| Transport | Persistent HTTPS, multipart JPEG batches |

No dedicated GPU server is required if mobile segmentation performs adequately. Use a native development build rather than assuming Expo Go supports custom frame processors.

## 3. Model selection

| Model | Role | Tradeoff |
|---|---|---|
| YOLO11n-seg | Detection and instance masks in one pass | Recommended lightweight baseline |
| YOLO11s-seg | Alternative segmentation | More computation; benchmark mask quality |
| MobileSAM | Optional prompted mask refinement | Additional inference and integration |
| SAM 2 | Video segmentation | Heavier; avoid for MVP |
| GrabCut | Optional classical refinement | Variable quality and runtime |
| ByteTrack | Associate detections across frames | Low computational overhead |

The pretrained COCO model includes cake (zero-based class 55). Verify class mapping using model.names. Pretrained masks may fail on glass reflections, adjacent cakes and unusual designs. Review Ultralytics AGPL/enterprise licensing before commercial distribution.

## 4. Local segmentation and masking

Instance segmentation returns a bounding box, confidence and separate pixel mask for every detected cake. Unlike semantic segmentation, it distinguishes individual objects of the same category. Use each mask independently, not the union of all cake masks.

1. Sample a camera frame and run segmentation at 640-pixel input initially.
2. Map masks back to original frame coordinates, accounting for rotation, scaling and letterboxing.
3. Associate detections with tracking IDs.
4. Select sharp, sufficiently large and visible instances.
5. Crop tightly around the mask; preserve the cake's original pixels.
6. Replace pixels outside the selected mask with neutral gray (RGB 128,128,128).
7. Reject masks with substantial overlap or suspected missing toppings; do not blindly subtract neighboring masks where ownership is ambiguous.
8. Resize with preserved aspect ratio and square padding to 336×336; JPEG quality 85.

A mask cannot recover portions hidden behind another cake. Request another view rather than inventing missing details. Gray is a starting choice, not a proven optimal background. Compare masked and unmasked crops on real data.

### Python reference implementation

Install development dependencies: `pip install ultralytics opencv-python numpy pillow`.

```python
import cv2
import numpy as np
from ultralytics import YOLO

model = YOLO('yolo11n-seg.pt')

def isolate(frame, mask):
    mask = (mask > 0.5).astype(np.uint8)
    x, y, w, h = cv2.boundingRect(mask)
    if not w or not h:
        return None
    roi = frame[y:y+h, x:x+w]
    keep = mask[y:y+h, x:x+w].astype(bool)
    crop = np.full_like(roi, 128)
    crop[keep] = roi[keep]
    return crop

def prepare_image(crop, size=336):
    h, w = crop.shape[:2]
    scale = size / max(h, w)
    nw, nh = max(1, round(w*scale)), max(1, round(h*scale))
    interpolation = cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR
    resized = cv2.resize(crop, (nw, nh), interpolation=interpolation)
    canvas = np.full((size, size, 3), 128, dtype=np.uint8)
    x, y = (size-nw)//2, (size-nh)//2
    canvas[y:y+nh, x:x+nw] = resized
    ok, data = cv2.imencode('.jpg', canvas, [cv2.IMWRITE_JPEG_QUALITY, 85])
    if not ok:
        raise ValueError('JPEG encoding failed')
    return data.tobytes()

def extract_cakes(frame):
    result = model.track(frame, persist=True, tracker='bytetrack.yaml',
                         classes=[55], imgsz=640, conf=0.4,
                         retina_masks=True, verbose=False)[0]
    if result.masks is None or result.boxes.id is None:
        return []
    output = []
    for box, mask in zip(result.boxes, result.masks.data):
        mask = mask.cpu().numpy()
        # retina_masks should align masks with the original frame.
        if mask.shape != frame.shape[:2]:
            raise ValueError('Unexpected mask coordinates; check preprocessing')
        crop = isolate(frame, mask)
        if crop is not None:
            output.append({'track_id': int(box.id.item()),
                           'confidence': float(box.conf.item()),
                           'jpeg': prepare_image(crop)})
    return output
```

This is a desktop prototype, not production mobile code. Run quality and track-state checks before isolation/encoding in production. Keep tracker state separate per video session; never share one persistent tracker across unrelated streams.

## 5. Efficient video processing

| Operation | Frequency |
|---|---|
| Camera preview | 30 FPS |
| Segmentation | 3–5 FPS initially; reduce on slower phones |
| Tracking | Each detection update; optional optical flow between updates |
| Masking and JPEG | Only selected recognition frames |
| Voyage | 1–3 distinct views per cake, when necessary |

Use a latest-frame buffer of size one. If segmentation is busy, discard older frames rather than queueing them. Keep preview rendering independent of inference. Avoid copying full frames through the JavaScript bridge; use native frame processing and send only selected crops and coordinates.

For each track maintain: session ID, track ID, generation, bounding box, last seen time, best crop quality, request status, view count, accumulated candidate scores and recognized cake ID.

State machine: NEW → QUALITY_READY → IN_FLIGHT → MATCHED or NEED_MORE_VIEW → UNKNOWN. Expire lost tracks and invalidate stale responses using session ID and track generation. If tracking switches objects or becomes unreliable, clear the cached recognition. ByteTrack IDs are not permanent cake identities.

Send the first acceptable crop immediately. If uncertain, request another sharp view with meaningful angle change. Do not repeatedly send near-identical crops. Stop after a reliable match or three views (configurable). Use a short batch window for simultaneously visible cakes, but avoid delaying the first result unnecessarily.

## 6. Quality gate

Starting heuristics, to be tuned using real footage:

- Detection confidence: at least 0.4 for candidate detection; use stricter acceptance if needed.
- Original crop resolution: aim for at least 160 pixels on the shorter side; resizing cannot recover detail.
- Sharpness: variance of Laplacian on cake interior, not the artificial mask boundary.
- Exposure: reject strongly underexposed, overexposed or glare-obscured cakes.
- Visibility: reject masks touching the frame boundary when the cake appears cut off.
- Occlusion: reject ambiguous overlap or incomplete masks; ask for a different angle.
- Duplicate filtering: perceptual hash or SSIM on normalized crops; use only within the same track.
- Mask quality: check foreground area and obvious fragmentation; avoid aggressive erosion that removes decorations.

No single fixed threshold guarantees a clean mask. Measure rejection rates and mask quality before selecting thresholds.

## 7. Voyage integration and API design

The mobile app sends independent JPEG crops, never full camera frames. The backend holds the Voyage API key. Each crop must be a separate multimodal input, not several cakes combined into one embedding.

```python
import asyncio
import io
import numpy as np
from PIL import Image
import voyageai

client = voyageai.Client()  # VOYAGE_API_KEY environment variable
MODEL = 'voyage-multimodal-3.5'

def embed_batch(jpegs):
    images = [Image.open(io.BytesIO(b)).convert('RGB') for b in jpegs]
    response = client.multimodal_embed(
        inputs=[[image] for image in images], model=MODEL,
        input_type=None, output_dimension=1024)
    vectors = np.asarray(response.embeddings, dtype=np.float32)
    return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)

async def embed_async(jpegs):
    return await asyncio.to_thread(embed_batch, jpegs)
```

Use the same input type, model, dimension and preprocessing for enrollment and recognition. Verify SDK signature against the installed version and official docs: https://docs.voyageai.com/docs/multimodal-embeddings . This example has not been tested with live credentials. Bound concurrency, request size and timeout; retry transient failures with backoff and respect provider rate limits.

Suggested endpoints:

| Endpoint | Purpose |
|---|---|
| POST /admin/cakes | Enroll cake metadata and reference crops |
| POST /admin/cakes/{id}/images | Add reference angles |
| POST /scan/batch | Multipart JPEGs plus JSON metadata mapping each file to track ID |
| GET /cakes/{id} | Retrieve name, description and price |
| GET /health | Health check |

Return one result per input with session ID, track ID, generation, status, cake ID, similarity and runner-up margin. Authenticate admin routes, rate-limit public scans, validate actual JPEG content and avoid storing customer images by default.

## 8. MongoDB and similarity search

Collections:

- `cakes`: ID, name, description, price_per_kg, active flag.
- `cake_embeddings`: cake_id, reference image URI, angle, embedding, model version, preprocessing version, dimension.
- `scan_sessions`: optional short-lived metrics and recognition results; use TTL retention.

At 50 cakes × 10 references × 1024 float32 values, the raw in-memory matrix is about 2 MB. MongoDB BSON storage is larger. Load active normalized vectors into NumPy at startup, refresh atomically when references change, and ensure all workers refresh. Do not mix embeddings from different models or incompatible preprocessing versions.

```python
def search(query, matrix, cake_ids):
    scores = matrix @ query
    best = {}
    for cid, score in zip(cake_ids, scores):
        best[cid] = max(best.get(cid, -1.0), float(score))
    return sorted(best.items(), key=lambda x: x[1], reverse=True)
```

For multiple views, calculate per-cake scores independently, then combine them using a quality-weighted mean. Require adequate top score, margin over runner-up and consistent winners before returning a match. Tune thresholds on held-out data; cosine similarity is not a probability. Return unknown when evidence is insufficient. No separate vector database is needed initially.

## 9. Enrollment and accuracy

Use the same segmentation, background, padding and embedding pipeline for owner and customer images. Collect 8–10 real reference views per cake: top, front, 45-degree, both sides, topping details and real shop lighting. Keep test images independent from enrollment; do not rely on generated images as the primary ground truth.

Benchmark raw bounding-box crops versus gray-masked crops at 224, 336 and 448 pixels. Measure mask IoU, missed cakes, merged instances, tracking ID switches, top-1/top-3 recognition, wrong-match rate, unknown rejection and end-to-end P50/P95 latency. Test single and multiple views, reflections, occlusions and visually similar cakes.

If masks are unreliable, annotate approximately 200–500 representative bakery images as an initial fine-tuning dataset, using one class (`cake`) and separate instance polygons. Split by capture session to prevent leakage. Train only segmentation; new cake varieties generally require new reference embeddings, not detector retraining.

## 10. Performance and cost

Illustrative latency budget for one selected crop (not measured):

| Stage | Target |
|---|---:|
| Segmentation | 60 ms |
| Tracking | 5 ms |
| Masking/crop | 5 ms |
| JPEG encoding | 10 ms |
| Network | 100 ms |
| Voyage | 300 ms |
| Search | 2 ms |
| Total | 482 ms |

Actual latency includes sampling wait, batch wait, device load and network variability. Benchmark on low-end Android devices; 60 ms segmentation is not guaranteed. If slow, test 320/416 input, lower sampling frequency or hardware acceleration before quantization. Validate mask quality after every optimization.

For 8 cakes visible over 20 seconds at 30 FPS, embedding every instance every frame would require 4,800 embeddings. Two selected views per cake require only 16, a 99.67% reduction under stable tracking. Local segmentation computation is additional.

Illustrative Voyage rate from earlier discussion: $0.60 per billion pixels, assumed exchange rate ₹90/USD. Verify current pricing before launch: https://www.voyageai.com/pricing .

Monthly cost = customers/day × cakes/customer × views/cake × 30 × width × height × 0.60 / 1e9 USD.

Example: 100 customers/day × 10 cakes × 2 views × 30 = 60,000 embeddings. At 336×336 this is approximately $4.06 or ₹366/month before free allowances, taxes and backend costs. Batching reduces request overhead, not necessarily billed pixels.

## 11. Deployment roadmap

1. Prototype segmentation on recorded real bakery videos using Python/OpenCV.
2. Evaluate masks and compare masked versus unmasked Voyage recognition.
3. Export model to ONNX (`yolo export model=yolo11n-seg.pt format=onnx imgsz=640`); verify exported outputs and mask postprocessing against Python baseline.
4. Integrate native mobile inference, tracking, latest-frame scheduling and crop quality gates.
5. Implement FastAPI batch endpoint, MongoDB enrollment and in-memory search.
6. Add multi-view scoring, stale-response handling, rate limits and monitoring.
7. Test device thermal load, battery, bandwidth, latency and accuracy before release.

Production monitoring: detection rate, mask rejection, track switches, images per scan, API errors, embedding latency, wrong matches and unknown rate. Log metrics without retaining customer images unless explicitly authorized.

## 12. Final recommendation and limitations

Start with YOLO11n-seg + ByteTrack on the phone, 3–5 segmentation FPS, neutral-gray isolated 336×336 JPEG crops, Voyage Multimodal 3.5, FastAPI, MongoDB and exact NumPy search. Optimize only after measuring real footage. The goal is to segment locally, track persistently, and embed selectively.

Perfect recognition cannot be guaranteed: visually indistinguishable cakes, hidden decorations, poor masks and reflections may require a different view or manual selection. All latency and cost figures are estimates; code is illustrative and not tested against a live Voyage account or mobile runtime. Commercial model licensing and provider pricing must be confirmed before production.
