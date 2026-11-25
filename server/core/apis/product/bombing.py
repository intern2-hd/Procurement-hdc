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

from core.models.product.BOMMaterial import BOMMaterial

from core.libs.helpers import get_ist_now
from core.libs.azure_blob import get_sas_url
from core.libs.bom_history import record_bom_event, record_bom_events_bulk

product_bombing_resource = Blueprint("product_bombing_resource", __name__)


@product_bombing_resource.route(
    "/create",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):

    try:

        payload = request.get_json()

        product_id = payload.get("product_id")
        sku = payload.get("sku")
        quantity = payload.get("quantity")
        uom = payload.get("unit_of_measure")
        level = payload.get("level", 1)

        if not product_id or not sku or quantity is None:
            return APIResponse.respond(
                {"message": "Missing required fields"},
                400,
            )

        # =========================================
        # PARENT PRODUCT
        # =========================================

        parent_product = Product.get_by_id(product_id)

        if not parent_product:
            return APIResponse.respond(
                {"message": "Parent product not found"},
                404,
            )

        try:
            quantity = float(quantity)
        except (TypeError, ValueError):
            return APIResponse.respond(
                {"message": "Quantity must be a number"},
                400,
            )

        # =========================================
        # COMPONENT PRODUCT
        # =========================================

        component_product = Product.get_by_sku(sku)

        if not component_product:
            return APIResponse.respond(
                {"message": f"SKU '{sku}' not found"},
                404,
            )

        # =========================================
        # BUNDLE VALIDATION
        # =========================================

        if parent_product.is_bundle:
            if not component_product.is_product_approved:
                return APIResponse.respond(
                    {
                        "message": f"Component '{sku}' must be approved to be added to a bundle BOM"
                    },
                    400,
                )

            allowed_types = [
                TypeEnum.finished_goods.value,
                TypeEnum.packaging.value,
                TypeEnum.semi_finished.value,
                TypeEnum.raw_material.value,
            ]

            if component_product.type.value not in allowed_types:

                return APIResponse.respond(
                    {
                        "message": (
                            f"Bundle component '{sku}' " f"must be FG or Packaging"
                        )
                    },
                    400,
                )

        # =========================================
        # DUPLICATE CHECK
        # =========================================

        existing = BOMMaterial.query.filter_by(
            parent_id=product_id,
            component_id=component_product.id,
        ).first()

        if existing:
            return APIResponse.respond(
                {"message": "Component already exists in BOM"},
                400,
            )

        # =========================================
        # CREATE BOM
        # =========================================

        bom_material = BOMMaterial(
            parent_id=product_id,
            component_id=component_product.id,
            qty_per_unit=quantity,
            uom=uom,
            level=level,
            created_by=user_id,
            created_at=get_ist_now(),
        )

        db.session.add(bom_material)

        # =========================================
        # AUDIT HISTORY
        # =========================================
        record_bom_event(
            parent_id=product_id,
            parent_sku=parent_product.sku,
            component_id=component_product.id,
            component_sku=component_product.sku,
            component_name=component_product.name,
            action="CREATED",
            action_source="Product Master Single Add",
            performed_by=user_id,
            new_data={
                "qty_per_unit": quantity,
                "uom": uom,
                "level": level,
            },
            remarks="Component added via BOM create API",
        )

        # =========================================
        # MARK BOM AS NOT APPROVED
        # =========================================

        parent_product.is_bom_approved = True
        parent_product.bom_approved_by = user_id
        parent_product.bom_approved_at = get_ist_now()
        parent_product.has_bom = True

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "BOM component added successfully",
                "id": bom_material.id,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )


@product_bombing_resource.route(
    "/get/<int:product_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_by_product(user_id, user_role, product_id):
    """Get Single  products Bombing records."""

    try:
        record = ProductBombing.get_by_product(product_id)
        if not record:
            return APIResponse.respond({"message": "No records found"}, 404)

        # Use the schema with `many=True` here
        return APIResponse.respond(product_bombings_schema.dump(record), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route(
    "/get-Modified-Bom-Data/<int:product_id>",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_NewBomingByProductId(user_id, user_role, product_id):
    """
    Get BOM for a product.

    Logic:
    - If BOM approved -> use BOMMaterial
    - Else -> use ProductBombing (legacy draft)
    """

    try:

        # =========================================
        # PRODUCT VALIDATION
        # =========================================

        product = Product.get_by_id(product_id)

        if not product:
            return APIResponse.respond(
                {"message": "Product not found"},
                404,
            )

        response = []

        # =========================================
        # 1. PRIMARY SOURCE: BOMMaterial table
        # (Always check BOMMaterial first so configured BOM and levels are never lost)
        # =========================================

        records = (
            BOMMaterial.query.filter_by(parent_id=product_id)
            .order_by(BOMMaterial.level.asc())
            .all()
        )

        comp_records = []
        comp_ids = set()

        if records:
            for row in records:
                component = row.component
                if not component:
                    continue
                comp_records.append((row, component))
                comp_ids.add(component.id)
        else:
            legacy_records = ProductBombing.get_by_product(product_id)
            for row in legacy_records:
                component = Product.get_by_sku(row.sku)
                comp_records.append((row, component))
                if component:
                    comp_ids.add(component.id)

        all_parents_with_bom = set()
        proc_types_map = {}
        latest_rates = {}

        if comp_ids:
            # Check child BOM existence in batch (avoids N+1 queries)
            parents_with_bm = set(
                r[0]
                for r in db.session.query(BOMMaterial.parent_id)
                .filter(BOMMaterial.parent_id.in_(comp_ids))
                .distinct()
                .all()
            )
            parents_with_pb = set(
                r[0]
                for r in db.session.query(ProductBombing.product_id)
                .filter(ProductBombing.product_id.in_(comp_ids))
                .distinct()
                .all()
            )
            all_parents_with_bom = parents_with_bm | parents_with_pb

            # Batch fetch procurement types for components
            from core.models.product.product import (
                ProcurementType,
                ProductProcurementType,
            )

            pt_rows = (
                db.session.query(
                    ProductProcurementType.product_id, ProcurementType.name
                )
                .join(
                    ProcurementType,
                    ProductProcurementType.procurement_type_id == ProcurementType.id,
                )
                .filter(ProductProcurementType.product_id.in_(comp_ids))
                .all()
            )
            for pid, pt_name in pt_rows:
                proc_types_map.setdefault(pid, []).append(pt_name)

            # Batch fetch latest purchase rate from SkuBifurcation + MR
            from core.models.procurement.sku_bifurcation import SkuBifurcation
            from core.models.procurement.mr import MR

            bif_rows = (
                db.session.query(
                    SkuBifurcation.skuid,
                    SkuBifurcation.rate,
                    MR.date,
                    MR.id.label("mrid"),
                )
                .join(MR, SkuBifurcation.mrid == MR.id)
                .filter(SkuBifurcation.skuid.in_(comp_ids))
                .order_by(
                    SkuBifurcation.skuid,
                    MR.date.desc(),
                    MR.id.desc(),
                    SkuBifurcation.id.desc(),
                )
                .all()
            )
            for r in bif_rows:
                if r.skuid not in latest_rates and r.rate is not None:
                    latest_rates[r.skuid] = float(r.rate)

        for row, component in comp_records:
            if not component:
                # Handle edge-case legacy row with unknown SKU
                response.append(
                    {
                        "id": row.id,
                        "product_id": getattr(
                            row, "parent_id", getattr(row, "product_id", None)
                        ),
                        "component_id": None,
                        "sku": getattr(row, "sku", ""),
                        "name": None,
                        "image_url": (
                            get_sas_url(row.image_url, is_image=True)
                            if getattr(row, "image_url", None)
                            else None
                        ),
                        "type": None,
                        "quantity": getattr(
                            row, "qty_per_unit", getattr(row, "quantity", 0)
                        ),
                        "unit_of_measure": getattr(
                            row, "uom", getattr(row, "unit_of_measure", "N/A")
                        ),
                        "level": getattr(row, "level", 1) or 1,
                        "has_child_bom": False,
                        "source": (
                            "bom_material"
                            if isinstance(row, BOMMaterial)
                            else "product_bombing"
                        ),
                        "is_bom_approved": False,
                        "procurement_types": [],
                        "is_procured": False,
                        "previous_purchase_rate": None,
                    }
                )
                continue

            comp_pts = proc_types_map.get(component.id, [])
            is_procured = any(pt.strip().lower() == "procured" for pt in comp_pts)
            if not comp_pts:
                # Default for raw materials without explicit procurement type: check purchase history or type
                is_procured = (component.id in latest_rates) or (
                    component.type == TypeEnum.raw_material
                )

            has_child_bom = component.id in all_parents_with_bom
            is_bom_material = isinstance(row, BOMMaterial)

            response.append(
                {
                    "id": row.id,
                    "product_id": row.parent_id if is_bom_material else row.product_id,
                    "component_id": component.id,
                    "sku": component.sku,
                    "name": component.name,
                    "image_url": (
                        get_sas_url(component.image_url, is_image=True)
                        if component.image_url
                        else (
                            get_sas_url(row.image_url, is_image=True)
                            if not is_bom_material and row.image_url
                            else None
                        )
                    ),
                    "type": component.type.value if component.type else None,
                    "quantity": (row.qty_per_unit if is_bom_material else row.quantity),
                    "unit_of_measure": (
                        (row.uom or component.unit_of_measure)
                        if is_bom_material
                        else (component.unit_of_measure or row.unit_of_measure)
                    ),
                    "level": (
                        row.level if getattr(row, "level", None) is not None else 1
                    ),
                    "has_child_bom": has_child_bom,
                    "source": (
                        "bom_material" if is_bom_material else "product_bombing"
                    ),
                    "is_bom_approved": (
                        bool(product.is_bom_approved) if is_bom_material else False
                    ),
                    "procurement_types": comp_pts,
                    "is_procured": is_procured,
                    "previous_purchase_rate": latest_rates.get(component.id),
                }
            )

        return APIResponse.respond(
            response,
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )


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


@product_bombing_resource.route(
    "/edit",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit_bombing(user_id, user_role):
    """
    Edit BOM

    Frontend sends FINAL state.

    Backend:
    - update existing rows
    - create new rows
    - delete removed rows
    - preserve row ids
    - preserve history
    - auto approve BOM
    """

    try:

        payload = request.get_json()

        product_id = payload.get("product_id")

        incoming_boming_list = payload.get(
            "bombing",
            [],
        )

        # =========================================
        # VALIDATION
        # =========================================

        if not product_id:

            return APIResponse.respond(
                {"message": "product_id is required"},
                400,
            )

        parent_product = Product.get_by_id(product_id)

        if not parent_product:

            return APIResponse.respond(
                {"message": "Parent product not found"},
                404,
            )

        # =========================================
        # BUNDLE VALIDATION
        # =========================================
        # Previously we restricted bundle components to Finished Goods and Packaging.
        # This has been removed to allow bundles to contain Raw Materials & Semi-Finished Goods.
        if parent_product.is_bundle:
            incoming_skus = {
                item.get("sku") for item in incoming_boming_list if item.get("sku")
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
                    unapproved_list = [sku for (sku,) in unapproved_skus]
                    return APIResponse.respond(
                        {
                            "message": f"The following components are not approved and cannot be added to a bundle BOM: {', '.join(unapproved_list)}"
                        },
                        400,
                    )

            sku_types = Product.get_type_by_skus(list(incoming_skus))
            for sku in incoming_skus:
                if not sku_types.get(sku):
                    return APIResponse.respond(
                        {"message": f"SKU '{sku}' not found"},
                        400,
                    )

        # =========================================
        # GUARD: skip if incoming list is empty
        # but existing rows exist
        # (prevents accidental BOM wipe from
        #  stale / empty frontend state)
        # =========================================

        existing_rows = BOMMaterial.query.filter_by(parent_id=product_id).all()

        if not incoming_boming_list and existing_rows:

            return APIResponse.respond(
                {"message": "BOM updated successfully"},
                200,
            )

        existing_map = {row.id: row for row in existing_rows}
        existing_by_comp_id = {row.component_id: row for row in existing_rows}

        # =========================================
        # INCOMING IDENTIFIERS
        # =========================================

        incoming_ids = {
            item.get("id") for item in incoming_boming_list if item.get("id")
        }
        incoming_skus = {
            item.get("sku") for item in incoming_boming_list if item.get("sku")
        }

        # =========================================
        # TRACK WHETHER BOM ACTUALLY CHANGED
        # (only stamp approved_by / approved_at
        #  when real edits happen)
        # =========================================

        bom_changed = False
        history_events = []

        # =========================================
        # DELETE REMOVED ROWS (Safe delete: only if neither ID nor component SKU is in incoming)
        # =========================================

        for existing_id, existing_row in existing_map.items():

            comp_sku = existing_row.component.sku if existing_row.component else None
            comp_name = existing_row.component.name if existing_row.component else None
            if existing_id not in incoming_ids and comp_sku not in incoming_skus:

                history_events.append({
                    "parent_id": product_id,
                    "parent_sku": parent_product.sku,
                    "component_id": existing_row.component_id,
                    "component_sku": comp_sku or "UNKNOWN",
                    "component_name": comp_name,
                    "action": "DELETED",
                    "action_source": "Product Master Edit",
                    "performed_by": user_id,
                    "old_data": {
                        "qty_per_unit": existing_row.qty_per_unit,
                        "uom": existing_row.uom,
                        "level": existing_row.level,
                    },
                    "remarks": "Removed from BOM during Product Master Edit",
                })
                db.session.delete(existing_row)
                bom_changed = True

        # =========================================
        # UPDATE + CREATE
        # =========================================

        for item in incoming_boming_list:

            bom_id = item.get("id")

            sku = item.get("sku")

            if not sku:
                continue

            component_product = Product.get_by_sku(sku)

            if not component_product:
                continue

            # =====================================
            # SAFE QUANTITY
            # =====================================

            quantity = item.get(
                "quantity",
                0,
            )

            try:
                quantity = float(quantity)
            except Exception:
                quantity = 0

            # =====================================
            # MATCH EXISTING (by id or component_id)
            # =====================================

            record = None
            if bom_id and bom_id in existing_map:
                record = existing_map[bom_id]
            elif component_product.id in existing_by_comp_id:
                record = existing_by_comp_id[component_product.id]

            # =====================================
            # UPDATE EXISTING
            # =====================================

            if record:

                # detect real changes
                old_component = record.component_id
                old_qty = record.qty_per_unit
                old_uom = record.uom
                old_level = record.level

                new_uom = (
                    item.get("unit_of_measure") or component_product.unit_of_measure
                )
                raw_level = item.get("level")
                try:
                    new_level = (
                        int(raw_level)
                        if raw_level is not None and str(raw_level).strip() != ""
                        else record.level
                    )
                except (ValueError, TypeError):
                    new_level = record.level

                if (
                    old_component != component_product.id
                    or old_qty != quantity
                    or old_uom != new_uom
                    or old_level != new_level
                ):
                    bom_changed = True
                    history_events.append({
                        "parent_id": product_id,
                        "parent_sku": parent_product.sku,
                        "component_id": component_product.id,
                        "component_sku": component_product.sku,
                        "component_name": component_product.name,
                        "action": "UPDATED",
                        "action_source": "Product Master Edit",
                        "performed_by": user_id,
                        "old_data": {
                            "qty_per_unit": old_qty,
                            "uom": old_uom,
                            "level": old_level,
                        },
                        "new_data": {
                            "qty_per_unit": quantity,
                            "uom": new_uom,
                            "level": new_level,
                        },
                        "remarks": "Updated quantities/level/uom in Product Master Edit",
                    })

                record.component_id = component_product.id

                record.qty_per_unit = quantity

                record.uom = new_uom

                record.level = new_level if new_level is not None else 1

                record.updated_by = user_id

                record.updated_at = get_ist_now()

            # =====================================
            # CREATE NEW
            # =====================================

            else:

                bom_changed = True

                raw_level = item.get("level")
                try:
                    final_level = (
                        int(raw_level)
                        if raw_level is not None and str(raw_level).strip() != ""
                        else 1
                    )
                except (ValueError, TypeError):
                    final_level = 1

                new_uom_val = (
                    item.get("unit_of_measure") or component_product.unit_of_measure
                )

                new_row = BOMMaterial(
                    # parent
                    parent_id=product_id,
                    # component
                    component_id=(component_product.id),
                    # qty
                    qty_per_unit=quantity,
                    # metadata
                    uom=new_uom_val,
                    level=final_level,
                    created_by=user_id,
                    created_at=(get_ist_now()),
                )

                db.session.add(new_row)
                history_events.append({
                    "parent_id": product_id,
                    "parent_sku": parent_product.sku,
                    "component_id": component_product.id,
                    "component_sku": component_product.sku,
                    "component_name": component_product.name,
                    "action": "CREATED",
                    "action_source": "Product Master Edit",
                    "performed_by": user_id,
                    "new_data": {
                        "qty_per_unit": quantity,
                        "uom": new_uom_val,
                        "level": final_level,
                    },
                    "remarks": "Added new component in Product Master Edit",
                })

        # =========================================
        # BATCH AUDIT HISTORY
        # =========================================
        if history_events:
            record_bom_events_bulk(history_events)

        # =========================================
        # UPDATE PRODUCT BOM FLAGS
        # =========================================

        parent_product.has_bom = True

        # only stamp approval info when
        # BOM was actually edited or added
        if bom_changed:

            parent_product.is_bom_approved = True

            parent_product.bom_approved_by = user_id

            parent_product.bom_approved_at = get_ist_now()

        # =========================================
        # COMMIT
        # =========================================

        db.session.commit()

        return APIResponse.respond(
            {"message": "BOM updated successfully"},
            200,
        )

    except Exception as e:

        HDCoError.server_error(
            rollback_db=True,
            error=e,
        )


@product_bombing_resource.route(
    "/approve/<int:product_id>",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def approve_bom(user_id, user_role, product_id):
    """
    Approve BOM.

    Logic:
    1. If BOMMaterial already exists:
        -> only approve

    2. If BOMMaterial does not exist:
        -> migrate ProductBombing data
        -> create BOMMaterial rows
        -> approve BOM
    """

    try:

        # =========================================
        # PRODUCT VALIDATION
        # =========================================

        product = Product.get_by_id(product_id)

        if not product:

            return APIResponse.respond(
                {"message": "Product not found"},
                404,
            )

        # =========================================
        # CHECK BOMMaterial EXISTS
        # =========================================

        existing_bom = BOMMaterial.query.filter_by(parent_id=product_id).first()

        # =====================================================
        # CASE 1
        # NO BOMMaterial
        # → migrate ProductBombing
        # =====================================================

        if not existing_bom:

            old_bom_rows = ProductBombing.query.filter_by(product_id=product_id).all()

            if not old_bom_rows:

                return APIResponse.respond(
                    {"message": ("No BOM found to approve")},
                    400,
                )

            migrate_events = []
            for row in old_bom_rows:

                component_product = Product.get_by_sku(row.sku)

                if not component_product:
                    continue

                new_bom = BOMMaterial(
                    parent_id=product_id,
                    component_id=component_product.id,
                    qty_per_unit=row.quantity,
                    uom=(component_product.unit_of_measure or row.unit_of_measure),
                    level=1,
                    created_by=user_id,
                    created_at=get_ist_now(),
                )

                db.session.add(new_bom)
                migrate_events.append({
                    "parent_id": product_id,
                    "parent_sku": product.sku,
                    "component_id": component_product.id,
                    "component_sku": component_product.sku,
                    "component_name": component_product.name,
                    "action": "MIGRATED",
                    "action_source": "BOM Approval Migration",
                    "performed_by": user_id,
                    "new_data": {
                        "qty_per_unit": row.quantity,
                        "uom": (component_product.unit_of_measure or row.unit_of_measure),
                        "level": 1,
                    },
                    "remarks": "Migrated from legacy ProductBombing to BOMMaterial upon approval",
                })

            if migrate_events:
                record_bom_events_bulk(migrate_events)

        # =====================================================
        # APPROVE BOM
        # =====================================================

        product.is_bom_approved = True
        product.bom_approved_by = user_id
        product.bom_approved_at = get_ist_now()
        product.has_bom = True

        # Track approval events before commit to capture history
        try:
            from core.libs.approval_tracking import track_product_approval_events

            track_product_approval_events(product, user_id)
        except Exception as track_err:
            print(f"Tracking error: {str(track_err)}")

        db.session.commit()

        return APIResponse.respond(
            {"message": ("BOM approved successfully")},
            200,
        )

    except Exception as e:

        HDCoError.server_error(
            rollback_db=True,
            error=e,
        )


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

        record_bom_event(
            parent_id=record.product_id,
            component_sku=record.sku,
            action="DELETED",
            action_source="Legacy Product Bombing Delete API",
            performed_by=user_id,
            old_data={
                "quantity": record.quantity,
                "unit_of_measure": record.unit_of_measure,
            },
            remarks=f"Deleted legacy ProductBombing record #{record.id}",
        )

        db.session.delete(record)
        db.session.commit()
        return APIResponse.respond({"message": f"Record {record.id} is deleted"}, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route(
    "/history/<int:product_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_bom_history(user_id, user_role, product_id):
    """Get complete audit history of all BOM changes for a product."""
    try:
        from core.models.product.bom_history import BOMHistory
        from core.models.user.user import User

        history_rows = (
            db.session.query(BOMHistory, User.name, User.email)
            .outerjoin(User, BOMHistory.performed_by == User.id)
            .filter(BOMHistory.parent_id == product_id)
            .order_by(BOMHistory.performed_at.desc())
            .all()
        )

        def format_performed_at(dt):
            if not dt:
                return None
            import pytz
            if dt.tzinfo is None:
                dt = pytz.utc.localize(dt)
            return dt.astimezone(pytz.timezone("Asia/Kolkata")).isoformat()

        result = [
            {
                "id": h.id,
                "parent_id": h.parent_id,
                "parent_sku": h.parent_sku,
                "component_id": h.component_id,
                "component_sku": h.component_sku,
                "component_name": h.component_name,
                "action": h.action,
                "action_source": h.action_source,
                "context_id": h.context_id,
                "performed_by_id": h.performed_by,
                "performed_by_name": user_name or "System",
                "performed_by_email": user_email or "",
                "performed_at": format_performed_at(h.performed_at),
                "old_data": h.old_data,
                "new_data": h.new_data,
                "remarks": h.remarks,
            }
            for h, user_name, user_email in history_rows
        ]

        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@product_bombing_resource.route("/skus", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_bombing_skus(user_id, user_role):
    """
    Get all SKUs and their unit of measure for the product bombing feature.
    """
    try:
        is_bundle = request.args.get("is_bundle", "false").lower() == "true"
        # Call the new class method from the Product model
        records = Product.get_bombing_skus(is_bundle=is_bundle)

        # The result from the query is a list of tuples, so we convert it to a list of dictionaries
        sku_list = [
            {
                "id": r.id,
                "sku": r.sku,
                "name": r.name,
                "unit_of_measure": r.unit_of_measure,
                "image_url": (
                    get_sas_url(r.image_url, is_image=True) if r.image_url else None
                ),
                "type": r.type.name if r.type else None,
            }
            for r in records
        ]

        if not records:
            return APIResponse.respond({"message": "No SKUs found"}, 404)

        return APIResponse.respond(sku_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)
