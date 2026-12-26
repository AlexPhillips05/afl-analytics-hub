"""The API's one access rule: the website's server sends X-API-Key; nothing else is served (but /health).

API_KEY unset (local development) turns the check off. Compared in constant time."""
import hmac
import os

from fastapi import Request
from fastapi.responses import JSONResponse

API_KEY_HEADER = "X-API-Key"
OPEN_PATHS = frozenset({"/health"})


async def api_key_middleware(request: Request, call_next):
    expected = os.environ.get("API_KEY")
    if expected and request.url.path not in OPEN_PATHS:
        given = request.headers.get(API_KEY_HEADER, "")
        if not hmac.compare_digest(given.encode(), expected.encode()):
            return JSONResponse({"detail": "Forbidden"}, status_code=403)
    return await call_next(request)
