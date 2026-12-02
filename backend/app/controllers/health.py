from fastapi import Request
from pymongo.errors import PyMongoError

from ..common import now, response


def health(request: Request):
    try:
        request.app.state.db.client.admin.command("ping")
    except PyMongoError:
        return response({
            "status": "error", "connected": False, "database": "disconnected",
            "message": "Database connection unavailable", "timestamp": now(),
        }, 503)
    return response({"status": "ok", "connected": True, "database": "connected", "timestamp": now()})
