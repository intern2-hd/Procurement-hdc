from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.open_purchase_order import (
    OpenPurchaseOrder,
    PurchaseOrderRemarks,
    PODueDateHistory,
)
from core.models.procurement.mr import MR
from core.models.app_settings import AppSettings
from sqlalchemy import text, tuple_, func
from .schemas import OpenPurchaseOrderSchema, PurchaseOrderRemarksCreateSchema
from core.apis.procurement.schemas import (
    purchase_order_remark_schema,
    purchase_order_remarks_schema,
)

# Lightweight standard-library imports (kept at module level — negligible RSS)
import os
import gc
import re
import tempfile
import json
from datetime import datetime, date as dt_date
from collections import defaultdict
from flask import jsonify
from core.models.user.user import User
from core.libs.helpers import get_ist_now_datetime

from sqlalchemy import or_
import pytz

# ---------------------------------------------------------------------------
# Heavy third-party libraries are NOT imported at module level.
# They are lazy-loaded inside the functions that need them.
# This keeps the idle RSS of the Flask process ~80-100 MB lower.
#   pandas  → ~80 MB
#   psutil  → ~5-10 MB
#   openpyxl (via process_excel_in_chunks) → ~20 MB
# ---------------------------------------------------------------------------

open_purchase_order_resources = Blueprint("open_purchase_order_resources", __name__)

# ---------------------------------------------------------------------------
# Upload lock — shared across PO and Inventory uploads.
# Imported from upload_lock.py so inventory.py can import the same helpers
# without creating a circular dependency between the two blueprint files.
# ---------------------------------------------------------------------------
from core.apis.procurement.upload_lock import (
    _acquire_upload_lock,
    _release_upload_lock,
    _get_upload_lock_status,
)


def log_memory_usage(label=""):
    """Lazy-load psutil to avoid importing it at module start."""
    import psutil

    process = psutil.Process(os.getpid())
    mem = process.memory_info().rss / (1024 * 1024)  # in MB
    print(f"[MEMORY] {label} - RSS Memory Usage: {mem:.2f} MB")


def format_quantity(value):
    import pandas as pd

    if pd.isna(value) or str(value).strip() == "":
        return None
    else:
        return float(str(value).split(" ")[0])


def format_value(value):
    import pandas as pd

    if pd.isna(value) or str(value).strip() == "":
        return None
    else:
        return float(value)


def format_value_add(value):
    import pandas as pd

    if pd.isna(value) or str(value).strip() == "":
        return 0
    else:
        return round(float(value), 2)


def format_date(value):
    import pandas as pd

    try:
        return pd.to_datetime(value, errors="coerce")
    except Exception:
        return None


def _save_last_upload_time():
    """
    Helper function to save the current timestamp to the AppSettings table.
    This performs an 'upsert' operation.
    """
    try:
        upload_time_key = "last_po_upload_time"
        ist = pytz.timezone("Asia/Kolkata")
        current_time_str = datetime.now(ist).isoformat()

        # Look for an existing setting
        setting = (
            db.session.query(AppSettings).filter_by(setting_key=upload_time_key).first()
        )

        if setting:
            # If it exists, UPDATE its value
            setting.setting_value = current_time_str
        else:
            # If it doesn't exist, CREATE a new one
            new_setting = AppSettings(
                setting_key=upload_time_key, setting_value=current_time_str
            )
            db.session.add(new_setting)

        # Commit the change to the database
        db.session.commit()
        print("Successfully saved the last upload time.")
        cache.delete("last_upload_time")

    except Exception as e:
        db.session.rollback()  # Roll back in case of error
        print(f"Error saving upload time: {e}")


@open_purchase_order_resources.route(
    "/bulk/status", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def get_bulk_upload_status(user_id, user_role):
    """Poll endpoint: returns whether any bulk upload is currently running.
    Frontend uses this to disable upload buttons globally for all users.
    """
    return APIResponse.respond(_get_upload_lock_status(), 200)


@open_purchase_order_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def bulk_upload(user_id, user_role):
    """Memory-optimized bulk upload of Open Purchase Orders.
    Protected by a global Redis lock — returns 409 if another upload is already running.
    """
    # --- Global upload lock check (prevents concurrent uploads on 512 MB Render) ---
    if not _acquire_upload_lock("po"):
        status = _get_upload_lock_status()
        return APIResponse.respond(
            {
                "message": f"Another upload ({status.get('type', 'unknown')}) is already in progress. Please wait for it to finish.",
                "locked": True,
                "started_at": status.get("started_at"),
            },
            409,
        )

    log_memory_usage("Starting PO file upload")
    files = request.files
    if not files:
        _release_upload_lock()
        return APIResponse.respond({"message": "Error uploading file"}, 400)

    file = files["file"]
    fileName = file.filename.lower()

    temp_file_path = None
    try:
        # Preserve the original file extension so openpyxl can validate it
        # (openpyxl rejects files that don't end in .xlsx/.xlsm/.xltx/.xltm)
        ext = os.path.splitext(fileName)[1].lower() or ".tmp"
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            file.save(tmp.name)
            temp_file_path = tmp.name

        header_validation, col_idx, period_from = validate_fileheaders(
            temp_file_path, fileName
        )
        if header_validation is not None:
            return header_validation

        result = process_file_chunk(temp_file_path, fileName, col_idx, period_from)
        if result.status_code == 200:
            _save_last_upload_time()
        return result
    except Exception as e:
        return APIResponse.respond({"message": str(e)}, 500)

    finally:
        _release_upload_lock()  # Always release — even on crash/exception
        if temp_file_path and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()


def validate_fileheaders(temp_file_path, fileName):
    """Validate the Tally "Purchase Orders" export header.

    Returns (error_response, col_idx, period_from):
        error_response - None when the file is valid
        col_idx        - file column positions of the 10 expected columns, in order
                         (newer Tally exports add a "Discount" column between Rate and Value)
        period_from    - "From" date of the report period (row 7, e.g. "1-Apr-26 to 13-Oct-26"), or None
    """
    import pandas as pd

    try:
        # Row 7 = report period, row 8 = column headers
        if fileName.endswith(".xlsx") or fileName.endswith(".xls"):
            df_header = pd.read_excel(temp_file_path, header=None, nrows=10)
            if len(df_header) < 8:
                return (
                    APIResponse.respond({"message": "Uploaded file is empty."}, 400),
                    None,
                    None,
                )
            period_text = str(df_header.iloc[6, 0])
            header_row = df_header.iloc[7].tolist()
        elif fileName.endswith(".csv"):
            import csv
            from itertools import islice

            # csv module, not pandas: the title rows have 1 field, the header row 10-11
            with open(
                temp_file_path, newline="", encoding="utf-8-sig", errors="replace"
            ) as f:
                top_rows = list(islice(csv.reader(f), 8))
            if len(top_rows) < 8:
                return (
                    APIResponse.respond({"message": "Uploaded file is empty."}, 400),
                    None,
                    None,
                )
            period_text = top_rows[6][0] if top_rows[6] else ""
            header_row = top_rows[7]
        else:
            return (
                APIResponse.respond({"message": "Unsupported file format"}, 400),
                None,
                None,
            )

        period_from = None
        period_match = re.match(
            r"\s*(\d{1,2}-[A-Za-z]{3}-\d{2,4})\s+to\s+", period_text
        )
        if period_match:
            for fmt in ("%d-%b-%y", "%d-%b-%Y"):
                try:
                    period_from = datetime.strptime(period_match.group(1), fmt).date()
                    break
                except ValueError:
                    pass

        HEADER_MAP = {
            "order": "order number",
            "order no": "order number",
            "name of item": "item name",
            "party's name": "party name",
            "ordered": "ordered quantity",
            "balance": "balance quantity",
            "amount": "value",
            "due_on": "due on",
        }
        # Columns some Tally exports include that the import does not use
        OPTIONAL_HEADERS = {"discount"}

        def normalize_header(header):

            header = str(header).strip().lower()
            header = re.sub(r"[\s_]+", " ", header)  # normalize spaces
            return HEADER_MAP.get(header, header)  # map synonyms

        normalized = [normalize_header(h) for h in header_row]
        col_idx = [i for i, h in enumerate(normalized) if h not in OPTIONAL_HEADERS]
        header_row_series = [normalized[i] for i in col_idx]

        # Define expected headers (normalized same way)
        expected_headers = [
            "date",
            "order number",
            "party name",
            "item name",
            "ordered quantity",
            "balance quantity",
            "rate",
            "value",
            "due on",
            "overdue",
        ]

        # Check header count
        if len(header_row_series) < len(expected_headers):
            return (
                APIResponse.respond(
                    {
                        "message": f"Wrong File Structure: Expected {len(expected_headers)} columns, found {len(header_row_series)}."
                    },
                    422,
                ),
                None,
                None,
            )

        # Compare headers flexibly
        mismatched_headers = []
        for idx, expected in enumerate(expected_headers):
            actual = header_row_series[idx]
            if actual != expected:
                mismatched_headers.append(
                    f"Column {col_idx[idx]+1}: Expected '{expected}', Found '{actual}'"
                )

        if mismatched_headers:
            return (
                APIResponse.respond(
                    {
                        "message": "Wrong File Structure: Header mismatch. Details: "
                        + "; ".join(mismatched_headers)
                    },
                    422,
                ),
                None,
                None,
            )

        # All good
        gc.collect()
        return None, col_idx[: len(expected_headers)], period_from

    except Exception as e:
        return (
            APIResponse.respond({"message": f"Header validation failed: {e}"}, 400),
            None,
            None,
        )


def _is_goods_received_section(value):
    """True for Tally's "Goods received but Orders not Sent :" section heading.
    Only the "Purchase Orders Outstanding" section above it is imported."""
    return isinstance(value, str) and value.strip().lower().startswith("goods received")


def _close_missing_open_pos(file_keys, period_from):
    """Close open POs that are not in the uploaded file - one bulk UPDATE per 500 keys.

    Tally lists orders by due date from the report's "From" date, so a PO due before
    period_from is simply outside the exported period, not closed: leave it open.
    """
    if not file_keys:
        # Never close every PO because nothing valid was read from the file
        return

    db_open = (
        db.session.query(
            OpenPurchaseOrder.order_number,
            OpenPurchaseOrder.item_name,
            OpenPurchaseOrder.due_on,
        )
        .filter(OpenPurchaseOrder.is_open == True)
        .all()
    )

    keys_to_close = [
        (rec.order_number, rec.item_name)
        for rec in db_open
        if (
            rec.order_number.strip().upper(),
            rec.item_name.strip().upper(),
        )
        not in file_keys
        and not (period_from and rec.due_on and rec.due_on < period_from)
    ]

    for i in range(0, len(keys_to_close), 500):
        db.session.query(OpenPurchaseOrder).filter(
            tuple_(
                OpenPurchaseOrder.order_number,
                OpenPurchaseOrder.item_name,
            ).in_(keys_to_close[i : i + 500])
        ).update({"is_open": False}, synchronize_session=False)
    if keys_to_close:
        db.session.commit()
        print(f"Closed {len(keys_to_close)} records not present in uploaded file.")


def process_file_chunk(temp_file_path, fileName, col_idx, period_from):
    import pandas as pd

    chunk_size = 200
    batch_size = 200
    imported_count = 0

    EXPECTED_COLUMNS = [
        "date",
        "order number",
        "party name",
        "item name",
        "ordered quantity",
        "balance quantity",
        "rate",
        "value",
        "due_on",
        "overdue",
    ]

    try:
        if fileName.endswith(".xlsx") or fileName.endswith(".xls"):
            return process_excel_in_chunks(
                temp_file_path, chunk_size, batch_size, col_idx, period_from
            )

        elif fileName.endswith(".csv"):
            # Single-pass: collect all valid file_keys AND process inserts/updates per chunk.
            # Closing of missing DB records is done once at the end via a single bulk UPDATE.
            # This fixes the per-batch close bug where items in later chunks were wrongly closed.
            file_keys = set()

            for chunk_num, chunk in enumerate(
                pd.read_csv(
                    temp_file_path,
                    header=None,
                    # fixed width: rows with blank trailing cells are padded, not an error
                    names=list(range(max(col_idx) + 1)),
                    skiprows=10,
                    chunksize=chunk_size,
                    low_memory=True,
                )
            ):
                if chunk.empty:
                    continue

                # Stop at the "Goods received but Orders not Sent" section
                section_start = chunk.iloc[:, 0].map(_is_goods_received_section)
                reached_goods_received = section_start.any()
                if reached_goods_received:
                    chunk = chunk.iloc[: section_start.values.argmax()]

                # Assign column names (skips optional columns such as Discount)
                chunk = chunk.iloc[:, col_idx]
                chunk.columns = EXPECTED_COLUMNS

                # Filter invalid rows early ΓÇö before any loops or DB calls
                chunk = chunk[
                    chunk["order number"].notna() & chunk["item name"].notna()
                ]
                chunk = chunk[
                    pd.to_numeric(chunk["value"], errors="coerce").fillna(0) > 0
                ]

                if not chunk.empty:
                    # Collect normalized composite keys for global close logic
                    order_col = (
                        chunk["order number"].astype(str).str.strip().str.upper()
                    )
                    item_col = chunk["item name"].astype(str).str.strip().str.upper()
                    file_keys.update(zip(order_col, item_col))

                    print(f"Processing chunk {chunk_num + 1}")
                    imported_count += process_chunk(chunk, batch_size)

                    gc.collect()
                    log_memory_usage(
                        f"After chunk {chunk_num + 1}, imported {imported_count}"
                    )

                if reached_goods_received:
                    break

            # Global close ΓÇö composite key lookup, then single bulk UPDATE via tuple_
            _close_missing_open_pos(file_keys, period_from)

        return APIResponse.respond(
            {
                "message": f"Successfully imported {imported_count} Open Purchase Orders."
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def process_chunk(chunk, batch_size):
    """Process a single chunk of data ΓÇö handles inserts and updates only.
    Closing of missing records is handled by the calling orchestrator function
    (process_file_chunk or process_excel_in_chunks).

    Logic:
        1. If composite PK (order_number + item_name) exists in DB ΓåÆ Update row
        2. If composite PK not in DB ΓÇö Insert new row
    """
    import pandas as pd

    processed_count = 0

    expected_columns = [
        "date",
        "order number",
        "party name",
        "item name",
        "ordered quantity",
        "balance quantity",
        "rate",
        "value",
        "due_on",
        "overdue",
    ]

    is_named_chunk = all(isinstance(c, str) for c in chunk.columns)

    if is_named_chunk:
        # LOGIC FOR TALLY SYNC (and other named sources)
        for col in expected_columns:
            if col not in chunk.columns:
                chunk[col] = None
        chunk = chunk[expected_columns]
    else:
        # LOGIC FOR MANUAL UPLOAD (with positional columns 0, 1, 2...)
        chunk = chunk.iloc[:, : len(expected_columns)]
        chunk.columns = expected_columns

    # Filter invalid rows early ΓÇö before any DB interaction or Python loops
    # 1. Drop rows with missing composite key fields
    chunk = chunk[chunk["order number"].notna() & chunk["item name"].notna()]
    # 2. Drop rows where value is negative or zero (corrupted / unwanted data)
    chunk = chunk[pd.to_numeric(chunk["value"], errors="coerce").fillna(0) > 0]

    if chunk.empty:
        return processed_count

    # Normalize composite key columns vectorially ΓÇö once per chunk, not per row
    chunk = chunk.copy()
    chunk["__order__"] = chunk["order number"].astype(str).str.strip().str.upper()
    chunk["__item__"] = chunk["item name"].astype(str).str.strip().str.upper()

    for start_idx in range(0, len(chunk), batch_size):
        end_idx = min(start_idx + batch_size, len(chunk))
        batch = chunk.iloc[start_idx:end_idx]

        # Drop duplicates by composite key, keeping the last occurrence
        batch = batch.drop_duplicates(subset=["__order__", "__item__"], keep="last")

        if batch.empty:
            continue

        try:
            # Build batch key sets — vectorized, no iterrows()
            batch_keys = set(zip(batch["__order__"], batch["__item__"]))
            order_numbers_in_batch = {k[0] for k in batch_keys}

            # Single lightweight query: fetch PK columns and revised_due_on
            existing_records = (
                db.session.query(
                    OpenPurchaseOrder.order_number,
                    OpenPurchaseOrder.item_name,
                    OpenPurchaseOrder.revised_due_on,
                )
                .filter(
                    OpenPurchaseOrder.is_open == True,
                    OpenPurchaseOrder.order_number.in_(order_numbers_in_batch),
                )
                .all()
            )
            existing_map = {
                (
                    r.order_number.strip().upper(),
                    r.item_name.strip().upper(),
                ): r.revised_due_on
                for r in existing_records
            }
            existing_key_set = set(existing_map.keys())
            del existing_records

            rows_to_insert = []
            update_mappings = []

            today = dt_date.today()

            # Route each row to insert or update using the key set from the lightweight query.
            # Updates use plain dict mappings — no ORM objects ever loaded into Python.
            for row in batch.to_dict("records"):
                key = (row["__order__"], row["__item__"])

                if key in existing_key_set:
                    # Build a mapping dict for bulk UPDATE — no ORM object needed
                    mapping = {
                        "order_number": key[0],
                        "item_name": key[1],
                        "is_open": True,
                    }
                    # Only include fields with valid values (preserve existing on None)
                    date_val = pd.to_datetime(row["date"], errors="coerce")
                    if date_val is not None and not pd.isnull(date_val):
                        mapping["date"] = date_val
                    if row["party name"]:
                        mapping["party_name"] = row["party name"]
                    oq = format_quantity(row["ordered quantity"])
                    if oq is not None:
                        mapping["ordered_quantity"] = oq
                    bq = format_quantity(row["balance quantity"])
                    if bq is not None:
                        mapping["balance_quantity"] = bq
                    rv = format_value(row["rate"])
                    if rv is not None:
                        mapping["rate"] = rv
                    vv = format_value(row["value"])
                    if vv is not None:
                        mapping["value"] = vv
                    due_val = pd.to_datetime(row["due_on"], errors="coerce")
                    if due_val is not None and not pd.isnull(due_val):
                        mapping["due_on"] = due_val

                    # Intelligent synchronization with revised_due_on:
                    existing_revised_due = existing_map.get(key)
                    if existing_revised_due:
                        due_date_obj = (
                            due_val.date()
                            if due_val is not None and not pd.isnull(due_val)
                            else None
                        )
                        if due_date_obj and due_date_obj >= existing_revised_due:
                            # Tally has been updated to match or exceed the revised date.
                            # Tally's official due_on is now up to date, so clear revised_due_on.
                            mapping["revised_due_on"] = None
                            mapping["overdue"] = (
                                str(row["overdue"])
                                if pd.notna(row["overdue"])
                                else None
                            )
                        else:
                            # Tally file still has the old date, but internal system has a future revised date.
                            # Keep revised_due_on intact and suppress overdue if not yet expired.
                            if existing_revised_due >= today:
                                mapping["overdue"] = None
                            elif pd.notna(row["overdue"]):
                                mapping["overdue"] = str(row["overdue"])
                    else:
                        if pd.notna(row["overdue"]):
                            mapping["overdue"] = str(row["overdue"])

                    update_mappings.append(mapping)
                else:
                    # Insert new record
                    opo = OpenPurchaseOrder(
                        order_number=key[0],
                        item_name=key[1],
                        date=pd.to_datetime(row["date"], errors="coerce"),
                        party_name=row["party name"],
                        ordered_quantity=format_quantity(row["ordered quantity"]),
                        balance_quantity=format_quantity(row["balance quantity"]),
                        rate=format_value(row["rate"]),
                        value=format_value(row["value"]),
                        due_on=pd.to_datetime(row["due_on"], errors="coerce"),
                        overdue=(
                            str(row["overdue"]) if pd.notna(row["overdue"]) else None
                        ),
                        is_open=True,
                    )
                    rows_to_insert.append(opo)

                processed_count += 1

            # Persist all changes in a single commit per batch.
            # bulk_update_mappings sends raw UPDATE statements — no ORM objects in memory.
            from sqlalchemy.exc import IntegrityError

            try:
                if rows_to_insert:
                    db.session.bulk_save_objects(rows_to_insert)
                if update_mappings:
                    db.session.bulk_update_mappings(OpenPurchaseOrder, update_mappings)
                db.session.commit()
            except IntegrityError:
                db.session.rollback()
                print(
                    f"Batch {start_idx}-{end_idx}: Conflict detected, falling back to session.merge for upsert."
                )
                for opo in rows_to_insert:
                    db.session.merge(opo)
                if update_mappings:
                    db.session.bulk_update_mappings(OpenPurchaseOrder, update_mappings)
                db.session.commit()

            db.session.expunge_all()

            print(
                f"Batch {start_idx}-{end_idx}: inserted={len(rows_to_insert)}, updated={len(update_mappings)}"
            )

        except Exception as e:
            db.session.rollback()
            print(f"Error processing batch {start_idx}-{end_idx}: {e}")
            raise

    return processed_count


def process_excel_in_chunks(
    temp_file_path, chunk_size, batch_size, col_idx, period_from
):
    """
    Memory-optimized Excel processing using openpyxl read_only streaming.
    Avoids loading the entire .xlsx file into RAM — reads one row at a time
    and flushes chunks through the normal process_chunk pipeline.
    Only the "Purchase Orders Outstanding" section is read; reading stops at
    "Goods received but Orders not Sent".
    """
    import openpyxl
    import pandas as pd

    HEADER_SKIP_ROWS = 10  # rows to skip (header + metadata)
    columns = [
        "date",
        "order number",
        "party name",
        "item name",
        "ordered quantity",
        "balance quantity",
        "rate",
        "value",
        "due_on",
        "overdue",
    ]
    imported_count = 0
    file_keys = set()

    # --- Stream the workbook row-by-row without loading it all into RAM ---
    wb = openpyxl.load_workbook(temp_file_path, read_only=True, data_only=True)
    ws = wb.active

    chunk_rows = []
    row_index = 0
    chunk_num = 0

    def flush(rows, final=False):
        nonlocal imported_count, chunk_num
        chunk_df = pd.DataFrame(rows, columns=columns)

        # Early filter — skip invalid rows before any DB calls
        chunk_df = chunk_df[
            chunk_df["order number"].notna() & chunk_df["item name"].notna()
        ]
        chunk_df = chunk_df[
            pd.to_numeric(chunk_df["value"], errors="coerce").fillna(0) > 0
        ]

        if not chunk_df.empty:
            # Accumulate file keys for the global close logic
            order_col = chunk_df["order number"].astype(str).str.strip().str.upper()
            item_col = chunk_df["item name"].astype(str).str.strip().str.upper()
            file_keys.update(zip(order_col, item_col))

            chunk_num += 1
            print(f"Processing {'final ' if final else ''}Excel chunk {chunk_num}")
            imported_count += process_chunk(chunk_df, batch_size)

        del chunk_df
        gc.collect()
        log_memory_usage(f"After Excel chunk {chunk_num}, imported {imported_count}")

    try:
        for row in ws.iter_rows(values_only=True):
            row_index += 1
            if row_index <= HEADER_SKIP_ROWS:
                continue  # skip header/metadata rows

            if row and _is_goods_received_section(row[0]):
                break  # end of "Purchase Orders Outstanding"

            # Pick the expected columns (skips optional ones such as Discount); pad short rows
            chunk_rows.append([row[i] if i < len(row) else None for i in col_idx])

            if len(chunk_rows) >= chunk_size:
                flush(chunk_rows)
                chunk_rows = []  # free raw row buffer immediately

        # Process any remaining rows that didn't fill a complete chunk
        if chunk_rows:
            flush(chunk_rows, final=True)
            chunk_rows = []

    finally:
        wb.close()  # Always release the file handle

    if imported_count == 0:
        return APIResponse.respond(
            {"message": "No valid Open Purchase Orders found in the uploaded file."},
            200,
        )

    # After all chunks — single bulk UPDATE to close missing records
    _close_missing_open_pos(file_keys, period_from)

    return APIResponse.respond(
        {"message": f"Successfully imported {imported_count} Open Purchase Orders."},
        200,
    )


def sync_open_pos_from_tally_rows(rows):
    """Apply the Tally connector's open-PO lines (rpt_open_po) to OpenPurchaseOrder.

    Same rules as the bulk upload (process_chunk + the close step):
        1. key (order_number + item_name, trimmed, upper-case) not in DB  -> insert, is_open = True
        2. key in DB                                                      -> update fields, is_open = True
           (revised_due_on / overdue handling identical to process_chunk)
        3. open in DB but not in the Tally lines                          -> is_open = False
    Rows without order no / item or with value <= 0 are skipped, like the upload.

    No pandas and no ORM objects: plain dicts + bulk statements (a few hundred rows).
    Does NOT commit - the caller commits, so stock and PO changes succeed or fail together.

    rows: mappings with order_date, order_no, party_name, item_name, ordered_qty, pending_qty,
          rate, value, due_on, overdue_days
    Returns {"inserted": n, "updated": n, "closed": n}
    """
    today = dt_date.today()

    # 1. Incoming lines keyed like the upload; duplicate keys (should not happen) are summed
    incoming = {}
    for r in rows:
        order_no = (r["order_no"] or "").strip().upper()
        item = (r["item_name"] or "").strip().upper()
        value = float(r["value"] or 0)
        if not order_no or not item or value <= 0:
            continue
        key = (order_no, item)
        overdue_days = r["overdue_days"]
        rec = {
            "date": r["order_date"],
            "party_name": r["party_name"],
            "ordered_quantity": float(r["ordered_qty"] or 0),
            "balance_quantity": float(r["pending_qty"] or 0),
            "rate": float(r["rate"]) if r["rate"] is not None else None,
            "value": value,
            "due_on": r["due_on"],
            # Tally's text: "( N days)" once due today or earlier, blank while not yet due
            "overdue": (
                f"( {overdue_days} days)"
                if overdue_days is not None and overdue_days >= 0
                else None
            ),
        }
        if key in incoming:
            prev = incoming[key]
            prev["ordered_quantity"] += rec["ordered_quantity"]
            prev["balance_quantity"] += rec["balance_quantity"]
            prev["value"] += rec["value"]
        else:
            incoming[key] = rec

    if not incoming:
        # Never close every PO because of an empty feed - more likely a connector problem than reality
        raise ValueError(
            "No open purchase orders received from Tally; open POs were left unchanged."
        )

    # 2. Existing rows for these order numbers (open or closed) - PK columns + revised_due_on only
    order_numbers = list({k[0] for k in incoming})
    existing = {}
    for i in range(0, len(order_numbers), 500):
        for rec in db.session.query(
            OpenPurchaseOrder.order_number,
            OpenPurchaseOrder.item_name,
            OpenPurchaseOrder.revised_due_on,
        ).filter(OpenPurchaseOrder.order_number.in_(order_numbers[i : i + 500])):
            existing[
                (rec.order_number.strip().upper(), rec.item_name.strip().upper())
            ] = rec

    inserts, updates = [], []
    for key, rec in incoming.items():
        db_rec = existing.get(key)
        if db_rec is None:
            inserts.append(
                {"order_number": key[0], "item_name": key[1], "is_open": True, **rec}
            )
            continue

        mapping = {
            # stored PK values, so the UPDATE always matches the existing row
            "order_number": db_rec.order_number,
            "item_name": db_rec.item_name,
            "is_open": True,
            **{k: v for k, v in rec.items() if k != "overdue" and v is not None},
        }
        # revised_due_on handling - same as process_chunk
        existing_revised_due = db_rec.revised_due_on
        if existing_revised_due:
            if rec["due_on"] and rec["due_on"] >= existing_revised_due:
                # Tally's due date has caught up with the revised date: clear it
                mapping["revised_due_on"] = None
                mapping["overdue"] = rec["overdue"]
            elif existing_revised_due >= today:
                # Revised date still in the future: not overdue yet
                mapping["overdue"] = None
            else:
                mapping["overdue"] = rec["overdue"]
        else:
            mapping["overdue"] = rec["overdue"]
        updates.append(mapping)

    if inserts:
        db.session.bulk_insert_mappings(OpenPurchaseOrder, inserts)
    if updates:
        db.session.bulk_update_mappings(OpenPurchaseOrder, updates)

    # 3. Close open rows that Tally no longer lists
    keys_to_close = [
        (rec.order_number, rec.item_name)
        for rec in db.session.query(
            OpenPurchaseOrder.order_number, OpenPurchaseOrder.item_name
        ).filter(OpenPurchaseOrder.is_open == True)
        if (rec.order_number.strip().upper(), rec.item_name.strip().upper())
        not in incoming
    ]
    for i in range(0, len(keys_to_close), 500):
        db.session.query(OpenPurchaseOrder).filter(
            tuple_(OpenPurchaseOrder.order_number, OpenPurchaseOrder.item_name).in_(
                keys_to_close[i : i + 500]
            )
        ).update({"is_open": False}, synchronize_session=False)

    return {
        "inserted": len(inserts),
        "updated": len(updates),
        "closed": len(keys_to_close),
    }


@open_purchase_order_resources.route("All", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7])
def get_all_order(user_id, user_role):
    "get all open purchase orders"

    openOrder = OpenPurchaseOrder.get_all()

    if not openOrder:
        return APIResponse.respond({"message": "No Open Purchase Orders found"}, 404)

    try:
        schema = OpenPurchaseOrderSchema(many=True)
        return APIResponse.respond(schema.dump(openOrder), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@open_purchase_order_resources.route("/remarks", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7])
def add_remarks(user_id, user_role):
    "Add remarks to an open purchase order"
    data = request.get_json()

    schema = PurchaseOrderRemarksCreateSchema()
    error = schema.validate(data)
    if error:
        return APIResponse.respond({"message": "Invalid data", "errors": error}, 400)

    order_number = data["order_number"]
    item_name = data["item_name"]
    remark_text = data["remark"]

    open_order = OpenPurchaseOrder.query.filter(
        OpenPurchaseOrder.order_number == order_number,
        OpenPurchaseOrder.item_name == item_name,
    ).first()

    if not open_order:
        return APIResponse.respond({"message": "Open Purchase Order not found"}, 404)

    try:
        remark = PurchaseOrderRemarks.create(order_number, item_name, remark_text)
        return APIResponse.respond(PurchaseOrderRemarksCreateSchema().dump(remark), 201)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@open_purchase_order_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7])
def get_new_orders(user_id, user_role):
    """Get all newly added open purchase orders"""

    since = request.args.get("since")

    # Start with only is_open=True
    query = OpenPurchaseOrder.query.filter_by(is_open="true")

    if since:
        try:
            from datetime import datetime

            since_dt = datetime.fromisoformat(since)
            query = query.filter(
                OpenPurchaseOrder.date >= since_dt
            )  # Use creation date
        except Exception:
            return APIResponse.respond(
                {"message": "Invalid 'since' format. Use ISO format"}, 400
            )

    new_orders = query.order_by(OpenPurchaseOrder.date.desc()).all()

    return APIResponse.respond(OpenPurchaseOrderSchema(many=True).dump(new_orders), 200)


@open_purchase_order_resources.route(
    "/opr/<string:order_number>/<string:item_name>",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7])
def get_order_request(user_id, user_role):
    order_number = request.view_args["order_number"]
    item_name = request.view_args["item_name"]

    order_details = OpenPurchaseOrder.get_by_order_number_and_item_name(
        order_number, item_name
    )

    try:
        if not order_details:
            return APIResponse.respond(
                {"message": "Open Purchase Order not found"}, 404
            )

        return APIResponse.respond(OpenPurchaseOrderSchema().dump(order_details), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# Add this new endpoint function. A good place is right before the GET /remarks endpoint.

# In open_purchase_order.py


@open_purchase_order_resources.route(
    "/details/<path:order_number>", methods=["GET"], strict_slashes=False
)  # CHANGED string to path
@check_jwt
@role_required([1, 2, 4, 7])
def get_po_vendor_details(user_id, user_role, order_number):
    """Fetch vendor and MR details for a specific purchase order."""
    if not order_number:
        return APIResponse.respond({"message": "Order number is required"}, 400)

    # This is the query you provided, made secure with parameters
    sql_query = text(
        """
    SELECT
        mr.id AS mr_id,
        vendor_user.name AS vendor_name,
        vendor_user.phone_number AS vendor_number,
        split_part(owner_user.email, '@', 1) AS owner_name
    FROM "OpenPurchaseOrder" opo
    JOIN "mr" mr
        ON opo.order_number = mr.po_number
    JOIN "users" vendor_user
        ON mr.vendor_code = vendor_user.id
    JOIN "users" owner_user
        ON mr.owner = owner_user.id
    WHERE opo.order_number = :order_num
    LIMIT 1;
    """
    )

    try:
        # Execute the query with the order_number parameter
        result = db.session.execute(sql_query, {"order_num": order_number}).fetchone()

        if not result:
            return APIResponse.respond(
                {"message": "Details not found for this order number"}, 404
            )

        # Convert the result to a dictionary and send as JSON
        details = {
            "mr_id": result.mr_id,
            "vendor_name": result.vendor_name,
            "vendor_number": result.vendor_number,
            "owner_name": result.owner_name,
        }
        return APIResponse.respond(details, 200)

    except Exception as e:
        print(
            f"Error fetching PO details for {order_number}: {e}"
        )  # Log error for debugging
        return HDCoError.server_error(error=e, rollback_db=False)


@open_purchase_order_resources.route("/remarks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7])
def get_remarks(user, role):
    "Fetch remarks for a given open purchase order"
    order_numbers = request.args.getlist("order_number")
    item_names = request.args.getlist("item_name")

    # The lists must have the same length and not be empty
    if not order_numbers or not item_names or len(order_numbers) != len(item_names):
        return APIResponse.respond(
            {
                "message": "Invalid or missing parameters. Please provide matching lists of order_number and item_name."
            },
            400,
        )

    # Create a list of conditions to filter the query
    conditions = []
    for i in range(len(order_numbers)):
        conditions.append(
            (PurchaseOrderRemarks.order_number == order_numbers[i])
            & (PurchaseOrderRemarks.item_name == item_names[i])
        )
        print(
            f"Added condition for order_number: {order_numbers[i]}, item_name: {item_names[i]},length of conditions: {len(order_numbers)}"
        )

    # Use a single query with an `or_` clause to fetch all remarks
    remarks = PurchaseOrderRemarks.query.filter(or_(*conditions)).all()

    return APIResponse.respond(purchase_order_remarks_schema.dump(remarks), 200)


@open_purchase_order_resources.route(
    "/processing/<path:order_number>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def get_invoice_po(user_id, user_role, order_number):

    try:
        if not order_number:
            return APIResponse.respond({"message": "Order number is required"}, 400)

        mr_data = MR.query.filter_by(po_number=order_number).first()

        if not mr_data:
            return APIResponse.respond({"message": "MR not found"}, 404)

        po_items = OpenPurchaseOrder.query.filter_by(order_number=order_number).all()
        if not po_items:
            return APIResponse.respond({"message": "PO not found"}, 404)

        po_list = []

        for item in po_items:
            po_list.append(
                {
                    "item_name": item.item_name,
                    "date": item.date.strftime("%Y-%m-%d"),
                    "party_name": item.party_name,
                    "ordered_quantity": item.ordered_quantity,
                    "balance_quantity": item.balance_quantity,
                    "rate": item.rate,
                    "value": item.value,
                    "due_on": item.due_on.strftime("%Y-%m-%d") if item.due_on else None,
                    "overdue": item.overdue,
                    "is_open": item.is_open,
                }
            )

            response = {"mr_id": mr_data.id, "po_items": po_list}

        return APIResponse.respond(response, 200)

    except Exception as e:

        return HDCoError.server_error(rollback_db=True, error=e)


# Actionable  dates routes


@open_purchase_order_resources.route(
    "/actionable_dates/<path:order_number>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def post_actionable_date(user_id, user_role, order_number):
    try:
        if not order_number:
            return APIResponse.respond({"message": "Order number is required"}, 400)

        data = request.get_json(force=True)
        if not isinstance(data, dict):
            return APIResponse.respond({"message": "Invalid JSON body"}, 400)

        actionable_date_str = data.get("actionable_date")
        item_name = data.get("item_name")
        if not actionable_date_str:
            return APIResponse.respond({"message": "actionable_date is required"}, 400)

        # Parse ISO string
        try:
            actionable_date = datetime.fromisoformat(
                actionable_date_str.replace("Z", "+00:00")
            ).date()
        except ValueError:
            return APIResponse.respond(
                {"message": "Invalid date format. Use ISO format"}, 400
            )

        query = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.order_number == order_number
        )
        if item_name:
            query = query.filter(OpenPurchaseOrder.item_name == item_name)
        po = query.first()

        if not po:
            return APIResponse.respond({"message": "OpenPurchaseOrder not found"}, 404)

        po.actionable_date = actionable_date
        db.session.commit()

        return APIResponse.respond(
            {"message": "Actionable date updated successfully"}, 200
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@open_purchase_order_resources.route(
    "/update/actionable_dates/<path:order_number>",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7])
def update_actionable_dates(user_id, user_role, order_number):
    """
    Update actionable_date for one or multiple OpenPurchaseOrder records.
    If payload is a single object -> update that record.
    If payload is a list of objects -> batch update.
    """
    try:
        data = request.get_json(force=True)

        # Normalize to list for easier processing
        if isinstance(data, dict):
            data = [data]
        elif not isinstance(data, list):
            return APIResponse.respond({"message": "Invalid JSON body"}, 400)

        updated_orders = []
        errors = []

        for item in data:
            item_order_number = item.get("order_number") or order_number
            item_name = item.get("item_name")
            actionable_date_str = item.get("actionable_date")

            if not item_order_number or not actionable_date_str:
                errors.append(
                    {
                        "order_number": item_order_number,
                        "error": "Missing order_number or actionable_date",
                    }
                )
                continue

            # Parse ISO date safely
            try:
                actionable_date = datetime.fromisoformat(
                    actionable_date_str.replace("Z", "+00:00")
                ).date()
            except ValueError:
                errors.append(
                    {"order_number": item_order_number, "error": "Invalid date format"}
                )
                continue

            query = OpenPurchaseOrder.query.filter(
                OpenPurchaseOrder.order_number == item_order_number
            )
            if item_name:
                query = query.filter(OpenPurchaseOrder.item_name == item_name)

            po = query.first()
            if not po:
                errors.append(
                    {
                        "order_number": item_order_number,
                        "error": "OpenPurchaseOrder not found",
                    }
                )
                continue

            # Update actionable_date
            po.actionable_date = actionable_date
            updated_orders.append(item_order_number)

        if not updated_orders and errors:
            return APIResponse.respond(
                {"message": "No updates applied", "errors": errors}, 400
            )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Updated {len(updated_orders)} order(s) successfully",
                "updated_orders": updated_orders,
                "errors": errors,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@open_purchase_order_resources.route(
    "/revise-due-date", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def revise_po_due_date(user_id, user_role):
    """
    Revise the due date of an open purchase order with mandatory Tally confirmation.
    Updates OpenPurchaseOrder and matching MR record.
    """
    data = request.get_json(silent=True) or {}
    order_number = data.get("order_number")
    revised_due_date_str = data.get("revised_due_date")
    tally_confirmation = data.get("tally_confirmation")

    if not order_number:
        return APIResponse.respond({"message": "order_number is required"}, 400)

    if not revised_due_date_str:
        return APIResponse.respond({"message": "revised_due_date is required"}, 400)

    if not tally_confirmation:
        return APIResponse.respond(
            {
                "message": "Please confirm that you will update this due date in Tally as well."
            },
            400,
        )

    try:
        if isinstance(revised_due_date_str, str):
            revised_due_date = datetime.strptime(
                revised_due_date_str[:10], "%Y-%m-%d"
            ).date()
        else:
            return APIResponse.respond(
                {"message": "Invalid revised_due_date format. Expected YYYY-MM-DD."},
                400,
            )
    except Exception as e:
        return APIResponse.respond({"message": f"Invalid date format: {str(e)}"}, 400)

    today = dt_date.today()
    if revised_due_date < today:
        return APIResponse.respond(
            {
                "message": f"Revised due date cannot be in the past ({revised_due_date} < {today})."
            },
            400,
        )

    try:
        # 1. Update OpenPurchaseOrder rows
        pos = OpenPurchaseOrder.query.filter_by(order_number=order_number).all()
        if not pos:
            return APIResponse.respond(
                {
                    "message": f"Purchase order '{order_number}' not found in OpenPurchaseOrder."
                },
                404,
            )

        user = User.get_by_id(user_id)
        user_email = user.email if user else f"User {user_id}"

        # Capture current effective due date before revision
        previous_due_date = pos[0].revised_due_on or pos[0].due_on

        for po in pos:
            po.revised_due_on = revised_due_date
            po.overdue = None

            # Add audit remark
            remark_entry = PurchaseOrderRemarks(
                order_number=po.order_number,
                item_name=po.item_name,
                remark=f"Due date revised to {revised_due_date.strftime('%d-%m-%Y')} by {user_email}. Confirmed to update in Tally.",
                created_at=get_ist_now_datetime(),
            )
            db.session.add(remark_entry)

        # 2. Update MR table if matching MR exists
        mrs = MR.query.filter_by(po_number=order_number).all()
        for mr in mrs:
            mr.revised_po_due_date = revised_due_date
            mr.updated_by = user_id
            mr.updated_at = get_ist_now_datetime()

        # 3. Create PODueDateHistory record
        history_record = PODueDateHistory(
            order_number=order_number,
            mr_id=mrs[0].id if mrs else None,
            previous_due_date=previous_due_date,
            revised_due_date=revised_due_date,
            changed_by=user_id,
            tally_confirmed=bool(tally_confirmation),
            remarks=data.get("remarks")
            or f"Due date revised to {revised_due_date.strftime('%d-%m-%Y')} with Tally confirmation.",
            created_at=get_ist_now_datetime(),
        )
        db.session.add(history_record)

        db.session.commit()

        # Invalidate caches
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        for mr in mrs:
            cache.delete(f"mr_{mr.id}")

        return APIResponse.respond(
            {
                "message": f"Due date for PO '{order_number}' successfully revised to {revised_due_date.strftime('%d-%m-%Y')}.",
                "order_number": order_number,
                "original_due_date": (
                    pos[0].due_on.strftime("%Y-%m-%d") if pos[0].due_on else None
                ),
                "previous_due_date": (
                    previous_due_date.strftime("%Y-%m-%d")
                    if previous_due_date
                    else None
                ),
                "revised_due_date": revised_due_date.strftime("%Y-%m-%d"),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@open_purchase_order_resources.route(
    "/due-date-history/<path:order_number>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def get_po_due_date_history(user_id, user_role, order_number):
    """Retrieve the revision history of due dates for a purchase order."""
    history = (
        PODueDateHistory.query.filter_by(order_number=order_number)
        .order_by(PODueDateHistory.created_at.desc())
        .all()
    )
    return APIResponse.respond([h.to_dict() for h in history], 200)


@open_purchase_order_resources.route("/last_upload_time", methods=["GET"])
@check_jwt
@role_required([1, 2, 4, 7, 10])  # Adjust roles as needed
def get_last_upload_time(user_id, user_role):
    """
    API endpoint to retrieve the last PO upload time, using caching.
    """

    @cache.cached(timeout=3800, key_prefix="last_upload_time")
    def _get_last_upload_time_from_db():
        upload_time_key = "last_po_upload_time"
        setting = (
            db.session.query(AppSettings).filter_by(setting_key=upload_time_key).first()
        )
        if setting:
            return setting.setting_value
        else:
            return None

    last_upload_time = _get_last_upload_time_from_db()

    if last_upload_time:
        return jsonify({"last_upload_time": last_upload_time})
    else:
        return jsonify({"last_upload_time": None})


@open_purchase_order_resources.route("/export/overdue", methods=["GET"])
@check_jwt
@role_required([1, 2, 4, 7, 10])
def export_overdue_pos_csv(user_id, user_role):
    import io
    import csv
    from flask import Response, request
    from sqlalchemy import or_, func
    from datetime import datetime
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.po_invoice import PoInvoice

    # 1. Get Params from Frontend
    search_term = request.args.get("search_term")
    f_col = request.args.get("filter_column")
    f_val = request.args.get("filter_value")

    # 2. Build Invoice Subquery (Aggregating statuses per order)
    invoice_subquery = (
        db.session.query(
            PoInvoice.order_number.label("sub_order_number"),
            func.count(PoInvoice.id).label("inv_count"),
            func.bool_and(PoInvoice.grn_number.isnot(None)).label("all_grn_approved"),
            func.bool_and(PoInvoice.purchase_booking_number.isnot(None)).label(
                "all_pb_approved"
            ),
        )
        .group_by(PoInvoice.order_number)
        .subquery()
    )

    # 3. Base Query: Overdue and Open POs
    query = (
        db.session.query(
            OpenPurchaseOrder,
            invoice_subquery.c.inv_count,
            invoice_subquery.c.all_grn_approved,
            invoice_subquery.c.all_pb_approved,
        )
        .outerjoin(
            invoice_subquery,
            OpenPurchaseOrder.order_number == invoice_subquery.c.sub_order_number,
        )
        .filter(
            OpenPurchaseOrder.is_open == True,
            or_(
                OpenPurchaseOrder.due_on < func.current_date(),
                (OpenPurchaseOrder.due_on == None)
                & (OpenPurchaseOrder.overdue != None)
                & (OpenPurchaseOrder.overdue != ""),
            ),
        )
    )

    # 4. Apply Search Filter
    if search_term:
        term = f"%{search_term}%"
        query = query.filter(
            or_(
                OpenPurchaseOrder.order_number.ilike(term),
                OpenPurchaseOrder.item_name.ilike(term),
                OpenPurchaseOrder.party_name.ilike(term),
            )
        )

    results = query.all()
    final_csv_rows = []

    # --- START OF FOR LOOP (Pay close attention to indentation here) ---
    for po, inv_count, all_grn_approved, all_pb_approved in results:
        # Determine internal boolean statuses
        has_invoice = (inv_count or 0) > 0
        is_grn_done = has_invoice and (all_grn_approved is True)
        is_pb_done = has_invoice and (all_pb_approved is True)

        # Mapping for display Γ£à/Γ¥î used in status check
        status_map = {
            "Invoice_status": "Γ£à" if has_invoice else "Γ¥î",
            "Grn_status": "Γ£à" if is_grn_done else "Γ¥î",
            "Purchase_booking_status": "Γ£à" if is_pb_done else "Γ¥î",
        }

        # 5. DEPENDENT FILTER LOGIC (Step-by-step logic)
        if f_col and f_val:
            if f_col == "Invoice_status":
                if status_map["Invoice_status"] != f_val:
                    continue

            elif f_col == "Grn_status":
                if f_val == "Γ¥î":
                    # Actionable Pending GRN: Invoice must be DONE, but GRN is MISSING
                    if not (has_invoice and not is_grn_done):
                        continue
                elif status_map["Grn_status"] != f_val:
                    continue

            elif f_col == "Purchase_booking_status":
                if f_val == "Γ¥î":
                    # Actionable Pending PB: Invoice & GRN must be DONE, but PB is MISSING
                    if not (has_invoice and is_grn_done and not is_pb_done):
                        continue
                elif status_map["Purchase_booking_status"] != f_val:
                    continue

        # 6. Formatting Overdue string
        cleaned_overdue = ""
        if po.overdue:
            cleaned_overdue = (
                po.overdue.replace("(", "")
                .replace(")", "")
                .replace(" days", "")
                .strip()
            )

        # 7. Prepare Row Data
        final_csv_rows.append(
            {
                "Date": po.date.strftime("%Y-%m-%d") if po.date else "",
                "PO Number": po.order_number,
                "Party Name": po.party_name,
                "Item Name": po.item_name,
                "Ordered Qty": po.ordered_quantity,
                "Balance Qty": po.balance_quantity,
                "Due Date": po.due_on.strftime("%Y-%m-%d") if po.due_on else "",
                "Days Overdue": cleaned_overdue,
                "Invoice Received": "YES" if has_invoice else "NO",
                "GRN Approved": "YES" if is_grn_done else "NO",
                "PB Status": "YES" if is_pb_done else "NO",
            }
        )
    # --- END OF FOR LOOP ---

    # 8. Build Response
    output = io.StringIO()
    fieldnames = [
        "Date",
        "PO Number",
        "Party Name",
        "Item Name",
        "Ordered Qty",
        "Balance Qty",
        "Due Date",
        "Days Overdue",
        "Invoice Received",
        "GRN Approved",
        "PB Status",
    ]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(final_csv_rows)

    output.seek(0)
    filename = f"overdue_pos_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
    return Response(
        output,
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
