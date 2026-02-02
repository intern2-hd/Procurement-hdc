from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.mr_type import MRType
from sqlalchemy import update
from .schemas import mr_type_schema, mr_types_schema

mr_type_resources = Blueprint("mr_type_resources", __name__)


@mr_type_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
@cache.cached(timeout=3600, key_prefix="all_mr_types")
def list_all_mr_types(user_id, user_role):
    """List all MR Types."""
    try:
        mr_type = MRType.get_all()
        if not mr_type:
            return APIResponse.respond({"message": "No MR Type in Database"}, 204)
        return APIResponse.respond(mr_types_schema.dump(mr_type), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_type_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):
    """Create New MR Type."""
    data = request.get_json()
    mr_type_name = data["name"]

    if MRType.get_by_name(mr_type_name):
        return APIResponse.respond(
            {"message": f"MR Type {mr_type_name} already exists."}, 403
        )

    try:
        mr_type = MRType(name=mr_type_name, created_by=user_id, updated_by=user_id)
        db.session.add(mr_type)
        db.session.commit()
        cache.delete("all_mr_types")
        return APIResponse.respond(mr_type_schema.dump(mr_type), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_type_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit(user_id, user_role):
    """Edit an existing MR Type."""
    data = request.get_json()
    mr_type_id = int(data["id"])
    mr_type_name = data["name"]

    db_mr_type_name_entry = MRType.get_by_name(mr_type_name)

    if not MRType.get_by_id(mr_type_id):
        return APIResponse.respond(
            {"message": f"MR Type {mr_type_name} does not exist."}, 403
        )
    if db_mr_type_name_entry:
        if db_mr_type_name_entry.id != mr_type_id:
            return APIResponse.respond(
                {"message": f"MR Type {mr_type_name} already exists."}, 403
            )

    data.pop("id")
    data["updated_by"] = user_id
    try:
        mr_type_update = update(MRType).where(MRType.id == mr_type_id).values(data)
        db.session.execute(mr_type_update)
        db.session.commit()
        cache.delete("all_mr_types")
        return APIResponse.respond(
            {"message": f"MR Type {mr_type_name} updated successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_type_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete(user_id, user_role):
    """Delete an existing MR Type."""
    data = request.get_json()
    mr_type_name = data["name"]

    mr_type = MRType.get_by_name(mr_type_name)

    if not mr_type:
        return APIResponse.respond(
            {"message": f"MR Type {mr_type_name} does not exist."}, 403
        )

    try:
        db.session.delete(mr_type)
        db.session.commit()
        cache.delete("all_mr_types")
        return APIResponse.respond(
            {"message": f"MR Type {mr_type_name} deleted successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
