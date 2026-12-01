from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required
from sqlalchemy import text
import base64
import os
import re
import pytz
from datetime import datetime
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import serialization
from psycopg2.extras import execute_values
import snowflake.connector
from snowflake.connector import DictCursor
from core import db, cache
from core.models.app_settings import AppSettings

tally_sync_bp = Blueprint("tally_sync", __name__)

from core.apis.procurement.upload_lock import (
    _acquire_upload_lock,
    _release_upload_lock,
)
from core.apis.procurement.open_purchase_order import sync_open_pos_from_tally_rows


def _upsert_app_setting(setting_key: str, setting_value: str) -> None:
    """Update an AppSettings row in-place or stage a new one in the current session."""
    setting = AppSettings.query.filter_by(setting_key=setting_key).first()
    if setting:
        setting.setting_value = setting_value
    else:
        db.session.add(
            AppSettings(setting_key=setting_key, setting_value=setting_value)
        )


def _load_snowflake_private_key_bytes() -> bytes | None:
    """Load and decrypt a PEM private key from SNOWFLAKE_PRIVATE_KEY (PEM or base64) or SNOWFLAKE_PRIVATE_KEY_PATH."""
    raw_key = (os.environ.get("SNOWFLAKE-PRIVATE-KEY") or "").strip()
    key_path = (os.environ.get("SNOWFLAKE-PRIVATE-KEY-PATH") or "").strip()

    pem_bytes = None
    if raw_key:
        if "-----BEGIN" in raw_key:
            pem_bytes = raw_key.replace("\\n", "\n").encode("utf-8")
        else:
            pem_bytes = base64.b64decode(raw_key)
    elif key_path:
        with open(key_path, "rb") as f:
            pem_bytes = f.read()

    if not pem_bytes:
        return None

    passphrase = os.environ.get("SNOWFLAKE-PRIVATE-KEY-PASSPHRASE")
    password = passphrase.encode("utf-8") if passphrase else None
    private_key = serialization.load_pem_private_key(
        pem_bytes, password=password, backend=default_backend()
    )
    return private_key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )


def _get_snowflake_connection():
    """Open a Snowflake connection using SNOWFLAKE_* env vars (key-pair auth preferred)."""
    account = (os.environ.get("SNOWFLAKE-ACCOUNT") or "").strip()
    account = re.sub(r"^https?://", "", account, flags=re.IGNORECASE)
    account = re.sub(r"\.snowflakecomputing\.com.*$", "", account, flags=re.IGNORECASE)

    user = (os.environ.get("SNOWFLAKE-USER") or "").strip()
    database = (os.environ.get("SNOWFLAKE-DATABASE") or "TALLY_DB").strip()
    schema = (os.environ.get("SNOWFLAKE-SCHEMA") or "TALLY_SCHEMA").strip()
    warehouse = (os.environ.get("SNOWFLAKE-WAREHOUSE") or "COMPUTE_WH").strip()
    role = (os.environ.get("SNOWFLAKE-ROLE") or "").strip()

    if not account or not user:
        raise ValueError("SNOWFLAKE-ACCOUNT and SNOWFLAKE-USER must be configured.")

    connect_kwargs = {
        "account": account,
        "user": user,
        "database": database,
        "schema": schema,
        "warehouse": warehouse,
        "login_timeout": 30,
        "network_timeout": 120,
    }
    if role:
        connect_kwargs["role"] = role

    pk_bytes = _load_snowflake_private_key_bytes()
    if pk_bytes:
        connect_kwargs["private_key"] = pk_bytes
    else:
        connect_kwargs["password"] = os.environ.get("SNOWFLAKE-PASSWORD", "")

    return snowflake.connector.connect(**connect_kwargs)


def bulk_sync_tally_data():
    # 1. Concurrency Lock: Prevent multiple users from running this heavy API simultaneously
    if not _acquire_upload_lock("inventory"):
        return HDCoError.bad_request(
            "Sync is already in progress. Please wait a moment and try again."
        )

    try:
        # Reject while the Tally connector is changing the Tally database.
        # A 'syncing' status older than 6 hours is treated as stale (e.g. the connector was stopped mid-sync).
        connector_status_setting = AppSettings.query.filter_by(
            setting_key="Tally connector Sync Status"
        ).first()
        if (
            connector_status_setting
            and connector_status_setting.setting_value == "syncing"
        ):
            is_stale = False
            status_time_setting = AppSettings.query.filter_by(
                setting_key="Tally connector Sync Status Time"
            ).first()
            if status_time_setting and status_time_setting.setting_value:
                try:
                    status_time = datetime.fromisoformat(
                        status_time_setting.setting_value.replace("Z", "+00:00")
                    )
                    is_stale = (
                        datetime.now(pytz.UTC) - status_time
                    ).total_seconds() > 6 * 3600
                except Exception:
                    pass
            if not is_stale:
                return HDCoError.bad_request(
                    "Tally sync is in progress. Please try again after it completes."
                )

        # Check if we actually need to sync
        db_sync_time_setting = AppSettings.query.filter_by(
            setting_key="last_tally_db_sync_time"
        ).first()
        connector_sync_time_setting = AppSettings.query.filter_by(
            setting_key="Tally connector Sync Time"
        ).first()

        db_sync_ms = 0
        if db_sync_time_setting and db_sync_time_setting.setting_value:
            try:
                db_sync_ms = datetime.fromisoformat(
                    db_sync_time_setting.setting_value
                ).timestamp()
            except Exception:
                pass

        conn_sync_ms = 0
        if connector_sync_time_setting and connector_sync_time_setting.setting_value:
            try:
                raw_val = connector_sync_time_setting.setting_value
                parts = raw_val.split(", ")
                if len(parts) == 2:
                    d, m, y = parts[0].split("/")
                    dt = datetime.strptime(
                        f"{d}/{m}/{y}, {parts[1]}", "%d/%m/%Y, %I:%M:%S %p"
                    )
                    conn_sync_ms = (
                        pytz.timezone("Asia/Kolkata").localize(dt).timestamp()
                    )
                else:
                    conn_sync_ms = datetime.fromisoformat(
                        raw_val.replace("Z", "+00:00")
                    ).timestamp()
            except Exception:
                pass

        is_force = request.args.get("force", "").lower() in ["true", "1"] or bool(
            request.is_json
            and request.get_json(silent=True)
            and request.get_json(silent=True).get("force")
        )
        if not is_force and conn_sync_ms > 0 and db_sync_ms >= conn_sync_ms:
            return HDCoError.bad_request(
                "You have already pulled the latest data from Tally."
            )

        # 1. Fetch data from Snowflake Tally DB (rpt_stock_godown, rpt_open_po)
        sf_conn = _get_snowflake_connection()
        try:
            with sf_conn.cursor(DictCursor) as cur:
                # Godown-wise closing stock, pre-computed by the Tally connector after every sync.
                cur.execute(
                    """
                    SELECT sku, godown, closing_quantity
                    FROM rpt_stock_godown
                    """
                )
                tally_rows = [
                    {k.lower(): v for k, v in row.items()} for row in cur.fetchall()
                ]

                # Open purchase-order lines, pre-computed by the Tally connector (rpt_open_po).
                cur.execute(
                    """
                    SELECT order_date, order_no, party_name, item_name, ordered_qty, pending_qty,
                           rate, value, due_on, overdue_days
                    FROM rpt_open_po
                    """
                )
                open_po_rows = [
                    {k.lower(): v for k, v in row.items()} for row in cur.fetchall()
                ]
        finally:
            sf_conn.close()

        # 2. Process and map data in-memory (O(N) operations)
        # Fetch Product map (id, sku, unit_of_measure, type) in a single O(1) bulk fetch
        products_info = (
            db.session.execute(
                text("SELECT id, sku, unit_of_measure, type FROM products")
            )
            .mappings()
            .all()
        )
        product_map = {p["sku"]: p for p in products_info}

        godown_insert_data = []
        target_types = {"raw_material", "packaging", "semi_finished"}
        gujarat_stock = {}  # product_id -> total gujarat closing_quantity

        for row in tally_rows:
            sku = row["sku"]
            if sku in product_map:
                p = product_map[sku]
                pid = p["id"]
                qty = float(row["closing_quantity"])
                godown = row["godown"]

                # Accumulate insert mapping for GodownInventory
                godown_insert_data.append(
                    {
                        "product_id": pid,
                        "uom": p["unit_of_measure"],
                        "qty": qty,
                        "location": godown,
                    }
                )

                # Accumulate Gujarat stock for targeted product types
                if p["type"] in target_types and godown.strip().lower() == "gujarat":
                    gujarat_stock[pid] = gujarat_stock.get(pid, 0.0) + qty

        # 3. Fast Bulk DB Updates
        try:
            # 3.1 Wipe godown_inventory table
            db.session.execute(text("DELETE FROM godown_inventory"))

            # 3.2 Bulk insert new godown inventory
            if godown_insert_data:
                now_utc = datetime.now(pytz.UTC)
                insert_query = """
                    INSERT INTO godown_inventory (product_id, uom, qty, location, last_tally_updated_at)
                    VALUES %s
                """
                insert_tuples = [
                    (d["product_id"], d["uom"], d["qty"], d["location"], now_utc)
                    for d in godown_insert_data
                ]
                raw_conn = db.session.connection().connection
                with raw_conn.cursor() as cursor:
                    execute_values(cursor, insert_query, insert_tuples)

            # 3.3 Reset available_stock to 0 for target types
            db.session.execute(
                text(
                    "UPDATE products SET available_stock = 0 WHERE type IN ('raw_material', 'packaging', 'semi_finished')"
                )
            )

            # 3.4 Update available_stock with Gujarat data
            if gujarat_stock:
                update_query = """
                    UPDATE products AS p
                    SET available_stock = v.qty
                    FROM (VALUES %s) AS v(qty, pid)
                    WHERE p.id = v.pid
                """
                update_tuples = [(qty, pid) for pid, qty in gujarat_stock.items()]
                raw_conn = db.session.connection().connection
                with raw_conn.cursor() as cursor:
                    execute_values(cursor, update_query, update_tuples)

            # 3.5 Open purchase orders: insert new / update existing / close missing
            #     (same rules as the PO bulk upload; committed together with the stock above)
            po_result = sync_open_pos_from_tally_rows(open_po_rows)

            # 3.6 Save sync timestamps (Tally sync + the PO page's "last updated")
            now_str = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()
            for ts_key in ("last_tally_db_sync_time", "last_po_upload_time"):
                _upsert_app_setting(ts_key, now_str)

            db.session.commit()
            cache.clear()
        except Exception as update_err:
            db.session.rollback()
            raise update_err

        return APIResponse.respond(
            {
                "message": (
                    "Tally data updated successfully. Open POs: "
                    f"{po_result['inserted']} new, {po_result['updated']} updated, {po_result['closed']} closed."
                )
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=str(e))
    finally:
        # Always release the lock whether successful or failed
        _release_upload_lock()


@tally_sync_bp.route("/sync", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 7])
def sync_tally_data(user_id, user_role):
    """API endpoint to upload/sync tally data manually from frontend."""
    return bulk_sync_tally_data()


@tally_sync_bp.route("/direct-tally-sync", methods=["POST"], strict_slashes=False)
@tally_sync_bp.route("/direct-sync", methods=["POST"], strict_slashes=False)
@api_key_required
def update_tally_via_api():
    """API endpoint to upload/sync tally data via external API key."""
    return bulk_sync_tally_data()


@tally_sync_bp.route("/connector-status", methods=["POST"], strict_slashes=False)
@api_key_required
def update_connector_status():
    """Update Tally connector sync status and timestamps in AppSettings via API key."""
    try:
        payload = request.get_json(silent=True) or {}
        status = (payload.get("status") or "").strip().lower()
        if status not in ("syncing", "success", "failed"):
            return HDCoError.bad_request(
                "Invalid status. Must be one of: syncing, success, failed."
            )

        status_time_utc = datetime.now(pytz.UTC).isoformat()
        _upsert_app_setting("Tally connector Sync Status", status)
        _upsert_app_setting("Tally connector Sync Status Time", status_time_utc)

        sync_time_ist = None
        if status == "success":
            sync_time_ist = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()
            _upsert_app_setting("Tally connector Sync Time", sync_time_ist)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Tally connector status updated to '{status}'.",
                "status": status,
                "status_time": status_time_utc,
                "sync_time": sync_time_ist,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=str(e))


@tally_sync_bp.route("/last_sync_time", methods=["GET"], strict_slashes=False)
@check_jwt
def get_last_sync_time(user_id, user_role):
    """Retrieve the last Tally DB sync time."""
    try:
        ts_key = "last_tally_db_sync_time"
        setting = AppSettings.query.filter_by(setting_key=ts_key).first()

        connector_time_key = "Tally connector Sync Time"
        connector_time_setting = AppSettings.query.filter_by(
            setting_key=connector_time_key
        ).first()

        connector_status_key = "Tally connector Sync Status"
        connector_status_setting = AppSettings.query.filter_by(
            setting_key=connector_status_key
        ).first()

        return APIResponse.respond(
            {
                "last_sync_time": setting.setting_value if setting else None,
                "tally_connector_sync_time": (
                    connector_time_setting.setting_value
                    if connector_time_setting
                    else None
                ),
                "tally_connector_sync_status": (
                    connector_status_setting.setting_value
                    if connector_status_setting
                    else None
                ),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
