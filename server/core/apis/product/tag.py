from core import db, cache
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.product import Product, ProductTag
from core.models.product.tag import Tag
from flask import Blueprint, request
from sqlalchemy import update, distinct
from sqlalchemy.orm import joinedload

from .schemas import tag_schema, tags_schema

product_tag_resources = Blueprint("product_tag_resources", __name__)


@product_tag_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new tag."""
    payload = request.get_json()
    name = payload["name"]
    owners = payload.get("owners")
    if Tag.get_by_name(name):
        return APIResponse.respond({"message": f"name: {name} already exists"}, 403)
    try:
        product_tag = Tag(
            name=name,
            owners=owners,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(product_tag)
        db.session.commit()
        created_tag = {
            "id": product_tag.id,
            "name": product_tag.name,
            "owners": product_tag.owners,
        }
        cache.delete("all_tags")
        cache.delete("all_owners")
        return APIResponse.respond(created_tag, 200)
    except Exception as e:
        cache.delete("all_tags")
        cache.delete("all_owners")
        HDCoError.server_error(rollback_db=True, error=e)


@product_tag_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing tag."""
    payload = request.get_json()
    product_tag_id = payload["id"]
    if not Tag.get_by_id(product_tag_id):
        return APIResponse.respond({"message": "tag does not exist"}, 403)
    payload.pop("id")
    payload["updated_by"] = user_id
    try:
        prdouct_tag_update = update(Tag).where(Tag.id == product_tag_id).values(payload)
        db.session.execute(prdouct_tag_update)
        db.session.commit()
        cache.delete("all_tags")
        cache.delete("all_owners")
        return APIResponse.respond(
            {"message": "tag updated successfully"},
            code=200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_tag_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a tag."""
    product_tag_id = request.get_json()["id"]
    tag = Tag.get_by_id(product_tag_id)
    # TODO check wheather a product has this tag if yes return error
    try:
        if not tag:
            return APIResponse.respond({"message": "tag does not exist"}, 403)
        db.session.delete(tag)
        db.session.commit()
        return APIResponse.respond({"message": f"tag: {tag.name} is deleted"}, 200)
    except Exception as e:
        cache.delete("all_tags")
        cache.delete("all_owners")
        HDCoError.server_error(rollback_db=True, error=e)


@product_tag_resources.route("/owners", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=3600, key_prefix="all_owners")
def get_all_owners(user_id, user_role):
    """Gets a unique list of all owners from the tags table."""
    try:
        # Query for distinct owner names, filtering out any that are null or empty
        owners_query = (
            db.session.query(Tag.owners)
            .filter(Tag.owners.isnot(None), Tag.owners != "")
            .distinct()
        )
        owners = owners_query.all()
        # Flatten the list of tuples (e.g., [('John',), ('Preksha',)]) into a simple list
        owner_list = [owner[0] for owner in owners]
        return APIResponse.respond(owner_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_tag_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=3600, key_prefix="all_tags")
def list_tag(user_id, user_role):
    """List all tags."""
    try:
        tags = Tag.get_all()
        if not tags:
            return APIResponse.respond({"message": "no tag in database"}, 204)
        tags_data = [
            {"id": tag.id, "name": tag.name, "owners": tag.owners} for tag in tags
        ]
        return APIResponse.respond({"tags": tags_data}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_tag_resources.route("/by_owner", methods=["GET"])
@cache.cached(timeout=3600)
@check_jwt
def get_collections_by_owner(user_id, user_role):
    """Gets all collections for a specific owner."""
    owner_name = request.args.get("owner_name", type=str)
    if not owner_name:
        return APIResponse.respond({"message": "owner_name parameter is required"}, 400)

    try:
        # Assuming you have a simple tags_schema for serialization
        from .schemas import tags_schema

        collections = Tag.query.filter(Tag.owners == owner_name).all()
        if not collections:
            return APIResponse.respond([], 204)  # Return empty list if none found
        return APIResponse.respond(tags_schema.dump(collections), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_tag_resources.route("/assign-tags", methods=["POST"])
@check_jwt
@role_required([1, 2, 7])
def assign_tags(user_id, user_role):
    """Assign new tags to m2m field product-tags."""
    payload = request.get_json()

    product_id = payload.get("product_id")
    tag_ids = payload.get("tag_ids")

    if not product_id or not isinstance(tag_ids, list):
        return APIResponse.respond({"error": "Invalid input"}, 400)

    product = Product.get_by_id(product_id)
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)

    tags = Tag.query.filter(Tag.id.in_(tag_ids)).all()
    if len(tags) != len(tag_ids):
        return APIResponse.respond({"error": "One or more tag_ids are invalid"}, 400)
    try:
        product.tags = tags  # Add new tags
        db.session.commit()

        return APIResponse.respond(
            {"message": "Tags assigned to product successfully"}, 200
        )
    except Exception as e:
        cache.delete("all_tags")
        cache.delete("all_owners")
        HDCoError.server_error(rollback_db=True, error=e)


@product_tag_resources.route("/<int:product_id>", methods=["GET"], strict_slashes=False)
@check_jwt
def get_tags_for_product(user_id, user_role, product_id):
    """List all tags to m2m field product-tags."""
    # product = Product.query.get(product_id)
    product = Product.query.options(
        joinedload(Product.tag_links).joinedload(ProductTag.tag)
    ).get(product_id)
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)

    tags = [
        {"id": tag.id, "name": tag.name, "owners": tag.owners} for tag in product.tags
    ]

    return APIResponse.respond(
        {"product_id": product.id, "product_name": product.name, "tags": tags},
        200,
    )
