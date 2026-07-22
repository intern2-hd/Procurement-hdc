from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.open_purchase_order import (
    OpenPurchaseOrder,
    PurchaseOrderRemarks,
)
from core.models.procurement.mr import MR
from core.models.app_settings import AppSettings
from sqlalchemy import text, tuple_, func
from .schemas import OpenPurchaseOrderSchema, PurchaseOrderRemarksCreateSchema
import pandas as pd
import tempfile
from core.apis.procurement.schemas import (
    purchase_order_remark_schema,
    purchase_order_remarks_schema,
)

import tracemalloc
import psutil
import os
import gc
import re

from sqlalchemy import or_

from collections import defaultdict


from datetime import datetime
from flask import jsonify
import pytz


open_purchase_order_resources = Blueprint("open_purchase_order_resources", __name__)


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


def format_date(value):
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


@open_purchase_order_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def bulk_upload(user_id, user_role):
    "Memory Optimized bulk upload of Open Purchase Orders"

    log_memory_usage("Strting file uploading")
    files = request.files
    if not files:
        return APIResponse.respond({"message": "Error uploading file"}, 400)

    file = files["file"]
    fileName = file.filename.lower()

    # save uploaded file temporarily

    temp_file_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".tmp") as tmp:
            file.save(tmp.name)
            temp_file_path = tmp.name

        header_validation = validate_fileheaders(temp_file_path, fileName)
        if header_validation is not None:
            return header_validation

        # process the file chunk file
        result = process_file_chunk(temp_file_path, fileName)
        if result.status_code == 200:
            _save_last_upload_time()
        return result
    except Exception as e:

        return APIResponse.respond({"message": str(e)}, 500)

    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()


def validate_fileheaders(temp_file_path, fileName):

    try:
        if fileName.endswith(".xlsx"):
            # Read only first 10 rows for header validation
            df_header = pd.read_excel(temp_file_path, header=None, nrows=10, skiprows=7)
        elif fileName.endswith(".csv"):
            df_header = pd.read_csv(temp_file_path, header=None, nrows=10, skiprows=7)
        else:
            return APIResponse.respond({"message": "Unsupported file format"}, 400)

        if df_header.empty:
            return APIResponse.respond({"message": "Uploaded file is empty."}, 400)

        HEADER_MAP = {
            "order": "order number",
            "order no": "order number",
            "name of item": "item name",
            "party's name": "party name",
            "ordered": "ordered quantity",
            "balance": "balance quantity",
            "amount": "value",
            "Due on": "due on",
            "due_on": "due on",
        }

        def normalize_header(header):

            header = str(header).strip().lower()
            header = re.sub(r"[\s_]+", " ", header)  # normalize spaces
            return HEADER_MAP.get(header, header)  # map synonyms

        header_row_series = df_header.iloc[0].astype(str).map(normalize_header).tolist()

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
            return APIResponse.respond(
                {
                    "message": f"Wrong File Structure: Expected {len(expected_headers)} columns, found {len(header_row_series)}."
                },
                422,
            )

        # Compare headers flexibly
        mismatched_headers = []
        for idx, expected in enumerate(expected_headers):
            actual = header_row_series[idx]
            if actual != expected:
                mismatched_headers.append(
                    f"Column {idx+1}: Expected '{expected}', Found '{actual}'"
                )

        if mismatched_headers:
            return APIResponse.respond(
                {
                    "message": "Wrong File Structure: Header mismatch. Details: "
                    + "; ".join(mismatched_headers)
                },
                422,
            )

        # ✅ All good
        del df_header, header_row_series
        gc.collect()
        return None

    except Exception as e:
        return APIResponse.respond({"message": f"Header validation failed: {e}"}, 400)


def process_file_chunk(temp_file_path, fileName):
    chunk_size = 200
    batch_size = 200
    imported_count = 0

    EXPECTED_COLUMNS = [
        "date", "order number", "party name", "item name",
        "ordered quantity", "balance quantity", "rate", "value", "due_on", "overdue",
    ]

    try:
        if fileName.endswith(".xlsx"):
            return process_excel_in_chunks(temp_file_path, chunk_size, batch_size)

        elif fileName.endswith(".csv"):
            # Single-pass: collect all valid file_keys AND process inserts/updates per chunk.
            # Closing of missing DB records is done once at the end via a single bulk UPDATE.
            # This fixes the per-batch close bug where items in later chunks were wrongly closed.
            file_keys = set()

            for chunk_num, chunk in enumerate(
                pd.read_csv(
                    temp_file_path,
                    header=None,
                    skiprows=10,
                    chunksize=chunk_size,
                    low_memory=True,
                )
            ):
                if chunk.empty:
                    continue

                # Assign column names
                chunk = chunk.iloc[:, : len(EXPECTED_COLUMNS)]
                chunk.columns = EXPECTED_COLUMNS

                # Filter invalid rows early — before any loops or DB calls
                chunk = chunk[chunk["order number"].notna() & chunk["item name"].notna()]
                chunk = chunk[
                    pd.to_numeric(chunk["value"], errors="coerce").fillna(0) > 0
                ]

                if chunk.empty:
                    continue

                # Collect normalized composite keys for global close logic
                order_col = chunk["order number"].astype(str).str.strip().str.upper()
                item_col = chunk["item name"].astype(str).str.strip().str.upper()
                file_keys.update(zip(order_col, item_col))

                print(f"Processing chunk {chunk_num + 1}")
                imported_count += process_chunk(chunk, batch_size)

                gc.collect()
                log_memory_usage(
                    f"After chunk {chunk_num + 1}, imported {imported_count}"
                )

            # Global close — composite key lookup, then single bulk UPDATE via tuple_
            db_open = (
                db.session.query(
                    OpenPurchaseOrder.order_number,
                    OpenPurchaseOrder.item_name,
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
            ]

            if keys_to_close:
                db.session.query(OpenPurchaseOrder).filter(
                    tuple_(
                        OpenPurchaseOrder.order_number,
                        OpenPurchaseOrder.item_name,
                    ).in_(keys_to_close)
                ).update({"is_open": False}, synchronize_session=False)
                db.session.commit()
                print(f"Closed {len(keys_to_close)} records not present in uploaded file.")

        return APIResponse.respond(
            {
                "message": f"Successfully imported {imported_count} Open Purchase Orders."
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def process_chunk(chunk, batch_size):
    """Process a single chunk of data — handles inserts and updates only.
    Closing of missing records is handled by the calling orchestrator function
    (process_file_chunk, process_excel_in_chunks, or process_data_from_dataframe).

    Logic:
        1. If composite PK (order_number + item_name) exists in DB → Update row
        2. If composite PK not in DB → Insert new row
    """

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

    # Filter invalid rows early — before any DB interaction or Python loops
    # 1. Drop rows with missing composite key fields
    chunk = chunk[chunk["order number"].notna() & chunk["item name"].notna()]
    # 2. Drop rows where value is negative or zero (corrupted / unwanted data)
    chunk = chunk[pd.to_numeric(chunk["value"], errors="coerce").fillna(0) > 0]

    if chunk.empty:
        return processed_count

    # Normalize composite key columns vectorially — once per chunk, not per row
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

            # Fetch only is_open=True records for this batch's order numbers.
            # Using pre-normalized Python strings with plain .in_() preserves the DB index
            # (func.upper/func.trim wrapping disables index scans).
            existing_records = (
                db.session.query(OpenPurchaseOrder)
                .filter(
                    OpenPurchaseOrder.is_open == True,
                    OpenPurchaseOrder.order_number.in_(order_numbers_in_batch),
                )
                .all()
            )

            db_keys = {
                (rec.order_number.strip().upper(), rec.item_name.strip().upper()): rec
                for rec in existing_records
            }

            rows_to_insert, rows_to_update = [], []

            # Use to_dict("records") instead of iterrows() — significantly faster
            for row in batch.to_dict("records"):
                key = (row["__order__"], row["__item__"])

                if key in db_keys:
                    # Update existing record
                    record = db_keys[key]
                    record.date = (
                        pd.to_datetime(row["date"], errors="coerce") or record.date
                    )
                    record.party_name = row["party name"] or record.party_name
                    record.ordered_quantity = (
                        format_quantity(row["ordered quantity"]) or record.ordered_quantity
                    )
                    record.balance_quantity = (
                        format_quantity(row["balance quantity"]) or record.balance_quantity
                    )
                    record.rate = format_value(row["rate"]) or record.rate
                    record.value = format_value(row["value"]) or record.value
                    record.due_on = (
                        pd.to_datetime(row["due_on"], errors="coerce") or record.due_on
                    )
                    record.overdue = (
                        str(row["overdue"]) if pd.notna(row["overdue"]) else record.overdue
                    )
                    record.is_open = True
                    rows_to_update.append(record)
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
                        overdue=str(row["overdue"]) if pd.notna(row["overdue"]) else None,
                        is_open=True,
                    )
                    rows_to_insert.append(opo)

                processed_count += 1

            # Persist all changes in a single commit per batch
            if rows_to_insert:
                db.session.bulk_save_objects(rows_to_insert)
            if rows_to_update:
                db.session.add_all(rows_to_update)

            db.session.commit()
            db.session.expunge_all()

            print(
                f"Batch {start_idx}-{end_idx}: inserted={len(rows_to_insert)}, updated={len(rows_to_update)}"
            )

        except Exception as e:
            db.session.rollback()
            print(f"Error processing batch {start_idx}-{end_idx}: {e}")
            raise

    return processed_count


def process_excel_in_chunks(temp_file_path, chunk_size, batch_size):
    imported_count = 0
    df_iter = pd.read_excel(temp_file_path, header=None, skiprows=10)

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
    df_iter = df_iter.iloc[:, : len(columns)]
    df_iter.columns = columns

    # Filter invalid rows early — drop negatives/zeros and missing keys
    df_iter = df_iter[df_iter["order number"].notna() & df_iter["item name"].notna()]
    df_iter = df_iter[
        pd.to_numeric(df_iter["value"], errors="coerce").fillna(0) > 0
    ]

    if df_iter.empty:
        return APIResponse.respond(
            {"message": "No valid Open Purchase Orders found in the uploaded file."},
            200,
        )

    # Collect all keys from Excel — vectorized, no iterrows()
    order_col = df_iter["order number"].astype(str).str.strip().str.upper()
    item_col = df_iter["item name"].astype(str).str.strip().str.upper()
    file_keys = set(zip(order_col, item_col))

    # Fetch only is_open=True records — minimal columns to save memory
    db_records = (
        db.session.query(
            OpenPurchaseOrder.order_number,
            OpenPurchaseOrder.item_name,
        )
        .filter(OpenPurchaseOrder.is_open == True)
        .all()
    )

    # Process file in chunks (insert + update only; close handled below)
    for start in range(0, len(df_iter), chunk_size):
        chunk = df_iter.iloc[start : start + chunk_size]
        if chunk.empty:
            continue
        imported_count += process_chunk(chunk, batch_size)

    # After all chunks — single bulk UPDATE to close missing records
    keys_to_close = [
        (rec.order_number, rec.item_name)
        for rec in db_records
        if (
            rec.order_number.strip().upper(),
            rec.item_name.strip().upper(),
        )
        not in file_keys
    ]

    if keys_to_close:
        db.session.query(OpenPurchaseOrder).filter(
            tuple_(
                OpenPurchaseOrder.order_number,
                OpenPurchaseOrder.item_name,
            ).in_(keys_to_close)
        ).update({"is_open": False}, synchronize_session=False)
        db.session.commit()
        print(f"Closed {len(keys_to_close)} records not present in uploaded file.")

    return APIResponse.respond(
        {"message": f"Successfully imported {imported_count} Open Purchase Orders."},
        200,
    )


def process_data_from_dataframe(df, chunk_size=200, batch_size=200):
    """
    Orchestrates the full sync logic (insert, update, close) from an in-memory DataFrame.
    This mimics the logic of process_excel_in_chunks for a direct data feed.
    """
    if df.empty:
        closed_count = (
            db.session.query(OpenPurchaseOrder)
            .filter(OpenPurchaseOrder.is_open == True)
            .update({"is_open": False}, synchronize_session=False)
        )
        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"No open POs found in source. {closed_count} existing open orders have been marked as closed."
            },
            200,
        )

    # Filter invalid rows early before any processing
    df = df[df["order number"].notna() & df["item name"].notna()]
    df = df[pd.to_numeric(df["value"], errors="coerce").fillna(0) > 0]

    imported_count = 0

    # Collect all keys from the Tally DataFrame — vectorized, no iterrows()
    order_col = df["order number"].astype(str).str.strip().str.upper()
    item_col = df["item name"].astype(str).str.strip().str.upper()
    tally_keys = set(zip(order_col, item_col))

    # Fetch only is_open=True records — minimal columns to save memory
    db_records = (
        db.session.query(
            OpenPurchaseOrder.order_number,
            OpenPurchaseOrder.item_name,
        )
        .filter(OpenPurchaseOrder.is_open == True)
        .all()
    )

    # Process the DataFrame in chunks to handle inserts and updates
    for start in range(0, len(df), chunk_size):
        chunk = df.iloc[start : start + chunk_size]
        if chunk.empty:
            continue
        imported_count += process_chunk(chunk, batch_size)

    # After all chunks — single bulk UPDATE to close records missing from Tally data
    keys_to_close = [
        (rec.order_number, rec.item_name)
        for rec in db_records
        if (
            rec.order_number.strip().upper(),
            rec.item_name.strip().upper(),
        )
        not in tally_keys
    ]

    if keys_to_close:
        db.session.query(OpenPurchaseOrder).filter(
            tuple_(
                OpenPurchaseOrder.order_number,
                OpenPurchaseOrder.item_name,
            ).in_(keys_to_close)
        ).update({"is_open": False}, synchronize_session=False)
        db.session.commit()
        print(f"Closed {len(keys_to_close)} records not present in Tally sync.")

    return APIResponse.respond(
        {
            "message": f"Successfully processed {imported_count} Open Purchase Orders from Tally. Closed {len(keys_to_close)} missing orders."
        },
        200,
    )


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


# Add this new function to your open_purchase_order.py file


@open_purchase_order_resources.route(
    "/from_tally", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def get_open_pos_from_tally(user_id, user_role):
    """
    This API's ONLY job is to query the raw Tally data and return a
    JSON list of all currently open purchase orders.
    """

    # This is the SQL query from Step 1.
    sql_query = """
        -- This query fetches all open POs from the raw Tally tables, with one row per item.
        WITH
        PO_Inventory AS (
            -- Get the true ordered quantity, rate, and value from trn_inventory.
            SELECT
            guid, item, SUM(ABS(quantity)) AS ordered_quantity, AVG(rate) AS rate, SUM(ABS(amount)) AS value
            FROM trn_inventory
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase Order')
            GROUP BY guid, item
        ),
        PO_Batch_Details AS (
            -- Get the Order Number, due date, and pre-closure details from trn_batch.
            -- The GROUP BY ensures one row per item, as you requested.
            SELECT
            guid, item, order_number, MAX(order_preclosure_date) AS preclosure_date, MAX(order_duedate) AS due_on
            FROM trn_batch
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase Order')
            GROUP BY guid, item, order_number
        ),
        GoodsReceipts AS (
            -- Get the total received quantity against each order.
            SELECT
            order_number, item, SUM(ABS(quantity)) AS received_quantity
            FROM trn_batch
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase' OR voucher_type = 'Receipt Note') AND order_number IS NOT NULL AND order_number != ''
            GROUP BY order_number, item
        ),
        All_POs_With_Status AS (
            -- Join all the pre-calculated results to build the PO data with a status
            SELECT
            v.date, pob.order_number, v.party_name, poi.item, poi.ordered_quantity,
            (poi.ordered_quantity - COALESCE(gr.received_quantity, 0)) AS balance_quantity,
            poi.rate, poi.value, pob.due_on,
            CASE
                WHEN pob.due_on < CURRENT_DATE THEN (CURRENT_DATE - pob.due_on) || ' days' ELSE NULL
            END AS overdue,
            CASE
                WHEN pob.preclosure_date IS NOT NULL THEN false
                WHEN (poi.ordered_quantity - COALESCE(gr.received_quantity, 0)) <= 0 THEN false
                ELSE true
            END AS is_open
            FROM trn_voucher v
            JOIN PO_Inventory poi ON v.guid = poi.guid
            JOIN PO_Batch_Details pob ON poi.guid = pob.guid AND poi.item = pob.item
            LEFT JOIN GoodsReceipts gr ON pob.order_number = gr.order_number AND poi.item = gr.item
            WHERE v.voucher_type = 'Purchase Order'
        )
        -- Final SELECT to exactly match the format and order your Python code expects
        SELECT
        "date",
        "order_number" AS "order number",
        "party_name" AS "party name",
        "item" AS "item name",
        "ordered_quantity"::integer AS "ordered quantity",
        "balance_quantity"::integer AS "balance quantity",
        "rate",
        "value",
        "due_on" AS "due_on",
        "overdue"
        FROM All_POs_With_Status
        WHERE is_open = true;
    """

    try:
        # Execute the query
        result = db.session.execute(text(sql_query))

        # Convert the query result into a list of dictionaries (which becomes JSON)
        # The .keys() method gets the correct column names like "order number"
        column_names = result.keys()
        open_pos_data = [dict(zip(column_names, row)) for row in result.fetchall()]

        # Return the data as a JSON response
        return APIResponse.respond(open_pos_data, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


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


# Add this new function to your open_purchase_order.py file


@open_purchase_order_resources.route(
    "/process_tally_data", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def process_tally_data(user_id, user_role):
    """
    Receives a JSON list of open POs and processes it using the existing
    file upload logic to insert, update, and close records.
    """
    po_data = request.get_json()

    # The case of a completely empty list from Tally is now handled inside process_data_from_dataframe
    if po_data is None:
        return APIResponse.respond({"message": "Invalid data received"}, 400)

    try:
        # Convert the incoming JSON data directly into a Pandas DataFrame
        df = pd.DataFrame(po_data)

        # Call our new, robust orchestrator function instead of process_chunk directly
        return process_data_from_dataframe(df)

    except Exception as e:
        db.session.rollback()
        # Log the full error for easier debugging
        print(f"An error occurred during Tally data processing: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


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


from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.open_purchase_order import (
    OpenPurchaseOrder,
    PurchaseOrderRemarks,
)
from core.models.procurement.mr import MR
from core.models.app_settings import AppSettings
from sqlalchemy import text, tuple_, func
from .schemas import OpenPurchaseOrderSchema, PurchaseOrderRemarksCreateSchema
import pandas as pd
import tempfile
from core.apis.procurement.schemas import (
    purchase_order_remark_schema,
    purchase_order_remarks_schema,
)

import tracemalloc
import psutil
import os
import gc
import re

from sqlalchemy import or_

from collections import defaultdict


from datetime import datetime
from flask import jsonify
import pytz


open_purchase_order_resources = Blueprint("open_purchase_order_resources", __name__)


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


def format_date(value):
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


@open_purchase_order_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def bulk_upload(user_id, user_role):
    "Memory Optimized bulk upload of Open Purchase Orders"

    log_memory_usage("Strting file uploading")
    files = request.files
    if not files:
        return APIResponse.respond({"message": "Error uploading file"}, 400)

    file = files["file"]
    fileName = file.filename.lower()

    # save uploaded file temporarily

    temp_file_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".tmp") as tmp:
            file.save(tmp.name)
            temp_file_path = tmp.name

        header_validation = validate_fileheaders(temp_file_path, fileName)
        if header_validation is not None:
            return header_validation

        # process the file chunk file
        result = process_file_chunk(temp_file_path, fileName)
        if result.status_code == 200:
            _save_last_upload_time()
        return result
    except Exception as e:

        return APIResponse.respond({"message": str(e)}, 500)

    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()


def validate_fileheaders(temp_file_path, fileName):

    try:
        if fileName.endswith(".xlsx"):
            # Read only first 10 rows for header validation
            df_header = pd.read_excel(temp_file_path, header=None, nrows=10, skiprows=7)
        elif fileName.endswith(".csv"):
            df_header = pd.read_csv(temp_file_path, header=None, nrows=10, skiprows=7)
        else:
            return APIResponse.respond({"message": "Unsupported file format"}, 400)

        if df_header.empty:
            return APIResponse.respond({"message": "Uploaded file is empty."}, 400)

        HEADER_MAP = {
            "order": "order number",
            "order no": "order number",
            "name of item": "item name",
            "party's name": "party name",
            "ordered": "ordered quantity",
            "balance": "balance quantity",
            "amount": "value",
            "Due on": "due on",
            "due_on": "due on",
        }

        def normalize_header(header):

            header = str(header).strip().lower()
            header = re.sub(r"[\s_]+", " ", header)  # normalize spaces
            return HEADER_MAP.get(header, header)  # map synonyms

        header_row_series = df_header.iloc[0].astype(str).map(normalize_header).tolist()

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
            return APIResponse.respond(
                {
                    "message": f"Wrong File Structure: Expected {len(expected_headers)} columns, found {len(header_row_series)}."
                },
                422,
            )

        # Compare headers flexibly
        mismatched_headers = []
        for idx, expected in enumerate(expected_headers):
            actual = header_row_series[idx]
            if actual != expected:
                mismatched_headers.append(
                    f"Column {idx+1}: Expected '{expected}', Found '{actual}'"
                )

        if mismatched_headers:
            return APIResponse.respond(
                {
                    "message": "Wrong File Structure: Header mismatch. Details: "
                    + "; ".join(mismatched_headers)
                },
                422,
            )

        # ✅ All good
        del df_header, header_row_series
        gc.collect()
        return None

    except Exception as e:
        return APIResponse.respond({"message": f"Header validation failed: {e}"}, 400)


def process_file_chunk(temp_file_path, fileName):
    chunk_size = 200
    batch_size = 200
    imported_count = 0

    try:
        # Use chunksize parameter to read file in chunks
        if fileName.endswith(".xlsx"):
            # For Excel files, we need to read in chunks manually
            return process_excel_in_chunks(temp_file_path, chunk_size, batch_size)
        elif fileName.endswith(".csv"):
            # CSV files support native chunking
            chunk_iterator = pd.read_csv(
                temp_file_path,
                header=None,
                skiprows=10,  # Skip header rows + first data row
                chunksize=chunk_size,
                low_memory=True,
            )

        for chunk_num, chunk in enumerate(chunk_iterator):
            if chunk.empty:
                continue

            print("processing chunk file", chunk_num + 1)
            imported_count += process_chunk(chunk, batch_size)

            del_chunk = chunk
            gc.collect()
            log_memory_usage(
                f"After processing chunk {chunk_num + 1}, and Impoted item {imported_count}"
            )

        return APIResponse.respond(
            {
                "message": f"Successfully imported {imported_count} Open Purchase Orders."
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def process_chunk(chunk, batch_size):
    """Process a single chunk of data and insert into the database and add logic

          1. If composite PK (order_number + item_name) exists in file AND in DB → Update row

    Means: if the same order_number and item_name already exist, update fields like balance_quantity, rate, value, etc.

    If composite PK not in DB → Insert row

    New order → add it.

    If composite PK exists in DB but not in the file → Mark record as closed (is_open = False)

    The file is treated as the current truth. If something is missing, that order has been closed or fulfilled.
    """

    processed_count = 0

    # Normalize headers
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

    # Check if the incoming DataFrame has string-based column names (like from the Tally Sync).
    # The `all()` check is important for DataFrames that might have mixed types.
    is_named_chunk = all(isinstance(c, str) for c in chunk.columns)

    if is_named_chunk:
        # LOGIC FOR TALLY SYNC (and other named sources)
        # This is the robust, name-based approach.

        # Ensure all expected columns exist, fill missing ones with None.
        for col in expected_columns:
            if col not in chunk.columns:
                chunk[col] = None
        # Select and reorder the chunk to match our expected structure.
        chunk = chunk[expected_columns]
    else:
        # LOGIC FOR MANUAL UPLOAD (with positional columns 0, 1, 2...)
        # This is the original, position-based approach.

        chunk = chunk.iloc[:, : len(expected_columns)]
        chunk.columns = expected_columns

    for start_idx in range(0, len(chunk), batch_size):
        end_idx = min(start_idx + batch_size, len(chunk))
        batch = chunk.iloc[start_idx:end_idx].copy()  # Use .copy() for safety

        # ⭐️ ADD THIS DEDUPLICATION STEP ⭐️

        # 1. Prepare key columns for deduplication
        batch["__key__"] = (
            batch["order number"].astype(str).str.strip().str.upper()
            + "||"
            + batch["item name"].astype(str).str.strip().str.upper()
        )

        # 2. Drop duplicates, keeping the last occurrence (most recent in the file)
        batch = batch.drop_duplicates(subset=["__key__"], keep="last").drop(
            columns=["__key__"]
        )

        # 3. Check for empty batch after deduplication
        if batch.empty:
            continue

        try:
            # 🔹 Collect batch keys
            batch_keys = set(
                (
                    str(row["order number"]).strip().upper(),
                    str(row["item name"]).strip().upper(),
                )
                for _, row in batch.iterrows()
                if pd.notna(row["order number"]) and pd.notna(row["item name"])
            )

            order_numbers_in_batch = {key[0] for key in batch_keys}

            # 🔹 Fetch ALL DB records for these order_numbers
            existing_records = (
                db.session.query(OpenPurchaseOrder)
                .filter(
                    func.upper(func.trim(OpenPurchaseOrder.order_number)).in_(
                        order_numbers_in_batch
                    )
                )
                .all()
            )

            db_keys = {
                (rec.order_number.strip().upper(), rec.item_name.strip().upper()): rec
                for rec in existing_records
            }

            rows_to_insert, rows_to_update, rows_to_close = [], [], []

            for _, row in batch.iterrows():
                if pd.isna(row["order number"]) or pd.isna(row["item name"]):
                    continue

                key = (
                    str(row["order number"]).strip().upper(),
                    str(row["item name"]).strip().upper(),
                )

                if key in db_keys:
                    # ✅ Update existing
                    print(f"🔄 Updating existing: {key}")
                    record = db_keys[key]

                    record.date = (
                        pd.to_datetime(row["date"], errors="coerce") or record.date
                    )
                    record.party_name = row["party name"] or record.party_name
                    record.ordered_quantity = (
                        format_quantity(row["ordered quantity"])
                        or record.ordered_quantity
                    )
                    record.balance_quantity = (
                        format_quantity(row["balance quantity"])
                        or record.balance_quantity
                    )
                    record.rate = format_value(row["rate"]) or record.rate
                    record.value = format_value(row["value"]) or record.value
                    record.due_on = (
                        pd.to_datetime(row["due_on"], errors="coerce") or record.due_on
                    )
                    record.overdue = (
                        str(row["overdue"])
                        if pd.notna(row["overdue"])
                        else record.overdue
                    )
                    record.is_open = True
                    rows_to_update.append(record)
                else:
                    # ✅ Insert new
                    print(f"➕ Inserting new: {key}")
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

            # 🔹 Find missing records for these orders → close them
            missing_keys = set(db_keys.keys()) - batch_keys
            for key in missing_keys:
                print(f"❌ Closing missing record: {key}")
                record = db_keys[key]
                record.is_open = False
                rows_to_close.append(record)

            # 🔹 Save all changes
            if rows_to_insert:
                db.session.bulk_save_objects(rows_to_insert)
            if rows_to_update or rows_to_close:
                db.session.add_all(rows_to_update + rows_to_close)

            db.session.commit()
            db.session.expunge_all()

            print(
                f"Batch {start_idx}-{end_idx}: inserted={len(rows_to_insert)}, updated={len(rows_to_update)}, closed={len(rows_to_close)}"
            )

        except Exception as e:
            db.session.rollback()
            print(f"Error processing batch {start_idx}-{end_idx}: {e}")
            raise

    return processed_count


def process_excel_in_chunks(temp_file_path, chunk_size, batch_size):
    imported_count = 0
    df_iter = pd.read_excel(temp_file_path, header=None, skiprows=10)

    # 🔹 Normalize headers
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
    df_iter = df_iter.iloc[:, : len(columns)]

    df_iter.columns = columns

    # 🔹 Collect all keys from Excel (whole file)
    file_keys = set(
        (
            str(row["order number"]).strip().upper(),
            str(row["item name"]).strip().upper(),
        )
        for _, row in df_iter.iterrows()
        if pd.notna(row["order number"]) and pd.notna(row["item name"])
    )

    # 🔹 Fetch all open records in DB (not per chunk)

    db_records = (
        db.session.query(OpenPurchaseOrder)
        .filter(OpenPurchaseOrder.is_open == True)
        .all()
    )

    db_keys = {
        (rec.order_number.strip().upper(), rec.item_name.strip().upper()): rec
        for rec in db_records
    }

    # 🔹 Process file in chunks (insert + update)
    for start in range(0, len(df_iter), chunk_size):
        chunk = df_iter.iloc[start : start + chunk_size]
        if chunk.empty:
            continue

        imported_count += process_chunk(chunk, batch_size)

    # 🔹 After processing all chunks → close missing records
    missing_keys = set(db_keys.keys()) - file_keys
    for key in missing_keys:
        print(f"❌ Closing missing record (not in file): {key}")
        record = db_keys[key]
        record.is_open = False
        db.session.add(record)

    db.session.commit()

    return APIResponse.respond(
        {"message": f"Successfully imported {imported_count} Open Purchase Orders."},
        200,
    )

    return APIResponse.respond(
        {"message": f"Successfully imported {imported_count} Open Purchase Orders."},
        200,
    )


def process_data_from_dataframe(df, chunk_size=200, batch_size=200):
    """
    Orchestrates the full sync logic (insert, update, close) from an in-memory DataFrame.
    This mimics the logic of process_excel_in_chunks for a direct data feed.
    """
    if df.empty:
        # If the dataframe is empty, close all currently open POs.
        closed_count = (
            db.session.query(OpenPurchaseOrder)
            .filter(OpenPurchaseOrder.is_open == True)
            .update({"is_open": False}, synchronize_session=False)
        )
        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"No open POs found in source. {closed_count} existing open orders have been marked as closed."
            },
            200,
        )

    imported_count = 0

    # 🔹 Collect all keys from the Tally DataFrame (the "source of truth")
    tally_keys = set(
        (
            str(row["order number"]).strip().upper(),
            str(row["item name"]).strip().upper(),
        )
        for _, row in df.iterrows()
        if pd.notna(row["order number"]) and pd.notna(row["item name"])
    )

    # 🔹 Fetch all currently open records in our DB
    db_records = (
        db.session.query(OpenPurchaseOrder)
        .filter(OpenPurchaseOrder.is_open == True)
        .all()
    )
    db_keys = {
        (rec.order_number.strip().upper(), rec.item_name.strip().upper()): rec
        for rec in db_records
    }

    # 🔹 Process the DataFrame in chunks to handle inserts and updates
    for start in range(0, len(df), chunk_size):
        chunk = df.iloc[start : start + chunk_size]
        if chunk.empty:
            continue

        # We call process_chunk, but note that its internal "close" logic will be incomplete.
        # That is fine, because we handle the definitive close logic below.
        imported_count += process_chunk(chunk, batch_size)

    # 🔹 After processing all chunks, definitively close any records that are in our DB but were NOT in the Tally data
    missing_keys = set(db_keys.keys()) - tally_keys
    rows_to_close = []
    for key in missing_keys:
        print(f"❌ Closing missing record (not in Tally sync): {key}")
        record = db_keys[key]
        record.is_open = False
        rows_to_close.append(record)

    if rows_to_close:
        db.session.add_all(rows_to_close)
        db.session.commit()

    return APIResponse.respond(
        {
            "message": f"Successfully processed {imported_count} Open Purchase Orders from Tally. Closed {len(rows_to_close)} missing orders."
        },
        200,
    )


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


# Add this new function to your open_purchase_order.py file


@open_purchase_order_resources.route(
    "/from_tally", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def get_open_pos_from_tally(user_id, user_role):
    """
    This API's ONLY job is to query the raw Tally data and return a
    JSON list of all currently open purchase orders.
    """

    # This is the SQL query from Step 1.
    sql_query = """
        -- This query fetches all open POs from the raw Tally tables, with one row per item.
        WITH
        PO_Inventory AS (
            -- Get the true ordered quantity, rate, and value from trn_inventory.
            SELECT
            guid, item, SUM(ABS(quantity)) AS ordered_quantity, AVG(rate) AS rate, SUM(ABS(amount)) AS value
            FROM trn_inventory
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase Order')
            GROUP BY guid, item
        ),
        PO_Batch_Details AS (
            -- Get the Order Number, due date, and pre-closure details from trn_batch.
            -- The GROUP BY ensures one row per item, as you requested.
            SELECT
            guid, item, order_number, MAX(order_preclosure_date) AS preclosure_date, MAX(order_duedate) AS due_on
            FROM trn_batch
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase Order')
            GROUP BY guid, item, order_number
        ),
        GoodsReceipts AS (
            -- Get the total received quantity against each order.
            SELECT
            order_number, item, SUM(ABS(quantity)) AS received_quantity
            FROM trn_batch
            WHERE guid IN (SELECT guid FROM trn_voucher WHERE voucher_type = 'Purchase' OR voucher_type = 'Receipt Note') AND order_number IS NOT NULL AND order_number != ''
            GROUP BY order_number, item
        ),
        All_POs_With_Status AS (
            -- Join all the pre-calculated results to build the PO data with a status
            SELECT
            v.date, pob.order_number, v.party_name, poi.item, poi.ordered_quantity,
            (poi.ordered_quantity - COALESCE(gr.received_quantity, 0)) AS balance_quantity,
            poi.rate, poi.value, pob.due_on,
            CASE
                WHEN pob.due_on < CURRENT_DATE THEN (CURRENT_DATE - pob.due_on) || ' days' ELSE NULL
            END AS overdue,
            CASE
                WHEN pob.preclosure_date IS NOT NULL THEN false
                WHEN (poi.ordered_quantity - COALESCE(gr.received_quantity, 0)) <= 0 THEN false
                ELSE true
            END AS is_open
            FROM trn_voucher v
            JOIN PO_Inventory poi ON v.guid = poi.guid
            JOIN PO_Batch_Details pob ON poi.guid = pob.guid AND poi.item = pob.item
            LEFT JOIN GoodsReceipts gr ON pob.order_number = gr.order_number AND poi.item = gr.item
            WHERE v.voucher_type = 'Purchase Order'
        )
        -- Final SELECT to exactly match the format and order your Python code expects
        SELECT
        "date",
        "order_number" AS "order number",
        "party_name" AS "party name",
        "item" AS "item name",
        "ordered_quantity"::integer AS "ordered quantity",
        "balance_quantity"::integer AS "balance quantity",
        "rate",
        "value",
        "due_on" AS "due_on",
        "overdue"
        FROM All_POs_With_Status
        WHERE is_open = true;
    """

    try:
        # Execute the query
        result = db.session.execute(text(sql_query))

        # Convert the query result into a list of dictionaries (which becomes JSON)
        # The .keys() method gets the correct column names like "order number"
        column_names = result.keys()
        open_pos_data = [dict(zip(column_names, row)) for row in result.fetchall()]

        # Return the data as a JSON response
        return APIResponse.respond(open_pos_data, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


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


# Add this new function to your open_purchase_order.py file


@open_purchase_order_resources.route(
    "/process_tally_data", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def process_tally_data(user_id, user_role):
    """
    Receives a JSON list of open POs and processes it using the existing
    file upload logic to insert, update, and close records.
    """
    po_data = request.get_json()

    # The case of a completely empty list from Tally is now handled inside process_data_from_dataframe
    if po_data is None:
        return APIResponse.respond({"message": "Invalid data received"}, 400)

    try:
        # Convert the incoming JSON data directly into a Pandas DataFrame
        df = pd.DataFrame(po_data)

        # Call our new, robust orchestrator function instead of process_chunk directly
        return process_data_from_dataframe(df)

    except Exception as e:
        db.session.rollback()
        # Log the full error for easier debugging
        print(f"An error occurred during Tally data processing: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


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
            OpenPurchaseOrder.overdue.isnot(None),
            OpenPurchaseOrder.overdue != "",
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

        # Mapping for display ✅/❌ used in status check
        status_map = {
            "Invoice_status": "✅" if has_invoice else "❌",
            "Grn_status": "✅" if is_grn_done else "❌",
            "Purchase_booking_status": "✅" if is_pb_done else "❌",
        }

        # 5. DEPENDENT FILTER LOGIC (Step-by-step logic)
        if f_col and f_val:
            if f_col == "Invoice_status":
                if status_map["Invoice_status"] != f_val:
                    continue

            elif f_col == "Grn_status":
                if f_val == "❌":
                    # Actionable Pending GRN: Invoice must be DONE, but GRN is MISSING
                    if not (has_invoice and not is_grn_done):
                        continue
                elif status_map["Grn_status"] != f_val:
                    continue

            elif f_col == "Purchase_booking_status":
                if f_val == "❌":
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
