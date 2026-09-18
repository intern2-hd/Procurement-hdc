import pandas as pd
import tempfile
import os
import gc
import io
from datetime import datetime, timedelta
import pytz

from flask import Blueprint, request, send_file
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
                    "uom": item.product.unit_of_measure if item.product else "",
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


# ---------------------------------------------------------------------------
# EXCEL DOWNLOAD — Prahlad downloads this, fills Physical Qty, re-uploads
# ---------------------------------------------------------------------------
@raw_material_cycle_count_resources.route(
    "/download-rm-batch-excel/<int:batch_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
def download_rm_batch_excel(user_id, user_role, batch_id):
    """
    Generate and return an Excel file for a given RM cycle count batch.
    Columns: SKU | Product Name | UOM | System Stock | Physical Count (blank for Pending)
    Prahlad fills in the Physical Count column and uploads it back via upload-rm-batch-counts.
    """
    try:
        batch = CycleCountBatch.query.filter_by(
            id=batch_id, batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        items = (
            CycleCountBatchItem.query.filter_by(batch_id=batch.id)
            .order_by(CycleCountBatchItem.sku)
            .all()
        )

        rows = []
        for item in items:
            uom = item.product.unit_of_measure if item.product else ""
            prod_name = item.product.name if item.product else ""
            rows.append(
                {
                    "SKU": item.sku,
                    "Product Name": prod_name,
                    "UOM": uom or "Pcs",
                    "System Stock": item.system_qty,
                    # Physical Count: pre-fill if already counted, else leave blank
                    "Physical Count": (
                        int(item.physical_qty)
                        if item.physical_qty is not None
                        else ""
                    ),
                    "Status": item.status,
                    "Remarks": item.remarks or "",
                }
            )

        df = pd.DataFrame(rows)

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="RM Cycle Count")

            # Style the sheet
            wb = writer.book
            ws = writer.sheets["RM Cycle Count"]

            # Set column widths
            col_widths = {
                "A": 22,  # SKU
                "B": 45,  # Product Name
                "C": 12,  # UOM
                "D": 16,  # System Stock
                "E": 18,  # Physical Count
                "F": 14,  # Status
                "G": 40,  # Remarks
            }
            for col_letter, width in col_widths.items():
                ws.column_dimensions[col_letter].width = width

            # Light yellow highlight for Physical Count column header (E1) to guide Prahlad
            from openpyxl.styles import PatternFill, Font, Alignment

            yellow_fill = PatternFill(
                start_color="FFF9C4", end_color="FFF9C4", fill_type="solid"
            )
            header_font = Font(bold=True)
            for cell in ws[1]:  # header row
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center")
            ws["E1"].fill = yellow_fill  # highlight Physical Count header

            # Highlight Physical Count cells for Pending items
            light_green_fill = PatternFill(
                start_color="E8F5E9", end_color="E8F5E9", fill_type="solid"
            )
            for row_idx, item in enumerate(items, start=2):  # data starts at row 2
                if item.status == "Pending":
                    ws[f"E{row_idx}"].fill = light_green_fill

        output.seek(0)
        safe_batch_name = batch.batch_name.replace("/", "-").replace(" ", "_")
        filename = f"{safe_batch_name}_cycle_count.xlsx"

        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ---------------------------------------------------------------------------
# MISMATCHED REPORT — Download only the Auto-Rectified (Closed) SKUs
# ---------------------------------------------------------------------------
@raw_material_cycle_count_resources.route(
    "/download-rm-batch-mismatched-excel/<int:batch_id>",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
def download_rm_batch_mismatched_excel(user_id, user_role, batch_id):
    """
    Generate and return a Discrepancy Report Excel for a given RM cycle count batch.
    Only includes items with status='Closed' (Auto-Rectified, i.e. physical != system).
    Columns: SKU | Product Name | UOM | System Stock | Physical Count | Difference | Difference % | Rectified At | Remarks
    """
    try:
        batch = CycleCountBatch.query.filter_by(
            id=batch_id, batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        items = (
            CycleCountBatchItem.query.filter_by(batch_id=batch.id, status="Closed")
            .order_by(CycleCountBatchItem.sku)
            .all()
        )

        if not items:
            return APIResponse.respond(
                {"message": "No mismatched (auto-rectified) items found in this batch."},
                404,
            )

        rows = []
        for item in items:
            uom = (item.product.unit_of_measure if item.product else "") or "Pcs"
            prod_name = item.product.name if item.product else ""
            sys_qty = item.system_qty or 0
            phy_qty = int(item.physical_qty) if item.physical_qty is not None else 0
            diff = phy_qty - sys_qty
            diff_pct = round((diff / sys_qty * 100), 2) if sys_qty != 0 else None
            rectified_at_str = (
                item.rectified_at.strftime("%d %b %Y %H:%M")
                if item.rectified_at
                else ""
            )
            rows.append(
                {
                    "SKU": item.sku,
                    "Product Name": prod_name,
                    "UOM": uom,
                    "System Stock": sys_qty,
                    "Physical Count": phy_qty,
                    "Difference": diff,
                    "Difference %": diff_pct if diff_pct is not None else "N/A",
                    "Rectified At": rectified_at_str,
                    "Remarks": item.remarks or "",
                }
            )

        df = pd.DataFrame(rows)

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="Discrepancy Report")

            ws = writer.sheets["Discrepancy Report"]

            col_widths = {
                "A": 22, "B": 45, "C": 10, "D": 16,
                "E": 18,  "F": 14, "G": 15, "H": 20, "I": 45,
            }
            for col_letter, width in col_widths.items():
                ws.column_dimensions[col_letter].width = width

            from openpyxl.styles import PatternFill, Font, Alignment

            header_font = Font(bold=True, color="FFFFFF")
            header_fill = PatternFill(start_color="C0392B", end_color="C0392B", fill_type="solid")
            center = Alignment(horizontal="center")

            for cell in ws[1]:
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = center

            red_row_fill = PatternFill(start_color="FFEBEE", end_color="FFEBEE", fill_type="solid")
            orange_row_fill = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")
            red_font = Font(color="C62828", bold=True)
            orange_font = Font(color="E65100", bold=True)

            for row_idx, item in enumerate(items, start=2):
                sys_qty = item.system_qty or 0
                phy_qty = int(item.physical_qty) if item.physical_qty is not None else 0
                diff_val = phy_qty - sys_qty
                row_fill = red_row_fill if diff_val < 0 else orange_row_fill
                diff_font = red_font if diff_val < 0 else orange_font

                for col_idx in range(1, 10):
                    ws.cell(row=row_idx, column=col_idx).fill = row_fill

                ws.cell(row=row_idx, column=6).font = diff_font
                ws.cell(row=row_idx, column=7).font = diff_font

        output.seek(0)
        safe_batch_name = batch.batch_name.replace("/", "-").replace(" ", "_")
        filename = f"{safe_batch_name}_MISMATCHED_report.xlsx"

        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ---------------------------------------------------------------------------
# EXCEL UPLOAD — Prahlad uploads the filled Physical Count Excel
# ---------------------------------------------------------------------------
@raw_material_cycle_count_resources.route(
    "/upload-rm-batch-counts", methods=["POST"], strict_slashes=False
)
@check_jwt
def upload_rm_batch_counts(user_id, user_role):
    """
    Accepts a filled Physical Count Excel (downloaded from download-rm-batch-excel).
    Reads the SKU → Physical Count mapping and calls the same auto-rectify logic as verify_rm_sku.
    Expected columns in the uploaded file: SKU | Physical Count
    """
    try:
        batch_id = request.form.get("batch_id")
        if not batch_id:
            return APIResponse.respond({"message": "batch_id is required as form field"}, 400)

        if "file" not in request.files:
            return APIResponse.respond({"message": "No file uploaded"}, 400)

        file = request.files["file"]
        filename = file.filename.lower() if file.filename else ""
        if not (filename.endswith(".xlsx") or filename.endswith(".csv")):
            return APIResponse.respond(
                {"message": "Invalid file format. Upload the .xlsx or .csv downloaded template."}, 400
            )

        batch = CycleCountBatch.query.filter_by(
            id=int(batch_id), batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        # Parse file
        temp_path = None
        try:
            suffix = ".xlsx" if filename.endswith(".xlsx") else ".csv"
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                file.save(tmp.name)
                temp_path = tmp.name

            if filename.endswith(".xlsx"):
                df = pd.read_excel(temp_path, engine="openpyxl", dtype=str)
            else:
                df = pd.read_csv(temp_path, dtype=str)
        finally:
            if temp_path and os.path.exists(temp_path):
                os.unlink(temp_path)
            gc.collect()

        # Normalise column names
        df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]

        if "sku" not in df.columns or "physical_count" not in df.columns:
            return APIResponse.respond(
                {
                    "message": "Required columns missing. File must have 'SKU' and 'Physical Count' columns."
                },
                400,
            )

        df = df[["sku", "physical_count"]].dropna(subset=["sku"])
        df["sku"] = df["sku"].astype(str).str.strip()
        df["physical_count"] = df["physical_count"].astype(str).str.strip()

        now = helpers.get_ist_now_aware()
        processed = []
        skipped = []
        errors = []

        for _, row in df.iterrows():
            sku_val = row["sku"]
            raw_qty = row["physical_count"]

            # Skip blank physical_count rows (not yet filled)
            if not raw_qty or raw_qty.lower() in ("", "nan", "none", "-"):
                skipped.append({"sku": sku_val, "reason": "Physical count not filled"})
                continue

            try:
                physical_qty = int(float(raw_qty))
                if physical_qty < 0:
                    raise ValueError("Negative quantity")
            except (ValueError, TypeError):
                errors.append({"sku": sku_val, "reason": f"Invalid qty: '{raw_qty}'"})
                continue

            items = CycleCountBatchItem.query.filter_by(
                batch_id=batch.id, sku=sku_val
            ).all()
            if not items:
                skipped.append({"sku": sku_val, "reason": "SKU not in batch"})
                continue

            for item in items:
                item.physical_qty = physical_qty
                item.counted_at = now
                item.counted_by = user_id

                if physical_qty == item.system_qty:
                    item.status = "Matched"
                    item.rectified_physical_qty = physical_qty
                    item.remarks = "Matched physically (via Excel upload)"
                else:
                    item.status = "Closed"
                    item.rectified_physical_qty = physical_qty
                    item.rectification_reason = "Discrepancy (Auto-Rectified via Excel)"
                    item.remarks = (
                        f"Auto-rectified: System was {item.system_qty}, "
                        f"physical count entered {physical_qty} (Excel upload)"
                    )
                    item.rectified_at = now
                    item.rectified_by = user_id

                    if item.product:
                        item.product.available_stock = physical_qty
                        item.product.stock_updated_at = now

            processed.append(sku_val)

        db.session.flush()

        # Check if batch is fully completed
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
                "message": f"Excel counts uploaded. {len(processed)} SKUs updated, {len(skipped)} skipped, {len(errors)} errors.",
                "processed": processed,
                "skipped": skipped,
                "errors": errors,
                "batch_status": batch.status,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))

