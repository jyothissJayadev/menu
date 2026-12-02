from fastapi import HTTPException

from ..common import log, response


class BackendHeaders:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        async def with_headers(message):
            if message["type"] == "http.response.start":
                message["headers"] += [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"SAMEORIGIN"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"cross-origin-resource-policy", b"same-origin"),
                    (b"content-security-policy", b"default-src 'self'; object-src 'none'; frame-ancestors 'self'"),
                ]
            await send(message)

        await self.app(scope, receive, with_headers)


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope["headers"])
        content_type = headers.get(b"content-type", b"").lower()
        limit = 11 * 1024 * 1024 if content_type.startswith(b"multipart/form-data") else 10 * 1024 * 1024
        length = headers.get(b"content-length", b"")
        if length.isdigit() and int(length) > limit:
            await response({"error": "Request body too large"}, 413)(scope, receive, send)
            return

        total = 0

        async def limited_receive():
            nonlocal total
            message = await receive()
            total += len(message.get("body", b""))
            if total > limit:
                raise HTTPException(413, "Request body too large")
            return message

        await self.app(scope, limited_receive, send)


async def http_error(request, exc):
    return response({"error": exc.detail}, exc.status_code)


async def server_error(request, exc):
    log.error("Request failed: %s %s", request.method, request.url.path, exc_info=exc)
    return response({"error": "Server error"}, 500)
