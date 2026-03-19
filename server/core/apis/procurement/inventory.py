from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.inventory import Inventory
from sqlalchemy import text
from .schemas import inventorys_schema
import pandas as pd

import tracemalloc
import psutil
import os
import gc


def log_memory_usage(label=""):
    process = psutil.Process(os.getpid())
    mem = process.memory_info().rss / (1024 * 1024)  # in MB
    print(f"[MEMORY] {label} - RSS Memory Usage: {mem:.2f} MB")


def format_quantity(value):
    if pd.isna(value) or str(value).strip() == "":
        return None
    else:
        return float(str(value).split(" ")[0])


def format_value(value):
    if pd.isna(value) or str(value).strip() == "":
        return None
    else:
        return float(value)


def format_value_add(value):
    if pd.isna(value) or str(value).strip() == "":
        return 0
    else:
        return round(float(value), 2)


inventory_resources = Blueprint("inventory_resources", __name__)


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


@inventory_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_upload(user_id, user_role):
    """Memory-optimized bulk Upload Inventory data."""
    import tempfile
    import os
    import gc

    log_memory_usage("Start of bulk_upload")

    files = request.files
    if "file" not in files:
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = files["file"]
    filename = file.filename.lower()

    # Save uploaded file temporarily
    temp_file = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".tmp") as temp_file:
            file.save(temp_file.name)
            temp_file_path = temp_file.name

        # Validate headers first with minimal memory usage
        header_validation_result = validate_file_headers(temp_file_path, filename)
        if header_validation_result is not None:
            return header_validation_result

        # Clear existing data
        try:
            db.session.execute(
                text(f"TRUNCATE TABLE {Inventory.__tablename__} RESTART IDENTITY;")
            )
            db.session.commit()
            print("Successfully deleted all Inventory data")
        except Exception as e:
            return HDCoError.server_error(rollback_db=True, error=e)

        # Prepare for stock synchronization
        from core.models.product.product import Product, TypeEnum

        target_products = Product.query.filter(
            Product.type.in_(
                [
                    TypeEnum.raw_material,
                    TypeEnum.packaging,
                    TypeEnum.semi_finished,
                ]
            )
        ).all()
        target_skus = {p.sku.strip().lower() for p in target_products if p.sku}
        stock_updates = {}  # To collect {sku: quantity}

        # Process file in streaming chunks
        result = process_file_in_chunks(
            temp_file_path, filename, target_skus, stock_updates
        )

        # After successful inventory import, sync the stock in one shot
        if stock_updates:
            try:
                # Re-fetch products fresh here to avoid DetachedInstanceError
                sync_targets = Product.query.filter(
                    Product.type.in_(
                        [
                            TypeEnum.raw_material,
                            TypeEnum.packaging,
                            TypeEnum.semi_finished,
                        ]
                    )
                ).all()

                updated_count = 0
                for product in sync_targets:
                    # 1. Reset to 0 first (as requested)
                    product.available_stock = 0

                    # 2. Update if SKU in file and quantity is positive (handled in process_chunk)
                    sku_key = product.sku.strip().lower()
                    if sku_key in stock_updates:
                        qty = stock_updates[sku_key]
                        # Only update if quantity is positive (negatives were normalized to 0 in process_chunk)
                        product.available_stock = int(qty or 0)
                        from core.libs import helpers

                        product.stock_updated_at = helpers.get_ist_now()
                        updated_count += 1

                db.session.commit()
                print(
                    f"Product stock synchronization completed. Updated {updated_count} items."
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

            except Exception as e:
                print(f"Warning: Product stock synchronization failed: {e}")
                db.session.rollback()

        return result

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=f"Bulk upload failed: {e}"
        )
    finally:
        # Clean up temp file
        if temp_file and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()


def validate_file_headers(file_path, filename):
    """Validate headers with minimal memory usage"""
    try:
        # Read only the header rows needed for validation
        if filename.endswith(".xlsx"):
            # Read only first 10 rows for header validation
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
    """Process Excel files in chunks (Excel doesn't support native chunking)"""
    imported_count = 0

    try:
        # First, get total row count without loading entire file
        df_info = pd.read_excel(file_path, header=None, nrows=0)

        # Read file in chunks by specifying row ranges
        start_row = 9  # Skip headers + first data row
        chunk_num = 0

        while True:
            try:
                # Read only a small chunk of rows
                chunk = pd.read_excel(
                    file_path, header=None, skiprows=start_row, nrows=chunk_size
                )

                if chunk.empty:
                    break

                print(
                    f"Processing Excel chunk {chunk_num + 1}, rows {start_row} to {start_row + len(chunk)}"
                )
                imported_count += process_chunk(
                    chunk, batch_size, target_skus, stock_updates
                )

                # Move to next chunk
                start_row += chunk_size
                chunk_num += 1

                # Clean up
                del chunk
                gc.collect()
                log_memory_usage(
                    f"After Excel chunk {chunk_num}, imported {imported_count} items"
                )

            except Exception as e:
                if "Worksheet index" in str(e) or chunk.empty:
                    break  # End of file
                raise e

        return APIResponse.respond(
            {
                "message": f"Inventory updated successfully! Imported {imported_count} items."
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=f"Excel processing failed: {e}"
        )


def process_chunk(chunk, batch_size, target_skus, stock_updates):
    """Process a single chunk of data in smaller batches"""
    imported_count = 0

    # Process chunk in smaller batches
    for start_idx in range(0, len(chunk), batch_size):
        end_idx = min(start_idx + batch_size, len(chunk))
        batch = chunk.iloc[start_idx:end_idx]

        inventory_items = []
        for _, row in batch.iterrows():
            try:
                if pd.isna(row[0]) or "Grand Total" in str(row[0]):
                    continue

                # Clean SKU: handle numbers and strings correctly
                raw_sku = row[0]
                if pd.isna(raw_sku):
                    continue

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

                item = Inventory(
                    sku=sku,
                    total_quantity=qty,
                    quantity_30_days=format_quantity(row[3]),
                    value_30_days=format_value(row[4]),
                    quantity_30_60_days=format_quantity(row[5]),
                    value_30_60_days=format_value(row[6]),
                    quantity_60_90_days=format_quantity(row[7]),
                    value_60_90_days=format_value(row[8]),
                    quantity_90_180_days=format_quantity(row[9]),
                    value_90_180_days=format_value(row[10]),
                    quantity_180_365_days=format_quantity(row[11]),
                    value_180_365_days=format_value(row[12]),
                    quantity_365_days=format_quantity(row[13]),
                    value_365_days=format_value(row[14]),
                    quantity_negative_stock=format_quantity(row[15]),
                    total_value=round(
                        format_value_add(row[4])
                        + format_value_add(row[6])
                        + format_value_add(row[8])
                        + format_value_add(row[10])
                        + format_value_add(row[12])
                        + format_value_add(row[14]),
                        2,
                    ),
                )
                inventory_items.append(item)

            except Exception as e:
                print(f"Error processing row: {e}")
                continue

        # Batch insert to database
        if inventory_items:
            try:
                db.session.add_all(inventory_items)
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
