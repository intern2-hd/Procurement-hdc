import hmac
import io
import ipaddress
import mimetypes
import os
import re
import socket
from datetime import date, datetime, time
from urllib.parse import urlparse
from decimal import Decimal, InvalidOperation
from uuid import uuid4

import pdfplumber
import pytesseract
from azure.core.exceptions import ResourceNotFoundError
from flask import Blueprint, current_app, request, send_file
from PIL import Image, UnidentifiedImageError
from werkzeug.utils import secure_filename

from core import app, db
from core.libs import helpers
from core.libs.azure_blob import (
    delete_blob,
    download_blob_bytes,
    upload_file_bytes,
)
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.service_invoice_email import (
    build_service_invoice_summary_report,
    normalize_recipient_emails,
    send_service_invoice_summary_email,
)
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.service_invoice import (
    ServiceInvoice,
    ServiceInvoiceMessage,
    service_invoice_user_display_name,
)
from core.models.user.user import User
from sqlalchemy import func


service_invoice_resources = Blueprint("service_invoice_resources", __name__)
ALLOWED_ROLES = {1, 2, 4, 7, 10}
MAX_INVOICE_BYTES = 25 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".png"}
SERVICE_INVOICE_STATUSES = {
    "Invoice Uploaded",
    "Purchase Booking Complete",
    "Payment Complete",
}


def _compute_service_invoice_status(invoice, user_id=None):
    """Automatically updates the invoice status based on upload, purchase booking, and payment."""
    has_payment = bool(
        (invoice.payment_utr and invoice.payment_utr.strip())
        or (invoice.payment_number and invoice.payment_number.strip())
        or (invoice.payment_amount is not None and invoice.payment_amount > 0)
        or invoice.payment_date
    )
    has_booking = bool(
        invoice.purchase_booking_voucher_number
        and invoice.purchase_booking_voucher_number.strip()
    )

    if has_payment:
        new_status = "Payment Complete"
    elif has_booking:
        new_status = "Purchase Booking Complete"
    else:
        new_status = "Invoice Uploaded"

    if invoice.status != new_status:
        invoice.status = new_status
        if (
            new_status in {"Purchase Booking Complete", "Payment Complete"}
            and invoice.purchase_booked_at is None
        ):
            invoice.purchase_booked_by = user_id
            invoice.purchase_booked_at = helpers.get_ist_now_datetime()
    return new_status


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
            [
                "Invoice Value",
                "Grand Total",
                "Total Amount",
                "Amount Payable",
                "Invoice Total",
            ],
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
            [
                "Payment Transaction ID",
                "Transaction ID",
                "UPI Transaction ID",
                "Payment ID",
                "Txn ID",
            ],
        ),
        "invoice_date": parse_date(["Invoice Date", "Date of Invoice", "Bill Date"]),
        "invoice_time": parse_time(),
        "invoice_value": parse_amount(),
        "payment_mode": _extract_labeled_value(
            compact_text,
            ["Mode of Payment", "Payment Mode", "Payment Method", "Paid Via"],
        ),
    }


def _extract_invoice_fields(file_bytes, extension):
    extraction_message = None
    text = ""
    try:
        if extension == ".pdf":
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                text = "\n".join(page.extract_text() or "" for page in pdf.pages[:10])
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
        extraction_message = "No invoice fields were confidently detected. Review and enter them manually."
    return fields, extraction_message


def _store_invoice_file(file_bytes, filename, content_type, invoice_id):
    safe_name = secure_filename(filename) or "invoice"
    unique_name = f"{uuid4().hex}_{safe_name}"
    blob_name = f"service_invoices/{invoice_id}/{unique_name}"
    storage_message = None

    connection_string = (
        os.getenv("AZURE_STORAGE_CONNECTION_STRING")
        or os.getenv("AZURESTORAGECONNECTIONSTRING")
        or ""
    )
    if connection_string:
        local_endpoint = None
        connection_values = dict(
            part.split("=", 1) for part in connection_string.split(";") if "=" in part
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
                        parsed_endpoint.port
                        or (443 if parsed_endpoint.scheme == "https" else 80),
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
        .order_by(User.name.asc(), User.id.asc())
        .all()
    )
    return APIResponse.respond(
        [
            {"id": user.id, "name": service_invoice_user_display_name(user)}
            for user in users
        ],
        200,
    )


@service_invoice_resources.route("/vendors", methods=["GET"], strict_slashes=False)
@check_jwt
def get_service_invoice_vendors(user_id, user_role):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    search = (request.args.get("search") or request.args.get("q") or "").strip()
    query = db.session.query(OpenPurchaseOrder.party_name).filter(
        OpenPurchaseOrder.is_open.is_(True),
        OpenPurchaseOrder.party_name.isnot(None),
        func.trim(OpenPurchaseOrder.party_name) != "",
    )
    if search:
        query = query.filter(OpenPurchaseOrder.party_name.ilike(f"%{search}%"))

    vendors = query.distinct().order_by(OpenPurchaseOrder.party_name.asc()).all()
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
            OpenPurchaseOrder.is_open.is_(True),
            func.lower(func.trim(OpenPurchaseOrder.party_name)).ilike(
                f"%{vendor_name.lower()}%"
            ),
        )
        .order_by(
            OpenPurchaseOrder.order_number.asc(), OpenPurchaseOrder.item_name.asc()
        )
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
    status = request.form.get("status", "Invoice Uploaded").strip()
    assigned_to_raw = request.form.get("assigned_to")
    assigned_to = user_id if assigned_to_raw is None else None
    if assigned_to_raw and assigned_to_raw.strip():
        try:
            assigned_to = int(assigned_to_raw)
        except ValueError:
            return APIResponse.respond(
                {"message": "Assigned user must be a valid user ID"}, 400
            )
        assignee = User.query.filter(
            User.id == assigned_to, User.role.notin_([6, 13])
        ).first()
        if not assignee:
            return APIResponse.respond({"message": "Assigned user does not exist"}, 400)

    if not uploaded_file or not uploaded_file.filename:
        return APIResponse.respond(
            {"message": "An invoice PDF or PNG is required"}, 400
        )
    if not vendor_name or not purchase_order_number:
        return APIResponse.respond(
            {"message": "A vendor and purchase order are required"}, 400
        )
    if status not in SERVICE_INVOICE_STATUSES:
        return APIResponse.respond({"message": "Invalid invoice status"}, 400)
    purchase_order = OpenPurchaseOrder.query.filter(
        OpenPurchaseOrder.order_number == purchase_order_number,
        OpenPurchaseOrder.is_open.is_(True),
        func.lower(func.trim(OpenPurchaseOrder.party_name)).ilike(
            f"%{vendor_name.lower()}%"
        ),
    ).first()
    if not purchase_order:
        closed_po = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.order_number == purchase_order_number,
            func.lower(func.trim(OpenPurchaseOrder.party_name)).ilike(
                f"%{vendor_name.lower()}%"
            ),
        ).first()
        if closed_po and not closed_po.is_open:
            return APIResponse.respond(
                {
                    "message": f"Purchase order {purchase_order_number} is closed. Invoices can only be uploaded for open purchase orders."
                },
                400,
            )
        return APIResponse.respond(
            {"message": "The selected purchase order does not belong to this vendor"},
            400,
        )

    # Use the canonical full vendor name from the purchase order
    vendor_name = purchase_order.party_name

    filename = secure_filename(uploaded_file.filename)
    extension = os.path.splitext(filename)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        return APIResponse.respond(
            {"message": "Only PDF and PNG invoices are supported"}, 400
        )

    try:
        due_date = date.fromisoformat(due_date_raw)
    except ValueError:
        return APIResponse.respond(
            {"message": "A valid payment due date is required"}, 400
        )

    file_bytes = uploaded_file.read(MAX_INVOICE_BYTES + 1)
    if not file_bytes:
        return APIResponse.respond({"message": "The invoice file is empty"}, 400)
    if len(file_bytes) > MAX_INVOICE_BYTES:
        return APIResponse.respond(
            {"message": "Invoice files must be 25 MB or smaller"}, 413
        )

    mime_type = "application/pdf" if extension == ".pdf" else "image/png"
    if extension == ".pdf" and not file_bytes.startswith(b"%PDF"):
        return APIResponse.respond(
            {"message": "The uploaded file is not a valid PDF"}, 400
        )
    if extension == ".png" and not file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return APIResponse.respond(
            {"message": "The uploaded file is not a valid PNG"}, 400
        )

    try:
        extracted_fields, extraction_message = _extract_invoice_fields(
            file_bytes, extension
        )
        invoice = ServiceInvoice(
            **extracted_fields,
            purchase_booking_due_date=due_date,
            vendor_name=vendor_name,
            purchase_order_number=purchase_order.order_number,
            status="Invoice Uploaded",
            invoice_file_name=filename,
            invoice_file_path="pending",
            invoice_file_storage="local",
            uploaded_by=user_id,
            assigned_to=assigned_to,
        )
        db.session.add(invoice)
        db.session.flush()
        file_path, storage_type, storage_message = _store_invoice_file(
            file_bytes, filename, mime_type, invoice.id
        )
        invoice.invoice_file_path = file_path
        invoice.invoice_file_storage = storage_type
        _compute_service_invoice_status(invoice, user_id=user_id)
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


@service_invoice_resources.route(
    "/<int:invoice_id>", methods=["PATCH"], strict_slashes=False
)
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
        return APIResponse.respond(
            {"message": "Invoice updates must be a JSON object"}, 400
        )
    editable_fields = {
        "assigned_to",
        "status",
        "purchase_booking_voucher_number",
        "payment_number",
        "payment_utr",
        "payment_amount",
        "payment_date",
    }
    unsupported_fields = set(data) - editable_fields
    if unsupported_fields:
        return APIResponse.respond(
            {
                "message": "Invoice fields cannot be edited",
                "fields": sorted(unsupported_fields),
            },
            400,
        )
    if not data:
        return APIResponse.respond({"message": "An invoice update is required"}, 400)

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

        if "status" in data:
            if (
                not isinstance(data["status"], str)
                or data["status"] not in SERVICE_INVOICE_STATUSES
            ):
                db.session.rollback()
                return APIResponse.respond({"message": "Invalid invoice status"}, 400)
            invoice.status = data["status"]
            if (
                data["status"] == "Purchase Booking Complete"
                and invoice.purchase_booked_at is None
            ):
                invoice.purchase_booked_by = user_id
                invoice.purchase_booked_at = helpers.get_ist_now_datetime()

        text_fields = {
            "purchase_booking_voucher_number": 255,
            "payment_utr": 255,
        }
        for field, max_length in text_fields.items():
            if field not in data:
                continue
            value = data[field]
            if value is not None and not isinstance(value, str):
                db.session.rollback()
                return APIResponse.respond({"message": f"{field} must be text"}, 400)
            value = value.strip() if value else None
            if value and len(value) > max_length:
                db.session.rollback()
                return APIResponse.respond(
                    {"message": f"{field} must be {max_length} characters or fewer"},
                    400,
                )
            setattr(invoice, field, value)

        if "payment_amount" in data:
            amount = data["payment_amount"]
            if amount in (None, ""):
                invoice.payment_amount = None
            elif isinstance(amount, bool) or not isinstance(amount, (int, float, str)):
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "Payment amount must be a non-negative number"}, 400
                )
            else:
                try:
                    parsed_amount = Decimal(str(amount))
                    if not parsed_amount.is_finite() or parsed_amount < 0:
                        raise InvalidOperation
                    parsed_amount = parsed_amount.quantize(Decimal("0.01"))
                    if parsed_amount.adjusted() > 12:
                        raise InvalidOperation
                    invoice.payment_amount = parsed_amount
                except (InvalidOperation, ValueError):
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": "Payment amount must be a non-negative number"},
                        400,
                    )

        if "payment_date" in data:
            payment_date = data["payment_date"]
            if payment_date in (None, ""):
                invoice.payment_date = None
            elif not isinstance(payment_date, str):
                db.session.rollback()
                return APIResponse.respond(
                    {"message": "Payment date must be a valid ISO date"}, 400
                )
            else:
                try:
                    invoice.payment_date = date.fromisoformat(payment_date)
                except ValueError:
                    db.session.rollback()
                    return APIResponse.respond(
                        {"message": "Payment date must be a valid ISO date"}, 400
                    )

        _compute_service_invoice_status(invoice, user_id=user_id)
        db.session.commit()
        return APIResponse.respond(invoice.to_dict(), 200)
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

    messages = (
        ServiceInvoiceMessage.query.filter_by(invoice_id=invoice_id)
        .order_by(
            ServiceInvoiceMessage.created_at.asc(), ServiceInvoiceMessage.id.asc()
        )
        .all()
    )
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
    if not isinstance(data, dict):
        return APIResponse.respond({"message": "A message object is required"}, 400)
    unsupported_fields = set(data) - {"message", "assigned_to"}
    if unsupported_fields:
        return APIResponse.respond(
            {
                "message": "Unsupported message fields",
                "fields": sorted(unsupported_fields),
            },
            400,
        )
    message_text = data.get("message")
    if not isinstance(message_text, str) or not message_text.strip():
        return APIResponse.respond({"message": "Message text is required"}, 400)
    message_text = message_text.strip()
    if len(message_text) > 5000:
        return APIResponse.respond(
            {"message": "Messages must be 5000 characters or fewer"}, 400
        )

    assignee = None
    if "assigned_to" in data and data["assigned_to"] is not None:
        assigned_to = data["assigned_to"]
        if type(assigned_to) is not int:
            return APIResponse.respond(
                {"message": "Assigned user must be a valid user ID"}, 400
            )
        assignee = User.query.filter(
            User.id == assigned_to, User.role.notin_([6, 13])
        ).first()
        if not assignee:
            return APIResponse.respond({"message": "Assigned user does not exist"}, 400)

    try:
        if "assigned_to" in data:
            if data["assigned_to"] is not None:
                invoice.assigned_to = data["assigned_to"]
                invoice.assignee = assignee
            else:
                invoice.assigned_to = None
                invoice.assignee = None
        message = ServiceInvoiceMessage(
            invoice_id=invoice_id,
            user_id=user_id,
            message=message_text,
        )
        db.session.add(message)
        _compute_service_invoice_status(invoice, user_id=user_id)
        db.session.commit()
        return APIResponse.respond(
            {"message": message.to_dict(), "invoice": invoice.to_dict()}, 201
        )
    except Exception as exc:
        db.session.rollback()
        app.logger.exception(
            "Failed to add a message to service invoice %s", invoice_id
        )
        return HDCoError.server_error(error=exc)


@service_invoice_resources.route(
    "/<int:invoice_id>", methods=["DELETE"], strict_slashes=False
)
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


@service_invoice_resources.route(
    "/<int:invoice_id>/file", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_service_invoice_file(user_id, user_role, invoice_id):
    if not _authorized_role(user_role):
        return APIResponse.respond({"message": "Insufficient permissions"}, 403)

    invoice = db.session.get(ServiceInvoice, invoice_id)
    if not invoice:
        return APIResponse.respond({"message": "Service invoice not found"}, 404)

    mimetype, _ = mimetypes.guess_type(invoice.invoice_file_name or "")
    if not mimetype:
        mimetype = (
            "application/pdf"
            if (invoice.invoice_file_name or "").lower().endswith(".pdf")
            else "image/png"
        )

    if invoice.invoice_file_storage == "azure":
        try:
            file_bytes = download_blob_bytes(invoice.invoice_file_path)
            return send_file(
                io.BytesIO(file_bytes),
                mimetype=mimetype,
                as_attachment=False,
                download_name=invoice.invoice_file_name,
            )
        except ResourceNotFoundError:
            return APIResponse.respond({"message": "Invoice file is missing"}, 404)
        except Exception as exc:
            app.logger.exception("Failed to download invoice file %s", invoice_id)
            return HDCoError.server_error(error=exc)

    if not os.path.isfile(invoice.invoice_file_path):
        return APIResponse.respond({"message": "Invoice file is missing"}, 404)
    return send_file(
        invoice.invoice_file_path,
        mimetype=mimetype,
        as_attachment=False,
        download_name=invoice.invoice_file_name,
    )


def _authorize_cron_request():
    """Validates X-API-KEY or Bearer token against server API_KEY / CRON_SECRET."""
    provided_token = request.headers.get("X-API-KEY")
    if not provided_token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            provided_token = auth_header.split(" ", 1)[1].strip()

    if not provided_token:
        return APIResponse.respond({"message": "API key is missing"}, 401)

    configured_secrets = [
        secret.strip()
        for secret in (os.getenv("API_KEY"), os.getenv("CRON_SECRET"))
        if secret and secret.strip()
    ]
    if not configured_secrets:
        return APIResponse.respond(
            {
                "message": (
                    "Cron authentication key is not configured on the server "
                    "(set API_KEY or CRON_SECRET)."
                )
            },
            500,
        )

    if not any(
        hmac.compare_digest(provided_token, secret) for secret in configured_secrets
    ):
        return APIResponse.respond({"message": "Invalid API key"}, 403)

    return None


def _parse_bool_flag(raw_value, default=False):
    if raw_value is None:
        return default
    if isinstance(raw_value, bool):
        return raw_value
    if isinstance(raw_value, str):
        normalized = raw_value.strip().lower()
        if normalized in {"true", "1", "yes", "y"}:
            return True
        if normalized in {"false", "0", "no", "n"}:
            return False
    raise ValueError("Boolean flag must be true or false")


DEFAULT_WEEKLY_SUMMARY_RECIPIENTS = [
    "vivek.pawar@hairdramacompany.com",
    "chintan.bhatt@sharesquare.ae",
    "dilip.chakraborty@resolutecorp.in",
    "inder@hairdramacompany.com",
]


def _resolve_cron_recipients(req_json):
    """Uses optional Postman override list, env override, or the fixed 4-member list."""
    override_raw = request.args.get("recipients")
    if override_raw is None and "recipients" in req_json:
        override_raw = req_json.get("recipients")

    if override_raw is not None:
        if isinstance(override_raw, str):
            raw_list = [part.strip() for part in override_raw.split(",")]
        elif isinstance(override_raw, list):
            raw_list = override_raw
        else:
            raise ValueError("recipients must be a list of email strings")

        recipients = normalize_recipient_emails(raw_list)
        if not recipients:
            raise ValueError("Provide at least one valid email address in recipients")
        return recipients

    env_recipients = os.getenv("SERVICEINVOICESUMMARYRECIPIENTS") or os.getenv(
        "SERVICE_INVOICE_SUMMARY_RECIPIENTS"
    )
    if env_recipients and env_recipients.strip():
        recipients = normalize_recipient_emails(
            [part.strip() for part in env_recipients.split(",")]
        )
        if recipients:
            return recipients

    return normalize_recipient_emails(DEFAULT_WEEKLY_SUMMARY_RECIPIENTS)


def _resolve_cron_window(req_json):
    """Parses optional start_date/end_date (YYYY-MM-DD) or days window for summary metrics."""
    raw_start = request.args.get("start_date") or req_json.get("start_date")
    raw_end = request.args.get("end_date") or req_json.get("end_date")
    raw_days = request.args.get("days")
    if raw_days is None and "days" in req_json:
        raw_days = req_json.get("days")

    start_dt = None
    end_dt = None
    days = None

    if raw_start is not None or raw_end is not None:
        if not isinstance(raw_start, str) or not raw_start.strip():
            raise ValueError("start_date must be a valid YYYY-MM-DD date")
        try:
            start_d = date.fromisoformat(raw_start.strip())
        except ValueError as exc:
            raise ValueError("start_date must be a valid YYYY-MM-DD date") from exc

        if raw_end is not None:
            if not isinstance(raw_end, str) or not raw_end.strip():
                raise ValueError("end_date must be a valid YYYY-MM-DD date")
            try:
                end_d = date.fromisoformat(raw_end.strip())
            except ValueError as exc:
                raise ValueError("end_date must be a valid YYYY-MM-DD date") from exc
            end_dt = datetime.combine(end_d, time.max)
        else:
            end_dt = helpers.get_ist_now_datetime()

        start_dt = datetime.combine(start_d, time.min)
        if start_dt > end_dt:
            start_dt, end_dt = end_dt, start_dt
    elif raw_days is not None:
        if isinstance(raw_days, bool):
            raise ValueError("days must be a non-negative integer")
        try:
            days = int(raw_days)
        except (TypeError, ValueError) as exc:
            raise ValueError("days must be a non-negative integer") from exc
        if days < 0 or days > 365:
            raise ValueError("days must be between 0 and 365")

    return start_dt, end_dt, days


@service_invoice_resources.route(
    "/cron/weekly-summary", methods=["POST"], strict_slashes=False
)
def cron_service_invoice_weekly_summary():
    """
    Cron & Postman endpoint (Wednesday & Friday 9:00 AM IST via cron-job.org: `0 9 * * 3,5`).
    Sends a high-level summary email (open/overdue counts, recent updates, closed count,
    each tab count, and open + overdue rows table) for Finance & Procurement stakeholders.
    Secured with X-API-KEY (API_KEY) or Authorization: Bearer (CRON_SECRET / API_KEY).
    """
    auth_error = _authorize_cron_request()
    if auth_error is not None:
        return auth_error

    raw_body = request.get_json(silent=True)
    if raw_body is None:
        req_json = {}
    elif isinstance(raw_body, dict):
        req_json = raw_body
    else:
        return APIResponse.respond(
            {"message": "Request body must be a JSON object"}, 400
        )

    try:
        dry_run = _parse_bool_flag(
            request.args.get("dry_run", req_json.get("dry_run")), default=False
        )
        include_html = _parse_bool_flag(
            request.args.get("include_html", req_json.get("include_html")),
            default=False,
        )
        send_if_empty = _parse_bool_flag(
            request.args.get("send_if_empty", req_json.get("send_if_empty")),
            default=False,
        )
        recipients = _resolve_cron_recipients(req_json)
        start_dt, end_dt, days = _resolve_cron_window(req_json)
    except ValueError as exc:
        return APIResponse.respond({"message": str(exc)}, 400)

    if not recipients:
        return APIResponse.respond(
            {"message": "No valid recipient email addresses configured."},
            400,
        )

    try:
        invoices = ServiceInvoice.query.order_by(
            ServiceInvoice.purchase_booking_due_date.asc(),
            ServiceInvoice.id.desc(),
        ).all()
        report_data = build_service_invoice_summary_report(
            invoices,
            start_dt=start_dt,
            end_dt=end_dt,
            days=days,
        )

        if report_data["invoices_included"] == 0 and not send_if_empty and not dry_run:
            return APIResponse.respond(
                {
                    "status": "skipped",
                    "message": "No open or overdue service invoices found. Skipping email.",
                    "recipients_count": len(recipients),
                    "summary": report_data["summary"],
                    "invoices_included": 0,
                    "email_sent": False,
                },
                200,
            )

        if dry_run:
            payload = {
                "status": "dry_run",
                "message": "Dry run complete. Email was not sent.",
                "subject": report_data["subject"],
                "recipients_count": len(recipients),
                "recipients": recipients,
                "summary": report_data["summary"],
                "invoices_included": report_data["invoices_included"],
                "would_skip_live_send": report_data["invoices_included"] == 0,
                "email_sent": False,
            }
            if include_html:
                payload["html"] = report_data["html"]
            return APIResponse.respond(payload, 200)

        sent_recipients = send_service_invoice_summary_email(
            recipients=recipients,
            subject=report_data["subject"],
            html_body=report_data["html"],
        )
        response_payload = {
            "status": "success",
            "message": "Service invoice weekly summary email sent successfully.",
            "subject": report_data["subject"],
            "recipients_count": len(sent_recipients),
            "recipients": sent_recipients,
            "summary": report_data["summary"],
            "invoices_included": report_data["invoices_included"],
            "email_sent": True,
        }
        if include_html:
            response_payload["html"] = report_data["html"]
        return APIResponse.respond(response_payload, 200)
    except RuntimeError as exc:
        app.logger.error("Service invoice cron email configuration error: %s", exc)
        return APIResponse.respond({"message": str(exc)}, 500)
    except Exception as exc:
        app.logger.exception("Failed to send service invoice weekly summary email")
        return HDCoError.server_error(rollback_db=False, error=exc)
