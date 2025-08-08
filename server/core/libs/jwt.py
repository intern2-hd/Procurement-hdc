"""JWT helpers with production‑grade structured logging."""

import logging
import os
from datetime import datetime, timedelta
from functools import wraps
from typing import Any, Callable

import jwt
from core import app
from core.libs.response import APIResponse
from core.models.user.user import User
from flask import request

# --------------------------------------------------------------------------- #
#                           Module‑wide Logger Setup                          #
# --------------------------------------------------------------------------- #
logger = logging.getLogger("hdco.auth.jwt")
logger.setLevel(logging.DEBUG)
# Helper for structured audit events (INFO level)


def _audit(event: str, **kv):
    """Emit an INFO log with a top‑level *event* field so logs are easy to query."""
    logger.info(event, extra={"event": event, **kv})


# --------------------------------------------------------------------------- #
#                                   Helpers                                   #
# --------------------------------------------------------------------------- #


def create_jwt(user_id: int, role: int) -> str:
    """Create a short‑lived JWT token (10 h) and log the issuance."""
    payload = {
        "user_id": user_id,
        "role": role,
        "exp": datetime.utcnow() + timedelta(hours=10),
    }

    token: str = jwt.encode(
        payload=payload,
        key=os.getenv("FLASK_SECRET_KEY"),
        algorithm="HS256",
    )

    _audit(
        "jwt_issued",
        user_id=user_id,
        role=role,
        exp=str(payload["exp"]),
    )
    return token


# --------------------------------------------------------------------------- #
#                                   Decorator                                 #
# --------------------------------------------------------------------------- #


def check_jwt(f: Callable) -> Callable:
    """Decorator to validate JWT for both User and Vendor tokens."""

    @wraps(f)
    def decorated(*args: Any, **kwargs: Any):
        authorization_header = request.headers.get("Authorization")
        if not authorization_header:
            _audit("token_missing", path=request.path, method=request.method)
            return APIResponse.respond({"message": "Token is missing"}, 403)

        try:
            token = authorization_header.split()[1]
        except (IndexError, AttributeError):
            _audit("token_invalid_format", header=authorization_header)
            return APIResponse.respond({"message": "Invalid token format"}, 401)

        try:
            data = jwt.decode(
                token,
                os.getenv("FLASK_SECRET_KEY"),
                algorithms=["HS256"],
            )
            logger.debug("JWT payload decoded for user_id=%s", data.get("user_id"))
            logger.debug("JWT payload decoded for user_role=%s", data.get("role"))

            # Vendor token branch
            # if data.get("is_vendor"):
            #     user = User.get_by_id(_id=data["user_id"])
            #     role = data["role"]
            #     _audit("jwt_valid_vendor", user_id=user.id if user else None)
            #     return f(user.id, role, True, *args, **kwargs)

            # User token branch
            user = User.get_by_id(_id=data["user_id"])
            if not user:
                _audit("jwt_user_not_found", user_id=data.get("user_id"))
                return APIResponse.respond({"message": "User not found"}, 404)

            role = data["role"]
            _audit("jwt_valid_user", user_id=user.id)
            return f(user.id, role, *args, **kwargs)

        except jwt.ExpiredSignatureError:
            _audit("jwt_expired")
            return APIResponse.respond({"message": "Token has expired"}, 401)
        except jwt.InvalidTokenError:
            _audit("jwt_invalid")
            return APIResponse.respond({"message": "Invalid token"}, 401)
        except Exception as e:
            logger.exception("JWT processing error: %s", e)
            _audit("jwt_error", error=str(e))
            return APIResponse.respond({"message": "Token verification failed"}, 401)

    return decorated
