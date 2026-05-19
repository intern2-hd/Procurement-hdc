from core.models.product.bombing import ProductBombing
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core import db
from flask import Blueprint, request
from core.libs.user_helper import role_required
from core.models.product.product import Product, TypeEnum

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
    skus = payload.get("sku") or payload.get("skus")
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
    parent_product = Product.get_by_id(product_id)
    if not parent_product:
        return APIResponse.respond(
            {"message": f"Parent Product ID {product_id} not found."}, 404
        )

    if parent_product.is_bundle:
        # 2. If parent is a bundle, check component type
        component_product = Product.get_by_sku(skus)

        if not component_product:
            return APIResponse.respond(
                {"message": f"Component SKU '{skus}' not found in product database."},
                400,
            )

        # Check if the component's type is FINISHED_GOODS or PACKAGING
        allowed_types = [TypeEnum.finished_goods.value, TypeEnum.packaging.value]
        if component_product.type.value not in allowed_types:
            return APIResponse.respond(
                {
                    "message": f"Bundle component SKU '{skus}' must be a Finished Goods or Packaging product (is {component_product.type.value})."
                },
                400,
            )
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

    product_id = payload.get("product_id")
    incoming_boming_list = payload.get("bombing", [])  # <-- FE final state
    parent_product = Product.get_by_id(product_id)
    if not parent_product:
        return APIResponse.respond(
            {"message": f"Parent Product ID {product_id} not found."}, 404
        )

    if parent_product.is_bundle:
        # Collect all unique SKUs in the incoming list
        incoming_skus = {
            item.get("sku") for item in incoming_boming_list if item.get("sku")
        }

        # Check all component SKUs at once (using the helper method we discussed)
        # Assumes Product.get_type_by_skus(skus) is implemented in Product model
        sku_types = Product.get_type_by_skus(list(incoming_skus))

        for sku in incoming_skus:
            component_type = sku_types.get(sku)

            # Check 1: Component existence in the product master
            if not component_type:
                return APIResponse.respond(
                    {
                        "message": f"Component SKU '{sku}' not found in product master during BOM validation."
                    },
                    400,
                )

            # Check 2: Component type is Finished Goods or Packaging
            allowed_types = [TypeEnum.finished_goods.value, TypeEnum.packaging.value]
            if component_type.value not in allowed_types:
                return APIResponse.respond(
                    {
                        "message": f"Bundle component SKU '{sku}' must be a Finished Goods or Packaging product (is {component_type.value})."
                    },
                    400,
                )
    try:
        # fetch all existing for this product
        existing = ProductBombing.query.filter_by(product_id=product_id).all()
        existing_id_map = {row.id: row for row in existing}

        incoming_ids = {
            item.get("id") for item in incoming_boming_list if item.get("id")
        }

        # delete removed
        for existing_id, existing_row in existing_id_map.items():
            if existing_id not in incoming_ids:
                db.session.delete(existing_row)

        # update + create
        for item in incoming_boming_list:
            bom_id = item.get("id")
            print("Processing item:", item)

            if bom_id and bom_id in existing_id_map:
                # UPDATE existing
                record = existing_id_map[bom_id]
                record.unit_of_measure = item.get(
                    "unit_of_measure", record.unit_of_measure
                )
                record.quantity = item.get("quantity", record.quantity)
                record.image_url = item.get("image_url", record.image_url)

            else:
                # CREATE new
                new_row = ProductBombing(
                    product_id=product_id,
                    sku=item.get("sku"),
                    unit_of_measure=item.get("unit_of_measure"),
                    quantity=item.get("quantity", 0),
                    image_url=item.get("image_url"),
                )
                db.session.add(new_row)

        db.session.commit()
        print("Updated all records:", existing_id_map)

        return APIResponse.respond({"message": "BOM updated successfully"}, 200)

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
                "type": r.type.name if r.type else None,
            }
            for r in records
        ]

        if not records:
            return APIResponse.respond({"message": "No SKUs found"}, 404)

        return APIResponse.respond(sku_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)
