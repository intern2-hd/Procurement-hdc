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
        # New: Pending (Advance + Ref No only)
        new_payments_query = Payment.query.filter(
            Payment.status == "Pending",
            Payment.payment_type.in_(["Advance", "PurchaseBooking"]),
        ).order_by(Payment.due_date.asc())

        # Reviewed
        reviewed_payments_query = Payment.query.filter(
            Payment.status == "Reviewed",
        ).order_by(Payment.due_date.asc())

        # Approved (includes Tally Updated — both shown in same tab)
        approved_payments_query = Payment.query.filter(
            Payment.status.in_(["Approved", "Tally Updated"]),
        ).order_by(Payment.due_date.asc())

        # Under Process
        under_process_query = Payment.query.filter(
            Payment.status == "Under Process",
        ).order_by(Payment.due_date.asc())

        # Closed
        closed_payments_query = Payment.query.filter(
            Payment.status == "Closed",
        ).order_by(Payment.updated_at.desc())

        response_data = {
            "new": payments_status_schema.dump(new_payments_query.all()),
            "reviewed": payments_status_schema.dump(reviewed_payments_query.all()),
            "approved": payments_status_schema.dump(approved_payments_query.all()),
            "under_process": payments_status_schema.dump(under_process_query.all()),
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


# Removed: toggle_payment_approval (approval boolean removed)
# Status is now managed exclusively via status enum transitions.


# ---------------------------------------------------------------------------
# BULK STATUS UPDATE
# ---------------------------------------------------------------------------
VALID_STATUS_TRANSITIONS = {
    "Pending": ["Reviewed"],
    "Reviewed": ["Approved"],
    "Approved": [
        "Tally Updated",
        "Under Process",
    ],  # Advance->Tally Updated, RefNo->Under Process
    "Tally Updated": ["Under Process"],
    "Under Process": ["Closed"],
}


@payment_status_resources.route("/bulk-status", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def bulk_update_status(user_id, user_role):
    """
    Bulk update payment status.
    Body: { "ids": [1,2,3], "new_status": "Reviewed" }
    """
    try:
        data = request.json
        ids = data.get("ids", [])
        new_status = data.get("new_status")

        if not ids or not new_status:
            return HDCoError.bad_request("ids and new_status are required.")

        # Hard requirement: Only role 7 or user_id 8 can mark as Approved
        if new_status == "Approved" and user_role != 7 and user_id != 8:
            return HDCoError.forbidden("Only user Vivek or Dev can approve payments.")

        payments = Payment.query.filter(Payment.id.in_(ids)).all()
        if not payments:
            return HDCoError.not_found("No payments found for given IDs.")

        for p in payments:
            allowed = VALID_STATUS_TRANSITIONS.get(p.status, [])
            if new_status not in allowed:
                return HDCoError.bad_request(
                    f"Payment #{p.id} cannot move from '{p.status}' to '{new_status}'."
                )
            p.status = new_status

        db.session.commit()
        return APIResponse.respond(
            {"message": f"{len(payments)} payment(s) updated to '{new_status}'."}, 200
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


# ---------------------------------------------------------------------------
# BULK JB NUMBER (Imprest → Closed)
# ---------------------------------------------------------------------------
@payment_status_resources.route("/bulk-jb", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def bulk_set_jb_number(user_id, user_role):
    """
    Set JB number on multiple Imprest payments and mark them Closed.
    Body: { "ids": [1,2], "jb_number": "JB-2024-001" }
    """
    try:
        data = request.json
        ids = data.get("ids", [])
        jb_number = data.get("jb_number", "").strip()

        if not ids or not jb_number:
            return HDCoError.bad_request("ids and jb_number are required.")

        payments = Payment.query.filter(
            Payment.id.in_(ids),
            Payment.payment_type == "Imprest",
            Payment.status == "Approved",
        ).all()

        if not payments:
            return HDCoError.not_found("No eligible Imprest payments found.")

        for p in payments:
            p.jb_number = jb_number
            p.status = "Closed"

        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"{len(payments)} Imprest payment(s) closed with JB# {jb_number}."
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


# ---------------------------------------------------------------------------
# BULK TALLY NUMBER (Advance → Tally Updated)
# ---------------------------------------------------------------------------
@payment_status_resources.route("/bulk-tally", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def bulk_set_tally_number(user_id, user_role):
    """
    Set tally voucher number on multiple Advance payments and mark them Tally Updated.
    Body: { "ids": [1,2], "tally_no": "TLY-001" }
    """
    try:
        data = request.json
        ids = data.get("ids", [])
        tally_no = data.get("tally_no", "").strip()

        if not ids or not tally_no:
            return HDCoError.bad_request("ids and tally_no are required.")

        payments = Payment.query.filter(
            Payment.id.in_(ids),
            Payment.payment_type == "Advance",
            Payment.status == "Approved",
        ).all()

        if not payments:
            return HDCoError.not_found("No eligible Advance payments found.")

        for p in payments:
            p.tally_no = tally_no
            p.status = "Tally Updated"

        db.session.commit()
        return APIResponse.respond(
            {"message": f"{len(payments)} Advance payment(s) marked as Tally Updated."},
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


# ---------------------------------------------------------------------------
# BULK UTR + CLOSE  (Under Process → Closed)
# ---------------------------------------------------------------------------
@payment_status_resources.route("/bulk-utr", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def bulk_set_utr(user_id, user_role):
    """
    Set UTR and close multiple payments.
    Body: { "ids": [1,2], "utr": "UTR123456" }
    """
    try:
        data = request.json
        ids = data.get("ids", [])
        utr = data.get("utr", "").strip()

        if not ids or not utr:
            return HDCoError.bad_request("ids and utr are required.")

        payments = Payment.query.filter(
            Payment.id.in_(ids),
            Payment.status == "Under Process",
        ).all()

        if not payments:
            return HDCoError.not_found("No eligible payments found.")

        for p in payments:
            p.utr = utr
            p.status = "Closed"

        db.session.commit()
        return APIResponse.respond(
            {"message": f"{len(payments)} payment(s) closed with UTR {utr}."}, 200
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


# ---------------------------------------------------------------------------
# DOWNLOAD + MARK UNDER PROCESS
# ---------------------------------------------------------------------------
@payment_status_resources.route("/download", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def download_approved_payments(user_id, user_role):
    """
    Downloads approved Ref No (PurchaseBooking) + Tally Updated Advance payments as Excel.
    Sets their status to 'Under Process' so they are not downloaded again.
    """
    try:
        eligible = (
            Payment.query.filter(
                db.or_(
                    db.and_(
                        Payment.payment_type == "PurchaseBooking",
                        Payment.status == "Approved",
                    ),
                    db.and_(
                        Payment.payment_type == "Advance",
                        Payment.status == "Tally Updated",
                    ),
                )
            )
            .order_by(Payment.due_date.asc())
            .all()
        )

        if not eligible:
            return APIResponse.respond(
                {"message": "No eligible payments to download."}, 204
            )

        import io
        import pandas as pd

        rows = []
        for p in eligible:
            rows.append(
                {
                    "Date": str(p.date),
                    "PO / Ref No": p.po_number or p.ref_no or "",
                    "Type": p.payment_type,
                    "Party Name": p.party_name,
                    "Nature of Expense": p.nature_of_expense,
                    "Due Date": str(p.due_date),
                    "Amount": float(p.amount),
                    "Tally No": p.tally_no or "",
                    "Remarks": p.remarks or "",
                }
            )

        df = pd.DataFrame(rows)

        # Mark all as Under Process
        for p in eligible:
            p.status = "Under Process"
        db.session.commit()

        buf = io.BytesIO()
        df.to_excel(buf, index=False)
        buf.seek(0)

        from flask import send_file
        from datetime import datetime as dt

        filename = f"payments_{dt.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        return send_file(
            buf,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )
    except Exception as e:
        db.session.rollback()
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

        # Add hardcoded values — PurchaseBooking always starts Pending
        df["payment_type"] = "PurchaseBooking"
        df["status"] = "Pending"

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

        # Step A: Delete all non-Closed PurchaseBooking rows (Pending, Reviewed, Approved, Under Process)
        deleted_count = (
            db.session.query(Payment)
            .filter(
                Payment.payment_type == "PurchaseBooking",
                Payment.status != "Closed",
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
