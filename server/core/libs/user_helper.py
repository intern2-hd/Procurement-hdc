from core import bcrypt
from functools import wraps
from core.libs.response import APIResponse


def hash_password(password: str):
    """Create a hashed password."""
    return bcrypt.generate_password_hash(password).decode("utf-8")


def check_password(password: str, user_password_hash: str):
    """Check password with user_password_hash which is retrived from db."""
    return bcrypt.check_password_hash(user_password_hash, password)


def role_required(required_role: list[int]):
    """Decorator to restrict access based on user role."""

    def decorator(f):
        @wraps(f)
        def decorated_function(user, user_role, *args, **kwargs):
            if user_role in required_role:
                return f(user, user_role, *args, **kwargs)
            return APIResponse.respond({"message": "Insufficient permissions"}, 403)

        return decorated_function

    return decorator
