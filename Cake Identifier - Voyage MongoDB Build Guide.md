# Cake Identifier --- Core Engine Build Guide

Updated November 27, 2026 \| Voyage AI + MongoDB edition

## 1. Overview and scope

A shop owner enrolls each cake with 8--10 reference photos. Customers point a camera at a cake and receive its name, description and price per kg. Recognition uses image embeddings, without model training or a locally hosted ML model.

  -----------------------------------------------------------------------------------------------------------------
  Requirement                         Target
  ----------------------------------- -----------------------------------------------------------------------------
  Shops                               One

  Catalogue                           50 cakes initially, growing

  Customers                           No login

  Peak traffic                        50 scans/minute

  Recognition                         95% top-1, 99% top-3 (release targets, not measured results)

  Unknown rejection                   At least 95%

  Backend                             Python + FastAPI

  Scope                               Enrollment, photo recognition, adaptive camera scan, evaluation, deployment
  -----------------------------------------------------------------------------------------------------------------

Ordering, payments, multi-shop support, OCR and full customer UI are outside the core-engine scope. Wrong matches are worse than asking the customer to scan again.

## 2. Architecture

``` text
Owner photos -> FastAPI -> Voyage embeddings -> MongoDB + private S3
                                                |
                                      In-memory NumPy index
                                                |
Camera -> select/crop JPEG -> FastAPI -> Voyage -> similarity search
                                                |
                                      decision / cake details
```

Use one backend process initially. MongoDB is the source of truth; an immutable in-memory snapshot of active reference vectors is rebuilt on startup and after successful catalogue changes. No GPU, ONNX, PyTorch, Redis, queue, FAISS or MongoDB Vector Search is required initially. Voyage is a managed proprietary API, not an open-source self-hosted model.

## 3. Technology stack and setup

  --------------------------------------------------------------------------------------------------------
  Layer                               Choice
  ----------------------------------- --------------------------------------------------------------------
  API                                 FastAPI, Uvicorn, Pydantic

  Embeddings                          Voyage `voyage-multimodal-3.5`, default 1024 dimensions

  HTTP client                         HTTPX AsyncClient, reused for connection pooling

  Database                            MongoDB Atlas, PyMongo Async

  Search                              NumPy float32 normalized vectors

  Images                              Pillow; private S3 for owner originals

  Camera                              Existing mobile app or React Native; native frame processing later

  Deployment                          Docker, small CPU EC2 instance in Mumbai, HTTPS reverse proxy
  --------------------------------------------------------------------------------------------------------

``` bash
python -m venv .venv
source .venv/bin/activate
pip install fastapi 'uvicorn[standard]' pymongo httpx numpy pillow python-multipart python-dotenv boto3 pytest
```

Create an Atlas cluster, a restricted database user and an IP access rule for the backend. Create a Voyage API key in its dashboard. Configure an IAM role for S3. Store secrets server-side only.

``` dotenv
VOYAGE_API_KEY=replace_me
MONGODB_URI=mongodb+srv://...
MONGODB_DB=cake_identifier
ADMIN_API_KEY=replace_me
S3_BUCKET=replace_me
EMBED_MODEL=voyage-multimodal-3.5
IMAGE_SIZE=336
MIN_SCORE=0.60
MIN_GAP=0.05
```

Thresholds are development placeholders; do not release with uncalibrated values. Keep `.env` out of Git. Pin tested dependency versions before deployment.

## 4. Photo capture and preprocessing

Enroll the top, front, 45-degree view, both sides, close-up of toppings, surface texture and optional cut slice. Include typical shop lighting and different physical instances of each cake where possible. Use a guide box so the cake fills most of the image. Preserve color and aspect ratio; avoid stretching, filters and excessive compression. Capture held-out test photos separately.

Start with a 336-pixel longest edge, JPEG quality 85. Benchmark 224, 336 and 448 px for recognition accuracy and cost. Use the same preprocessing for enrollment and query images. Reject corrupt, oversized, dark or blurry inputs; tune quality checks on real devices.

``` python
# app/preprocess.py
from io import BytesIO
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 16_000_000

def prepare(raw: bytes, size: int = 336) -> bytes:
    if len(raw) > 5 * 1024 * 1024:
        raise ValueError('image too large')
    with Image.open(BytesIO(raw)) as source:
        if source.format not in {'JPEG', 'PNG', 'WEBP'}:
            raise ValueError('unsupported image')
        if source.width * source.height > 16_000_000:
            raise ValueError('too many pixels')
        img = ImageOps.exif_transpose(source).convert('RGB')
        if min(img.size) < 160:
            raise ValueError('image too small')
        img.thumbnail((size, size), Image.Resampling.LANCZOS)
        out = BytesIO()
        img.save(out, format='JPEG', quality=85)
        return out.getvalue()
```

Map invalid image exceptions to 400/413. Add blur/exposure validation before inference. Cropping is done by the caller using the camera guide, or by an optional detector later.

## 5. Voyage embedding integration

Use one independent vector per image; do not combine reference angles into one multimodal input. Start with `input_type=document` for enrollment and `query` for recognition; compare against neutral input type during evaluation. Never mix incompatible model versions or preprocessing configurations in one index.

``` python
# app/embedder.py
import base64
import numpy as np
import httpx

MODEL = 'voyage-multimodal-3.5'
DIM = 1024

async def embed(client: httpx.AsyncClient, images: list[bytes], role: str):
    inputs = [{'content': [{'type': 'image_base64',
        'image_base64': 'data:image/jpeg;base64,' +
        base64.b64encode(raw).decode('ascii')}]} for raw in images]
    response = await client.post('/v1/multimodalembeddings', json={
        'model': MODEL, 'inputs': inputs, 'input_type': role
    })
    response.raise_for_status()
    data = sorted(response.json()['data'], key=lambda item: item['index'])
    if [item['index'] for item in data] != list(range(len(images))):
        raise ValueError('unexpected embedding response')
    vectors = np.asarray([item['embedding'] for item in data], dtype=np.float32)
    if vectors.shape != (len(images), DIM) or not np.isfinite(vectors).all():
        raise ValueError('invalid embeddings')
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if np.any(norms == 0):
        raise ValueError('zero embedding')
    return vectors / norms
```

Create the HTTP client in FastAPI lifespan with `base_url='https://api.voyageai.com'`, an Authorization Bearer header and a bounded timeout (e.g. 5 seconds). Close it at shutdown. Batch owner images in one request (8--10 images); customer scans send one selected frame at a time. Apply bounded concurrency, handle 429/5xx with limited jittered retries and respect Retry-After. Return service unavailable rather than not_found on inference failure. Log provider latency and billed pixels, not API keys or base64 payloads.

## 6. MongoDB data model

Keep reference vectors directly in the cake document for simple atomic enrollment and updates at this catalogue size. Separate scan logs from catalogue data.

``` javascript
// cakes
{
  _id: ObjectId(),
  name: "Chocolate Truffle",
  description: "Dark ganache with hazelnut topping",
  price_per_kg_paise: 120000,
  is_active: true,
  model: "voyage-multimodal-3.5",
  embedding_dim: 1024,
  preprocess_version: "336-jpeg85-v1",
  embedding_role: "document",
  images: [
    { image_id: "front-01", angle: "front", s3_key: "cakes/...jpg",
      embedding: [0.012, -0.031] } // abbreviated; actual length 1024
  ],
  created_at: ISODate(), updated_at: ISODate()
}
```

``` javascript
// scan_logs (one document per completed scan)
{
  _id: ObjectId(), session_id: "uuid", frames_processed: 2,
  result: "matched", top_cake_id: ObjectId(),
  top_score: 0.86, second_score: 0.73,
  model: "voyage-multimodal-3.5", latency_ms: 420,
  owner_correct_cake_id: null, created_at: ISODate()
}
```

``` python
from pymongo import AsyncMongoClient
import os
client = AsyncMongoClient(os.environ['MONGODB_URI'])
db = client[os.getenv('MONGODB_DB', 'cake_identifier')]
# Run during initialization:
# await db.scan_logs.create_index('created_at', expireAfterSeconds=2592000)
# await db.scan_logs.create_index('session_id', unique=True)
```

Use integer paise for money, serialize ObjectIds as strings in API responses. Keep owner originals in private S3 for re-embedding. Do not store customer photos by default; opt-in review photos may use a 30-day S3 lifecycle. With 500 × 1024 float32 references, the NumPy matrix is about 2 MB; BSON storage is larger. No vector database index is needed. Close MongoDB client at shutdown.

## 7. Exact search and decision engine

Load active cakes, verify model/configuration and flatten their vectors to a contiguous float32 matrix. Build and swap a complete snapshot under a lock after admin writes; never mutate the live matrix. Cache cake metadata alongside vectors to avoid database reads per frame. If refresh fails after a write, alert and retry; do not report successful enrollment until the index is ready.

``` python
# app/index.py
import numpy as np

class CakeIndex:
    def __init__(self, matrix, cake_ids):
        self.matrix = np.asarray(matrix, dtype=np.float32).reshape(-1, 1024)
        self.cake_ids = tuple(cake_ids)
        if len(self.matrix) != len(self.cake_ids):
            raise ValueError('index mismatch')

    def score(self, query):
        best = {}
        for cid, score in zip(self.cake_ids, self.matrix @ query):
            best[cid] = max(best.get(cid, -1.0), float(score))
        return best


def rank_frames(frame_scores):
    if not frame_scores or not frame_scores[0]:
        return []
    return sorted(((cid, sum(s[cid] for s in frame_scores) / len(frame_scores))
                   for cid in frame_scores[0]), key=lambda x: -x[1])


def decide(ranked, min_score, min_gap):
    if not ranked:
        return False
    score = ranked[0][1]
    gap = score - ranked[1][1] if len(ranked) > 1 else 0
    return score >= min_score and gap >= min_gap
```

All vectors must be normalized before search. First compute the best reference match for each cake per frame, then average per-cake scores across accepted frames. Keep the same index snapshot throughout a scan; restart the scan if the catalogue version changes. Return candidates from distinct cakes. A cosine score is not a probability. Set a stricter threshold for single-frame early stopping; use calibrated thresholds for multi-frame results. Require consistent top candidates across diverse frames for ambiguous matches.

## 8. Live camera recognition with minimal uploads

Do not transmit the whole video. The camera preview is continuous; recognition is event-driven.

**Phase A (simplest implementation):** display a camera guide, take one compressed image after the camera settles, call `/identify`. If ambiguous, prompt the user to change angle and take another. This works without native video processing.

**Phase B (automatic scanner):** inspect a downscaled grayscale preview at 3--5 FPS locally. Reject blur using Laplacian variance, reject extreme exposure, use frame difference or perceptual hash to avoid duplicate views. Crop a selected sharp frame to the guide region, compress it and send only that image. Keep only one upload in flight; discard stale frames. Do not use image differences as proof of a new angle---they are a heuristic. Stop after a reliable result or four accepted images, with a session timeout (e.g. 10 seconds).

``` text
start scan
  while active and accepted_frames < 4 and not expired:
    inspect latest preview at low frequency
    if request_in_flight or blurry or duplicate: continue
    crop and compress latest sharp frame
    send JPEG with session_id and frame_id
    if matched: display cake and stop
    if not_found: show candidates / ask for a new scan and stop
    if need_more: prompt user to move to another angle
```

Use ordinary HTTPS multipart requests with a persistent connection. WebSocket/WebRTC is unnecessary for the MVP. React Native VisionCamera with a native frame processor is a later optimization; do not transfer all raw frames through the JS bridge. If the existing app is Expo Go, native frame processor integrations may require a development build.

Example: 5 seconds at 30 FPS produces 150 frames. Sending 2 selected JPEGs instead of embedding all 150 reduces inference count by 98.7%. Actual network savings relative to compressed video depend on encoding and scene content.

## 9. API specification

  -----------------------------------------------------------------------------------------------------------
  Method                  Path                            Purpose
  ----------------------- ------------------------------- ---------------------------------------------------
  POST                    /identify                       Single image recognition

  POST                    /scans                          Create a short-lived scan session

  POST                    /scans/{id}/frames              Submit one selected JPEG and frame_id

  GET                     /cakes/{id}                     Public cake information

  POST                    /admin/cakes                    Enroll details and 5--10 photos (8--10 preferred)

  POST                    /admin/cakes/{id}/images        Add reference images

  PUT                     /admin/cakes/{id}               Edit details or active status

  DELETE                  /admin/cakes/{id}               Remove from catalogue and schedule S3 cleanup

  GET                     /admin/cakes                    List cakes

  POST                    /admin/scan-logs/{id}/correct   Record owner correction

  GET                     /health                         Liveness
  -----------------------------------------------------------------------------------------------------------

Enrollment: validate all images, upload originals, batch embed, atomically write the complete document and refresh the index. On failure clean up orphaned S3 uploads. Admin routes require a secret header (constant-time comparison). Limit request sizes, upload count and public scan rate.

For scan sessions, use a bounded in-memory dictionary with random unguessable IDs, expiry, a per-session lock and frame_id deduplication. A restart invalidates sessions; clients simply start again. Do not retain raw images. For multiple workers, share session state or use stateless scans and introduce a versioned index refresh mechanism.

``` json
{
  "status": "matched",
  "cake": {"id": "cake_id", "name": "Chocolate Truffle", "price_per_kg_paise": 120000, "description": "Dark ganache"},
  "similarity": 0.86,
  "frames_processed": 2,
  "candidates": [{"cake_id": "cake_id", "score": 0.86}]
}
```

Other statuses: `need_more` (scan still active), `not_found` (terminal, cake null, up to three candidates). Use 400 for invalid image, 413 for size, 422 for poor quality, 401 for admin authentication, 404/410 for missing/expired sessions, 429 for rate limit, 503 for provider failure. Do not count a rejected frame toward the four-image limit; separately cap total attempts.

## 10. Cost and capacity

Voyage pricing documentation lists \$0.60 per billion billed pixels and an initial 150-billion-pixel allowance. Small images have a billing floor of 50,000 pixels; large images are capped at 2 million billed pixels. Check remaining allowance and account rate limits before deployment. At 336 × 336, two images per scan, 30 days and an assumed exchange rate of ₹90/USD:

    Scans/day   Images/month   Paid inference/month
  ----------- -------------- ----------------------
          100          6,000                    ₹37
        1,000         60,000                   ₹366
        5,000        300,000                 ₹1,829
       10,000        600,000                 ₹3,658

The initial allowance covers about 1.33 million square images at this resolution, if unused. It is not a monthly allowance. Actual image dimensions, taxes and exchange rates affect the bill. Backend budget: approximately ₹800--2,000/month as a planning estimate, not a current AWS quote; add storage, IPv4, network and taxes. Atlas free tier may suffice initially, subject to limits and production reliability requirements.

Peak 50 scans/minute × 2 images = 100 image embeddings/minute; provision headroom for four-image scans (200/minute), enrollment and retries. Confirm Voyage request and token limits. Target first result P95 under 500 ms, final scan within 1--3 seconds in good conditions. These are targets, not measured service guarantees.

## 11. Project structure and implementation order

``` text
cake-identifier/
  app/
    main.py          # lifespan, routes, dependencies
    config.py        # environment settings
    db.py            # MongoDB client and repository
    schemas.py       # response models
    preprocess.py    # JPEG normalization and quality checks
    embedder.py      # Voyage client
    index.py         # exact search and decisions
    sessions.py      # scan state and expiry
    storage.py       # S3 originals
  scripts/evaluate.py
  tests/
  Dockerfile
  requirements.txt
  .env.example
```

  ---------------------------------------------------------------------------------------------------------------------------
  Day                                 Work
  ----------------------------------- ---------------------------------------------------------------------------------------
  1                                   Collect reference and held-out images; provision Voyage and Atlas; test embedding API

  2                                   Build NumPy search and evaluate resolution/input-role choices

  3                                   Implement MongoDB enrollment, S3, index refresh and /identify

  4                                   Add camera capture and scan sessions, early stopping and frame deduplication

  5                                   Deploy Docker, rate limits, logs and security

  6--7                                Real-world tests, threshold tuning and load tests
  ---------------------------------------------------------------------------------------------------------------------------

A 5--7 working day MVP is an estimate assuming images and existing camera integration are available. Automatic native frame selection can be shipped after the first photo-based version. The snippets are core building blocks, not a complete runnable repository.

## 12. Evaluation and release gates

Use 3--5 independent customer-style photos per cake (150--250 initially), plus at least 20--30 unknown examples; expand unknown tests before relying on rejection estimates. Include separate physical cakes, different lighting, close-ups, confusing variants and unrelated objects. Keep calibration and final test sets separate by cake instance/photo session. Never put test photos or their augmentations into the index.

Measure top-1 ≥95%, top-3 ≥99%, unknown rejection ≥95%, wrong-match rate, known-cake rejection/coverage and P50/P95 end-to-end latency. Report sample counts and confidence intervals; the targets may require a larger test set. Tune score/margin thresholds on the calibration set and then run the untouched test set. Evaluate single versus multi-frame scans, 224/336/448 resolution and neutral versus query/document embeddings. Maintain a regression suite after catalogue or model changes.

If accuracy is poor: improve reference diversity and crop, add examples of confusing cakes, test higher resolution, then compare DINOv2/DINOv3 on identical splits. No visual model can reliably distinguish flavors that look identical externally; ask for human confirmation or show alternatives.

## 13. Deployment, monitoring and security

Start with one 1--2 vCPU, 1--2 GB CPU instance in Mumbai; benchmark before selecting the final size. No local inference model or GPU is needed. Run one Uvicorn worker for the in-memory index/session design.

``` dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
RUN useradd --create-home appuser
USER appuser
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
```

``` bash
docker build -t cake-engine .
docker run -d --name cake-engine --restart unless-stopped --env-file .env -p 127.0.0.1:8000:8000 cake-engine
```

Place Nginx with TLS in front; expose only HTTPS and restricted SSH. Set reverse proxy body limits and rate limits, restricted Atlas network access and minimum IAM permissions. Use backend-only secrets, request timeouts, bounded inference concurrency and budget alerts. Disclose third-party image processing to users and check Voyage retention terms before release. Do not send unrelated camera scenes or personal images. Monitor provider errors, rate limits, billed pixels, P95 latency, wrong matches and unknown rate. Keep MongoDB backups and private S3 originals, and test restoration.

## 14. Official references

-   [Voyage API key and installation](https://docs.voyageai.com/docs/api-key-and-installation)
-   [Voyage multimodal models](https://docs.voyageai.com/docs/multimodal-embeddings)
-   [Voyage REST API](https://docs.voyageai.com/reference/multimodal-embeddings-api)
-   [Voyage pricing](https://docs.voyageai.com/docs/pricing)
-   [MongoDB Python driver](https://www.mongodb.com/docs/languages/python/pymongo-driver/current/)

Provider details checked November 27, 2026. Implementation snippets have not been executed against live Voyage or MongoDB credentials; validate integration, accuracy, rate limits and latency before production.
