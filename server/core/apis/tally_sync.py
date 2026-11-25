from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool
import os
import pytz
from datetime import datetime
from psycopg2.extras import execute_values
from core import db, cache
from core.models.app_settings import AppSettings

tally_sync_bp = Blueprint("tally_sync", __name__)

from core.apis.procurement.upload_lock import (
    _acquire_upload_lock,
    _release_upload_lock,
)
from core.models.procurement.godown_inventory import GodownInventory
from core.apis.procurement.open_purchase_order import sync_open_pos_from_tally_rows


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
                    conn_sync_ms = dt.timestamp()
                else:
                    conn_sync_ms = datetime.fromisoformat(raw_val).timestamp()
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

        host = os.environ.get("TALLY_DB_HOST")
        port = os.environ.get("TALLY_DB_PORT", "6543")
        dbname = os.environ.get("TALLY_DB_NAME", "postgres")
        user = os.environ.get("TALLY_DB_USER")
        password = os.environ.get("TALLY_DB_PASSWORD", "")

        conn_str = f"postgresql://{user}:{password}@{host}:{port}/{dbname}"
        # NullPool: the connection is closed when the `with` block ends (no idle pools left per request)
        engine = create_engine(conn_str, poolclass=NullPool)

        # 1. Fetch data from Tally DB
        with engine.connect() as connection:
            # Godown-wise closing stock, pre-computed by the Tally connector after every sync
            # (tally_connector/report-tables.sql). Matches Tally's godown closing stock, sign included.
            tally_query = text(
                """
            SELECT sku, godown, closing_quantity
            FROM rpt_stock_godown
            """
            )
            tally_result = connection.execute(tally_query)
            tally_rows = tally_result.mappings().all()

            # Open purchase-order lines, pre-computed by the Tally connector (rpt_open_po).
            # All open lines, including those not yet due; matches Tally's Purchase Orders Outstanding.
            open_po_rows = (
                connection.execute(
                    text(
                        """
                    SELECT order_date, order_no, party_name, item_name, ordered_qty, pending_qty,
                           rate, value, due_on, overdue_days
                    FROM rpt_open_po
                    """
                    )
                )
                .mappings()
                .all()
            )

            # Get timestamp config
            result = connection.execute(text("SELECT * FROM config LIMIT 1"))
            config_row = result.mappings().first()
            if config_row:
                raw_val = config_row.get("value")
                try:
                    dt = datetime.strptime(raw_val, "%d/%m/%Y, %I:%M:%S %p")
                    timestamp = (
                        dt.strftime("%d-%b %Y, %I:%M:%S %p")
                        .replace("AM", "am")
                        .replace("PM", "pm")
                    )
                except Exception:
                    timestamp = str(raw_val)
            else:
                timestamp = "No config found"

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
                setting = AppSettings.query.filter_by(setting_key=ts_key).first()
                if setting:
                    setting.setting_value = now_str
                else:
                    db.session.add(
                        AppSettings(setting_key=ts_key, setting_value=now_str)
                    )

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
