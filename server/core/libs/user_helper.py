from core import bcrypt
from functools import wraps
from core.libs.response import APIResponse
from flask import request
import os
from dotenv import load_dotenv

load_dotenv()
API_KEY = os.getenv("API_KEY")


def hash_password(password: str):
    """Create a hashed password."""
    return bcrypt.generate_password_hash(password).decode("utf-8")


def check_password(password: str, user_password_hash: str):
    """Check password with user_password_hash which is retrived from db."""
    return bcrypt.check_password_hash(user_password_hash, password)


# Optionally permits active Super Admins alongside the endpoint's allowed roles.
def role_required(required_role: list[int], allow_super_admin: bool = False):
    """Decorator to restrict access based on user role."""

    def decorator(f):
        @wraps(f)
        def decorated_function(user, user_role, *args, **kwargs):
            if user_role in required_role:
                return f(user, user_role, *args, **kwargs)
            if allow_super_admin:
                from core.models.user import User

                account = User.get_by_id(user)
                if account and account.is_super_admin and account.status == "active":
                    return f(user, user_role, *args, **kwargs)
            return APIResponse.respond({"message": "Insufficient permissions"}, 403)

        return decorated_function

    return decorator


def super_admin_required(f):
    """Decorator to restrict access to Super Admin users only."""

    @wraps(f)
    def decorated_function(user_id, user_role, *args, **kwargs):
        from core.models.user import User

        user = User.get_by_id(user_id)
        if not user or not getattr(user, "is_super_admin", False):
            return APIResponse.respond({"message": "Insufficient permissions"}, 403)
        return f(user_id, user_role, *args, **kwargs)

    return decorated_function


def api_key_required(f):
    """
    Decorator to restrict access based on an API key in the headers.
    """

    @wraps(f)
    def decorated_function(*args, **kwargs):
        # Check for the API key in the request headers
        api_key_header = request.headers.get("X-API-KEY")
        if not api_key_header:
            return APIResponse.respond({"message": "API key is missing"}, 401)

        if api_key_header != API_KEY:
            return APIResponse.respond({"message": "Invalid API key"}, 403)

        return f(*args, **kwargs)

    return decorated_function
