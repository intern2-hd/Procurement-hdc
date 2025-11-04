from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.product.category.sub_category import productSubCategory
from core import db, cache
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import product_sub_category_schema, product_sub_categories_schema
from sqlalchemy import update


product_sub_category_resources = Blueprint("product_sub_category_resources", __name__)


@product_sub_category_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new product sub-category."""
    payload = request.get_json()
    code = payload["code"]
    if productSubCategory.get_by_code(code):
        return APIResponse.respond({"message": f"code: {code} already exists"}, 403)
    try:
        product_sub_category = productSubCategory(
            code=code,
            description=payload["description"],
            category_id=payload["category_id"],
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(product_sub_category)
        db.session.commit()
        cache.delete("all-subcategory")
        return APIResponse.respond(
            product_sub_category_schema.dump(product_sub_category), 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_sub_category_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit a new product sub-category."""
    payload = request.get_json()
    product_sub_category_id = payload["id"]
    if not productSubCategory.get_by_id(product_sub_category_id):
        return APIResponse.respond(
            {"message": "Product sub category does not exist"}, 403
        )

    payload.pop("id")
    payload["updated_by"] = user_id
    try:
        prdouct_category_update = (
            update(productSubCategory)
            .where(productSubCategory.id == product_sub_category_id)
            .values(payload)
        )
        db.session.execute(prdouct_category_update)
        db.session.commit()
        cache.delete("all-subcategory")
        return APIResponse.respond(
            {"message": "Product sub category updated successfully"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_sub_category_resources.route(
    "/delete", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a product sub-category."""
    product_sub_category_id = request.get_json()["id"]
    product_sub_category = productSubCategory.get_by_id(product_sub_category_id)
    try:
        if not product_sub_category:
            return APIResponse.respond({"message": "Product does not exist"}, 403)
        db.session.delete(product_sub_category)
        db.session.commit()
        cache.delete("all-subcategory")
        return APIResponse.respond(
            {"message": f"product sub category: {product_sub_category.id} is deleted"},
            200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_sub_category_resources.route("/all", methods=["POST"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=900, key_prefix="all-subcategory")
def all_sub_category(user_id, user_role):
    """List all product sub-categories."""
    try:
        sub_categories = productSubCategory.get_by_category(
            request.get_json()["category_id"]
        )
        if not sub_categories:
            return APIResponse.respond(
                {"message": "no Sub Categories in database"}, 204
            )
        return APIResponse.respond(
            product_sub_categories_schema.dump(sub_categories), 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
