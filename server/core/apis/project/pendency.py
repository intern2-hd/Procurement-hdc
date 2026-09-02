from core import db, cache
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request, jsonify
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.Project.pendency import OrderSku
from core.models.app_settings import AppSettings
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.user.user import User
from core.models.product.product import TypeEnum
from sqlalchemy import text, tuple_, func, or_
import pandas as pd
from psycopg2.extras import execute_values
import tempfile
import psutil
import os
import gc
import re
import requests
import json
from datetime import datetime, timedelta
import pytz
from core.models.product.product import Product
from core.models.product.product import ProcurementType, ProductProcurementType
from core.libs.helpers import send_pendency_update_email

from dotenv import load_dotenv

load_dotenv()
VINCULUM_API_KEY = os.getenv("VINCULUM_API_KEY")


pendency_resources = Blueprint("pendency_resources", __name__)

# --- Allowed line statuses from sheet ---
PENDENCY_LINE_STATUSES = [
    "CONFIRMED",
    "ALLOCATED",
    "PART ALLOCATED",
    "PARTIALLY ALLOCATED",
    "PICK IN PROGRESS",
    "PARTIALLY SHIPPED",
]

VINCULUM_API_URL = (
    "https://hairdramaco.vineretail.com/RestWS/api/eretail/v4/stock/getWhInventory"
)
API_OWNER = "API"
LOC_CODE = "W01"


# --- Memory logger ---
def log_memory_usage(label=""):
    process = psutil.Process(os.getpid())
    mem = process.memory_info().rss / (1024 * 1024)
    print(f"[MEMORY] {label} - {mem:.2f} MB")


# --- Formatters ---
def format_date(value):
    if pd.isna(value) or str(value).strip() == "":
        return None
    date_str = str(value).split(" ")[0]
    try:
        for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
            dt = pd.to_datetime(date_str, format=fmt, errors="coerce")
            if pd.notna(dt):
                return dt.date()
        dt = pd.to_datetime(date_str, errors="coerce", dayfirst=True)
        if pd.notna(dt):
            return dt.date()
    except Exception:
        return None
    return None


def format_quantity(value):
    if pd.isna(value) or str(value).strip() == "":
        return 0
    try:
        return int(float(str(value).split(" ")[0]))
    except (ValueError, TypeError):
        return 0


def normalize(v):
    if isinstance(v, datetime):
        return v.date()
    return v


# --- Save upload timestamp ---
def _save_last_upload_time():
    try:
        key = "last_pendency_upload_time"
        ist = pytz.timezone("Asia/Kolkata")
        now_str = datetime.now(ist).isoformat()
        setting = db.session.query(AppSettings).filter_by(setting_key=key).first()
        if setting:
            setting.setting_value = now_str
        else:
            db.session.add(AppSettings(setting_key=key, setting_value=now_str))
        db.session.commit()
        cache.delete(key)
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.delete("actions:sensitive")
        cache.delete("actions:non-sensitive")
        print("✅ Saved last SKU upload time.")
    except Exception as e:
        db.session.rollback()
        print(f"⚠️ Error saving upload time: {e}")


def _save_last_stock_upload_time():
    try:
        key = "last_stock_upload_time"
        ist = pytz.timezone("Asia/Kolkata")
        now_str = datetime.now(ist).isoformat()
        setting = db.session.query(AppSettings).filter_by(setting_key=key).first()
        if setting:
            setting.setting_value = now_str
        else:
            db.session.add(AppSettings(setting_key=key, setting_value=now_str))
        db.session.commit()
        cache.delete(key)
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.delete("actions:sensitive")
        cache.delete("actions:non-sensitive")
        print("✅ Saved last stock upload time.")
    except Exception as e:
        db.session.rollback()
        print(f"⚠️ Error saving stock upload time: {e}")


def get_all_vinculum_inventory():
    """Fetches all inventory from Vinculum using the pagination loop."""
    current_page = 1
    all_inventory = []
    has_more = True

    # Define Timezone and Date Range for 'Live' Data
    kolkata_tz = pytz.timezone("Asia/Kolkata")
    now_in_kolkata = datetime.now(kolkata_tz)

    # toDate is the moment the API is hit
    to_date_str = now_in_kolkata.strftime("%d/%m/%Y %H:%M:%S")

    # fromDate is 2 months before now
    from_date_str = (now_in_kolkata - timedelta(days=90)).strftime("%d/%m/%Y %H:%M:%S")

    headers = {
        "accept": "application/json",
        "ApiOwner": API_OWNER,
        "ApiKey": VINCULUM_API_KEY,
        "Content-Type": "application/json",
    }

    try:
        while has_more:
            # Prepare the request body for the current page
            payload = {
                "skuCodes": [],
                "buckets": ["good"],  # Filter for saleable stock
                "fromDate": from_date_str,
                "toDate": to_date_str,
                "pageNumber": str(current_page),
                "reqType": "",
                "locCode": LOC_CODE,
            }

            # Use a timeout for safety, especially with the user-triggered button
            response = requests.post(
                VINCULUM_API_URL,
                headers=headers,
                data=json.dumps(payload),
                timeout=60,  # Set a reasonable timeout
            )
            response.raise_for_status()  # Raises an exception for 4xx or 5xx status codes

            data = response.json()

            if data.get("responseCode") == 0:
                # Extend the master list with the items from this page
                all_inventory.extend(data.get("response", []))

                # Check for the next page
                has_more = data.get("hasMore", False)
                current_page += 1
            else:
                # Handle Vinculum error response
                error_msg = data.get(
                    "responseMessage", "Unknown Vinculum Error (responseCode != 0)"
                )
                print(f"Vinculum API Error on page {current_page}: {error_msg}")
                return [], error_msg

        return all_inventory, None

    except requests.exceptions.RequestException as e:
        error_msg = f"Network/HTTP Error during sync: {e}"
        print(error_msg)
        return [], error_msg
    except Exception as e:
        error_msg = f"General Inventory Fetch Error: {e}"
        print(error_msg)
        return [], error_msg


@pendency_resources.route(
    "/sync_vinculum_stock", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def sync_vinculum_stock(user_id, user_role):
    """
    Triggers a full stock update by pulling data from Vinculum via API.
    - Updates only existing SKUs from Vinculum.
    - Missing SKUs (in DB but not in API response) will be reset to 0.
    """
    log_memory_usage("Start Vinculum Stock Sync")
    skipped_skus_list = []

    vinculum_inventory, error_message = get_all_vinculum_inventory()

    if error_message:
        print(f"[SYNC-FAILURE] Vinculum API fetch failed: {error_message}")
        return APIResponse.respond(
            {"message": f"Sync Failed. Error: {error_message}"}, 500
        )

    if not vinculum_inventory:
        print("[SYNC-FAILURE] No inventory data returned from Vinculum, sync aborted.")
        return APIResponse.respond(
            {"message": "No inventory data returned from Vinculum, sync aborted."}, 200
        )

    # 2. DATA PROCESSING (Non-atomic preparation)
    stock_map = {}
    for item in vinculum_inventory:
        try:
            sku = item["skuCode"].strip().upper()
            qty = int(float(item["qty"]))
            stock_map[sku] = stock_map.get(sku, 0) + qty
        except (ValueError, KeyError) as e:
            # If any single record is invalid, we treat the whole sync as a failure.
            error_msg = (
                f"Data validation failed for SKU: {item.get('skuCode')}. Aborting sync."
            )
            print(f"[SYNC-FAILURE] {error_msg}")
            return APIResponse.respond({"message": error_msg}, 500)

    if not stock_map:
        print(
            "[SYNC-FAILURE] No valid SKU data to process from Vinculum. Sync aborted."
        )
        return APIResponse.respond(
            {"message": "No valid SKU data to process from Vinculum. Sync aborted."},
            200,
        )

    # Convert to lists for DB update
    uploaded_skus_list = list(stock_map.keys())
    total_uploaded = len(uploaded_skus_list)

    # Validate against DB and filter for existing SKUs that are NOT RM, PKG, or SF
    existing_skus = set(
        r[0]
        for r in db.session.query(Product.sku)
        .filter(
            Product.sku.in_(uploaded_skus_list),
            Product.type != TypeEnum.raw_material,
            Product.type != TypeEnum.packaging,
            Product.type != TypeEnum.semi_finished,
        )
        .all()
    )

    update_tuples = []
    updated_count = 0
    for sku in uploaded_skus_list:
        if sku in existing_skus:
            update_tuples.append((sku, stock_map[sku]))
            updated_count += 1
        else:
            skipped_skus_list.append(sku)
    skipped_count = total_uploaded - updated_count

    if updated_count == 0:
        return APIResponse.respond(
            {
                "message": "No matching SKUs found in products table. Nothing to update.",
                "skipped_skus": skipped_skus_list,
            },
            200,
        )

    # Setup DB Operations
    update_sql = """
        UPDATE products AS p
        SET available_stock = v.available_qty
        FROM (VALUES %s) AS v(sku, available_qty)
        WHERE p.sku = v.sku;
    """

    # Filter for all SKUs that are neither Raw Material, Packaging, nor Semi Finished for reset-to-zero logic
    target_skus_query = (
        db.session.query(Product.sku)
        .filter(
            Product.type != TypeEnum.raw_material,
            Product.type != TypeEnum.packaging,
            Product.type != TypeEnum.semi_finished,
        )
        .all()
    )
    all_target_skus = set(r[0] for r in target_skus_query)
    skus_to_reset = list(all_target_skus - set(uploaded_skus_list))
    reset_count = len(skus_to_reset)

    # Use a single database connection and transaction block for atomicity
    try:
        with db.engine.connect() as conn:
            with conn.begin():  # Starts the transaction
                cur = conn.connection.cursor()

                # 3a. BULK UPDATE
                execute_values(cur, update_sql, update_tuples, template="(%s, %s)")

                # 3b. BULK RESET
                if reset_count > 0:
                    sql_reset = text(
                        "UPDATE products SET available_stock = 0 WHERE sku = ANY(:skus)"
                    )
                    conn.execute(sql_reset, {"skus": skus_to_reset})

                # 3c. TIMESTAMP SAVE (Must be part of the same transaction)
                # We move the logic from the helper function here
                key = "last_stock_upload_time"
                now = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()

                # Use SQLAlchemy session for AppSettings update
                setting = (
                    db.session.query(AppSettings).filter_by(setting_key=key).first()
                )
                if setting:
                    setting.setting_value = now
                else:
                    db.session.add(AppSettings(setting_key=key, setting_value=now))

                # Commit the SQLAlchemy session changes (AppSettings)
                db.session.commit()  # The conn.begin() context manager handles the core tables

        # 4. CACHE INVALIDATION (Outside the DB transaction, since DB succeeded)
        cache.delete(key)
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.clear()

        final_message = f"Vinculum Stock Sync SUCCESS: Updated {updated_count}, Skipped {skipped_count}, Reset {reset_count}"
        print(f"[SYNC-RESULT] {final_message}")

        # 5. RETURN SUCCESS
        return APIResponse.respond(
            {
                "message": "Vinculum Stock Sync successful (Atomic Commit)",
                "updated": updated_count,
                "skipped": skipped_count,
                "reset": reset_count,
                "total_uploaded": total_uploaded,
                "skipped_skus": skipped_skus_list,
            },
            200,
        )

    except Exception as e:
        # If anything in the transaction (3a, 3b, 3c) failed, the rollback is automatic
        # due to conn.begin() context manager (for core tables) and db.session.rollback()
        # for AppSettings, but we ensure the session is clean.
        db.session.rollback()
        print(f"CRITICAL ATOMIC FAILURE: Database transaction rolled back. Error: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)


# --- Bulk upload endpoint ---
@pendency_resources.route("/bulk", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def bulk_upload(user_id, user_role):
    log_memory_usage("Start Upload")

    from_date_str = request.form.get("from_date")
    to_date_str = request.form.get("to_date")

    if not from_date_str or not to_date_str:
        return APIResponse.respond({"message": "Missing from_date or to_date"}, 400)

    try:
        from_date = datetime.strptime(from_date_str, "%Y-%m-%d").date()
        to_date = datetime.strptime(to_date_str, "%Y-%m-%d").date()
    except ValueError as e:
        return APIResponse.respond({"message": f"Invalid date: {e}"}, 400)

    if "file" not in request.files:
        return APIResponse.respond({"message": "File not uploaded"}, 400)

    file = request.files["file"]
    file_name = file.filename.lower()

    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".tmp") as tmp:
            file.save(tmp.name)
            temp_path = tmp.name

        header_check = validate_sku_fileheaders(temp_path, file_name)
        if header_check:
            return header_check

        result = process_sku_excel(temp_path, file_name, from_date, to_date)
        if result.status_code == 200:
            _save_last_upload_time()
        return result

    except Exception as e:
        db.session.rollback()
        print(f"Error in bulk_upload: {e}")
        return APIResponse.respond({"message": f"Unexpected error: {e}"}, 500)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)
        gc.collect()


# --- Validate headers ---
def validate_sku_fileheaders(temp_file_path, file_name):
    try:
        if file_name.endswith(".xlsx"):
            df_header = pd.read_excel(temp_file_path, header=0, nrows=1)
        elif file_name.endswith(".csv"):
            df_header = pd.read_csv(temp_file_path, header=0, nrows=1)
        else:
            return APIResponse.respond({"message": "Unsupported file format"}, 400)

        if df_header.empty:
            return APIResponse.respond({"message": "Empty file."}, 400)

        HEADER_MAP = {
            "externorderno": "extern_order_no",
            "sku": "sku",
            "order qty": "total_qty",
            "open qty": "open_qty",
            "orderdate": "order_date",
            "status": "order_status",
            "line status": "line_status",
            "cutomer name": "customer_name",
            "bill phone": "phone_number",
            "ship by date": "ship_by_date",
            "order type": "order_type",
            "order amount": "order_amount",
            "ship city": "ship_city",
        }

        def normalize_header(h):
            h = re.sub(r"[\s_]+", " ", str(h).strip().lower())
            return HEADER_MAP.get(h, h)

        normalized = df_header.columns.astype(str).map(normalize_header).tolist()

        expected = [
            "extern_order_no",
            "sku",
            "total_qty",
            "open_qty",
            "order_date",
            "order_status",
            "line_status",
            "customer_name",
            "phone_number",
            "ship_by_date",
            "order_type",
            "order_amount",
            "ship_city",
        ]

        missing = [h for h in expected if h not in normalized]
        if missing:
            return APIResponse.respond(
                {"message": f"Missing required columns: {', '.join(missing)}"}, 422
            )

        return None

    except Exception as e:
        return APIResponse.respond({"message": f"Header validation failed: {e}"}, 400)


# --- Process and update database ---
def process_sku_excel(temp_file_path, file_name, from_date, to_date):
    try:
        log_memory_usage("Reading file")

        if file_name.endswith(".xlsx"):
            df = pd.read_excel(temp_file_path, header=0)
        elif file_name.endswith(".csv"):
            df = pd.read_csv(temp_file_path, header=0, low_memory=False)
        else:
            return APIResponse.respond({"message": "Invalid file type"}, 400)

        if df.empty:
            return APIResponse.respond({"message": "No data in file"}, 400)

        # --- Normalize Headers ---
        HEADER_MAP = {
            "externorderno": "extern_order_no",
            "sku": "sku",
            "order qty": "total_qty",
            "open qty": "open_qty",
            "orderdate": "order_date",
            "status": "order_status",
            "line status": "line_status",
            "cutomer name": "customer_name",
            "bill phone": "phone_number",
            "ship by date": "ship_by_date",
            "order type": "order_type",
            "order amount": "order_amount",
            "ship city": "ship_city",
        }

        def normalize_header(h):
            h = re.sub(r"[\s_]+", " ", str(h).strip().lower())
            return HEADER_MAP.get(h, h)

        df.columns = df.columns.astype(str).map(normalize_header)

        # --- Filter & Clean ---
        df["line_status_norm"] = df["line_status"].astype(str).str.strip().str.upper()
        df = df[df["line_status_norm"].isin(PENDENCY_LINE_STATUSES)].copy()

        if df.empty:
            return APIResponse.respond({"message": "No pending items found."}, 200)

        df["extern_order_no"] = (
            df["extern_order_no"].astype(str).str.strip().str.upper()
        )
        df["sku"] = df["sku"].astype(str).str.strip().str.upper()
        df["total_qty"] = df["total_qty"].apply(format_quantity)
        df["open_qty"] = df["open_qty"].apply(format_quantity)
        df["order_date"] = df["order_date"].apply(format_date)
        df["ship_by_date"] = df["ship_by_date"].apply(format_date)
        df["order_status"] = df["order_status"].astype(str).fillna("N/A")
        df["line_status"] = df["line_status"].astype(str).fillna("N/A")
        df["customer_name"] = df["customer_name"].astype(str).fillna("")
        df["phone_number"] = df["phone_number"].astype(str).fillna("")
        df["order_type"] = df["order_type"].astype(str).fillna("")
        df["order_amount"] = pd.to_numeric(df["order_amount"], errors="coerce").fillna(
            0.0
        )
        df["ship_city"] = df["ship_city"].astype(str).fillna("")

        # --- Group & Aggregate ---
        grouped = df.groupby(["extern_order_no", "sku"])
        aggregated = grouped.agg(
            total_qty=("total_qty", "sum"),
            open_qty=("open_qty", "sum"),
            order_date=("order_date", "first"),
            ship_by_date=("ship_by_date", "first"),
            customer_name=("customer_name", "first"),
            phone_number=("phone_number", "first"),
            order_status=("order_status", lambda x: ", ".join(x.astype(str).unique())),
            line_status=("line_status", lambda x: ", ".join(x.astype(str).unique())),
            order_type=("order_type", "first"),
            order_amount=("order_amount", "first"),
            ship_city=("ship_city", "first"),
        ).reset_index()

        del df
        gc.collect()

        # --- Compare with DB ---
        file_data_map = {
            (r["extern_order_no"], r["sku"]): r for _, r in aggregated.iterrows()
        }
        all_file_keys = set(file_data_map.keys())
        file_keys = list(all_file_keys)

        # Free aggregated DataFrame — no longer needed
        del aggregated
        gc.collect()

        db_records = (
            db.session.query(OrderSku)
            .filter(
                or_(
                    tuple_(OrderSku.extern_order_no, OrderSku.sku).in_(file_keys),
                    OrderSku.app_status == "Pending",
                )
            )
            .all()
        )

        db_data_map = {(r.extern_order_no, r.sku): r for r in db_records}
        db_keys = set(db_data_map.keys())

        # Free the ORM record list — we only need the map now
        del db_records
        gc.collect()

        # --- Find differences ---
        keys_to_insert = all_file_keys - db_keys
        potential_update_keys = all_file_keys & db_keys

        rows_to_update = []
        for key in potential_update_keys:
            db_rec = db_data_map[key]
            f = file_data_map[key]

            if (
                int(db_rec.total_qty or 0) != int(f["total_qty"])
                or int(db_rec.open_qty or 0) != int(f["open_qty"])
                or normalize(db_rec.order_date) != normalize(f["order_date"])
                or normalize(db_rec.ship_by_date) != normalize(f["ship_by_date"])
                or (db_rec.order_status or "").strip()
                != (f["order_status"] or "").strip()
                or (db_rec.line_status or "").strip()
                != (f["line_status"] or "").strip()
                or (db_rec.customer_name or "").strip()
                != (f["customer_name"] or "").strip()
                or (db_rec.phone_number or "").strip()
                != (f["phone_number"] or "").strip()
                or (db_rec.order_type or "").strip() != (f["order_type"] or "").strip()
                or float(db_rec.order_amount or 0.0) != float(f["order_amount"])
                or (db_rec.ship_city or "").strip() != (f["ship_city"] or "").strip()
                or db_rec.app_status != "Pending"
            ):
                rows_to_update.append(
                    {
                        "extern_order_no": f["extern_order_no"],
                        "sku": f["sku"],
                        "total_qty": f["total_qty"],
                        "open_qty": f["open_qty"],
                        "order_date": f["order_date"],
                        "ship_by_date": f["ship_by_date"],
                        "order_status": f["order_status"],
                        "line_status": f["line_status"],
                        "customer_name": f["customer_name"],
                        "phone_number": f["phone_number"],
                        "app_status": "Pending",
                        "order_type": f["order_type"],
                        "order_amount": f["order_amount"],
                        "ship_city": f["ship_city"],
                    }
                )

        missing_keys = db_keys - all_file_keys
        keys_to_close = []

        today_date = datetime.now(pytz.timezone("Asia/Kolkata")).date()

        for k in missing_keys:
            rec = db_data_map[k]
            if rec.app_status != "Pending" or not rec.order_date:
                continue

            # Normalize datetime to date for comparison
            order_date = (
                rec.order_date.date()
                if isinstance(rec.order_date, datetime)
                else rec.order_date
            )

            # Safety condition: skip closing if the order date is today
            if order_date == today_date:
                continue

            if from_date <= order_date <= to_date:
                keys_to_close.append(k)

        # --- Apply DB changes ---
        if keys_to_insert:
            rows_to_insert = []
            for key in keys_to_insert:
                f = file_data_map[key]
                rows_to_insert.append(
                    {
                        "extern_order_no": f["extern_order_no"],
                        "sku": f["sku"],
                        "total_qty": f["total_qty"],
                        "open_qty": f["open_qty"],
                        "order_date": f["order_date"],
                        "ship_by_date": f["ship_by_date"],
                        "order_status": f["order_status"],
                        "line_status": f["line_status"],
                        "customer_name": f["customer_name"],
                        "phone_number": f["phone_number"],
                        "app_status": "Pending",
                        "order_type": f["order_type"],
                        "order_amount": f["order_amount"],
                        "ship_city": f["ship_city"],
                    }
                )
            db.session.bulk_insert_mappings(OrderSku, rows_to_insert)
            print(f"Inserted {len(rows_to_insert)}")

        if rows_to_update:
            db.session.bulk_update_mappings(OrderSku, rows_to_update)
            print(f"Updated {len(rows_to_update)}")

        if keys_to_close:
            db.session.query(OrderSku).filter(
                tuple_(OrderSku.extern_order_no, OrderSku.sku).in_(list(keys_to_close))
            ).update({"app_status": "Closed"}, synchronize_session=False)
            print(f"Closed {len(keys_to_close)}")

        db.session.commit()

        # --- OOM Prevention: Release heavy objects after commit ---
        del file_data_map
        del db_data_map
        db.session.expire_all()
        gc.collect()
        log_memory_usage("Post-commit cleanup")

        return APIResponse.respond(
            {
                "message": "File processed successfully",
                "inserted": len(keys_to_insert),
                "updated": len(rows_to_update),
                "closed": len(keys_to_close),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"Fatal: {e}")
        log_memory_usage("Error rollback")
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route("/upload_stock", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_stock(user_id, user_role):
    """
    Safe bulk stock update.
    - Updates only existing SKUs from sheet.
    - Missing SKUs in sheet will be reset to 0.
    - Returns updated / skipped / reset counts.
    """
    log_memory_usage("Start Stock Upload")

    if "file" not in request.files:
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = request.files["file"]
    file_name = file.filename.lower()

    try:
        # Read file
        if file_name.endswith(".xlsx"):
            df = pd.read_excel(file, usecols=["SKU", "Available Qty"])
        elif file_name.endswith(".csv"):
            df = pd.read_csv(file, usecols=["SKU", "Available Qty"])
        else:
            return APIResponse.respond({"message": "Unsupported file type"}, 400)

        if df.empty:
            return APIResponse.respond({"message": "Empty file."}, 400)

        # Normalize
        df.columns = [c.strip().lower() for c in df.columns]
        df.rename(columns={"available qty": "available_qty"}, inplace=True)

        df["sku"] = df["sku"].astype(str).str.strip().str.upper()
        df["available_qty"] = (
            pd.to_numeric(df["available_qty"], errors="coerce").fillna(0).astype(int)
        )

        # Group by SKU
        grouped = df.groupby("sku", as_index=False)["available_qty"].sum()

        if grouped.empty:
            return APIResponse.respond({"message": "No valid SKU data to process"}, 200)

        uploaded_skus_list = grouped["sku"].tolist()
        total_uploaded = len(uploaded_skus_list)

        # Validate against DB - Only update if NOT Raw Material, Packaging, or Semi Finished
        existing_skus = set(
            r[0]
            for r in db.session.query(Product.sku)
            .filter(
                Product.sku.in_(uploaded_skus_list),
                Product.type != TypeEnum.raw_material,
                Product.type != TypeEnum.packaging,
                Product.type != TypeEnum.semi_finished,
            )
            .all()
        )

        grouped_existing = grouped[grouped["sku"].isin(existing_skus)]

        updated_count = len(grouped_existing)
        skipped_count = total_uploaded - updated_count

        if updated_count == 0:
            return APIResponse.respond(
                {"message": "No matching SKUs found in products table"}, 200
            )

        # Prepare SQL tuples
        update_tuples = [tuple(x) for x in grouped_existing.to_numpy()]  # (sku, qty)

        update_sql = """
            UPDATE products AS p
            SET available_stock = v.available_qty
            FROM (VALUES %s) AS v(sku, available_qty)
            WHERE p.sku = v.sku;
        """

        from psycopg2.extras import execute_values

        with db.engine.connect() as conn:
            with conn.begin():
                cur = conn.connection.cursor()
                execute_values(cur, update_sql, update_tuples, template="(%s, %s)")

        # Reset to zero only for SKUs that are NOT Raw Material, Packaging, or Semi Finished
        target_skus_query = (
            db.session.query(Product.sku)
            .filter(
                Product.type != TypeEnum.raw_material,
                Product.type != TypeEnum.packaging,
                Product.type != TypeEnum.semi_finished,
            )
            .all()
        )
        all_target_skus = set(r[0] for r in target_skus_query)

        uploaded_skus = set(uploaded_skus_list)

        skus_to_reset = list(all_target_skus - uploaded_skus)
        reset_count = len(skus_to_reset)

        if reset_count > 0:
            sql_reset = text(
                "UPDATE products SET available_stock = 0 WHERE sku = ANY(:skus)"
            )
            with db.engine.connect() as conn:
                with conn.begin():
                    conn.execute(sql_reset, {"skus": skus_to_reset})

        # Save timestamp
        try:
            key = "last_stock_upload_time"
            now = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()

            setting = db.session.query(AppSettings).filter_by(setting_key=key).first()
            if setting:
                setting.setting_value = now
            else:
                db.session.add(AppSettings(setting_key=key, setting_value=now))

            db.session.commit()
            cache.delete(key)
            cache.delete("pendency-summary")
            cache.delete("all-pendency:sensitive")
            cache.delete("all-pendency:non-sensitive")
            cache.clear()

        except Exception as e:
            db.session.rollback()
            return HDCoError.server_error(rollback_db=False, error=e)

        return APIResponse.respond(
            {
                "message": "Stock upload successful",
                "updated": updated_count,
                "skipped": skipped_count,  # sheet SKUs not in DB
                "reset": reset_count,  # DB SKUs not in sheet
                "total_uploaded": total_uploaded,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route(
    "/last_stock_upload_time", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 9, 7, 10])
def get_last_stock_upload_time(user_id, user_role):
    """Retrieve last stock upload time."""

    @cache.cached(timeout=3600, key_prefix="last_stock_upload_time")
    def _get_last_stock_upload_time_from_db():
        setting = (
            db.session.query(AppSettings)
            .filter_by(setting_key="last_stock_upload_time")
            .first()
        )
        return setting.setting_value if setting else None

    last_upload_time = _get_last_stock_upload_time_from_db()
    return jsonify({"last_stock_upload_time": last_upload_time})


@pendency_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_order_skus(user_id, user_role):
    """Get all Order SKUs"""
    try:
        # 🔹 1. Determine role and create the cache key FIRST
        can_view_sensitive = user_role in [5, 4, 7, 1]

        if can_view_sensitive:
            cache_key = "all-pendency:sensitive"
        else:
            cache_key = "all-pendency:non-sensitive"

        # 🔹 2. Check the cache with your new, role-specific key
        cached_data = cache.get(cache_key)
        if cached_data:
            return APIResponse.respond(cached_data, 200)

        # 🔹 3. CACHE MISS: Run your database query (Exclude Closed)
        order_skus = (
            db.session.query(
                OrderSku, Product.image_url, Product.name.label("product_name")
            )
            .outerjoin(Product, OrderSku.sku == Product.sku)
            .filter(OrderSku.app_status != "Closed")
            .all()
        )

        # 🔹 4. Build results list
        results = []
        for sku, image_url, product_name in order_skus:
            item = {
                "extern_order_no": sku.extern_order_no,
                "sku": sku.sku,
                "total_qty": sku.total_qty,
                "open_qty": sku.open_qty,
                "allocated_qty": sku.allocated_qty,
                "pending_qty": (sku.open_qty or 0) - (sku.allocated_qty or 0),
                "priority_flag": sku.priority_flag,
                "order_date": sku.order_date.isoformat() if sku.order_date else None,
                "order_status": sku.order_status,
                "line_status": sku.line_status,
                "app_status": sku.app_status,
                "remarks": sku.remarks,
                "remarks_updated_at": (
                    sku.remarks_updated_at.isoformat()
                    if sku.remarks_updated_at
                    else None
                ),
                "actionable_date": (
                    sku.actionable_date.isoformat() if sku.actionable_date else None
                ),
                "actionable_date_updated_at": (
                    sku.actionable_date_updated_at.isoformat()
                    if sku.actionable_date_updated_at
                    else None
                ),
                "image_url": safe_image_url(image_url),
                "product_name": product_name,
                "transporter": sku.transporter,
            }

            # 🔹 Add sensitive fields (logic is already correct)
            if can_view_sensitive:
                item.update(
                    {
                        "customer_name": sku.customer_name,
                        "phone_number": sku.phone_number,
                        "order_type": sku.order_type,
                        "order_amount": sku.order_amount,
                        "ship_city": sku.ship_city,
                        "ship_by_date": (
                            sku.ship_by_date.isoformat() if sku.ship_by_date else None
                        ),
                    }
                )
            results.append(item)

        # 🔹 5. Set the cache using your role-specific key before returning
        cache.set(cache_key, results, timeout=3600)

        return APIResponse.respond(results, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route("/closed", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_closed_orders(user_id, user_role):
    """Server-side paginated Closed orders with search"""
    try:
        can_view_sensitive = user_role in [5, 4, 7, 1]

        search_term = request.args.get("search", "").strip().lower()
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))

        # 1. Base query for unique closed orders
        base_query = db.session.query(OrderSku.extern_order_no).filter(
            OrderSku.app_status == "Closed"
        )

        if search_term:
            from sqlalchemy import or_, func

            search_filter = or_(
                func.lower(OrderSku.extern_order_no).contains(search_term),
                func.lower(OrderSku.sku).contains(search_term),
                func.lower(OrderSku.order_status).contains(search_term),
                func.lower(OrderSku.line_status).contains(search_term),
            )
            if can_view_sensitive:
                search_filter = or_(
                    search_filter,
                    func.lower(OrderSku.customer_name).contains(search_term),
                    func.lower(OrderSku.ship_city).contains(search_term),
                )
            base_query = base_query.filter(search_filter)

        # Group by order_no to get distinct orders, sort by newest date AND order_no for stable pagination
        order_query = base_query.group_by(
            OrderSku.extern_order_no, OrderSku.order_date
        ).order_by(
            OrderSku.order_date.desc().nulls_last(), OrderSku.extern_order_no.desc()
        )

        # Paginate at the ORDER level (not SKU level)
        paginated = order_query.paginate(page=page, per_page=limit, error_out=False)
        order_numbers = [item[0] for item in paginated.items]

        if not order_numbers:
            return APIResponse.respond(
                {
                    "items": [],
                    "total_orders": paginated.total,
                    "pages": paginated.pages,
                    "current_page": page,
                },
                200,
            )

        # 2. Fetch all SKUs for these specific orders
        order_skus = (
            db.session.query(
                OrderSku, Product.image_url, Product.name.label("product_name")
            )
            .outerjoin(Product, OrderSku.sku == Product.sku)
            .filter(OrderSku.extern_order_no.in_(order_numbers))
            .filter(OrderSku.app_status == "Closed")
            .all()
        )

        results = []
        for sku, image_url, product_name in order_skus:
            item = {
                "extern_order_no": sku.extern_order_no,
                "sku": sku.sku,
                "total_qty": sku.total_qty,
                "open_qty": sku.open_qty,
                "allocated_qty": sku.allocated_qty,
                "pending_qty": (sku.open_qty or 0) - (sku.allocated_qty or 0),
                "priority_flag": sku.priority_flag,
                "order_date": sku.order_date.isoformat() if sku.order_date else None,
                "order_status": sku.order_status,
                "line_status": sku.line_status,
                "app_status": sku.app_status,
                "remarks": sku.remarks,
                "remarks_updated_at": (
                    sku.remarks_updated_at.isoformat()
                    if sku.remarks_updated_at
                    else None
                ),
                "actionable_date": (
                    sku.actionable_date.isoformat() if sku.actionable_date else None
                ),
                "actionable_date_updated_at": (
                    sku.actionable_date_updated_at.isoformat()
                    if sku.actionable_date_updated_at
                    else None
                ),
                "image_url": safe_image_url(image_url),
                "product_name": product_name,
                "transporter": sku.transporter,
            }
            if can_view_sensitive:
                item.update(
                    {
                        "customer_name": sku.customer_name,
                        "phone_number": sku.phone_number,
                        "order_type": sku.order_type,
                        "order_amount": sku.order_amount,
                        "ship_city": sku.ship_city,
                        "ship_by_date": (
                            sku.ship_by_date.isoformat() if sku.ship_by_date else None
                        ),
                    }
                )
            results.append(item)

        return APIResponse.respond(
            {
                "items": results,
                "total_orders": paginated.total,
                "pages": paginated.pages,
                "current_page": page,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route("/summary", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
# @cache.cached(timeout=3600, key_prefix="pendency-summary")
def get_pendency_summary(user_id, user_role):
    """
    Get a SKU-wise summary of pending quantities, bucketed by age,
    and joined with available stock.
    """
    try:
        # Get table names from models for safety
        order_sku_table = OrderSku.__tablename__
        product_table = Product.__tablename__
        procurement_type_table = ProcurementType.__tablename__
        product_procurement_type_table = ProductProcurementType.__tablename__
        ticket_table = Ticket.__tablename__
        ticket_sku_table = TicketSku.__tablename__

        # This query performs all the logic in the database:
        # 1. Filters for app_status != 'Closed'
        # 2. Groups by SKU
        # 3. Sums open_qty into date buckets
        # 4. Joins with products to get available_stock (aliased as available_qty)
        # 5. Sorts by the buckets as requested
        sql_query = text(
            f"""
WITH product_types_cte AS (
    SELECT
        prod.sku,
        prod.id AS product_id,
        STRING_AGG(pt.name, ', ' ORDER BY pt.name) AS aggregated_procurement_types
    FROM
        {product_table} AS prod
    LEFT JOIN
        {product_procurement_type_table} AS ppt ON prod.id = ppt.product_id
    LEFT JOIN
        {procurement_type_table} AS pt ON ppt.procurement_type_id = pt.id
    GROUP BY
        prod.sku, prod.id
),
ticket_summary_cte AS (
    SELECT
        ts.sku_id,
        SUM(CASE WHEN t.ticket_type = 'Pendency' THEN ts.qty ELSE 0 END) AS total_pendency_ticket_qty,
        SUM(CASE WHEN t.ticket_type = 'Pendency' THEN ts.completion_qty ELSE 0 END) AS total_pendency_completed_qty,
        SUM(CASE WHEN t.ticket_type = 'Inventory' THEN ts.qty ELSE 0 END) AS total_inventory_ticket_qty,
        SUM(CASE WHEN t.ticket_type = 'Inventory' THEN ts.completion_qty ELSE 0 END) AS total_inventory_completed_qty
    FROM
        {ticket_sku_table} AS ts
    JOIN
        {ticket_table} AS t ON ts.ticket_id = t.project_id
    WHERE
        t.ticket_type IN ('Pendency', 'Inventory')
        AND t.status NOT IN ('Completed', 'Cancelled')
        AND t.parent_id IS NULL
    GROUP BY
        ts.sku_id
),
order_with_age AS (
    SELECT
        p.*,
        (EXTRACT(DAY FROM NOW() - p.order_date))::int AS age_days
    FROM
        {order_sku_table} p
    WHERE
        p.app_status != 'Closed'
)
SELECT
    p.sku,
    pt_cte.aggregated_procurement_types AS procurement_types,
    COALESCE(prod.available_stock, NULL) AS available_qty,
    prod.name,
    prod.image_url,

    SUM(CASE WHEN p.priority_flag = TRUE THEN p.open_qty ELSE 0 END) AS priority_qty,

    SUM(CASE WHEN p.age_days > 45 THEN p.open_qty ELSE 0 END) AS days_gt_45,

SUM(CASE WHEN p.age_days BETWEEN 21 AND 45 THEN p.open_qty ELSE 0 END) AS days_21_45,

SUM(CASE WHEN p.age_days BETWEEN 11 AND 20 THEN p.open_qty ELSE 0 END) AS days_11_20,

SUM(CASE WHEN p.age_days BETWEEN 5 AND 10 THEN p.open_qty ELSE 0 END) AS days_5_10,

SUM(CASE WHEN p.age_days < 5 THEN p.open_qty ELSE 0 END) AS days_lt_5,


    SUM(p.open_qty) AS grand_total,

    COALESCE(tsc.total_pendency_ticket_qty, 0) AS total_pendency_ticket_qty,
    COALESCE(tsc.total_pendency_completed_qty, 0) AS total_pendency_completed_qty,
    COALESCE(tsc.total_inventory_ticket_qty, 0) AS total_inventory_ticket_qty,
    COALESCE(tsc.total_inventory_completed_qty, 0) AS total_inventory_completed_qty

FROM
    order_with_age p
LEFT JOIN
    {product_table} prod ON p.sku = prod.sku
LEFT JOIN
    product_types_cte pt_cte ON prod.sku = pt_cte.sku
LEFT JOIN
    ticket_summary_cte tsc ON pt_cte.product_id = tsc.sku_id

GROUP BY
    p.sku,
    pt_cte.aggregated_procurement_types,
    prod.available_stock,
    prod.name,
    prod.image_url,
    tsc.total_pendency_ticket_qty,
    tsc.total_pendency_completed_qty,
    tsc.total_inventory_ticket_qty,
    tsc.total_inventory_completed_qty

ORDER BY
    priority_qty DESC,
    days_gt_45 DESC,
    days_21_45 DESC,
    days_11_20 DESC,
    days_5_10 DESC,
    days_lt_5 DESC;
"""
        )

        result = db.session.execute(sql_query).fetchall()

        # Convert list of RowProxy objects to a list of dictionaries
        summary_data = []
        for row in result:
            d = row._asdict()
            if "image_url" in d:
                d["image_url"] = safe_image_url(d["image_url"])
            summary_data.append(d)

        return APIResponse.respond(summary_data, 200)

    except Exception as e:
        print(f"Error in get_pendency_summary: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route(
    "/tickets/<string:sku>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_sku_tickets(user_id, user_role, sku):
    """
    Fetch BOTH Pendency + Inventory tickets for a SKU.
    Returns structured response:
    {
        "pendency": [...],
        "inventory": [...]
    }
    """
    try:
        # Base query
        query = (
            db.session.query(
                Ticket.project_id.label("ticket_id"),
                Ticket.project_name,
                Ticket.status,
                Ticket.deadline_date,
                Ticket.created_at,
                Ticket.start_date,
                Ticket.ticket_type,
                TicketSku.qty.label("required_qty"),
                TicketSku.completion_qty,
                func.split_part(User.email, "@", 1).label("owner_name"),
            )
            .join(TicketSku, Ticket.project_id == TicketSku.ticket_id)
            .join(Product, TicketSku.sku_id == Product.id)
            .join(User, Ticket.owner_id == User.id)
            .filter(
                Product.sku == sku.upper(),
                Ticket.ticket_type.in_(["Pendency", "Inventory"]),
                Ticket.status.notin_(["Completed", "Cancelled"]),
                Ticket.parent_id.is_(None),
            )
            .order_by(Ticket.deadline_date.asc())
        )

        results = query.all()

        pendency = []
        inventory = []

        for row in results:
            formatted = {
                "ticket_id": row.ticket_id,
                "project_name": row.project_name,
                "status": row.status,
                "deadline_date": (
                    row.deadline_date.isoformat() if row.deadline_date else None
                ),
                "required_qty": row.required_qty,
                "completed_qty": row.completion_qty,
                "owner_name": row.owner_name,
                "created_at": row.created_at.isoformat() if row.created_at else None,
                "start_date": row.start_date.isoformat() if row.start_date else None,
                "ticket_type": row.ticket_type,
            }

            if row.ticket_type == "Pendency":
                pendency.append(formatted)
            else:
                inventory.append(formatted)

        return APIResponse.respond(
            {
                "pendency": pendency,
                "inventory": inventory,
            },
            200,
        )

    except Exception as e:
        print(f"Error fetching SKU tickets for {sku}: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route(
    "/update_status", methods=["PATCH"], strict_slashes=False  # 🔹 Renamed route
)
@check_jwt
@role_required([1, 2, 3, 5, 4, 7, 9, 10])
def update_status(user_id, user_role):
    """
    Manually update the app_status for one or more SKUs.
    This is for manually closing old items.
    """
    data = request.get_json()
    if not data or "items" not in data or "new_status" not in data:
        return APIResponse.respond(
            {
                "message": "Invalid payload. Required: 'items' (list of keys) and 'new_status' (string)"
            },
            400,
        )

    items_to_update = data.get("items", [])
    new_status = data.get("new_status")

    if not items_to_update or not new_status:
        return APIResponse.respond(
            {"message": "Missing 'items' list or 'new_status'"}, 400
        )

    # 🔹 Valid statuses for our new app_status column
    valid_statuses = ["Pending", "Closed"]  # Simplified
    if new_status not in valid_statuses:
        return APIResponse.respond(
            {f"Invalid status. Must be one of: {', '.join(valid_statuses)}"},
            400,
        )

    try:
        # 🔹 Our key is now 2 parts
        keys_to_update = [
            (item["extern_order_no"].strip().upper(), item["sku"].strip().upper())
            for item in items_to_update
            if item.get("extern_order_no") and item.get("sku")
        ]

        if not keys_to_update:
            return APIResponse.respond({"message": "No valid items to update"}, 400)

        update_query = db.session.query(OrderSku).filter(
            tuple_(
                OrderSku.extern_order_no,
                OrderSku.sku,
            ).in_(keys_to_update)
        )

        updated_count = update_query.update(
            {"app_status": new_status}, synchronize_session=False
        )

        db.session.commit()
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.delete("actions:sensitive")
        cache.delete("actions:non-sensitive")
        return APIResponse.respond(
            {
                "message": f"Successfully updated {updated_count} items to '{new_status}'"
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


@pendency_resources.route("/update_priority", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_priority(user_id, user_role):
    """
    Batch update priority_flag for one or more pendency items.

    """
    data = request.get_json()
    print("pendency data ", data)
    if not data or "items" not in data or "priority_flag" not in data:
        return APIResponse.respond(
            {"message": "Missing 'items' or 'priority_flag' in payload"}, 400
        )

    items = data["items"]
    priority_flag = bool(data["priority_flag"])

    actionable_date_str = data.get("actionable_date")
    now_ts = datetime.now(pytz.utc)
    actionable_date_obj = None

    if actionable_date_str:
        try:
            if actionable_date_str.endswith("Z"):
                actionable_date_str = actionable_date_str[:-1] + "+00:00"
            actionable_date_obj = datetime.fromisoformat(actionable_date_str)
        except ValueError:
            try:
                actionable_date_obj = datetime.strptime(
                    actionable_date_str, "%Y-%m-%d"
                ).replace(tzinfo=pytz.utc)
            except ValueError:
                return APIResponse.respond({"message": "Invalid date format"}, 400)

    if priority_flag and not actionable_date_obj:
        return APIResponse.respond(
            {"message": "Actionable date required for priority"}, 400
        )

    transporter = data.get("transporter")

    # This is the dictionary of fields to update
    update_data = {
        "priority_flag": priority_flag,
        "actionable_date": actionable_date_obj,
        "actionable_date_updated_at": now_ts if priority_flag else None,
    }

    # Only update transporter if it is provided
    if transporter is not None:
        update_data["transporter"] = transporter

    try:
        # Extract valid keys
        keys = [
            (item["extern_order_no"].strip().upper(), item["sku"].strip().upper())
            for item in items
            if item.get("extern_order_no") and item.get("sku")
        ]

        if not keys:
            return APIResponse.respond(
                {"message": "No valid order/sku pairs found"}, 400
            )

        # Batch update
        update_query = db.session.query(OrderSku).filter(
            tuple_(
                OrderSku.extern_order_no,
                OrderSku.sku,
            ).in_(keys)
        )
        updated_count = update_query.update(update_data, synchronize_session=False)

        db.session.commit()
        updated_items_details = (
            db.session.query(OrderSku.extern_order_no, OrderSku.sku, OrderSku.open_qty)
            .filter(
                tuple_(
                    OrderSku.extern_order_no,
                    OrderSku.sku,
                ).in_(keys)
            )
            .all()
        )
        updater = db.session.get(User, user_id)
        updater_email = updater.email if updater else "Unknown User"

        if priority_flag and updated_count > 0:
            send_pendency_update_email(
                subject=f"Priority Update: {updated_count} Items",
                items=updated_items_details,
                action_type="Priority Update",
                updater_email=updater_email,
                action_date=actionable_date_str,
            )
        try:
            cache.delete("all-pendency:sensitive")
            cache.delete("all-pendency:non-sensitive")
            cache.delete("actions:sensitive")
            cache.delete("actions:non-sensitive")
        except Exception as cache_err:
            print(f"Failed to clear cache: {cache_err}")

        return APIResponse.respond(
            {
                "message": f"Successfully updated {updated_count} item(s)",
                "priority_flag": priority_flag,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


@pendency_resources.route("/update_remarks", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])  # Use your roles
def update_remarks(user_id, user_role):
    """
    Batch update remarks and timestamp for one or more pendency items.
    """
    data = request.get_json()

    # Check for 'remarks' key. It can be a string or None/null.
    if not data or "items" not in data or "remarks" not in data:
        return APIResponse.respond(
            {"message": "Missing 'items' or 'remarks' in payload"}, 400
        )

    items = data["items"]
    new_remark = data["remarks"]  # This can be a string or null
    actionable_date_str = data.get("actionable_date")
    now_ts = datetime.now(pytz.utc)
    actionable_date_obj = None
    if new_remark and new_remark.strip() != "" and not actionable_date_str:
        return APIResponse.respond(
            {"message": "Actionable date is required when adding/updating remarks"}, 400
        )

    if actionable_date_str:
        try:
            if actionable_date_str.endswith("Z"):
                actionable_date_str = actionable_date_str[:-1] + "+00:00"
            actionable_date_obj = datetime.fromisoformat(actionable_date_str)
        except ValueError:
            try:
                actionable_date_obj = datetime.strptime(
                    actionable_date_str, "%Y-%m-%d"
                ).replace(tzinfo=pytz.utc)
            except ValueError:
                return APIResponse.respond(
                    {
                        "message": "Invalid date format. Use YYYY-MM-DD or ISO 8601 string"
                    },
                    400,
                )
    # Get the current time in IST
    # We set this *once* so all updated rows get the same timestamp
    # ist = pytz.timezone("Asia/Kolkata")
    # now_timestamp = datetime.now(ist)
    now_timestamp = datetime.now(pytz.utc)

    # If the remark is an empty string, treat it as null in the DB
    if new_remark == "":
        new_remark = None

    # If remarks are being cleared, clear the timestamp too.
    # If remarks are being set, set the timestamp.
    update_data = {
        "remarks": new_remark,
        "remarks_updated_at": now_timestamp if new_remark else None,
        "actionable_date": actionable_date_obj,
        "actionable_date_updated_at": now_ts if actionable_date_obj else None,
    }
    if new_remark and actionable_date_obj:
        update_data["actionable_date"] = actionable_date_obj
    elif not new_remark:
        # Optional: If you clear the remark, do you want to clear the date?
        update_data["actionable_date"] = None
        pass

    if not isinstance(items, list) or not items:
        return APIResponse.respond({"message": "Items must be a non-empty list"}, 400)

    try:
        # Extract valid keys
        keys = [
            (item["extern_order_no"].strip().upper(), item["sku"].strip().upper())
            for item in items
            if item.get("extern_order_no") and item.get("sku")
        ]

        if not keys:
            return APIResponse.respond(
                {"message": "No valid order/sku pairs found"}, 400
            )

        # Batch update
        updated_count = (
            db.session.query(OrderSku)
            .filter(
                tuple_(
                    OrderSku.extern_order_no,
                    OrderSku.sku,
                ).in_(keys)
            )
            .update(update_data, synchronize_session=False)
        )

        db.session.commit()
        updated_items_details = (
            db.session.query(OrderSku.extern_order_no, OrderSku.sku, OrderSku.open_qty)
            .filter(
                tuple_(
                    OrderSku.extern_order_no,
                    OrderSku.sku,
                ).in_(keys)
            )
            .all()
        )
        updater = db.session.get(User, user_id)
        updater_email = updater.email if updater else "Unknown User"

        if new_remark and updated_count > 0:
            send_pendency_update_email(
                subject=f"Remark Update: {updated_count} Items",
                items=updated_items_details,
                action_type="Remark Update",
                updater_email=updater_email,
                remark_text=new_remark,
                action_date=actionable_date_str,
            )
        # Clear the cache so frontend sees new data
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.delete("actions:sensitive")
        cache.delete("actions:non-sensitive")

        return APIResponse.respond(
            {"message": f"Successfully updated remarks for {updated_count} item(s)"},
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


@pendency_resources.route("/actions", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_actionable_orders(user_id, user_role):
    """
    Get all "open" pendency items that have a priority flag
    or a non-null remark.
    """
    try:
        # 🔹 1. Determine role
        can_view_sensitive = user_role in [5, 4, 7]
        if can_view_sensitive:
            cache_key = "actions:sensitive"
        else:
            cache_key = "actions:non-sensitive"

        # 🔹 2. Check the cache with your new, role-specific key
        cached_data = cache.get(cache_key)
        if cached_data:
            return APIResponse.respond(cached_data, 200)

        # 🔹 2. Run the query
        actionable_orders = (
            db.session.query(
                OrderSku, Product.image_url, Product.name.label("product_name")
            )
            .outerjoin(Product, OrderSku.sku == Product.sku)
            .filter(
                # Rule 1: Only "open" orders
                OrderSku.app_status == "Pending",
                # Rule 2: Priority OR Remarks
                or_(OrderSku.priority_flag == True, OrderSku.remarks != None),
            )
            .order_by(OrderSku.actionable_date.asc(), OrderSku.order_date.desc())
            .all()
        )

        # 🔹 3. Build results list
        results = []
        for sku, image_url, product_name in actionable_orders:
            item = {
                "extern_order_no": sku.extern_order_no,
                "sku": sku.sku,
                "total_qty": sku.total_qty,
                "open_qty": sku.open_qty,
                "allocated_qty": sku.allocated_qty,
                "pending_qty": (sku.open_qty or 0) - (sku.allocated_qty or 0),
                "priority_flag": sku.priority_flag,
                "order_date": sku.order_date.isoformat() if sku.order_date else None,
                "order_status": sku.order_status,
                "line_status": sku.line_status,
                "app_status": sku.app_status,
                "remarks": sku.remarks,
                "remarks_updated_at": (
                    sku.remarks_updated_at.isoformat()
                    if sku.remarks_updated_at
                    else None
                ),
                # --- Our new field ---
                "actionable_date": (
                    sku.actionable_date.isoformat() if sku.actionable_date else None
                ),
                "actionable_date_updated_at": (
                    sku.actionable_date_updated_at.isoformat()
                    if sku.actionable_date_updated_at
                    else None
                ),
                "image_url": safe_image_url(image_url),
                "product_name": product_name,
            }

            if can_view_sensitive:
                item.update(
                    {
                        "customer_name": sku.customer_name,
                        "phone_number": sku.phone_number,
                        "order_type": sku.order_type,
                        "order_amount": sku.order_amount,
                        "ship_city": sku.ship_city,
                        "ship_by_date": (
                            sku.ship_by_date.isoformat() if sku.ship_by_date else None
                        ),
                    }
                )
            results.append(item)
        cache.set(cache_key, results, timeout=3600)

        return APIResponse.respond(results, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@pendency_resources.route("/last_upload_time", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 9, 7, 10])
def get_last_sku_upload_time(user_id, user_role):
    """API endpoint to retrieve the last SKU upload time, using caching."""

    @cache.cached(timeout=3800, key_prefix="last_pendency_upload_time")
    def _get_last_upload_time_from_db():
        setting = (
            db.session.query(AppSettings)
            .filter_by(setting_key="last_pendency_upload_time")
            .first()
        )
        return setting.setting_value if setting else None

    last_upload_time = _get_last_upload_time_from_db()
    return jsonify({"last_upload_time": last_upload_time})


@pendency_resources.route("/upload_placeholder", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_placeholder(user_id, user_role):
    data = request.get_json()
    if not data:
        return APIResponse.respond({"message": "Invalid request payload"}, 400)

    orders_list = data.get("orders", [])
    if not orders_list or not isinstance(orders_list, list):
        return APIResponse.respond({"message": "At least one order is required"}, 400)

    created_items = []

    try:
        # --- Phase 1: Validate all orders before any DB writes ---
        parsed_orders = []
        for oi, order_data in enumerate(orders_list, 1):
            extern_order_no = str(order_data.get("extern_order_no", "")).strip().upper()
            order_date_str = order_data.get("order_date")
            skus = order_data.get("skus", [])

            if not extern_order_no:
                return APIResponse.respond(
                    {"message": f"Order {oi}: Order Number is required"}, 400
                )
            if not skus or not isinstance(skus, list):
                return APIResponse.respond(
                    {"message": f"Order {oi}: At least one SKU is required"}, 400
                )

            try:
                if order_date_str:
                    order_date = datetime.fromisoformat(
                        order_date_str.replace("Z", "+00:00")
                    )
                else:
                    order_date = helpers.get_ist_now_aware()
            except Exception as e:
                return APIResponse.respond(
                    {"message": f"Order {oi}: Invalid order date: {e}"}, 400
                )

            parsed_skus = []
            for si, item in enumerate(skus, 1):
                sku_str = str(item.get("sku", "")).strip().upper()
                if not sku_str:
                    return APIResponse.respond(
                        {"message": f"Order {oi}, Item {si}: SKU cannot be empty"},
                        400,
                    )
                qty = int(item.get("order_qty", 0))
                if qty <= 0:
                    return APIResponse.respond(
                        {
                            "message": f"Order {oi}, Item {si}: Quantity must be greater than 0"
                        },
                        400,
                    )
                parsed_skus.append({"sku": sku_str, "qty": qty})

            parsed_orders.append(
                {
                    "extern_order_no": extern_order_no,
                    "order_date": order_date,
                    "skus": parsed_skus,
                }
            )

        # --- Phase 2: Bulk duplicate check (single query) ---
        all_keys = []
        for po in parsed_orders:
            for ps in po["skus"]:
                all_keys.append((po["extern_order_no"], ps["sku"]))

        if all_keys:
            existing = (
                db.session.query(OrderSku.extern_order_no, OrderSku.sku)
                .filter(tuple_(OrderSku.extern_order_no, OrderSku.sku).in_(all_keys))
                .all()
            )
            if existing:
                dup = existing[0]
                return APIResponse.respond(
                    {"message": f"Order {dup[0]} with SKU {dup[1]} already exists!"},
                    400,
                )

        # --- Phase 3: Insert all records ---
        for po in parsed_orders:
            order_date_iso = po["order_date"].isoformat() if po["order_date"] else None
            for ps in po["skus"]:
                new_order = OrderSku(
                    extern_order_no=po["extern_order_no"],
                    sku=ps["sku"],
                    total_qty=ps["qty"],
                    open_qty=ps["qty"],
                    order_date=po["order_date"],
                    app_status="Pending",
                    order_status="Placeholder",
                    customer_name="Placeholder",
                )
                db.session.add(new_order)

                # Build response item for optimistic UI
                created_items.append(
                    {
                        "extern_order_no": po["extern_order_no"],
                        "sku": ps["sku"],
                        "total_qty": ps["qty"],
                        "open_qty": ps["qty"],
                        "allocated_qty": 0,
                        "pending_qty": ps["qty"],
                        "priority_flag": False,
                        "order_date": order_date_iso,
                        "order_status": "Placeholder",
                        "line_status": None,
                        "app_status": "Pending",
                        "remarks": None,
                        "remarks_updated_at": None,
                        "actionable_date": None,
                        "actionable_date_updated_at": None,
                        "customer_name": "Placeholder",
                        "phone_number": None,
                        "ship_by_date": None,
                        "order_type": None,
                        "order_amount": None,
                        "ship_city": None,
                        "image_url": None,
                        "product_name": None,
                    }
                )

        db.session.commit()

        # Clear cache so it reflects immediately
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")

        total_orders = len(parsed_orders)
        total_items = len(created_items)
        return APIResponse.respond(
            {
                "message": f"{total_orders} order(s) with {total_items} item(s) added successfully",
                "created_items": created_items,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(rollback_db=False, error=e)
