from core import db
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.main_product_type import MainProductType
from flask import Blueprint, request

from .schemas import main_product_type_schema, main_product_types_schema

main_product_type_resources = Blueprint("main_product_type_resources", __name__)


@main_product_type_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([7])
def create(user_id, user_role):
    payload = request.get_json()
    name = payload.get("name")
    prefix_code = payload.get("prefix_code", "")
    description = payload.get("description", "")
    requires_hyphen = payload.get("requires_hyphen", True)
    requires_barcode = payload.get("requires_barcode", True)
    is_finished_good_need_approval = payload.get("is_finished_good_need_approval", True)

    if not name:
        return APIResponse.respond({"message": "name is required"}, 400)

    if MainProductType.get_by_name(name):
        return APIResponse.respond({"message": f"name: {name} already exists"}, 409)

    try:
        main_type = MainProductType(
            name=name,
            prefix_code=prefix_code,
            description=description,
            requires_hyphen=requires_hyphen,
            requires_barcode=requires_barcode,
            is_finished_good_need_approval=is_finished_good_need_approval,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(main_type)
        db.session.commit()
        return APIResponse.respond(main_product_type_schema.dump(main_type), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@main_product_type_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([7])
def edit(user_id, user_role):
    payload = request.get_json()
    type_id = payload.get("id")

    if not type_id:
        return APIResponse.respond({"message": "id is required"}, 400)

    main_type = MainProductType.get_by_id(type_id)
    if not main_type:
        return APIResponse.respond({"message": "MainProductType does not exist"}, 404)

    try:
        if "name" in payload:
            name = payload["name"]
            existing = MainProductType.get_by_name(name)
            if existing and existing.id != type_id:
                return APIResponse.respond(
                    {"message": f"name: {name} already exists"}, 409
                )
            main_type.name = name

        if "prefix_code" in payload:
            main_type.prefix_code = payload["prefix_code"]

        if "description" in payload:
            main_type.description = payload["description"]

        if "requires_hyphen" in payload:
            main_type.requires_hyphen = payload["requires_hyphen"]

        if "requires_barcode" in payload:
            main_type.requires_barcode = payload["requires_barcode"]

        if "is_finished_good_need_approval" in payload:
            main_type.is_finished_good_need_approval = payload[
                "is_finished_good_need_approval"
            ]

        main_type.updated_by = user_id
        db.session.commit()
        return APIResponse.respond(main_product_type_schema.dump(main_type), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@main_product_type_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([7])
def delete(user_id, user_role):
    payload = request.get_json()
    type_id = payload.get("id")

    main_type = MainProductType.get_by_id(type_id)
    if not main_type:
        return APIResponse.respond({"message": "MainProductType does not exist"}, 404)

    try:
        db.session.delete(main_type)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"MainProductType {main_type.name} deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@main_product_type_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
def list_all(user_id, user_role):
    try:
        types = MainProductType.get_all()
        return APIResponse.respond(main_product_types_schema.dump(types), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@main_product_type_resources.route("/next-sku", methods=["GET"], strict_slashes=False)
@check_jwt
def get_next_sku(user_id, user_role):
    """Preview the next auto-generated SKU for a given main type + category."""
    main_type_id = request.args.get("main_type_id", type=int)
    category_id = request.args.get("category_id", type=int)
    is_kid = request.args.get("is_kid", "false").lower() == "true"
    size_id = request.args.get("size_id", type=int)

    if not main_type_id or not category_id:
        return APIResponse.respond(
            {"message": "main_type_id and category_id are required"}, 400
        )

    try:
        from core.models.product.category_sequence import CategorySequence
        from core.models.product.category.category import productCategory
        from core.models.product.size import Size
        from core.models.product.product import TypeEnum

        main_type = MainProductType.get_by_id(main_type_id)
        category = productCategory.get_by_id(category_id)
        size = Size.get_by_id(size_id) if size_id else None

        if not main_type:
            return APIResponse.respond({"message": "MainProductType not found"}, 404)
        if not category:
            return APIResponse.respond({"message": "Category not found"}, 404)

        # For packaging, all main types share the same sequence (Commercial)
        seq_main_type_id = main_type_id
        if category.type == TypeEnum.packaging:
            commercial_type = MainProductType.query.filter(
                db.func.lower(MainProductType.name) == "commercial"
            ).first()
            if commercial_type:
                seq_main_type_id = commercial_type.id

        next_seq = CategorySequence.get_next_sequence_number(
            category_id, seq_main_type_id
        )
        prefix = main_type.prefix_code or ""
        cat_code = category.three_letter_code or (
            category.code[:3].upper() if category.code else "XXX"
        )

        kid_code = "K" if is_kid else ""
        size_code = (
            size.code or (size.name[:1].upper() if size and size.name else "")
            if size
            else ""
        )

        hyphen = "-" if main_type.requires_hyphen else ""

        # Format: [MainTypePrefix][CategoryCode][Kid][Size]-[Sequence]
        if category.type == TypeEnum.packaging:
            suggested_sku = f"P{cat_code}{next_seq:04d}"
        else:
            suggested_sku = (
                f"{prefix}{cat_code}{kid_code}{size_code}{hyphen}{next_seq:04d}"
            )

        # Self-healing: if suggested_sku already exists in Product table, advance until unique
        from core.models.product.product import Product

        while Product.query.filter_by(sku=suggested_sku).first():
            next_seq += 1
            if category.type == TypeEnum.packaging:
                suggested_sku = f"P{cat_code}{next_seq:04d}"
            else:
                suggested_sku = (
                    f"{prefix}{cat_code}{kid_code}{size_code}{hyphen}{next_seq:04d}"
                )

        # Sync back to CategorySequence if it was behind
        seq_record = CategorySequence.get_sequence(category_id, seq_main_type_id)
        if seq_record.last_sequence < next_seq - 1:
            seq_record.last_sequence = next_seq - 1
            db.session.commit()

        return APIResponse.respond(
            {
                "suggested_sku": suggested_sku,
                "next_sequence": next_seq,
                "prefix": prefix,
                "cat_code": cat_code,
                "kid_code": kid_code,
                "size_code": size_code,
                "requires_hyphen": main_type.requires_hyphen,
                "requires_barcode": main_type.requires_barcode,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
