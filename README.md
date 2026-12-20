"# menu" 
hi

## FastAPI backend

From the repository root, run:

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m app.main
```

The Python code lives in `backend/app/`:

| Directory | Responsibility |
| --- | --- |
| `routes/` | API paths, HTTP methods, and route-level authorization |
| `controllers/` | Request handling and JSON responses |
| `models/` | MongoDB setup, indexes, and data helpers |
| `middleware/` | Authentication, body parsing and limits, and HTTP error handling |
| `services/` | JWT handling and image storage providers |

The service loads `backend/.env` and then the repository `.env`, with exported
variables taking precedence. Point `MONGO_URI` at Lavino's database, and set
`JWT_SECRET` to a random value of at least 32 bytes. The API listens on `PORT`
(default 4000) and uses the existing R2 and Cloudinary settings. Local-file uploads use relative `/uploads/` URLs by default. Route `/uploads`
to FastAPI in the web reverse proxy, or set `UPLOAD_PUBLIC_BASE_URL` to a
reachable media origin.

### Staff sign-in

On first startup the backend converts the shared Lavino login into the initial
admin and expires shared sessions. The old password still works. Before exposing
the API, stop the previous server and rotate that password from `backend/`
using the existing phone number. The same command provisions a new installation.

```bash
.venv/bin/python -m app.provision_staff --phone 9876543210
```

Use a private password. The command reads LAVINO_STAFF_PASSWORD if set,
otherwise it prompts. Set LAVINO_STAFF_NAME for the admin's full name.
Rerunning updates only the initial admin and expires that user's sessions.

Sign in via `POST /api/auth/login` with phone and password. Use the returned
bearer token for staff routes. Refresh tokens last 90 days. All roles can read
`GET /api/users/me` and `GET /api/users` and access existing staff features.
Only admins can `POST /api/users`. Example JSON follows.

```json
{"name":"Example Chef","phone":"9876543211","password":"replace-this","role":"chef","photo":null}
```

Roles are admin, chef and manager. Use 7–15 digits with an optional leading +
and sign in with the same format. New passwords require at least 8 characters
and at most 72 UTF-8 bytes. For an optional photo, upload an image via
`POST /api/upload` and pass its returned URL as photo. Profiles include
lastLogin in UTC or null before first login. Permissions live in
`backend/app/models/staff.py`. Set STAFF_TEST_PORT to a local test MongoDB
port to include staff integration tests in unittest discovery.

### Android staff APK

The production API base URL is `https://backendlav.atomics.design/api`.
Expo embeds the URL in the app at build time. The `staff-apk` profile in
`menuApp/eas.json` sets the production URL, while `menuApp/.env` can keep
a local URL for development.

Run from `menuApp/`:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --platform android --profile staff-apk
```

Use `init` the first time to link this app to the correct Expo account
and EAS project. If EAS asks about signing a new app, let it create and
manage the Android keystore. Once the build succeeds, open the EAS build
link on the Android phone, download the APK, and open it to install.
Android may prompt you to allow app installs from the browser used to
download it. For a later update, increase `expo.android.versionCode` in
`menuApp/app.json`, keep the package ID and EAS signing key, and run the
same build command. Open the new APK and choose **Update** to install it
over the existing app.

### Client endpoints

The web menu browses `GET /api/menu`, places orders at `POST /api/orders`, and
tracks them at `GET /api/orders/{orderId}`. The staff app signs in at
`POST /api/auth/login` and uses a bearer token to list orders, update order
status, change the menu, and upload images. The staff app saves Open/Paused
state in MongoDB. Pausing blocks customer checkout while the staff app can
still enter orders manually. Deploy both updated clients with
the backend because the old company-scoped URLs have been removed.

Existing menu and order records from a single Lavino database can be reused.
The API rejects a database containing records for multiple legacy tenants.
For shared databases, copy only Lavino's catalogue, addons, and orders to a
dedicated database before starting the service. The app leaves the legacy
MongoDB collections and data in place.

### Orders and kitchen stock

Start the updated backend before using the updated clients. On startup it
imports existing orders into kitchen batches once. Legacy completed and
served orders become Ready, preparing becomes Cooking, and delivered orders
remain Delivered. The import is recorded separately from staff activity.
The old Kitchen screen's sample quantities are excluded.

**Orders** shows all unfulfilled orders by creation date, newest first. Use **View in Kitchen** for preparation and **Slide
to Deliver** once the entire order is ready. Direct Take sells available
stock immediately. Managers and admins can reverse a delivery or confirm a
physical walk-in return from order history.

**Kitchen → Baking** lists orders and display requests by completion deadline
in India time. Scheduled orders default to a 30-minute buffer. Adjust it in
the staff order form or set a batch deadline with **+ Request → Customer
Order**. Choose a quantity and slide to start, then slide to complete.
Use **+ Request → Display Stock** for unreserved cakes.

**Live** separates reserved and available chiller stock. Only available
quantities are offered for sale. Matching cakes are reserved automatically
unless the order has cake writing or notes. Staff can explicitly opt in to
using stock for a custom booking. Shortages create linked baking requests.

**History** groups completions by production date. Open a cake to inspect
its activity. Revert a start from Baking or a completion from Live. Record
expired or damaged quantities from available stock. Corrections require a
reason and go to `PATCH /api/kitchen/{id}/corrections`. Ship the backend and
staff app together because older Orders sliders cannot advance production.

The staff app polls authenticated `GET /api/kitchen?since=<revision>`.
The backend stores orders, kitchen batches and a recoverable pending commit
in the `orders`, `kitchen` and `production` collections. Back up and restore
these together. Clients submit a stable request ID for retries and send the
batch revision with each quantity change.

Run the workflow and concurrency tests against a local test MongoDB instance
from `backend/` with
`STAFF_TEST_PORT=27017 .venv/bin/python -m unittest discover -s tests`.
The tests use temporary databases. Run `node --test menuApp/tests/*.mjs` from the repository root for the board and date tests.

### Local demo

From `backend/`, seed an empty, separate database:

```bash
.venv/bin/python -m app.seed --database menu-demo
```

Point `MONGO_URI` at that database and run the staff provisioning command
against it to test the staff app. Check the API with
`curl -f http://localhost:4000/api/health`.

### Cake image embeddings

Both enrollment endpoints require the staff bearer token from
`POST /api/auth/login`.

In the staff app, open **Cake Menu → Cake recognition** to create a
profile or reopen an existing one. Use **Choose photos** to select multiple
references and choose **Mask and upload**. A photo with one detected cake
is masked before saving. If no cake or several cakes are detected, use
**Review photo** to select the correct mask or crop it manually. When
staff upload a device photo for a menu item, the upload also prepares its
recognition mask. The linked recognition setup shows the prepared masks
after the menu entry is saved. For a new profile, confirm the price per kg
and choose **Create profile and save photos**.
The app uses
`GET /api/admin/cakes` to load profiles and reference photo counts.

1. In Thunder Client, send `POST http://localhost:4000/api/admin/cakes`
   with **Body → JSON**. A price of ₹1,200 per kg is 120,000 paise.

   ```json
   {
     "name": "Chocolate Truffle",
     "description": "Chocolate sponge with dark ganache",
     "price_per_kg_paise": 120000
   }
   ```

   Copy the `id` from the HTTP 201 response.

2. Send `POST http://localhost:4000/api/admin/cakes/{id}/images` with that
   ID in the URL. Use **Body → Form** with an `image` file, or
   **Body → JSON** with a raw Base64-encoded JPEG.

   ```json
   {
     "imageBase64": "PASTE_BASE64_ENCODED_JPEG_HERE"
   }
   ```

   Uploads automatically mask a single detected cake before saving. Use
   `?prepared=true` when submitting a mask or crop already reviewed by staff.
   Each upload adds one reference to the cake, up to 10. HTTP 201 returns
   `cake_id`, `image_id`, `object_key`, and `embedding_dim`. Repeating an
   upload with identical file bytes returns the existing reference with
   HTTP 200. The prepared reference lives in R2 and MongoDB stores the embedding
   inside the cake document.

#### Standalone embedding test

Stage 1 exposes `POST /api/embeddings/image`. Send one JPEG, PNG, or WebP
as multipart field `image` with a staff access token from
`POST /api/auth/login`. The image must be at most 5 MiB and 16 million
pixels, with both sides at least 160 pixels.

The backend reads `VOYAGE_API_KEY` (or `VOYAGE_API`) and the existing
`R2_*` credentials. It sends a JPEG with a longest edge of at most 336
pixels to Voyage as a `document`, then saves the original under
`cake-identifier/stage-1/` in R2. For private originals, configure
`R2_REFERENCE_BUCKET_NAME` with a private bucket accessible to the same
credentials. Otherwise the endpoint uses `R2_BUCKET_NAME` and inherits
that bucket's access settings.

```bash
curl --fail-with-body -sS http://localhost:4000/api/embeddings/image \
  -H "Authorization: Bearer ${STAFF_ACCESS_TOKEN}" \
  -F 'image=@cake.jpg;type=image/jpeg' \
  | jq 'del(.embedding)'
```

HTTP 201 returns the R2 object key, a normalized 1,024-value embedding,
and the model, input role, and preprocessing metadata. The standalone
test returns the vector to the caller.

### Staff photo segmentation and reference replacement

Install the optional backend dependencies with
`pip install -r backend/requirements-segmentation.txt`. Set
`CAKE_SEGMENTATION_WEIGHTS` to the absolute path to local
`yolo11n-seg.pt` weights and restart the backend. The staff app uploads the
photo to the backend for segmentation. Only the crop selected for search or
enrollment goes to Voyage.

In **Cake recognition**, choose **Find a cake from a photo** for a search, or open a cake
profile and use **Add a masked reference** or **Replace photo**. Choose a
photo, tap **Find cake outlines**, then tap a numbered cake on the photo to
review its mask. **Manual crop** is also available. A replacement keeps the
same reference slot and becomes active after the new image and embedding
are saved. Repeat **Replace photo** for each reference you want to reupload.

### Single-photo cake search

Send one photo to `POST /api/identify` with a staff bearer token.
In Thunder Client use **Body → Form** with an `image` file (JPEG, PNG,
or WebP), or **Body → JSON** with a raw Base64-encoded JPEG in
`imageBase64`. The same photo limits apply as for enrollment.

```bash
curl --fail-with-body -sS http://localhost:4000/api/identify \
  -H "Authorization: Bearer ${STAFF_ACCESS_TOKEN}" \
  -F 'image=@search-photo.jpg'
```

A successful search returns HTTP 200 with `status` (`matched` or
`not_found`), `cake`, `similarity`, `frames_processed`, and up to three
distinct `candidates`. The matched cake includes its ID, name, description,
and price per kg in paise. An empty catalogue returns zero processed
frames and skips the Voyage request. Upload validation failures return
HTTP 400, 413, or 415. Provider or catalogue failures return HTTP 503.

Search loads compatible active cake references from MongoDB on each
request so newly enrolled photos can be searched immediately. It generates
a Voyage `query` embedding, computes cosine similarity with NumPy, and
scores each cake using its best reference photo. With multiple cakes,
the leading score must be at least 0.60 and ahead of the runner-up by
at least 0.05. With one searchable cake, the minimum is 0.75. These are
development thresholds and require calibration with real cakes and
unknown photos. A cosine similarity score is not a probability.

Query photos and query vectors are not persisted. Search is currently
available for staff validation through the API or in MenuApp under
**Cake Menu → Cake recognition → Find a cake from a photo**. Staff can
adjust and preview the crop on the device, then submit one image for
search.

On the customer web menu, open the top-bar scanner to start the live camera.
The browser samples the preview locally and uploads a JPEG after the view
settles or changes substantially. Outlines appear over the video. Choose a
numbered marker to identify another cake in the frame. Closing the scanner
stops the camera. Camera access requires HTTPS or localhost and permission
from the browser.

The scanner sends frames to `POST /api/menu/identify/live` for outlines
and the first match. When that route is unavailable on an older backend, it
uses `POST /api/menu/identify/segment` for outlines and
`POST /api/menu/identify` for matching. These public endpoints share a
limit of 60 requests per minute and four concurrent requests per backend
process, returning HTTP 429 when busy.

Run the search tests from `backend/` with
`.venv/bin/python -m unittest discover -s tests -v`.
