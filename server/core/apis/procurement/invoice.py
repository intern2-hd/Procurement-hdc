import datetime
import hashlib
import io
import os

from core import app, db
from core.libs import helpers
from core.libs.exceptions import HDCoError
from core.libs.google_drive import get_drive_service, upload_file_to_drive
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.procurement.invoice import Invoice, StatusEnum
from core.models.user.user import User
from flask import Blueprint, request, send_file
from googleapiclient.http import MediaIoBaseDownload
from werkzeug.utils import secure_filename

from .schemas import invoice_schema, invoices_schema

invoice_resources = Blueprint("invoice_resources", __name__)


@invoice_resources.route("/<int:mr_id>/invoices", methods=["GET"], strict_slashes=False)
@check_jwt
def list_all_invoice(user_id, user_role, mr_id):
    app.logger.info(f"Listing invoices for MR ID: {mr_id}")
    try:
        invoice = Invoice.get_by_mr(mr_id)
        if not invoice:
            return APIResponse.respond({"message": "No Invoice in Database"}, 204)
        return APIResponse.respond(invoices_schema.dump(invoice), 200)
    except Exception as e:
        app.logger.exception("Error listing invoices")
        return HDCoError.server_error(rollback_db=False, error=e)


@invoice_resources.route(
    "/<int:mr_id>/invoices/<int:invoice_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])
def get_invoice(user_id, user_role, invoice_id):
    app.logger.info(f"Fetching invoice ID: {invoice_id}")
    try:
        invoice = Invoice.get_by_id(invoice_id)
        if not invoice:
            return APIResponse.respond({"message": "No Invoice in Database"}, 204)
        return APIResponse.respond(invoice_schema.dump(invoice), 200)
    except Exception as e:
        app.logger.exception("Error fetching invoice")
        return HDCoError.server_error(rollback_db=False, error=e)


@invoice_resources.route("/<int:mr_id>/upload", methods=["POST"], strict_slashes=False)
@check_jwt
def create(user_id, user_role, mr_id):
    mr_id = int(mr_id)
    files = request.files.getlist("files")
    vendor = User.get_by_id(user_id)
    updated_by = vendor.id if vendor else None
    created_by = vendor.id

    app.logger.info(
        f"Received upload for MR ID: {mr_id}, Vendor: {vendor}, Files count: {len(files)}"
    )

    if vendor is None:
        if vendor is None or updated_by is None:
            app.logger.error("Missing or invalid vendor details")
            return APIResponse.respond({"error": "Missing or invalid vendor"}, 400)

    if not files or all(f.filename == "" for f in files):
        app.logger.warning("No valid files provided in upload")
        return APIResponse.respond({"error": "No valid files provided"}, 400)

    files = [f for f in files if f.filename != ""]

    upload_dir = "upload"
    os.makedirs(upload_dir, exist_ok=True)
    drive_service = get_drive_service()
    folder_id = "1Lunzo47ulRmxOVmRf2UpLgzC00mtU_jW"  # from env ideally

    uploaded_files = []
    failed_uploads = []

    for idx, file in enumerate(files):
        original_filename = file.filename
        filepath = None
        try:
            secured_filename = secure_filename(original_filename)
            if not secured_filename:
                msg = f"Invalid filename: {original_filename}"
                app.logger.warning(msg)
                failed_uploads.append(msg)
                continue

            file_name_no_ext, file_ext = os.path.splitext(secured_filename)
            if not file_name_no_ext:
                msg = f"Invalid file name: {original_filename}"
                app.logger.warning(msg)
                failed_uploads.append(msg)
                continue

            hash_digest = hashlib.sha256(file_name_no_ext.encode()).hexdigest()
            drive_filename = f"{str(mr_id).replace('/', '-')}-{hash_digest}{file_ext}"
            filepath = os.path.join(upload_dir, drive_filename)
            file.save(filepath)

            drive_file_id = upload_file_to_drive(
                drive_service=drive_service,
                file_path=filepath,
                drive_filename=drive_filename,
                folder_id=folder_id,
            )

            if not drive_file_id:
                msg = f"Drive upload failed for {original_filename}"
                app.logger.error(msg)
                failed_uploads.append(msg)
                continue

            invoice = Invoice(
                mr_id=mr_id,
                vendor_code=vendor.id,
                name="",
                image_id=drive_file_id,
                status=StatusEnum.pending,
                created_by=created_by,
                updated_by=updated_by,
                created_at=helpers.get_ist_now(),
                updated_at=helpers.get_ist_now(),
            )
            db.session.add(invoice)
            db.session.flush()

            now = datetime.datetime.now()
            month_short = now.strftime("%b").upper()
            if now.month >= 4:
                year_range = f"{str(now.year)[-2:]}-{str(now.year + 1)[-2:]}"
            else:
                year_range = f"{str(now.year - 1)[-2:]}-{str(now.year)[-2:]}"
            invoice.name = f"INV/{year_range}/{month_short}/{invoice.id}"
            db.session.commit()

            app.logger.info(f"Successfully uploaded and saved invoice {invoice.id}")

            uploaded_files.append(
                {
                    "drive_file_id": drive_file_id,
                    "invoice_id": invoice.id,
                    "name": invoice.name,
                }
            )

        except Exception as e:
            msg = f"{original_filename}: {str(e)}"
            app.logger.exception(msg)
            failed_uploads.append(msg)
        finally:
            if filepath and os.path.exists(filepath):
                os.remove(filepath)

    response = {"uploaded_files": uploaded_files}
    if failed_uploads:
        app.logger.warning(f"Some uploads failed: {failed_uploads}")
        response["failed_uploads"] = failed_uploads

    status_code = 200 if uploaded_files else 500
    return APIResponse.respond(response, status_code)


@invoice_resources.route(
    "/purchase-order/<int:mr_id>/invoices/<int:invoice_id>/edit", methods=["PATCH"]
)
@check_jwt
def edit_invoice_status(user_id, user_role, mr_id, invoice_id):
    data = request.get_json()
    app.logger.info(f"Updating invoice {invoice_id} for MR {mr_id}")

    if not data or "status" not in data:
        app.logger.warning("Missing 'status' in request body")
        return APIResponse.respond({"error": "Missing 'status' in request body"}, 400)

    status_value = data.get("status")

    if status_value not in StatusEnum.__members__:
        app.logger.warning(f"Invalid status: {status_value}")
        return APIResponse.respond(
            {
                "error": f"Invalid status. Must be one of {list(StatusEnum.__members__.keys())}"
            },
            400,
        )

    invoice = Invoice.query.filter_by(id=invoice_id, mr_id=mr_id).first()
    if not invoice:
        app.logger.error("Invoice not found")
        return APIResponse.respond(
            {"error": "Invoice not found for given mr_id and invoice_id"}, 404
        )

    invoice.status = StatusEnum[status_value]
    invoice.updated_by = user_id
    db.session.commit()

    app.logger.info(f"Invoice {invoice_id} status updated to {status_value}")

    return APIResponse.respond(
        {
            "message": "Invoice status updated successfully",
            "invoice_id": invoice.id,
            "new_status": invoice.status.value,
        },
        200,
    )


@invoice_resources.route(
    "/purchase-order/<int:po_id>/invoices/<int:invoice_id>/preview",
    methods=["GET"],
)
def get_invoice_preview(po_id, invoice_id):
    app.logger.info(
        f"get_invoice_preview called for PO: {po_id}, Invoice: {invoice_id}"
    )

    try:
        # Query the database for the invoice
        invoice = Invoice.query.filter_by(id=invoice_id, mr_id=po_id).first()

        if not invoice:
            app.logger.warning(
                f"Invoice {invoice_id} for PO {po_id} not found in database."
            )
            return APIResponse.respond({"error": "Invoice not found"}, 404)

        drive_file_id = invoice.image_id

        if not drive_file_id:
            app.logger.error("Google Drive file ID is missing for the invoice.")
            return APIResponse.respond(
                {"error": "Google Drive file ID is missing"}, 400
            )

        try:
            drive_service = get_drive_service()
            request_drive = drive_service.files().get_media(fileId=drive_file_id)
            fh = io.BytesIO()
            downloader = MediaIoBaseDownload(fh, request_drive)
            done = False
            while not done:
                status, done = downloader.next_chunk()
            fh.seek(0)

            app.logger.info(
                f"Invoice file fetched successfully for invoice {invoice_id}."
            )

            # Determine the appropriate mimetype and filename
            # You might want to store the original file type in the database
            # For now, assuming it could be PDF or image
            return send_file(
                fh,
                mimetype="application/octet-stream",  # Generic mimetype
                as_attachment=False,
                download_name=f"invoice_{invoice_id}",
            )

        except Exception as e:
            app.logger.exception(f"Error downloading invoice file: {e}")
            return APIResponse.respond(
                {"error": "Failed to download invoice file"}, 500
            )

    except Exception as e:
        app.logger.exception(f"Unexpected error in get_invoice_preview: {e}")
        return APIResponse.respond({"error": "Internal server error"}, 500)
