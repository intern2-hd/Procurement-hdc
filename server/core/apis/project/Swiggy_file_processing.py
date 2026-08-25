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
    ensure_multi_folder,
)
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.product import Product  # Assuming ORM model
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, current_app, request, jsonify
from werkzeug.utils import secure_filename

from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem

from core.models.Project.SwiggyVinculumInvoice import SwiggyVinculumInvoice


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import (
    extract_blinkit_rows,
    extract_blinkit_pdf_fields,
    extract_vinculum_invoice_fields,
    extract_eway_bill_fields,
    safe_filename,
    get_ist_now,
    send_ewaybill_dispatch_approval_mail,
    send_approval_mail_async,
    send_Vinculum_dispatch_approval_mail,
    normalize_gstin,
    extract_swiggy_excel_data,
    extract_swiggy_vinculum_invoice_fields,
)
from core.models.Project.States import State

from core.models.Project.Ticket import Ticket

from core.models.Project.Swiggy_file import SwiggyPOFile, SwiggyPOItem
from core.models.Project.Swiggy_eway_bill import SwiggyEWayBill, SwiggyEWayBillData

from difflib import SequenceMatcher

import json


Swiggy_file_processing_resources = Blueprint(
    "Swiggy_file_processing_resources", __name__
)


USER_ID = os.getenv("ONEDRIVE_USER_ID")


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS",
        {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv", "xls"},
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Swiggy_file_processing_resources.route(
    "/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_swiggy_file(user_id, user_role, ticket_id):

    file = request.files.get("file")

    print(
        f"Received file: {file.filename} for ticket_id: {ticket_id} from user_id: {user_id}"
    )

    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:

        # -----------------------------------
        # ONEDRIVE SETUP
        # -----------------------------------

        token = get_token()

        folder_id = f"swiggy_po_files/ticket_{ticket_id}/file_url"

        original_filename = secure_filename(file.filename)

        ext = original_filename.rsplit(".", 1)[1].lower()

        clean_name = original_filename.rsplit(".", 1)[0]

        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, unique_name)

        file.save(temp_path)

        # -----------------------------------
        # IMAGE -> PDF CONVERSION
        # -----------------------------------

        if ext in ["jpg", "jpeg", "png", "webp"]:

            img = Image.open(temp_path).convert("RGB")

            pdf_name = f"{uuid4().hex}.pdf"

            pdf_path = os.path.join(temp_dir, pdf_name)

            img.save(pdf_path, "PDF", resolution=100.0)

            os.remove(temp_path)

            temp_path = pdf_path

            unique_name = pdf_name

            ext = "pdf"

        # -----------------------------------
        # UPLOAD TO ONEDRIVE
        # -----------------------------------

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        download_url = view_url + "?download=1"

        # -----------------------------------
        # CREATE SWIGGY FILE RECORD
        # -----------------------------------

        swiggy_file = SwiggyPOFile(
            ticket_id=ticket_id,
            source_type=ext,
            original_filename=original_filename,
            file_url=view_url,
            onedrive_id=item_id,
            uploaded_by=user_id,
            processing_status="uploaded",
        )

        db.session.add(swiggy_file)

        db.session.flush()

        # -----------------------------------
        # EXTRACT DATA
        # -----------------------------------

        extracted_data = {}

        rows = []

        if ext in ["xlsx", "csv", "xls"]:
            # EXTRACT DATA FROM LOCAL FILE BEFORE WE REMOVE IT (if applicable, but there is no os.remove here in Swiggy? Wait, let's just use temp_path)
            extracted_data = extract_swiggy_excel_data(temp_path)
            print(f"Extracted Data: {extracted_data}")

        try:
            os.remove(temp_path)
        except:
            pass

        rows = extracted_data.get("items", [])

        # -----------------------------------
        # UPDATE FILE METADATA
        # -----------------------------------

        swiggy_file.po_number = extracted_data.get("po_number")

        swiggy_file.po_date = extracted_data.get("po_date")

        swiggy_file.vendor_name = extracted_data.get("vendor_name")

        swiggy_file.total_amount = extracted_data.get("total_amount")

        swiggy_file.processing_status = "parsed"

        # -----------------------------------
        # CREATE ITEMS
        # -----------------------------------

        mapped_count = 0

        unmapped_count = 0

        for row in rows:

            product = Product.query.filter_by(
                swiggy_item_code=row.get("item_code")
            ).first()

            mapping_status = "mapped" if product else "unmapped"

            if product:
                mapped_count += 1
            else:
                unmapped_count += 1

            item = SwiggyPOItem(
                file_id=swiggy_file.id,
                item_code=row.get("item_code"),
                product_description=row.get("product_description"),
                hsn_code=row.get("hsn_code"),
                qty=row.get("qty"),
                mrp=row.get("mrp"),
                ship_address=row.get("ship_address"),
                ship_city=row.get("ship_city"),
                ship_state=row.get("ship_state"),
                ship_pincode=row.get("ship_pincode"),
                unit_base_cost=row.get("unit_base_cost"),
                taxable_value=row.get("taxable_value"),
                gst_percent=row.get("gst_percent"),
                gst_amount=row.get("gst_amount"),
                total_amount=row.get("total_amount"),
                sku_id=product.id if product else None,
                mapping_status=mapping_status,
                raw_extracted_data=row,
            )

            db.session.add(item)

        # -----------------------------------
        # FINAL STATUS
        # -----------------------------------

        swiggy_file.mapping_status = "mapped" if unmapped_count == 0 else "partial"

        # -----------------------------------
        # FINAL COMMIT
        # -----------------------------------

        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond(
            {
                "file_id": swiggy_file.id,
                "file_url": get_sas_url(view_url),
                "rows_inserted": len(rows),
                "mapped_count": mapped_count,
                "unmapped_count": unmapped_count,
                "po_number": swiggy_file.po_number,
            },
            201,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


@Swiggy_file_processing_resources.route(
    "/get/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_swiggy_files(user_id, user_role, ticket_id):

    try:

        files = (
            SwiggyPOFile.query.filter_by(ticket_id=ticket_id)
            .order_by(SwiggyPOFile.id.desc())
            .all()
        )

        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(ticket_id)

        response = []

        for f in files:

            total_items = f.items.count()

            mapped_items = f.items.filter_by(mapping_status="mapped").count()

            unmapped_items = f.items.filter_by(mapping_status="unmapped").count()

            response.append(
                {
                    "file_id": f.id,
                    "po_number": f.po_number,
                    "po_date": (f.po_date.isoformat() if f.po_date else None),
                    "vendor_name": f.vendor_name,
                    "total_amount": f.total_amount,
                    "source_type": f.source_type,
                    "original_filename": f.original_filename,
                    "file_url": get_sas_url(f.file_url),
                    "processing_status": f.processing_status,
                    "mapping_status": f.mapping_status,
                    "uploaded_at": (
                        f.uploaded_at.isoformat() if f.uploaded_at else None
                    ),
                    "generated_excel_url": get_sas_url((f.generated_excel_url)),
                    "total_items": total_items,
                    "mapped_items": mapped_items,
                    "unmapped_items": unmapped_items,
                    "is_dispatch_approved": f.is_dispatch_approved,
                    "approved_at": (
                        f.approved_at.isoformat() if hasattr(f.approved_at, "isoformat") else str(f.approved_at)
                    ) if f.approved_at else None,
                    "approval_remarks": f.approval_remarks,
                    "is_courier_charge_available": f.is_courier_charge_available,
                    "courier_charges": f.courier_charges,
                    "security_otp": f.security_otp,
                    "ticket_deadline": (
                        ticket.deadline_date.isoformat()
                        if ticket and ticket.deadline_date
                        else None
                    ),
                }
            )

        return APIResponse.respond(response, 200)

    except Exception as e:

        return HDCoError.server_error(rollback_db=False, error=e)


@Swiggy_file_processing_resources.route(
    "/file-details/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_swiggy_file_details(user_id, user_role, file_id):

    try:

        file = SwiggyPOFile.query.get(file_id)

        print(f"Fetching details for file_id: {file_id}, found: {bool(file)}")

        if not file:

            return APIResponse.respond({"message": "File not found"}, 404)

        # ============================================================
        # ITEMS
        # ============================================================

        items_response = []

        for item in file.items.all():

            product = item.product

            items_response.append(
                {
                    # -----------------------------------
                    # SWIGGY ITEM
                    # -----------------------------------
                    "id": item.id,
                    "item_code": item.item_code,
                    "product_description": item.product_description,
                    "qty": item.qty,
                    "mrp": item.mrp,
                    "mapping_status": item.mapping_status,
                    # -----------------------------------
                    # SHIPPING
                    # -----------------------------------
                    "ship_address": item.ship_address,
                    "ship_city": item.ship_city,
                    "ship_state": item.ship_state,
                    "ship_pincode": item.ship_pincode,
                    "ship_phone": item.ship_phone,
                    "gst_no": item.gst_no,
                    # -----------------------------------
                    # PRODUCT DATA
                    # -----------------------------------
                    "sku_id": (product.id if product else None),
                    "sku_name": (product.sku if product else None),
                    "barcode": (product.barcode if product else None),
                    "image_url": (
                        safe_image_url(product.image_url) if product else None
                    ),
                    "category": (product.category if product else None),
                }
            )

        # ============================================================
        # VINCULUM INVOICE
        # ============================================================

        vinculum_invoice = (
            SwiggyVinculumInvoice.query.filter_by(swiggy_file_id=file.id)
            .order_by(SwiggyVinculumInvoice.id.desc())
            .first()
        )

        vinculum_response = None

        if vinculum_invoice:

            vinculum_response = {
                "id": vinculum_invoice.id,
                "po_number": vinculum_invoice.po_number,
                "external_order_no": vinculum_invoice.external_order_no,
                "invoice_no": vinculum_invoice.invoice_no,
                "ship_address": vinculum_invoice.ship_address,
                "ship_city": vinculum_invoice.ship_city,
                "ship_state": vinculum_invoice.ship_state,
                "ship_pincode": vinculum_invoice.ship_pincode,
                "ship_gst": vinculum_invoice.ship_gst,
                "grand_total": vinculum_invoice.grand_total,
                "taxable_amount": vinculum_invoice.taxable_amount,
                "gst_amount": vinculum_invoice.gst_amount,
                "comparison_status": vinculum_invoice.comparison_status,
                "comparison_remarks": vinculum_invoice.comparison_remarks,
                "raw_data": vinculum_invoice.raw_data,
                "uploaded_vinculum_url": vinculum_invoice.uploaded_vinculum_url,
                "vinculum_filename": vinculum_invoice.vinculum_filename,
                "created_at": (
                    vinculum_invoice.created_at.isoformat()
                    if vinculum_invoice.created_at
                    else None
                ),
            }

        # ============================================================
        # RESPONSE
        # ============================================================

        response = {
            "file_id": file.id,
            "po_number": file.po_number,
            "po_date": (file.po_date.isoformat() if file.po_date else None),
            "vendor_name": file.vendor_name,
            "total_amount": file.total_amount,
            "file_url": get_sas_url(file.file_url),
            "processing_status": file.processing_status,
            "mapping_status": file.mapping_status,
            "generated_excel_url": get_sas_url((file.generated_excel_url)),
            "is_dispatch_approved": file.is_dispatch_approved,
            "approved_at": (
                file.approved_at.isoformat() if hasattr(file.approved_at, "isoformat") else str(file.approved_at)
            ) if file.approved_at else None,
            "approval_remarks": file.approval_remarks,
            "is_courier_charge_available": file.is_courier_charge_available,
            "courier_charges": file.courier_charges,
            "security_otp": file.security_otp,
            "remaining_qty_remark": file.remaining_qty_remark,
            "items": items_response,
            "vinculum_invoice": vinculum_response,
        }

        print("response file ",response)

        return APIResponse.respond(response, 200)

    except Exception as e:

        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# ENDPOINT: POST /swiggy/remaining-qty-remark/<file_id>
# ---------------------------------------------------------------------------

@Swiggy_file_processing_resources.route(
    "/remaining-qty-remark/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_remaining_qty_remark(user_id, user_role, file_id):
    """
    Save a remark explaining why some PO quantity was not packed in cartons.
    Required before OTP/force-dispatch when remaining qty > 0.
    """
    try:
        data = request.get_json()
        remark = (data.get("remark") or "").strip()

        if not remark:
            return APIResponse.respond({"message": "Remark is required"}, 400)

        file = SwiggyPOFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)

        file.remaining_qty_remark = remark
        db.session.commit()

        return APIResponse.respond(
            {"message": "Remark saved", "remaining_qty_remark": remark}, 200
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Swiggy_file_processing_resources.route(
    "/generate-excel/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_swiggy_excel(user_id, user_role, file_id):

    try:

        # ---------------------------------------------------
        # FILE
        # ---------------------------------------------------

        file = SwiggyPOFile.query.get(file_id)

        if not file:

            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        # ---------------------------------------------------
        # TICKET
        # ---------------------------------------------------

        ticket = Ticket.query.get(file.ticket_id)

        if not ticket:

            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # ---------------------------------------------------
        # STATE → SWIGGY CUSTOMER CODE
        # ---------------------------------------------------

        customer_code = ""

        if ticket.shipped_to_state_id:

            state = State.query.get(ticket.shipped_to_state_id)

            if state and state.swiggy_customer_code:

                customer_code = state.swiggy_customer_code

        # ---------------------------------------------------
        # ITEMS
        # ---------------------------------------------------

        items = SwiggyPOItem.query.filter_by(file_id=file_id).all()

        if not items:

            return APIResponse.respond({"message": "No items found"}, 400)

        # ---------------------------------------------------
        # WORKBOOK
        # ---------------------------------------------------

        wb = Workbook()

        ws = wb.active

        ws.title = "Swiggy Orders"

        columns = [
            "External Order Number",
            "Order Type",
            "Order Owner",
            "Order Currency",
            "Customer Code",
            "Site Location",
            "Customer_TinNo",
            "Discount Code",
            "Discount Amt",
            "Address Type",
            "Ship To Name",
            "Ship Address 1",
            "Ship Address 2",
            "Ship Phone1",
            "Ship Email1",
            "Ship Country",
            "Ship State",
            "Ship City",
            "Ship Pincode",
            "Bill Address Same as Ship Address Flag",
            "Bill To Name",
            "Bill To Address 1",
            "Bill To Address 2",
            "Bill To Phone1",
            "Bill To Email1",
            "Bill To Country",
            "Bill To State",
            "Bill To City",
            "Bill To Pincode",
            "Disc Credit Coupan",
            "Shipping Charges",
            "Other Charge1",
            "Other Charge2",
            "Email Notification Flag",
            "Source Wh Location",
            "Is Hold",
            "Payment Fees",
            "Commissions",
            "Shipping Fees",
            "Status",
            "Order Date",
            "SKU",
            "Alternate SKU Code",
            "Order Qty",
            "UOM",
            "Unit Cost",
            "Tax Percent",
            "Discount Amount",
            "MRP",
            "MFG Date",
            "lineLevelUdf3",
            "lineLevelUdf4",
            "lineLevelUdf5",
        ]

        ws.append([])
        ws.append(columns)

        # ---------------------------------------------------
        # ORDER DATE
        # ---------------------------------------------------

        order_date = datetime.now().strftime("%d-%m-%y %H:%M:%S")

        # ---------------------------------------------------
        # ROWS
        # ---------------------------------------------------

        for item in items:

            product = item.product

            # -------------------------------------------
            # ADDRESS SPLIT
            # -------------------------------------------

            address_lines = []

            if item.ship_address:

                raw_lines = [
                    x.strip() for x in item.ship_address.split("\n") if x.strip()
                ]

                # -----------------------------------
                # REMOVE COMPANY NAME
                # REMOVE EMAIL
                # REMOVE CONTACT
                # REMOVE GST
                # -----------------------------------

                address_lines = []

                for line in raw_lines:

                    lower_line = line.lower()

                    # skip email
                    if "@" in line:
                        continue

                    # skip contact
                    if "contact" in lower_line:
                        continue

                    # skip gst
                    if "gst" in lower_line:
                        continue

                    # skip company name
                    if "scootsy logistics" in lower_line:
                        continue

                    address_lines.append(line)

            ship_address_1 = address_lines[0] if len(address_lines) > 0 else ""

            ship_address_2 = (
                ", ".join(address_lines[1:]) if len(address_lines) > 1 else ""
            )

            ship_phone = item.ship_phone or ""

            # -------------------------------------------
            # APPEND ROW
            # -------------------------------------------

            ws.append(
                [
                    # -----------------------------------
                    # ORDER INFO
                    # -----------------------------------
                    file.po_number or "",
                    "Prepaid",
                    "HAIR",
                    "INR",
                    customer_code or "",
                    "Offline Orders",
                    "",
                    "",
                    "",
                    "",
                    # -----------------------------------
                    # SHIPPING
                    # -----------------------------------
                    "SCOOTSY LOGISTICS PRIVATE LIMITED",
                    ship_address_1,
                    ship_address_2,
                    ship_phone,
                    "Podsproc.blr@swiggy.in",
                    "India",
                    item.ship_state or "",
                    item.ship_city or "",
                    item.ship_pincode or "",
                    "YES",
                    # -----------------------------------
                    # BILLING
                    # -----------------------------------
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    # -----------------------------------
                    # EXTRA
                    # -----------------------------------
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Gujarat-Bulk",
                    "",
                    "",
                    "",
                    "",
                    "Confirmed",
                    order_date,
                    # -----------------------------------
                    # PRODUCT
                    # -----------------------------------
                    (product.sku if product else ""),
                    "",
                    item.qty or 0,
                    "01",
                    item.unit_base_cost or "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Normal",
                ]
            )

        # ---------------------------------------------------
        # SAVE LOCAL
        # ---------------------------------------------------

        temp_dir = os.path.join(os.getcwd(), "upload")

        os.makedirs(temp_dir, exist_ok=True)

        excel_name = f"swiggy-final-{file_id}.xlsx"

        excel_path = os.path.join(temp_dir, excel_name)

        wb.save(excel_path)

        # ---------------------------------------------------
        # UPLOAD TO ONEDRIVE
        # ---------------------------------------------------

        token = get_token()

        folder_id = f"swiggy_po_files/ticket_{file.ticket_id}/generated_excel_url"

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=excel_path,
            file_name=excel_name,
        )

        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        os.remove(excel_path)

        # ---------------------------------------------------
        # UPDATE DB
        # ---------------------------------------------------

        file.generated_excel_url = excel_url

        file.generated_excel_filename = excel_name

        file.generated_excel_onedrive_id = item_id

        db.session.commit()

        # ---------------------------------------------------
        # RESPONSE
        # ---------------------------------------------------

        return APIResponse.respond(
            {
                "message": "Swiggy Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
                "file_id": file.id,
            },
            200,
        )

    except Exception as e:

        return HDCoError.server_error(rollback_db=True, error=e)


@Swiggy_file_processing_resources.route(
    "/update-file/<int:file_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def update_swiggy_file(user_id, user_role, file_id):

    file = request.files.get("file")

    if not file:

        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):

        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:

        # ---------------------------------------------------
        # EXISTING FILE
        # ---------------------------------------------------

        swiggy_file = SwiggyPOFile.query.get(file_id)

        if not swiggy_file:

            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        # ---------------------------------------------------
        # DELETE OLD ITEMS
        # ---------------------------------------------------

        SwiggyPOItem.query.filter_by(file_id=file_id).delete()

        # ---------------------------------------------------
        # ONEDRIVE SETUP
        # ---------------------------------------------------

        token = get_token()

        folder_id = f"swiggy_po_files/ticket_{swiggy_file.ticket_id}/original_filename"

        original_filename = secure_filename(file.filename)

        ext = original_filename.rsplit(".", 1)[1].lower()

        clean_name = original_filename.rsplit(".", 1)[0]

        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")

        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, unique_name)

        file.save(temp_path)

        # ---------------------------------------------------
        # IMAGE -> PDF
        # ---------------------------------------------------

        if ext in ["jpg", "jpeg", "png", "webp"]:

            img = Image.open(temp_path).convert("RGB")

            pdf_name = f"{uuid4().hex}.pdf"

            pdf_path = os.path.join(temp_dir, pdf_name)

            img.save(pdf_path, "PDF", resolution=100.0)

            os.remove(temp_path)

            temp_path = pdf_path

            unique_name = pdf_name

            ext = "pdf"

        # ---------------------------------------------------
        # UPLOAD NEW FILE
        # ---------------------------------------------------

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        download_url = view_url + "?download=1"

        # ---------------------------------------------------
        # EXTRACT DATA
        # ---------------------------------------------------

        extracted_data = {}

        rows = []

        if ext in ["xlsx", "xls", "csv"]:

            extracted_data = extract_swiggy_excel_data(temp_path)

        try:
            os.remove(temp_path)
        except:
            pass

        rows = extracted_data.get("items", [])

        # ---------------------------------------------------
        # UPDATE FILE DETAILS
        # ---------------------------------------------------

        swiggy_file.source_type = ext

        swiggy_file.original_filename = original_filename

        swiggy_file.file_url = view_url

        swiggy_file.onedrive_id = item_id

        swiggy_file.processing_status = "parsed"

        swiggy_file.po_number = extracted_data.get("po_number")

        swiggy_file.po_date = extracted_data.get("po_date")

        swiggy_file.vendor_name = extracted_data.get("vendor_name")

        swiggy_file.total_amount = extracted_data.get("total_amount")

        # ---------------------------------------------------
        # CREATE NEW ITEMS
        # ---------------------------------------------------

        mapped_count = 0
        unmapped_count = 0

        for row in rows:

            product = Product.query.filter_by(
                swiggy_item_code=row.get("item_code")
            ).first()

            mapping_status = "mapped" if product else "unmapped"

            if product:
                mapped_count += 1
            else:
                unmapped_count += 1

            item = SwiggyPOItem(
                file_id=swiggy_file.id,
                item_code=row.get("item_code"),
                product_description=row.get("product_description"),
                hsn_code=row.get("hsn_code"),
                qty=row.get("qty"),
                mrp=row.get("mrp"),
                ship_address=row.get("ship_address"),
                ship_city=row.get("ship_city"),
                ship_state=row.get("ship_state"),
                ship_pincode=row.get("ship_pincode"),
                ship_phone=row.get("ship_phone"),
                gst_no=row.get("gst_no"),
                unit_base_cost=row.get("unit_base_cost"),
                taxable_value=row.get("taxable_value"),
                gst_percent=row.get("gst_percent"),
                gst_amount=row.get("gst_amount"),
                total_amount=row.get("total_amount"),
                sku_id=(product.id if product else None),
                mapping_status=mapping_status,
                raw_extracted_data=row,
            )

            db.session.add(item)

        # ---------------------------------------------------
        # UPDATE MAPPING STATUS
        # ---------------------------------------------------

        swiggy_file.mapping_status = "mapped" if unmapped_count == 0 else "partial"

        # ---------------------------------------------------
        # RESET GENERATED EXCEL
        # ---------------------------------------------------

        swiggy_file.generated_excel_url = None

        swiggy_file.generated_excel_filename = None

        swiggy_file.generated_excel_onedrive_id = None

        # ---------------------------------------------------
        # COMMIT
        # ---------------------------------------------------

        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        # ---------------------------------------------------
        # RESPONSE
        # ---------------------------------------------------

        return APIResponse.respond(
            {
                "message": "Swiggy file updated successfully",
                "file_id": swiggy_file.id,
                "file_url": get_sas_url(view_url),
                "rows_inserted": len(rows),
                "mapped_count": mapped_count,
                "unmapped_count": unmapped_count,
                "po_number": swiggy_file.po_number,
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


def clean_swiggy_address(address):

    if not address:
        return ""

    address = address.lower()

    address = re.sub(r"[^a-z0-9\s]", " ", address)

    address = re.sub(r"\s+", " ", address)

    remove_words = ["india", "contact", "gstin", "swiggy", "private", "limited"]

    for word in remove_words:

        address = address.replace(word, "")

    return address.strip()


@Swiggy_file_processing_resources.route(
    "/vinculum/process/<int:swiggy_file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def process_swiggy_vinculum_invoice(user_id, user_role, swiggy_file_id):
    """
    Upload + OCR + Compare Swiggy Vinculum Invoice
    """

    try:

        # ---------------------------------------------------
        # FILE VALIDATION
        # ---------------------------------------------------

        pdf_file = request.files.get("file")

        if not pdf_file or not pdf_file.filename.lower().endswith(".pdf"):

            return APIResponse.respond({"message": "Valid PDF required"}, 400)

        # ---------------------------------------------------
        # FETCH SWIGGY FILE
        # ---------------------------------------------------

        swiggy_file = SwiggyPOFile.query.get(swiggy_file_id)
        print(
            f"Processing Vinculum Invoice for swiggy_file_id: {swiggy_file_id}, found: {bool(swiggy_file)}"
        )

        if not swiggy_file:

            return APIResponse.respond({"message": "Invalid swiggy_file_id"}, 404)

        # ---------------------------------------------------
        # TEMP SAVE
        # ---------------------------------------------------

        temp_dir = os.path.join(os.getcwd(), "upload")

        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, f"swiggy_vinculum_{uuid4().hex}.pdf")

        pdf_file.save(temp_path)

        # ---------------------------------------------------
        # EXTRACT PDF DATA
        # ---------------------------------------------------

        extracted = extract_swiggy_vinculum_invoice_fields(temp_path)

        print("SWIGGY VINCULUM EXTRACTED:", extracted)

        # ---------------------------------------------------
        # UPLOAD TO ONEDRIVE
        # ---------------------------------------------------

        token = get_token()

        folder_id = (
            f"swiggy_vinculum_invoices/ticket_{swiggy_file.ticket_id}/invoice_url"
        )

        onedrive_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=pdf_file.filename,
        )

        view_url = get_public_link(token, onedrive_id)["link"]["webUrl"].split("?")[0]

        try:
            os.remove(temp_path)
        except:
            pass

        # ---------------------------------------------------
        # SAVE DATABASE
        # ---------------------------------------------------

        invoice = SwiggyVinculumInvoice(
            swiggy_file_id=swiggy_file.id,
            po_number=swiggy_file.po_number,
            external_order_no=extracted.get("external_order_no"),
            invoice_no=extracted.get("invoice_no"),
            ship_address=extracted.get("shipping_address"),
            ship_city=extracted.get("ship_city"),
            ship_state=extracted.get("ship_state"),
            ship_pincode=extracted.get("ship_pincode"),
            ship_gst=extracted.get("ship_gst"),
            grand_total=extracted.get("grand_total"),
            taxable_amount=extracted.get("taxable_amount"),
            gst_amount=extracted.get("gst_amount"),
            raw_data=extracted,
            uploaded_vinculum_url=view_url,
            vinculum_filename=pdf_file.filename,
        )

        db.session.add(invoice)

        db.session.flush()

        # ---------------------------------------------------
        # FETCH PO ITEM
        # ---------------------------------------------------

        po_item = SwiggyPOItem.query.filter_by(file_id=swiggy_file.id).first()

        # ---------------------------------------------------
        # COMPARISON
        # ---------------------------------------------------

        comparison = {}

        if po_item:

            # -------------------------------------------
            # GST
            # -------------------------------------------

            po_gst = (po_item.gst_no or "").strip().upper()

            invoice_gst = (extracted.get("ship_gst") or "").strip().upper()

            gst_match = po_gst == invoice_gst

            # -------------------------------------------
            # ADDRESS
            # -------------------------------------------

            po_address = clean_swiggy_address(po_item.ship_address)

            invoice_address = clean_swiggy_address(extracted.get("ship_address"))

            address_match = (
                po_address in invoice_address or invoice_address in po_address
            )

            # -------------------------------------------
            # TOTAL
            # -------------------------------------------

            po_total = round(swiggy_file.total_amount or 0, 2)

            invoice_total = round(extracted.get("grand_total") or 0, 2)

            total_match = abs(po_total - invoice_total) < 2

            # Compare PO file's po_number against vinculum's external_order_no (primary)
            # and fall back to vinculum's po_number field if external_order_no is absent
            file_po = str(swiggy_file.po_number or "").strip().upper()
            inv_po = str(
                extracted.get("external_order_no") or extracted.get("po_number") or ""
            ).strip().upper()

            po_match = file_po == inv_po

            # -------------------------------------------
            # FINAL COMPARISON
            # -------------------------------------------

            comparison = {
                "po_number": {
                    "po": swiggy_file.po_number,
                    "invoice": extracted.get("external_order_no") or extracted.get("po_number"),
                    "match": po_match,
                },
                "gst_no": {"po": po_gst, "invoice": invoice_gst, "match": gst_match},
                "grand_total": {
                    "po": po_total,
                    "invoice": invoice_total,
                    "match": total_match,
                },
                "ship_address": {
                    "po": po_address,
                    "invoice": invoice_address,
                    "match": address_match,
                },
            }

            # -------------------------------------------
            # STATUS
            # -------------------------------------------

            all_match = all([po_match, gst_match, total_match, address_match])

            invoice.comparison_status = "matched" if all_match else "mismatch"

            invoice.comparison_remarks = json.dumps(comparison)

        # ---------------------------------------------------
        # COMMIT
        # ---------------------------------------------------

        db.session.commit()

        # ---------------------------------------------------
        # SEND APPROVAL MAIL IF BELOW E-WAY THRESHOLD
        # ---------------------------------------------------

        invoice_total_val = 0
        try:
            invoice_total_val = float(
                str(extracted.get("grand_total") or 0).replace(",", "")
            )
        except:
            invoice_total_val = 0

        if invoice_total_val <= 49999:
            ticket = Ticket.query.get(swiggy_file.ticket_id)
            recipient_user = ticket.owner if ticket else None
            recipient_email = recipient_user.email if recipient_user else None

            if recipient_email:
                t_id = swiggy_file.ticket_id
                t_name = ticket.project_name if ticket else "Project"
                deadline_str = (
                    ticket.deadline_date.strftime("%Y-%m-%d")
                    if ticket and ticket.deadline_date
                    else (datetime.utcnow() + timedelta(hours=48)).strftime("%Y-%m-%d")
                )

                email_subject = f"🚚 Action Required: Invoice Approval (E-Way Not Required) | Ticket #{t_id}"

                email_html = send_Vinculum_dispatch_approval_mail(
                    user_name=(
                        recipient_user.name if recipient_user else recipient_email
                    ),
                    ticket_id=t_id,
                    project_name=t_name,
                    eway_bill_no="N/A (Below Threshold)",
                    view_url=view_url,
                    deadline_date=deadline_str,
                )

                send_approval_mail_async(
                    subject=email_subject,
                    recipients=[recipient_email],
                    html_body=email_html,
                )

        # ---------------------------------------------------
        # RESPONSE
        # ---------------------------------------------------

        return APIResponse.respond(
            {
                "message": "Swiggy Vinculum invoice processed successfully",
                "invoice_id": invoice.id,
                "comparison": comparison,
                "pdf": {
                    "view_url": get_sas_url(view_url),
                    "filename": pdf_file.filename
                },
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


@Swiggy_file_processing_resources.route(
    "/vinculum/update/<int:swiggy_file_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def update_swiggy_vinculum_invoice(user_id, user_role, swiggy_file_id):
    """
    Update / Replace Swiggy Vinculum Invoice PDF
    """

    try:

        # ---------------------------------------------------
        # FILE VALIDATION
        # ---------------------------------------------------

        pdf_file = request.files.get("file")

        if not pdf_file or not pdf_file.filename.lower().endswith(".pdf"):

            return APIResponse.respond({"message": "Valid PDF required"}, 400)

        # ---------------------------------------------------
        # FETCH SWIGGY FILE
        # ---------------------------------------------------

        swiggy_file = SwiggyPOFile.query.get(swiggy_file_id)

        print(
            f"Updating Vinculum Invoice for swiggy_file_id: {swiggy_file_id}, found: {bool(swiggy_file)}"
        )

        if not swiggy_file:

            return APIResponse.respond({"message": "Invalid swiggy_file_id"}, 404)

        # ---------------------------------------------------
        # FETCH EXISTING INVOICE
        # ---------------------------------------------------

        invoice = SwiggyVinculumInvoice.query.filter_by(
            swiggy_file_id=swiggy_file.id
        ).first()

        if not invoice:

            return APIResponse.respond(
                {"message": "No existing vinculum invoice found"}, 404
            )

        # ---------------------------------------------------
        # TEMP SAVE
        # ---------------------------------------------------

        temp_dir = os.path.join(os.getcwd(), "upload")

        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, f"swiggy_vinculum_update_{uuid4().hex}.pdf")

        pdf_file.save(temp_path)

        # ---------------------------------------------------
        # EXTRACT PDF DATA
        # ---------------------------------------------------

        extracted = extract_swiggy_vinculum_invoice_fields(temp_path)

        print("UPDATED SWIGGY VINCULUM EXTRACTED:", extracted)

        # ---------------------------------------------------
        # UPLOAD TO ONEDRIVE
        # ---------------------------------------------------

        token = get_token()

        folder_id = (
            f"swiggy_vinculum_invoices/ticket_{swiggy_file.ticket_id}/invoice_url"
        )

        onedrive_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=pdf_file.filename,
        )

        view_url = get_public_link(token, onedrive_id)["link"]["webUrl"].split("?")[0]

        try:
            os.remove(temp_path)
        except:
            pass

        # ---------------------------------------------------
        # UPDATE DATABASE
        # ---------------------------------------------------

        invoice.external_order_no = extracted.get("external_order_no")

        invoice.invoice_no = extracted.get("invoice_no")

        invoice.ship_address = extracted.get("shipping_address")

        invoice.ship_city = extracted.get("ship_city")

        invoice.ship_state = extracted.get("ship_state")

        invoice.ship_pincode = extracted.get("ship_pincode")

        invoice.ship_gst = extracted.get("ship_gst")

        invoice.grand_total = extracted.get("grand_total")

        invoice.taxable_amount = extracted.get("taxable_amount")

        invoice.gst_amount = extracted.get("gst_amount")

        invoice.raw_data = extracted

        # ---------------------------------------------------
        # FETCH PO ITEM
        # ---------------------------------------------------

        po_item = SwiggyPOItem.query.filter_by(file_id=swiggy_file.id).first()

        # ---------------------------------------------------
        # COMPARISON
        # ---------------------------------------------------

        comparison = {}

        if po_item:

            # -------------------------------------------
            # GST
            # -------------------------------------------

            po_gst = (po_item.gst_no or "").strip().upper()

            invoice_gst = (extracted.get("ship_gst") or "").strip().upper()

            gst_match = po_gst == invoice_gst

            # -------------------------------------------
            # ADDRESS
            # -------------------------------------------

            po_address = clean_swiggy_address(po_item.ship_address)

            invoice_address = clean_swiggy_address(extracted.get("shipping_address"))

            address_match = (
                po_address in invoice_address or invoice_address in po_address
            )

            # -------------------------------------------
            # TOTAL
            # -------------------------------------------

            po_total = round(swiggy_file.total_amount or 0, 2)

            invoice_total = round(extracted.get("grand_total") or 0, 2)

            total_match = abs(po_total - invoice_total) < 2

            # -------------------------------------------
            # PO NUMBER
            # -------------------------------------------

            po_match = (
                str(swiggy_file.po_number or "").strip()
                == str(extracted.get("po_number") or "").strip()
            )

            # -------------------------------------------
            # FINAL COMPARISON
            # -------------------------------------------

            comparison = {
                "po_number": {
                    "po": swiggy_file.po_number,
                    "invoice": extracted.get("external_order_no"),
                    "match": po_match,
                },
                "gst_no": {"po": po_gst, "invoice": invoice_gst, "match": gst_match},
                "grand_total": {
                    "po": po_total,
                    "invoice": invoice_total,
                    "match": total_match,
                },
                "ship_address": {
                    "po": po_address,
                    "invoice": invoice_address,
                    "match": address_match,
                },
            }

            # -------------------------------------------
            # FINAL STATUS
            # -------------------------------------------

            all_match = all([po_match, gst_match, total_match, address_match])

            invoice.comparison_status = "matched" if all_match else "mismatch"

            invoice.comparison_remarks = json.dumps(comparison)

        # ---------------------------------------------------
        # COMMIT
        # ---------------------------------------------------

        db.session.commit()

        # ---------------------------------------------------
        # RESPONSE
        # ---------------------------------------------------

        return APIResponse.respond(
            {
                "message": "Swiggy Vinculum invoice updated successfully",
                "invoice_id": invoice.id,
                "comparison": comparison,
                "pdf": {
                    "view_url": get_sas_url(view_url),
                    "filename": pdf_file.filename
                },
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


def compare_eway_with_swiggy(swiggy_item, swiggy_file, eway_data):
    # GSTIN of recipient (only the number before comma)
    raw_swiggy_gst = swiggy_item.delivered_to_gst_no or swiggy_item.gst_no or ""
    swiggy_recipient_gstin = normalize_gstin(raw_swiggy_gst.split(",")[0].strip())

    raw_eway_recipient_gst = eway_data.gstin_of_recipient or ""
    eway_recipient_gstin = normalize_gstin(raw_eway_recipient_gst.split(",")[0].strip())

    # Doc Date
    date_match = False
    if swiggy_file.po_date and eway_data.doc_date:
        date_match = swiggy_file.po_date == eway_data.doc_date

    # Place of delivery
    a1 = clean_swiggy_address(swiggy_item.ship_address)
    a2 = clean_swiggy_address(eway_data.place_of_delivery)
    address_match_ok = bool(a1 and a2 and (a1 in a2 or a2 in a1))

    # Value of goods
    po_total = swiggy_file.total_amount or 0
    eway_total = eway_data.net_amount or 0
    amount_match = abs(po_total - eway_total) < 2.0

    return {
        "value_of_goods": {
            "swiggy": po_total,
            "eway": eway_total,
            "match": amount_match,
        },
        "doc_date": {
            "swiggy": swiggy_file.po_date.isoformat() if swiggy_file.po_date else None,
            "eway": eway_data.doc_date.isoformat() if eway_data.doc_date else None,
            "match": date_match,
        },
        "gstin_of_recipient": {
            "swiggy": swiggy_recipient_gstin,
            "eway": eway_recipient_gstin,
            "match": bool(
                swiggy_recipient_gstin
                and eway_recipient_gstin
                and swiggy_recipient_gstin == eway_recipient_gstin
            ),
        },
        "place_of_delivery": {
            "swiggy": swiggy_item.ship_address,
            "eway": eway_data.place_of_delivery,
            "match": address_match_ok,
        },
    }


@Swiggy_file_processing_resources.route(
    "/upload-ewaybill/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_swiggy_ewaybill_pdf(user_id, user_role, file_id):
    try:
        uploaded_file = request.files.get("file")
        if not uploaded_file:
            return APIResponse.respond({"message": "File not provided"}, 400)

        filename = safe_filename(uploaded_file.filename)
        allowed_ext = (".pdf", ".png", ".jpg", ".jpeg")

        if not filename.endswith(allowed_ext):
            return APIResponse.respond(
                {"message": "Only PDF or Image files are allowed"}, 400
            )

        swiggy_file = SwiggyPOFile.query.get(file_id)
        if not swiggy_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket = Ticket.query.get(swiggy_file.ticket_id)
        if not ticket:
            return APIResponse.respond(
                {"message": "No ticket associated with this file"}, 404
            )

        ticket_id = ticket.project_id
        recipient_user = ticket.owner  # Send to the owner to approve
        recipient_email = recipient_user.email if recipient_user else None
        recipient_name = recipient_user.name if recipient_user else "Owner"

        t_name = ticket.project_name or "Dispatch Project"
        deadline_str = (
            ticket.deadline_date.strftime("%Y-%m-%d")
            if ticket.deadline_date
            else (datetime.utcnow() + timedelta(hours=48)).strftime("%Y-%m-%d")
        )

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        ext = os.path.splitext(filename)[1]
        temp_name = f"{uuid4().hex}{ext}"
        temp_path = os.path.join(temp_dir, temp_name)
        uploaded_file.save(temp_path)

        extracted = extract_eway_bill_fields(temp_path)
        print("extracted eway bill fields:", extracted)

        token = get_token()

        pdf_folder_id = f"swiggy_eway_bills/ticket_{ticket_id}/bill_url"

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=pdf_folder_id,
            file_path=temp_path,
            file_name=filename,
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]

        try:
            os.remove(temp_path)
        except:
            pass

        # Parse extracted doc_date
        raw_doc_date = extracted.get("doc_date")
        doc_date_val = None
        if raw_doc_date:
            for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%Y/%m/%d"):
                try:
                    doc_date_val = datetime.strptime(raw_doc_date, fmt).date()
                    break
                except ValueError:
                    pass

        eway_bill = SwiggyEWayBill(
            swiggy_file_id=file_id,
            eway_bill_no=extracted.get("eway_bill_no"),
            bill_filename=uploaded_file.filename,
            bill_url=view_url,
            bill_onedrive_id=uploaded_item_id,
            uploaded_by=user_id,
        )

        db.session.add(eway_bill)
        db.session.flush()

        eway_data = SwiggyEWayBillData(
            eway_bill_id=eway_bill.id,
            place_of_delivery=extracted.get("place_of_delivery"),
            pincode_of_delivery=extracted.get("pincode_of_delivery"),
            gstin_of_suppliar=extracted.get("gstin_of_suppliar"),
            gstin_of_recipient=extracted.get("gstin_of_recipient"),
            net_amount=extracted.get("net_amount"),
            doc_date=doc_date_val,
            raw_extracted=extracted,
        )

        db.session.add(eway_data)

        swiggy_item = SwiggyPOItem.query.filter_by(file_id=file_id).first()

        comparison = None
        if swiggy_item:
            comparison = compare_eway_with_swiggy(swiggy_item, swiggy_file, eway_data)
            eway_data.comparison_result = comparison

        email_subject = f"🚚 Action Required: Swiggy E-Way Bill Approval | Ticket #{ticket_id} - {t_name}"

        email_html = send_ewaybill_dispatch_approval_mail(
            user_name=recipient_name,
            ticket_id=ticket_id,
            project_name=t_name,
            eway_bill_no=extracted.get("eway_bill_no"),
            view_url=view_url,
            deadline_date=deadline_str,
        )

        if recipient_email:
            send_approval_mail_async(
                subject=email_subject,
                recipients=[recipient_email],
                html_body=email_html,
            )
        else:
            print(f"⚠️ Skipping email: No owner email found for Ticket #{ticket_id}")

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "E-Way Bill uploaded & extracted successfully",
                "eway_bill_id": eway_bill.id,
                "eway_bill_no": eway_bill.eway_bill_no,
                "extracted": extracted,
                "file": {
                    "view_url": get_sas_url(view_url),
                    "filename": uploaded_file.filename,
                    "onedrive_id": uploaded_item_id,
                },
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Swiggy_file_processing_resources.route(
    "/ewaybill/compare/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_swiggy_ewaybill_comparison(user_id, user_role, file_id):
    try:
        record = (
            db.session.query(SwiggyEWayBillData, SwiggyEWayBill)
            .join(SwiggyEWayBill, SwiggyEWayBill.id == SwiggyEWayBillData.eway_bill_id)
            .filter(SwiggyEWayBill.swiggy_file_id == file_id)
            .order_by(SwiggyEWayBill.uploaded_at.desc())
            .first()
        )

        if not record:
            return APIResponse.respond({"message": "No E-Way Bill found"}, 404)

        eway_data, eway_bill = record

        if not eway_data.comparison_result:
            return APIResponse.respond({"message": "Comparison not available"}, 404)

        return APIResponse.respond(
            {
                "file_id": file_id,
                "eway_bill_no": eway_bill.eway_bill_no,
                "comparison": eway_data.comparison_result,
                "uploaded_at": (
                    eway_bill.uploaded_at.isoformat() if eway_bill.uploaded_at else None
                ),
                "file": {
                    "view_url": get_sas_url(eway_bill.bill_url),
                    "filename": eway_bill.bill_filename,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Swiggy_file_processing_resources.route(
    "/approve-dispatch/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_swiggy_dispatch(user_id, user_role, file_id):
    try:
        data = request.get_json() or {}
        force_approve = data.get("force_approve", False)
        user_remarks = data.get("remarks", "")
        delay_remark = data.get("delay_remark", "")
        is_courier_charge_available = data.get("is_courier_charge_available")
        courier_charges = data.get("courier_charges")

        swiggy_file = SwiggyPOFile.query.get_or_404(file_id)
        ticket = Ticket.query.get(swiggy_file.ticket_id)

        errors = []
        warnings = []

        full_now = get_ist_now()
        if isinstance(full_now, str):
            current_date = datetime.strptime(full_now.split(" ")[0], "%Y-%m-%d").date()
        else:
            current_date = full_now.date()

        # VALIDATE DEADLINE
        is_delayed = False
        if ticket.deadline_date and current_date > ticket.deadline_date:
            is_delayed = True
            if not delay_remark and not force_approve:
                errors.append(
                    f"Ticket is delayed. Deadline was {ticket.deadline_date}. Please provide a delay remark."
                )

        # DATA COMPARISON
        vinc_data = (
            SwiggyVinculumInvoice.query.filter_by(swiggy_file_id=file_id)
            .order_by(SwiggyVinculumInvoice.id.desc())
            .first()
        )
        eway_data = (
            SwiggyEWayBillData.query.join(SwiggyEWayBill)
            .filter(SwiggyEWayBill.swiggy_file_id == file_id)
            .first()
        )

        if vinc_data and vinc_data.comparison_remarks:
            try:
                v_comp = json.loads(vinc_data.comparison_remarks)
            except:
                v_comp = {}
            if v_comp.get("grand_total", {}).get("match") is False:
                errors.append("Vinculum Amount Mismatch")

        if eway_data and eway_data.comparison_result:
            e_comp = eway_data.comparison_result
            if e_comp.get("value_of_goods", {}).get("match") is False:
                errors.append("E-Way Value of Goods Mismatch")
            if e_comp.get("gstin_of_recipient", {}).get("match") is False:
                errors.append("E-Way Recipient GSTIN Mismatch")
            if e_comp.get("doc_date", {}).get("match") is False:
                errors.append("E-Way Document Date Mismatch")
            if e_comp.get("place_of_delivery", {}).get("match") is False:
                errors.append("E-Way Place of Delivery Mismatch")

        if is_courier_charge_available:
            if courier_charges is None:
                errors.append("Courier charges amount is required when available")
            else:
                try:
                    float(courier_charges)
                except ValueError:
                    errors.append("Invalid courier charges amount")

        if errors and not force_approve:
            return APIResponse.respond(
                {
                    "status": "error",
                    "message": "Validation Failed",
                    "details": errors,
                    "is_delayed": is_delayed,
                },
                400,
            )

        import random
        import string

        otp = "".join(random.choices(string.digits, k=6))

        swiggy_file.is_dispatch_approved = True
        swiggy_file.approved_at = full_now
        swiggy_file.approved_by = user_id
        swiggy_file.approval_remarks = user_remarks
        swiggy_file.security_otp = otp
        swiggy_file.otp_generated_at = full_now
        
        swiggy_file.is_courier_charge_available = is_courier_charge_available
        if is_courier_charge_available and courier_charges is not None:
            swiggy_file.courier_charges = float(courier_charges)
            swiggy_file.courier_charges_added_by = user_id
            swiggy_file.courier_charges_added_at = full_now

        final_status_remark = f"Approved by {user_id}. {user_remarks}"
        if delay_remark:
            final_status_remark += f" | Delay Reason: {delay_remark}"

        ticket.status_remarks = final_status_remark

        from core.models.user.user import User

        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"

        ticket.add_log(
            "Swiggy Dispatch Approved. Executive approved dispatch, OTP generated.",
            updater_email
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "status": "success",
                "message": "Dispatch approved and OTP generated",
                "security_otp": otp
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Swiggy_file_processing_resources.route("/ready-for-security", methods=["GET"])
@check_jwt
@role_required([1, 7, 12])
def get_ready_for_security(user_id, user_role):
    try:
        from core.models.Project.Ticket_carton import TicketCarton
        
        # Fetch Swiggy files that have excel generated but ticket not yet dispatched
        files = (
            SwiggyPOFile.query.join(Ticket)
            .filter(
                SwiggyPOFile.generated_excel_url.isnot(None),
                db.or_(Ticket.is_dispatched == False, Ticket.is_dispatched == None),
                Ticket.status.notin_(
                    ["Completed", "Cancelled", "completed", "cancelled"]
                ),
            )
            .all()
        )

        results = []
        for f in files:
            cartons = TicketCarton.query.filter_by(ticket_id=f.ticket_id).all()
            total_cartons_count = len(cartons)
            unscanned_cartons_count = sum(1 for c in cartons if not c.is_scanned)
            
            results.append(
                {
                    "file_id": f.id,
                    "ticket_id": f.ticket_id,
                    "project_name": Ticket.query.get(f.ticket_id).project_name if Ticket.query.get(f.ticket_id) else "",
                    "courier_charges": f.courier_charges,
                    "otp_generated_at": (
                        f.otp_generated_at.strftime("%Y-%m-%dT%H:%M:%S+05:30") if hasattr(f.otp_generated_at, "strftime") else str(f.otp_generated_at)
                    ) if f.otp_generated_at else None,
                    "approved_by": f.approved_by,
                    "total_cartons_count": total_cartons_count,
                    "unscanned_cartons_count": unscanned_cartons_count,
                }
            )

        return APIResponse.respond({"data": results}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Swiggy_file_processing_resources.route("/verify-otp/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def verify_security_otp(user_id, user_role, file_id):
    try:
        data = request.get_json()
        otp = data.get("otp")

        if not otp:
            return APIResponse.respond({"message": "OTP is required"}, 400)

        swiggy_file = SwiggyPOFile.query.get(file_id)
        if not swiggy_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        if swiggy_file.security_otp != str(otp):
            return APIResponse.respond({"message": "Invalid OTP"}, 400)

        # Validate that all cartons (if any) have been scanned
        from core.models.Project.Ticket_carton import TicketCarton

        cartons = TicketCarton.query.filter_by(ticket_id=swiggy_file.ticket_id).all()
        if cartons:
            unscanned_count = sum(1 for c in cartons if not c.is_scanned)
            if unscanned_count > 0:
                return APIResponse.respond(
                    {
                        "message": f"{unscanned_count} carton(s) have not been scanned by security."
                    },
                    400,
                )

        # Mark ticket as dispatched
        ticket = Ticket.query.get(swiggy_file.ticket_id)
        if ticket:
            ticket.is_dispatched = True
            ticket.is_dispatched_at = get_ist_now()
            ticket.is_dispatched_by = user_id

            # Mark the ticket as Completed
            ticket.status = "Completed"
            ticket.state = "completed"
            ticket.completion_date = get_ist_now()

            # Update sub-tickets
            db.session.query(Ticket).filter(
                Ticket.parent_id == ticket.project_id
            ).update(
                {"status": "Completed", "state": "completed", "completion_date": get_ist_now()}, synchronize_session=False
            )

            from core.models.user.user import User
            updater = User.query.get(user_id)
            updater_email = updater.email if updater else f"User {user_id}"

            ticket.add_log(
                "Ticket Dispatched. Security confirmed OTP and dispatched the order.",
                updater_email
            )

        db.session.commit()
        return APIResponse.respond({"message": "OTP verified and ticket dispatched successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
