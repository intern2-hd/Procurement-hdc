from functools import wraps
from flask import request, jsonify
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


def require_stock_upload_api_key(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        api_key = request.headers.get("x-api-key")
        # Notice it checks for "API_KEY" instead of "OUTBOUND_API_KEY"
        if not api_key or api_key != os.getenv("API_KEY"):
            return APIResponse.respond(
                {"message": "Forbidden: Invalid API key for stock upload"}, 403
            )
        return f(*args, **kwargs)

    return decorated_function
