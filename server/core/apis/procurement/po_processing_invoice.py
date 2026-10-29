from core import db
import os
from uuid import uuid4
import requests

from core.models.user.user import User

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
)
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.product import Product  # Assuming ORM model
from flask import Blueprint, current_app, request, jsonify
from werkzeug.utils import secure_filename

from core.models.procurement.po_invoice import PoInvoice

from core.models.procurement.open_purchase_order import OpenPurchaseOrder


from datetime import datetime, timedelta, timezone


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io


from core.libs.helpers import send_email_on_invoice_creation, send_email_on_Grn_creation
from core.libs import helpers

from core.models.procurement.gate_entry_point import GateEntry


po_processing_invoice_resources = Blueprint("po_processing_invoice_resources", __name__)

USER_ID = os.getenv("ONEDRIVE_USER_ID")


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@po_processing_invoice_resources.route(
    "/upload/<path:order_number>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def upload_po_invoice(user_id, user_role, order_number):
    """upload invoice file and images for po Processing"""

    is_challan = request.form.get("is_challan", "false").lower() == "true"
    gateEntryId = request.form.get("gateEntryId", None)
    files = request.files.get("files")

    extra_charges_raw = request.form.get("extra_charges")
    extra_charges = None
    if extra_charges_raw not in [None, "", "null", "undefined"]:
        try:
            extra_charges = float(extra_charges_raw)
        except (ValueError, TypeError):
            extra_charges = None

    extra_charges_remarks = request.form.get("extra_charges_remarks")
    if extra_charges_remarks in ["", "null", "undefined"]:
        extra_charges_remarks = None

    document_type = "challan" if is_challan else "invoice"

    if not files:
        return APIResponse.respond({"message": "Error uploading file"}, 400)

    if not allowed_file(files.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()
        safe_order_number = order_number.replace("/", "_")

        folder_id = ensure_nested_folder(token, "po_invoices", safe_order_number)

        # -------------------------
        # File Handling
        # -------------------------
        original_filename = files.filename
        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else ""
        )

        clean_base_name = original_filename.rsplit(".", 1)[0].replace(" ", "_")
        unique_name = f"{clean_base_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, unique_name)
        files.save(temp_path)

        original_base_name = files.filename.rsplit(".", 1)[0].replace(" ", "_")

        # Convert image to PDF
        if ext in ["jpg", "jpeg", "png", "webp"]:
            image = Image.open(temp_path).convert("RGB")
            pdf_name = f"{original_base_name}.pdf"
            pdf_path = os.path.join(temp_dir, pdf_name)

            image.save(pdf_path, "PDF", resolution=100.0)

            os.remove(temp_path)
            temp_path = pdf_path
            unique_name = pdf_name

        # Upload file
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        os.remove(temp_path)

        # -------------------------
        # Create Invoice Record
        # -------------------------
        invoice = PoInvoice(
            order_number=order_number,
            file_name=files.filename,
            file_url=view_url,
            download_url=download_url,
            invoice_uploaded_by=user_id,
            document_type=document_type,
            is_challan=is_challan,
            gate_entry_id=gateEntryId,
            extra_charges=extra_charges,
            extra_charges_remarks=extra_charges_remarks,
        )

        db.session.add(invoice)

        # -------------------------
        # 🚀 CHALLAN → INVOICE FLOW
        # -------------------------
        grn_synced = False

        if gateEntryId:
            entry = GateEntry.query.filter_by(id=gateEntryId).first()
            if entry and is_challan:
                entry.is_challan_flow = True

        if not is_challan and gateEntryId:

            # Find latest challan
            challan = (
                PoInvoice.query.filter_by(gate_entry_id=gateEntryId, is_challan=True)
                .order_by(PoInvoice.created_at.desc())
                .first()
            )

            if challan:
                print("✅ Challan found:", challan.id)

                # If GRN already done on challan → copy it
                if challan.grn_number:
                    print("🚀 Copying GRN from challan to invoice")

                    invoice.grn_number = challan.grn_number
                    invoice.grn_date = challan.grn_date
                    invoice.grn_uploaded_by = challan.grn_uploaded_by

                    # Update Gate Entry
                    entry = GateEntry.query.filter_by(id=gateEntryId).first()

                    if entry:
                        entry.grn_number = challan.grn_number
                        entry.invoice_received = True
                        entry.invoice_received_at = helpers.get_ist_now()

                        # Move to Purchase Booking
                        entry.status = "pending_pb"

                        entry.updated_by = user_id

                        grn_synced = True

                else:
                    print("⚠️ Challan exists but GRN not done yet")

        db.session.commit()

        # -------------------------
        # Email Notification
        # -------------------------
        send_email_on_invoice_creation(
            subject="New PO Invoice Uploaded",
            recipients=["warehouse.ahmd@hairdramacompany.com"],
            invoice_data={
                "file_name": invoice.file_name,
                "invoice_id": invoice.id,
                "po_number": invoice.order_number,
            },
        )

        return APIResponse.respond(
            {
                "invoice_id": invoice.id,
                "file_name": invoice.file_name,
                "file_url": get_sas_url(invoice.file_url),
                "download_url": get_sas_url(invoice.download_url),
                "is_challan": invoice.is_challan,
                "document_type": document_type,
                "grn_synced_from_challan": grn_synced,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@po_processing_invoice_resources.route(
    "/get/<path:order_number>", methods=["GET"], strict_slashes=False
)
def get_po_invoice(order_number):
    try:
        print("🔍 Looking for invoice with order_number:", order_number)

        # Create aliases for the User model for each join
        InvoiceUser = aliased(User, name="InvoiceUser")
        GRNUser = aliased(User, name="GRNUser")
        PBUser = aliased(User, name="PBUser")

        # Now, join on all three user ID fields
        invoices = (
            db.session.query(PoInvoice, InvoiceUser, GRNUser, PBUser)
            .outerjoin(InvoiceUser, PoInvoice.invoice_uploaded_by == InvoiceUser.id)
            .outerjoin(GRNUser, PoInvoice.grn_uploaded_by == GRNUser.id)
            .outerjoin(PBUser, PoInvoice.purchase_booking_uploaded_by == PBUser.id)
            .filter(PoInvoice.order_number == order_number)
            .all()
        )

        if not invoices:
            return APIResponse.respond({"message": "No Invoice in Database"}, 204)

        result = [
            {
                "invoice_id": inv.PoInvoice.id,
                "file_name": inv.PoInvoice.file_name,
                "file_url": get_sas_url(inv.PoInvoice.file_url),
                "download_url": get_sas_url(inv.PoInvoice.download_url),
                "created_at": inv.PoInvoice.created_at,
                "grn_number": inv.PoInvoice.grn_number,
                "grn_date": inv.PoInvoice.grn_date,
                "purchase_booking_number": inv.PoInvoice.purchase_booking_number,
                "purchase_booking_date": inv.PoInvoice.purchase_booking_date,
                "remarks": inv.PoInvoice.remarks,
                "is_challan": inv.PoInvoice.is_challan,
                "gate_entry_id": inv.PoInvoice.gate_entry_id,
                # Get the name from the aliased User objects
                "invoice_uploaded_by_name": (
                    inv.InvoiceUser.name if inv.InvoiceUser else None
                ),
                "invoice_uploaded_by_email": (
                    inv.InvoiceUser.email if inv.InvoiceUser else None
                ),
                "invoice_uploaded_by_id": inv.PoInvoice.invoice_uploaded_by,
                "grn_uploaded_by_email": inv.GRNUser.email if inv.GRNUser else None,
                "grn_uploaded_by_id": inv.PoInvoice.grn_uploaded_by,
                "purchase_booking_uploaded_by_email": (
                    inv.PBUser.email if inv.PBUser else None
                ),
                "purchase_booking_uploaded_by_id": inv.PoInvoice.purchase_booking_uploaded_by,
                "extra_charges": (
                    float(inv.PoInvoice.extra_charges)
                    if getattr(inv.PoInvoice, "extra_charges", None) is not None
                    else None
                ),
                "extra_charges_remarks": getattr(
                    inv.PoInvoice, "extra_charges_remarks", None
                ),
            }
            for inv in invoices
        ]

        # print("✅ Found invoices:", len(result))
        # print("✅ Invoice Data:", result)
        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_processing_invoice_resources.route(
    "/update/<int:invoice_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def update_po_invoice(user_id, user_role, invoice_id):
    """Update GRN, Purchase Booking, Debit Note, and Remarks details for an invoice"""
    try:
        from datetime import datetime

        data = request.json
        invoice = PoInvoice.query.get(invoice_id)

        if not invoice:
            return APIResponse.respond({"message": "Invoice not found"}, 404)

        # === GRN Number & Date ===
        new_grn_number = data.get("grn_number")
        if new_grn_number and new_grn_number != invoice.grn_number:
            invoice.grn_number = new_grn_number
            if not invoice.grn_date:
                invoice.grn_date = datetime.utcnow()
                invoice.grn_uploaded_by = user_id

            send_email_on_Grn_creation(
                subject="New GRN Uploaded",
                recipients=["inder@hairdramacompany.com"],
                invoice_data={
                    "file_name": invoice.file_name,
                    "invoice_id": invoice.id,
                    "po_number": invoice.order_number,
                    "grn_number": invoice.grn_number,
                },
            )

        # === Purchase Booking Number & Date ===
        new_pb_number = data.get("purchase_booking_number")
        if new_pb_number and new_pb_number != invoice.purchase_booking_number:
            invoice.purchase_booking_number = new_pb_number
            if not invoice.purchase_booking_date:
                invoice.purchase_booking_date = datetime.utcnow()
                invoice.purchase_booking_uploaded_by = user_id

        # === 🚀 Debit Note Number & Date (NEW) ===
        new_dn_number = data.get("debit_note_number")
        if new_dn_number and new_dn_number != invoice.debit_note_number:
            invoice.debit_note_number = new_dn_number
            # We set the date only if it wasn't already set
            if not invoice.debit_note_date:
                invoice.debit_note_date = datetime.utcnow()

        # === Remarks ===
        new_remarks = data.get("remarks")
        if new_remarks is not None and new_remarks != invoice.remarks:
            invoice.remarks = new_remarks

        # === Extra Charges & Remarks ===
        if "extra_charges" in data:
            raw_ec = data.get("extra_charges")
            invoice.extra_charges = (
                float(raw_ec) if raw_ec not in [None, "", "null", "undefined"] else None
            )
        if "extra_charges_remarks" in data:
            raw_ec_rem = data.get("extra_charges_remarks")
            invoice.extra_charges_remarks = (
                raw_ec_rem if raw_ec_rem not in ["", "null", "undefined"] else None
            )

        db.session.commit()

        return APIResponse.respond(
            {
                "invoice_id": invoice.id,
                "order_number": invoice.order_number,
                "file_name": invoice.file_name,
                "grn_number": invoice.grn_number,
                "grn_date": str(invoice.grn_date) if invoice.grn_date else None,
                "purchase_booking_number": invoice.purchase_booking_number,
                "purchase_booking_date": (
                    str(invoice.purchase_booking_date)
                    if invoice.purchase_booking_date
                    else None
                ),
                # 🚀 Return Debit Note info in response
                "debit_note_number": invoice.debit_note_number,
                "debit_note_date": (
                    str(invoice.debit_note_date) if invoice.debit_note_date else None
                ),
                "extra_charges": (
                    float(invoice.extra_charges)
                    if getattr(invoice, "extra_charges", None) is not None
                    else None
                ),
                "extra_charges_remarks": getattr(invoice, "extra_charges_remarks", None),
                "remarks": invoice.remarks,
                "updated_at": str(invoice.updated_at) if invoice.updated_at else None,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@po_processing_invoice_resources.route(
    "/delete/<int:invoice_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def delete_po_invoice(user_id, user_role, invoice_id):
    try:
        invoice = PoInvoice.get_by_id(invoice_id)
        if not invoice:
            return APIResponse.respond({"message": "Invoice not found"}, 404)

        db.session.delete(invoice)
        db.session.commit()
        return APIResponse.respond({"message": "Invoice deleted successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


from sqlalchemy import case
from core.libs.azure_blob import get_sas_url


@po_processing_invoice_resources.route(
    "/approved/<path:order_number>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7])
def get_approved_po_invoice(user_id, user_role, order_number):
    try:

        invoices = (
            db.session.query(
                PoInvoice.order_number,
                PoInvoice.id.label("invoice_id"),
                PoInvoice.grn_number,
                PoInvoice.purchase_booking_number,
                case((PoInvoice.grn_number.isnot(None), True), else_=False).label(
                    "grn_approved"
                ),
                case(
                    (PoInvoice.purchase_booking_number.isnot(None), True), else_=False
                ).label("purchase_booking_approved"),
            )
            .join(
                OpenPurchaseOrder,
                PoInvoice.order_number == OpenPurchaseOrder.order_number,
            )
            .all()
        )

        if not invoices:
            return APIResponse.respond(
                {"message": "No invoices found for this order number"}, 404
            )

        # Convert SQLAlchemy Row -> dict
        result = {}
        for inv in invoices:
            inv_dict = dict(inv._asdict())
            order_number = inv_dict.pop("order_number")
            result.setdefault(order_number, []).append(inv_dict)

        if not result:
            result[order_number] = []

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_processing_invoice_resources.route(
    "/cron_po_processing", methods=["GET"], strict_slashes=False
)
def cron_po_processing():
    """
    Return invoices that have been generated in the last `days` days.
    Usage: GET /procurement/po_processing_invoice/cron_po_processing?days=3
    """
    try:
        days = request.args.get("days", default=1, type=int)
        cutoff_time = datetime.now(timezone.utc) - timedelta(days=days)

        invoice = (
            db.session.query(
                PoInvoice.id.label("invoice_id"),
                PoInvoice.order_number,
                PoInvoice.file_name,
                PoInvoice.download_url,
                PoInvoice.created_at,
            )
            .filter(PoInvoice.created_at >= cutoff_time)
            .all()
        )

        if not invoice:
            return APIResponse.respond({"message": "No Invoice in Database"}, 204)

        result = [dict(inv._asdict()) for inv in invoice]

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_processing_invoice_resources.route(
    "/open_orders", methods=["GET"], strict_slashes=False
)
def get_open_orders():
    """
    Returns all open purchase orders with related invoice info.
    Fields: order_number, date (OpenPurchaseOrder), created_at, grn_date, purchase_booking_date (PoInvoice)
    Usage: GET /procurement/po_processing_invoice/open_orders
    """
    try:
        # Join OpenPurchaseOrder with PoInvoice on order_number
        results = (
            db.session.query(
                OpenPurchaseOrder.order_number,
                OpenPurchaseOrder.date,
                OpenPurchaseOrder.due_on,
                PoInvoice.created_at,
                PoInvoice.grn_date,
                PoInvoice.purchase_booking_date,
            )
            .outerjoin(
                PoInvoice, PoInvoice.order_number == OpenPurchaseOrder.order_number
            )
            .filter(OpenPurchaseOrder.is_open == True)
            .all()
        )

        # Convert to list of dicts
        data = [
            {
                "order_number": r.order_number,
                "po_date": r.date.isoformat() if r.date else None,
                "po_due_on": r.due_on.isoformat() if r.due_on else None,
                "Invoice_created_at": (
                    r.created_at.isoformat() if r.created_at else None
                ),
                "grn_date": r.grn_date.isoformat() if r.grn_date else None,
                "purchase_booking_date": (
                    r.purchase_booking_date.isoformat()
                    if r.purchase_booking_date
                    else None
                ),
            }
            for r in results
        ]

        if not data:
            return jsonify({"message": "No open orders found"}), 204

        return jsonify({"data": data}), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500
