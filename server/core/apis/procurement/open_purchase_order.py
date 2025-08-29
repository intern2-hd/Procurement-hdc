from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.open_purchase_order import (
    OpenPurchaseOrder,
    PurchaseOrderRemarks,
)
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


@open_purchase_order_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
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
    chunk = chunk.iloc[:, : len(columns)]
    chunk.columns = columns

    for start_idx in range(0, len(chunk), batch_size):
        end_idx = min(start_idx + batch_size, len(chunk))
        batch = chunk.iloc[start_idx:end_idx]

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


@open_purchase_order_resources.route("All", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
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
@role_required([1, 2])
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
@role_required([1, 2])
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
@role_required([1, 2])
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


@open_purchase_order_resources.route("/remarks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def get_remarks(user, role):
    "Fetch remarks for a given open purchase order"
    order_number = request.args.get("order_number")
    item_name = request.args.get("item_name")

    if not order_number or not item_name:
        return APIResponse.respond({"message": "Missing required parameters"}, 400)

    remarks = PurchaseOrderRemarks.query.filter_by(
        order_number=order_number, item_name=item_name
    ).all()

    return APIResponse.respond(purchase_order_remarks_schema.dump(remarks), 200)
