from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.product.size import Size
from core import app, db
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import product_size_schema, product_sizes_schema


product_size_resources = Blueprint("product_size_resources", __name__)


@product_size_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def create(user_id, user_role):
    """Create a new product size."""
    size_name = request.get_json()["name"]

    if Size.get_by_name(size_name):
        return APIResponse.respond({"message": "Size already exisits"}, 403)

    try:
        size = Size(
            name=size_name,
        )
        db.session.add(size)
        db.session.commit()
        return APIResponse.respond(product_size_schema.dump(size), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_size_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role):
    """Delete a product size by ID."""
    size_id = request.get_json()["id"]
    size = Size.get_by_id(size_id)

    if not size:
        return APIResponse.respond(
            {"message": f"The size: {size_id} does not exist"}, 403
        )

    try:
        db.session.delete(size)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"the size: {size.name} was deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_size_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
def list_size(user_id, user_role):
    """List all Product Sizes."""
    try:
        sizes = Size.get_all()

        if not sizes:
            return APIResponse.respond({"message": "no Sizes in database"}, 204)
        return APIResponse.respond(product_sizes_schema.dump(sizes), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
