from functools import wraps
from flask import request
from .response import APIResponse
import os


def require_api_key(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        api_key = request.headers.get("x-api-key")
        if not api_key or api_key != os.getenv("OUTBOUND_API_KEY"):
            return APIResponse.respond({"message": "Forbidden: Invalid API key"}, 403)
        return f(*args, **kwargs)

    return decorated_function
