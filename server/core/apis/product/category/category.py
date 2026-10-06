from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.product.category import productCategory, productSubCategory
from core.models.product.category.category import RawMaterialCategory
from .schemas import raw_material_category_schema, raw_material_categories_schema
from core import db, cache
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import product_category_schema, product_categories_schema

from sqlalchemy import update

product_category_resources = Blueprint("product_category_resources", __name__)


@product_category_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new product category."""
    payload = request.get_json()
    code = payload["code"]
    category_type_str = payload.get("type", "finished_goods")

    from core.models.product.product import TypeEnum

    try:
        category_type = (
            TypeEnum[category_type_str]
            if category_type_str in TypeEnum.__members__
            else TypeEnum(category_type_str)
        )
    except ValueError:
        category_type = TypeEnum.finished_goods

    if productCategory.get_by_code(code, category_type):
        return APIResponse.respond(
            {"message": f"code: {code} already exists for type {category_type.value}"},
            403,
        )
    try:
        product_category = productCategory(
            code=code,
            type=category_type,
            description=payload.get("description", ""),
            three_letter_code=payload.get("three_letter_code"),
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(product_category)
        db.session.commit()
        cache.delete("all-category")
        cache.delete("all-subcategory")
        return APIResponse.respond(product_category_schema.dump(product_category), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_category_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing product category."""
    payload = request.get_json()
    product_category_id = payload["id"]
    if not productCategory.get_by_id(product_category_id):
        return APIResponse.respond({"message": "Product Category does not exist"}, 403)

    payload.pop("id")
    payload["updated_by"] = user_id

    if "type" in payload:
        from core.models.product.product import TypeEnum

        category_type_str = payload["type"]
        try:
            payload["type"] = (
                TypeEnum[category_type_str]
                if category_type_str in TypeEnum.__members__
                else TypeEnum(category_type_str)
            )
        except ValueError:
            payload["type"] = TypeEnum.finished_goods

    try:
        prdouct_category_update = (
            update(productCategory)
            .where(productCategory.id == product_category_id)
            .values(payload)
        )
        db.session.execute(prdouct_category_update)
        db.session.commit()
        cache.delete("all-category")
        cache.delete("all-subcategory")
        return APIResponse.respond(
            {"message": "Product category updated successfully"},
            code=200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_category_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a product category."""
    product_category_id = request.get_json()["id"]
    product_category = productCategory.get_by_id(product_category_id)
    if productSubCategory.get_by_category(category_id=product_category_id):
        return APIResponse.respond(
            {
                "message": f"product category: {product_category.code} has sub categories, remove them before deleting the category"
            },
            403,
        )

    try:
        if not product_category:
            return APIResponse.respond(
                {"message": "Product Category does not exist"}, 403
            )
        db.session.delete(product_category)
        db.session.commit()
        cache.delete("all-category")
        cache.delete("all-subcategory")
        return APIResponse.respond(
            {"message": f"product category: {product_category.code} is deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_category_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=900, key_prefix="all-category")
def list_category(user_id, user_role):
    """List add product categories."""
    try:
        categories = productCategory.get_all()

        if not categories:
            return APIResponse.respond({"message": "no Categories in database"}, 204)
        return APIResponse.respond(product_categories_schema.dump(categories), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


# --- RAW MATERIAL CATEGORY MANAGEMENT ---


@product_category_resources.route("/rm/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create_rm_category(user_id, user_role):
    """Create a new raw material category."""
    payload = request.get_json()
    code = payload["code"]
    if RawMaterialCategory.get_by_code(code):
        return APIResponse.respond(
            {"message": f"RM category code: {code} already exists"}, 403
        )
    try:
        rm_category = RawMaterialCategory(
            code=code,
            description=payload.get("description"),
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(rm_category)
        db.session.commit()
        cache.delete("all-rm-category")
        return APIResponse.respond(raw_material_category_schema.dump(rm_category), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_category_resources.route("/rm/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit_rm_category(user_id, user_role):
    """Edit an existing raw material category."""
    payload = request.get_json()
    rm_id = payload.get("id")
    if not RawMaterialCategory.get_by_id(rm_id):
        return APIResponse.respond(
            {"message": "Raw Material Category does not exist"}, 403
        )

    payload.pop("id")
    payload["updated_by"] = user_id
    try:
        update_stmt = (
            update(RawMaterialCategory)
            .where(RawMaterialCategory.id == rm_id)
            .values(payload)
        )
        db.session.execute(update_stmt)
        db.session.commit()
        cache.delete("all-rm-category")
        return APIResponse.respond(
            {"message": "Raw material category updated successfully"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_category_resources.route("/rm/list", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=900, key_prefix="all-rm-category")
def list_rm_category(user_id, user_role):
    """List all raw material categories."""
    try:
        categories = RawMaterialCategory.get_all()
        if not categories:
            return APIResponse.respond({"message": "no RM Categories in database"}, 204)
        return APIResponse.respond(raw_material_categories_schema.dump(categories), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
