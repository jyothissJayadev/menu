import os
import re
from contextlib import closing
from pathlib import Path
from uuid import uuid4

import boto3
import cloudinary
import cloudinary.uploader
from botocore.config import Config

from ..common import log
from ..config import BACKEND

UPLOADS = BACKEND / "uploads"


def r2_storage(*, reference=False):
    access, secret, endpoint, bucket = (
        os.getenv(key) for key in ("R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_ENDPOINT", "R2_BUCKET_NAME")
    )
    if reference:
        bucket = os.getenv("R2_REFERENCE_BUCKET_NAME") or bucket
    if not all((access, secret, endpoint, bucket)):
        return None
    client = boto3.client(
        "s3", endpoint_url=endpoint, region_name="auto",
        aws_access_key_id=access, aws_secret_access_key=secret,
        config=Config(signature_version="s3v4", connect_timeout=4, read_timeout=10, retries={"total_max_attempts": 1}),
    )
    return client, bucket


def store_reference_image(storage, raw, mimetype, *, prefix):
    client, bucket = storage
    key = f"{prefix}/{uuid4().hex}.{mimetype.split('/')[1]}"
    client.put_object(Bucket=bucket, Key=key, Body=raw, ContentType=mimetype)
    return key


def delete_reference_image(bucket, key):
    storage = r2_storage(reference=True)
    if storage:
        with closing(storage[0]) as client:
            client.delete_object(Bucket=bucket, Key=key)


def upload_image(image, folder):
    raw, original, mimetype = image
    filename = Path(original)
    stem = re.sub(r"[^a-zA-Z0-9_-]", "_", filename.stem)
    suffix = re.sub(r"[^.a-zA-Z0-9]", "_", filename.suffix) or ".jpg"
    unique = uuid4().hex
    try:
        if storage := r2_storage():
            client, bucket = storage
            key = f"{folder}/{unique}-{stem}{suffix}"
            with closing(client):
                client.put_object(Bucket=bucket, Key=key, Body=raw, ContentType=mimetype)
            endpoint = client.meta.endpoint_url
            base = os.getenv("R2_PUBLIC_BASE_URL") or f"{endpoint}/{bucket}"
            return f"{base.rstrip('/')}/{key}", "cloudflare_r2"
    except Exception:
        log.warning("R2 upload failed, trying the next provider")

    cloud_name, api_key, api_secret = (
        os.getenv(key) for key in ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET")
    )
    cloud_url = os.getenv("CLOUDINARY_URL")
    if cloud_url or all((cloud_name, api_key, api_secret)):
        try:
            if cloud_url:
                from urllib.parse import unquote, urlsplit

                parsed = urlsplit(cloud_url)
                cloud_name = parsed.hostname
                api_key = unquote(parsed.username or "")
                api_secret = unquote(parsed.password or "")
            cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)
            result = cloudinary.uploader.upload(
                raw, folder=folder, public_id=f"{stem}_{unique}", resource_type="image", timeout=12,
            )
            return result.get("secure_url") or result["url"], "cloudinary"
        except Exception:
            log.warning("Cloudinary upload failed, storing the image locally")

    UPLOADS.mkdir(exist_ok=True)
    stored_name = f"{unique}-{stem}{suffix}"
    (UPLOADS / stored_name).write_bytes(raw)
    base = os.getenv("UPLOAD_PUBLIC_BASE_URL", "")
    return f"{base.rstrip('/')}/uploads/{stored_name}", "local"
