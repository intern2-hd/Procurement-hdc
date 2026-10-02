from flask import Blueprint
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from sqlalchemy import create_engine, text
import os
import pytz
from datetime import datetime
from core import db, cache
from core.models.app_settings import AppSettings

tally_sync_bp = Blueprint("tally_sync", __name__)


@tally_sync_bp.route("/sync", methods=["POST"], strict_slashes=False)
def sync_tally_data():
    try:
        host = os.environ.get("TALLY_DB_HOST")
        port = os.environ.get("TALLY_DB_PORT", "6543")
        dbname = os.environ.get("TALLY_DB_NAME", "postgres")
        user = os.environ.get("TALLY_DB_USER")
        password = os.environ.get("TALLY_DB_PASSWORD", "")

        # Build connection string
        # Supabase postgresql connection
        conn_str = f"postgresql://{user}:{password}@{host}:{port}/{dbname}"
        engine = create_engine(conn_str)

        with engine.connect() as connection:
            # Get last updated timestamp from config table
            result = connection.execute(text("SELECT * FROM config LIMIT 1"))
            row = result.mappings().first()

            if row:
                raw_val = row.get("value")
                try:
                    # Expected format: '1/10/2026, 1:58:50 am'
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

        # Save the new sync time to AppSettings
        try:
            ts_key = "last_tally_db_sync_time"
            now_str = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()
            setting = AppSettings.query.filter_by(setting_key=ts_key).first()
            if setting:
                setting.setting_value = now_str
            else:
                db.session.add(AppSettings(setting_key=ts_key, setting_value=now_str))
            db.session.commit()
            cache.clear()
        except Exception as ts_err:
            print(f"Warning: Failed to save Tally sync timestamp: {ts_err}")

        return APIResponse.respond(
            {
                "message": f"Tally DB connected successfully. Last updated: {timestamp}",
                "timestamp": str(timestamp),
            },
            200,
        )
    except Exception as e:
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
