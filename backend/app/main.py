import os
import asyncio
from io import BytesIO
from contextlib import asynccontextmanager

import httpx
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pymongo.errors import PyMongoError
from starlette.exceptions import HTTPException as StarletteHTTPException

from .common import log
from .middleware.http import BackendHeaders, BodyLimit, http_error, server_error
from .models.database import database, ensure_indexes, new_client, verify_single_shop
from .models.staff import initialize_staff
from .routes import auth, health, kitchen, menu, orders, shop, uploads, users
from .services.security import secret
from .services.production import import_orders, release_orphaned_reservations
from .services.storage import UPLOADS


def warm_detector():
    try:
        from PIL import Image
        from .services.cake_segmentation import segment_photo

        frame = BytesIO()
        Image.new("RGB", (640, 480)).save(frame, "JPEG")
        segment_photo(frame.getvalue(), include_preview=False)
    except Exception:
        log.exception("Cake detector warmup failed")


@asynccontextmanager
async def lifespan(app):
    secret()
    UPLOADS.mkdir(exist_ok=True)
    client = new_client()
    try:
        app.state.db = database(client)
        try:
            client.admin.command("ping")
            # Startup is serialized before the service handles writes.
            verify_single_shop(app.state.db)
            ensure_indexes(app.state.db)
            import_orders(app.state.db)
            release_orphaned_reservations(app.state.db)
            initialize_staff(app.state.db)
        except PyMongoError:
            log.exception("Could not initialize MongoDB")
            raise
        async with httpx.AsyncClient(
            base_url="https://api.voyageai.com",
            timeout=5.0,
            limits=httpx.Limits(max_connections=4, max_keepalive_connections=4),
        ) as voyage:
            app.state.voyage = voyage
            warmup = None
            if os.path.isfile(os.getenv("CAKE_SEGMENTATION_WEIGHTS", "")):
                warmup = asyncio.create_task(asyncio.to_thread(warm_detector))
            try:
                yield
            finally:
                if warmup:
                    await warmup
    finally:
        client.close()


app = FastAPI(title="Menu Backend", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(BodyLimit)
app.add_middleware(BackendHeaders)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


app.add_exception_handler(StarletteHTTPException, http_error)
app.add_exception_handler(Exception, server_error)

for module in (health, auth, kitchen, menu, orders, shop, uploads, users):
    app.include_router(module.router)

app.mount("/uploads", StaticFiles(directory=UPLOADS, check_dir=False), name="uploads")


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "4000")))
