from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.user.role import Role
from core import app, db
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import role_schema, roles_schema


user_role_resources = Blueprint("user_role_resources", __name__)


@user_role_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create(user_id, user_role):
    """Create a new user role."""
    created_role = request.get_json()["role"]
    if Role.get_by_role(created_role):
        app.logger.warning(f"role: {created_role} already exists")
        return APIResponse.respond({"message": "Role already exisits"}, 403)
    try:
        role = Role(
            role=created_role,
        )
        db.session.add(role)
        db.session.commit()
        return APIResponse.respond(role_schema.dump(role), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_role_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role):
    """Delete a user role by ID."""
    data = request.get_json()
    role = Role.get_by_id(_id=data["id"])
    try:

        db.session.delete(role)
        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"the role: {role.id} was deleted",
            },
            200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@user_role_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 7], allow_super_admin=True)
def list_all(user_id, user_role):
    """List all user roles."""
    roles = Role.get_all()
    if not roles:
        return APIResponse.respond("No users roles in the database", 200)
    try:
        return APIResponse.respond(roles_schema.dump(roles), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
