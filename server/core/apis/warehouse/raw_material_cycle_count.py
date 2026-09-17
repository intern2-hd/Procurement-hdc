import pandas as pd
import tempfile
import os
import gc
from datetime import datetime, timedelta
import pytz

from flask import Blueprint, request
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers

from core.models.warehouse.cycle_count import CycleCountBatch, CycleCountBatchItem
from core.models.Worker.ProductionDailyPlan import MaterialIssueLine
from core.models.product.product import Product, TypeEnum

raw_material_cycle_count_resources = Blueprint(
    "raw_material_cycle_count_resources", __name__
)


def sync_rm_cycle_count_batch(lookback_days=15, fallback_all_rm=False):
    """
    Finds materials issued in the last `lookback_days` days from MaterialIssueLine,
    and creates/updates today's CycleCountBatch (batch_type='RawMaterial')
    using the current Product.available_stock as the baseline system_qty.
    Includes today's issuances and local dev fallback if no recent issuances exist.
    """
    now_datetime = helpers.get_ist_now_datetime()
    threshold = now_datetime - timedelta(days=lookback_days)
    today = now_datetime.date()

    issued_lines = (
        db.session.query(MaterialIssueLine.component_id)
        .filter(
            MaterialIssueLine.added_at >= threshold,
            db.or_(
                MaterialIssueLine.issued_qty > 0, MaterialIssueLine.extra_issued_qty > 0
            ),
        )
        .distinct()
        .all()
    )

    issued_component_ids = [
        row.component_id for row in issued_lines if row.component_id
    ]

    if not issued_component_ids:
        if fallback_all_rm:
            # Fallback for local testing: load active raw materials
            issued_products = (
                Product.query.filter(Product.type == TypeEnum.raw_material)
                .limit(50)
                .all()
            )
        else:
            # Automatically check extended 60-day window for local/dev environments
            extended_threshold = now_datetime - timedelta(days=60)
            fallback_lines = (
                db.session.query(MaterialIssueLine.component_id)
                .filter(
                    MaterialIssueLine.added_at >= extended_threshold,
                    db.or_(
                        MaterialIssueLine.issued_qty > 0,
                        MaterialIssueLine.extra_issued_qty > 0,
                    ),
                )
                .distinct()
                .all()
            )
            fallback_ids = [
                row.component_id for row in fallback_lines if row.component_id
            ]
            if fallback_ids:
                issued_products = Product.query.filter(
                    Product.id.in_(fallback_ids)
                ).all()
            else:
                return None
    else:
        issued_products = Product.query.filter(
            Product.id.in_(issued_component_ids)
        ).all()

    if not issued_products:
        return None

    batch = CycleCountBatch.query.filter_by(
        batch_date=today, batch_type="RawMaterial"
    ).first()
    if not batch:
        batch = CycleCountBatch(
            batch_date=today,
            batch_type="RawMaterial",
            batch_name=f"RM-CycleCount-{today.strftime('%Y-%m-%d')}",
            status="Pending",
        )
        db.session.add(batch)
        db.session.flush()

    # Fetch all existing items for this batch to avoid N+1 queries
    existing_items = CycleCountBatchItem.query.filter_by(batch_id=batch.id).all()
    existing_item_map = {item.product_id: item for item in existing_items}

    items_processed = 0
    new_items = []

    for p in issued_products:
        item = existing_item_map.get(p.id)
        system_qty = p.available_stock or 0
        if not item:
            new_item = CycleCountBatchItem(
                batch_id=batch.id,
                product_id=p.id,
                sku=p.sku,
                bin="RM Factory Floor",
                inv_bucket="Saleable",
                system_qty=system_qty,
                physical_qty=None,
                status="Pending",
            )
            new_items.append(new_item)
            items_processed += 1
        else:
            if item.status == "Pending":
                item.system_qty = system_qty
            items_processed += 1

    if new_items:
        db.session.add_all(new_items)

    db.session.commit()
    return {"batch_id": batch.id, "items_count": items_processed}


@raw_material_cycle_count_resources.route(
    "/sync-today-batch", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def sync_today_batch(user_id, user_role):
    try:
        data = request.get_json(silent=True) or {}
        lookback_days = int(data.get("lookback_days", 15))
        fallback_all_rm = bool(data.get("fallback_all_rm", False))

        res = sync_rm_cycle_count_batch(
            lookback_days=lookback_days, fallback_all_rm=fallback_all_rm
        )
        if not res:
            return APIResponse.respond(
                {
                    "message": f"No materials issued in the last {lookback_days} days. Cycle count batch not created. Tip: You can select Fallback / All RM for local testing."
                },
                200,
            )
        return APIResponse.respond(
            {
                "message": f"Successfully synced today's RM cycle count batch with {res['items_count']} items.",
                "batch_id": res["batch_id"],
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@raw_material_cycle_count_resources.route(
    "/upload-inventory-batch", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def upload_rm_inventory_batch(user_id, user_role):
    try:
        if "file" not in request.files:
            return APIResponse.respond({"message": "No file part in the request"}, 400)

        file = request.files["file"]
        if file.filename == "":
            return APIResponse.respond({"message": "No file was uploaded"}, 400)

        filename = file.filename.lower()
        if not (filename.endswith(".csv") or filename.endswith(".xlsx")):
            return APIResponse.respond(
                {"message": "Invalid file format. Please upload a .csv or .xlsx file"},
                400,
            )

        # Current time helpers (datetime objects)
        now_datetime = helpers.get_ist_now_datetime()
        fifteen_days_ago = now_datetime - timedelta(days=15)
        today = now_datetime.date()

        # Get unique component SKUs issued in the last 15 days (or extended 60-day fallback for local dev)
        issued_lines = (
            db.session.query(MaterialIssueLine.component_id)
            .filter(
                MaterialIssueLine.added_at >= fifteen_days_ago,
                db.or_(
                    MaterialIssueLine.issued_qty > 0,
                    MaterialIssueLine.extra_issued_qty > 0,
                ),
            )
            .distinct()
            .all()
        )

        issued_component_ids = [
            row.component_id for row in issued_lines if row.component_id
        ]

        if not issued_component_ids:
            # Check 60-day extended fallback
            extended_threshold = now_datetime - timedelta(days=60)
            fallback_lines = (
                db.session.query(MaterialIssueLine.component_id)
                .filter(
                    MaterialIssueLine.added_at >= extended_threshold,
                    db.or_(
                        MaterialIssueLine.issued_qty > 0,
                        MaterialIssueLine.extra_issued_qty > 0,
                    ),
                )
                .distinct()
                .all()
            )
            issued_component_ids = [
                row.component_id for row in fallback_lines if row.component_id
            ]

        if not issued_component_ids:
            # Fallback to active raw materials so local testing is never blocked
            raw_mat_prods = (
                Product.query.filter(Product.type == TypeEnum.raw_material)
                .limit(50)
                .all()
            )
            issued_component_ids = [p.id for p in raw_mat_prods]

        if not issued_component_ids:
            return APIResponse.respond(
                {
                    "message": "No materials were issued in the last 15 days. Cycle count batch not created."
                },
                200,
            )

        issued_products = Product.query.filter(
            Product.id.in_(issued_component_ids)
        ).all()
        issued_skus = {p.sku.strip().lower(): p for p in issued_products if p.sku}

        # Parse uploaded file with streaming to avoid heavy memory overhead
        temp_file_path = None
        stock_updates = {}
        try:
            with tempfile.NamedTemporaryFile(
                delete=False, suffix=os.path.splitext(filename)[1]
            ) as temp_file:
                file.save(temp_file.name)
                temp_file_path = temp_file.name

            if filename.endswith(".xlsx"):
                import openpyxl

                wb = openpyxl.load_workbook(
                    temp_file_path, read_only=True, data_only=True
                )
                ws = wb.active
                for row in ws.iter_rows(values_only=True):
                    if not row or len(row) < 3:
                        continue
                    raw_sku = row[0]
                    if raw_sku is None:
                        continue
                    if isinstance(raw_sku, float) and raw_sku.is_integer():
                        sku_val = str(int(raw_sku)).strip().lower()
                    else:
                        sku_val = str(raw_sku).strip().lower()

                    if "grand total" in sku_val:
                        continue

                    if sku_val in issued_skus:
                        raw_qty = row[2]
                        if raw_qty is not None and str(raw_qty).strip() != "":
                            try:
                                qty_clean = float(str(raw_qty).replace(",", "").strip())
                                stock_updates[sku_val] = max(0.0, qty_clean)
                            except (ValueError, TypeError):
                                pass
                wb.close()
            else:
                import csv

                with open(
                    temp_file_path, "r", encoding="utf-8-sig", errors="ignore"
                ) as f:
                    reader = csv.reader(f)
                    for row in reader:
                        if not row or len(row) < 3:
                            continue
                        raw_sku = row[0]
                        if not raw_sku:
                            continue
                        sku_val = str(raw_sku).strip().lower()
                        if "grand total" in sku_val:
                            continue

                        if sku_val in issued_skus:
                            raw_qty = row[2]
                            if raw_qty and str(raw_qty).strip():
                                try:
                                    qty_clean = float(
                                        str(raw_qty).replace(",", "").strip()
                                    )
                                    stock_updates[sku_val] = max(0.0, qty_clean)
                                except (ValueError, TypeError):
                                    pass

        finally:
            if temp_file_path and os.path.exists(temp_file_path):
                os.unlink(temp_file_path)
            gc.collect()

        # Create Cycle Count Batch
        batch = CycleCountBatch.query.filter_by(
            batch_date=today, batch_type="RawMaterial"
        ).first()

        if not batch:
            batch_name = f"RM-CycleCount-{today.strftime('%Y-%m-%d')}"
            batch = CycleCountBatch(
                batch_date=today,
                batch_type="RawMaterial",
                batch_name=batch_name,
                status="Pending",
            )
            db.session.add(batch)
            db.session.flush()

        items_processed = 0

        for sku_key, p in issued_skus.items():
            # Use uploaded stock if available, else product's current available stock
            system_qty = int(stock_updates.get(sku_key, p.available_stock or 0))

            # Check if item already exists in today's batch
            item = CycleCountBatchItem.query.filter_by(
                batch_id=batch.id, product_id=p.id
            ).first()
            if not item:
                item = CycleCountBatchItem(
                    batch_id=batch.id,
                    product_id=p.id,
                    sku=p.sku,
                    bin="RM Factory Floor",
                    inv_bucket="Saleable",
                    system_qty=system_qty,
                    physical_qty=None,
                    status="Pending",
                    counted_at=None,
                    counted_by=None,
                    rectified_physical_qty=None,
                    remarks=None,
                    rectification_reason=None,
                    rectified_by=None,
                    rectified_at=None,
                )
                db.session.add(item)
            else:
                # If already exists and still pending, update system_qty baseline
                if item.status == "Pending":
                    item.system_qty = system_qty

            items_processed += 1

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Successfully created RM cycle count batch with {items_processed} items pending physical count.",
                "batch_id": batch.id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@raw_material_cycle_count_resources.route(
    "/list-raw-material-batches", methods=["GET"], strict_slashes=False
)
@check_jwt
def list_rm_batches(user_id, user_role):
    try:
        batches = (
            CycleCountBatch.query.filter_by(batch_type="RawMaterial")
            .order_by(CycleCountBatch.created_at.desc())
            .all()
        )

        result = []
        for b in batches:
            total_items = CycleCountBatchItem.query.filter_by(batch_id=b.id).count()
            completed_items = CycleCountBatchItem.query.filter(
                CycleCountBatchItem.batch_id == b.id,
                CycleCountBatchItem.status.in_(["Matched", "Completed", "Closed"]),
            ).count()

            result.append(
                {
                    "id": b.id,
                    "batch_date": b.batch_date.strftime("%d %b %Y"),
                    "batch_name": b.batch_name,
                    "status": b.status,
                    "created_at": b.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                    "completed_at": (
                        b.completed_at.strftime("%Y-%m-%d %H:%M:%S")
                        if b.completed_at
                        else None
                    ),
                    "total_items": total_items,
                    "completed_items": completed_items,
                }
            )

        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))


@raw_material_cycle_count_resources.route(
    "/get-rm-batch-details", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_rm_batch_details(user_id, user_role):
    try:
        batch_id = request.args.get("id")
        if not batch_id:
            return APIResponse.respond({"message": "Batch ID required"}, 400)

        batch = CycleCountBatch.query.filter_by(
            id=batch_id, batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        items = CycleCountBatchItem.query.filter_by(batch_id=batch.id).all()

        # Group by SKU
        sku_map = {}
        for item in items:
            if item.sku not in sku_map:
                sku_map[item.sku] = {
                    "sku": item.sku,
                    "product_id": item.product_id,
                    "product_name": item.product.name if item.product else "",
                    "image_url": item.product.image_url if item.product else "",
                    "status": item.status,
                    "items": [],
                }

            sku_map[item.sku]["items"].append(
                {
                    "id": item.id,
                    "bin": item.bin,
                    "inv_bucket": item.inv_bucket,
                    "system_qty": item.system_qty,
                    "physical_qty": item.physical_qty,
                    "status": item.status,
                    "counted_at": (
                        item.counted_at.strftime("%Y-%m-%d %H:%M:%S")
                        if item.counted_at
                        else None
                    ),
                    "rectified_physical_qty": item.rectified_physical_qty,
                    "remarks": item.remarks,
                    "rectification_reason": item.rectification_reason,
                }
            )

        tab_counts = {
            "PENDING": sum(1 for g in sku_map.values() if g["status"] == "Pending"),
            "COMPLETED": sum(1 for g in sku_map.values() if g["status"] == "Matched"),
            "CLOSED": sum(1 for g in sku_map.values() if g["status"] == "Closed"),
        }

        return APIResponse.respond(
            {
                "id": batch.id,
                "batch_date": batch.batch_date.strftime("%d %b %Y"),
                "batch_name": batch.batch_name,
                "status": batch.status,
                "created_at": batch.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                "completed_at": (
                    batch.completed_at.strftime("%Y-%m-%d %H:%M:%S")
                    if batch.completed_at
                    else None
                ),
                "skus": list(sku_map.values()),
                "tab_counts": tab_counts,
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@raw_material_cycle_count_resources.route(
    "/verify-rm-sku", methods=["POST"], strict_slashes=False
)
@check_jwt
def verify_rm_sku(user_id, user_role):
    try:
        data = request.get_json() or {}
        batch_id = data.get("batch_id")
        sku = data.get("sku")
        physical_qty = data.get("physical_qty")

        if not batch_id or not sku or physical_qty is None:
            return APIResponse.respond(
                {"message": "batch_id, sku, and physical_qty are required"}, 400
            )

        try:
            physical_qty = int(physical_qty)
            if physical_qty < 0:
                return APIResponse.respond(
                    {"message": "Physical quantity cannot be negative"}, 400
                )
        except (ValueError, TypeError):
            return APIResponse.respond({"message": "Invalid physical quantity"}, 400)

        batch = CycleCountBatch.query.filter_by(
            id=batch_id, batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        items = CycleCountBatchItem.query.filter_by(batch_id=batch.id, sku=sku).all()
        if not items:
            return APIResponse.respond({"message": "SKU not found in batch"}, 404)

        now = helpers.get_ist_now_aware()
        for item in items:
            item.physical_qty = physical_qty
            item.counted_at = now
            item.counted_by = user_id

            if physical_qty == item.system_qty:
                item.status = "Matched"
                item.rectified_physical_qty = physical_qty
                item.remarks = "Matched physically"
            else:
                # Instant Auto-Rectification!
                item.status = "Closed"
                item.rectified_physical_qty = physical_qty
                item.rectification_reason = "Discrepancy (Auto-Rectified)"
                item.remarks = f"Auto-rectified: System was {item.system_qty}, physical count entered {physical_qty}"
                item.rectified_at = now
                item.rectified_by = user_id

                # Update product available stock directly in the database
                if item.product:
                    item.product.available_stock = physical_qty
                    item.product.stock_updated_at = now

        db.session.flush()

        # Check if all items in batch are completed
        pending_count = CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == batch.id,
            CycleCountBatchItem.status == "Pending",
        ).count()

        if pending_count == 0:
            batch.status = "Completed"
            batch.completed_at = now
        else:
            batch.status = "Pending"

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Physical count verified and auto-rectified successfully",
                "sku": sku,
                "physical_qty": physical_qty,
                "batch_status": batch.status,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))
