from core.models.product.bombing import ProductBombing
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core import db
from flask import Blueprint, request
from core.libs.user_helper import role_required

from .schemas import product_bombing_schema, product_bombings_schema
from core.models.product.product import Product

product_bombing_resource = Blueprint("product_bombing_resource", __name__)


@product_bombing_resource.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):
    """create a new Product Bombing record."""
    payload = request.get_json()
    product_id = payload.get("product_id")
    skus = payload.get("skus")
    unit_of_measure = payload.get("unit_of_measure")
    quantity = payload.get("quantity")

    image_url = payload.get("image_url")  # Optional field, default to None

    if not all(
        [
            product_id,
            skus,
            quantity,
        ]
    ):

        print("payload", payload)
        return APIResponse.respond({"message": "missing required fields"}, 400)

    try:
        product_boming = ProductBombing.create(
            product_id=product_id,
            sku=skus,
            unit_of_measure=unit_of_measure,
            quantity=quantity,
            image_url=image_url,
        )
        return APIResponse.respond(product_bombing_schema.dump(product_boming), 201)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route(
    "/get/<int:product_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_by_product(user_id, user_role, product_id):
    """Get all products Bombing records."""

    try:
        record = ProductBombing.get_by_product(product_id)
        if not record:
            return APIResponse.respond({"message": "No records found"}, 404)

        # Use the schema with `many=True` here
        return APIResponse.respond(product_bombings_schema.dump(record), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route("/get_all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_all_bombing(user_id, user_role):
    """Get all product bombing records."""
    try:
        records = ProductBombing.get_all()
        if not records:
            return APIResponse.respond({"message": "No records found"}, 404)
        return APIResponse.respond(product_bombings_schema.dump(records), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit_bombing(user_id, user_role):
    payload = request.get_json()
    record_id = payload.get("id")

    product_id = payload.get("product_id")

    try:
        if record_id:
            record = ProductBombing.get_by_id(record_id)
            if not record:
                return APIResponse.respond({"message": "No record found"}, 404)
        else:
            # if no id, create a new BOM
            record = ProductBombing(
                product_id=product_id,
                skus=payload.get("skus"),
                unit_of_measure=payload.get("unit_of_measure"),
                quantity=payload.get("quantity", 0),
                image_url=payload.get("image_url"),
            )
            db.session.add(record)

        # update fields regardless
        record.unit_of_measure = payload.get("unit_of_measure", record.unit_of_measure)
        record.quantity = payload.get("quantity", record.quantity)

        db.session.commit()
        return APIResponse.respond(product_bombing_schema.dump(record), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete(user_id, user_role):
    """Delete a ProductBombing record by ID."""
    payload = request.get_json()
    record_id = payload.get("id")

    if not record_id:
        return APIResponse.respond({"message": "ID is required"}, 400)

    record = ProductBombing.get_by_id(record_id)
    try:
        if not record:
            return APIResponse.respond({"message": "Record does not exist"}, 404)
        db.session.delete(record)
        db.session.commit()
        return APIResponse.respond({"message": f"Record {record.id} is deleted"}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route("/skus", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_bombing_skus(user_id, user_role):
    """
    Get all SKUs and their unit of measure for the product bombing feature.
    """
    try:
        # Call the new class method from the Product model
        records = Product.get_bombing_skus()

        # The result from the query is a list of tuples, so we convert it to a list of dictionaries
        sku_list = [
            {
                "id": r.id,
                "sku": r.sku,
                "unit_of_measure": r.unit_of_measure,
                "image_url": r.image_url,
            }
            for r in records
        ]

        if not records:
            return APIResponse.respond({"message": "No SKUs found"}, 404)

        return APIResponse.respond(sku_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)
