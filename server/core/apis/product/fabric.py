from core import db
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.fabric import Fabric
from core.models.product.product import Product, ProductFabric
from flask import Blueprint, request
from sqlalchemy import update
from sqlalchemy.orm import joinedload

from .schemas import product_fabric_schema, product_fabrics_schema

product_fabric_resources = Blueprint("product_fabric_resources", __name__)


@product_fabric_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new fabric."""
    payload = request.get_json()
    code = payload["code"]
    name = payload["name"]
    if Fabric.get_by_code(code):
        return APIResponse.respond({"message": f"code: {code} already exists"}, 403)
    elif Fabric.get_by_name(name):
        return APIResponse.respond({"message": f"name: {name} already exists"}, 403)
    try:
        product_fabric = Fabric(
            code=code,
            name=name,
            description=payload["description"],
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(product_fabric)
        db.session.commit()
        return APIResponse.respond(product_fabric_schema.dump(product_fabric), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_fabric_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing fabric."""
    payload = request.get_json()
    product_fabric_id = payload["id"]
    if not Fabric.get_by_id(product_fabric_id):
        return APIResponse.respond({"message": "fabric does not exist"}, 403)
    payload.pop("id")
    payload["updated_by"] = user_id
    try:
        prdouct_fabric_update = (
            update(Fabric).where(Fabric.id == product_fabric_id).values(payload)
        )
        db.session.execute(prdouct_fabric_update)
        db.session.commit()
        return APIResponse.respond(
            {"message": "Fabric updated successfully"},
            code=200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_fabric_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a fabric."""
    product_fabric_id = request.get_json()["id"]
    fabric = Fabric.get_by_id(product_fabric_id)
    # TODO check wheather a product has this fabric if yes return error
    try:
        if not fabric:
            return APIResponse.respond({"message": "Fabric does not exist"}, 403)
        db.session.delete(fabric)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"fabric: {fabric.code} is deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_fabric_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
def list_fabric(user_id, user_role):
    """List all fabrics."""
    try:
        fabric = Fabric.get_all()
        if not fabric:
            return APIResponse.respond({"message": "no fabric in database"}, 204)
        return APIResponse.respond(product_fabrics_schema.dump(fabric), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_fabric_resources.route("/assign-fabrics", methods=["POST"])
@check_jwt
@role_required([1, 2, 7])
def assign_fabrics(user_id, user_role):
    payload = request.get_json()

    product_id = payload.get("product_id")
    fabric_ids = payload.get("fabric_ids")

    if not product_id or not isinstance(fabric_ids, list):
        return APIResponse.respond({"error": "Invalid input"}, 400)

    product = Product.get_by_id(product_id)
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)

    fabrics = Fabric.query.filter(Fabric.id.in_(fabric_ids)).all()
    if len(fabrics) != len(fabric_ids):
        return APIResponse.respond({"error": "One or more fabric_ids are invalid"}, 400)

    # adding new fabrics to the product
    product.fabrics = fabrics
    db.session.commit()

    return APIResponse.respond(
        {"message": "Fabrics assigned to product successfully"}, 200
    )


@product_fabric_resources.route("/remove-fabrics", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 7])
def remove_fabrics(user_id, user_role):
    data = request.get_json()

    product_id = data.get("product_id")
    fabric_ids = data.get("fabric_ids")

    if not product_id or not isinstance(fabric_ids, list):
        return APIResponse.respond({"error": "Invalid input"}, 400)

    product = Product.query.get(product_id)
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)

    # Remove only the fabrics listed
    original_count = len(product.fabrics)
    product.fabrics = [f for f in product.fabrics if f.id not in fabric_ids]
    if len(product.fabrics) == original_count:
        return APIResponse.respond(
            {"message": "No fabrics removed (none matched)"}, 200
        )

    db.session.commit()
    return APIResponse.respond(
        {"message": "Fabrics removed from product successfully"}, 200
    )


@product_fabric_resources.route(
    "/<int:product_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_fabrics_for_product(user_id, user_role, product_id):
    # product = Product.query.get(product_id)
    product = Product.query.options(
        joinedload(Product.fabric_links).joinedload(ProductFabric.fabric)
    ).get(product_id)
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)

    fabrics = [{"id": fabric.id, "name": fabric.name} for fabric in product.fabrics]
    return APIResponse.respond(
        {"product_id": product.id, "product_name": product.name, "fabrics": fabrics},
        200,
    )
