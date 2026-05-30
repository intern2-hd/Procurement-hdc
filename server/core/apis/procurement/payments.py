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
from core.libs import helpers
import logging

from core.models.procurement.payment import Payment
from core.models.user.user import User
from core.apis.procurement.schemas import payment_status_schema, payments_status_schema
from core.libs.sms import send_payment_notification


payment_status_resources = Blueprint("payment_status_resources", __name__)


@helpers.async_task
def notify_vendors_of_payments(app, notification_data):
    """
    Background task to send WhatsApp notifications one by one.
    """
    import time

    with app.app_context():
        for item in notification_data:
            try:
                # Sanitize phone number to integer as per existing patterns
                clean_phone = "".join(filter(str.isdigit, str(item["phone"])))
                if not clean_phone:
                    continue

                logging.info(
                    f"Background task: Sending WhatsApp to {item['name']} ({clean_phone})"
                )
                send_payment_notification(
                    phone_number=int(clean_phone),
                    vendor_name=item["name"],
                    payment_date=item["date"],
                    details_list_str=item["details"],
                    total_amount=item["total"],
                )
                # Small delay to avoid hammering the API
                time.sleep(1)
            except Exception as e:
                logging.error(
                    f"Error in background notification for {item['name']}: {e}"
                )
        logging.info("Background notification task completed.")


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

        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"

        payments = Payment.query.filter(Payment.id.in_(ids)).all()
        if not payments:
            return HDCoError.not_found("No payments found for given IDs.")

        now = helpers.get_ist_now()

        for p in payments:
            allowed = VALID_STATUS_TRANSITIONS.get(p.status, [])
            if new_status not in allowed:
                return HDCoError.bad_request(
                    f"Payment #{p.id} cannot move from '{p.status}' to '{new_status}'."
                )

            old_status = p.status
            p.status = new_status

            # SLA Timestamps
            if new_status == "Reviewed":
                p.reviewed_at = now
            elif new_status == "Approved":
                p.approved_at = now
            elif new_status == "Under Process":
                p.under_process_at = now
            elif new_status == "Closed":
                p.closed_at = now

            p.add_log(
                f"Status changed from '{old_status}' to '{new_status}'",
                user_email=user_email,
            )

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

        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"
        now = helpers.get_ist_now()

        for p in payments:
            old_status = p.status
            p.jb_number = jb_number
            p.status = "Closed"
            p.closed_at = now
            p.add_log(
                f"JB Number set to '{jb_number}'. Status changed from '{old_status}' to 'Closed'",
                user_email=user_email,
            )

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
# UPDATE REMARKS (edit remarks for a single payment)
# ---------------------------------------------------------------------------
@payment_status_resources.route(
    "/update-remarks", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])
def update_payment_remarks(user_id, user_role):
    """
    Update remarks on a single payment and log the change.
    Body: { "id": 123, "remarks": "new remark text" }
    """
    try:
        data = request.json
        payment_id = data.get("id")
        new_remarks = data.get("remarks", "").strip()

        if not payment_id:
            return HDCoError.bad_request("Payment id is required.")

        if len(new_remarks) > 1500:
            return HDCoError.bad_request("Remarks cannot exceed 1500 characters.")

        payment = Payment.query.get(payment_id)
        if not payment:
            return HDCoError.not_found("Payment not found.")

        old_remarks = payment.remarks or ""
        payment.remarks = new_remarks if new_remarks else None

        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"

        if old_remarks != new_remarks:
            log_msg = f"Remarks updated from '{old_remarks[:180]}{'...' if len(old_remarks) > 180 else ''}' to '{new_remarks[:180]}{'...' if len(new_remarks) > 180 else ''}'"
            payment.add_log(log_msg, user_email=user_email)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Remarks updated successfully.",
                "id": payment.id,
                "remarks": payment.remarks,
                "activity_log": payment.activity_log,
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

        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"
        now = helpers.get_ist_now()

        for p in payments:
            old_status = p.status
            p.tally_no = tally_no
            p.status = "Tally Updated"
            p.approved_at = now  # Tally updated acts as approved stage for advances
            p.add_log(
                f"Tally Voucher set to '{tally_no}'. Status changed from '{old_status}' to 'Tally Updated'",
                user_email=user_email,
            )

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
@payment_status_resources.route(
    "/bulk-payment-done", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])
def bulk_set_payment_done_date(user_id, user_role):
    """
    Set Payment Done Date and close multiple payments.
    Body: { "ids": [1,2], "payment_done_date": "2024-05-07", "resolution_map": { "id": vendor_id } }
    """
    try:
        data = request.json
        ids = data.get("ids", [])
        payment_done_date_str = data.get("payment_done_date", "").strip()
        resolution_map = data.get("resolution_map", {})

        if not ids or not payment_done_date_str:
            return HDCoError.bad_request("ids and payment_done_date are required.")

        payment_done_date = format_date(payment_done_date_str)

        if payment_done_date and payment_done_date > datetime.now().date():
            return HDCoError.bad_request("Payment date cannot be in the future.")

        # ensure resolution_map keys are ints
        resolution_map = {int(k): int(v) for k, v in resolution_map.items()}

        payments = Payment.query.filter(
            Payment.id.in_(ids),
            Payment.status == "Under Process",
        ).all()

        if not payments:
            return HDCoError.not_found("No eligible payments found.")

        # --- 1. Vendor Resolution (Re-using logic from download) ---
        all_vendors = User.query.filter(User.role == 6).all()
        vendors_by_name = {}
        vendors_by_id = {}
        for v in all_vendors:
            vendors_by_id[v.id] = v
            if v.name:
                name_key = v.name.strip().lower()
                if name_key not in vendors_by_name:
                    vendors_by_name[name_key] = []
                vendors_by_name[name_key].append(v)

        issues = []
        payments_with_vendors = []

        for p in payments:
            party_name = p.party_name.strip() if p.party_name else ""
            name_key = party_name.lower()
            chosen_vendor = None

            if p.id in resolution_map:
                chosen_vendor = vendors_by_id.get(resolution_map[p.id])
            else:
                matches = vendors_by_name.get(name_key, [])
                if len(matches) == 0:
                    issues.append(
                        {
                            "payment_id": p.id,
                            "party_name": party_name,
                            "issue_type": "missing_vendor",
                            "message": "No vendor found in the system matching this party name.",
                            "candidates": [],
                        }
                    )
                    continue
                elif len(matches) > 1:
                    candidates = [
                        {
                            "id": v.id,
                            "name": v.bene_account_name,
                            "account": v.bene_account_no,
                            "ifsc": v.bene_ifsc,
                        }
                        for v in matches
                    ]
                    issues.append(
                        {
                            "payment_id": p.id,
                            "party_name": party_name,
                            "issue_type": "duplicate_vendor",
                            "message": "Multiple vendors found. Please select one.",
                            "candidates": candidates,
                        }
                    )
                    continue
                else:
                    chosen_vendor = matches[0]

            if not chosen_vendor:
                issues.append(
                    {
                        "payment_id": p.id,
                        "party_name": party_name,
                        "issue_type": "missing_vendor",
                        "message": "Selected vendor could not be found.",
                        "candidates": [],
                    }
                )
                continue

            payments_with_vendors.append((p, chosen_vendor))

        if issues:
            return APIResponse.respond(
                {"status": "needs_resolution", "issues": issues}, 428
            )

        # --- 2. Perform Updates & Group for Notification ---
        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"
        now = helpers.get_ist_now()
        formatted_payment_date = helpers.get_view_date(payment_done_date)

        vendor_grouped_data = {}  # { vendor_id: { vendor: obj, payments: [] } }

        for p, v in payments_with_vendors:
            old_status = p.status
            p.payment_done_date = payment_done_date
            p.status = "Closed"
            p.closed_at = now
            p.add_log(
                f"Payment Done Date set to '{payment_done_date}'. Status changed from '{old_status}' to 'Closed'",
                user_email=user_email,
            )

            if v.id not in vendor_grouped_data:
                vendor_grouped_data[v.id] = {"vendor": v, "payments": []}
            vendor_grouped_data[v.id]["payments"].append(p)

        db.session.commit()

        # --- 3. Send Notifications in Background ---
        notification_data = []
        for v_id, group in vendor_grouped_data.items():
            vendor = group["vendor"]
            group_payments = group["payments"]

            if not vendor.phone_number:
                continue

            # Construct details list
            details_parts = []
            total_sum = 0
            for idx, p in enumerate(group_payments, 1):
                amt = float(p.amount)
                total_sum += amt
                if p.payment_type == "Advance":
                    label = f"Advance against PO: {p.po_number or 'N/A'}"
                else:
                    label = f"Invoice {p.ref_no or 'N/A'}"

                # Numbering them to make the single-line paragraph more readable
                details_parts.append(
                    f"{idx}. {label.replace(',', ' ')}: \u20b9{amt:.0f}"
                )

            count = len(group_payments)
            type_label = "Payments" if count > 1 else "Payment"
            details_str = f"({count} {type_label}) | " + " | ".join(
                details_parts
            ).replace(",", " ")

            notification_data.append(
                {
                    "phone": vendor.phone_number,
                    "name": vendor.name.replace(",", " "),
                    "date": formatted_payment_date,
                    "details": details_str,
                    "total": f"{total_sum:.0f}",
                }
            )

        if notification_data:
            logging.info(
                f"Triggering background notifications for {len(notification_data)} vendors: {[n['name'] for n in notification_data]}"
            )
            notify_vendors_of_payments(notification_data)

        return APIResponse.respond(
            {
                "message": f"{len(payments)} payment(s) closed. Notifications are being sent in the background."
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=True)


# ---------------------------------------------------------------------------
# DOWNLOAD + MARK UNDER PROCESS
# ---------------------------------------------------------------------------
@payment_status_resources.route("/download", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10])
def download_approved_payments(user_id, user_role):
    """
    Downloads approved Ref No (PurchaseBooking) + Tally Updated Advance payments as Excel.
    Sets their status to 'Under Process' so they are not downloaded again.
    """
    try:
        data = request.get_json(silent=True) or {}
        selected_ids = data.get("ids", [])
        resolution_map = data.get("resolution_map", {})  # { payment_id: vendor_id }
        # ensure keys are ints
        resolution_map = {int(k): int(v) for k, v in resolution_map.items()}

        query = Payment.query.filter(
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

        if selected_ids:
            query = query.filter(Payment.id.in_(selected_ids))

        eligible = query.order_by(Payment.due_date.asc()).all()

        if not eligible:
            return APIResponse.respond(
                {"message": "No eligible payments to download."}, 204
            )

        # 1. Fetch all vendors and group by lowercase name
        from core.models.user.user import User

        all_vendors = User.query.filter(User.role == 6).all()
        vendors_by_name = {}
        vendors_by_id = {}
        for v in all_vendors:
            vendors_by_id[v.id] = v
            if v.name:
                name_key = v.name.strip().lower()
                if name_key not in vendors_by_name:
                    vendors_by_name[name_key] = []
                vendors_by_name[name_key].append(v)

        issues = []
        payments_to_process = []

        # 2. Map and Validate each payment
        for p in eligible:
            party_name = p.party_name.strip() if p.party_name else ""
            name_key = party_name.lower()
            chosen_vendor = None

            if p.id in resolution_map:
                chosen_vendor = vendors_by_id.get(resolution_map[p.id])
            else:
                matches = vendors_by_name.get(name_key, [])
                if len(matches) == 0:
                    issues.append(
                        {
                            "payment_id": p.id,
                            "party_name": party_name,
                            "issue_type": "missing_vendor",
                            "message": "No vendor found in the system matching this party name.",
                            "candidates": [],
                        }
                    )
                    continue
                elif len(matches) > 1:
                    candidates = [
                        {
                            "id": v.id,
                            "name": v.bene_account_name,
                            "account": v.bene_account_no,
                            "ifsc": v.bene_ifsc,
                        }
                        for v in matches
                    ]
                    issues.append(
                        {
                            "payment_id": p.id,
                            "party_name": party_name,
                            "issue_type": "duplicate_vendor",
                            "message": "Multiple vendors found with this name. Please select one.",
                            "candidates": candidates,
                        }
                    )
                    continue
                else:
                    chosen_vendor = matches[0]

            if not chosen_vendor:
                # Fallback if resolution map had invalid ID
                issues.append(
                    {
                        "payment_id": p.id,
                        "party_name": party_name,
                        "issue_type": "missing_vendor",
                        "message": "Selected vendor could not be found.",
                        "candidates": [],
                    }
                )
                continue

            # Validate bank details
            if not chosen_vendor.bene_account_no or not chosen_vendor.bene_ifsc:
                issues.append(
                    {
                        "payment_id": p.id,
                        "party_name": party_name,
                        "issue_type": "missing_bank_details",
                        "message": f"Vendor '{chosen_vendor.name}' is missing Account No. or IFSC code.",
                        "candidates": [],
                    }
                )
                continue

            payments_to_process.append((p, chosen_vendor))

        if issues:
            return APIResponse.respond(
                {"status": "needs_resolution", "issues": issues}, 428
            )

        # 3. Generate ICICI Format Excel (Grouped by Account Number)
        import io
        import pandas as pd
        from datetime import datetime as dt

        download_date = dt.now().strftime("%d-%m-%Y")

        # We group by beneficiary account number to avoid multiple transfers to the same vendor
        grouped_payments = {}
        for p, v in payments_to_process:
            acc_no = str(v.bene_account_no).strip()
            if acc_no not in grouped_payments:
                grouped_payments[acc_no] = {"vendor": v, "total_amount": 0.0}
            grouped_payments[acc_no]["total_amount"] += float(p.amount)

        rows = []
        for acc_no, data in grouped_payments.items():
            v = data["vendor"]
            total_amt = data["total_amount"]
            rows.append(
                {
                    "PYMT_PROD_TYPE_CODE": "PAB_VENDOR",
                    "PYMT_MODE": v.payment_mode or "NEFT",
                    "DEBIT_ACC_NO": "002405031661",
                    "BNF_NAME": v.bene_account_name,
                    "BENE_ACC_NO": acc_no,
                    "BENE_IFSC": v.bene_ifsc,
                    "AMOUNT": round(total_amt, 2),
                    "DEBIT_NARR": "",
                    "CREDIT_NARR": "",
                    "MOBILE_NUM": "",
                    "EMAIL_ID": "",
                    "REMARK": "",
                    "PYMT_DATE": download_date,
                    "REF_NO": "",
                    "ADDL_INFO1": "",
                    "ADDL_INFO2": "",
                    "ADDL_INFO3": "",
                    "ADDL_INFO4": "",
                    "ADDL_INFO5": "",
                }
            )

        df = pd.DataFrame(rows)

        # Mark all as Under Process
        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"
        now = helpers.get_ist_now()

        for p, v in payments_to_process:
            old_status = p.status
            p.status = "Under Process"
            p.under_process_at = now
            p.add_log(
                f"Payment downloaded. Status changed from '{old_status}' to 'Under Process'",
                user_email=user_email,
            )
        db.session.commit()

        buf = io.BytesIO()
        df.to_excel(buf, index=False)
        buf.seek(0)

        from flask import send_file

        filename = f"bulkicpayment {dt.now().strftime('%d%m%y')}.xlsx"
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
            df = pd.read_excel(file, header=None)
        else:
            df = pd.read_csv(file, header=None)

        if df.empty:
            return APIResponse.respond({"message": "The uploaded file is empty."}, 200)

        # Find the row index that contains 'date' and 'ref'
        header_idx = -1
        for i, row in df.iterrows():
            row_str = " ".join(str(val).lower() for val in row.values)
            if "date" in row_str and "ref" in row_str:
                header_idx = i
                break

        if header_idx == -1:
            return HDCoError.bad_request(
                "Could not find the header row containing 'Date' and 'Ref. No.'"
            )

        # Set the columns to the found header row
        df.columns = df.iloc[header_idx].astype(str).str.strip().str.lower()

        # Data starts below the header row
        data_start_idx = header_idx + 1

        # Check if the next row is a continuation of the header (like 'Amount' under 'Pending')
        if data_start_idx < len(df):
            next_row_str = " ".join(
                str(val).lower() for val in df.iloc[data_start_idx].values
            )
            if "amount" in next_row_str or "by days" in next_row_str:
                data_start_idx += 1

        # Slice the dataframe to only include the data rows
        df = df.iloc[data_start_idx:].reset_index(drop=True)

        # --- 2. Normalize Headers ---
        HEADER_MAP = {
            "date": "date",
            "ref. no.": "ref_no",
            "ref_no": "ref_no",
            "party's name": "party_name",
            "party_name": "party_name",
            "amount": "amount",
            "pending": "amount",  # Mapping 'Pending' to 'amount'
            "due on": "due_date",
            "due_date": "due_date",
        }

        def normalize_header(h):
            return HEADER_MAP.get(str(h).strip().lower(), str(h).strip().lower())

        df.columns = [normalize_header(col) for col in df.columns]

        # --- 3. Validate Required Columns ---
        expected_columns = [
            "date",
            "ref_no",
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

        # Hardcode Nature of Expense to N/A as it's missing in the new format
        df["nature_of_expense"] = "N/A"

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

        # Filter to only expected columns + calculated ones to avoid extra trash from Excel (like NaN in 'Overdue' column)
        relevant_columns = expected_columns + [
            "due_by_days",
            "nature_of_expense",
            "payment_type",
            "status",
        ]
        # Keep only existing columns from the list
        final_cols = [c for c in relevant_columns if c in df.columns]
        df = df[final_cols]

        # Convert all NaN to None (null in JSON) to avoid serialization errors
        df = df.where(pd.notnull(df), None)

        records_from_file = df.to_dict(orient="records")

        # --- 5. Dry Run Comparison ---
        existing_payments = (
            db.session.query(Payment)
            .filter(Payment.payment_type == "PurchaseBooking")
            .all()
        )

        existing_map = {}
        for p in existing_payments:
            key = (str(p.ref_no).strip().lower(), str(p.party_name).strip().lower())
            if key not in existing_map:
                existing_map[key] = []
            existing_map[key].append(p)

        new_entries = []
        conflicts = []
        exact_matches = 0

        for record in records_from_file:
            key = (
                str(record["ref_no"]).strip().lower(),
                str(record["party_name"]).strip().lower(),
            )

            # Serialize dates so they can be JSON dumped
            record["date"] = str(record["date"])
            record["due_date"] = str(record["due_date"])

            if key not in existing_map:
                new_entries.append(record)
            else:
                # Check for exact matches
                is_exact = False
                matched_db_record = existing_map[key][0]

                for db_p in existing_map[key]:
                    # convert strings back for accurate comparison
                    if (
                        str(db_p.date) == record["date"]
                        and str(db_p.due_date) == record["due_date"]
                        and float(db_p.amount) == float(record["amount"])
                    ):
                        is_exact = True
                        break

                if is_exact:
                    exact_matches += 1
                else:
                    conflicts.append(
                        {
                            "file_data": record,
                            "db_data": {
                                "id": matched_db_record.id,
                                "date": str(matched_db_record.date),
                                "due_date": str(matched_db_record.due_date),
                                "amount": float(matched_db_record.amount),
                                "status": matched_db_record.status,
                            },
                        }
                    )

        return APIResponse.respond(
            {
                "status": "needs_confirmation",
                "new_entries": new_entries,
                "conflicts": conflicts,
                "exact_matches": exact_matches,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"Error during payment upload preview: {e}")
        return HDCoError.server_error(error=e, rollback_db=True)


@payment_status_resources.route(
    "/upload-confirm", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])
def upload_payments_confirm(user_id, user_role):
    """
    Executes the confirmed changes from the pendency sheet upload.
    Accepts lists of new entries to insert and specific existing records to update.
    """
    try:
        data = request.json
        new_entries = data.get("new_entries", [])
        updates = data.get("updates", [])

        user = User.query.get(user_id)
        user_email = user.email if user else f"User {user_id}"
        timestamp = helpers.get_ist_now()
        init_log = f"[{timestamp}] Created via sheet upload (by {user_email})"

        # Insert new entries
        if new_entries:
            for entry in new_entries:
                entry["date"] = format_date(entry["date"])
                entry["due_date"] = format_date(entry["due_date"])
                # Recalculate due_by_days
                if entry["due_date"]:
                    delta = datetime.now().date() - entry["due_date"]
                    entry["due_by_days"] = delta.days
                else:
                    entry["due_by_days"] = 0

                # Add initial log
                entry["activity_log"] = init_log

            db.session.bulk_insert_mappings(Payment, new_entries)

        # Perform updates
        if updates:
            for update in updates:
                file_data = update.get("file_data", {})
                db_data = update.get("db_data", {})
                db_id = db_data.get("id") or update.get("id")

                p = Payment.query.get(db_id)
                if p:
                    # Determine changes for remarks
                    changes = []

                    try:
                        old_amt = float(p.amount) if p.amount is not None else 0.0
                        new_amt = float(file_data.get("amount", 0.0))
                        if old_amt != new_amt:
                            changes.append(f"Amt {old_amt}->{new_amt}")
                    except ValueError:
                        pass

                    old_date = str(p.date) if p.date else "None"
                    new_date = str(file_data.get("date", ""))
                    if old_date != new_date:
                        changes.append(f"Date {old_date}->{new_date}")

                    old_due = str(p.due_date) if p.due_date else "None"
                    new_due = str(file_data.get("due_date", ""))
                    if old_due != new_due:
                        changes.append(f"Due {old_due}->{new_due}")

                    if changes:
                        update_msg = (
                            f"Data updated from sheet upload: {', '.join(changes)}"
                        )
                        p.add_log(update_msg, user_email=user_email)

                        # Add summary to remarks as requested
                        summary_msg = f"Data updated through upload ({datetime.now().strftime('%d/%b')})"
                        if p.remarks:
                            if "Data updated through upload" not in p.remarks:
                                p.remarks = f"{p.remarks.strip()}\n{summary_msg}"
                        else:
                            p.remarks = summary_msg

                    # Apply updates
                    p.amount = file_data.get("amount", 0)
                    p.date = format_date(file_data.get("date"))
                    p.due_date = format_date(file_data.get("due_date"))
                    if p.due_date:
                        delta = datetime.now().date() - p.due_date
                        p.due_by_days = delta.days
                    else:
                        p.due_by_days = 0

        db.session.commit()
        _save_last_payment_upload_time()

        return APIResponse.respond(
            {
                "message": "Payments processed successfully.",
                "inserted": len(new_entries),
                "updated": len(updates),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"Error during payment confirm: {e}")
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
