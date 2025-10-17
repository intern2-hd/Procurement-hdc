from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.mr_location import MRLocation
from sqlalchemy import update
from .schemas import mr_location_schema, mr_locations_schema

mr_location_resources = Blueprint("mr_location_resources", __name__)


@mr_location_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
@cache.cached(timeout=3600, key_prefix="all_mr_locations")
def list_all_mr_location(user_id, user_role):
    """List all MR Locations."""
    try:
        mr_location = MRLocation.get_all()
        if not mr_location:
            return APIResponse.respond(
                {"message": "No MR Location in the Database"}, 403
            )
        return APIResponse.respond(mr_locations_schema.dump(mr_location), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_location_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create(user_id, user_role):
    """Create New MR Location."""
    data = request.get_json()
    mr_location_name = data["name"]

    if MRLocation.get_by_name(mr_location_name):
        return APIResponse.respond(
            {"message": f"MR Location {mr_location_name} already exists."}, 403
        )

    try:
        mr_location = MRLocation(
            name=mr_location_name, created_by=user_id, updated_by=user_id
        )
        db.session.add(mr_location)
        db.session.commit()
        cache.delete("all_mr_locations")
        return APIResponse.respond(mr_location_schema.dump(mr_location), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_location_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def edit(user_id, user_role):
    """Edit an existing MR Location."""
    data = request.get_json()
    mr_location_id = int(data["id"])
    mr_location_name = data["name"]

    db_mr_location_name_entry = MRLocation.get_by_name(mr_location_name)

    if not MRLocation.get_by_id(mr_location_id):
        return APIResponse.respond(
            {"message": f"MR Location {mr_location_name} does not exist."}, 403
        )
    if db_mr_location_name_entry:
        if db_mr_location_name_entry.id != mr_location_id:
            return APIResponse.respond(
                {"message": f"MR Location {mr_location_name} already exists."}, 403
            )

    data.pop("id")
    data["updated_by"] = user_id
    try:
        mr_location_update = (
            update(MRLocation).where(MRLocation.id == mr_location_id).values(data)
        )
        db.session.execute(mr_location_update)
        db.session.commit()
        cache.delete("all_mr_locations")
        return APIResponse.respond(
            {"message": f"MR Locaiton {mr_location_name} updated successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_location_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role):
    """Delete an existing MR Location."""
    data = request.get_json()
    mr_location_name = data["name"]

    mr_location = MRLocation.get_by_name(mr_location_name)

    if not mr_location:
        return APIResponse.respond(
            {"message": f"MR Location {mr_location_name} does not exist."}, 403
        )

    try:
        db.session.delete(mr_location)
        db.session.commit()
        cache.delete("all_mr_locations")
        return APIResponse.respond(
            {"message": f"MR Location {mr_location_name} deleted successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
