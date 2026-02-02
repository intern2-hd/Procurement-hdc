from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.mr_reason import MRReason
from sqlalchemy import update
from .schemas import mr_reason_schema, mr_reasons_schema

mr_reason_resources = Blueprint("mr_reason_resources", __name__)


@mr_reason_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
@cache.cached(timeout=3600, key_prefix="all_mr_reasons")
def list_all_mr_reasons(user_id, user_role):
    """List all MR Reasons."""
    try:
        mr_reason = MRReason.get_all()
        if not mr_reason:
            return APIResponse.respond({"message": "No MR Reason in Database"}, 204)
        return APIResponse.respond(mr_reasons_schema.dump(mr_reason), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_reason_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):
    """Create a new MR Reason."""
    data = request.get_json()
    mr_reason_name = data["name"]

    if MRReason.get_by_name(mr_reason_name):
        return APIResponse.respond(
            {"message": f"MR Reason {mr_reason_name} already exists."}, 403
        )

    try:
        mr_reason = MRReason(
            name=mr_reason_name, created_by=user_id, updated_by=user_id
        )
        db.session.add(mr_reason)
        db.session.commit()
        cache.delete("all_mr_reasons")
        return APIResponse.respond(mr_reason_schema.dump(mr_reason), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_reason_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit(user_id, user_role):
    """Edit an existing MR Reason."""
    data = request.get_json()
    mr_reason_id = int(data["id"])
    mr_reason_name = data["name"]

    db_mr_reason_name_entry = MRReason.get_by_name(mr_reason_name)

    if not MRReason.get_by_id(mr_reason_id):
        return APIResponse.respond(
            {"message": f"MR Reason {mr_reason_name} does not exist."}, 403
        )
    if db_mr_reason_name_entry:
        if db_mr_reason_name_entry.id != mr_reason_id:
            return APIResponse.respond(
                {"message": f"MR Reason {mr_reason_name} already exists."}, 403
            )

    data.pop("id")
    data["updated_by"] = user_id
    try:
        mr_reason_update = (
            update(MRReason).where(MRReason.id == mr_reason_id).values(data)
        )
        db.session.execute(mr_reason_update)
        db.session.commit()
        cache.delete("all_mr_reasons")
        return APIResponse.respond(
            {"message": f"MR Reason {mr_reason_name} updated successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_reason_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete(user_id, user_role):
    """Delete an existing MR Reason."""
    data = request.get_json()
    mr_reason_name = data["name"]

    mr_reason = MRReason.get_by_name(mr_reason_name)

    if not mr_reason:
        return APIResponse.respond(
            {"message": f"MR Reason {mr_reason_name} does not exist."}, 403
        )

    try:
        db.session.delete(mr_reason)
        db.session.commit()
        cache.delete("all_mr_reasons")
        return APIResponse.respond(
            {"messages": f"MR Reason {mr_reason_name} deleted successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
