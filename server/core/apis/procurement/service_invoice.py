import io
import ipaddress
import os
import re
import socket
from datetime import date, datetime, time
from urllib.parse import urlparse
from decimal import Decimal, InvalidOperation
from uuid import uuid4

import pdfplumber
import pytesseract
from flask import Blueprint, current_app, redirect, request, send_file
from PIL import Image, UnidentifiedImageError
from werkzeug.utils import secure_filename

from core import app, db
from core.libs.azure_blob import delete_blob, get_sas_url, upload_file_bytes
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.service_invoice import (
    ServiceInvoice,
    ServiceInvoiceMessage,
)
from core.models.user.user import User
from sqlalchemy import func


service_invoice_resources = Blueprint("service_invoice_resources", __name__)
ALLOWED_ROLES = {1, 2, 4, 7, 10}
MAX_INVOICE_BYTES = 25 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".png"}


def _extract_labeled_value(text, labels):
    label_pattern = "|".join(re.escape(label) for label in labels)
    match = re.search(
        rf"(?im)^\s*(?:{label_pattern})\s*[:#-]?\s*(.*?)\s*$",
        text,
    )
    if not match:
        return None
    value = match.group(1).strip(" :-\t")
    if value:
        return value[:1000]
    following = text[match.end() :].splitlines()
    for line in following:
        value = line.strip()
        if value:
            return value[:1000]
    return None


def _parse_invoice_text(text):
    compact_text = re.sub(r"[ \t]+", " ", text or "")

    def parse_date(labels):
        value = _extract_labeled_value(compact_text, labels)
        if not value:
            return None
        value = re.split(r"\s+(?:time|due|place)\b", value, flags=re.IGNORECASE)[0]
        for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%m-%y"):
            try:
                return datetime.strptime(value[:10], fmt).date().isoformat()
            except ValueError:
                continue
        return None

    def parse_time():
        value = _extract_labeled_value(compact_text, ["Invoice Time", "Time"])
        if not value:
            return None
        match = re.search(r"\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\b", value, re.I)
        if not match:
            return None
        candidate = match.group(1).strip().upper()
        for fmt in ("%H:%M:%S", "%H:%M", "%I:%M:%S %p", "%I:%M %p"):
            try:
                return datetime.strptime(candidate, fmt).time().isoformat()
            except ValueError:
                continue
        return None

    def parse_amount():
        value = _extract_labeled_value(
            compact_text,
            ["Invoice Value", "Grand Total", "Total Amount", "Amount Payable", "Invoice Total"],
        )
        if not value:
            return None
        match = re.search(r"(?:₹|INR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)", value, re.I)
        if not match:
            return None
        try:
            return float(Decimal(match.group(1).replace(",", "")))
        except InvalidOperation:
            return None

    return {
        "invoice_number": _extract_labeled_value(
            compact_text, ["Invoice Number", "Invoice No", "Bill Number", "Bill No"]
        ),
        "bill_to_name": _extract_labeled_value(
            compact_text, ["Billed To", "Bill To", "Customer Name", "Name"]
        ),
        "billing_address": _extract_labeled_value(
            compact_text, ["Billing Address", "Bill To Address", "Billing To"]
        ),
        "sold_by": _extract_labeled_value(
            compact_text, ["Sold By", "Seller Name", "Supplier Name"]
        ),
        "seller_address": _extract_labeled_value(
            compact_text, ["Seller Address", "Sold By Address", "Supplier Address"]
        ),
        "payment_transaction_id": _extract_labeled_value(
            compact_text,
            ["Payment Transaction ID", "Transaction ID", "UPI Transaction ID", "Payment ID", "Txn ID"],
        ),
        "invoice_date": parse_date(["Invoice Date", "Date of Invoice", "Bill Date"]),
        "invoice_time": parse_time(),
        "invoice_value": parse_amount(),
        "payment_mode": _extract_labeled_value(
            compact_text, ["Mode of Payment", "Payment Mode", "Payment Method", "Paid Via"]
        ),
    }


def _extract_invoice_fields(file_bytes, extension):
    extraction_message = None
    text = ""
    try:
        if extension == ".pdf":
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                text = "\n".join(
                    page.extract_text() or "" for page in pdf.pages[:10]
                )
            if not text.strip():
                try:
                    import pypdfium2 as pdfium

                    pdf = pdfium.PdfDocument(file_bytes)
                    pages = []
                    for index in range(min(len(pdf), 3)):
                        image = pdf[index].render(scale=2).to_pil()
                        pages.append(pytesseract.image_to_string(image))
                    text = "\n".join(pages)
                except pytesseract.TesseractNotFoundError:
                    extraction_message = (
                        "This PDF appears to be scanned. OCR is unavailable in this "
                        "server environment; enter the invoice details manually."
                    )
        else:
            try:
                with Image.open(io.BytesIO(file_bytes)) as image:
                    image.verify()
                with Image.open(io.BytesIO(file_bytes)) as image:
                    text = pytesseract.image_to_string(image)
            except pytesseract.TesseractNotFoundError:
                extraction_message = (
                    "OCR is unavailable in this server environment; enter the invoice "
                    "details manually."
                )
            except UnidentifiedImageError as exc:
                raise ValueError("The uploaded PNG could not be read.") from exc
    except ValueError:
        raise
    except Exception as exc:
        if isinstance(exc, pytesseract.TesseractNotFoundError):
            extraction_message = (
                "OCR is unavailable in this server environment; enter the invoice "
                "details manually."
            )
        else:
            raise ValueError("The invoice file could not be read.") from exc

    fields = _parse_invoice_text(text)
    if not extraction_message and not any(fields.values()):
        extraction_message = (
            "No invoice fields were confidently detected. Review and enter them manually."
        )
    return fields, extraction_message


def _store_invoice_file(file_bytes, filename, content_type, invoice_id):
    safe_name = secure_filename(filename) or "invoice"
    unique_name = f"{uuid4().hex}_{safe_name}"
    blob_name = f"service_invoices/{invoice_id}/{unique_name}"
    storage_message = None

    connection_string = os.getenv("AZURE_STORAGE_CONNECTION_STRING", "")
    if connection_string:
        local_endpoint = None
        connection_values = dict(
            part.split("=", 1)
            for part in connection_string.split(";")
            if "=" in part
        )
        blob_endpoint = connection_values.get("BlobEndpoint")
        if connection_values.get("UseDevelopmentStorage", "").lower() == "true":
            blob_endpoint = blob_endpoint or "http://127.0.0.1:10000"
        if blob_endpoint:
            parsed_endpoint = urlparse(blob_endpoint)
            endpoint_host = parsed_endpoint.hostname
            if endpoint_host:
                try:
                    is_loopback = ipaddress.ip_address(endpoint_host).is_loopback
                except ValueError:
                    is_loopback = endpoint_host.lower() == "localhost"
                if is_loopback:
                    local_endpoint = (
                        endpoint_host,
                        parsed_endpoint.port or (443 if parsed_endpoint.scheme == "https" else 80),
                    )

        if local_endpoint:
            try:
                with socket.create_connection(local_endpoint, timeout=0.25):
                    pass
            except OSError:
                storage_message = (
                    "Local Azure Blob Storage is unavailable. The invoice was saved "
                    "to the server's local upload folder instead."
                )
                app.logger.warning(
                    "Local Azure Blob Storage is unavailable; skipping retries and "
                    "storing service invoice locally"
                )

        if not storage_message:
            try:
                upload_file_bytes(blob_name, file_bytes, content_type=content_type)
                return blob_name, "azure", storage_message
            except Exception:
                is_local_emulator = (
                    local_endpoint is not None
                    or "127.0.0.1" in connection_string.lower()
                    or "localhost" in connection_string.lower()
                    or "usedevelopmentstorage=true" in connection_string.lower()
                )
                if not is_local_emulator:
                    raise
                storage_message = (
                    "Local Azure Blob Storage is unavailable. The invoice was saved "
                    "to the server's local upload folder instead."
                )
                app.logger.warning(
                    "Local Azure Blob Storage is unavailable; storing service invoice locally",
                    exc_info=True,
                )

    upload_folder = os.path.abspath(
        os.path.join(os.getcwd(), "upload", "service-invoices")
    )
    os.makedirs(upload_folder, exist_ok=True)
    local_path = os.path.join(upload_folder, unique_name)
    with open(local_path, "wb") as invoice_file:
        invoice_file.write(file_bytes)
    return local_path, "local", storage_message


def _cleanup_invoice_file(file_path, storage_type):
    try:
        if storage_type == "azure":
            delete_blob(file_path)
        elif os.path.isfile(file_path):
            os.remove(file_path)
    except Exception:
        app.logger.exception("Failed to clean up an incomplete service invoice upload")


def _authorized_role(user_role):
    return int(user_role) in ALLOWED_ROLES


@service_invoice_resources.route("/users", methods=["GET"], strict_slashes=False)
@check_jwt
def get_service_invoice_users(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    users = (
        User.query.filter(User.role.notin_([6, 13]))
        .order_by(User.name.asc(), User.email.asc())
        .all()
    )
    return APIResponse.respond(
        [
            {"id": user.id, "name": user.name, "email": user.email}
            for user in users
        ],
        200,
    )


@service_invoice_resources.route("/vendors", methods=["GET"], strict_slashes=False)
@check_jwt
def get_service_invoice_vendors(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    vendors = (
        db.session.query(OpenPurchaseOrder.party_name)
        .filter(
            OpenPurchaseOrder.party_name.isnot(None),
            func.trim(OpenPurchaseOrder.party_name) != "",
        )
        .distinct()
        .order_by(OpenPurchaseOrder.party_name.asc())
        .all()
    )
    return APIResponse.respond([vendor[0] for vendor in vendors], 200)


@service_invoice_resources.route(
    "/purchase-orders", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_service_invoice_purchase_orders(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    vendor_name = request.args.get("vendor_name", "").strip()
    if not vendor_name:
        return APIResponse.respond({"message": "A vendor name is required"}, 400)

    rows = (
        db.session.query(
            OpenPurchaseOrder.order_number,
            OpenPurchaseOrder.item_name,
            OpenPurchaseOrder.party_name,
        )
        .filter(
            func.lower(func.trim(OpenPurchaseOrder.party_name))
            == vendor_name.lower()
        )
        .order_by(OpenPurchaseOrder.order_number.asc(), OpenPurchaseOrder.item_name.asc())
        .all()
    )

    purchase_orders = {}
    for order_number, item_name, party_name in rows:
        purchase_order = purchase_orders.setdefault(
            order_number,
            {
                "order_number": order_number,
                "vendor_name": party_name,
                "item_names": [],
            },
        )
        purchase_order["item_names"].append(item_name)

    return APIResponse.respond(list(purchase_orders.values()), 200)


@service_invoice_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
def create_service_invoice(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    uploaded_file = request.files.get("invoice")
    due_date_raw = request.form.get("purchase_booking_due_date", "").strip()
    vendor_name = request.form.get("vendor_name", "").strip()
    purchase_order_number = request.form.get("purchase_order_number", "").strip()
    if not uploaded_file or not uploaded_file.filename:
        return APIResponse.respond({"message": "An invoice PDF or PNG is required"}, 400)
    if not vendor_name or not purchase_order_number:
        return APIResponse.respond(
            {"message": "A vendor and purchase order are required"}, 400
        )
    purchase_order = OpenPurchaseOrder.query.filter(
        OpenPurchaseOrder.order_number == purchase_order_number,
        func.lower(func.trim(OpenPurchaseOrder.party_name)) == vendor_name.lower(),
    ).first()
    if not purchase_order:
        return APIResponse.respond(
            {"message": "The selected purchase order does not belong to this vendor"},
            400,
        )

    filename = secure_filename(uploaded_file.filename)
    extension = os.path.splitext(filename)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        return APIResponse.respond({"message": "Only PDF and PNG invoices are supported"}, 400)

    try:
        due_date = date.fromisoformat(due_date_raw)
    except ValueError:
        return APIResponse.respond(
            {"message": "A valid purchase booking due date is required"}, 400
        )

    file_bytes = uploaded_file.read(MAX_INVOICE_BYTES + 1)
    if not file_bytes:
        return APIResponse.respond({"message": "The invoice file is empty"}, 400)
    if len(file_bytes) > MAX_INVOICE_BYTES:
        return APIResponse.respond({"message": "Invoice files must be 25 MB or smaller"}, 413)

    mime_type = "application/pdf" if extension == ".pdf" else "image/png"
    if extension == ".pdf" and not file_bytes.startswith(b"%PDF"):
        return APIResponse.respond({"message": "The uploaded file is not a valid PDF"}, 400)
    if extension == ".png" and not file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return APIResponse.respond({"message": "The uploaded file is not a valid PNG"}, 400)

    try:
        extracted_fields, extraction_message = _extract_invoice_fields(
            file_bytes, extension
        )
        invoice = ServiceInvoice(
            **extracted_fields,
            purchase_booking_due_date=due_date,
            vendor_name=purchase_order.party_name,
            purchase_order_number=purchase_order.order_number,
            status="Pending",
            invoice_file_name=filename,
            invoice_file_path="pending",
            invoice_file_storage="local",
            uploaded_by=user_id,
            assigned_to=user_id,
        )
        db.session.add(invoice)
        db.session.flush()
        file_path, storage_type, storage_message = _store_invoice_file(
            file_bytes, filename, mime_type, invoice.id
        )
        invoice.invoice_file_path = file_path
        invoice.invoice_file_storage = storage_type
        db.session.commit()
        result = invoice.to_dict()
        result["extraction_message"] = extraction_message
        result["storage_message"] = storage_message
        return APIResponse.respond(result, 201)
    except ValueError as exc:
        db.session.rollback()
        if "file_path" in locals():
            _cleanup_invoice_file(file_path, storage_type)
        return APIResponse.respond({"message": str(exc)}, 400)
    except Exception as exc:
        db.session.rollback()
        if "file_path" in locals():
            _cleanup_invoice_file(file_path, storage_type)
        app.logger.exception("Failed to create service invoice")
        return HDCoError.server_error(error=exc)


@service_invoice_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
def get_service_invoices(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)
    invoices = ServiceInvoice.query.order_by(
        ServiceInvoice.purchase_booking_due_date.asc(), ServiceInvoice.id.desc()
    ).all()
    return APIResponse.respond([invoice.to_dict() for invoice in invoices], 200)


@service_invoice_resources.route("/<int:invoice_id>", methods=["PATCH"], strict_slashes=False)
@check_jwt
def update_service_invoice(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        return APIResponse.respond({"message": "Invoice updates must be a JSON object"}, 400)
    allowed_fields = {
        "invoice_number",
        "bill_to_name",
        "billing_address",
        "sold_by",
        "seller_address",
        "payment_transaction_id",
        "invoice_date",
        "invoice_time",
        "invoice_value",
        "payment_mode",
        "purchase_booking_voucher_number",
    }
    try:
        if "assigned_to" in data:
            assigned_to = data["assigned_to"]
            if assigned_to is not None:
                if type(assigned_to) is not int:
                    return APIResponse.respond(
                        {"message": "Assigned user must be a valid user ID"}, 400
                    )
                assignee = User.query.filter(
                    User.id == assigned_to, User.role.notin_([6, 13])
                ).first()
                if not assignee:
                    return APIResponse.respond(
                        {"message": "Assigned user does not exist"}, 400
                    )
            invoice.assigned_to = assigned_to

        for key in allowed_fields.intersection(data):
            value = data[key]
            if key == "purchase_booking_voucher_number":
                if not isinstance(value, str):
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": "Purchase booking voucher number must be text"}, 400
                    )
                value = value.strip() or None
            elif key == "invoice_date":
                value = date.fromisoformat(value) if value else None
            elif key == "invoice_time":
                value = time.fromisoformat(value) if value else None
            elif key == "invoice_value":
                value = Decimal(str(value)) if value not in (None, "") else None
                if value is not None and value < 0:
                    db.session.rollback()
                    return APIResponse.respond({"message": "Invoice value cannot be negative"}, 400)
            elif isinstance(value, str):
                value = value.strip() or None
            setattr(invoice, key, value)

        if "purchase_booking_due_date" in data:
            if (
                not isinstance(data["purchase_booking_due_date"], str)
                or not data["purchase_booking_due_date"]
            ):
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "A valid purchase booking due date is required"}, 400
                )
            invoice.purchase_booking_due_date = date.fromisoformat(
                data["purchase_booking_due_date"]
            )

        if "status" in data:
            if data["status"] != "Done":
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "Only pending invoices can be marked purchase booked"},
                    400,
                )
            if (
                invoice.status == "Done"
                and invoice.purchase_booking_voucher_number
            ):
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "This invoice is already purchase booked"}, 400
                )
            voucher_number = (
                data.get("purchase_booking_voucher_number")
                or invoice.purchase_booking_voucher_number
                or ""
            ).strip()
            if not voucher_number:
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "A purchase booking voucher number is required"}, 400
                )
            invoice.purchase_booking_voucher_number = voucher_number
            invoice.status = "Done"
            invoice.purchase_booked_by = user_id
            invoice.purchase_booked_at = datetime.now()

        db.session.commit()
        return APIResponse.respond(invoice.to_dict(), 200)
    except (ValueError, InvalidOperation) as exc:
        db.session.rollback()
        return APIResponse.respond({"message": f"Invalid invoice field: {exc}"}, 400)
    except Exception as exc:
        db.session.rollback()
        app.logger.exception("Failed to update service invoice %s", invoice_id)
        return HDCoError.server_error(error=exc)


@service_invoice_resources.route(
    "/<int:invoice_id>/messages", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_service_invoice_messages(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    messages = ServiceInvoiceMessage.query.filter_by(invoice_id=invoice_id).order_by(
        ServiceInvoiceMessage.created_at.asc(), ServiceInvoiceMessage.id.asc()
    ).all()
    return APIResponse.respond([message.to_dict() for message in messages], 200)


@service_invoice_resources.route(
    "/<int:invoice_id>/messages", methods=["POST"], strict_slashes=False
)
@check_jwt
def add_service_invoice_message(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    data = request.get_json(silent=True)
    message_text = data.get("message") if isinstance(data, dict) else None
    if not isinstance(message_text, str) or not message_text.strip():
        return APIResponse.respond({"message": "Message text is required"}, 400)
    message_text = message_text.strip()
    if len(message_text) > 5000:
        return APIResponse.respond(
            {"message": "Messages must be 5000 characters or fewer"}, 400
        )

    try:
        message = ServiceInvoiceMessage(
            invoice_id=invoice_id,
            user_id=user_id,
            message=message_text,
        )
        db.session.add(message)
        invoice.assigned_to = invoice.uploaded_by
        db.session.commit()
        return APIResponse.respond(
            {"message": message.to_dict(), "invoice": invoice.to_dict()}, 201
        )
    except Exception as exc:
        db.session.rollback()
        app.logger.exception("Failed to add a message to service invoice %s", invoice_id)
        return HDCoError.server_error(error=exc)


@service_invoice_resources.route("/<int:invoice_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
def delete_service_invoice(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    try:
        _cleanup_invoice_file(invoice.invoice_file_path, invoice.invoice_file_storage)
        db.session.delete(invoice)
        db.session.commit()
        return APIResponse.respond({"message": "Service invoice removed"}, 200)
    except Exception as exc:
        db.session.rollback()
        app.logger.exception("Failed to delete service invoice %s", invoice_id)
        return HDCoError.server_error(error=exc)


@service_invoice_resources.route("/<int:invoice_id>/file", methods=["GET"], strict_slashes=False)
@check_jwt
def get_service_invoice_file(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    if invoice.invoice_file_storage == "azure":
        try:
            return redirect(
                get_sas_url(
                    invoice.invoice_file_path,
                    expiry_hours=1,
                    as_attachment=False,
                )
            )
        except Exception as exc:
            app.logger.exception("Failed to generate invoice file link %s", invoice_id)
            return HDCoError.server_error(error=exc)

    if not os.path.isfile(invoice.invoice_file_path):
        return APIResponse.respond({"message": "Invoice file is missing"}, 404)
    return send_file(
        invoice.invoice_file_path,
        mimetype="application/pdf" if invoice.invoice_file_name.lower().endswith(".pdf") else "image/png",
        as_attachment=False,
        download_name=invoice.invoice_file_name,
    )
