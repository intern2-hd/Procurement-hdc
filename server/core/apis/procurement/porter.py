import os
import datetime
from uuid import uuid4
from werkzeug.utils import secure_filename
from flask import Blueprint, request
from core import app, db
from core.libs import helpers
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.azure_blob import optimize_and_upload, get_sas_url, delete_blob
from core.models.procurement.porter import Porter, PorterReceipt
from core.libs.porter_email import (
    send_porter_closed_email_async,
    send_bulk_porter_closed_emails_async,
)

# Porter Procurement API Resources
porter_resources = Blueprint("porter_resources", __name__)


def _save_and_upload_receipt_to_azure(file, porter_id):
    """
    Saves the uploaded receipt locally temporarily, optimizes & uploads to Azure Blob Storage,
    and returns the blob_name.
    """
    if not file or not file.filename:
        return None

    filename = secure_filename(file.filename)
    ext = filename.rsplit(".", 1)[1].lower() if "." in filename else "bin"
    unique_name = f"{uuid4().hex}_{filename}"

    temp_dir = os.path.join(os.getcwd(), "upload", "porter")
    os.makedirs(temp_dir, exist_ok=True)
    temp_path = os.path.join(temp_dir, unique_name)

    try:
        file.save(temp_path)

        blob_name = f"porter_receipts/porter_{porter_id}/{unique_name}"
        optimize_and_upload(blob_name, temp_path)

        return blob_name
    except Exception as e:
        app.logger.error(f"Failed to upload receipt to Azure Blob: {e}")
        raise e
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


def _format_porter_response(porter):
    """
    Formats a Porter model instance into a dictionary including generated SAS URLs for receipts.
    """
    porter_dict = porter.to_dict()
    # Enrich receipts with Azure SAS URLs for secure access
    for r in porter_dict.get("receipts", []):
        raw_url = r.get("url")
        if raw_url:
            try:
                r["sas_url"] = get_sas_url(raw_url, expiry_hours=24, is_image=True)
            except Exception:
                r["sas_url"] = raw_url
        else:
            r["sas_url"] = None
    return porter_dict


@porter_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
def create_porter_expense(user_id, user_role):
    """
    Creates a new Porter expense entry and uploads attached PDF/image receipts to Azure Blob Storage.
    Accepts multipart/form-data or JSON.
    """
    app.logger.info("Creating Porter expense")
    try:
        if request.content_type and "multipart/form-data" in request.content_type:
            title = request.form.get("title")
            exp_date_str = request.form.get("exp_date")
            amount_str = request.form.get("amount")
            comment = request.form.get("comment")
            status = request.form.get("status") or "New"
            parent_id_raw = request.form.get("parent_id")
        else:
            data = request.get_json(silent=True) or {}
            title = data.get("title")
            exp_date_str = data.get("exp_date")
            amount_str = data.get("amount")
            comment = data.get("comment")
            status = data.get("status") or "New"
            parent_id_raw = data.get("parent_id")

        parent_id = None
        if parent_id_raw is not None and str(parent_id_raw).strip() not in ("", "null", "undefined", "None"):
            try:
                parent_id = int(parent_id_raw)
            except Exception:
                parent_id = None

        if not title:
            return APIResponse.respond({"message": "Expense title is required"}, 400)
        if not exp_date_str:
            return APIResponse.respond({"message": "Expense date is required"}, 400)
        if not amount_str:
            return APIResponse.respond({"message": "Amount is required"}, 400)

        # Parse date
        try:
            exp_date = datetime.datetime.strptime(exp_date_str[:10], "%Y-%m-%d").date()
        except Exception:
            try:
                exp_date = datetime.date.fromisoformat(exp_date_str[:10])
            except Exception:
                return APIResponse.respond({"message": "Invalid date format. Expected YYYY-MM-DD"}, 400)

        try:
            amount = float(amount_str)
        except Exception:
            return APIResponse.respond({"message": "Invalid amount value"}, 400)

        # 1. Create Porter record
        porter = Porter(
            title=title.strip(),
            exp_date=exp_date,
            amount=amount,
            comment=comment.strip() if comment else None,
            status=status.strip() if status else "New",
            parent_id=parent_id,
            added_by=user_id,
        )
        db.session.add(porter)
        db.session.flush()

        # 2. Upload attached files to Azure Blob Storage
        files_to_upload = []
        if "receipt" in request.files:
            files_to_upload.extend(request.files.getlist("receipt"))
        if "receipts" in request.files:
            files_to_upload.extend(request.files.getlist("receipts"))
        if "file" in request.files:
            files_to_upload.extend(request.files.getlist("file"))
        if "files" in request.files:
            files_to_upload.extend(request.files.getlist("files"))

        for file_obj in files_to_upload:
            if file_obj and file_obj.filename:
                blob_name = _save_and_upload_receipt_to_azure(file_obj, porter.id)
                if blob_name:
                    receipt = PorterReceipt(porter_id=porter.id, url=blob_name)
                    db.session.add(receipt)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Porter expense created successfully",
                "data": _format_porter_response(porter),
            },
            201,
        )
    except Exception as e:
        db.session.rollback()
        app.logger.exception("Error creating porter expense")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
def get_all_porter_expenses(user_id, user_role):
    """
    Retrieves all Porter expenses ordered by expense date descending.
    Uses joinedload for receipts and approver to avoid N+1 query latency.
    """
    app.logger.info("Fetching all Porter expenses")
    try:
        from sqlalchemy.orm import joinedload

        porters = (
            Porter.query.options(
                joinedload(Porter.receipts),
                joinedload(Porter.approver),
                joinedload(Porter.creator),
                joinedload(Porter.closer),
            )
            .order_by(Porter.exp_date.desc(), Porter.id.desc())
            .all()
        )
        result = [_format_porter_response(p) for p in porters]
        return APIResponse.respond(result, 200)
    except Exception as e:
        app.logger.exception("Error fetching porter expenses")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/<int:porter_id>", methods=["GET"], strict_slashes=False)
@check_jwt
def get_porter_expense(user_id, user_role, porter_id):
    """
    Retrieves a single Porter expense with its receipts.
    """
    try:
        porter = Porter.query.get(porter_id)
        if not porter:
            return APIResponse.respond({"message": "Porter expense not found"}, 404)
        return APIResponse.respond(_format_porter_response(porter), 200)
    except Exception as e:
        app.logger.exception(f"Error fetching porter expense {porter_id}")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/<int:porter_id>/status", methods=["PATCH"], strict_slashes=False)
@check_jwt
def update_porter_status(user_id, user_role, porter_id):
    """
    Updates status of a Porter expense (e.g. 'New' -> 'Approved' -> 'Closed').
    Only roles 7, 8, 133, 270 are allowed to approve or close expenses.
    If the expense is a parent expense, all linked sub-expenses are also updated.
    """
    try:
        data = request.get_json(silent=True) or {}
        new_status = data.get("status")
        if not new_status:
            return APIResponse.respond({"message": "Status is required"}, 400)

        clean_status = new_status.strip()

        # Enforce role permissions for approving or closing expenses
        if clean_status in ["Approved", "Closed"]:
            ALLOWED_APPROVER_ROLES = {7, 8, 133, 270}
            try:
                user_role_int = int(user_role)
            except (ValueError, TypeError):
                user_role_int = None

            if user_role_int not in ALLOWED_APPROVER_ROLES:
                return APIResponse.respond(
                    {
                        "message": "Permission denied. Only authorized roles (7, 8, 133, 270) can approve or close expenses."
                    },
                    403,
                )

        porter = Porter.query.get(porter_id)
        if not porter:
            return APIResponse.respond({"message": "Porter expense not found"}, 404)

        now = helpers.get_ist_now()

        porter.status = clean_status
        porter.updated_at = now
        if clean_status == "Approved":
            porter.approved_by = user_id
            porter.approved_at = now
        elif clean_status == "Closed":
            porter.closed_by = user_id
            porter.closed_at = now

        # If this is a parent expense, cascade the status update to all linked sub-expenses
        children = Porter.query.filter_by(parent_id=porter.id).all()
        for child in children:
            child.status = clean_status
            child.updated_at = now
            if clean_status == "Approved":
                child.approved_by = user_id
                child.approved_at = now
            elif clean_status == "Closed":
                child.closed_by = user_id
                child.closed_at = now

        db.session.commit()

        # Send automated email notification to the expense creator if marked as Closed
        if clean_status == "Closed":
            try:
                send_porter_closed_email_async(porter.id, closer_user_id=user_id)
            except Exception as mail_err:
                app.logger.error(f"Failed to dispatch closed email task for #{porter.id}: {mail_err}")

        return APIResponse.respond(
            {
                "message": f"Porter expense status updated to {clean_status}",
                "data": _format_porter_response(porter),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        app.logger.exception(f"Error updating status for porter {porter_id}")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/bulk-status", methods=["PATCH"], strict_slashes=False)
@check_jwt
def bulk_update_porter_status(user_id, user_role):
    """
    Updates status for multiple Porter expenses (e.g. approve all or close all).
    Only roles 7, 8, 133, 270 are allowed to approve or close expenses.
    Also cascades status changes to any linked child expenses.
    """
    try:
        data = request.get_json(silent=True) or {}
        ids = data.get("ids", [])
        new_status = data.get("status")

        if not new_status:
            return APIResponse.respond({"message": "Status is required"}, 400)

        clean_status = new_status.strip()

        # Enforce role permissions for approving or closing expenses
        if clean_status in ["Approved", "Closed"]:
            ALLOWED_APPROVER_ROLES = {7, 8, 133, 270}
            try:
                user_role_int = int(user_role)
            except (ValueError, TypeError):
                user_role_int = None

            if user_role_int not in ALLOWED_APPROVER_ROLES:
                return APIResponse.respond(
                    {
                        "message": "Permission denied. Only authorized roles (7, 8, 133, 270) can approve or close expenses."
                    },
                    403,
                )

        now = helpers.get_ist_now()

        # If ids is empty or "all", find all expenses with relevant previous status
        if not ids:
            if clean_status == "Approved":
                target_expenses = Porter.query.filter(Porter.status == "New").all()
            elif clean_status == "Closed":
                target_expenses = Porter.query.filter(Porter.status == "Approved").all()
            else:
                target_expenses = []
        else:
            target_expenses = Porter.query.filter(Porter.id.in_(ids)).all()

        updated_count = 0
        target_ids = set([p.id for p in target_expenses])

        for porter in target_expenses:
            porter.status = clean_status
            porter.updated_at = now
            if clean_status == "Approved":
                porter.approved_by = user_id
                porter.approved_at = now
            elif clean_status == "Closed":
                porter.closed_by = user_id
                porter.closed_at = now
            updated_count += 1

        # Also cascade to children of these expenses
        if target_ids:
            children = Porter.query.filter(Porter.parent_id.in_(target_ids)).all()
            for child in children:
                child.status = clean_status
                child.updated_at = now
                if clean_status == "Approved":
                    child.approved_by = user_id
                    child.approved_at = now
                elif clean_status == "Closed":
                    child.closed_by = user_id
                    child.closed_at = now
                if child.id not in target_ids:
                    updated_count += 1

        db.session.commit()

        # Send automated email notification to creators for all closed expenses
        if clean_status == "Closed" and target_ids:
            try:
                send_bulk_porter_closed_emails_async(list(target_ids), closer_user_id=user_id)
            except Exception as mail_err:
                app.logger.error(f"Failed to dispatch bulk closed email task: {mail_err}")

        return APIResponse.respond(
            {
                "message": f"Successfully updated {updated_count} expense(s) to '{clean_status}'",
                "count": updated_count,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        app.logger.exception("Error in bulk updating porter status")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/<int:porter_id>/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
def edit_porter_expense(user_id, user_role, porter_id):
    """
    Edits a Porter expense details and optionally adds new receipts.
    Editing is only allowed for 'New' expenses (not Approved or Closed).
    """
    try:
        porter = Porter.query.get(porter_id)
        if not porter:
            return APIResponse.respond({"message": "Porter expense not found"}, 404)

        if porter.status in ["Approved", "Closed"]:
            return APIResponse.respond(
                {
                    "message": f"Cannot edit an expense with '{porter.status}' status. Only 'New' expenses can be modified."
                },
                400,
            )

        if request.content_type and "multipart/form-data" in request.content_type:
            title = request.form.get("title")
            exp_date_str = request.form.get("exp_date")
            amount_str = request.form.get("amount")
            comment = request.form.get("comment")
            status = request.form.get("status")
            parent_id_raw = request.form.get("parent_id")
        else:
            data = request.get_json(silent=True) or {}
            title = data.get("title")
            exp_date_str = data.get("exp_date")
            amount_str = data.get("amount")
            comment = data.get("comment")
            status = data.get("status")
            parent_id_raw = data.get("parent_id")

        if title is not None and title.strip():
            porter.title = title.strip()
        if exp_date_str is not None:
            try:
                porter.exp_date = datetime.datetime.strptime(exp_date_str[:10], "%Y-%m-%d").date()
            except Exception:
                porter.exp_date = datetime.date.fromisoformat(exp_date_str[:10])
        if amount_str is not None:
            porter.amount = float(amount_str)
        if comment is not None:
            porter.comment = comment.strip() if comment else None
        if status is not None and status.strip():
            porter.status = status.strip()
        if parent_id_raw is not None:
            if str(parent_id_raw).strip() in ("", "null", "undefined", "None"):
                porter.parent_id = None
            else:
                try:
                    porter.parent_id = int(parent_id_raw)
                except Exception:
                    pass

        # Handle any new receipt files uploaded
        files_to_upload = []
        for key in ["receipt", "receipts", "file", "files"]:
            if key in request.files:
                files_to_upload.extend(request.files.getlist(key))

        for file_obj in files_to_upload:
            if file_obj and file_obj.filename:
                blob_name = _save_and_upload_receipt_to_azure(file_obj, porter.id)
                if blob_name:
                    receipt = PorterReceipt(porter_id=porter.id, url=blob_name)
                    db.session.add(receipt)

        porter.updated_at = helpers.get_ist_now()
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Porter expense updated successfully",
                "data": _format_porter_response(porter),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        app.logger.exception(f"Error editing porter expense {porter_id}")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/<int:porter_id>/receipt", methods=["POST"], strict_slashes=False)
@check_jwt
def upload_receipt_to_porter(user_id, user_role, porter_id):
    """
    Uploads additional receipts to an existing Porter expense in Azure Blob Storage.
    """
    try:
        porter = Porter.query.get(porter_id)
        if not porter:
            return APIResponse.respond({"message": "Porter expense not found"}, 404)

        files_to_upload = []
        for key in ["receipt", "receipts", "file", "files"]:
            if key in request.files:
                files_to_upload.extend(request.files.getlist(key))

        if not files_to_upload:
            return APIResponse.respond({"message": "No file uploaded"}, 400)

        added_receipts = []
        for file_obj in files_to_upload:
            if file_obj and file_obj.filename:
                blob_name = _save_and_upload_receipt_to_azure(file_obj, porter.id)
                if blob_name:
                    receipt = PorterReceipt(porter_id=porter.id, url=blob_name)
                    db.session.add(receipt)
                    added_receipts.append(receipt)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"{len(added_receipts)} receipt(s) uploaded to Azure successfully",
                "data": _format_porter_response(porter),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        app.logger.exception("Error uploading receipt")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/<int:porter_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
def delete_porter_expense(user_id, user_role, porter_id):
    """
    Deletes a Porter expense and its associated blobs from Azure.
    """
    try:
        porter = Porter.query.get(porter_id)
        if not porter:
            return APIResponse.respond({"message": "Porter expense not found"}, 404)

        # Delete blobs from Azure
        for receipt in porter.receipts:
            if receipt.url:
                try:
                    delete_blob(receipt.url)
                except Exception as del_err:
                    app.logger.warning(f"Failed to delete blob {receipt.url}: {del_err}")

        db.session.delete(porter)
        db.session.commit()

        return APIResponse.respond({"message": "Porter expense deleted successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        app.logger.exception("Error deleting porter expense")
        return HDCoError.server_error(rollback_db=False, error=e)


@porter_resources.route("/receipt/<int:receipt_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
def delete_porter_receipt(user_id, user_role, receipt_id):
    """
    Deletes a single receipt from DB and its blob from Azure.
    """
    try:
        receipt = PorterReceipt.query.get(receipt_id)
        if not receipt:
            return APIResponse.respond({"message": "Receipt not found"}, 404)

        if receipt.url:
            try:
                delete_blob(receipt.url)
            except Exception as del_err:
                app.logger.warning(f"Failed to delete blob {receipt.url}: {del_err}")

        db.session.delete(receipt)
        db.session.commit()

        return APIResponse.respond({"message": "Receipt deleted successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        app.logger.exception("Error deleting porter receipt")
        return HDCoError.server_error(rollback_db=False, error=e)
