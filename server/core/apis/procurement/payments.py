from core import db
from flask import Blueprint, request, jsonify
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from sqlalchemy import or_
import pandas as pd
from datetime import datetime
from core.models.app_settings import AppSettings
import re
import pytz

from core.models.procurement.payment import Payment
from core.apis.procurement.schemas import payment_status_schema, payments_status_schema


payment_status_resources = Blueprint("payment_status_resources", __name__)


def _save_last_payment_upload_time():
    """Saves the current timestamp for the last payment status upload."""
    try:
        key = "last_payment_upload_time"
        ist = pytz.timezone("Asia/Kolkata")
        now_str = datetime.now(ist).isoformat()

        setting = db.session.query(AppSettings).filter_by(setting_key=key).first()

        if setting:
            setting.setting_value = now_str
        else:
            db.session.add(AppSettings(setting_key=key, setting_value=now_str))

        db.session.commit()
        # No cache clearing needed here, as the model provided does not use Flask-Caching.
        print("✅ Saved last payment upload time.")
    except Exception as e:
        db.session.rollback()
        print(f"⚠️ Error saving payment upload time: {e}")


@payment_status_resources.route("/due_and_paid", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def get_payments_for_management(user_id, user_role):
    """
    Fetches payment records categorized for 'New', 'Overdue', and 'Closed' tabs,
    suitable for a payment management page.
    """
    try:
        # 1. New Payments (Pending & Not Overdue)
        # Logic: status = 'Pending' AND (due_by_days IS NULL OR due_by_days <= 0)
        new_payments_query = Payment.query.filter(
            Payment.status == "Pending",
            or_(Payment.due_by_days.is_(None), Payment.due_by_days <= 0),
        ).order_by(Payment.due_date.asc())

        # 2. Overdue Payments (Pending & Overdue)
        # Logic: status = 'Pending' AND due_by_days > 0
        overdue_payments_query = Payment.query.filter(
            Payment.status == "Pending", Payment.due_by_days > 0
        ).order_by(Payment.due_date.asc())

        # 3. Closed Payments (Paid)
        # Logic: status = 'Paid'
        closed_payments_query = Payment.query.filter(Payment.status == "Paid").order_by(
            Payment.updated_at.desc()
        )

        # Fetch and serialize all queries
        response_data = {
            "new": payments_status_schema.dump(new_payments_query.all()),
            "overdue": payments_status_schema.dump(overdue_payments_query.all()),
            "closed": payments_status_schema.dump(closed_payments_query.all()),
        }

        # Check for 204. If ALL lists are empty, return 204.
        has_data = any(len(data) > 0 for data in response_data.values())
        if not has_data:
            return APIResponse.respond({}, 204)

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        db.session.rollback()
        print(f"Error fetching payment status summary: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


@payment_status_resources.route(
    "/<int:payment_id>/approval", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])
def toggle_payment_approval(user_id, user_role, payment_id):
    """
    Toggles the boolean 'approval' status for a specific payment.
    Expects JSON body: {"approval": true/false}
    """
    try:
        data = request.json
        new_approval_status = data.get("approval")

        if new_approval_status is None or not isinstance(new_approval_status, bool):
            return HDCoError.bad_request("Boolean 'approval' status is required.")

        payment = Payment.query.get(payment_id)
        if not payment:
            return HDCoError.not_found("Payment record not found.")

        # Update the approval status
        payment.approval = new_approval_status
        db.session.commit()

        # Return the updated record (optional, but helpful for frontend synchronization)
        return APIResponse.respond(payment_status_schema.dump(payment), 200)

    except Exception as e:
        db.session.rollback()
        print(f"Error toggling payment approval: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


@payment_status_resources.route(
    "/<int:payment_id>/utr", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 7, 10])
def record_utr_and_close_payment(user_id, user_role, payment_id):
    """
    Records the UTR, marking the payment as 'Paid' (Closed).
    Expects JSON body: {"utr": "YOUR_UTR_NUMBER"}
    """
    try:
        data = request.json
        utr_number = data.get("utr")

        if not utr_number or not isinstance(utr_number, str) or not utr_number.strip():
            return HDCoError.bad_request("A valid UTR string is required.")

        payment = Payment.query.get(payment_id)
        if not payment:
            return HDCoError.not_found("Payment record not found.")

        if not payment.approval:
            return HDCoError.bad_request(
                "Payment must be Approved before recording the UTR."
            )

        # Check if the payment is already closed (optional guardrail)
        if payment.status == "Paid":
            return HDCoError.bad_request("Payment is already marked as Paid (Closed).")

        # Update the UTR and Status
        payment.utr = utr_number.strip()
        payment.status = "Paid"  # Sets the status to closed
        db.session.commit()

        # Return the updated record
        return APIResponse.respond(payment_status_schema.dump(payment), 200)

    except Exception as e:
        db.session.rollback()
        print(f"Error recording UTR and closing payment: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


# --- Helper for date parsing ---
def format_date(value):
    if pd.isna(value) or str(value).strip() == "":
        return None
    # Handles formats like '08-Nov-25' or '2025-11-08'
    try:
        # Let pandas handle the conversion, it's robust
        dt = pd.to_datetime(value, errors="coerce")
        # NOTE: dt.date() returns a Python datetime.date object.
        # We will convert it back to a Pandas Datetime object later for the .dt accessor.
        return dt.date() if pd.notna(dt) else None
    except Exception:
        return None


@payment_status_resources.route("/upload", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def upload_payments(user_id, user_role):
    """
    Handles bulk upload of payment data from a CSV/Excel file.
    - Deletes all existing 'Pending' payments of type 'PurchaseBooking'.
    - Inserts all rows from the uploaded sheet as new records.
    """
    if "file" not in request.files:
        return HDCoError.bad_request("No file was uploaded.")

    file = request.files["file"]
    file_name = file.filename.lower()

    if not (file_name.endswith(".xlsx") or file_name.endswith(".csv")):
        return HDCoError.bad_request(
            "Unsupported file type. Please upload .xlsx or .csv"
        )

    try:
        # --- 1. Read and Validate File ---
        if file_name.endswith(".xlsx"):
            df = pd.read_excel(file)
        else:
            df = pd.read_csv(file)

        if df.empty:
            return APIResponse.respond({"message": "The uploaded file is empty."}, 200)

        # --- 2. Normalize Headers ---
        HEADER_MAP = {
            "date": "date",
            "ref. no.": "ref_no",
            "nature of expense": "nature_of_expense",
            "party's name": "party_name",
            "amount": "amount",
            "due on": "due_date",
        }

        def normalize_header(h):
            return HEADER_MAP.get(str(h).strip().lower(), str(h).strip().lower())

        df.columns = [normalize_header(col) for col in df.columns]

        # --- 3. Validate Required Columns ---
        expected_columns = [
            "date",
            "ref_no",
            "nature_of_expense",
            "party_name",
            "amount",
            "due_date",
        ]
        missing_columns = [col for col in expected_columns if col not in df.columns]

        if missing_columns:
            return HDCoError.unprocessable_entity(
                f"Missing required columns: {', '.join(missing_columns)}"
            )

        # --- 4. Clean and Prepare Data ---
        df.dropna(subset=expected_columns, how="any", inplace=True)
        if df.empty:
            return APIResponse.respond(
                {"message": "No valid rows found after cleaning."}, 200
            )

        df["date"] = df["date"].apply(format_date)
        df["due_date"] = df["due_date"].apply(format_date)
        df["ref_no"] = df["ref_no"].astype(str).str.strip()
        df["nature_of_expense"] = df["nature_of_expense"].astype(str).str.strip()
        df["party_name"] = df["party_name"].astype(str).str.strip()
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce").fillna(0.0)

        # Add hardcoded values
        df["payment_type"] = "PurchaseBooking"
        df["status"] = "Pending"
        df["approval"] = False

        # Calculate due_by_days (Days OVERDUE. Positive = Overdue, Negative = Days remaining)
        today_dt = pd.to_datetime(datetime.now().date())

        # Convert df["due_date"] (which currently holds Python datetime.date objects)
        # into a proper Pandas Datetime Series (datetime64[ns]) before subtraction
        due_date_dt = pd.to_datetime(df["due_date"], errors="coerce")

        # Now, perform the subtraction. This yields a Timedelta Series, which supports .dt.days.
        # This calculates: (Today's Date - Due Date) = Days Overdue
        df["due_by_days"] = (today_dt - due_date_dt).dt.days

        # Filter out any rows that failed date/amount conversion
        # Use the original date/due_date column with Python date objects for dropna
        df.dropna(subset=["date", "due_date", "amount"], inplace=True)

        if df.empty:
            return APIResponse.respond(
                {"message": "No valid data to process after cleaning."}, 200
            )

            # --- 5. Database Transaction: Delete and Insert ---
        records_to_insert = df.to_dict(orient="records")
        inserted_count = len(records_to_insert)

        # Step A: Delete existing pending purchase bookings
        deleted_count = (
            db.session.query(Payment)
            .filter(
                Payment.status == "Pending",
                Payment.payment_type == "PurchaseBooking",
            )
            .delete(synchronize_session=False)
        )

        # Step B: Bulk insert new records if any exist
        if records_to_insert:
            db.session.bulk_insert_mappings(Payment, records_to_insert)

        # Commit the transaction managed by Flask-SQLAlchemy
        db.session.commit()
        _save_last_payment_upload_time()

        return APIResponse.respond(
            {
                "message": "Payments uploaded successfully.",
                "deleted": deleted_count,
                "inserted": inserted_count,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"Error during payment upload: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


@payment_status_resources.route("/last_upload_time", methods=["GET"])
@check_jwt
@role_required([1, 2, 7, 10])
def get_last_payment_upload_time(user_id, user_role):
    """API endpoint to retrieve the last Payment upload time."""

    # 1. Look up the setting directly in the database
    setting = (
        db.session.query(AppSettings)
        .filter_by(setting_key="last_payment_upload_time")
        .first()
    )

    # 2. Extract the value
    last_upload_time = setting.setting_value if setting else None

    # 3. Return the JSON response
    return jsonify({"last_upload_time": last_upload_time})
