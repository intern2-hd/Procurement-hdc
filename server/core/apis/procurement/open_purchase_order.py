from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.open_purchase_order import OpenPurchaseOrder, PurchaseOrderRemarks
from sqlalchemy import text,tuple_
from .schemas   import OpenPurchaseOrderSchema
import pandas as pd

import tracemalloc
import psutil
import os
import gc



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
    



@open_purchase_order_resources.route("/bulk",methods=["POST"],strict_slashes=False)
@check_jwt
@role_required([1,2])
def bulk_upload():
    "Memory Optimized bulk upload of Open Purchase Orders"

    log_memory_usage("Strting file uploading")
    files = request.files
    if not file:
        return APIResponse.respond({"message":"Error uploading file"},400 )

    
    file = files["file"]
    fileName = file.filename.lower()

    # save uploaded file temporarily

    temp_file = None
    try:
        with temp_file.NamedTemporyFile(delete=False, suffix=".tmp") as temp_file:
            file.save(temp_file.name)
            temp_file_path = temp_file.name

        header_validation = validate_fileheaders(temp_file_path,fileName)
        if header_validation is not None:
            return header_validation

        try:
            db.session.execute(text(f"TRUNCATE TABLE {OpenPurchaseOrder.__tablename__} RESTART IDENTITY;"))
            db.session.commit()
            print("Successfully deleted all Inventory data")
        except Exception as e:
            return HDCoError.server_error(rollback_db=True, error=e)    

        
        # process the file chunk file
        result = process_file_chunk(temp_file_path,fileName)
        return result
    except Exception as e:
        if temp_file and os.path.exists(temp_file_path):
            os.unlink(temp_file_path)
        gc.collect()
    





def validate_fileheaders(file_path, fileName):

    try:
        if fileName.endswith(".xlsx"):
            # Read only first 10 rows for header validation
            df_header = pd.read_excel(file_path, header=None, nrows=10, skiprows=7)
        elif fileName.endswith(".csv"):
            df_header = pd.read_csv(file_path, header=None, nrows=10, skiprows=7)
        else:
            return APIResponse.respond({"message": "Unsupported file format"}, 400)
        
        if df_header.empty:
            return APIResponse.respond({"message": "Uploaded file is empty."}, 400)

        header_row_series = (
            df_header.iloc[0]
            .astype(str)
            .str.strip()
            .str.lower()        # make lowercase
            .str.replace(r"\s+", " ", regex=True)  # normalize spaces
            .tolist()
        )

        # Define expected headers (normalized same way)
        expected_headers = [
            "order number", "item name", "date", "party name",
            "ordered quantity", "balance quantity", "rate",
            "discount", "value", "due on", "overdue"
        ]

        # Check header count
        if len(header_row_series) < len(expected_headers):
            return APIResponse.respond(
                {"message": f"Wrong File Structure: Expected {len(expected_headers)} columns, found {len(header_row_series)}."},
                422
            )

        # Compare headers flexibly
        mismatched_headers = []
        for idx, expected in enumerate(expected_headers):
            actual = header_row_series[idx]
            if actual != expected:
                mismatched_headers.append(f"Column {idx+1}: Expected '{expected}', Found '{actual}'")

        if mismatched_headers:
            return APIResponse.respond(
                {"message": "Wrong File Structure: Header mismatch. Details: " + "; ".join(mismatched_headers)},
                422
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
                low_memory=True
            )

        for chunk_num , chunk in enumerate(chunk_iterator):
            if chunk.empty:
                continue

            print("processing chunk file", chunk_num +1)
            imported_count += process_chunk(chunk, batch_size)


            del_chunk = chunk
            gc.collect()
            log_memory_usage(f"After processing chunk {chunk_num + 1}, and Impoted item {imported_count}")

        return APIResponse.respond({"message": f"Successfully imported {imported_count} Open Purchase Orders."}, 200) 

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)









def process_chunk(chunk, batch_size):
    """Process a single chunk of data and insert into the database and add logic
     
      1. If composite PK (order_number + item_name) exists in file AND in DB → Update row

Means: if the same order_number and item_name already exist, update fields like balance_quantity, rate, value, etc.

If composite PK not in DB → Insert row

New order → add it.

If composite PK exists in DB but not in the file → Mark record as closed (is_open = False)

The file is treated as the current truth. If something is missing, that order has been closed or fulfilled. """

    processed_count = 0
    try:
        # Define expected column names in same order as validate_fileheaders
        columns = [
            "order number", "item name", "date", "party name",
            "ordered quantity", "balance quantity", "rate",
            "discount", "value", "due on", "overdue"
        ]
        chunk.columns = columns

        # Extract composite keys from file
        file_keys = set(
            (str(row["order number"]).strip(), str(row["item name"]).strip())
            for _, row in chunk.iterrows()
            if pd.notna(row["order number"]) and pd.notna(row["item name"])
        )

        # Fetch existing keys from DB that overlap with file keys
        existing_records = (
            db.session.query(OpenPurchaseOrder)
            .filter(tuple_(OpenPurchaseOrder.order_number, OpenPurchaseOrder.item_name).in_(file_keys))
            .all()
        )
        db_keys = {(rec.order_number, rec.item_name): rec for rec in existing_records}

        rows_to_insert = []
        rows_to_update = []

        for _, row in chunk.iterrows():
            if pd.isna(row["order number"]) or pd.isna(row["item name"]):
                continue  # skip invalid rows

            key = (str(row["order number"]).strip(), str(row["item name"]).strip())

            if key in db_keys:
                # 🔹 1. Update existing record
                record = db_keys[key]
                record.date = pd.to_datetime(row["date"], errors="coerce") or record.date
                record.party_name = row["party name"] or record.party_name
                record.ordered_quantity = format_quantity(row["ordered quantity"]) or record.ordered_quantity
                record.balance_quantity = format_quantity(row["balance quantity"]) or record.balance_quantity
                record.rate = format_value(row["rate"]) or record.rate
                record.value = format_value(row["value"]) or record.value
                record.due_on = pd.to_datetime(row["due on"], errors="coerce") or record.due_on
                record.overdue = int(row["overdue"]) if pd.notna(row["overdue"]) else record.overdue
                record.is_open = True
                rows_to_update.append(record)
            else:
                # 🔹 2. Insert new record
                opo = OpenPurchaseOrder(
                    order_number=key[0],
                    item_name=key[1],
                    date=pd.to_datetime(row["date"], errors="coerce"),
                    party_name=row["party name"],
                    ordered_quantity=format_quantity(row["ordered quantity"]),
                    balance_quantity=format_quantity(row["balance quantity"]),
                    rate=format_value(row["rate"]),
                    value=format_value(row["value"]),
                    due_on=pd.to_datetime(row["due on"], errors="coerce"),
                    overdue=int(row["overdue"]) if pd.notna(row["overdue"]) else None,
                    is_open=True
                )
                rows_to_insert.append(opo)

            processed_count += 1

        # 🔹 3. Mark missing records as closed
        db_existing_keys = set(db_keys.keys())
        missing_keys = db_existing_keys - file_keys
        if missing_keys:
            (
                db.session.query(OpenPurchaseOrder)
                .filter(tuple_(OpenPurchaseOrder.order_number, OpenPurchaseOrder.item_name).in_(missing_keys))
                .update({OpenPurchaseOrder.is_open: False}, synchronize_session="fetch")
            )

        # 🔹 Save all changes in one transaction
        if rows_to_insert:
            db.session.bulk_save_objects(rows_to_insert)

        if rows_to_update:
            db.session.bulk_save_objects(rows_to_update)

        db.session.commit()

    except Exception as e:
        db.session.rollback()   # rollback this chunk
        print(f" Error processing chunk: {e}")
        raise  # re-raise so the caller knows this chunk failed

    return processed_count



def process_excel_in_chunks(temp_file_path, chunk_size, batch_size):
    imported_count = 0
    df_iter = pd.read_excel(temp_file_path, header=None, skiprows=10)

    # break into chunks
    for start in range(0, len(df_iter), chunk_size):
        chunk = df_iter.iloc[start:start+chunk_size]
        if chunk.empty:
            continue

        imported_count += process_chunk(chunk, batch_size)
        log_memory_usage(f"Processed Excel chunk starting at row {start}")

        del chunk
        gc.collect()

    return APIResponse.respond({"message": f"Successfully imported {imported_count} Open Purchase Orders."}, 200)





    






