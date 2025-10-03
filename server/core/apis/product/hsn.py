from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.product.hsn import hsnCode
from core import app, db
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import hsn_code_schema, hsn_codes_schema


hsn_resources = Blueprint("hsn_resources", __name__)


@hsn_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create(user_id, user_role):
    """Create a new HSN code."""
    payload = request.get_json()
    hsn_code = payload["code"]

    if hsnCode.get_by_code(hsn_code):
        return APIResponse.respond({"message": "HSN already exisits"}, 403)

    try:
        hsn = hsnCode(
            code=payload["code"],
            tax=payload["tax"],
        )
        db.session.add(hsn)
        db.session.commit()
        return APIResponse.respond(hsn_code_schema.dump(hsn), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@hsn_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role):
    """Delete an HSN code by ID."""
    payload = request.get_json()
    hsn = hsnCode.get_by_id(payload["id"])

    if not hsn:
        return APIResponse.respond({"message": f"The hsn: {hsn} does not exist"}, 403)

    try:
        db.session.delete(hsn)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"the hsn code: {hsn.id} was deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@hsn_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
def list_hsn(user_id, user_role):
    """List all HSN codes."""
    try:
        hsn = hsnCode.get_all()
        if not hsn:
            return APIResponse.respond({"message": "no hsn codes in database"}, 204)
        return APIResponse.respond(hsn_codes_schema.dump(hsn), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
