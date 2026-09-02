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
from flask import Blueprint, current_app, request, jsonify
from werkzeug.utils import secure_filename

from core.models.Project.Hamleys_file import HamleysFile, HamleysFileItem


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
    extract_hamleys_po_data,
    send_Vinculum_dispatch_approval_mail,
)
from core.models.Project.States import State
from core.models.Project.Blinkit_Vinculum import VinculumInvoice, VinculumInvoiceData
from core.models.Project.Eway_bill import EWayBill, EWayBillData
from core.models.Project.Ticket import Ticket
from core.models.Project.Hamleys_Vinculam import (
    HamleysVinculumInvoice,
    HamleysVinculumInvoiceData,
)
from core.models.Project.Hamleys_eway_bill import HamleysEWayBill, HamleysEWayBillData

from difflib import SequenceMatcher
from core.libs.azure_blob import get_sas_url


Hamleys_file_processing_resources = Blueprint(
    "Hamleys_file_processing_resources", __name__
)

USER_ID = os.getenv("ONEDRIVE_USER_ID")


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Hamleys_file_processing_resources.route(
    "/upload-hamleys/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_hamleys_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "file not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()

        # OneDrive folder
        folder_id = f"hamleys_files/ticket_{ticket_id}/file_path"

        # Save temporarily
        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Convert image → pdf
        if ext in ["jpg", "jpeg", "png", "webp"]:
            img = Image.open(temp_path).convert("RGB")
            pdf_name = f"{uuid4().hex}.pdf"
            pdf_path = os.path.join(temp_dir, pdf_name)
            img.save(pdf_path, "PDF", resolution=100.0)
            os.remove(temp_path)
            temp_path = pdf_path
            unique_name = pdf_name

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # Extract data from the local file BEFORE we remove it
        extracted_data = extract_hamleys_po_data(temp_path)

        os.remove(temp_path)

        # Save File record
        file_record = HamleysFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
        )

        db.session.add(file_record)
        db.session.flush()

        ticket = Ticket.query.get(ticket_id)

        ticket_state_name = (
            ticket.shipped_to_state.state_name if ticket.shipped_to_state else None
        )
        ticket_city_name = ticket.shipped_to_city
        ticket_store_code = (
            ticket.hamleys_store.store_code if ticket.hamleys_store else None
        )

        header_info = extracted_data.get("header", {})
        item_rows = extracted_data.get("items", [])

        print("api rows extracted data", extracted_data)

        for row in item_rows:
            # 1. Helper to safely convert extracted strings to numbers
            def safe_float(value):
                try:
                    return float(str(value).replace(",", "").strip()) if value else 0.0
                except ValueError:
                    return 0.0

            # 2. Convert raw data to floats for calculation
            base_cost = safe_float(row.get("base_cost"))
            # Default to 5 if igst_percent is missing or invalid
            tax_rate = safe_float(("5"))

            # 3. Apply Maths:
            # Calculate the tax value (e.g., 5% of 100 = 5)
            tax_value = (base_cost * tax_rate) / 100
            # Final price = base_cost + tax_value
            final_unit_price = base_cost + tax_value

            # 4. Find product by EAN (barcode)
            product = Product.query.filter(
                Product.barcode == row.get("ean_code")
            ).first()

            item = HamleysFileItem(
                file_id=file_record.id,
                ean_code=row.get("ean_code"),
                article_no=row.get("article_no"),
                sku_id=product.id if product else None,
                qty=row.get("qty"),
                mrp=row.get("mrp"),
                unit_rate=base_cost,  # This is your original base cost
                igst_rate=tax_rate,  # The percentage (e.g., 5.0)
                # ADDED CALCULATION HERE
                final_unit_price=round(final_unit_price, 2),
                # Header data
                external_order_number=header_info.get("external_no"),
                store_name=header_info.get("store_name"),
                store_code=ticket_store_code,
                ship_address=header_info.get("ship_address"),
                ship_pincode=header_info.get("pincode") or row.get("ship_pincode"),
                gst_no=header_info.get("gst_no"),
                net_amount=header_info.get("net_amount"),
                # Fallback logic
                ship_city=ticket_city_name,
                ship_state=ticket_state_name,
            )
            db.session.add(item)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Hamleys file processed successfully",
                "file_id": file_record.id,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Hamleys_file_processing_resources.route(
    "/get-hamleys-data/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_hamleys_data(user_id, user_role, ticket_id):
    """
    Fetches all Hamleys file records and their associated extracted items for a given ticket.
    """
    try:
        # 1. Query all files associated with the ticket
        files = HamleysFile.query.filter_by(ticket_id=ticket_id).all()

        if not files:
            return APIResponse.respond([], 200)

        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(ticket_id)

        result = []
        for file_record in files:
            # 2. Query items for each file
            items = HamleysFileItem.query.filter_by(file_id=file_record.id).all()

            item_list = []
            for item in items:
                item_list.append(
                    {
                        "id": item.id,
                        "ean_code": item.ean_code,
                        "article_no": item.article_no,
                        "sku_id": item.sku_id,
                        "qty": item.qty,
                        "mrp": item.mrp,
                        "unit_rate": item.unit_rate,
                        "igst_rate": item.igst_rate,
                        "final_unit_price": item.final_unit_price,
                        "external_order_number": item.external_order_number,
                        "store_name": item.store_name,
                        "store_code": item.store_code,
                        "ship_address": item.ship_address,
                        "ship_pincode": item.ship_pincode,
                        "ship_city": item.ship_city,
                        "ship_state": item.ship_state,
                        "gst_no": item.gst_no,
                        "allocated_courier_charge": item.allocated_courier_charge,
                    }
                )

            result.append(
                {
                    "file_id": file_record.id,
                    "original_filename": file_record.original_filename,
                    "file_path": get_sas_url(file_record.file_path),
                    "uploaded_at": (
                        file_record.uploaded_at.isoformat()
                        if file_record.uploaded_at
                        else None
                    ),
                    "uploaded_by": file_record.uploaded_by,
                    "generated_excel_url": get_sas_url(file_record.generated_excel_url),
                    "generated_excel_filename": file_record.generated_excel_filename,
                    "is_dispatched_approved": file_record.is_dispatched_approved,
                    "approval_remarks": file_record.approval_remarks,
                    "approval_at": (
                        file_record.dispatched_approved_at.isoformat()
                        if file_record.dispatched_approved_at
                        else None
                    ),
                    "is_courier_charge_available": file_record.is_courier_charge_available,
                    "courier_charges": file_record.courier_charges,
                    "security_otp": file_record.security_otp,
                    "remaining_qty_remark": file_record.remaining_qty_remark,
                    "otp_generated_at": (
                        file_record.otp_generated_at.isoformat()
                        if file_record.otp_generated_at
                        else None
                    ),
                    "ticket_deadline": (
                        ticket.deadline_date.isoformat()
                        if ticket and ticket.deadline_date
                        else None
                    ),
                    "total_qty": file_record.total_qty,
                    "charge_per_qty": file_record.charge_per_qty,
                    "items_count": len(item_list),
                    "items": item_list,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


def clean_hamleys_address(address_raw):
    if not address_raw:
        return ""

    # 1. Convert to uppercase for consistent comparison
    cleaned = address_raw.upper()

    # 2. List of prefixes and noise to remove
    # Added "RELIANCE BRANDS LIMITED" without requiring numbers after it
    patterns_to_remove = [
        r"TOTAL BASIC VALUE INR [\d,.]+",
        r"TOTAL IGST INR [\d,.]+",
        r"TOTAL GST INR [\d,.]+",
        r"RELIANCE BRANDS LIMITED",
        r"RLHL HAMLEYS",
        r"RBL HAMLEYS",
        r"DELIVERY ADDRESS\s*:",
    ]

    for pattern in patterns_to_remove:
        cleaned = re.sub(pattern, "", cleaned, flags=re.IGNORECASE)

    # 3. Standardize formatting
    # Replace newlines with spaces, remove specific punctuation, strip whitespace
    cleaned = cleaned.replace("\n", " ")
    cleaned = re.sub(r'[,"\'\.]', "", cleaned)  # Remove commas, quotes, dots

    # 4. Collapse multiple spaces into one single space
    cleaned = " ".join(cleaned.split())

    return cleaned.strip()


@Hamleys_file_processing_resources.route(
    "/generate-hamleys-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_hamleys_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch the Hamleys File record
        file_record = HamleysFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket_id = file_record.ticket_id

        # 2. Fetch all items associated with this file
        items = HamleysFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found for this file"}, 400)

        # 3. Create Excel Workbook
        wb = Workbook()
        ws = wb.active
        ws.title = "Hamleys Order Data"

        # Define columns based on your ERP/Vinculum requirements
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
            "Priority",
        ]

        ws.append([])
        ws.append(columns)

        order_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # 4. Write data rows
        for item in items:
            # Get internal SKU from Product table using barcode (EAN)
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku_code = product.sku if product else ""

            raw_address = item.ship_address or ""
            final_address = clean_hamleys_address(raw_address)

            ws.append(
                [
                    item.external_order_number or "",  # External Order Number (PO No)
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    "INR",  # Order Currency
                    item.store_code or "",  # Customer Code (Hamleys Store ID)
                    "Hamleys (Reliance Brand Limited)",  # Site Location
                    "",  # Customer_TinNo (GST)
                    "",
                    "",  # Discount Code, Discount Amt
                    "",  # Address Type
                    "Reliance Brands Limited",  # Ship To Name
                    final_address or "",  # Ship Address 1
                    "",  # Ship Address 2
                    "9289090710",  # Ship Phone1 (Hamleys POs often lack phone)
                    "Abhishek@hairdramacompany.com",  # Ship Email1
                    "India",  # Ship Country
                    item.ship_state or "",  # Ship State
                    item.ship_city or "",  # Ship City
                    item.ship_pincode or "",  # Ship Pincode
                    "YES",  # Bill Address Same as Ship Address
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",  # Billing fields (Same as Ship)
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Gujarat-Bulk",  # Charges/Fees
                    "",
                    "",
                    "",
                    "",  # Wh Location, Hold, status
                    "Confirmed",  # Status
                    order_date,  # Order Date
                    sku_code,  # SKU
                    "",  # Alternate SKU Code (Hamleys Article No)
                    item.qty or 0,  # Order Qty
                    "01",  # UOM
                    item.final_unit_price or 0,  # Unit Cost (Base Rate)
                    "",  # Tax Percent
                    "",  # Discount Amount
                    "",  # MRP
                    "",  # MFG Date
                    "",
                    "",
                    "",  # UDF fields
                    "Normal",  # Priority
                ]
            )

        # 5. Save locally and upload to OneDrive
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"hamleys-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = f"hamleys_files/ticket_{ticket_id}/generated_excel_url"

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=excel_path,
            file_name=excel_name,
        )

        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        os.remove(excel_path)

        # 6. Update HamleysFile record with Excel info
        file_record.generated_excel_url = excel_url
        # Note: Ensure these columns exist in your HamleysFile model
        # file_record.generated_excel_file_id = item_id
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Hamleys Excel generated & uploaded successfully",
                "excel_url": get_sas_url(excel_url),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Hamleys_file_processing_resources.route(
    "/vinculum/process/<int:hamleys_file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def process_hamleys_vinculum_invoice(user_id, user_role, hamleys_file_id):
    """
    Handles Hamleys Vinculum PDF upload, OCR extraction,
    and comparison with PO items.
    """
    try:
        pdf_file = request.files.get("file")
        if not pdf_file or not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Valid PDF file required"}, 400)

        # Fetch the original Hamleys File (PO) record
        h_file = HamleysFile.query.get(hamleys_file_id)
        if not h_file:
            return APIResponse.respond({"message": "Hamleys File ID not found"}, 404)

        # ---------------- 1. TEMP SAVE & EXTRACT ----------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"hamleys_vinc_{uuid4().hex}.pdf")
        pdf_file.save(temp_path)

        ticket = h_file.ticket

        # Using your OCR helper for Hamleys Invoices
        extracted = extract_vinculum_invoice_fields(temp_path)
        print("Extracted_vinculum", extracted)

        # ---------------- 2. UPLOAD TO ONEDRIVE ----------------
        token = get_token()
        folder_id = f"hamleys_vinculum_invoices/ticket_{h_file.ticket_id}/invoice_url"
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

        # ---------------- 3. SAVE TO DATABASE ----------------
        invoice = HamleysVinculumInvoice(
            hamleys_file_id=hamleys_file_id,
            invoice_filename=pdf_file.filename,
            invoice_url=view_url,
            invoice_onedrive_id=onedrive_id,
            uploaded_by=user_id,
        )
        db.session.add(invoice)
        db.session.flush()

        invoice_data = HamleysVinculumInvoiceData(
            vinculum_invoice_id=invoice.id,
            ro_number=extracted.get("ro_number"),
            gst_no=extracted.get("gst_no"),
            ship_address=extracted.get("ship_address"),
            total_net_amount=extracted.get("net_amount"),
            raw_extracted=extracted,
        )
        db.session.add(invoice_data)
        db.session.flush()

        # ---------------- 4. COMPARISON LOGIC ----------------
        # Get PO data (PO data is in HamleysFileItem)
        po_item = HamleysFileItem.query.filter_by(file_id=hamleys_file_id).first()

        clean_po_addr = clean_hamleys_address(po_item.ship_address)
        clean_vinc_addr = clean_hamleys_address(invoice_data.ship_address)

        # Calculate match
        # Option A: Strict (Now more likely to pass because punctuation/company name is gone)
        is_match = clean_po_addr == clean_vinc_addr

        # Option B: Partial (Better for OCR)
        # Checks if the main parts of the address exist in both
        is_match = (clean_po_addr in clean_vinc_addr) or (
            clean_vinc_addr in clean_po_addr
        )

        comparison = None
        if po_item:
            comparison = {
                "ro_number": {
                    "po": po_item.external_order_number,
                    "invoice": invoice_data.ro_number,
                    "match": str(po_item.external_order_number).strip()
                    == str(invoice_data.ro_number).strip(),
                },
                "gst_no": {
                    "po": po_item.gst_no,
                    "invoice": invoice_data.gst_no,
                    "match": po_item.gst_no == invoice_data.gst_no,
                },
                "net_amount": {
                    "po": po_item.net_amount,
                    "invoice": invoice_data.total_net_amount,
                    "match": abs(
                        (po_item.net_amount or 0) - (invoice_data.total_net_amount or 0)
                    )
                    < 1.0,
                },
                "ship_address": {
                    "po": clean_po_addr,
                    "invoice": clean_vinc_addr,
                    "match": is_match,
                },
            }
            invoice_data.comparison_result = comparison

        net_amt = float(extracted.get("net_amount") or 0)
        recipient_email = ticket.requester.email if ticket.requester else None

        if net_amt <= 49999 and recipient_email:
            email_subject = f"🚚 Action Required: Hamleys Vinculam File Bill Approval | Ticket #{ticket.project_id}"
            email_html = send_Vinculum_dispatch_approval_mail(
                user_name=recipient_email,
                ticket_id=ticket.project_id,
                project_name=ticket.project_name,
                eway_bill_no=extracted.get("ro_number"),
                view_url=view_url,
                deadline_date=(
                    ticket.deadline_date.strftime("%Y-%m-%d")
                    if ticket.deadline_date
                    else "N/A"
                ),
            )
            send_approval_mail_async(
                subject=email_subject,
                recipients=[recipient_email],
                html_body=email_html,
            )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Hamleys Vinculum invoice processed successfully",
                "invoice_id": invoice.id,
                "comparison": comparison,
                "pdf": {"view_url": get_sas_url(view_url)},
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Hamleys_file_processing_resources.route(
    "/vinculum/compare/<int:hamleys_file_id>", methods=["GET"]
)
@check_jwt
def get_hamleys_vinculum_comparison(user_id, user_role, hamleys_file_id):
    try:
        record = (
            db.session.query(HamleysVinculumInvoiceData, HamleysVinculumInvoice)
            .join(
                HamleysVinculumInvoice,
                HamleysVinculumInvoice.id
                == HamleysVinculumInvoiceData.vinculum_invoice_id,
            )
            .filter(HamleysVinculumInvoice.hamleys_file_id == hamleys_file_id)
            .order_by(HamleysVinculumInvoice.uploaded_at.desc())
            .first()
        )

        if not record:
            return APIResponse.respond({"message": "No Vinculum invoice found"}, 404)

        invoice_data, invoice = record

        return APIResponse.respond(
            {
                "hamleys_file_id": hamleys_file_id,
                "comparison": invoice_data.comparison_result,
                "uploaded_at": invoice.uploaded_at,
                "pdf": {
                    "view_url": get_sas_url(invoice.invoice_url),
                    "filename": invoice.invoice_filename,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


ADDRESS_PREFIXES = [
    r"\bdelivered\s*to\b",
    r"\bdeliver\s*to\b",
    r"\bship\s*to\b",
    r"\bbill\s*to\b",
]


def normalize_address(address: str) -> str:
    if not address:
        return ""

    addr = address.lower()
    addr = addr.replace(":", " ")
    for prefix in ADDRESS_PREFIXES:
        addr = re.sub(prefix, "", addr, flags=re.IGNORECASE)

    # Remove country & contact noise
    addr = re.sub(r"\bindia\b", "", addr)
    addr = re.sub(r"\bcontact\b.*", "", addr)

    # Remove non-alphanumeric characters
    addr = re.sub(r"[^a-z0-9\s]", " ", addr)
    addr = re.sub(r"\s+", " ", addr)

    return addr.strip()


def address_match(blinkit_addr: str, vinculum_addr: str) -> bool:
    b = normalize_address(blinkit_addr)
    v = normalize_address(vinculum_addr)

    if not b or not v:
        return False

    # Core logic: containment match
    return v in b or b in v


def normalize_gstin(gstin: str | None) -> str | None:
    if not gstin:
        return None
    gstin = str(gstin).upper().replace(" ", "")
    # Common OCR character corrections
    replacements = {"Z": "7", "O": "0", "I": "1"}
    for char, replacement in replacements.items():
        gstin = gstin.replace(char, replacement)
    return gstin


def compare_eway_with_hamleys(hamleys_invoice, eway_data):
    """
    Compares Hamleys Invoice Data against E-Way Bill Data.
    """
    # Normalize GSTINs
    # Note: Using your model field names like gstin_recipient
    inv_recipient_gstin = normalize_gstin(hamleys_invoice.gst_no)
    eway_recipient_gstin = normalize_gstin(eway_data.gstin_of_recipient)

    # We assume supplier GST might be coming from a config or a specific field
    # if added to model
    eway_supplier_gstin = normalize_gstin(eway_data.gstin_of_supplier)

    return {
        "gstin_of_supplier": {
            "hamleys": "24AAGCH4798B1ZK",
            "eway": eway_supplier_gstin,
            "match": bool(
                "24AAGCH4798B1ZK"
                and eway_supplier_gstin
                and "24AAGCH4798B1ZK" == eway_supplier_gstin
            ),
        },
        "gstin_of_recipient": {
            "hamleys": inv_recipient_gstin,
            "eway": eway_recipient_gstin,
            "match": bool(
                inv_recipient_gstin
                and eway_recipient_gstin
                and inv_recipient_gstin == eway_recipient_gstin
            ),
        },
        "net_amount": {
            "hamleys": hamleys_invoice.net_amount,
            "eway": eway_data.net_amount,
            "match": abs(
                (hamleys_invoice.net_amount or 0) - (eway_data.net_amount or 0)
            )
            < 1.0,
        },
        "pincode_of_delivery": {
            "hamleys": hamleys_invoice.ship_pincode,
            "eway": eway_data.pincode_of_delivery,
            "match": str(hamleys_invoice.ship_pincode)
            == str(eway_data.pincode_of_delivery),
        },
        "place_of_delivery": {
            "hamleys": hamleys_invoice.ship_address,  # or ship_address if available
            "eway": eway_data.place_of_delivery,
            "match": address_match(
                hamleys_invoice.ship_address, eway_data.place_of_delivery
            ),
        },
    }


@Hamleys_file_processing_resources.route(
    "/upload-ewaybill/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_hamleys_ewaybill_pdf(user_id, user_role, file_id):
    try:
        uploaded_file = request.files.get("file")
        if not uploaded_file:
            return APIResponse.respond({"message": "File not provided"}, 400)

        hamleys_file = HamleysFile.query.get(file_id)
        if not hamleys_file:
            return APIResponse.respond({"message": "Invalid hamleys_file_id"}, 404)

        ticket = hamleys_file.ticket

        # 1. OCR Extraction
        temp_path = os.path.join(os.getcwd(), "upload", f"{uuid4().hex}.pdf")
        uploaded_file.save(temp_path)
        extracted = extract_eway_bill_fields(temp_path)

        # 2. Storage (OneDrive)
        token = get_token()
        folder_id = f"hamleys_eway_bills/ticket_{ticket.project_id}/bill_url"
        uploaded_item_id = upload_file_by_id(
            token, folder_id, temp_path, uploaded_file.filename
        )
        view_url = get_public_link(token, uploaded_item_id)["link"]["webUrl"].split(
            "?"
        )[0]
        os.remove(temp_path)

        # 3. Database Entry
        eway_bill = HamleysEWayBill(
            hamleys_file_id=file_id,
            eway_bill_no=extracted.get("eway_bill_no"),
            bill_filename=uploaded_file.filename,
            bill_url=view_url,
            bill_onedrive_id=uploaded_item_id,
            uploaded_by=user_id,
        )
        db.session.add(eway_bill)
        db.session.flush()

        eway_data = HamleysEWayBillData(
            eway_bill_id=eway_bill.id,
            place_of_delivery=extracted.get("place_of_delivery"),
            pincode_of_delivery=extracted.get("pincode_of_delivery"),
            gstin_of_supplier=extracted.get("gstin_of_suppliar"),
            gstin_of_recipient=extracted.get("gstin_of_recipient"),
            net_amount=extracted.get("net_amount"),
            raw_extracted=extracted,
        )
        db.session.add(eway_data)

        # 4. PERFORM COMPARISON (Blinkit-style)
        hamleys_invoice = HamleysFileItem.query.filter_by(file_id=file_id).first()
        comparison = None
        if hamleys_invoice:
            comparison = compare_eway_with_hamleys(hamleys_invoice, eway_data)
            eway_data.comparison_result = comparison

        # 5. CONDITIONAL EMAIL TRIGGER
        # Condition: only send if net_amount > 49,999
        net_amt = float(extracted.get("net_amount") or 0)
        recipient_email = ticket.requester.email if ticket.requester else None

        if net_amt > 49999 and recipient_email:
            email_subject = f"🚚 Action Required: Hamleys E-Way Bill Approval | Ticket #{ticket.project_id}"
            email_html = send_ewaybill_dispatch_approval_mail(
                user_name=recipient_email,
                ticket_id=ticket.project_id,
                project_name=ticket.project_name,
                eway_bill_no=extracted.get("eway_bill_no"),
                view_url=view_url,
                deadline_date=(
                    ticket.deadline_date.strftime("%Y-%m-%d")
                    if ticket.deadline_date
                    else "N/A"
                ),
            )
            send_approval_mail_async(
                subject=email_subject,
                recipients=[recipient_email],
                html_body=email_html,
            )

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Hamleys E-Way Bill processed successfully",
                "eway_bill_id": eway_bill.id,
                "comparison": comparison,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Hamleys_file_processing_resources.route(
    "/ewaybill/compare/<int:file_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_hamleys_ewaybill_comparison(user_id, user_role, file_id):
    """
    Retrieves the comparison result between Hamleys Invoice and E-Way Bill.
    """
    try:
        # Join HamleysEWayBillData with HamleysEWayBill to filter by hamleys_file_id
        record = (
            db.session.query(HamleysEWayBillData, HamleysEWayBill)
            .join(
                HamleysEWayBill, HamleysEWayBill.id == HamleysEWayBillData.eway_bill_id
            )
            .filter(HamleysEWayBill.hamleys_file_id == file_id)
            .order_by(HamleysEWayBill.uploaded_at.desc())
            .first()
        )

        if not record:
            return APIResponse.respond(
                {"message": "No Hamleys E-Way Bill found for this file"}, 404
            )

        eway_data, eway_bill = record

        # Check if OCR/Comparison has been performed
        if not eway_data.comparison_result:
            return APIResponse.respond(
                {"message": "Comparison result not yet generated"}, 404
            )

        return APIResponse.respond(
            {
                "file_id": file_id,
                "eway_bill_no": eway_bill.eway_bill_no,
                "comparison": eway_data.comparison_result,
                "uploaded_at": eway_bill.uploaded_at,
                "file": {
                    "view_url": get_sas_url(eway_bill.bill_url),
                    "filename": eway_bill.bill_filename,
                },
                "raw_extracted": eway_data.raw_extracted,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def is_similar(str1: str, str2: str, threshold: float = 0.7) -> bool:
    """
    Checks if two strings are similar based on a threshold (0 to 1).
    0.7 (70%) is usually good for addresses.
    """
    if not str1 or not str2:
        return False

    # Normalize strings: lowercase and strip extra whitespace
    s1 = str(str1).lower().strip()
    s2 = str(str2).lower().strip()

    # Calculate similarity ratio
    ratio = SequenceMatcher(None, s1, s2).ratio()
    return ratio >= threshold


@Hamleys_file_processing_resources.route("/hamleys-remaining-qty-remark/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_hamleys_remaining_qty_remark(user_id, user_role, file_id):
    """Save a remark explaining why some PO quantity was not packed before dispatch."""
    try:
        data = request.get_json()
        remark = (data.get("remark") or "").strip()
        if not remark:
            return APIResponse.respond({"message": "Remark is required"}, 400)
        file = HamleysFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)
        file.remaining_qty_remark = remark
        db.session.commit()
        return APIResponse.respond({"message": "Remark saved", "remaining_qty_remark": remark}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Hamleys_file_processing_resources.route(
    "/approve-dispatch/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_hamleys_dispatch(user_id, user_role, file_id):
    try:
        data = request.get_json()
        force_approve = data.get("force_approve", False)
        user_remarks = data.get("remarks", "")
        delay_remark = data.get("delay_remark", "")

        # 1. FETCH RECORDS
        hamleys_file = HamleysFile.query.get_or_404(file_id)
        ticket = Ticket.query.get(hamleys_file.ticket_id)

        errors = []
        warnings = []
        full_now = get_ist_now()

        # Date conversion for deadline check
        if isinstance(full_now, str):
            current_date = datetime.strptime(full_now.split(" ")[0], "%Y-%m-%d").date()
        else:
            current_date = full_now.date()

        # 2. VALIDATE DEADLINE
        is_delayed = False
        if ticket.deadline_date and current_date > ticket.deadline_date:
            is_delayed = True
            if not delay_remark and not force_approve:
                errors.append(
                    f"Ticket is delayed. Deadline was {ticket.deadline_date}. Please provide a delay remark."
                )

        # 3. DATA COMPARISON (Hamleys Vinculum & E-Way)
        # Fetching Hamleys specific Vinculum and E-Way data
        vinc_data = (
            HamleysVinculumInvoiceData.query.join(HamleysVinculumInvoice)
            .filter(HamleysVinculumInvoice.hamleys_file_id == file_id)
            .first()
        )

        eway_data = (
            HamleysEWayBillData.query.join(HamleysEWayBill)
            .filter(HamleysEWayBill.hamleys_file_id == file_id)
            .first()
        )

        # Validate Vinculum Extraction Match
        if vinc_data and vinc_data.comparison_result:
            v_comp = vinc_data.comparison_result
            if v_comp.get("net_amount", {}).get("match") is False:
                errors.append("Vinculum Amount Mismatch with PO")
            if v_comp.get("ro_number", {}).get("match") is False:
                errors.append("RO Number Mismatch")

            # Address Check
            if v_comp.get("ship_address", {}).get("match") is False:
                # Assuming is_similar helper exists to ignore minor formatting diffs
                if not is_similar(
                    v_comp["ship_address"]["po"], v_comp["ship_address"]["invoice"]
                ):
                    warnings.append(
                        "Shipping Address formatting differs significantly."
                    )

        # Validate E-Way Bill (Mandatory for high value)
        invoice_amount = (
            float(vinc_data.comparison_result.get("net_amount", {}).get("invoice", 0))
            if vinc_data
            else 0
        )

        if invoice_amount > 49999 and not eway_data:
            errors.append("E-Way Bill is mandatory for invoices above ₹49,999.")

        if eway_data and eway_data.comparison_result:
            e_comp = eway_data.comparison_result
            if e_comp.get("net_amount", {}).get("match") is False:
                errors.append("E-Way Bill Amount does not match Invoice Amount")
            if e_comp.get("gstin_of_recipient", {}).get("match") is False:
                errors.append("E-Way Recipient GST Mismatch")

        # 4. LOGIC DECISION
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

        # 5. EXECUTE APPROVAL & STATUS UPDATE
        hamleys_file.is_dispatched_approved = True
        hamleys_file.dispatched_approved_at = full_now
        hamleys_file.dispatched_approved_by = user_id
        hamleys_file.approval_remarks = user_remarks

        # DO NOT change ticket.status here — ticket stays in active tab until the
        # security gate verifies the OTP (same as Blinkit flow).
        previous_status = ticket.status

        # Build combined remark
        final_status_remark = f"Hamleys Dispatch Approved. {user_remarks}"
        if delay_remark:
            final_status_remark += f" | Delay Reason: {delay_remark}"

        ticket.status_remarks = final_status_remark

        # Activity Log
        from core.models.user.user import User

        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"
        ticket.add_log(
            f"Hamleys Dispatch Approved (pending security gate OTP verification)",
            updater_email,
        )

        db.session.commit()
        return APIResponse.respond(
            {
                "status": "success",
                "message": "Hamleys Dispatch Approved & Ticket Completed",
                "warnings": warnings,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


import random
import string


@Hamleys_file_processing_resources.route(
    "/add-courier-charges/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def add_courier_charges(user_id, user_role, file_id):
    try:
        data = request.get_json()
        is_courier_charge_available = data.get("is_courier_charge_available", True)
        courier_charges = data.get("courier_charges")

        hamleys_file = HamleysFile.query.get(file_id)
        if not hamleys_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        if not hamleys_file.is_dispatched_approved:
            return APIResponse.respond(
                {"message": "Ticket must be approved before adding courier charges"},
                400,
            )

        # Validate amount only when charges are marked as available
        if is_courier_charge_available:
            if courier_charges is None:
                return APIResponse.respond(
                    {"message": "Courier charges amount is required when available"},
                    400,
                )
            charge_value = float(courier_charges)
        else:
            charge_value = None  # Explicitly null when not available

        # Generate OTP (always)
        otp = "".join(random.choices(string.digits, k=6))

        hamleys_file.is_courier_charge_available = is_courier_charge_available
        hamleys_file.courier_charges = charge_value
        hamleys_file.courier_charges_added_by = user_id
        hamleys_file.courier_charges_added_at = get_ist_now()
        hamleys_file.security_otp = otp
        hamleys_file.otp_generated_at = get_ist_now()

        # Calculate allocation only when charges are available
        items = HamleysFileItem.query.filter_by(file_id=file_id).all()
        total_qty = sum([(item.qty or 0) for item in items])
        hamleys_file.total_qty = total_qty

        if is_courier_charge_available and charge_value and total_qty > 0:
            charge_per_qty = charge_value / total_qty
            hamleys_file.charge_per_qty = charge_per_qty
            for item in items:
                item.allocated_courier_charge = round(
                    (item.qty or 0) * charge_per_qty, 2
                )
        else:
            hamleys_file.charge_per_qty = None
            for item in items:
                item.allocated_courier_charge = None

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "OTP generated successfully",
                "security_otp": otp,
                "is_courier_charge_available": is_courier_charge_available,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)

@Hamleys_file_processing_resources.route("/ready-for-security", methods=["GET"])
@check_jwt
@role_required([1, 7, 12])
def get_ready_for_security(user_id, user_role):
    try:
        # Fetch all Hamleys files with Excel generated but ticket not dispatched
        files = (
            HamleysFile.query.join(Ticket)
            .filter(
                HamleysFile.generated_excel_url.isnot(None),
                db.or_(Ticket.is_dispatched == False, Ticket.is_dispatched == None),
                Ticket.status.notin_(
                    ["Completed", "Cancelled", "completed", "cancelled"]
                ),
            )
            .all()
        )

        results = []
        from core.models.Project.Ticket_carton import TicketCarton

        for f in files:
            cartons = TicketCarton.query.filter_by(ticket_id=f.ticket_id).all()
            total_cartons_count = len(cartons)
            unscanned_cartons_count = sum(1 for c in cartons if not c.is_scanned)
            
            results.append(
                {
                    "file_id": f.id,
                    "ticket_id": f.ticket_id,
                    "project_name": f.ticket.project_name,
                    "courier_charges": f.courier_charges,
                    "otp_generated_at": (
                        f.otp_generated_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                        if f.otp_generated_at
                        else None
                    ),
                    "approved_by": f.dispatched_approved_by,
                    "total_cartons_count": total_cartons_count,
                    "unscanned_cartons_count": unscanned_cartons_count,
                }
            )

        return APIResponse.respond({"data": results}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Hamleys_file_processing_resources.route("/verify-otp/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def verify_security_otp(user_id, user_role, file_id):
    try:
        data = request.get_json()
        otp = data.get("otp")

        if not otp:
            return APIResponse.respond({"message": "OTP is required"}, 400)

        hamleys_file = HamleysFile.query.get(file_id)
        if not hamleys_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        if hamleys_file.security_otp != str(otp):
            return APIResponse.respond({"message": "Invalid OTP"}, 400)

        # Validate that all cartons (if any) have been scanned
        from core.models.Project.Ticket_carton import TicketCarton

        cartons = TicketCarton.query.filter_by(ticket_id=hamleys_file.ticket_id).all()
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
        ticket = Ticket.query.get(hamleys_file.ticket_id)
        if ticket:
            ticket.is_dispatched = True
            ticket.is_dispatched_at = get_ist_now()
            ticket.is_dispatched_by = user_id
            # Now set to Completed
            ticket.status = "Completed"
            ticket.state = "completed"
            ticket.completion_date = get_ist_now()

            # Log the dispatch
            from core.models.user.user import User

            updater = User.query.get(user_id)
            updater_email = updater.email if updater else f"User {user_id}"
            ticket.add_log(
                f"Status changed: Ready for Dispatch → Completed (Security Gate Dispatch Verified, OTP matched)",
                updater_email,
            )

        db.session.commit()

        return APIResponse.respond(
            {"message": "OTP verified successfully. Order marked as dispatched."}, 200
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
