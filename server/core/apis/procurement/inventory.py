from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.inventory import Inventory
from sqlalchemy import text
from .schemas import inventorys_schema

# Lightweight stdlib — kept at module level
import os
import gc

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
def list(user_id, user_role):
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
    """Memory-optimized bulk Upload Inventory data.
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

        # Clear existing data
        try:
            db.session.execute(
                text(f"TRUNCATE TABLE {Inventory.__tablename__} RESTART IDENTITY;")
            )
            db.session.commit()
            t_trunc = time.time()
            print(
                f"[TIMER] Successfully TRUNCATED Inventory data in {t_trunc - t_val:.2f}s"
            )
        except Exception as e:
            return HDCoError.server_error(rollback_db=True, error=e)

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
        print(f"[TIMER] Target SKUs fetched in {t_prep - t_trunc:.2f}s")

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
