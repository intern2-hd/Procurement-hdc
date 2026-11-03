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
from core.models.Worker.ProductionDailyPlan import (
    MaterialIssueLine,
    DispatchManifest,
    ProductionDispatch,
)
from core.models.Worker.ManufacturingPlan import ManufacturingPlan
from core.models.product.product import Product, TypeEnum
from core.models.user.user import User
from core.models.procurement.godown_inventory import GodownInventory
from sqlalchemy import func

raw_material_cycle_count_resources = Blueprint(
    "raw_material_cycle_count_resources", __name__
)


# ---------------------------------------------------------------------------
# HELPERS: Location to Godown mapping & Tally sync verification
# ---------------------------------------------------------------------------
def get_godown_location_names(location: str):
    """
    Map operational location to GodownInventory location names.
    - Ahmedabad: 'Manufacturing Unit Ahmedabad' (and 'Manufacturing Unit  Ahmedabad')
    - Delhi: 'Delhi Production Unit'
    """
    loc_clean = (location or "Ahmedabad").strip().lower()
    if "delhi" in loc_clean:
        return ["Delhi Production Unit"]
    elif "ahmedabad" in loc_clean:
        return ["Manufacturing Unit Ahmedabad", "Manufacturing Unit  Ahmedabad"]
    else:
        return [location]


def check_tally_sync_today(location: str):
    """
    Check if GodownInventory for this location has been updated today (in IST).
    Returns (is_synced: bool, last_sync_dt: datetime | None, godown_name: str).
    """
    godown_names = get_godown_location_names(location)
    primary_godown = godown_names[0]

    latest_sync = (
        db.session.query(func.max(GodownInventory.last_tally_updated_at))
        .filter(GodownInventory.location.in_(godown_names))
        .scalar()
    )

    if not latest_sync:
        return False, None, primary_godown

    # Convert to IST date for comparison
    if latest_sync.tzinfo is None:
        latest_sync_ist = pytz.timezone("Asia/Kolkata").localize(latest_sync)
    else:
        latest_sync_ist = latest_sync.astimezone(pytz.timezone("Asia/Kolkata"))

    today_ist = helpers.get_ist_now_datetime().date()
    is_today = latest_sync_ist.date() == today_ist
    return is_today, latest_sync_ist, primary_godown


def _sync_rectified_stock_to_godown(batch_location, product_id, product, physical_qty, now):
    """
    Update or insert stock into GodownInventory for the location's godown.
    Also update Product.available_stock and Product.stock_updated_at.
    """
    if product:
        product.available_stock = physical_qty
        product.stock_updated_at = now

    godown_names = get_godown_location_names(batch_location)
    primary_godown = godown_names[0]

    godown_inv = GodownInventory.query.filter(
        GodownInventory.product_id == product_id,
        GodownInventory.location.in_(godown_names),
    ).first()

    if godown_inv:
        godown_inv.qty = float(physical_qty)
        godown_inv.last_tally_updated_at = now
    else:
        uom = getattr(product, "unit_of_measure", "Nos") if product else "Nos"
        godown_inv = GodownInventory(
            product_id=product_id,
            location=primary_godown,
            qty=float(physical_qty),
            uom=uom,
            last_tally_updated_at=now,
        )
        db.session.add(godown_inv)



# ---------------------------------------------------------------------------
# HELPER: build location filter for ManufacturingPlan
# ---------------------------------------------------------------------------
def _build_loc_filter(location: str):
    """Return a SQLAlchemy filter for ManufacturingPlan.location."""
    if location and location.lower() == "ahmedabad":
        return db.or_(
            ManufacturingPlan.location == "Ahmedabad",
            ManufacturingPlan.location.ilike("%ahmedabad%"),
            ManufacturingPlan.location.is_(None),
        )
    elif location:
        return ManufacturingPlan.location.ilike(f"%{location}%")
    return None


# ---------------------------------------------------------------------------
# HELPER: get set of product_ids already counted in the last N days
# ---------------------------------------------------------------------------
def _get_recently_counted_ids(days: int = 15, location: str = "Ahmedabad") -> set:
    """
    Returns a set of product_ids that have been counted (Matched or Closed)
    in any batch for this location within the last `days` days.
    These SKUs are excluded from new batches — they were already physically
    counted within the cycle window and don't need recounting.
    Handles legacy batches where location IS NULL (all treated as Ahmedabad).
    """
    now_datetime = helpers.get_ist_now_datetime()
    threshold_date = (now_datetime - timedelta(days=days)).date()

    if location and location.lower() == "ahmedabad":
        loc_condition = db.or_(
            CycleCountBatch.location == location,
            CycleCountBatch.location.is_(None),
        )
    elif location:
        loc_condition = CycleCountBatch.location == location
    else:
        loc_condition = db.or_(
            CycleCountBatch.location == "Ahmedabad",
            CycleCountBatch.location.is_(None),
        )

    rows = (
        db.session.query(CycleCountBatchItem.product_id)
        .join(CycleCountBatch, CycleCountBatchItem.batch_id == CycleCountBatch.id)
        .filter(
            CycleCountBatch.batch_type == "RawMaterial",
            loc_condition,
            db.or_(
                CycleCountBatch.batch_date >= threshold_date,
                CycleCountBatchItem.counted_at >= now_datetime - timedelta(days=days),
            ),
            CycleCountBatchItem.status.in_(["Matched", "Closed", "Completed"]),
        )
        .distinct()
        .all()
    )
    return {row.product_id for row in rows}


def sync_rm_cycle_count_batch(lookback_days=15, fallback_all_rm=False, location="Ahmedabad", force_sync=False):
    """
    Finds materials issued in the last `lookback_days` days in Ahmedabad (or specified location)
    from MaterialIssueLine joined with DispatchManifest -> ProductionDispatch -> ManufacturingPlan,
    and creates/updates today's CycleCountBatch (batch_type='RawMaterial', location=location).

    Requires GodownInventory for this location to have been updated today by Tally sync,
    unless force_sync=True is specified.

    SKUs already counted (Matched or Closed) in any batch for this location
    within the last 15 days are excluded — they don't need to be recounted.
    """
    # 1. Enforce Today's Tally Sync Check on GodownInventory
    if not force_sync:
        is_synced, last_sync_dt, godown_name = check_tally_sync_today(location)
        if not is_synced:
            formatted_sync = (
                last_sync_dt.strftime("%Y-%m-%d %I:%M %p IST") if last_sync_dt else "Never"
            )
            raise HDCoError(
                400,
                f"Just wait, updating tally inventory. Tally inventory for {godown_name} has not been updated today (Last updated: {formatted_sync}).",
            )

    now_datetime = helpers.get_ist_now_datetime()
    threshold = now_datetime - timedelta(days=lookback_days)
    today = now_datetime.date()

    loc_filter = _build_loc_filter(location)

    issued_query = (
        db.session.query(MaterialIssueLine.component_id)
        .join(DispatchManifest, MaterialIssueLine.manifest_id == DispatchManifest.id)
        .join(ProductionDispatch, DispatchManifest.dispatch_id == ProductionDispatch.id)
        .join(ManufacturingPlan, ProductionDispatch.plan_id == ManufacturingPlan.id)
        .filter(
            MaterialIssueLine.added_at >= threshold,
            db.or_(
                MaterialIssueLine.issued_qty > 0, MaterialIssueLine.extra_issued_qty > 0
            ),
        )
    )
    if loc_filter is not None:
        issued_query = issued_query.filter(loc_filter)

    issued_lines = issued_query.distinct().all()
    issued_component_ids = [row.component_id for row in issued_lines if row.component_id]

    if not issued_component_ids:
        if fallback_all_rm:
            prod_query = Product.query.filter(Product.type == TypeEnum.raw_material)
            if location and location.lower() == "ahmedabad":
                prod_query = prod_query.filter(
                    db.or_(
                        Product.rm_bin.isnot(None),
                        Product.rm_delhi_bin.is_(None),
                    )
                )
            issued_products = prod_query.limit(50).all()
        else:
            extended_threshold = now_datetime - timedelta(days=60)
            fallback_query = (
                db.session.query(MaterialIssueLine.component_id)
                .join(DispatchManifest, MaterialIssueLine.manifest_id == DispatchManifest.id)
                .join(ProductionDispatch, DispatchManifest.dispatch_id == ProductionDispatch.id)
                .join(ManufacturingPlan, ProductionDispatch.plan_id == ManufacturingPlan.id)
                .filter(
                    MaterialIssueLine.added_at >= extended_threshold,
                    db.or_(
                        MaterialIssueLine.issued_qty > 0,
                        MaterialIssueLine.extra_issued_qty > 0,
                    ),
                )
            )
            if loc_filter is not None:
                fallback_query = fallback_query.filter(loc_filter)

            fallback_lines = fallback_query.distinct().all()
            fallback_ids = [row.component_id for row in fallback_lines if row.component_id]
            if fallback_ids:
                issued_products = Product.query.filter(Product.id.in_(fallback_ids)).all()
            else:
                return None
    else:
        issued_products = Product.query.filter(Product.id.in_(issued_component_ids)).all()

    if not issued_products:
        return None

    # --- Exclude SKUs already counted in last 15 days for this location ---
    recently_counted_ids = _get_recently_counted_ids(days=15, location=location)

    # Find or create today's batch scoped to this location
    loc_batch_filter = (
        db.or_(CycleCountBatch.location == location, CycleCountBatch.location.is_(None))
        if location and location.lower() == "ahmedabad"
        else CycleCountBatch.location == location
    )
    batch = CycleCountBatch.query.filter(
        CycleCountBatch.batch_date == today,
        CycleCountBatch.batch_type == "RawMaterial",
        loc_batch_filter,
    ).first()
    if not batch:
        loc_name = location or "Ahmedabad"
        batch = CycleCountBatch(
            batch_date=today,
            batch_type="RawMaterial",
            location=location,
            batch_name=f"RM-CycleCount-{loc_name}-{today.strftime('%Y-%m-%d')}",
            status="Pending",
        )
        db.session.add(batch)
        db.session.flush()

    # Clean up any existing Pending items in this batch that were already counted in the last 15 days
    if recently_counted_ids:
        CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == batch.id,
            CycleCountBatchItem.product_id.in_(recently_counted_ids),
            CycleCountBatchItem.status == "Pending",
        ).delete(synchronize_session=False)
        db.session.flush()

    # Pre-fetch system stock from GodownInventory for this location's godown
    godown_names = get_godown_location_names(location)
    prod_ids = [p.id for p in issued_products]
    godown_stocks = (
        db.session.query(
            GodownInventory.product_id,
            func.sum(GodownInventory.qty).label("total_godown_qty"),
        )
        .filter(
            GodownInventory.product_id.in_(prod_ids),
            GodownInventory.location.in_(godown_names),
        )
        .group_by(GodownInventory.product_id)
        .all()
    )
    godown_stock_map = {r.product_id: int(r.total_godown_qty or 0) for r in godown_stocks}

    # Fetch all existing items for this batch
    existing_items = CycleCountBatchItem.query.filter_by(batch_id=batch.id).all()
    existing_item_map = {item.product_id: item for item in existing_items}

    items_processed = 0
    skipped_counted = 0
    new_items = []

    for p in issued_products:
        # Skip if already counted in last 15 days
        if p.id in recently_counted_ids:
            skipped_counted += 1
            continue

        item = existing_item_map.get(p.id)
        system_qty = godown_stock_map.get(p.id, 0)

        loc_lower = (location or "").lower()
        if "delhi" in loc_lower:
            bin_name = p.rm_delhi_bin or "Delhi Production Unit"
        elif "ahmedabad" in loc_lower:
            bin_name = p.rm_bin or "Manufacturing Unit Ahmedabad"
        else:
            bin_name = p.rm_bin or f"RM Factory Floor ({location})"

        if not item:
            new_item = CycleCountBatchItem(
                batch_id=batch.id,
                product_id=p.id,
                sku=p.sku,
                bin=bin_name,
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
    return {
        "batch_id": batch.id,
        "items_count": items_processed,
        "skipped_already_counted": skipped_counted,
    }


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
        force_sync = bool(data.get("force_sync", False))
        location = str(data.get("location", "")).strip()
        if not location:
            req_user = User.get_by_id(user_id)
            location = getattr(req_user, "location", None) or "Ahmedabad"

        res = sync_rm_cycle_count_batch(
            lookback_days=lookback_days,
            fallback_all_rm=fallback_all_rm,
            location=location,
            force_sync=force_sync,
        )
        if not res:
            return APIResponse.respond(
                {
                    "message": f"No materials issued in {location} in the last {lookback_days} days. Cycle count batch not created."
                },
                200,
            )
        skipped = res.get("skipped_already_counted", 0)
        skip_msg = f" ({skipped} SKUs skipped — already counted in last 15 days)" if skipped else ""
        return APIResponse.respond(
            {
                "message": f"Successfully synced today's {location} RM cycle count batch with {res['items_count']} items.{skip_msg}",
                "batch_id": res["batch_id"],
                "skipped_already_counted": skipped,
            },
            200,
        )
    except HDCoError as e:
        db.session.rollback()
        return APIResponse.respond({"message": e.message}, e.status_code)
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
        location = (request.form.get("location") or request.args.get("location") or "Ahmedabad").strip()

        # Location filter
        loc_filter = _build_loc_filter(location)

        # Get unique component SKUs issued in this location in the last 15 days
        issued_lines = (
            db.session.query(MaterialIssueLine.component_id)
            .join(DispatchManifest, MaterialIssueLine.manifest_id == DispatchManifest.id)
            .join(ProductionDispatch, DispatchManifest.dispatch_id == ProductionDispatch.id)
            .join(ManufacturingPlan, ProductionDispatch.plan_id == ManufacturingPlan.id)
            .filter(
                MaterialIssueLine.added_at >= fifteen_days_ago,
                db.or_(
                    MaterialIssueLine.issued_qty > 0,
                    MaterialIssueLine.extra_issued_qty > 0,
                ),
            )
        )
        if loc_filter is not None:
            issued_lines = issued_lines.filter(loc_filter)
        issued_lines = issued_lines.distinct().all()

        issued_component_ids = [
            row.component_id for row in issued_lines if row.component_id
        ]

        if not issued_component_ids:
            # Check 60-day extended fallback for this location
            extended_threshold = now_datetime - timedelta(days=60)
            fallback_lines = (
                db.session.query(MaterialIssueLine.component_id)
                .join(DispatchManifest, MaterialIssueLine.manifest_id == DispatchManifest.id)
                .join(ProductionDispatch, DispatchManifest.dispatch_id == ProductionDispatch.id)
                .join(ManufacturingPlan, ProductionDispatch.plan_id == ManufacturingPlan.id)
                .filter(
                    loc_filter,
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
            prod_query = Product.query.filter(Product.type == TypeEnum.raw_material)
            if location.lower() == "ahmedabad":
                prod_query = prod_query.filter(
                    db.or_(
                        Product.rm_bin.isnot(None),
                        Product.rm_delhi_bin.is_(None),
                    )
                )
            raw_mat_prods = prod_query.limit(50).all()
            issued_component_ids = [p.id for p in raw_mat_prods]

        if not issued_component_ids:
            return APIResponse.respond(
                {
                    "message": f"No materials were issued in {location} in the last 15 days. Cycle count batch not created."
                },
                200,
            )

        # --- Exclude SKUs already counted in last 15 days for this location ---
        recently_counted_ids = _get_recently_counted_ids(days=15, location=location)

        issued_products = Product.query.filter(Product.id.in_(issued_component_ids)).all()
        # Filter out recently counted SKUs before building the map
        issued_products = [p for p in issued_products if p.id not in recently_counted_ids]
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

        # Find or create today's batch scoped to this location
        loc_batch_filter = (
            db.or_(CycleCountBatch.location == location, CycleCountBatch.location.is_(None))
            if location and location.lower() == "ahmedabad"
            else CycleCountBatch.location == location
        )
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.batch_date == today,
            CycleCountBatch.batch_type == "RawMaterial",
            loc_batch_filter,
        ).first()

        if not batch:
            loc_name = location or "Ahmedabad"
            batch_name = f"RM-CycleCount-{loc_name}-{today.strftime('%Y-%m-%d')}"
            batch = CycleCountBatch(
                batch_date=today,
                batch_type="RawMaterial",
                location=location,
                batch_name=batch_name,
                status="Pending",
            )
            db.session.add(batch)
            db.session.flush()

        # Clean up any existing Pending items in this batch that were already counted in the last 15 days
        if recently_counted_ids:
            CycleCountBatchItem.query.filter(
                CycleCountBatchItem.batch_id == batch.id,
                CycleCountBatchItem.product_id.in_(recently_counted_ids),
                CycleCountBatchItem.status == "Pending",
            ).delete(synchronize_session=False)
            db.session.flush()

        # Pre-fetch godown stock for baseline fallback if not in uploaded file
        godown_names = get_godown_location_names(location)
        prod_ids = [p.id for p in issued_skus.values()]
        godown_stocks = (
            db.session.query(
                GodownInventory.product_id,
                func.sum(GodownInventory.qty).label("total_godown_qty"),
            )
            .filter(
                GodownInventory.product_id.in_(prod_ids),
                GodownInventory.location.in_(godown_names),
            )
            .group_by(GodownInventory.product_id)
            .all()
        )
        godown_stock_map = {r.product_id: int(r.total_godown_qty or 0) for r in godown_stocks}

        items_processed = 0

        for sku_key, p in issued_skus.items():
            # Use uploaded stock if available, else godown inventory for this location
            fallback_stock = godown_stock_map.get(p.id, 0)
            system_qty = int(stock_updates.get(sku_key, fallback_stock))

            loc_lower = (location or "").lower()
            if "delhi" in loc_lower:
                bin_name = p.rm_delhi_bin or "Delhi Production Unit"
            elif "ahmedabad" in loc_lower:
                bin_name = p.rm_bin or "Manufacturing Unit Ahmedabad"
            else:
                bin_name = p.rm_bin or f"RM Factory Floor ({location})"

            # Check if item already exists in today's batch
            item = CycleCountBatchItem.query.filter_by(
                batch_id=batch.id, product_id=p.id
            ).first()
            if not item:
                item = CycleCountBatchItem(
                    batch_id=batch.id,
                    product_id=p.id,
                    sku=p.sku,
                    bin=bin_name,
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
                "message": f"Successfully created RM cycle count batch for {location} with {items_processed} items pending physical count.",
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
        location = request.args.get("location", "").strip() or None

        if not location:
            req_user = User.get_by_id(user_id)
            user_loc = getattr(req_user, "location", None)
            if user_loc and user_role not in [1, 7]:
                location = user_loc

        today_date = helpers.get_ist_now_datetime().date()

        query = CycleCountBatch.query.filter_by(batch_type="RawMaterial")
        if location:

            if location.lower() == "ahmedabad":
                query = query.filter(
                    db.or_(
                        CycleCountBatch.location == location,
                        CycleCountBatch.location.is_(None),
                    )
                )
            else:
                query = query.filter(CycleCountBatch.location == location)

        batches = query.order_by(CycleCountBatch.created_at.desc()).all()
        batch_ids = [b.id for b in batches]
        stats_map = {}
        if batch_ids:
            from sqlalchemy import func, case

            stats_rows = (
                db.session.query(
                    CycleCountBatchItem.batch_id,
                    func.count(CycleCountBatchItem.id).label("total_items"),
                    func.count(
                        case(
                            (
                                CycleCountBatchItem.status.in_(
                                    ["Matched", "Completed", "Closed"]
                                ),
                                1,
                            ),
                            else_=None,
                        )
                    ).label("completed_items"),
                )
                .filter(CycleCountBatchItem.batch_id.in_(batch_ids))
                .group_by(CycleCountBatchItem.batch_id)
                .all()
            )
            for row in stats_rows:
                stats_map[row.batch_id] = {
                    "total_items": row.total_items,
                    "completed_items": row.completed_items,
                }

        result = []
        for b in batches:
            stats = stats_map.get(b.id, {"total_items": 0, "completed_items": 0})
            total_items = stats["total_items"]
            completed_items = stats["completed_items"]

            verified_by_name = None
            if b.verified_by and b.verified_user:
                verified_by_name = getattr(b.verified_user, "name", str(b.verified_by))

            result.append(
                {
                    "id": b.id,
                    "batch_date": b.batch_date.strftime("%d %b %Y"),
                    "batch_name": b.batch_name,
                    "location": b.location or "Ahmedabad",
                    "status": b.status,
                    "created_at": b.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                    "completed_at": (
                        b.completed_at.strftime("%Y-%m-%d %H:%M:%S") if b.completed_at else None
                    ),
                    "verified_by": b.verified_by,
                    "verified_by_name": verified_by_name,
                    "verified_at": (
                        b.verified_at.strftime("%Y-%m-%d %H:%M:%S") if b.verified_at else None
                    ),
                    "is_today": b.batch_date == today_date,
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
        from sqlalchemy.orm import joinedload
        from core.libs.azure_blob import get_sas_url

        batch_id = request.args.get("id")
        if not batch_id:
            return APIResponse.respond({"message": "Batch ID required"}, 400)

        batch = CycleCountBatch.query.filter_by(
            id=batch_id, batch_type="RawMaterial"
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        # Eagerly load product in a single query — avoids N+1 problem
        items = (
            CycleCountBatchItem.query
            .filter_by(batch_id=batch.id)
            .options(joinedload(CycleCountBatchItem.product))
            .all()
        )

        # Group by SKU
        sku_map = {}
        for item in items:
            if item.sku not in sku_map:
                p = item.product
                raw_img = p.image_url if p else None
                try:
                    image_url = get_sas_url(raw_img, is_image=True) if raw_img else None
                except Exception:
                    image_url = raw_img  # fallback to raw if SAS generation fails
                sku_map[item.sku] = {
                    "sku": item.sku,
                    "product_id": item.product_id,
                    "product_name": p.name if p else "",
                    "image_url": image_url,
                    "uom": p.unit_of_measure if p else "",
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

        today_date = helpers.get_ist_now_datetime().date()
        verified_by_name = None
        if batch.verified_by and batch.verified_user:
            verified_by_name = getattr(batch.verified_user, "name", str(batch.verified_by))

        return APIResponse.respond(
            {
                "id": batch.id,
                "batch_date": batch.batch_date.strftime("%d %b %Y"),
                "batch_name": batch.batch_name,
                "location": batch.location or "Ahmedabad",
                "status": batch.status,
                "created_at": batch.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                "completed_at": (
                    batch.completed_at.strftime("%Y-%m-%d %H:%M:%S") if batch.completed_at else None
                ),
                "verified_by": batch.verified_by,
                "verified_by_name": verified_by_name,
                "verified_at": (
                    batch.verified_at.strftime("%Y-%m-%d %H:%M:%S") if batch.verified_at else None
                ),
                "is_today": batch.batch_date == today_date,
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

                # Update product available stock and godown inventory directly in the database
                _sync_rectified_stock_to_godown(
                    batch.location, item.product_id, item.product, physical_qty, now
                )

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
# POST /verify-batch  — Managerial sign-off: mark entire batch as Verified
# ---------------------------------------------------------------------------
@raw_material_cycle_count_resources.route(
    "/verify-batch", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def verify_batch(user_id, user_role):
    """
    Mark a batch as 'Verified' — records who verified it and when.
    This is a managerial sign-off AFTER all physical counts are done.
    """
    try:
        data = request.get_json() or {}
        batch_id = data.get("batch_id")
        if not batch_id:
            return APIResponse.respond({"message": "batch_id is required"}, 400)

        batch = CycleCountBatch.query.filter_by(id=batch_id, batch_type="RawMaterial").first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        now = helpers.get_ist_now_aware()
        batch.verified_by = user_id
        batch.verified_at = now
        batch.status = "Verified"

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Batch marked as verified successfully.",
                "batch_id": batch.id,
                "verified_at": now.strftime("%Y-%m-%d %H:%M:%S"),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ---------------------------------------------------------------------------
# DELETE /delete-today-batch  — Remove today's batch for a location
# ---------------------------------------------------------------------------
@raw_material_cycle_count_resources.route(
    "/delete-today-batch", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def delete_today_batch(user_id, user_role):
    """
    Deletes today's RM cycle count batch for the given location.
    Cascade-deletes all batch items. Allows re-creation after config changes.
    Only today's batch can be deleted — older batches are protected.
    """
    try:
        data = request.get_json(silent=True) or {}
        location = str(data.get("location", "")).strip()
        if not location:
            req_user = User.get_by_id(user_id)
            location = getattr(req_user, "location", None) or "Ahmedabad"

        today = helpers.get_ist_now_datetime().date()

        loc_filter = (
            db.or_(CycleCountBatch.location == location, CycleCountBatch.location.is_(None))
            if location.lower() == "ahmedabad"
            else CycleCountBatch.location == location
        )
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.batch_date == today,
            CycleCountBatch.batch_type == "RawMaterial",
            loc_filter,
        ).first()

        if not batch:
            return APIResponse.respond(
                {
                    "message": f"No batch found for today ({today.strftime('%d %b %Y')}) in {location}. Nothing to delete."
                },
                404,
            )

        batch_name = batch.batch_name
        db.session.delete(batch)
        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Batch '{batch_name}' deleted. You can now re-create today's {location} batch.",
                "deleted_batch_name": batch_name,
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
                    "Bin": item.bin or "",
                    "Location": batch.location or "Ahmedabad",
                    "System Stock": item.system_qty,
                    # Physical Count: pre-fill if already counted, else leave blank
                    "Physical Count": (
                        int(item.physical_qty) if item.physical_qty is not None else ""
                    ),
                    "Status": item.status,
                    "Remarks": item.remarks or "",
                }
            )

        df = pd.DataFrame(rows)

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="RM Cycle Count")

            wb = writer.book
            ws = writer.sheets["RM Cycle Count"]

            col_widths = {
                "A": 22,  # SKU
                "B": 45,  # Product Name
                "C": 10,  # UOM
                "D": 25,  # Bin
                "E": 16,  # Location
                "F": 16,  # System Stock
                "G": 18,  # Physical Count  ← Prahlad fills this
                "H": 14,  # Status
                "I": 40,  # Remarks
            }
            for col_letter, width in col_widths.items():
                ws.column_dimensions[col_letter].width = width

            from openpyxl.styles import PatternFill, Font, Alignment

            yellow_fill = PatternFill(start_color="FFF9C4", end_color="FFF9C4", fill_type="solid")
            header_font = Font(bold=True)
            for cell in ws[1]:
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center")
            ws["G1"].fill = yellow_fill  # highlight Physical Count header (now col G)

            light_green_fill = PatternFill(start_color="E8F5E9", end_color="E8F5E9", fill_type="solid")
            for row_idx, item in enumerate(items, start=2):
                if item.status == "Pending":
                    ws[f"G{row_idx}"].fill = light_green_fill

            # Add batch metadata below data
            meta_row = len(items) + 3
            ws.cell(row=meta_row, column=1, value="Batch Name:").font = Font(bold=True)
            ws.cell(row=meta_row, column=2, value=batch.batch_name)
            ws.cell(row=meta_row + 1, column=1, value="Location:").font = Font(bold=True)
            ws.cell(row=meta_row + 1, column=2, value=batch.location or "Ahmedabad")
            ws.cell(row=meta_row + 2, column=1, value="Batch Date:").font = Font(bold=True)
            ws.cell(row=meta_row + 2, column=2, value=batch.batch_date.strftime("%d %b %Y"))
            if batch.verified_at:
                vname = getattr(batch.verified_user, "name", str(batch.verified_by or "")) if batch.verified_user else str(batch.verified_by or "")
                ws.cell(row=meta_row + 3, column=1, value="Verified By:").font = Font(bold=True)
                ws.cell(row=meta_row + 3, column=2, value=f"{vname} at {batch.verified_at.strftime('%d %b %Y %H:%M')}")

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
                item.rectified_at.strftime("%d %b %Y %H:%M") if item.rectified_at else ""
            )
            rows.append(
                {
                    "SKU": item.sku,
                    "Product Name": prod_name,
                    "UOM": uom,
                    "Bin": item.bin or "",
                    "Location": batch.location or "Ahmedabad",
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
                "A": 22, "B": 45, "C": 10, "D": 25, "E": 16,
                "F": 16, "G": 18, "H": 14, "I": 15, "J": 20, "K": 45,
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

                for col_idx in range(1, 12):  # now 11 columns
                    ws.cell(row=row_idx, column=col_idx).fill = row_fill

                ws.cell(row=row_idx, column=8).font = diff_font   # Difference (col H)
                ws.cell(row=row_idx, column=9).font = diff_font   # Difference % (col I)

            # Add batch metadata below data
            meta_row = len(items) + 3
            ws.cell(row=meta_row, column=1, value="Batch Name:").font = Font(bold=True)
            ws.cell(row=meta_row, column=2, value=batch.batch_name)
            ws.cell(row=meta_row + 1, column=1, value="Location:").font = Font(bold=True)
            ws.cell(row=meta_row + 1, column=2, value=batch.location or "Ahmedabad")
            ws.cell(row=meta_row + 2, column=1, value="Batch Date:").font = Font(bold=True)
            ws.cell(row=meta_row + 2, column=2, value=batch.batch_date.strftime("%d %b %Y"))
            if batch.verified_at:
                vname = getattr(batch.verified_user, "name", str(batch.verified_by or "")) if batch.verified_user else str(batch.verified_by or "")
                ws.cell(row=meta_row + 3, column=1, value="Verified By:").font = Font(bold=True)
                ws.cell(row=meta_row + 3, column=2, value=f"{vname} at {batch.verified_at.strftime('%d %b %Y %H:%M')}")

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

                    # Update product available stock and godown inventory directly in the database
                    _sync_rectified_stock_to_godown(
                        batch.location, item.product_id, item.product, physical_qty, now
                    )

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


@raw_material_cycle_count_resources.route(
    "/tally-sync-status", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_rm_tally_sync_status(user_id, user_role):
    """
    Check if GodownInventory for a specific location has been updated today by Tally.
    """
    try:
        location = request.args.get("location", "Ahmedabad").strip() or "Ahmedabad"
        is_synced, last_sync_dt, godown_name = check_tally_sync_today(location)
        return APIResponse.respond(
            {
                "location": location,
                "godown_name": godown_name,
                "is_today": is_synced,
                "last_tally_updated_at": (
                    last_sync_dt.strftime("%Y-%m-%d %H:%M:%S") if last_sync_dt else None
                ),
                "last_tally_formatted": (
                    last_sync_dt.strftime("%d %b %Y, %I:%M %p") if last_sync_dt else "Never"
                ),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=str(e))

