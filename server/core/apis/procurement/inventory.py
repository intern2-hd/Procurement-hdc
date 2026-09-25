from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.inventory import Inventory
from core.models.procurement.godown_inventory import GodownInventory
from sqlalchemy import text, func, insert, delete
from .schemas import inventorys_schema, godown_inventory_schema, godown_inventories_schema
import re

# Lightweight stdlib — kept at module level
import os
import gc

# ---------------------------------------------------------------------------
# Module-level constants (built once, reused across every request)
# ---------------------------------------------------------------------------

# Standard Excel number formats that never carry a UOM string
_STANDARD_NUM_FMTS = frozenset({
    "general", "0", "0.00", "#,##0", "#,##0.00", "0%", "0.00%", "@", "text"
})

# Tokens inside number-format strings that look like UOMs but are date/time placeholders
_DATE_TIME_TOKENS = frozenset({"yy", "yyyy", "mm", "dd", "hh", "ss", "am", "pm", "am/pm", "general"})

# Colour names that can appear in Excel format strings — never a UOM
_COLOR_TOKENS = frozenset({"general", "yy", "yyyy", "mm", "dd", "hh", "ss", "am", "pm",
                           "red", "blue", "green", "black", "white"})

# Particulars cell values that should be skipped (lower-case)
_SKIP_PARTICULARS = frozenset({"nan", "none", "total", "grand total", "sub total"})

# Heavy libraries (pandas, psutil, openpyxl) are lazy-loaded inside functions.
# Saves ~80-100 MB of idle RSS on the 512 MB Render server.

# Shared upload lock helpers (Redis-backed, works across all Gunicorn workers).
# Imported from upload_lock.py — NOT from open_purchase_order.py —
# to avoid a cross-blueprint circular import that breaks CSV/XLSX processing.
from core.apis.procurement.upload_lock import (
    _acquire_upload_lock,
    _release_upload_lock,
    _get_upload_lock_status,
)

inventory_resources = Blueprint("inventory_resources", __name__)


def log_memory_usage(label=""):
    """Lazy-load psutil to avoid importing it at module start."""
    import psutil

    process = psutil.Process(os.getpid())
    mem = process.memory_info().rss / (1024 * 1024)  # in MB
    print(f"[MEMORY] {label} - RSS Memory Usage: {mem:.2f} MB")


def format_quantity(value):
    if value is None or str(value).strip() == "" or str(value).lower() == "nan":
        return None
    else:
        try:
            return float(str(value).split(" ")[0])
        except ValueError:
            return None


def format_value(value):
    if value is None or str(value).strip() == "" or str(value).lower() == "nan":
        return None
    else:
        try:
            return float(value)
        except ValueError:
            return None


def format_value_add(value):
    if value is None or str(value).strip() == "" or str(value).lower() == "nan":
        return 0
    else:
        try:
            return round(float(value), 2)
        except ValueError:
            return 0


@inventory_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def list_inventory(user_id, user_role):
    """List all Inventory data."""
    try:
        inventory = Inventory.get_all()
        if not inventory:
            return APIResponse.respond({"message": "No Inventory in Database"}, 204)
        return APIResponse.respond(inventorys_schema.dump(inventory), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@inventory_resources.route("/skus", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_by_sku(user_id, user_role):
    """Gives inventory of a list of Skus."""
    try:
        sku_list = request.args.get("skus", "")
        skus = [s.strip() for s in sku_list.split(",") if s.strip()]

        if not skus:
            return APIResponse.respond({"message": "No SKUs provided"}, 400)

        inventory = Inventory.get_by_skus(skus)
        print(inventory, "inventory data by skus")
        if not inventory:
            return APIResponse.respond({"message": "No Inventory in Database"}, 204)
        return APIResponse.respond(inventorys_schema.dump(inventory), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@inventory_resources.route("/last_upload_time", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_last_upload_time(user_id, user_role):
    """Retrieve the last Tally Inventory upload time."""
    try:
        from core.models.app_settings import AppSettings

        ts_key = "last_tally_inventory_upload_time"
        setting = AppSettings.query.filter_by(setting_key=ts_key).first()
        return APIResponse.respond(
            {"last_upload_time": setting.setting_value if setting else None}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@inventory_resources.route("/bulk/status", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_bulk_upload_status(user_id, user_role):
    """Poll endpoint: returns whether any bulk upload is currently running.
    Frontend uses this to disable upload buttons globally for all users.
    """
    return APIResponse.respond(_get_upload_lock_status(), 200)


@inventory_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_upload(user_id, user_role):
    """Memory-optimized bulk Upload Inventory data (aging analysis).
    Inserts new records without wiping existing data.
    Protected by a global Redis lock — returns 409 if another upload is already running.
    """
    import tempfile
    import time

    t_start = time.time()
    # --- Global upload lock check (prevents concurrent uploads on 512 MB Render) ---
    if not _acquire_upload_lock("inventory"):
        status = _get_upload_lock_status()
        return APIResponse.respond(
            {
                "message": f"Another upload ({status.get('type', 'unknown')}) is already in progress. Please wait for it to finish.",
                "locked": True,
                "started_at": status.get("started_at"),
            },
            409,
        )

    t_lock = time.time()
    print(f"[TIMER] Lock acquired in {t_lock - t_start:.2f}s")
    log_memory_usage("Start of bulk_upload")

    files = request.files
    if "file" not in files:
        _release_upload_lock()
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = files["file"]
    filename = file.filename.lower()

    # Save uploaded file temporarily
    temp_file = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".tmp") as temp_file:
            file.save(temp_file.name)
            temp_file_path = temp_file.name
        t_save = time.time()
        print(f"[TIMER] File saved to disk in {t_save - t_lock:.2f}s")

        # Validate headers first with minimal memory usage
        header_validation_result = validate_file_headers(temp_file_path, filename)
        if header_validation_result is not None:
            return header_validation_result

        t_val = time.time()
        print(f"[TIMER] Headers validated in {t_val - t_save:.2f}s")

        # Prepare for stock synchronization
        from core.models.product.product import Product, TypeEnum

        target_skus_query = (
            db.session.query(Product.sku)
            .filter(
                Product.type.in_(
                    [
                        TypeEnum.raw_material,
                        TypeEnum.packaging,
                        TypeEnum.semi_finished,
                    ]
                )
            )
            .all()
        )
        # Build a sku-keyed dict for O(1) lookup during stock sync
        target_skus = {row[0].strip().lower() for row in target_skus_query if row[0]}

        stock_updates = {}  # To collect {sku: quantity}

        t_prep = time.time()
        print(f"[TIMER] Target SKUs fetched in {t_prep - t_val:.2f}s")

        # Process file in streaming chunks
        result = process_file_in_chunks(
            temp_file_path, filename, target_skus, stock_updates
        )

        t_chunks = time.time()
        print(f"[TIMER] process_file_in_chunks completed in {t_chunks - t_prep:.2f}s")

        # After successful inventory import, sync the stock in one shot
        if stock_updates:
            try:
                # Use bulk update for extremely fast stock synchronization
                # 1. First, fetch just the IDs and SKUs of the target products
                product_data = (
                    db.session.query(Product.id, Product.sku)
                    .filter(
                        Product.type.in_(
                            [
                                TypeEnum.raw_material,
                                TypeEnum.packaging,
                                TypeEnum.semi_finished,
                            ]
                        )
                    )
                    .all()
                )

                # 2. Reset ALL target products to 0 in a single fast query
                db.session.query(Product).filter(
                    Product.type.in_(
                        [
                            TypeEnum.raw_material,
                            TypeEnum.packaging,
                            TypeEnum.semi_finished,
                        ]
                    )
                ).update({Product.available_stock: 0}, synchronize_session=False)

                # 3. Prepare bulk updates for the products that were in the sheet
                mappings = []
                from core.libs import helpers

                now = helpers.get_ist_now()
                updated_count = 0

                for pid, psku in product_data:
                    if psku:
                        sku_key = psku.strip().lower()
                        if sku_key in stock_updates:
                            mappings.append(
                                {
                                    "id": pid,
                                    "available_stock": int(stock_updates[sku_key] or 0),
                                    "stock_updated_at": now,
                                }
                            )
                            updated_count += 1

                # 4. Perform bulk update using raw SQL CASE statements for 0-latency network overhead
                if mappings:
                    table_name = Product.__tablename__
                    batch_size = 500
                    for i in range(0, len(mappings), batch_size):
                        batch = mappings[i : i + batch_size]

                        # Build CASE statements for available_stock
                        stock_cases = " ".join(
                            [
                                f"WHEN {m['id']} THEN {m['available_stock']}"
                                for m in batch
                            ]
                        )
                        ids_str = ",".join([str(m["id"]) for m in batch])
                        now_str = batch[0]["stock_updated_at"]

                        sql = f"""
                        UPDATE {table_name}
                        SET available_stock = CASE id {stock_cases} END,
                            stock_updated_at = '{now_str}'
                        WHERE id IN ({ids_str});
                        """
                        db.session.execute(text(sql))

                db.session.commit()
                t_stock = time.time()
                print(
                    f"[TIMER] Product stock synchronization completed. Updated {updated_count} items in {t_stock - t_chunks:.2f}s."
                )

                # 3. Save Tally Inventory upload time to AppSettings
                try:
                    from core.models.app_settings import AppSettings
                    import pytz
                    from datetime import datetime

                    ts_key = "last_tally_inventory_upload_time"
                    now_str = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()

                    setting = AppSettings.query.filter_by(setting_key=ts_key).first()
                    if setting:
                        setting.setting_value = now_str
                    else:
                        db.session.add(
                            AppSettings(setting_key=ts_key, setting_value=now_str)
                        )
                    db.session.commit()
                    cache.clear()
                    print(f"Saved Tally Inventory upload time: {now_str}")
                except Exception as ts_err:
                    print(f"Warning: Failed to save Tally upload timestamp: {ts_err}")

                # 4. Automatically sync today's Raw Material Cycle Count batch for 15-day issued materials
                try:
                    from core.apis.warehouse.raw_material_cycle_count import (
                        sync_rm_cycle_count_batch,
                    )

                    t_sync_start = time.time()
                    sync_res = sync_rm_cycle_count_batch()
                    t_sync_end = time.time()
                    if sync_res:
                        print(
                            f"[TIMER] [RM-CycleCount] Auto-synced batch {sync_res['batch_id']} with {sync_res['items_count']} items in {t_sync_end - t_sync_start:.2f}s."
                        )
                except Exception as rm_err:
                    print(
                        f"Warning: Failed to auto-sync RM Cycle Count batch: {rm_err}"
                    )

            except Exception as e:
                print(f"Warning: Product stock synchronization failed: {e}")
                db.session.rollback()

        return result

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=f"Bulk upload failed: {e}"
        )
    finally:
        _release_upload_lock()  # Always release — even on crash/exception
        # Clean up temp file
        if temp_file and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()


def validate_file_headers(file_path, filename):
    """Validate headers with minimal memory usage"""
    import pandas as pd

    try:
        # Read only the header rows needed for validation
        if filename.endswith(".xlsx"):
            df_header = pd.read_excel(file_path, header=None, nrows=10, skiprows=7)
        elif filename.endswith(".csv"):
            df_header = pd.read_csv(file_path, header=None, nrows=10, skiprows=7)
        else:
            return APIResponse.respond({"message": "Unsupported file format"}, 400)

        if df_header.empty:
            return APIResponse.respond({"message": "Uploaded file is empty."}, 400)

        header_row_series = df_header.iloc[0]

        # Expected headers validation
        expected_headers = {
            2: "Total",
            3: "(< 30 days )",
            5: "30 to 60 days",
            7: "60 to 90 days",
            9: "90 to 180 days",
            11: "180 to 365 days",
            13: "(> 365 days )",
            15: "Negative Stock",
        }

        max_required_index = max(expected_headers.keys())
        if len(header_row_series) <= max_required_index:
            return APIResponse.respond(
                {
                    "message": f"Wrong File Structure: Expected at least {max_required_index + 1} columns in the header, but found {len(header_row_series)}."
                },
                422,
            )

        mismatched_headers = []
        for index, expected_value in expected_headers.items():
            actual_value = header_row_series.iloc[index]
            if str(actual_value).strip() != expected_value:
                mismatched_headers.append(
                    f"Column {index}: Expected '{expected_value}', Found '{actual_value}'"
                )

        if mismatched_headers:
            return APIResponse.respond(
                {
                    "message": "Wrong File Structure: Header mismatch. Details: "
                    + "; ".join(mismatched_headers)
                },
                422,
            )

        # Clean up header DataFrame immediately
        del df_header, header_row_series
        gc.collect()
        return None  # No errors

    except Exception as e:
        return APIResponse.respond({"message": f"Header validation failed: {e}"}, 400)


def process_file_in_chunks(file_path, filename, target_skus, stock_updates):
    """Process file in small chunks to minimize memory usage"""
    CHUNK_SIZE = 100  # Reduced chunk size for memory efficiency
    BATCH_SIZE = 100  # Smaller batch size for database operations
    imported_count = 0

    try:
        # Use chunksize parameter to read file in chunks
        if filename.endswith(".xlsx"):
            # For Excel files, we need to read in chunks manually
            return process_excel_in_chunks(
                file_path, CHUNK_SIZE, BATCH_SIZE, target_skus, stock_updates
            )
        elif filename.endswith(".csv"):
            # CSV files support native chunking
            import pandas as pd

            chunk_iterator = pd.read_csv(
                file_path,
                header=None,
                skiprows=9,  # Skip header rows + first data row
                chunksize=CHUNK_SIZE,
                low_memory=True,
            )

            for chunk_num, chunk in enumerate(chunk_iterator):
                if chunk.empty:
                    continue

                print(f"Processing chunk {chunk_num + 1}")
                imported_count += process_chunk(
                    chunk, BATCH_SIZE, target_skus, stock_updates
                )

                # Force garbage collection after each chunk
                del chunk
                gc.collect()
                log_memory_usage(
                    f"After chunk {chunk_num + 1}, imported {imported_count} items"
                )

        return APIResponse.respond(
            {
                "message": f"Inventory updated successfully! Imported {imported_count} items."
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=f"Chunk processing failed: {e}"
        )


def process_excel_in_chunks(
    file_path, chunk_size, batch_size, target_skus, stock_updates
):
    """
    Memory-optimized Excel processing using openpyxl read_only streaming.
    Avoids re-reading the entire .xlsx file on every chunk iteration —
    instead streams one row at a time and dispatches to process_chunk.
    """
    import openpyxl
    import pandas as pd

    HEADER_SKIP_ROWS = 9  # rows to skip (matches original skiprows=9)
    imported_count = 0
    chunk_rows = []
    row_index = 0
    chunk_num = 0

    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active

    empty_consecutive_rows = 0

    try:
        for row in ws.iter_rows(values_only=True):
            row_index += 1
            if row_index <= HEADER_SKIP_ROWS:
                continue  # skip header / metadata rows

            # If the first column (SKU) is empty, increment counter
            if not row or row[0] is None or str(row[0]).strip() == "":
                empty_consecutive_rows += 1
                if empty_consecutive_rows > 50:
                    print(
                        "Reached 50 consecutive empty rows. Stopping Excel processing early to avoid max_row hangs."
                    )
                    break
                continue
            else:
                empty_consecutive_rows = 0

            chunk_rows.append(list(row))

            if len(chunk_rows) >= chunk_size:
                chunk_df = pd.DataFrame(chunk_rows)
                chunk_rows = []  # free the raw buffer immediately

                if not chunk_df.empty:
                    chunk_num += 1
                    print(
                        f"Processing Excel chunk {chunk_num}, rows ~{(chunk_num - 1) * chunk_size} to {chunk_num * chunk_size}"
                    )
                    imported_count += process_chunk(
                        chunk_df, batch_size, target_skus, stock_updates
                    )

                del chunk_df
                gc.collect()
                log_memory_usage(
                    f"After Excel chunk {chunk_num}, imported {imported_count} items"
                )

        # Process any remaining rows that didn't fill a complete chunk
        if chunk_rows:
            chunk_df = pd.DataFrame(chunk_rows)
            chunk_rows = []
            if not chunk_df.empty:
                chunk_num += 1
                print(f"Processing final Excel chunk {chunk_num}")
                imported_count += process_chunk(
                    chunk_df, batch_size, target_skus, stock_updates
                )
            del chunk_df
            gc.collect()

    finally:
        wb.close()  # Always release the file handle

    return APIResponse.respond(
        {
            "message": f"Inventory updated successfully! Imported {imported_count} items."
        },
        200,
    )


def process_chunk(chunk, batch_size, target_skus, stock_updates):
    """Process a single chunk of data in smaller batches.
    Uses to_dict('records') instead of iterrows() for significantly
    faster, lower-memory row iteration.
    """
    import pandas as pd

    imported_count = 0

    # Process chunk in smaller batches
    for start_idx in range(0, len(chunk), batch_size):
        end_idx = min(start_idx + batch_size, len(chunk))
        batch = chunk.iloc[start_idx:end_idx]

        inventory_items = []
        # to_dict("records") is much faster and more memory-efficient than iterrows()
        # because iterrows() creates a full pandas Series object per row
        for row in batch.to_dict("records"):
            try:
                raw_sku = row[0]
                if pd.isna(raw_sku) or "Grand Total" in str(raw_sku):
                    continue

                # Clean SKU: handle numbers and strings correctly
                if isinstance(raw_sku, float) and raw_sku == int(raw_sku):
                    sku = str(int(raw_sku))
                else:
                    sku = str(raw_sku).strip()

                qty = format_quantity(row[2])

                # Normalize negative quantities to 0 (ignore negatives)
                if qty is not None and qty < 0:
                    qty = 0

                # Collect for stock synchronization if SKU matches target (case-insensitive)
                sku_lower = sku.lower()
                if sku_lower in target_skus:
                    stock_updates[sku_lower] = qty

                # Prepare dictionary for raw SQL bulk insert (bypasses ORM entirely)
                item_dict = {
                    "sku": sku,
                    "total_quantity": qty,
                    "quantity_30_days": format_quantity(row[3]),
                    "value_30_days": format_value(row[4]),
                    "quantity_30_60_days": format_quantity(row[5]),
                    "value_30_60_days": format_value(row[6]),
                    "quantity_60_90_days": format_quantity(row[7]),
                    "value_60_90_days": format_value(row[8]),
                    "quantity_90_180_days": format_quantity(row[9]),
                    "value_90_180_days": format_value(row[10]),
                    "quantity_180_365_days": format_quantity(row[11]),
                    "value_180_365_days": format_value(row[12]),
                    "quantity_365_days": format_quantity(row[13]),
                    "value_365_days": format_value(row[14]),
                    "quantity_negative_stock": format_quantity(row[15]),
                    "total_value": round(
                        format_value_add(row[4])
                        + format_value_add(row[6])
                        + format_value_add(row[8])
                        + format_value_add(row[10])
                        + format_value_add(row[12])
                        + format_value_add(row[14]),
                        2,
                    ),
                }
                inventory_items.append(item_dict)

            except Exception as e:
                print(f"Error processing row: {e}")
                continue

        # Batch insert to database
        if inventory_items:
            try:
                # Use raw SQL insert().values() for GUARANTEED 1-roundtrip bulk insert over network
                from sqlalchemy import insert

                db.session.execute(insert(Inventory).values(inventory_items))
                db.session.commit()
                imported_count += len(inventory_items)

                # Important: Clear SQLAlchemy session to free memory
                db.session.expunge_all()

                print(f"Imported batch: {len(inventory_items)} items")

            except Exception as e:
                db.session.rollback()
                raise e
            finally:
                # Clear the items list
                inventory_items.clear()
                del inventory_items
                gc.collect()

    return imported_count


# =========================================================================
# --- GODOWN INVENTORY ROUTES & PROCESSORS ---
# =========================================================================


@inventory_resources.route("/godown/last_upload_time", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_godown_last_upload_time(user_id, user_role):
    """Retrieve the last Tally Godown Inventory upload time."""
    try:
        from core.models.app_settings import AppSettings

        ts_key = "last_godown_inventory_upload_time"
        setting = AppSettings.query.filter_by(setting_key=ts_key).first()
        return APIResponse.respond(
            {"last_upload_time": setting.setting_value if setting else None}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@inventory_resources.route("/godown/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_godown_inventory_list(user_id, user_role):
    """List Godown Inventory data, optionally filtered by location or search term."""
    try:
        location = request.args.get("location", "").strip()
        search = request.args.get("search", "").strip()

        # Pagination params — defaults: page 1, 100 rows per page
        try:
            page = max(1, int(request.args.get("page", 1)))
            limit = min(500, max(1, int(request.args.get("limit", 100))))
        except (ValueError, TypeError):
            page = 1
            limit = 100

        query = GodownInventory.query
        if location:
            query = query.filter(GodownInventory.location.ilike(f"%{location}%"))

        if search:
            from core.models.product.product import Product

            query = query.join(Product).filter(
                (Product.sku.ilike(f"%{search}%")) | (Product.name.ilike(f"%{search}%"))
            )

        total = query.count()
        items = (
            query.order_by(GodownInventory.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
            .all()
        )

        return APIResponse.respond(
            {
                "items": godown_inventories_schema.dump(items),
                "total": total,
                "page": page,
                "limit": limit,
                "pages": max(1, -(-total // limit)),  # ceiling division
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@inventory_resources.route("/godown/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_upload_godown(user_id, user_role):
    """Bulk upload Godown Inventory data.
    Excel import flow:
    1. Read Godown from Excel and store it in location (default: Gujarat).
    2. Read Particulars, match it with SKU in products table, and store matched id in product_id.
    3. Read Quantity, extract numeric value into qty (integer), and store its UOM separately in uom.
    4. Set last_tally_updated_at to upload timestamp.
    5. When a new Excel is uploaded for an existing location, delete all existing records for that location first.
    """
    import tempfile
    import time

    t_start = time.time()
    if not _acquire_upload_lock("godown_inventory"):
        status = _get_upload_lock_status()
        return APIResponse.respond(
            {
                "message": f"Another upload ({status.get('type', 'unknown')}) is already in progress. Please wait for it to finish.",
                "locked": True,
                "started_at": status.get("started_at"),
            },
            409,
        )

    files = request.files
    if "file" not in files:
        _release_upload_lock()
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = files["file"]
    filename = file.filename.lower()
    default_location_param = request.form.get("location", "").strip()

    temp_file_path = None
    try:
        suffix = ".xlsx" if filename.endswith(".xlsx") else (".xls" if filename.endswith(".xls") else ".csv")
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            file.save(temp_file.name)
            temp_file_path = temp_file.name

        result = process_godown_file(temp_file_path, filename, default_location_param)
        return result

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=f"Godown bulk upload failed: {e}")
    finally:
        _release_upload_lock()
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.unlink(temp_file_path)
            except Exception as del_err:
                print(f"Warning: Could not remove temp file {temp_file_path}: {del_err}")
        gc.collect()


def sanitize_uom(uom_str):
    """Strips quotes, backslashes, and extraneous whitespace from UOM."""
    if not uom_str or not isinstance(uom_str, str):
        return None
    cleaned = uom_str.replace('"', '').replace("'", "").replace('\\', '').strip()
    return cleaned if cleaned else None


def extract_uom_from_number_format(fmt):
    """Extracts unit of measure from Excel cell.number_format string."""
    if not fmt or not isinstance(fmt, str):
        return None

    # Ignore standard/default number formats (module-level constant — not rebuilt each call)
    if fmt.strip().lower() in _STANDARD_NUM_FMTS:
        return None

    # 1. Quoted string in format, e.g. `#,##0 "PCS"` or `0.00 "Mtr"` or `0"PCS"`
    for q in re.findall(r'"([^"]+)"', fmt):
        q_clean = sanitize_uom(q)
        if (
            q_clean
            and not re.match(r'^[+\-.,#0%$;: ]+$', q_clean)
            and q_clean.lower() not in _DATE_TIME_TOKENS
            and re.search(r'[a-zA-Z]', q_clean)
        ):
            return q_clean

    # 2. Escaped characters format, e.g. `0\ \P\C\S` or `0\ P\ C\ S`
    if "\\" in fmt:
        escaped_parts = re.findall(r'\\([^\\])', fmt)
        if escaped_parts:
            cand = sanitize_uom("".join(escaped_parts))
            if cand and re.search(r'[a-zA-Z]', cand) and cand.lower() not in _DATE_TIME_TOKENS:
                return cand

    # 3. Unquoted trailing/leading text after standard number tokens
    # e.g. `#,##0 PCS` or `0.00 Mtr`
    cleaned = re.sub(r'\[[^\]]*\]', '', fmt)
    cleaned = re.sub(r'[#0\.,+\-%\$_\*;()@"\'\\]', ' ', cleaned).strip()
    for w in (sanitize_uom(tok) for tok in cleaned.split() if tok.strip() and re.search(r'[a-zA-Z]', tok.strip())):
        if w and w.lower() not in _COLOR_TOKENS:
            return w

    return None


def parse_godown_qty_uom(value, number_format=None):
    """Splits '-120.500 Mtr', '(120.25) PCS', '-50.5', etc. into float (-120.5, 'Mtr') preserving negative values and decimals.
    If value is purely numeric, attempts to extract UOM from Excel cell number_format.
    """
    import pandas as pd
    _isna = pd.isna  # local alias — avoids repeated attribute lookup in tight loops

    if value is None or (isinstance(value, float) and _isna(value)):
        return 0.0, None

    fmt_uom = extract_uom_from_number_format(number_format)

    # Direct numeric types (int / float)
    if isinstance(value, (int, float)):
        return float(value), fmt_uom

    val_str = str(value).strip()
    if val_str in ["", "-", "nan", "None", "NAN", "--"]:
        return 0.0, None

    # Normalize unicode minuses (e.g. −, –) to standard ASCII minus
    val_str = val_str.replace("−", "-").replace("–", "-")

    is_negative = False
    uom_part = ""
    num_part = ""

    # 1. Accounting format: (120) PCS or (120.50)
    paren_match = re.match(r"^\(([0-9\.,]+)\)\s*(.*)$", val_str)
    if paren_match:
        is_negative = True
        num_part = paren_match.group(1)
        uom_part = paren_match.group(2).strip()
    else:
        # 2. Trailing minus format: 120- PCS or 120.00-
        trail_match = re.match(r"^([0-9\.,]+)-\s*(.*)$", val_str)
        if trail_match:
            is_negative = True
            num_part = trail_match.group(1)
            uom_part = trail_match.group(2).strip()
        else:
            # 3. Standard leading minus/plus format: -120 PCS, - 120.00 Mtr, 120 PCS
            std_match = re.match(r"^([+\-]?\s*[0-9\.,]+)\s*(.*)$", val_str)
            if std_match:
                raw_num = std_match.group(1).replace(" ", "")
                if raw_num.startswith("-"):
                    is_negative = True
                    num_part = raw_num[1:]
                elif raw_num.startswith("+"):
                    num_part = raw_num[1:]
                else:
                    num_part = raw_num
                uom_part = std_match.group(2).strip()
            else:
                return 0.0, fmt_uom

    try:
        qty_clean = num_part.replace(",", "").strip()
        qty_float = float(qty_clean)
        if is_negative and qty_float > 0:
            qty_float = -qty_float
        raw_final_uom = uom_part or fmt_uom or None
        return qty_float, sanitize_uom(raw_final_uom)
    except (ValueError, TypeError):
        return 0.0, fmt_uom


# ---------------------------------------------------------------------------
# Column-mapping helper shared by both the openpyxl and pandas read paths
# ---------------------------------------------------------------------------

_PARTICULARS_KEYS = ("particulars", "item name", "sku name", "sku", "product", "material")
_QTY_KEYS = ("quantity", "qty", "actual qty", "billed qty", "closing qty", "stock qty")
_GODOWN_KEYS = ("godown", "location", "warehouse", "branch")
_UOM_KEYS = ("uom", "unit of measure", "units")
_RATE_KEYS = ("rate", "price", "unit price")
_VALUE_KEYS = ("value", "amount", "total value", "total amount")


def _map_godown_columns(col_names):
    """Map a list of column-name strings to (particulars_idx, qty_idx, godown_idx, uom_idx, rate_set, value_set).

    Returns indices (int) or None when a column was not found.  rate_set and value_set are
    sets of indices that should *not* be treated as the qty column.
    """
    particulars_idx = qty_idx = godown_idx = uom_idx = None
    rate_set: set = set()
    value_set: set = set()

    for i, col in enumerate(col_names):
        c_low = str(col).lower().strip()
        if any(k in c_low for k in _RATE_KEYS):
            rate_set.add(i)
        elif any(k in c_low for k in _VALUE_KEYS):
            value_set.add(i)
        elif any(k in c_low for k in _GODOWN_KEYS):
            godown_idx = i
        elif any(k in c_low for k in _UOM_KEYS):
            uom_idx = i
        elif any(k in c_low for k in _PARTICULARS_KEYS):
            if particulars_idx is None:  # first match wins
                particulars_idx = i
        elif any(k in c_low for k in _QTY_KEYS):
            if qty_idx is None:
                qty_idx = i

    if particulars_idx is None and col_names:
        particulars_idx = 0

    if qty_idx is None:
        candidates = [
            i for i in range(len(col_names))
            if i != particulars_idx
            and i not in rate_set
            and i not in value_set
            and i != godown_idx
            and i != uom_idx
        ]
        qty_idx = candidates[0] if candidates else (1 if len(col_names) > 1 else None)

    return particulars_idx, qty_idx, godown_idx, uom_idx, rate_set, value_set


def process_godown_file(file_path, filename, default_location_override=""):
    """Reads all sheets from Excel/CSV, matches SKUs, parses qty/uom, wipes old records for godowns, and bulk inserts."""
    import pandas as pd
    from core.models.product.product import Product
    from core.models.app_settings import AppSettings
    from core.libs import helpers
    from datetime import datetime
    import pytz

    # 1. Fetch products for SKU/Name matching
    products = Product.query.with_entities(
        Product.id, Product.sku, Product.name, Product.unit_of_measure
    ).all()
    sku_map = {}
    name_map = {}
    for p in products:
        if p.sku:
            sku_map[str(p.sku).strip().upper()] = (p.id, p.unit_of_measure)
        if p.name:
            name_map[str(p.name).strip().upper()] = (p.id, p.unit_of_measure)

    records_to_insert = []
    unmatched_items = []
    processed_sheets = []
    now_ist = helpers.get_ist_now()

    wb_openpyxl = None
    excel_file = None
    try:
        file_detected_godown = default_location_override or None

        # Process XLSX with openpyxl to capture custom number_format (UOMs in cell formats)
        if filename.endswith(".xlsx"):
            import openpyxl

            wb_openpyxl = openpyxl.load_workbook(file_path, data_only=False)
            sheet_names = wb_openpyxl.sheetnames

            for sheet_name in sheet_names:
                ws = wb_openpyxl[sheet_name]
                all_rows = list(ws.iter_rows(values_only=False))
                if not all_rows:
                    continue

                detected_godown = file_detected_godown
                header_row_idx = None

                for r_idx, row in enumerate(all_rows[:30]):
                    row_str = " ".join([str(c.value) for c in row if c.value is not None])
                    if not detected_godown:
                        godown_match = re.search(
                            r"(?:godown|location)\s*[:\-]\s*([a-zA-Z0-9_\-]+(?:\s+[a-zA-Z0-9_\-]+)*)",
                            row_str,
                            re.IGNORECASE,
                        )
                        if godown_match:
                            detected_godown = godown_match.group(1).strip()
                            if not file_detected_godown:
                                file_detected_godown = detected_godown

                    row_lower = row_str.lower()
                    if any(k in row_lower for k in ["particulars", "item name", "sku", "item"]) and any(
                        k in row_lower for k in ["quantity", "qty", "closing balance", "actual qty", "billed qty", "balance", "total"]
                    ):
                        header_row_idx = r_idx
                        break

                if header_row_idx is None:
                    header_row_idx = 0

                header_cells = all_rows[header_row_idx]
                col_names = [
                    str(c.value).replace("\n", " ").strip() if c.value is not None else f"col_{i}"
                    for i, c in enumerate(header_cells)
                ]

                # Check if next row is a sub-header (e.g. Closing Balance on top, Quantity/Rate below)
                data_start_idx = header_row_idx + 1
                if data_start_idx < len(all_rows):
                    sub_vals = [str(c.value).strip().lower() for c in all_rows[data_start_idx] if c.value is not None]
                    if any("quantity" in v or "qty" in v for v in sub_vals) and any("rate" in v or "value" in v for v in sub_vals):
                        for i, c in enumerate(all_rows[data_start_idx]):
                            if c.value is not None and str(c.value).strip() and not str(c.value).lower().startswith("unnamed"):
                                col_names[i] = str(c.value).strip()
                        data_start_idx += 1

                # Column mapping — delegated to shared helper
                particulars_col_idx, qty_col_idx, godown_col_idx, uom_col_idx, rate_col_indices, value_col_indices = _map_godown_columns(col_names)

                fallback_godown = detected_godown or file_detected_godown or default_location_override or "Gujarat"
                sheet_items_count = 0

                for row in all_rows[data_start_idx:]:
                    p_cell = row[particulars_col_idx] if particulars_col_idx is not None and particulars_col_idx < len(row) else None
                    if not p_cell or p_cell.value is None:
                        continue
                    particulars_str = str(p_cell.value).strip()
                    p_low = particulars_str.lower()
                    if not particulars_str or p_low in _SKIP_PARTICULARS or "grand total" in p_low or "subtotal" in p_low:
                        continue

                    # SKU matching
                    lookup_key = particulars_str.upper()
                    matched_info = sku_map.get(lookup_key) or name_map.get(lookup_key)

                    if not matched_info:
                        unmatched_items.append(particulars_str)
                        continue

                    product_id, prod_uom = matched_info

                    # Location determination
                    g_cell = row[godown_col_idx] if godown_col_idx is not None and godown_col_idx < len(row) else None
                    if g_cell and g_cell.value is not None and str(g_cell.value).strip():
                        row_location = str(g_cell.value).strip()
                    else:
                        row_location = fallback_godown

                    # Qty and UOM extraction with number_format support
                    q_cell = row[qty_col_idx] if qty_col_idx is not None and qty_col_idx < len(row) else None
                    raw_qty = q_cell.value if q_cell else 0
                    num_fmt = q_cell.number_format if q_cell else None
                    qty_val, extracted_uom = parse_godown_qty_uom(raw_qty, num_fmt)

                    u_cell = row[uom_col_idx] if uom_col_idx is not None and uom_col_idx < len(row) else None
                    if u_cell and u_cell.value is not None and str(u_cell.value).strip():
                        final_uom = str(u_cell.value).strip()
                    else:
                        final_uom = extracted_uom or prod_uom or None

                    records_to_insert.append(
                        {
                            "location": row_location,
                            "product_id": product_id,
                            "qty": qty_val,
                            "uom": final_uom,
                            "last_tally_updated_at": now_ist,
                        }
                    )
                    sheet_items_count += 1

                processed_sheets.append(f"{sheet_name} ({sheet_items_count} items)")

        else:
            # Fallback for .xls and .csv files via pandas
            if filename.endswith(".xls"):
                excel_file = pd.ExcelFile(file_path)
                sheet_names = excel_file.sheet_names
            elif filename.endswith(".csv"):
                excel_file = None
                sheet_names = ["CSV"]
            else:
                return APIResponse.respond(
                    {"message": "Unsupported file format. Please upload .xlsx, .xls, or .csv"}, 400
                )

            for sheet_name in sheet_names:
                detected_godown = file_detected_godown
                header_row_index = 0

                if excel_file is not None:
                    try:
                        preview_df = pd.read_excel(excel_file, sheet_name=sheet_name, header=None, nrows=30)
                    except Exception as e:
                        print(f"Skipping sheet {sheet_name} due to preview error: {e}")
                        continue

                    for idx, row in preview_df.iterrows():
                        row_str = " ".join([str(v) for v in row.values if pd.notna(v)])
                        if not detected_godown:
                            godown_match = re.search(
                                r"(?:godown|location)\s*[:\-]\s*([a-zA-Z0-9_\-]+(?:\s+[a-zA-Z0-9_\-]+)*)",
                                row_str,
                                re.IGNORECASE,
                            )
                            if godown_match:
                                detected_godown = godown_match.group(1).strip()
                                if not file_detected_godown:
                                    file_detected_godown = detected_godown

                        row_lower = row_str.lower()
                        if any(k in row_lower for k in ["particulars", "item name", "sku", "item"]) and any(
                            k in row_lower for k in ["quantity", "qty", "closing balance", "actual qty", "billed qty", "balance", "total"]
                        ):
                            header_row_index = idx
                            break

                    try:
                        df = pd.read_excel(excel_file, sheet_name=sheet_name, skiprows=header_row_index)
                    except Exception as e:
                        print(f"Error reading sheet {sheet_name}: {e}")
                        continue
                else:
                    preview_df = pd.read_csv(file_path, header=None, nrows=30)
                    for idx, row in preview_df.iterrows():
                        row_str = " ".join([str(v) for v in row.values if pd.notna(v)])
                        if not detected_godown:
                            godown_match = re.search(
                                r"(?:godown|location)\s*[:\-]\s*([a-zA-Z0-9_\-]+(?:\s+[a-zA-Z0-9_\-]+)*)",
                                row_str,
                                re.IGNORECASE,
                            )
                            if godown_match:
                                detected_godown = godown_match.group(1).strip()
                                if not file_detected_godown:
                                    file_detected_godown = detected_godown

                        row_lower = row_str.lower()
                        if any(k in row_lower for k in ["particulars", "item name", "sku", "item"]) and any(
                            k in row_lower for k in ["quantity", "qty", "closing balance", "actual qty", "billed qty", "balance", "total"]
                        ):
                            header_row_index = idx
                            break

                    df = pd.read_csv(file_path, skiprows=header_row_index)

                if df.empty or len(df.columns) == 0:
                    continue

                if len(df) > 0:
                    first_row_vals = [str(v).strip().lower() for v in df.iloc[0].values if pd.notna(v)]
                    if any("quantity" in v or "qty" in v for v in first_row_vals) and any("rate" in v or "value" in v for v in first_row_vals):
                        new_cols = []
                        for i, col_name in enumerate(df.columns):
                            val = str(df.iloc[0, i]).strip() if pd.notna(df.iloc[0, i]) else ""
                            new_cols.append(val if val and not val.lower().startswith("unnamed") else str(col_name))
                        df.columns = new_cols
                        df = df.iloc[1:].reset_index(drop=True)

                df.columns = [str(c).replace("\n", " ").strip() for c in df.columns]

                # Column mapping — use shared helper (works on index positions, then convert back to names)
                col_name_list = list(df.columns)
                p_idx, q_idx, g_idx, u_idx, r_idxs, v_idxs = _map_godown_columns(col_name_list)

                particulars_col = col_name_list[p_idx] if p_idx is not None else None
                godown_col      = col_name_list[g_idx] if g_idx is not None else None
                uom_col         = col_name_list[u_idx] if u_idx is not None else None

                # For qty, prefer columns with mixed alpha-numeric values (e.g. "120 PCS")
                # when the shared helper found no explicit qty keyword match.
                if q_idx is not None:
                    qty_col = col_name_list[q_idx]
                else:
                    candidates = [
                        col_name_list[i] for i in range(len(col_name_list))
                        if i != p_idx and i not in r_idxs and i not in v_idxs and i != g_idx and i != u_idx
                    ]
                    best_candidate = None
                    max_uom_matches = 0
                    for cand in candidates:
                        sample_vals = df[cand].dropna().head(30).astype(str).tolist()
                        uom_matches = sum(1 for v in sample_vals if re.search(r"[a-zA-Z]", v) and re.search(r"[0-9]", v))
                        if uom_matches > max_uom_matches:
                            max_uom_matches = uom_matches
                            best_candidate = cand
                    qty_col = best_candidate or (candidates[0] if candidates else (col_name_list[1] if len(col_name_list) > 1 else None))

                fallback_godown = detected_godown or file_detected_godown or default_location_override or "Gujarat"
                sheet_items_count = 0

                for _, row in df.iterrows():
                    raw_particulars = row.get(particulars_col)
                    if pd.isna(raw_particulars):
                        continue

                    particulars_str = str(raw_particulars).strip()
                    p_low = particulars_str.lower()
                    if not particulars_str or p_low in _SKIP_PARTICULARS or "grand total" in p_low or "subtotal" in p_low:
                        continue

                    lookup_key = particulars_str.upper()
                    matched_info = sku_map.get(lookup_key) or name_map.get(lookup_key)

                    if not matched_info:
                        unmatched_items.append(particulars_str)
                        continue

                    product_id, prod_uom = matched_info

                    if godown_col and pd.notna(row.get(godown_col)) and str(row.get(godown_col)).strip():
                        row_location = str(row.get(godown_col)).strip()
                    else:
                        row_location = fallback_godown

                    raw_qty = row.get(qty_col) if qty_col else 0
                    qty_val, extracted_uom = parse_godown_qty_uom(raw_qty)

                    if uom_col and pd.notna(row.get(uom_col)) and str(row.get(uom_col)).strip():
                        final_uom = str(row.get(uom_col)).strip()
                    else:
                        final_uom = extracted_uom or prod_uom or None

                    records_to_insert.append(
                        {
                            "location": row_location,
                            "product_id": product_id,
                            "qty": qty_val,
                            "uom": final_uom,
                            "last_tally_updated_at": now_ist,
                        }
                    )
                    sheet_items_count += 1

                processed_sheets.append(f"{sheet_name} ({sheet_items_count} items)")

        if not records_to_insert:
            return APIResponse.respond(
                {
                    "message": f"No valid items found matching existing products in the system. {len(unmatched_items)} items were unmatched across {len(sheet_names)} sheet(s).",
                    "unmatched_samples": unmatched_items[:10],
                    "sheets_scanned": sheet_names,
                },
                400,
            )

        # 3. Delete existing records for each godown/location present in the sheets
        unique_locations = {r["location"].strip() for r in records_to_insert if r.get("location")}
        for loc in unique_locations:
            db.session.execute(
                delete(GodownInventory).where(
                    func.lower(GodownInventory.location) == loc.lower()
                )
            )
        db.session.flush()

        # 4. Bulk insert the new records in batches of 500 to avoid huge single SQL statements
        BATCH_SIZE = 500
        for batch_start in range(0, len(records_to_insert), BATCH_SIZE):
            batch = records_to_insert[batch_start: batch_start + BATCH_SIZE]
            db.session.execute(insert(GodownInventory).values(batch))
        db.session.commit()

        # 5. Update AppSettings last upload timestamp
        try:
            ts_key = "last_godown_inventory_upload_time"
            now_str = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()

            # Build the full set of keys we need to upsert in one round-trip
            loc_keys = {
                f"last_godown_inventory_upload_time_{loc.lower().replace(' ', '_')}": loc
                for loc in unique_locations
            }
            all_keys = [ts_key] + list(loc_keys.keys())

            # Single SELECT for all keys, then upsert in Python
            existing_settings = {
                s.setting_key: s
                for s in AppSettings.query.filter(AppSettings.setting_key.in_(all_keys)).all()
            }

            for key in all_keys:
                if key in existing_settings:
                    existing_settings[key].setting_value = now_str
                else:
                    db.session.add(AppSettings(setting_key=key, setting_value=now_str))

            db.session.commit()
            cache.clear()
        except Exception as ts_err:
            print(f"Warning: Failed to save Godown upload timestamp: {ts_err}")

        return APIResponse.respond(
            {
                "message": f"Godown Inventory updated successfully! Imported {len(records_to_insert)} items across {len(sheet_names)} sheet(s) for {', '.join(unique_locations)}.",
                "imported_count": len(records_to_insert),
                "locations": list(unique_locations),
                "sheets_processed": processed_sheets,
                "unmatched_count": len(unmatched_items),
            },
            200,
        )
    finally:
        if wb_openpyxl is not None:
            try:
                wb_openpyxl.close()
            except Exception:
                pass
        if excel_file is not None:
            try:
                excel_file.close()
            except Exception:
                pass

