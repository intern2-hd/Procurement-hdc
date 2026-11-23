import datetime
import re
from sqlalchemy.orm import joinedload
from core.models.product.category_sequence import CategorySequence
from core.models.product.main_product_type import MainProductType
from core.models.product.category.category import productCategory
from core.models.product.BOMMaterial import BOMMaterial

from core import db, cache
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.libs.api import require_api_key, require_stock_upload_api_key
from core.models.product.product import (
    Product,
    ProductFabric,
    ProductTag,
    TypeEnum,
    ProductProcurementType,
)
from core.models.product.tag import Tag
from flask import Blueprint, request, url_for

from core.libs.bulk_import import bulk_import_products
from core.libs.bulk_export import bulk_export_products
from core.libs.bulk_stock_update import bulk_update_stock_levels
from core.models.product.product import ProductPreferredVendor

from .schemas import product_schema, products_schema, sku_products_schema

from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)
from core.libs.helpers import safe_filename, get_ist_now
import os

from uuid import uuid4
import os
import io
import pandas as pd

product_resources = Blueprint("product_resources", __name__)


@product_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new product using the request."""
    bombing_data = []
    files = []
    if request.is_json:
        payload = request.get_json()
    else:
        import json

        payload_str = request.form.get("productData")
        if not payload_str:
            return APIResponse.respond({"message": "productData is required"}, 400)
        payload = json.loads(payload_str)
        bombing_data_str = request.form.get("bombingData")
        if bombing_data_str:
            bombing_data = json.loads(bombing_data_str)
        files = request.files.getlist("images")

    print(payload)

    # Required fields
    sku = payload.get("sku")
    barcode = payload.get("barcode")
    # name = payload.get("name")
    # image_url = payload.get("image_url", "")
    # mrp = payload.get("mrp")
    # asp = payload.get("asp")
    main_type_id = payload.get("main_product_type_id")
    category_id = payload.get("category")

    # If the product type is anything other than Finished Goods, default the main product type as 'commercial'
    product_type = payload.get("type")
    is_fg = False
    if product_type:
        if isinstance(product_type, str):
            is_fg = product_type.lower() in ("finished_goods", "finished goods")
        elif isinstance(product_type, TypeEnum):
            is_fg = product_type == TypeEnum.finished_goods

    if product_type and not is_fg and not main_type_id:
        commercial_type = MainProductType.query.filter(
            db.func.lower(MainProductType.name) == "commercial"
        ).first()
        if commercial_type:
            main_type_id = commercial_type.id
            payload["main_product_type_id"] = commercial_type.id

    # Handle sequence logic if we have both type and category
    if main_type_id and category_id:
        main_type = MainProductType.get_by_id(main_type_id)
        category = productCategory.get_by_id(category_id)

        if main_type and category:
            # For packaging, all main types share the same sequence (Commercial)
            seq_main_type_id = main_type_id
            if category.type == TypeEnum.packaging:
                commercial_type = MainProductType.query.filter(
                    db.func.lower(MainProductType.name) == "commercial"
                ).first()
                if commercial_type:
                    seq_main_type_id = commercial_type.id

            seq_record = CategorySequence.get_sequence(category_id, seq_main_type_id)

            if not sku:
                # Generate new SKU if none provided
                next_seq = seq_record.last_sequence + 1
                seq_record.last_sequence = next_seq

                prefix = main_type.prefix_code or ""
                cat_code = category.three_letter_code or (
                    category.code[:3].upper() if category.code else "XXX"
                )

                if category.type == TypeEnum.packaging:
                    prefix = "P"
                    sku = f"{prefix}{cat_code}{next_seq:04d}"
                else:
                    sku = f"{prefix}{cat_code}-{next_seq:04d}"

                # Ensure generated SKU is truly unique
                while Product.query.filter_by(sku=sku).first():
                    next_seq += 1
                    seq_record.last_sequence = next_seq
                    if category.type == TypeEnum.packaging:
                        sku = f"P{cat_code}{next_seq:04d}"
                    else:
                        sku = f"{prefix}{cat_code}-{next_seq:04d}"

                payload["sku"] = sku
            else:
                # If SKU is provided, check if we need to advance the sequence
                # Look for a 4-digit number at the end of the SKU (handles both hyphenated and non-hyphenated formats)
                match = re.search(r"(\d{4})$", sku)
                if match:
                    provided_seq = int(match.group(1))
                    if provided_seq > seq_record.last_sequence:
                        seq_record.last_sequence = provided_seq
        elif not sku:
            return APIResponse.respond(
                {
                    "message": "sku is required or valid main_product_type and category must be provided"
                },
                400,
            )
    elif not sku:
        return APIResponse.respond({"message": "sku is required"}, 400)

    print(f"sku: {sku}, barcode: {barcode}")

    if Product.get_by_barcode(barcode) and barcode != None:
        return APIResponse.respond(
            {"message": f"Barcode: {barcode} already exists"}, 409
        )
    elif Product.get_by_sku(sku):
        return APIResponse.respond({"message": f"sku: {sku} already exists"}, 409)
    try:
        # Set defaults for newly removed mandatory requirements
        if payload.get("moq") is None:
            payload["moq"] = 50
        if payload.get("vendor_lead_time") is None:
            payload["vendor_lead_time"] = 5

        # List of valid columns to dynamically set
        model_fields = {
            column.name
            for column in Product.__table__.columns
            if column.name not in ("id", "created_by", "updated_by", "created_at")
        }

        # Initialize product with required fields
        product = Product(
            sku=sku,
            created_by=user_id,
            updated_by=user_id,
            min_batch_qty=payload.get("min_batch_qty", 1),
        )

        # Map frontend field names to DB column names
        field_alias_map = {
            "rm_type": "rawmaterial_type",
            "rm_shape": "shape_design",
        }

        for frontend_key, db_key in field_alias_map.items():
            if frontend_key in payload:
                payload[db_key] = payload.pop(frontend_key)

        # Dynamically set all other allowed fields from payload
        for key, value in payload.items():
            if key in model_fields and hasattr(product, key):
                # Convert "null"/"" to None for database compatibility
                if isinstance(value, str) and value.lower() == "null":
                    value = None
                elif value == "":
                    value = None

                # Ensure we don't save empty strings for numeric fields
                if key == "min_batch_qty" and (value is None or value == ""):
                    setattr(product, key, 1)
                else:
                    setattr(product, key, value)

        # Auto-compute cop and landing_price from breakdown if purchase_unit_rate is provided and > 0
        p_rate = getattr(product, "purchase_unit_rate", None)
        if p_rate is not None and float(p_rate or 0) > 0:
            p_val = float(product.purchase_unit_rate or 0)
            p_gst = float(product.purchase_gst_pct or 18)
            s_val = float(product.shipping_unit_rate or 0)
            s_gst = float(product.shipping_gst_pct or 18)
            l_val = float(product.labor_unit_rate or 0)
            l_gst = float(product.labor_gst_pct or 18)

            computed_cop = round(p_val + s_val + l_val, 2)
            computed_gst = round((p_val * p_gst / 100) + (s_val * s_gst / 100) + (l_val * l_gst / 100), 2)
            product.cop = computed_cop
            product.landing_price = round(computed_cop + computed_gst, 2)

        # Default main_product_type_id to 'commercial' (case-insensitive name match) if not provided
        if not product.main_product_type_id:
            commercial_type = MainProductType.query.filter(
                db.func.lower(MainProductType.name) == "commercial"
            ).first()
            if commercial_type:
                product.main_product_type_id = commercial_type.id

        # Enforce approval business rules:
        # Only Finished Goods that are configured to require approval (based on their main product type) start as False.
        # All other products/types are auto-approved upon creation.
        is_fg = False
        if product.type:
            if isinstance(product.type, str):
                is_fg = product.type.lower() == "finished_goods"
            elif isinstance(product.type, TypeEnum):
                is_fg = product.type == TypeEnum.finished_goods

        needs_approval = False
        if is_fg:
            main_type = (
                MainProductType.get_by_id(product.main_product_type_id)
                if product.main_product_type_id
                else None
            )
            if main_type is None or main_type.is_finished_good_need_approval:
                needs_approval = True

        if needs_approval:
            product.is_product_approved = False
            product.approved_by_id = None
            product.approved_at = None
        else:
            product.is_product_approved = True
            product.approved_by_id = user_id
            product.approved_at = get_ist_now()

        db.session.add(product)
        db.session.flush()  # Ensure `product.id` is available before M2M inserts

        # Handle BOM
        if bombing_data:
            from core.models.product.BOMMaterial import BOMMaterial

            # Bundle Validation
            if product.is_bundle:
                incoming_skus = {
                    item.get("sku") for item in bombing_data if item.get("sku")
                }
                if incoming_skus:
                    unapproved_skus = (
                        db.session.query(Product.sku)
                        .filter(
                            Product.sku.in_(incoming_skus),
                            Product.is_product_approved == False,
                        )
                        .all()
                    )
                    if unapproved_skus:
                        db.session.rollback()
                        unapproved_list = [sku for (sku,) in unapproved_skus]
                        return APIResponse.respond(
                            {
                                "message": f"The following components are not approved and cannot be added to a bundle BOM: {', '.join(unapproved_list)}"
                            },
                            400,
                        )

            seen_skus = set()
            initial_bom_events = []
            for item in bombing_data:
                comp_sku = item.get("sku")
                if not comp_sku:
                    continue
                if comp_sku in seen_skus:
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": f"Component {comp_sku} already exists in BOM"},
                        400,
                    )
                seen_skus.add(comp_sku)

                comp_product = Product.get_by_sku(comp_sku)
                if not comp_product:
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": f"SKU '{comp_sku}' not found"}, 404
                    )

                if product.is_bundle:
                    allowed_types = [
                        TypeEnum.finished_goods.value,
                        TypeEnum.packaging.value,
                        TypeEnum.semi_finished.value,
                        TypeEnum.raw_material.value,
                    ]
                    if (
                        comp_product.type
                        and comp_product.type.value not in allowed_types
                    ):
                        db.session.rollback()
                        return APIResponse.respond(
                            {
                                "message": f"Bundle component '{comp_sku}' must be FG, Packaging, SFG, or RM"
                            },
                            400,
                        )

                qty = item.get("quantity")
                if qty is None:
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": f"Missing quantity for SKU '{comp_sku}'"}, 400
                    )
                try:
                    qty = float(qty)
                except (TypeError, ValueError):
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": f"Quantity must be a number for SKU '{comp_sku}'"},
                        400,
                    )
                uom = item.get("unit_of_measure") or comp_product.unit_of_measure
                raw_level = item.get("level")
                try:
                    level_val = int(raw_level) if raw_level is not None and str(raw_level).strip() != "" else 1
                except (ValueError, TypeError):
                    level_val = 1
                bom_material = BOMMaterial(
                    parent_id=product.id,
                    component_id=comp_product.id,
                    qty_per_unit=qty,
                    uom=uom,
                    level=level_val,
                    created_by=user_id,
                    created_at=get_ist_now(),
                )
                db.session.add(bom_material)

                initial_bom_events.append({
                    "parent_id": product.id,
                    "parent_sku": product.sku,
                    "component_id": comp_product.id,
                    "component_sku": comp_product.sku,
                    "component_name": comp_product.name,
                    "action": "CREATED",
                    "action_source": "Product Master Create",
                    "performed_by": user_id,
                    "new_data": {
                        "qty_per_unit": qty,
                        "uom": uom,
                        "level": level_val,
                    },
                    "remarks": "Initial BOM configured during Product Creation",
                })

            if initial_bom_events:
                from core.libs.bom_history import record_bom_events_bulk
                record_bom_events_bulk(initial_bom_events)

            product.is_bom_approved = True
            product.bom_approved_by = user_id
            product.bom_approved_at = get_ist_now()
            product.has_bom = True

        # Handle Images
        if files:
            from core.libs.azure_blob import upload_file
            from PIL import Image

            UPLOAD_FOLDER = os.path.join(os.getcwd(), "upload")
            os.makedirs(UPLOAD_FOLDER, exist_ok=True)

            new_blobs = []
            for file in files:
                if file and "." in file.filename:
                    unique_name = f"{uuid4().hex}.webp"
                    temp_path = os.path.join(UPLOAD_FOLDER, unique_name)

                    img = Image.open(file).convert("RGB")
                    max_width = 1200
                    if img.width > max_width:
                        w_percent = max_width / float(img.width)
                        new_height = int((float(img.height) * float(w_percent)))
                        img = img.resize(
                            (max_width, new_height), Image.Resampling.LANCZOS
                        )

                    img.save(temp_path, "WEBP", quality=75, optimize=True)
                    blob_name = f"product-images/{product.sku}/{unique_name}"
                    uploaded_blob = upload_file(blob_name, temp_path)
                    new_blobs.append(uploaded_blob)
                    os.remove(temp_path)

            if new_blobs:
                images_to_keep = new_blobs[:3]
                if len(images_to_keep) > 0:
                    product.image_url = images_to_keep[0]
                if len(images_to_keep) > 1:
                    product.final_image_url = ",".join(images_to_keep[1:])

        # is_bundle = payload.get("is_bundle", False)
        # if is_bundle:
        #     # For a newly created bundle, we rely on the EDIT endpoint to enforce BOM presence,
        #     # but we can prevent creating a bundle product that is NOT a Finished Good itself
        #     # (though the model structure suggests the bundle is a 'Product', usually a Finished Good).
        #     # The more critical check is in /edit when status changes or when BOM is added/modified.
        #     pass

        # Handle Many-to-Many: Tags
        tag_ids = payload.get("tagIds", [])
        for tid in tag_ids:
            db.session.add(ProductTag(product_id=product.id, tag_id=tid))

            # Handle Many-to-Many: Preferred Vendors
        vendor_ids = payload.get("preferred_vendor_ids", [])
        for vid in vendor_ids:
            db.session.add(ProductPreferredVendor(product_id=product.id, vendor_id=vid))

        # Handle Many-to-Many: Procurement Types
        procurement_type_ids = payload.get("procurement_type_ids", [])
        for pt_id in procurement_type_ids:
            db.session.add(
                ProductProcurementType(product_id=product.id, procurement_type_id=pt_id)
            )

        # Track approval events before commit to capture history
        try:
            from core.libs.approval_tracking import track_product_approval_events

            track_product_approval_events(product, user_id)
        except Exception as track_err:
            print(f"Tracking error: {str(track_err)}")

        db.session.commit()
        cache.clear()

        # Trigger smart SKU creation notifications
        try:
            from core.libs.product_email import send_smart_product_notification

            send_smart_product_notification(product.id, is_creation=True)
        except Exception as mail_err:
            print(f"Non-blocking SKU creation mail error: {str(mail_err)}")

        return APIResponse.respond(product_schema.dump(product), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


import re


@product_resources.route("/rm-list-fast", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def list_rm_fast(user_id, user_role):
    """Optimized API to get RM list + next sequence."""
    category_id = request.args.get("category_id")
    if not category_id:
        return APIResponse.respond({"message": "rm_category_id is required"}, 400)

    try:
        # Call the fast model method
        data = Product.get_raw_materials_fast(category_id=int(category_id))
        print("raw data..........", data)

        if not data["products"]:
            return APIResponse.respond({"products": [], "next_sequence": "001"}, 200)

        return APIResponse.respond(data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing product, using id."""
    payload = request.get_json()
    print("Product payload", payload)
    product_id = payload.get("id")
    if not product_id:
        return APIResponse.respond({"message": "Product ID is required"}, 400)

    product = Product.get_by_id(product_id)
    if not product:
        return APIResponse.respond({"message": "Product does not exist"}, 404)

    # Capture state before edits
    was_approved = product.is_product_approved
    from core.libs.product_email import get_pending_stage_info

    stage_before, _ = get_pending_stage_info(product)

    payload.pop("id", None)
    payload["updated_by"] = user_id

    # Map frontend field names to DB column names
    field_alias_map = {
        "rm_type": "rawmaterial_type",
        "rm_shape": "shape_design",
    }

    for frontend_key, db_key in field_alias_map.items():
        if frontend_key in payload:
            payload[db_key] = payload.pop(frontend_key)

    # --- Step 1: Filter out only column fields ---
    column_keys = {col.name for col in Product.__table__.columns}
    column_data = {k: v for k, v in payload.items() if k in column_keys}

    column_data.pop("is_bom_approved", None)
    column_data.pop("bom_approved_by", None)
    column_data.pop("bom_approved_at", None)
    column_data.pop("has_bom", None)

    # --- Step 1.5: Convert "null"/"" to None for DB compatibility ---
    for key in column_data:
        if isinstance(column_data[key], str) and column_data[key].lower() == "null":
            column_data[key] = None
        elif column_data[key] == "":
            column_data[key] = None

    # --- NEW: Ensure min_batch_qty is never null/zero ---
    if "min_batch_qty" in column_data:
        val = column_data["min_batch_qty"]
        if val is None or (isinstance(val, (int, float)) and val <= 0):
            column_data["min_batch_qty"] = 1

        # Auto-compute cop and landing_price from breakdown if purchase_unit_rate is provided and > 0
        p_rate = column_data.get("purchase_unit_rate", product.purchase_unit_rate)
        if p_rate is not None and float(p_rate or 0) > 0:
            p_val = float(p_rate or 0)
            p_gst = float(column_data.get("purchase_gst_pct", product.purchase_gst_pct) or 18)
            s_val = float(column_data.get("shipping_unit_rate", product.shipping_unit_rate) or 0)
            s_gst = float(column_data.get("shipping_gst_pct", product.shipping_gst_pct) or 18)
            l_val = float(column_data.get("labor_unit_rate", product.labor_unit_rate) or 0)
            l_gst = float(column_data.get("labor_gst_pct", product.labor_gst_pct) or 18)

            computed_cop = round(p_val + s_val + l_val, 2)
            computed_gst = round((p_val * p_gst / 100) + (s_val * s_gst / 100) + (l_val * l_gst / 100), 2)
            column_data["cop"] = computed_cop
            column_data["landing_price"] = round(computed_cop + computed_gst, 2)

    try:
        # --- Check Pricing Condition for Approval ---
        is_approval_request = (
            column_data.get("is_product_approved", False) and not was_approved
        )
        if is_approval_request and int(user_role) != 7:
            asp_val = float(column_data.get("asp") or product.asp or 0)
            cop_val = float(column_data.get("cop") or product.cop or 0)
            comp_price = float(
                column_data.get("competitor_price") or product.competitor_price or 0
            )

            if not (asp_val > cop_val * 4 and asp_val < comp_price):
                return APIResponse.respond(
                    {
                        "message": "Pricing Conditions Not Met. ASP must be > COP*4 and < Competitor Price. Please get management approval."
                    },
                    400,
                )

        # --- Step 2: Update basic fields using ORM ---
        for key, value in column_data.items():
            setattr(product, key, value)

        is_bundle_intended = column_data.get("is_bundle", product.is_bundle)
        if is_bundle_intended:
            has_new_bom = (
                BOMMaterial.query.filter_by(parent_id=product.id).first() is not None
            )

            if not has_new_bom:
                db.session.rollback()
                return APIResponse.respond(
                    {
                        "message": "Bundle product must have at least one component (BOM entry)."
                    },
                    400,
                )

            # Bundles can now contain any component type including Raw Materials and Semi-Finished Goods.
            pass

        # --- Step 3: Handle relationships separately ---
        new_links = []

        if "tagIds" in payload:
            from core.models.product.tag import Tag

            tags = Tag.query.filter(Tag.id.in_(payload["tagIds"])).all()
            product.tag_links = [ProductTag(tag=t) for t in tags]

        if "preferred_vendor_ids" in payload:
            from core.models.user.user import User

            new_vendor_ids = payload["preferred_vendor_ids"]

            ProductPreferredVendor.query.filter_by(product_id=product.id).delete()
            new_links = []
            if new_vendor_ids:
                vendors = User.query.filter(User.id.in_(new_vendor_ids)).all()
                new_links = [
                    ProductPreferredVendor(product=product, vendor=v) for v in vendors
                ]

        db.session.add_all(new_links)

        if "procurement_type_ids" in payload:
            from core.models.product.product import ProcurementType

            new_procurement_type_ids = payload["procurement_type_ids"]

            ProductProcurementType.query.filter_by(product_id=product.id).delete()

            new_procurement_links = []
            if new_procurement_type_ids:
                procurement_types = ProcurementType.query.filter(
                    ProcurementType.id.in_(new_procurement_type_ids)
                ).all()

                new_procurement_links = [
                    ProductProcurementType(product=product, procurement_type=pt)
                    for pt in procurement_types
                ]

            db.session.add_all(new_procurement_links)

        # Track approval events before commit to capture history
        try:
            from core.libs.approval_tracking import track_product_approval_events

            track_product_approval_events(product, user_id)
        except Exception as track_err:
            print(f"Tracking error: {str(track_err)}")

        db.session.commit()
        cache.clear()

        # Trigger notifications based on approval or stage transition
        try:
            is_approved_now = product.is_product_approved
            if not was_approved and is_approved_now:
                from core.libs.product_email import send_product_approval_notification

                send_product_approval_notification(product.id)
            elif not is_approved_now:
                from core.libs.product_email import send_stage_transition_notification

                send_stage_transition_notification(product.id, stage_before)
        except Exception as mail_err:
            import logging

            logging.error(f"Non-blocking SKU edit mail trigger error: {str(mail_err)}")

        return APIResponse.respond(product_schema.dump(product), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route(
    "/transfer-to-commercial", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def transfer_to_commercial(user_id, user_role):
    payload = request.get_json()
    product_id = payload.get("id")

    if not product_id:
        return APIResponse.respond({"message": "Product ID is required"}, 400)

    product = Product.get_by_id(product_id)
    if not product:
        return APIResponse.respond({"message": "Product does not exist"}, 404)

    # Validation: Ensure it is a Sample (main_product_type_id == 7) or Customization (main_product_type_id == 3)
    if product.main_product_type_id not in (3, 7):
        return APIResponse.respond(
            {
                "message": "Only Sample or Customization products can be transferred."
            },
            400,
        )

    if not product.category:
        return APIResponse.respond(
            {"message": "Product category is required to generate commercial SKU sequence."},
            400,
        )

    try:
        from core.models.product.category_sequence import CategorySequence
        from core.models.product.main_product_type import MainProductType
        from core.models.product.category.category import productCategory
        from core.models.product.BOMMaterial import BOMMaterial

        commercial_type = MainProductType.get_by_id(2)
        if not commercial_type:
            return APIResponse.respond(
                {"message": "Commercial MainProductType (ID=2) not found"}, 404
            )

        sample_type = MainProductType.get_by_id(7)
        sample_prefix = (
            sample_type.prefix_code if sample_type and sample_type.prefix_code else "S"
        )
        customization_type = MainProductType.get_by_id(3)
        customization_prefix = (
            customization_type.prefix_code
            if customization_type and customization_type.prefix_code
            else "C"
        )
        commercial_prefix = commercial_type.prefix_code or ""

        source_type_name = (
            "Customization" if product.main_product_type_id == 3 else "Sample"
        )

        transferred_skus = []
        cloned_product_map = {}

        def clone_product_as_commercial(source_p, new_sku, is_main):
            now_time = helpers.get_ist_now()

            skip_cols = {
                "id",
                "sku",
                "main_product_type_id",
                "barcode",
                "fnsku",
                "asin",
                "blinkit_item_code",
                "swiggy_item_code",
                "myntra_sjit_style_id",
                "myntra_style_id",
                "nykaa_style_id",
                "nykaa_fashion_style_id",
                "created_at",
                "created_by",
                "updated_at",
                "updated_by",
                "is_product_approved",
                "approved_by_id",
                "approved_at",
                "requires_barcode_sku",
                "created_in_vinculum",
                "created_in_tally",
                "remark",
            }

            new_p = Product()
            for col in Product.__table__.columns:
                if col.name not in skip_cols:
                    setattr(new_p, col.name, getattr(source_p, col.name))

            new_p.sku = new_sku
            new_p.main_product_type_id = 2
            new_p.barcode = None
            new_p.created_in_vinculum = False
            new_p.created_in_tally = False
            new_p.created_by = user_id
            new_p.updated_by = user_id
            new_p.created_at = now_time
            new_p.updated_at = now_time

            # Preserve reference to source product in remark
            orig_remark = source_p.remark or ""
            ref_note = f"Created from {source_type_name} SKU: {source_p.sku}"
            new_p.remark = (
                f"{ref_note}. {orig_remark}".strip() if orig_remark else ref_note
            )

            if is_main:
                new_p.is_product_approved = False
                new_p.approved_by_id = None
                new_p.approved_at = None
                new_p.requires_barcode_sku = True
            else:
                new_p.is_product_approved = True
                new_p.approved_by_id = user_id
                new_p.approved_at = now_time
                new_p.requires_barcode_sku = False

            db.session.add(new_p)
            db.session.flush()

            # Copy M2M relationships
            # 1. Procurement types
            if hasattr(source_p, "procurement_type_links"):
                from core.models.product.procurement_type import (
                    ProductProcurementType,
                )

                for ptl in source_p.procurement_type_links:
                    db.session.add(
                        ProductProcurementType(
                            product_id=new_p.id,
                            procurement_type_id=ptl.procurement_type_id,
                        )
                    )

            # 2. Preferred vendors
            if hasattr(source_p, "preferred_vendor_links"):
                from core.models.product.product import ProductPreferredVendor

                for pvl in source_p.preferred_vendor_links:
                    db.session.add(
                        ProductPreferredVendor(
                            product_id=new_p.id,
                            vendor_id=pvl.vendor_id,
                        )
                    )

            # 3. Tags
            if hasattr(source_p, "tag_links"):
                from core.models.product.product import ProductTag

                for tl in source_p.tag_links:
                    db.session.add(
                        ProductTag(
                            product_id=new_p.id,
                            tag_id=tl.tag_id,
                        )
                    )

            # 4. Fabrics
            if hasattr(source_p, "fabric_links"):
                from core.models.product.product import ProductFabric

                for fl in source_p.fabric_links:
                    db.session.add(
                        ProductFabric(
                            product_id=new_p.id,
                            fabric_id=fl.fabric_id,
                        )
                    )

            # 5. Packaging
            if hasattr(source_p, "packaging_materials"):
                from core.models.product.product import ProductPackaging

                for pkg in source_p.packaging_materials:
                    db.session.add(
                        ProductPackaging(
                            parent_product_id=new_p.id,
                            packaging_sku_id=pkg.packaging_sku_id,
                            channel=pkg.channel,
                            quantity=pkg.quantity,
                        )
                    )

            return new_p

        def create_commercial_from_product(p, is_main=False, shared_seq=None):
            if p.id in cloned_product_map:
                return cloned_product_map[p.id], shared_seq

            # Only sample or customization are cloned to commercial
            if p.main_product_type_id not in (3, 7):
                return p, shared_seq

            old_sku = p.sku
            category_id = p.category
            if not category_id:
                return None, shared_seq

            category = productCategory.get_by_id(category_id)
            if not category:
                return None, shared_seq

            if shared_seq is None:
                seq_record = CategorySequence.get_sequence(category_id, 2)
                next_seq = seq_record.last_sequence + 1
                seq_record.last_sequence = next_seq
                shared_seq = next_seq
            else:
                next_seq = shared_seq

            cat_code = category.three_letter_code or (
                category.code[:3].upper() if category.code else "XXX"
            )

            old_prefix_part = (
                old_sku.split("-")[0] if "-" in old_sku else old_sku
            )

            target_prefix = (
                customization_prefix
                if p.main_product_type_id == 3
                else sample_prefix
            )

            # Safely remove the sample/customization prefix from the string before the category code
            # to handle cases like MSEBND -> MEBND (where 'S' is in the middle of the prefix)
            # or CBND -> BND, ECCLP -> ECLP, MCEBND -> MEBND
            if cat_code in old_prefix_part:
                pre_cat, post_cat = old_prefix_part.split(cat_code, 1)
                if target_prefix and target_prefix in pre_cat:
                    pre_cat = pre_cat.replace(target_prefix, "", 1)
                new_prefix_part = pre_cat + cat_code + post_cat
            else:
                if target_prefix and target_prefix in old_prefix_part:
                    new_prefix_part = old_prefix_part.replace(
                        target_prefix, "", 1
                    )
                else:
                    new_prefix_part = old_prefix_part

            new_sku = f"{commercial_prefix}{new_prefix_part}-{next_seq:04d}"

            # Ensure generated new_sku does not collide with existing SKUs
            while Product.get_by_sku(new_sku):
                next_seq += 1
                seq_record = CategorySequence.get_sequence(category_id, 2)
                seq_record.last_sequence = next_seq
                shared_seq = next_seq
                new_sku = f"{commercial_prefix}{new_prefix_part}-{next_seq:04d}"

            # Clone the product row as a new Commercial product
            new_p = clone_product_as_commercial(
                source_p=p,
                new_sku=new_sku,
                is_main=is_main,
            )
            cloned_product_map[p.id] = new_p
            transferred_skus.append((old_sku, new_sku))

            # Recursively copy/clone BOMs for this product
            boms = BOMMaterial.query.filter_by(parent_id=p.id).all()
            for bom in boms:
                comp = bom.component
                if not comp:
                    continue

                if comp.main_product_type_id in (3, 7):
                    # Child component is a Sample/Customization SFG -> recursively clone as commercial!
                    new_comp, shared_seq = create_commercial_from_product(
                        comp, is_main=False, shared_seq=shared_seq
                    )
                    if new_comp:
                        new_bom = BOMMaterial(
                            parent_id=new_p.id,
                            component_id=new_comp.id,
                            qty_per_unit=bom.qty_per_unit,
                            uom=bom.uom,
                            level=bom.level,
                            created_by=user_id,
                            created_at=helpers.get_ist_now(),
                        )
                        db.session.add(new_bom)
                else:
                    # Child component is Raw Material or existing Commercial -> link directly!
                    new_bom = BOMMaterial(
                        parent_id=new_p.id,
                        component_id=comp.id,
                        qty_per_unit=bom.qty_per_unit,
                        uom=bom.uom,
                        level=bom.level,
                        created_by=user_id,
                        created_at=helpers.get_ist_now(),
                    )
                    db.session.add(new_bom)

            if boms:
                new_p.has_bom = True
                new_p.is_bom_approved = True
                new_p.bom_approved_by = user_id
                new_p.bom_approved_at = helpers.get_ist_now()

            return new_p, shared_seq

        new_main_product, _ = create_commercial_from_product(
            product, is_main=True, shared_seq=None
        )

        if not new_main_product:
            db.session.rollback()
            return APIResponse.respond(
                {"message": "Failed to create commercial product from source product."},
                500,
            )

        db.session.commit()
        cache.clear()

        # Approval events tracking
        try:
            from core.libs.approval_tracking import track_product_approval_events

            track_product_approval_events(new_main_product, user_id)
        except Exception as track_err:
            print(f"Tracking error: {str(track_err)}")

        # Send mail notifications
        try:
            from core.libs.product_email import send_product_transfer_notification

            send_product_transfer_notification(
                transferred_skus, user_id, source_type=source_type_name
            )

            from core.libs.product_email import send_smart_product_notification

            send_smart_product_notification(new_main_product.id, is_creation=True)
        except Exception as mail_err:
            import logging

            logging.error(f"Transfer mail trigger error: {str(mail_err)}")

        from .schemas import product_schema

        return APIResponse.respond(
            {
                "message": f"Successfully created Commercial SKU from {source_type_name}",
                "transferred": [{"old": t[0], "new": t[1]} for t in transferred_skus],
                "product": product_schema.dump(new_main_product),
                "new_product_id": new_main_product.id,
                "new_sku": new_main_product.sku,
                "source_product_id": product.id,
                "source_sku": product.sku,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a product, using id."""
    product_id = request.get_json()["id"]
    product = Product.get_by_id(product_id)
    try:
        if not product:
            return APIResponse.respond({"message": "Product does not exist"}, 403)

        # Audit if this product is used as a component in any parent BOMs
        component_usages = BOMMaterial.query.filter_by(component_id=product.id).all()
        if component_usages:
            from core.libs.bom_history import record_bom_event
            for bm in component_usages:
                record_bom_event(
                    parent_id=bm.parent_id,
                    component_id=product.id,
                    component_sku=product.sku,
                    component_name=product.name,
                    action="DELETED",
                    action_source="Component Product Deleted from Product Master",
                    performed_by=user_id,
                    old_data={"qty_per_unit": bm.qty_per_unit, "uom": bm.uom, "level": bm.level},
                    remarks=f"Component product '{product.sku}' was deleted from Product Master",
                )

        db.session.delete(product)
        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {"message": f"product: {product.name} is deleted"}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route("/get", methods=["GET"], strict_slashes=False)
@check_jwt
def get(user_id, user_role):
    """Get a single product's details by ID."""
    product_id = request.args.get("id")
    try:
        product = Product.get_by_id(product_id)
        if not product:
            return APIResponse.respond({"message": "Product does not exist"}, 403)
        product_data = product_schema.dump(product)
        product_data["min_batch_qty"] = (
            product.min_batch_qty if product.min_batch_qty is not None else 1
        )
        product_data["preferred_vendor_ids"] = [v.id for v in product.preferred_vendors]
        product_data["procurement_type_ids"] = [
            pt.id for pt in product.procurement_types
        ]
        privileged_roles = [1, 7]

        # Check if the current user's role is NOT in the privileged list
        if user_role not in privileged_roles:
            # Define the sensitive fields you want to remove
            sensitive_fields = ["cop", "landing_price", "cogs"]

            # Loop through and remove each sensitive field from the data
            for field in sensitive_fields:
                product_data.pop(field, None)  # .pop() safely removes a key
        print(product_data)
        return APIResponse.respond(product_data, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 9])
@cache.cached(timeout=1800, key_prefix="all_products_v3", query_string=True)
def list_all_products(user_id, user_role):

    try:
        assembling_only = request.args.get("assembling_only", "false").lower() == "true"
        products = Product.get_all_sku_uom_fast(assembling_only=assembling_only)

        if not products:
            return APIResponse.respond({"message": "No Products in Database"}, 204)

        return APIResponse.respond(products, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


from core.libs.product_email import get_pending_stage_info
from core.libs.azure_blob import get_sas_url


@product_resources.route(
    "/pending-action-summary", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_pending_action_summary(user_id, user_role):
    """
    Returns a unique list of pending action keys (e.g. 'name_desc', 'pricing', etc.)
    that currently exist across all unapproved Finished Goods.
    """
    try:
        # Get all unapproved finished goods
        unapproved_fgs = Product.query.filter(
            Product.is_product_approved == False,
            db.cast(Product.type, db.String).ilike("%Finished%Goods%"),
        ).all()

        active_pending_keys = set()

        for p in unapproved_fgs:
            is_procured = (
                any(pt.procurement_type_id == 2 for pt in p.procurement_type_links)
                if p.procurement_type_links
                else False
            )
            is_in_house = (
                any(pt.procurement_type_id in [1, 3] for pt in p.procurement_type_links)
                if p.procurement_type_links
                else False
            )

            stage2_missing = False

            # Stage 2 checks
            if not p.procurement_type_links:
                active_pending_keys.add("procurement_type")
                stage2_missing = True
            if not p.name or not p.description:
                active_pending_keys.add("name_desc")
                stage2_missing = True
            if not p.mrp or not p.asp or not p.cop:
                active_pending_keys.add("pricing")
                stage2_missing = True
            if p.cogs is None or p.cogs <= 0:
                active_pending_keys.add("pricing")
                stage2_missing = True
            if p.requires_dimensions is not False:
                if (
                    not p.weight
                    or not p.height_dimension
                    or not p.length_dimension
                    or not p.width_dimension
                ):
                    active_pending_keys.add("dimensions")
                    stage2_missing = True

            if is_in_house and not p.min_batch_qty:
                active_pending_keys.add("min_batch")
                stage2_missing = True
            if is_in_house and not p.has_bom:
                active_pending_keys.add("bom")
                stage2_missing = True
            if not p.hsn:
                active_pending_keys.add("hsn")
                stage2_missing = True

            # Parallel checks
            if p.competitor_price is None:
                active_pending_keys.add("competitor_price")
            if p.min_launch_qty is None:
                active_pending_keys.add("min_launch_qty")

            packaging_bom_missing = False
            if p.is_bundle:
                from core.models.product.BOMMaterial import BOMMaterial
                from core.models.product.product import (
                    Product as ComponentProduct,
                    TypeEnum,
                )

                has_packaging_bom = (
                    BOMMaterial.query.join(
                        ComponentProduct,
                        BOMMaterial.component_id == ComponentProduct.id,
                    )
                    .filter(
                        BOMMaterial.parent_id == p.id,
                        ComponentProduct.type == TypeEnum.packaging,
                    )
                    .first()
                )

                if not has_packaging_bom:
                    active_pending_keys.add("packaging_bom")
                    packaging_bom_missing = True

            if stage2_missing:
                continue

            # Barcode check
            barcode_missing = False
            if p.requires_barcode_sku is not False and not p.barcode:
                active_pending_keys.add("barcode")
                barcode_missing = True

            if barcode_missing or packaging_bom_missing:
                continue

            # Stage 4 checks
            if not p.created_in_vinculum:
                active_pending_keys.add("vinculum")
            if not p.created_in_tally:
                active_pending_keys.add("tally")

        return APIResponse.respond({"active_actions": list(active_pending_keys)}, 200)

    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond(
            {"message": "Internal Server Error", "error": str(e)}, 500
        )


@product_resources.route("/", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=900, key_prefix="products", query_string=True)
def list_products(user_id, user_role):
    """List all products with optional search and pagination."""
    try:
        page = request.args.get("page", 1, type=int)
        per_page = request.args.get("per_page", 10, type=int)
        search_term = request.args.get("search", "", type=str).strip()
        main_type_id = request.args.get("main_type_id", None, type=int)
        product_type = request.args.get("type", None, type=str)
        category_ids = request.args.get("category_ids", "", type=str)
        rm_category_ids = request.args.get("rm_category_ids", "", type=str)
        is_approved = request.args.get("is_approved", None, type=str)
        approval_stage = request.args.get("approval_stage", None, type=str)
        year = request.args.get("year", None, type=int)
        month = request.args.get("month", None, type=int)
        pending_action = request.args.get("pending_action", None, type=str)

        # Validation for page and per_page
        if page < 1:
            return APIResponse.respond(
                {"message": "Page must be a positive integer."}, 400
            )

        if per_page < 1 or per_page > 100:
            return APIResponse.respond(
                {"message": "Per page must be between 1 and 100."}, 400
            )

        # Base query
        is_unapproved = (
            is_approved is not None and is_approved.lower() == "false"
        ) or approval_stage in ("pending", "ready")
        if is_unapproved:
            products_query = Product.query.options(
                joinedload(Product.main_product_type)
            ).order_by(db.desc(Product.created_at))
        else:
            products_query = Product.query.options(
                joinedload(Product.main_product_type)
            ).order_by(db.desc(Product.created_at))

        if main_type_id is not None:
            if main_type_id == -1:
                products_query = products_query.filter(
                    Product.main_product_type_id.is_(None)
                )
            else:
                products_query = products_query.filter(
                    Product.main_product_type_id == main_type_id
                )

        if product_type:
            if product_type.lower() == "none":
                products_query = products_query.filter(Product.type == None)
            else:
                try:
                    # Convert string like "Finished Goods" to the TypeEnum member
                    enum_val = TypeEnum(product_type)
                    products_query = products_query.filter(Product.type == enum_val)
                except ValueError:
                    pass

        if is_approved is not None:
            if is_approved.lower() == "true":
                products_query = products_query.filter(
                    Product.is_product_approved == True
                )
            elif is_approved.lower() == "false":
                products_query = products_query.filter(
                    Product.is_product_approved == False
                )

        if year:
            products_query = products_query.filter(
                db.extract("year", Product.created_at) == year
            )
        if month:
            products_query = products_query.filter(
                db.extract("month", Product.created_at) == month
            )

        # Define readiness conditions for staged filtering
        procured_cond = db.or_(
            db.not_(
                Product.procurement_type_links.any(
                    ProductProcurementType.procurement_type_id == 2
                )
            ),
            db.and_(
                Product.vendor_lead_time != None,
                Product.vendor_lead_time > 0,
                Product.moq != None,
                Product.moq > 0,
                Product.preferred_vendor_links.any(),
            ),
        )

        inhouse_cond = db.or_(
            db.not_(
                Product.procurement_type_links.any(
                    ProductProcurementType.procurement_type_id.in_([1, 3])
                )
            ),
            db.and_(
                db.and_(
                    Product.min_batch_qty != None,
                    Product.min_batch_qty > 0,
                ),
                Product.has_bom == True,
            ),
        )

        stage2_ready_conds = db.and_(
            Product.procurement_type_links.any(),
            Product.name != None,
            Product.name != "",
            Product.description != None,
            Product.description != "",
            Product.mrp != None,
            Product.mrp > 0,
            Product.asp != None,
            Product.asp > 0,
            Product.cogs != None,
            Product.cogs > 0,
            Product.cop != None,
            Product.cop > 0,
            db.or_(
                Product.requires_dimensions == False,
                db.and_(
                    Product.weight != None,
                    Product.weight > 0,
                    Product.height_dimension != None,
                    Product.height_dimension > 0,
                    Product.width_dimension != None,
                    Product.width_dimension > 0,
                    Product.length_dimension != None,
                    Product.length_dimension > 0,
                ),
            ),
            Product.hsn != None,
            procured_cond,
            inhouse_cond,
        )

        barcode_cond = db.or_(
            db.and_(Product.barcode != None, Product.barcode != ""),
            Product.requires_barcode_sku == False,
        )

        ComponentProduct = db.aliased(Product)
        packaging_bom_cond = db.or_(
            Product.is_bundle == False,
            db.session.query(BOMMaterial.id)
            .join(ComponentProduct, BOMMaterial.component_id == ComponentProduct.id)
            .filter(
                BOMMaterial.parent_id == Product.id,
                ComponentProduct.type == TypeEnum.packaging,
            )
            .exists(),
        )

        stage3_ready_conds = db.and_(
            stage2_ready_conds, barcode_cond, packaging_bom_cond
        )

        if pending_action:
            # Optimize: Pending actions only apply to unapproved finished goods
            products_query = products_query.filter(
                Product.is_product_approved == False,
                Product.type == TypeEnum.finished_goods,
            )

            if pending_action == "packaging_bom":
                products_query = products_query.filter(db.not_(packaging_bom_cond))
            elif pending_action == "name_desc":
                products_query = products_query.filter(
                    db.or_(
                        Product.name == None,
                        Product.name == "",
                        Product.description == None,
                        Product.description == "",
                    )
                )
            elif pending_action == "pricing":
                products_query = products_query.filter(
                    db.or_(
                        Product.mrp == None,
                        Product.mrp <= 0,
                        Product.asp == None,
                        Product.asp <= 0,
                        Product.cogs == None,
                        Product.cogs <= 0,
                        Product.cop == None,
                        Product.cop <= 0,
                    )
                )
            elif pending_action == "tags":
                products_query = products_query.filter(db.not_(Product.tag_links.any()))
            elif pending_action == "dimensions":
                products_query = products_query.filter(
                    db.and_(
                        Product.requires_dimensions != False,
                        db.or_(
                            Product.weight == None,
                            Product.weight <= 0,
                            Product.height_dimension == None,
                            Product.height_dimension <= 0,
                            Product.width_dimension == None,
                            Product.width_dimension <= 0,
                            Product.length_dimension == None,
                            Product.length_dimension <= 0,
                        ),
                    )
                )
            elif pending_action == "procurement_type":
                products_query = products_query.filter(
                    db.not_(Product.procurement_type_links.any())
                )
            elif pending_action == "vendor":
                products_query = products_query.filter(
                    db.and_(
                        Product.procurement_type_links.any(
                            ProductProcurementType.procurement_type_id == 2
                        ),
                        db.or_(
                            Product.vendor_lead_time == None,
                            Product.vendor_lead_time <= 0,
                            Product.moq == None,
                            Product.moq <= 0,
                            db.not_(Product.preferred_vendor_links.any()),
                        ),
                    )
                )
            elif pending_action == "bom":
                products_query = products_query.filter(
                    db.and_(
                        Product.procurement_type_links.any(
                            ProductProcurementType.procurement_type_id.in_([1, 3])
                        ),
                        db.not_(
                            db.session.query(BOMMaterial.id)
                            .filter(BOMMaterial.parent_id == Product.id)
                            .exists()
                        ),
                    )
                )
            elif pending_action == "min_batch":
                products_query = products_query.filter(
                    db.and_(
                        Product.procurement_type_links.any(
                            ProductProcurementType.procurement_type_id == 1
                        ),
                        db.or_(
                            Product.min_batch_qty == None, Product.min_batch_qty <= 0
                        ),
                    )
                )
            elif pending_action == "hsn":
                products_query = products_query.filter(Product.hsn == None)
            elif pending_action == "barcode":
                products_query = products_query.filter(
                    db.and_(
                        stage2_ready_conds,
                        Product.requires_barcode_sku != False,
                        db.or_(Product.barcode == None, Product.barcode == ""),
                    )
                )
            elif pending_action == "competitor_price":
                products_query = products_query.filter(Product.competitor_price == None)
            elif pending_action == "min_launch_qty":
                products_query = products_query.filter(Product.min_launch_qty == None)
            elif pending_action == "vinculum":
                products_query = products_query.filter(
                    db.and_(
                        stage3_ready_conds,
                        db.or_(
                            Product.created_in_vinculum == False,
                            Product.created_in_vinculum == None,
                        ),
                    )
                )
            elif pending_action == "tally":
                products_query = products_query.filter(
                    db.and_(
                        stage3_ready_conds,
                        db.or_(
                            Product.created_in_tally == False,
                            Product.created_in_tally == None,
                        ),
                    )
                )

        if approval_stage:
            # Enforce that only Finished Goods are included in the approval workflow tabs
            products_query = products_query.filter(
                Product.type == TypeEnum.finished_goods
            )

            # Core readiness conditions
            ready_conds = db.and_(
                stage3_ready_conds,
                Product.created_in_vinculum == True,
                Product.created_in_tally == True,
                Product.competitor_price != None,
                Product.min_launch_qty != None,
            )

            if approval_stage == "ready":
                products_query = products_query.filter(ready_conds)
            elif approval_stage == "pending":
                products_query = products_query.filter(db.not_(ready_conds))

        if category_ids:
            cat_id_list = []
            has_no_category = False
            for cid in category_ids.split(","):
                cid = cid.strip()
                if cid == "-1":
                    has_no_category = True
                elif cid.isdigit() or (cid.startswith("-") and cid[1:].isdigit()):
                    cat_id_list.append(int(cid))

            filter_conditions = []
            if cat_id_list:
                filter_conditions.append(Product.category.in_(cat_id_list))
            if has_no_category:
                filter_conditions.append(Product.category.is_(None))

            if filter_conditions:
                products_query = products_query.filter(db.or_(*filter_conditions))

        if rm_category_ids:
            rm_cat_id_list = []
            has_no_rm_category = False
            for cid in rm_category_ids.split(","):
                cid = cid.strip()
                if cid == "-1":
                    has_no_rm_category = True
                elif cid.isdigit() or (cid.startswith("-") and cid[1:].isdigit()):
                    rm_cat_id_list.append(int(cid))

            rm_filter_conditions = []
            if rm_cat_id_list:
                rm_filter_conditions.append(Product.rm_category_id.in_(rm_cat_id_list))
            if has_no_rm_category:
                rm_filter_conditions.append(Product.rm_category_id.is_(None))

            if rm_filter_conditions:
                products_query = products_query.filter(db.or_(*rm_filter_conditions))

        # Apply search filter if search term exists
        if search_term:
            products_query = (
                products_query.join(Product.tag_links, isouter=True)
                .join(ProductTag.tag, isouter=True)
                .filter(
                    db.or_(
                        Product.name.ilike(f"%{search_term}%"),
                        Product.sku.ilike(f"%{search_term}%"),
                        Tag.name.ilike(f"%{search_term}%"),
                        # Add more fields as needed
                    )
                )
                .distinct()
            )

        # Paginate
        paginated_products = products_query.paginate(
            page=page, per_page=per_page, error_out=False
        )

        if not paginated_products.items:
            return APIResponse.respond(
                {
                    "message": (
                        "Page number exceeds available pages"
                        if page > 1
                        else "No products match the search term."
                    )
                },
                404 if page > 1 else 204,
            )

        # Prepare response
        # Deduplicate by product ID
        unique_products = {
            product.id: product for product in paginated_products.items
        }.values()

        # Prepare response
        response = {
            "products": products_schema.dump(unique_products),
            "pagination": {
                "total_items": paginated_products.total,
                "total_pages": paginated_products.pages,
                "current_page": page,
                "per_page": per_page,
                "has_next": paginated_products.has_next,
                "has_prev": paginated_products.has_prev,
            },
        }

        print("Response data prepared with pagination info:", response["pagination"])

        # Add pagination links
        if paginated_products.has_next:
            response["pagination"]["next_page"] = url_for(
                "product_resources.list_products",
                page=page + 1,
                per_page=per_page,
                search=search_term,
                _external=True,
            )
        if paginated_products.has_prev:
            response["pagination"]["prev_page"] = url_for(
                "product_resources.list_products",
                page=page - 1,
                per_page=per_page,
                search=search_term,
                _external=True,
            )

        return APIResponse.respond(response, 200)

    except Exception as e:
        import traceback

        print("\n========== ERROR ==========")
        print(str(e))
        traceback.print_exc()
        print("========== END ERROR ==========\n")

        # Log specific error
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


def get_stage2_conds():
    inhouse_cond = db.or_(
        db.not_(
            Product.procurement_type_links.any(
                ProductProcurementType.procurement_type_id.in_([1, 3])
            )
        ),
        db.and_(
            Product.min_batch_qty != None,
            Product.min_batch_qty > 0,
            db.session.query(BOMMaterial.id)
            .filter(BOMMaterial.parent_id == Product.id)
            .exists(),
        ),
    )

    return db.and_(
        Product.name != None,
        Product.name != "",
        Product.description != None,
        Product.description != "",
        Product.mrp != None,
        Product.mrp > 0,
        Product.asp != None,
        Product.asp > 0,
        Product.cop != None,
        Product.cop > 0,
        Product.cogs != None,
        Product.cogs > 0,
        Product.hsn != None,
        db.or_(
            Product.requires_dimensions == False,
            db.and_(
                Product.weight != None,
                Product.weight > 0,
                Product.height_dimension != None,
                Product.height_dimension > 0,
                Product.length_dimension != None,
                Product.length_dimension > 0,
                Product.width_dimension != None,
                Product.width_dimension > 0,
            ),
        ),
        inhouse_cond,
    )


@product_resources.route(
    "/pending/barcode-count", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_barcode_pending_count(user_id, user_role):
    try:
        if int(user_role) != 7 and int(user_id) not in [6, 23]:
            return APIResponse.respond({"count": 0}, 200)

        stage2_conds = get_stage2_conds()
        count = Product.query.filter(
            Product.is_product_approved == False,
            Product.requires_barcode_sku.isnot(False),
            db.or_(Product.barcode == None, Product.barcode == ""),
            Product.is_barcode_downloaded.isnot(True),
            stage2_conds,
        ).count()
        return APIResponse.respond({"count": count}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


@product_resources.route(
    "/pending/barcode-export", methods=["GET"], strict_slashes=False
)
@check_jwt
def export_barcode_pending(user_id, user_role):
    try:
        if int(user_role) != 7 and int(user_id) not in [6, 23]:
            return APIResponse.respond(
                {"message": "Unauthorized to download barcode export"}, 403
            )

        from core.models.product.hsn import hsnCode

        stage2_conds = get_stage2_conds()
        products = Product.query.filter(
            Product.is_product_approved == False,
            Product.requires_barcode_sku.isnot(False),
            db.or_(Product.barcode == None, Product.barcode == ""),
            Product.is_barcode_downloaded.isnot(True),
            stage2_conds,
        ).all()

        if not products:
            return APIResponse.respond(
                {"message": "No products pending barcode generation"}, 404
            )

        data = []
        download_date = datetime.datetime.now().strftime("%m/%d/%Y")

        for p in products:
            hsn = hsnCode.query.get(p.hsn) if p.hsn else None
            hsn_code = hsn.code if hsn else ""
            hsn_tax = hsn.tax if hsn else ""

            desc = p.name or ""
            if len(desc) > 40:
                desc = desc[:40]

            row = {
                "Brand Name": "HAIR DRAMA COMPANY",
                "Product Name": p.sku,
                "Product Description (Should be less than 40 characters.)": desc,
                "GTIN": "",
                "Product Packaging Level": "Primary",
                "Product Channel": "Ecommerce",
                "Primary GTIN": "",
                "SKU Number": "",
                "Category": "Personal Accessories",
                "Sub Category": "Watches & Accessories",
                "Product Webpage URL": "",
                "Video URL": "",
                "Measurement Unit": "Each",
                "Net Content/Count": "01",
                "Mass Measurement Unit": "Grams",
                "Gross Weight": 200,
                "Net Weight": 200,
                "Target Market": "India",
                "MRP Location": "Gujarat",
                "MRP (InRupees)": p.mrp,
                "MRP Activation Date (YYYY-MM-DD)": download_date,
                "HS Code": hsn_code,
                "IGST (Without %)": hsn_tax,
                "Date of Activation (YYYY-MM-DD)": download_date,
                "Date of De-activation (YYYY-MM-DD)": download_date[:6] + "2099",
                "Country of Origin": "India",
            }
            # Fill empty columns up to 86
            all_cols = [
                "Brand Name",
                "Product Name",
                "Product Description (Should be less than 40 characters.)",
                "GTIN",
                "Product Packaging Level",
                "Product Channel",
                "Primary GTIN",
                "SKU Number",
                "Category",
                "Sub Category",
                "Product Webpage URL",
                "Video URL",
                "Measurement Unit",
                "Net Content/Count",
                "Mass Measurement Unit",
                "Gross Weight",
                "Net Weight",
                "Target Market",
                "MRP Location",
                "MRP (InRupees)",
                "MRP Activation Date (YYYY-MM-DD)",
                "HS Code",
                "IGST (Without %)",
                "Date of Activation (YYYY-MM-DD)",
                "Date of De-activation (YYYY-MM-DD)",
                "Country of Origin",
                "Additional Features:Product Listing Page URL (Marketplace/E-commerce Sites)",
                "Allergen Information",
                "Anti Bacterial",
                "Anti Oxidants",
                "Ayurvedic",
                "Batch Number",
                "BIS Information:ISI No.",
                "BPA Free",
                "Care Instructions",
                "Caution/Warning",
                "Color",
                "Direction/How to use",
                "Disclaimer",
                "Firm Status",
                "Flammability",
                "Form",
                "Freezer Safe",
                "Freshener Type",
                "Health Benefit",
                "Imported Product",
                "Importer/Packer Name & Address",
                "Leak resistant",
                "Maximum Order Quantity",
                "Organic Certificate Information:Organic",
                "Pack Of",
                "Pattern (Only GM)",
                "Pieces Per Pack",
                "Pre Shaving",
                "Product Available in E-Commerce",
                "Product Packaging (Apparel):UOM pack size unit",
                "Product Packaging (Apparel):UOM pack size value",
                "Product Packaging:Bio-Degradable Packaging",
                "Product Packaging:Conveyable",
                "Product Packaging:Crush Factor for Carton",
                "Product Packaging:Inner Fabric Material",
                "Product Packaging:Outer Fabric Material",
                "Product Packaging:Packing Material External",
                "Product Packaging:Packing Material Internal",
                "Product Packaging:Recyclable Packaging",
                "Product Packaging:Rigidity of Packing",
                "Product Type (Generic Name)",
                "Product Variant",
                "Recall:Batches To Recall",
                "Recall:Instructions To Return the Product",
                "Recall:Product On Recall",
                "Regulatory Data:EPR Registration Number",
                "Regulatory Data:Licence Number (Only Home & Personal Care)",
                "Regulatory Data:PWM Number",
                "Sachet Article",
                "Safety Ratings",
                "Safety warning",
                "SEO Keywords",
                "shelf_life:Based On",
                "Skin Type",
                "SPF Rating",
                "Storage Instruction",
                "Storage Temperature",
                "Value",
                "Variant SKU",
                "Variety",
                "Weighted Item",
            ]

            row_complete = {}
            for col in all_cols:
                row_complete[col] = row.get(col, "")
            data.append(row_complete)

        # Update db state
        for p in products:
            p.is_barcode_downloaded = True

        try:
            from core.libs.approval_tracking import track_product_approval_events

            for p in products:
                track_product_approval_events(p, user_id)
        except Exception as track_err:
            print(f"Tracking error during barcode export: {str(track_err)}")

        db.session.commit()
        cache.clear()

        # Generate excel with pandas
        # Create multi-level headers to match template exactly
        header1 = ["" for _ in all_cols]
        header1[12] = "Weights & Measures"
        header1[17] = (
            "MRP : Target Market India case MRP,MRP Location,MRP Activation Date mandatory"
        )
        header1[21] = "GST"
        header1[23] = "Product Status"
        header1[26] = "Attributes"

        final_data = []
        final_data.append(header1)
        final_data.append(all_cols)

        for row_dict in data:
            final_data.append([row_dict[col] for col in all_cols])

        df = pd.DataFrame(final_data)

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, header=False)

        output.seek(0)

        from flask import send_file

        return send_file(
            output,
            as_attachment=True,
            download_name=f"barcode_pending_{datetime.datetime.now().strftime('%Y%m%d%H%M')}.xlsx",
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


@product_resources.route("/bulk-update-bins", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_update_bins(user_id, user_role):
    """
    Permanent Solution: Bulk update Bins, Categories, and Types via Excel/CSV.
    """
    file = request.files.get("file")
    print(
        f"Received file: {file.filename if file else 'No file'} from user_id: {user_id}"
    )
    if not file:
        return APIResponse.respond({"message": "No file provided"}, 400)

    # 1. Validate File Extension
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".xlsx", ".xls", ".csv"]:
        return APIResponse.respond(
            {"message": "Invalid file format. Please upload .xlsx or .csv"}, 400
        )

    try:
        # 2. Read File into Memory
        file_content = file.read()
        in_memory_file = io.BytesIO(file_content)

        if ext == ".csv":
            df = pd.read_csv(in_memory_file)
        else:
            df = pd.read_excel(in_memory_file, engine="openpyxl")

        # Normalize headers: remove spaces and lowercase everything
        df.columns = [str(c).lower().strip() for c in df.columns]

        # Identify Columns (Flexible naming)
        sku_col = next(
            (c for c in df.columns if c in ["sku", "rm_sku", "sku_code", "item_code"]),
            None,
        )
        bin_col = next(
            (c for c in df.columns if c in ["bin", "rm_bin", "location", "main_bin"]),
            None,
        )
        delhi_bin_col = next(
            (c for c in df.columns if c in ["delhi_bin", "rm_delhi_bin", "delhi"]), None
        )
        name_col = next(
            (c for c in df.columns if c in ["name", "product_name", "description"]),
            None,
        )

        print(
            f"Identified Columns - SKU: {sku_col}, BIN: {bin_col}, DELHI BIN: {delhi_bin_col}, Name: {name_col}"
        )

        if not sku_col:
            return APIResponse.respond(
                {
                    "message": f"Missing required columns. Found: {list(df.columns)}. Need: [sku]"
                },
                400,
            )

        # 3. Optimization: Bulk Fetch Products in ONE query
        excel_skus = df[sku_col].dropna().astype(str).str.strip().unique().tolist()
        existing_products = Product.query.filter(Product.sku.in_(excel_skus)).all()

        # Create a lookup map for O(1) speed
        product_map = {p.sku.strip(): p for p in existing_products}

        updated_count = 0
        skipped_skus = []

        # 4. Process the data
        for _, row in df.iterrows():
            sku_val = str(row[sku_col]).strip() if pd.notna(row[sku_col]) else None
            bin_val = (
                str(row[bin_col]).strip()
                if bin_col and pd.notna(row[bin_col])
                else None
            )
            delhi_bin_val = (
                str(row[delhi_bin_col]).strip()
                if delhi_bin_col and pd.notna(row[delhi_bin_col])
                else None
            )
            name_val = (
                str(row[name_col]).strip()
                if name_col and pd.notna(row[name_col])
                else None
            )

            if not sku_val or sku_val.lower() == "nan":
                continue

            product = product_map.get(sku_val)

            if product:
                # Update bin and metadata
                if bin_val is not None:
                    product.rm_bin = bin_val
                if delhi_bin_val is not None:
                    product.rm_delhi_bin = delhi_bin_val

                product.updated_by = user_id

                # Ensure it remains a Raw Material for your Fast-Fetch API
                product.type = "raw_material"

                # Optional: Force category if needed (e.g., Category 50 for Fabrics)
                # if "fabric" in str(product.sku).lower():
                #     product.rm_category_id = 50

                # Update Name only if provided in Excel
                if name_val:
                    product.name = name_val

                updated_count += 1
            else:
                skipped_skus.append(sku_val)

        # 5. Save Changes to Database
        db.session.commit()

        # 6. Archive to OneDrive (Audit Trail)

        # We don't return 500 here because the DB update already succeeded

        return APIResponse.respond(
            {
                "message": f"Successfully updated {updated_count} items.",
                "updated_count": updated_count,
                "skipped_count": len(skipped_skus),
                "skipped_skus": skipped_skus,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@product_resources.route("/import", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def import_bulk_import(user_id, user_role):
    return bulk_import_products(user_id, user_role)


@product_resources.route("/export", methods=["GET"], strict_slashes=False)
@require_api_key
def bulk_export_excel():
    return bulk_export_products()


@product_resources.route("/export-jwt", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_export(user_id, user_roles):
    return bulk_export_products()


@product_resources.route("/bulk-update-stock", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])  # Or whichever roles should have access
def update_stock(user_id, user_role):
    """Bulk update stock levels from a CSV file."""
    return bulk_update_stock_levels()


@product_resources.route("/direct-stock-upload", methods=["POST"], strict_slashes=False)
@require_stock_upload_api_key
def update_stock_via_api():
    return bulk_update_stock_levels()


@product_resources.route("/ids", methods=["GET"], strict_slashes=False)
@check_jwt
def get_products_by_ids(user_id, user_role):
    """Get products by a list of IDs provided by query params."""
    try:
        ids_all = request.args.get("ids")
        print("IDs received:", ids_all)
        if not ids_all:
            return APIResponse.respond({"message": "Missing IDs query parameter"}, 400)

        try:
            ids = [int(id_str) for id_str in ids_all.split(",")]
        except:
            return APIResponse.respond({"message": "Invalid IDs format"}, 400)

        # Fetch all matching products
        products = Product.query.filter(Product.id.in_(ids)).all()

        # Sort products based on the order in `ids`
        products_by_id = {product.id: product for product in products}
        sorted_products = [products_by_id[id_] for id_ in ids if id_ in products_by_id]

        if not sorted_products:
            return APIResponse.respond({"message": "No products in database"}, 204)

        return APIResponse.respond(products_schema.dump(sorted_products), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/types", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=3600, key_prefix="product_types")
def get_product_types(user_id, user_role):
    """Gets a list of all available product types from the enum."""
    try:
        # Create a list from the names of the enum members (e.g., 'finished_goods')
        type_list = [t.name for t in TypeEnum]
        return APIResponse.respond(type_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route(
    "/upload-techfile/<int:product_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_product_file(user_id, user_role, product_id):
    try:
        # -------------------------------------------------
        # 1️⃣ Validate File
        # -------------------------------------------------
        file = request.files.get("file")

        print("DEBUG file:", file)
        print("DEBUG filename:", file.filename if file else None)
        if not file:
            return APIResponse.respond({"message": "File not provided"}, 400)

        allowed_extensions = ("jpg", "jpeg", "png", "pdf", "webp")
        if not file.filename.lower().endswith(allowed_extensions):
            return APIResponse.respond({"message": "Invalid file type"}, 400)

        # -------------------------------------------------
        # 2️⃣ Fetch Product
        # -------------------------------------------------
        product = Product.query.get(product_id)
        if not product:
            return APIResponse.respond({"message": "Invalid product_id"}, 404)

        # -------------------------------------------------
        # 3️⃣ TEMP SAVE FILE
        # -------------------------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_filename = f"{uuid4().hex}_{safe_filename(file.filename)}"
        temp_path = os.path.join(temp_dir, temp_filename)
        file.save(temp_path)

        # -------------------------------------------------
        # 4️⃣ Upload to OneDrive
        # -------------------------------------------------
        token = get_token()

        folder_id = ensure_multi_folder(token, "products", f"product_{product_id}")

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=safe_filename(file.filename),
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        # -------------------------------------------------
        # 5️⃣ Cleanup Temp File
        # -------------------------------------------------
        try:
            os.remove(temp_path)
        except Exception:
            pass

        # -------------------------------------------------
        # 6️⃣ Update Product
        # -------------------------------------------------
        product.techpack_pdf_url = view_url
        product.techpack_pdf_filename = file.filename
        product.techpack_pdf_onedrive_id = uploaded_item_id
        product.updated_by = user_id

        db.session.commit()

        # -------------------------------------------------
        # 7️⃣ Response
        # -------------------------------------------------
        return APIResponse.respond(
            {
                "message": "Product file uploaded successfully",
                "product_id": product_id,
                "file": {
                    "view_url": get_sas_url(view_url),
                    "download_url": get_sas_url(download_url),
                    "filename": file.filename,
                    "onedrive_id": uploaded_item_id,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route("/approval-reminder", methods=["POST"], strict_slashes=False)
@require_api_key
def approval_reminder():
    """Daily cron API to remind responsible people of pending SKU actions via combined digest."""
    from core.libs.product_email import send_daily_approval_reminder

    res, status_code = send_daily_approval_reminder()
    return APIResponse.respond(res, status_code)


def get_vinculum_cond():
    stage2_conds = get_stage2_conds()
    barcode_cond = db.or_(
        Product.requires_barcode_sku == False,
        db.and_(Product.barcode != None, Product.barcode != ""),
    )
    return db.and_(
        Product.is_product_approved == False,
        Product.is_bundle == False,
        stage2_conds,
        barcode_cond,
        db.or_(
            Product.created_in_vinculum == False, Product.created_in_vinculum == None
        ),
    )


@product_resources.route(
    "/pending/vinculum-count", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_vinculum_pending_count(user_id, user_role):
    try:
        if int(user_role) != 7 and int(user_id) not in [23, 225]:
            return APIResponse.respond({"count": 0}, 200)

        vinculum_cond = get_vinculum_cond()
        count = Product.query.filter(vinculum_cond).count()
        return APIResponse.respond({"count": count}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


@product_resources.route(
    "/pending/vinculum-list", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_vinculum_pending_list(user_id, user_role):
    try:
        if int(user_role) != 7 and int(user_id) not in [23, 225]:
            return APIResponse.respond({"message": "Unauthorized"}, 403)

        vinculum_cond = get_vinculum_cond()
        products = Product.query.filter(vinculum_cond).all()

        product_list = [{"sku": p.sku, "name": p.name} for p in products]
        return APIResponse.respond({"products": product_list}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


@product_resources.route(
    "/ticket-products/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_products_by_ticket(user_id, user_role, ticket_id=None, **kwargs):
    try:
        ticket_id = ticket_id or kwargs.get("ticket_id")
        from core.models.Project.Ticket import Ticket
        from core.models.Project.Ticket_sku import TicketSku

        ticket = Ticket.query.filter_by(project_id=ticket_id).first()
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket #{ticket_id} not found"}, 404
            )

        ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        sku_ids = [ts.sku_id for ts in ticket_skus if ts.sku_id]

        if ticket.sku_id and ticket.sku_id not in sku_ids:
            sku_ids.append(ticket.sku_id)

        if not sku_ids:
            return APIResponse.respond(
                {
                    "ticket_id": ticket_id,
                    "project_name": ticket.project_name,
                    "products": [],
                    "product_ids": [],
                    "message": f"No SKUs found for Ticket #{ticket_id}",
                    "count": 0,
                },
                200,
            )

        products = Product.query.filter(Product.id.in_(sku_ids)).all()
        prod_map = {p.id: p for p in products}
        ordered_products = [prod_map[sid] for sid in sku_ids if sid in prod_map]

        product_list = [
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name if p.name else p.sku,
                "main_product_type_id": p.main_product_type_id,
                "barcode": p.barcode,
            }
            for p in ordered_products
        ]

        return APIResponse.respond(
            {
                "ticket_id": ticket_id,
                "project_name": ticket.project_name,
                "products": product_list,
                "product_ids": [p["id"] for p in product_list],
                "count": len(product_list),
            },
            200,
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)


@product_resources.route(
    "/pending/vinculum-export", methods=["POST"], strict_slashes=False
)
@check_jwt
def export_vinculum_pending(user_id, user_role):
    try:
        if int(user_role) not in [1, 7] and int(user_id) not in [23, 225]:
            return APIResponse.respond(
                {"message": "Unauthorized to download vinculum export"}, 403
            )

        payload = request.get_json() or {}
        hierarchy_mapping = payload.get("hierarchy_mapping", {})
        product_ids = payload.get("product_ids", [])

        from core.models.product.hsn import hsnCode
        from core.libs.product_email import (
            get_pending_stage_info,
            send_stage_transition_notification,
        )

        if product_ids:
            products = Product.query.filter(Product.id.in_(product_ids)).all()
        else:
            vinculum_cond = get_vinculum_cond()
            products = Product.query.filter(vinculum_cond).all()

        if not products:
            return APIResponse.respond(
                {"message": "No products pending vinculum generation"}, 404
            )

        products_with_stage = []
        for p in products:
            stage_before, _ = get_pending_stage_info(p)
            products_with_stage.append((p.id, stage_before))
            p.created_in_vinculum = True

        try:
            from core.libs.approval_tracking import track_product_approval_events

            for p in products:
                track_product_approval_events(p, user_id)
        except Exception as track_err:
            print(f"Tracking error during vinculum export: {str(track_err)}")

        db.session.commit()
        cache.clear()

        # Trigger notifications for stage transition
        try:
            for p_id, s_before in products_with_stage:
                send_stage_transition_notification(p_id, s_before)
        except Exception as mail_err:
            import logging

            logging.error(
                f"Non-blocking vinculum export mail trigger error: {str(mail_err)}"
            )

        columns = [
            "Field Name",
            "Save Type",
            "SKU Classification",
            "Sku Code",
            "SKU Name",
            "Hierarchy Code",
            "MSRP/MRP",
            "Sale Price",
            "Base Cost",
            "HSN",
            "Primary Vendor",
            "SKU UOM",
            "Link To Store",
            "Tax Group Code",
            "SKU Source",
            "Bom Type",
            "Size",
            "Colour",
            "Style ",
            "Fnv Type",
            "Attribute Set",
            "Style Attribute",
            "Material",
            "Primary UPC/EAN",
            "Country Of Origin",
            "Part Model No",
            "Season",
            "SKU Grade",
            "Gradeable SKU",
            "Vendor SKU Code",
            "Is Active",
            "Brand Code",
            "Back Order Qty",
            "Std Mrgin %",
            "Height(cm)",
            "Length(cm)",
            "Width(cm)",
            "Cube",
            "Weight(kg)",
            "Gross Weight(kg)",
            "UDF1",
            "UDF2",
            "UDF3",
            "UDF4",
            "UDF5",
            "UDF6",
            "UDF7",
            "UDF8",
            "UDF9",
            "UDF 10",
            "UDF11",
            "UDF12",
            "UDF13",
            "UDF14",
            "UDF15",
            "Description",
            "Product Details",
            "Wash & Care",
            "Shipping & Returns",
            "Meta Title",
            "Meta Keywords",
            "Meta Description",
            "Self Life Type",
            "Total Shelf Life",
            "Shelf Life On Receiving",
            "Shelf Life On picking",
            "Back Order",
            "Is Approved",
            "Shelf Life",
            "Serial Tracking",
            "Is Ars Applicable",
            "Stackable",
            "Hazardous",
            "Poisonous",
            "Is Purchasable",
            "Is Saleable",
            "Is Stocked",
            "Is Uniquebarcode",
            "Is IpcAllowed",
            "Is Repack Allowed",
            "IsCostbasedon Margin ",
            "Threshold Alert Required",
            "Threshold Qty",
            "Lottable Validation",
            "SKU Rotation",
            "Rotate By",
            "Recv. Validation Code",
            "Picking Instructions",
            "Shipping Instructions",
            "Shipping Charges",
            "Handling Charges",
            "Def Source WH",
            "Min. Transfer Qty",
            "Transfer Unit Factor",
            "Stock Cover Days",
            "ARS Calculation Method",
            "Fixed Stock",
            "Model Stock",
            "SKU Img URL",
            "SKUPDPimgURL",
            "SKU Image 1",
            "SKU Image 2",
            "SKU Image 3",
            "SKU Image 4",
            "SKU Image 5",
            "SKU Image 6",
            "Manufacturer",
            "SKU Short Name",
            "SKU Nature",
            "IsFragile",
            "Serial Count",
            "IMEI Regex",
            "Packaging Type",
            "ASRS Warehouse",
            "ASRS Warehouse.1",
        ]

        data = []
        for p in products:
            hsn_code_val = ""
            tax_group_code = ""
            if p.hsn:
                hsn = hsnCode.query.get(p.hsn)
                if hsn:
                    hsn_code_val = hsn.code
                    tax_val = float(hsn.tax) if hsn.tax else 0.0
                    tax_group_code = f"G{tax_val}S|G{tax_val}S"

            h_code = hierarchy_mapping.get(p.sku, "").upper()

            row_dict = {
                "Save Type": "SAVE",
                "SKU Classification": "Normal",
                "Sku Code": p.sku,
                "SKU Name": p.name if p.name else p.sku,
                "Hierarchy Code": h_code,
                "MSRP/MRP": p.mrp if p.mrp is not None else 0.0,
                "Sale Price": p.asp if p.asp is not None else 0.0,
                "Base Cost": p.cogs if p.cogs is not None else 0.0,
                "HSN": hsn_code_val,
                "Primary Vendor": "V00|kamini",
                "SKU UOM": "Each",
                "Tax Group Code": tax_group_code,
                "SKU Source": "Outright",
                "Attribute Set": "Default",
                "Country Of Origin": "India",
                "Is Active": "Active",
                "Is Approved": "Y",
            }

            row = [row_dict.get(c, "") for c in columns]
            data.append(row)

        import pandas as pd
        import io

        # Create headers directly to avoid depending on the template file existing
        row2 = [
            "FieldDescription",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "Vendor Name",
            "",
            "Pipe(|) seperated location code",
            "",
            "",
            "In case of BOM SKU (Cond)",
            "",
            "",
            "If Classification is Free, Variant(Cond)",
            "If SKU type is FnV (Cond)",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "No.of days",
            "No.of days",
            "No.of days",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "Y / N",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "No.of days",
            "",
            "",
            "",
            "",
            "",
            "SKUimg1",
            "SKUimg2",
            "SKUimg3",
            "SKUimg4",
            "SKUimg5",
            "SKUimg6",
            "",
            "",
            "",
            "Y / N",
            "",
            "",
            "",
            "Pipe(|) seperated location code",
            "Pipe(|) seperated location code",
        ]
        header_df = pd.DataFrame([columns, row2])

        # Create DataFrame from data
        data_df = pd.DataFrame(data)

        # Combine headers and data
        final_df = pd.concat([header_df, data_df], ignore_index=True)

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            final_df.to_excel(
                writer, index=False, header=False, sheet_name="Vinculum Create"
            )

        output.seek(0)

        import datetime
        from flask import send_file

        return send_file(
            output,
            as_attachment=True,
            download_name=f"vinculum_pending_export_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx",
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)
