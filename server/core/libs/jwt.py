"""JWT helpers with production‑grade structured logging."""

import logging
import os
from datetime import datetime, timedelta
from functools import wraps
from typing import Any, Callable

import jwt
from core import app, db
from core.libs.response import APIResponse
from core.models.user.user import User
from flask import request
from sqlalchemy.exc import OperationalError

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
        key=os.getenv("FLASKSECRETKEY"),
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
                os.getenv("FLASKSECRETKEY"),
                algorithms=["HS256"],
            )
        except jwt.ExpiredSignatureError:
            _audit("jwt_expired")
            return APIResponse.respond({"message": "Token has expired"}, 401)
        except jwt.InvalidTokenError:
            _audit("jwt_invalid")
            return APIResponse.respond({"message": "Invalid token"}, 401)

        user_id = data.get("user_id")
        role = data.get("role")
        if user_id is None or role is None:
            _audit("jwt_invalid")
            return APIResponse.respond({"message": "Invalid token"}, 401)

        logger.debug("JWT payload decoded for user_id=%s", user_id)
        logger.debug("JWT payload decoded for user_role=%s", role)

        # User token branch
        try:
            user = User.get_by_id(_id=user_id)
        except OperationalError:
            # Recover transparently if a pooled DB connection dropped mid-request
            logger.warning("DB connection dropped during JWT check; resetting session and retrying")
            db.session.remove()
            user = User.get_by_id(_id=user_id)
        if not user:
            _audit("jwt_user_not_found", user_id=user_id)
            return APIResponse.respond({"message": "User not found"}, 404)

        # The database is authoritative for account status. Reject anything
        # other than active, including future or unexpected status values.
        if user.status != "active":
            _audit(
                "jwt_user_account_suspended",
                user_id=user.id,
                status=user.status,
            )
            return APIResponse.respond(
                {"message": "Your account is not active"}, 403
            )

        _audit("jwt_valid_user", user_id=user.id)
        # Role changes take effect immediately instead of waiting for an older
        # JWT's role claim to expire.
        return f(user.id, user.role, *args, **kwargs)

    return decorated
