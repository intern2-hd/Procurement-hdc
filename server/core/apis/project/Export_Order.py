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
from core.models.product.hsn import hsnCode
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, current_app, request, jsonify
from werkzeug.utils import secure_filename

from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re

from reportlab.platypus import (
    SimpleDocTemplate,
    Table,
    TableStyle,
    Spacer,
    Paragraph,
    Image as RLImage,
)
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, cm
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT
import urllib.request


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import extract_export_order_data
from core.models.Project.States import State
from core.models.Project.Blinkit_Vinculum import VinculumInvoice, VinculumInvoiceData
from core.models.Project.Eway_bill import EWayBill, EWayBillData
from core.models.Project.Ticket import Ticket

from core.models.Project.Export_Order import ExportOrderFile, ExportOrderFileItem
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Ticket import Ticket
from core.libs import helpers
from core.libs.helpers import trigger_export_upload_mail

from difflib import SequenceMatcher

Export_Order_File_Processing = Blueprint("Export_Order_File_Processing", __name__)


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Export_Order_File_Processing.route(
    "/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_export_order_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    # Get currency from form data (as discussed earlier)
    currency_code = request.form.get("currency_code", "USD")

    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    ticket = Ticket.query.get(ticket_id)
    if not ticket:
        return APIResponse.respond({"message": "Ticket not found"}, 404)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()

        # OneDrive folder for Exports
        folder_id = f"export_order_files/ticket_{ticket_id}/file_path_url"

        # Save and sanitize filename
        original_filename = file.filename
        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else ""
        )
        clean_base_name = secure_filename(original_filename.rsplit(".", 1)[0])
        unique_name = f"{clean_base_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        # 1. CALL EXTRACTION HELPER (Logic defined in Step 2)
        # This helper will return a dict with 'header_data' and 'items'
        extracted_data = extract_export_order_data(temp_path)

        # Cleanup local file
        if os.path.exists(temp_path):
            os.remove(temp_path)

        print("Extracted Data:", extracted_data)

        external_no = ExportOrderFile.generate_Export_ext_no()

        current_ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        sku_map = {ts.sku_id: ts for ts in current_ticket_skus}

        currency = ticket.currency

        # 2. SAVE PARENT RECORD (ExportOrderFile)
        header = extracted_data.get("header_data", {})
        file_record = ExportOrderFile.query.filter_by(ticket_id=ticket_id).first()

        if not file_record:
            file_record = ExportOrderFile(
                ticket_id=ticket_id,
                currency=currency,
                external_order_number=external_no,
            )
            db.session.add(file_record)

        file_record.file_path_url = view_url
        file_record.file_name = original_filename
        file_record.uploaded_by = user_id

        # Only populate from extraction if not already set by ticket creation
        if not file_record.buyer_name:
            file_record.buyer_name = header.get("buyer_name")
        if not file_record.bill_address:
            file_record.bill_address = header.get("bill_address")
        if not file_record.bill_city:
            file_record.bill_city = header.get("bill_city")
        if not file_record.bill_state:
            file_record.bill_state = header.get("bill_state")
        if not file_record.bill_pincode:
            file_record.bill_pincode = header.get("bill_pincode")
        if not file_record.bill_country:
            file_record.bill_country = header.get("bill_country")
        if not file_record.bill_email:
            file_record.bill_email = header.get("bill_email")
        if not file_record.bill_phone:
            file_record.bill_phone = header.get("bill_phone")

        if not file_record.ship_name:
            file_record.ship_name = header.get("ship_name")
        if not file_record.ship_address:
            file_record.ship_address = header.get("ship_address")
        if not file_record.ship_phone:
            file_record.ship_phone = header.get("ship_phone")
        if not file_record.ship_city:
            file_record.ship_city = header.get("ship_city")
        if not file_record.ship_country:
            file_record.ship_country = header.get("ship_country")
        if not file_record.ship_state:
            file_record.ship_state = header.get("ship_state")
        if not file_record.ship_pincode:
            file_record.ship_pincode = header.get("ship_pincode")

        db.session.flush()  # Get the file_record.id before committing

        # 3. SAVE CHILD ITEMS (ExportOrderFileItem)
        rows = extracted_data.get("items", [])
        for row in rows:
            # Match SKU if possible
            style_no = str(row.get("style_no")).strip()
            product = Product.query.filter(Product.sku.ilike(style_no)).first()
            qty = row.get("qty", 0)

            item = ExportOrderFileItem(
                export_file_id=file_record.id,
                item_code=row.get("style_no"),
                sku_id=product.id if product else None,
                hsn_code=row.get("hsn"),
                product_description=row.get("description"),
                qty=qty,
                rate=row.get("rate"),
                amount=row.get("amount"),
                courier_charges=row.get("courier_charge", 0),
            )
            db.session.add(item)

            if product:
                if product.id in sku_map:
                    # If SKU already exists on ticket, add to the quantity
                    sku_map[product.id].qty += qty
                else:
                    # If new SKU, create a new TicketSku record
                    new_ticket_sku = TicketSku(
                        ticket_id=ticket_id,
                        sku_id=product.id,
                        qty=qty,
                        uom=product.unit_of_measure or "Pcs",
                    )
                    db.session.add(new_ticket_sku)
                    # Add to map so if the same SKU appears twice in the Excel, it merges correctly
                    sku_map[product.id] = new_ticket_sku

        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now()

        try:
            trigger_export_upload_mail(
                ticket=ticket,
                currency=currency,
                file_path=temp_path,
                original_filename=original_filename,
            )
        except Exception as mail_err:
            print(f"Mail failed: {mail_err}")

        db.session.commit()

        return APIResponse.respond(
            {
                "file_id": file_record.id,
                "rows_inserted": len(rows),
                "invoice_no": header.get("invoice_no"),
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route("/get-file-info/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_export_file_info(user_id, user_role, ticket_id):
    try:
        file_records = ExportOrderFile.query.filter_by(ticket_id=ticket_id).all()

        if not file_records:
            return APIResponse.respond([], 200)

        response_data = [
            {
                "id": record.id,
                "ticket_id": record.ticket_id,
                "currency": (record.currency or "USD").upper().strip(),
                "external_order_number": record.external_order_number,
                "original_filename": record.file_name,
                "file_url": get_sas_url(record.file_path_url),
                # Added Generated Excel Fields
                "generated_excel_url": get_sas_url(record.generated_excel_url),
                "generated_excel_filename": record.generated_excel_filename,
                # PDF fields
                "generated_pdf_file_path": get_sas_url(record.generated_pdf_file_path),
                "pdf_generated_by": record.pdf_generated_by,
                "pdf_generated_at": (
                    record.pdf_generated_at.strftime("%Y-%m-%d %H:%M:%S")
                    if record.pdf_generated_at
                    else None
                ),
                "uploaded_at": (
                    record.uploaded_at.strftime("%Y-%m-%d %H:%M:%S")
                    if record.uploaded_at
                    else None
                ),
                "uploaded_by": record.uploaded_by,
                # Commercial Invoice fields
                "commercial_invoice_number": record.commercial_invoice_number,
                "total_packages": record.total_packages,
                "total_weight": record.total_weight,
                "csb_type": record.csb_type,
                "fedex_ewaybill_no": record.fedex_ewaybill_no,
                "commercial_invoice_pdf_url": get_sas_url(
                    record.commercial_invoice_pdf_url
                ),
                "exchange_rate": record.exchange_rate,
            }
            for record in file_records
        ]

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route("/generate-excel/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_export_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch Ticket and associated SKUs
        file_record = ExportOrderFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File record not found"}, 404)

        ticket_id = file_record.ticket_id
        ticket = Ticket.query.get(ticket_id)

        # 2. Get SKUs and Rates

        items = ExportOrderFileItem.query.filter_by(export_file_id=file_id).all()

        normalized_currency = (file_record.currency or "USD").upper()

        # 3. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "Export Order Data"

        columns = [
            "Field Name",
            "Master Order Number",
            "External Order No",
            "Order Date",
            "Status",
            "Order Type",
            "Order Owner",
            "Order Currency",
            "Customer Code",
            "Site Location",
            "Excpected Ship Date",
            "Expected Delivery Date",
            "Priority",
            "Delivery Slot",
            "Ship Together",
            "Source Wh Location",
            "Process After Date",
            "Is Replacement",
            "Order Processing",
            "Original Order No",
            "Ext Original Order No",
            "Shipping Charges",
            "Other Charge1",
            "Other Charge",
            "Store Credit",
            "Gift Voucher",
            "Discount Code",
            "Discount Amt",
            "Is Hold",
            "Pickup Location",
            "Remarks",
            "Email Notification Flag",
            "Transporter",
            "AWB No.",
            "UDF 1",
            "UDF 2",
            "UDF 3",
            "UDF 4",
            "UDF 5",
            "UDF 6",
            "UDF 7",
            "UDF 8",
            "UDF 9",
            "UDF 10",
            "UDF11",
            "UDF12",
            "UDF13",
            "UDF14",
            "UDF15",
            "Is Gift Wrap",
            "Gift Wrap Message",
            "Address Type",
            "Ship To Name",
            "Ship Address 1",
            "Ship Address 2",
            "Ship Address 3",
            "Ship Address 4",
            "Ship Phone1",
            "Ship Phone2",
            "Ship Email1",
            "Ship Email2",
            "Ship Country",
            "Ship State",
            "Ship City",
            "Ship Pincode",
            "Landmark",
            "Latitude",
            "Longitude",
            "Geo Type",
            "Geo Address",
            "Geo Latitude",
            "Geo Longitude",
            "Bill Address Same as Ship Address Flag",
            "Bill To Name",
            "Bill To Address 1",
            "Bill To Address 2",
            "Bill Address 3",
            "Bill Address 4",
            "Bill To Phone1",
            "Bill To Phone2",
            "Bill To Email1",
            "Bill To Email2",
            "Bill To Country",
            "Bill To State",
            "Bill To City",
            "Bill To Pincode",
            "Customer_TinNo",
            "Identification ID",
            "Identification Code",
            "SKU",
            "channelSkuCode",
            "ChannelProductId",
            "Alternate SKU Code",
            "Order Qty is mandatory",
            "UOM",
            "Unit Cost",
            "Tax Percentage",
            "Discount Amount",
            "Discount Percent",
            "LotNo",
            "UDF1",
            "UDF2",
            "UDF3",
            "UDF4",
            "UDF5",
            "UDF6",
            "UDF7",
            "UDF8",
            "UDF9",
            "UDF10",
            "IsPhysicalGiftcard",
            "isGiftcard",
            "Gift Card No",
            "Gift Wrap Type",
            "Gift Message",
            "Bag Id",
            "Distribution Type",
            "SKU MRP",
            "Order Line Tags",
            "Order Tags",
        ]
        ws.append(columns)
        ws.append(["Datatype & Length"])

        order_date = datetime.now().strftime("%d-%m-%Y")

        # 4. Process Rows using extracted data where available
        for index, item in enumerate(items):
            product = Product.query.get(item.sku_id) if item.sku_id else None
            numeric_rate = item.rate or 0
            formatted_rate = f"{numeric_rate}"

            sku_identifier = ""
            if item.item_code:
                sku_identifier = item.item_code
            elif product:
                # Use the code or name from the Product model
                sku_identifier = getattr(
                    product, "sku", getattr(product, "sku_name", "")
                )

            # Logic to set courier charges only on the first row
            if index == 0:
                shipping_charge_to_display = (
                    file_record.courier_charges
                    if file_record.courier_charges is not None
                    else 0
                )
            else:
                shipping_charge_to_display = 0

            ws.append(
                [
                    "",  # Field Name
                    "",  # Master Order Number
                    file_record.external_order_number,  # External Order No
                    order_date,  # Order Date
                    "Confirmed",  # Status
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    normalized_currency,  # Order Currency
                    "999999",  # Customer Code
                    "Export-GJ",  # Site Location
                    "",  # Excpected Ship Date
                    "",  # Expected Delivery Date
                    "Normal",  # Priority
                    "",  # Delivery Slot
                    "",  # Ship Together
                    "Gujarat-Bulk",  # Source Wh Location
                    "",  # Process After Date
                    "",  # Is Replacement
                    "",  # Order Processing
                    "",  # Original Order No
                    "",  # Ext Original Order No
                    shipping_charge_to_display,  # Shipping Charges
                    "",  # Other Charge1
                    "",  # Other Charge
                    "",  # Store Credit
                    "",  # Gift Voucher
                    "",  # Discount Code
                    "",  # Discount Amt
                    "",  # Is Hold
                    "",  # Pickup Location
                    "",  # Remarks
                    "",  # Email Notification Flag
                    "",  # Transporter
                    "",  # AWB No.
                    "",  # UDF 1
                    "",  # UDF 2
                    "",  # UDF 3
                    "",  # UDF 4
                    "",  # UDF 5
                    "",  # UDF 6
                    "",  # UDF 7
                    "",  # UDF 8
                    "",  # UDF 9
                    "",  # UDF 10
                    "",  # UDF11
                    "",  # UDF12
                    "",  # UDF13
                    "",  # UDF14
                    "",  # UDF15
                    "",  # Is Gift Wrap
                    "",  # Gift Wrap Message
                    "",  # Address Type
                    file_record.buyer_name or "",  # Ship To Name
                    (
                        file_record.bill_address[:45]
                        if file_record.ship_address
                        else ""
                    ),  # Ship Address 1
                    (
                        file_record.bill_address[45:90]
                        if file_record.ship_address
                        and len(file_record.ship_address) > 45
                        else ""
                    ),  # Ship Address 2
                    "",  # Ship Address 3
                    "",  # Ship Address 4
                    "9873776819",  # Ship Phone1
                    "",  # Ship Phone2
                    "divya.wattal@hairdramacompany.com",  # Ship Email1
                    "",  # Ship Email2
                    (
                        file_record.ship_country if file_record.ship_country else ""
                    ),  # Ship Country
                    (
                        file_record.ship_state if file_record.ship_state else ""
                    ),  # Ship State
                    file_record.ship_city if file_record.ship_city else "",  # Ship City
                    (
                        file_record.ship_pincode if file_record.ship_pincode else ""
                    ),  # Ship Pincode
                    "",  # Landmark
                    "",  # Latitude
                    "",  # Longitude
                    "",  # Geo Type
                    "",  # Geo Address
                    "",  # Geo Latitude
                    "",  # Geo Longitude
                    "",  # Bill Address Same as Ship Address Flag
                    file_record.ship_name or "",  # Bill To Name
                    (
                        file_record.ship_address[:45]
                        if file_record.bill_address
                        else ""
                    ),  # Bill To Address 1
                    (
                        file_record.ship_address[45:90]
                        if file_record.bill_address
                        and len(file_record.bill_address) > 45
                        else ""
                    ),  # Bill To Address 2
                    "",  # Bill Address 3
                    "",  # Bill Address 4
                    (
                        file_record.bill_phone
                        if file_record.bill_phone
                        else "7299032443"
                    ),  # Bill To Phone1
                    (
                        file_record.bill_phone if file_record.bill_phone else ""
                    ),  # Bill To Phone2
                    (
                        file_record.bill_email
                        if file_record.bill_email
                        else "mitva.shah@hairdramacompany.com"
                    ),  # Bill To Email1
                    "",  # Bill To Email2
                    (
                        file_record.bill_country
                        if file_record.bill_country
                        else "India"
                    ),  # Bill To Country
                    (
                        file_record.bill_state if file_record.bill_state else ""
                    ),  # Bill To State
                    (
                        file_record.bill_city if file_record.bill_city else ""
                    ),  # Bill To City
                    (
                        file_record.bill_pincode if file_record.bill_pincode else ""
                    ),  # Bill To Pincode
                    "",  # Customer_TinNo
                    "",  # Identification ID
                    "",  # Identification Code
                    sku_identifier,  # SKU
                    "",  # channelSkuCode
                    "",  # ChannelProductId
                    "",  # Alternate SKU Code
                    item.qty or 0,  # Order Qty is mandatory
                    "Each",  # UOM
                    formatted_rate,  # Unit Cost
                    "",  # Tax Percentage
                    "",  # Discount Amount
                    "",  # Discount Percent
                    "",  # LotNo
                    "",  # UDF1
                    "",  # UDF2
                    "",  # UDF3
                    "",  # UDF4
                    "",  # UDF5
                    "",  # UDF6
                    "",  # UDF7
                    "",  # UDF8
                    "",  # UDF9
                    "",  # UDF10
                    "",  # IsPhysicalGiftcard
                    "",  # isGiftcard
                    "",  # Gift Card No
                    "",  # Gift Wrap Type
                    "",  # Gift Message
                    "",  # Bag Id
                    "",  # Distribution Type
                    "",  # SKU MRP
                    "",  # Order Line Tags
                    "",  # Order Tags
                ]
            )

        # 5. Save and Upload
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = (
            f"EXPORT_{file_record.external_order_number.replace('/', '_')}.xlsx"
        )
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = f"export_order_files/ticket_{ticket_id}/file_path_url"
        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        os.remove(excel_path)

        # Update the record instead of creating a new one
        file_record.generated_excel_url = excel_url
        file_record.generated_excel_filename = excel_name

        # Directly update all child tickets linked to this project
        db.session.query(Ticket).filter(Ticket.parent_id == ticket.project_id).update(
            {"status": "Completed", "state": "completed"}, synchronize_session=False
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Export Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route(
    "/generate-exclusive-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_exclusive_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch Ticket and associated SKUs
        file_record = ExportOrderFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File record not found"}, 404)

        ticket_id = file_record.ticket_id
        ticket = Ticket.query.get(ticket_id)

        # 2. Get SKUs and Rates
        items = ExportOrderFileItem.query.filter_by(export_file_id=file_id).all()

        # Currency normalization: Vinculum expects standard ISO currency codes (EUR, USD, INR, GBP)
        raw_currency = (file_record.currency or "USD").upper().strip()
        normalized_currency = raw_currency if raw_currency in ["EUR", "USD", "INR", "GBP"] else "USD"

        # 3. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "Export Order Data"

        columns = [
            "Field Name",
            "Master Order Number",
            "External Order No",
            "Order Date",
            "Status",
            "Order Type",
            "Order Owner",
            "Order Currency",
            "Customer Code",
            "Site Location",
            "Excpected Ship Date",
            "Expected Delivery Date",
            "Priority",
            "Delivery Slot",
            "Ship Together",
            "Source Wh Location",
            "Process After Date",
            "Is Replacement",
            "Order Processing",
            "Original Order No",
            "Ext Original Order No",
            "Shipping Charges",
            "Other Charge1",
            "Other Charge",
            "Store Credit",
            "Gift Voucher",
            "Discount Code",
            "Discount Amt",
            "Is Hold",
            "Pickup Location",
            "Remarks",
            "Email Notification Flag",
            "Transporter",
            "AWB No.",
            "UDF 1",
            "UDF 2",
            "UDF 3",
            "UDF 4",
            "UDF 5",
            "UDF 6",
            "UDF 7",
            "UDF 8",
            "UDF 9",
            "UDF 10",
            "UDF11",
            "UDF12",
            "UDF13",
            "UDF14",
            "UDF15",
            "Is Gift Wrap",
            "Gift Wrap Message",
            "Address Type",
            "Ship To Name",
            "Ship Address 1",
            "Ship Address 2",
            "Ship Address 3",
            "Ship Address 4",
            "Ship Phone1",
            "Ship Phone2",
            "Ship Email1",
            "Ship Email2",
            "Ship Country",
            "Ship State",
            "Ship City",
            "Ship Pincode",
            "Landmark",
            "Latitude",
            "Longitude",
            "Geo Type",
            "Geo Address",
            "Geo Latitude",
            "Geo Longitude",
            "Bill Address Same as Ship Address Flag",
            "Bill To Name",
            "Bill To Address 1",
            "Bill To Address 2",
            "Bill Address 3",
            "Bill Address 4",
            "Bill To Phone1",
            "Bill To Phone2",
            "Bill To Email1",
            "Bill To Email2",
            "Bill To Country",
            "Bill To State",
            "Bill To City",
            "Bill To Pincode",
            "Customer_TinNo",
            "Identification ID",
            "Identification Code",
            "SKU",
            "channelSkuCode",
            "ChannelProductId",
            "Alternate SKU Code",
            "Order Qty is mandatory",
            "UOM",
            "Unit Cost",
            "Tax Percentage",
            "Discount Amount",
            "Discount Percent",
            "LotNo",
            "UDF1",
            "UDF2",
            "UDF3",
            "UDF4",
            "UDF5",
            "UDF6",
            "UDF7",
            "UDF8",
            "UDF9",
            "UDF10",
            "IsPhysicalGiftcard",
            "isGiftcard",
            "Gift Card No",
            "Gift Wrap Type",
            "Gift Message",
            "Bag Id",
            "Distribution Type",
            "SKU MRP",
            "Order Line Tags",
            "Order Tags",
        ]
        ws.append(columns)
        ws.append(["Datatype & Length"])

        order_date = datetime.now().strftime("%d-%m-%Y")

        # 4. Process Rows using extracted data where available
        for index, item in enumerate(items):
            product = Product.query.get(item.sku_id) if item.sku_id else None
            numeric_rate = item.rate or 0
            formatted_rate = f"{numeric_rate}"

            sku_identifier = ""
            if item.item_code:
                sku_identifier = item.item_code
            elif product:
                sku_identifier = getattr(
                    product, "sku", getattr(product, "sku_name", "")
                )

            # Logic to set courier charges only on the first row
            if index == 0:
                shipping_charge_to_display = (
                    file_record.courier_charges
                    if file_record.courier_charges is not None
                    else 0
                )
            else:
                shipping_charge_to_display = 0

            ws.append(
                [
                    "",  # Field Name
                    "",  # Master Order Number
                    file_record.external_order_number,  # External Order No
                    order_date,  # Order Date
                    "Confirmed",  # Status
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    normalized_currency,  # Order Currency
                    "999999",  # Customer Code
                    "Export-GJ",  # Site Location
                    "",  # Excpected Ship Date
                    "",  # Expected Delivery Date
                    "Normal",  # Priority
                    "",  # Delivery Slot
                    "",  # Ship Together
                    "Gujarat-Bulk",  # Source Wh Location
                    "",  # Process After Date
                    "",  # Is Replacement
                    "",  # Order Processing
                    "",  # Original Order No
                    "",  # Ext Original Order No
                    shipping_charge_to_display,  # Shipping Charges
                    "",  # Other Charge1
                    "",  # Other Charge
                    "",  # Store Credit
                    "",  # Gift Voucher
                    "",  # Discount Code
                    "",  # Discount Amt
                    "",  # Is Hold
                    "",  # Pickup Location
                    "",  # Remarks
                    "",  # Email Notification Flag
                    "",  # Transporter
                    "",  # AWB No.
                    "",  # UDF 1
                    "",  # UDF 2
                    "",  # UDF 3
                    "",  # UDF 4
                    "",  # UDF 5
                    "",  # UDF 6
                    "",  # UDF 7
                    "",  # UDF 8
                    "",  # UDF 9
                    "",  # UDF 10
                    "",  # UDF11
                    "",  # UDF12
                    "",  # UDF13
                    "",  # UDF14
                    "",  # UDF15
                    "",  # Is Gift Wrap
                    "",  # Gift Wrap Message
                    "",  # Address Type
                    file_record.ship_name or "",  # Ship To Name
                    (
                        file_record.ship_address[:45]
                        if file_record.ship_address
                        else ""
                    ),  # Ship Address 1
                    (
                        file_record.ship_address[45:90]
                        if file_record.ship_address
                        and len(file_record.ship_address) > 45
                        else ""
                    ),  # Ship Address 2
                    "",  # Ship Address 3
                    "",  # Ship Address 4
                    (
                        file_record.ship_phone
                        if file_record.ship_phone
                        else "9873776819"
                    ),  # Ship Phone1
                    "",  # Ship Phone2
                    "divya.wattal@hairdramacompany.com",  # Ship Email1
                    "",  # Ship Email2
                    (
                        file_record.ship_country if file_record.ship_country else ""
                    ),  # Ship Country
                    (
                        file_record.ship_state if file_record.ship_state else ""
                    ),  # Ship State
                    file_record.ship_city if file_record.ship_city else "",  # Ship City
                    (
                        file_record.ship_pincode if file_record.ship_pincode else ""
                    ),  # Ship Pincode
                    "",  # Landmark
                    "",  # Latitude
                    "",  # Longitude
                    "",  # Geo Type
                    "",  # Geo Address
                    "",  # Geo Latitude
                    "",  # Geo Longitude
                    "",  # Bill Address Same as Ship Address Flag
                    file_record.buyer_name or "",  # Bill To Name
                    (
                        file_record.bill_address[:45]
                        if file_record.bill_address
                        else ""
                    ),  # Bill To Address 1
                    (
                        file_record.bill_address[45:90]
                        if file_record.bill_address
                        and len(file_record.bill_address) > 45
                        else ""
                    ),  # Bill To Address 2
                    "",  # Bill Address 3
                    "",  # Bill Address 4
                    (
                        file_record.bill_phone
                        if file_record.bill_phone
                        else "7299032443"
                    ),  # Bill To Phone1
                    (
                        file_record.bill_phone if file_record.bill_phone else ""
                    ),  # Bill To Phone2
                    (
                        file_record.bill_email
                        if file_record.bill_email
                        else "mitva.shah@hairdramacompany.com"
                    ),  # Bill To Email1
                    "",  # Bill To Email2
                    (
                        file_record.bill_country
                        if file_record.bill_country
                        else "India"
                    ),  # Bill To Country
                    (
                        file_record.bill_state if file_record.bill_state else ""
                    ),  # Bill To State
                    (
                        file_record.bill_city if file_record.bill_city else ""
                    ),  # Bill To City
                    (
                        file_record.bill_pincode if file_record.bill_pincode else ""
                    ),  # Bill To Pincode
                    "",  # Customer_TinNo
                    "",  # Identification ID
                    "",  # Identification Code
                    sku_identifier,  # SKU
                    "",  # channelSkuCode
                    "",  # ChannelProductId
                    "",  # Alternate SKU Code
                    item.qty or 0,  # Order Qty is mandatory
                    "Each",  # UOM
                    formatted_rate,  # Unit Cost
                    "",  # Tax Percentage
                    "",  # Discount Amount
                    "",  # Discount Percent
                    "",  # LotNo
                    "",  # UDF1
                    "",  # UDF2
                    "",  # UDF3
                    "",  # UDF4
                    "",  # UDF5
                    "",  # UDF6
                    "",  # UDF7
                    "",  # UDF8
                    "",  # UDF9
                    "",  # UDF10
                    "",  # IsPhysicalGiftcard
                    "",  # isGiftcard
                    "",  # Gift Card No
                    "",  # Gift Wrap Type
                    "",  # Gift Message
                    "",  # Bag Id
                    "",  # Distribution Type
                    "",  # SKU MRP
                    "",  # Order Line Tags
                    "",  # Order Tags
                ]
            )

        # 5. Save and Upload
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = (
            f"EXPORT_{file_record.external_order_number.replace('/', '_')}.xlsx"
        )
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = f"export_order_files/ticket_{ticket_id}/file_path_url"
        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        os.remove(excel_path)

        # Update the record instead of creating a new one
        file_record.generated_excel_url = excel_url
        file_record.generated_excel_filename = excel_name

        # Directly update all child tickets linked to this project
        db.session.query(Ticket).filter(Ticket.parent_id == ticket.project_id).update(
            {"status": "Completed", "state": "completed"}, synchronize_session=False
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Export Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route(
    "/update-export-items/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def update_export_order_items(user_id, user_role, ticket_id):
    """
    After SKUs are saved via SkuQtyEditor, this endpoint syncs the
    ExportOrderFileItem records with price and quantity for each SKU.
    Expects JSON body: { items: [{ sku_id, qty, price }], courier_charges?: number }
    """
    try:
        data = request.get_json()
        items_data = data.get("items", [])
        courier_charges = data.get("courier_charges")

        if not isinstance(items_data, list) or len(items_data) == 0:
            return APIResponse.respond({"message": "No items provided"}, 400)

        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # Find the export file record for this ticket
        file_record = ExportOrderFile.query.filter_by(ticket_id=ticket_id).first()

        if not file_record:
            # Auto-create one if it doesn't exist yet
            ext_no = ExportOrderFile.generate_Export_ext_no()
            file_record = ExportOrderFile(
                ticket_id=ticket_id,
                external_order_number=ext_no,
                currency=ticket.currency or "USD",
                buyer_name=ticket.customer_name,
                bill_phone=ticket.customer_phone,
                bill_address=ticket.customer_address,
                bill_pincode=ticket.customer_pincode,
                ship_name=ticket.customer_name,
                ship_address=ticket.customer_address,
                ship_pincode=ticket.customer_pincode,
                ship_phone=ticket.customer_phone,
                uploaded_by=user_id,
            )
            db.session.add(file_record)
            db.session.flush()

        # Update courier charges if provided
        if courier_charges is not None:
            file_record.courier_charges = float(courier_charges)

        # Delete existing items and re-create with new price/qty
        ExportOrderFileItem.query.filter_by(export_file_id=file_record.id).delete()

        for item_data in items_data:
            sku_id = item_data.get("sku_id")
            qty = item_data.get("qty", 0)
            price = item_data.get("price", 0)

            if not sku_id or qty <= 0:
                continue

            product = Product.query.get(sku_id)
            item_code = product.sku if product else f"SKU-{sku_id}"

            item = ExportOrderFileItem(
                export_file_id=file_record.id,
                sku_id=sku_id,
                item_code=item_code,
                qty=qty,
                rate=float(price) if price else 0.0,
                amount=(float(qty) * float(price)) if (qty and price) else 0.0,
            )
            db.session.add(item)

        # Reset generated excel since items changed
        file_record.generated_excel_url = None
        file_record.generated_excel_filename = None

        # Reset generated PDF since items changed
        file_record.generated_pdf_file_path = None
        file_record.pdf_generated_at = None
        file_record.pdf_generated_by = None

        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now()

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Export order items updated successfully",
                "ticket_id": ticket_id,
                "items_count": len(items_data),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route(
    "/get-export-items/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_export_order_items(user_id, user_role, ticket_id):
    """
    Returns the export order items (with price/qty) and courier charges for a ticket.
    Used to pre-fill the ExportSkuPriceDialog.
    """
    try:
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        file_record = ExportOrderFile.query.filter_by(ticket_id=ticket_id).first()

        if not file_record:
            return APIResponse.respond(
                {
                    "items": [],
                    "courier_charges": 0,
                    "currency": ticket.currency or "USD",
                    "external_order_number": None,
                    "buyer_name": ticket.customer_name,
                    "customer_name": ticket.customer_name,
                    "customer_address": ticket.customer_address,
                    "customer_phone": ticket.customer_phone,
                },
                200,
            )

        items = ExportOrderFileItem.query.filter_by(export_file_id=file_record.id).all()

        items_data = []
        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            items_data.append(
                {
                    "sku_id": item.sku_id,
                    "item_code": item.item_code,
                    "sku_name": product.sku if product else None,
                    "product_name": product.name if product else None,
                    "qty": item.qty,
                    "price": item.rate or 0,
                    "amount": item.amount or 0,
                    "hsn_code": item.hsn_code,
                }
            )

        return APIResponse.respond(
            {
                "items": items_data,
                "courier_charges": file_record.courier_charges or 0,
                "currency": (file_record.currency or "USD").upper(),
                "external_order_number": file_record.external_order_number,
                "buyer_name": file_record.buyer_name,
                "bill_address": file_record.bill_address,
                "bill_city": file_record.bill_city,
                "bill_state": file_record.bill_state,
                "bill_country": file_record.bill_country,
                "bill_phone": file_record.bill_phone,
                "bill_email": file_record.bill_email,
                "ship_name": file_record.ship_name,
                "ship_address": file_record.ship_address,
                "ship_city": file_record.ship_city,
                "ship_state": file_record.ship_state,
                "ship_country": file_record.ship_country,
                "ship_phone": file_record.ship_phone,
                "commercial_invoice_number": file_record.commercial_invoice_number,
                "total_packages": file_record.total_packages,
                "total_weight": file_record.total_weight,
                "csb_type": file_record.csb_type,
                "fedex_ewaybill_no": file_record.fedex_ewaybill_no,
                "commercial_invoice_pdf_url": get_sas_url(
                    file_record.commercial_invoice_pdf_url
                ),
                "exchange_rate": file_record.exchange_rate,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Export_Order_File_Processing.route("/generate-pi-pdf/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_pi_pdf(user_id, user_role, file_id):
    """
    Generates a Proforma Invoice (PI) PDF in the standard HairDrama format.
    Left side: Company / Consigner details (static).
    Right side: Consignee / Buyer details from the ticket.
    Below: SKU table with image (placeholder), SKU Code, Price, Qty, Total Value.
    Footer: Courier charges + Grand Total.
    Saves the PDF to OneDrive and stores the URL in the DB.
    """
    try:
        file_record = ExportOrderFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File record not found"}, 404)

        ticket_id = file_record.ticket_id
        ticket = Ticket.query.get(ticket_id)
        is_exports_exclusive = (
            ticket.channel.lower() == "exports-exclusive"
            if (ticket and ticket.channel)
            else False
        )

        items = ExportOrderFileItem.query.filter_by(export_file_id=file_id).all()
        if not items:
            return APIResponse.respond(
                {"message": "No items found to generate PDF"}, 400
            )

        # --- Currency symbol map ---
        currency_symbol_map = {
            "EUR": "\u20ac",  # €
            "USD": "$",
            "GBP": "\u00a3",
            "INR": "\u20b9",
        }
        currency = (file_record.currency or "USD").upper().strip()
        currency_sym = currency_symbol_map.get(currency, currency)

        # --- Setup PDF ---
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        ext_no_safe = (file_record.external_order_number or f"EXP_{file_id}").replace(
            "/", "_"
        )
        pdf_name = f"PI_{ext_no_safe}.pdf"
        pdf_path = os.path.join(temp_dir, pdf_name)

        doc = SimpleDocTemplate(
            pdf_path,
            pagesize=landscape(A4),
            rightMargin=10 * mm,
            leftMargin=10 * mm,
            topMargin=12 * mm,
            bottomMargin=12 * mm,
        )

        styles = getSampleStyleSheet()
        normal = ParagraphStyle("normal", fontSize=8, leading=11, fontName="Helvetica")
        bold = ParagraphStyle("bold", fontSize=8, leading=11, fontName="Helvetica-Bold")
        small = ParagraphStyle("small", fontSize=7, leading=10, fontName="Helvetica")
        header_label = ParagraphStyle(
            "header_label", fontSize=7, leading=9, fontName="Helvetica-Bold"
        )
        centered = ParagraphStyle(
            "centered",
            fontSize=8,
            leading=11,
            fontName="Helvetica",
            alignment=TA_CENTER,
        )
        centered_bold = ParagraphStyle(
            "centered_bold",
            fontSize=9,
            leading=12,
            fontName="Helvetica-Bold",
            alignment=TA_CENTER,
        )
        right_bold = ParagraphStyle(
            "right_bold",
            fontSize=9,
            leading=12,
            fontName="Helvetica-Bold",
            alignment=TA_RIGHT,
        )

        story = []

        # =========================================================
        # SECTION 0: Logo Header (pink sides + branding center)
        # =========================================================
        invoice_date_str = datetime.now().strftime("%d-%m-%Y")
        pi_no = file_record.external_order_number or f"PI-{file_id}"

        logo_style = ParagraphStyle(
            "logo_title",
            fontSize=18,
            leading=22,
            fontName="Helvetica-Bold",
            alignment=TA_CENTER,
        )
        tagline_style = ParagraphStyle(
            "tagline", fontSize=7, leading=9, fontName="Helvetica", alignment=TA_CENTER
        )
        pi_label_style = ParagraphStyle(
            "pi_label",
            fontSize=10,
            leading=13,
            fontName="Helvetica-Bold",
            alignment=TA_CENTER,
        )
        pi_val_style = ParagraphStyle(
            "pi_val", fontSize=9, leading=12, fontName="Helvetica", alignment=TA_CENTER
        )

        pink = colors.HexColor("#F7B8C0")
        white = colors.white

        logo_center = Table(
            [
                [Paragraph("HAIR <b>DRAMA</b> CO.", logo_style)],
                [Paragraph("HANDCRAFTED PREMIUM HAIR ACCESSORIES", tagline_style)],
                [Paragraph("WWW.HAIRDRAMACOMPANY.COM", tagline_style)],
            ],
            colWidths=[100 * mm],
        )
        logo_center.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), white),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                ]
            )
        )

        logo_row = Table(
            [["", logo_center, ""]],
            colWidths=[72.5 * mm, 100 * mm, 72.5 * mm],
            rowHeights=[22 * mm],
        )
        logo_row.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, 0), pink),
                    ("BACKGROUND", (2, 0), (2, 0), pink),
                    ("BACKGROUND", (1, 0), (1, 0), white),
                    ("BOX", (0, 0), (-1, -1), 0.8, colors.black),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ]
            )
        )
        story.append(logo_row)

        # PROFORMA INVOICE row
        pi_row = Table(
            [
                [
                    Paragraph("<b>PROFORMA INVOICE</b>", pi_label_style),
                    Paragraph("DATE", pi_label_style),
                    Paragraph(invoice_date_str, pi_val_style),
                    Paragraph("PI.NO", pi_label_style),
                    Paragraph(f"<b>{pi_no}</b>", pi_val_style),
                ]
            ],
            colWidths=[100 * mm, 30 * mm, 45 * mm, 25 * mm, 45 * mm],
            rowHeights=[10 * mm],
        )
        pi_row.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.8, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )
        story.append(pi_row)
        story.append(Spacer(1, 3 * mm))

        # =========================================================
        # SECTION 1: Consigner (Left) | Consignee (Right)
        # =========================================================
        buyer_name = (
            (file_record.ship_name or file_record.buyer_name or "")
            if is_exports_exclusive
            else (file_record.buyer_name or "")
        )
        buyer_lines = buyer_name.split("\n") if "\n" in buyer_name else [buyer_name]

        consignee_rows = [
            [Paragraph("<b>CONSIGNEE / BUYER</b>", bold), ""],
            [
                Paragraph("NAME", header_label),
                Paragraph(buyer_lines[0] if buyer_lines else "", bold),
            ],
            [
                Paragraph("COMPANY", header_label),
                Paragraph(buyer_lines[1] if len(buyer_lines) > 1 else "", normal),
            ],
            [
                Paragraph("DELIVERY ADDRESS", header_label),
                Paragraph(
                    file_record.ship_address or file_record.bill_address or "", normal
                ),
            ],
            [
                Paragraph("STATE OF FINAL DESTINATION", header_label),
                Paragraph(
                    file_record.ship_state or file_record.bill_state or "", normal
                ),
            ],
            [
                Paragraph("CITY OF FINAL DESTINATION", header_label),
                Paragraph(file_record.ship_city or file_record.bill_city or "", normal),
            ],
            [
                Paragraph("PINCODE OF FINAL DESTINATION", header_label),
                Paragraph(
                    file_record.ship_pincode or file_record.bill_pincode or "", normal
                ),
            ],
            [
                Paragraph("COUNTRY OF FINAL DESTINATION", header_label),
                Paragraph(
                    file_record.ship_country or file_record.bill_country or "", normal
                ),
            ],
            [
                Paragraph("PHONE", header_label),
                Paragraph(
                    file_record.bill_phone or file_record.ship_phone or "", normal
                ),
            ],
            [
                Paragraph("EMAIL ADDRESS", header_label),
                Paragraph(file_record.bill_email or "", normal),
            ],
        ]

        right_header_table = Table(consignee_rows, colWidths=[55 * mm, 120 * mm])
        right_header_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("SPAN", (0, 0), (1, 0)),
                    ("BACKGROUND", (0, 0), (1, 0), colors.HexColor("#E8F0FE")),
                ]
            )
        )

        # ICICI bank details rows (nested table inside consigner cell)
        bank_rows = [
            [Paragraph("<b>ICICI-BANK DETAILS</b>", bold), ""],
            [
                Paragraph("Name:", header_label),
                Paragraph("HAIRDRAMACO INDIA PRIVATE LIMITED", normal),
            ],
            [
                Paragraph("Address:", header_label),
                Paragraph(
                    "9TH FLOOR 901 KATARIA,ARCADE, G HIGHWAY,AHMEDABAD,380057,GUJARAT,INDIA",
                    small,
                ),
            ],
            [Paragraph("A/C No:", header_label), Paragraph("002405031661", normal)],
            [
                Paragraph("A/C Branch:", header_label),
                Paragraph("AHMEDABAD - JMC HOUSE", normal),
            ],
            [
                Paragraph("Branch Address:", header_label),
                Paragraph(
                    "JMC HOUSE, OPP. PARIMAL GARDENS,OFF C.G.ROAD AMBAWADI,006.,AHMEDABAD,GUJARAT,INDIA",
                    small,
                ),
            ],
            [Paragraph("A/C Type:", header_label), Paragraph("CAA", normal)],
            [Paragraph("Branch Code:", header_label), Paragraph("0024", normal)],
            [Paragraph("IFSC Code:", header_label), Paragraph("ICIC0000024", normal)],
            [Paragraph("MICR Code:", header_label), Paragraph("380229002", normal)],
            [
                Paragraph("SWIFT Code:", header_label),
                Paragraph("<b>ICICINBBNRI</b>", bold),
            ],
        ]
        bank_table = Table(bank_rows, colWidths=[30 * mm, 75 * mm])
        bank_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CCCCCC")),
                    ("SPAN", (0, 0), (1, 0)),
                    ("BACKGROUND", (0, 0), (1, 0), colors.HexColor("#FFB3B3")),
                    ("BACKGROUND", (0, -1), (1, -1), colors.HexColor("#FFFACC")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )

        consigner_cell_content = [
            [Paragraph("<b>CONSIGNER</b>", bold)],
            [Spacer(1, 2)],
            [Paragraph("<b>HAIRDRAMACO INDIA PRIVATE LIMITED</b>", bold)],
            [Paragraph("Floor No.: 10 th Floor , Kataria Arcade", normal)],
            [Paragraph("Jivraj Park,Near Adani Vidhyamandir , MAKARBA", normal)],
            [Paragraph("City – Ahmedabad", normal)],
            [Paragraph("PINCODE : 380042", normal)],
            [Paragraph("State – Gujrat", normal)],
            [
                Paragraph(
                    "Country : INDIA &amp; Country of Origin of Goods: India", normal
                )
            ],
            [Paragraph("GSTIN : 24AAGCH4798B1ZK", normal)],
            [Spacer(1, 2)],
            [Paragraph("<b>PHONE +919873776819 &amp; +91 72290 32443</b>", bold)],
            [Paragraph("Email- divya.wattal@hairdramacompany.com", normal)],
            [Paragraph("Email- contact@hairdramacompany.com", normal)],
            [Spacer(1, 3)],
            [bank_table],
        ]
        consigner_inner = Table(consigner_cell_content, colWidths=[105 * mm])
        consigner_inner.setStyle(
            TableStyle(
                [
                    ("TOPPADDING", (0, 0), (-1, -1), 1),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )

        outer_header = Table(
            [[consigner_inner, right_header_table]],
            colWidths=[110 * mm, 175 * mm],
        )
        outer_header.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.8, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(outer_header)
        story.append(Spacer(1, 4 * mm))

        # =========================================================
        # SECTION 2: Items Table
        # =========================================================
        col_headers = [
            Paragraph("<b>SERIAL NO</b>", centered_bold),
            Paragraph("<b>IMAGE</b>", centered_bold),
            Paragraph("<b>SKU CODE</b>", centered_bold),
            Paragraph("<b>PRICE</b>", centered_bold),
            Paragraph("<b>QUANTITY</b>", centered_bold),
            Paragraph("<b>TOTAL VALUE</b>", centered_bold),
        ]
        item_rows = [col_headers]

        grand_total_items = 0.0
        courier_charges = file_record.courier_charges or 0.0

        for idx, item in enumerate(items, start=1):
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku_code = item.item_code or (
                product.sku if product else f"SKU-{item.sku_id}"
            )
            rate = item.rate or 0.0
            qty = item.qty or 0
            total_val = rate * qty
            grand_total_items += total_val

            # Try to fetch product image
            img_cell = Paragraph("", normal)
            if product and safe_image_url(product.image_url):
                try:
                    img_data = io.BytesIO(
                        requests.get(
                            safe_image_url(product.image_url), timeout=5
                        ).content
                    )
                    pil_img = Image.open(img_data)
                    pil_img.thumbnail((60, 60))
                    img_buf = io.BytesIO()
                    pil_img.save(img_buf, format="PNG")
                    img_buf.seek(0)
                    rl_img = RLImage(img_buf, width=18 * mm, height=18 * mm)
                    img_cell = rl_img
                except Exception:
                    pass

            item_rows.append(
                [
                    Paragraph(str(idx), centered),
                    img_cell,
                    Paragraph(sku_code, centered),
                    Paragraph(f"{currency_sym} {rate:.0f}", centered_bold),
                    Paragraph(str(qty), centered_bold),
                    Paragraph(f"{currency_sym} {total_val:.0f}", centered_bold),
                ]
            )

        grand_total = grand_total_items + courier_charges

        # Courier charges row
        item_rows.append(
            [
                "",
                "",
                Paragraph("<b>COURIER CHARGES</b>", bold),
                "",
                "",
                Paragraph(f"<b>{currency_sym} {courier_charges:.2f}</b>", right_bold),
            ]
        )
        # Grand total row
        item_rows.append(
            [
                "",
                "",
                Paragraph("<b>GRAND TOTAL</b>", bold),
                "",
                "",
                Paragraph(f"<b>{currency_sym} {grand_total:.2f}</b>", right_bold),
            ]
        )

        item_table = Table(
            item_rows,
            colWidths=[20 * mm, 30 * mm, 100 * mm, 30 * mm, 30 * mm, 35 * mm],
            repeatRows=1,
        )
        item_table.setStyle(
            TableStyle(
                [
                    # Header row
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#DDEEFF")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.black),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    # Grid
                    ("BOX", (0, 0), (-1, -1), 0.8, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    # Footer rows – courier & grand total
                    ("BACKGROUND", (0, -2), (-1, -2), colors.HexColor("#F0F0F0")),
                    ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#FFE8CC")),
                    ("FONTNAME", (0, -2), (-1, -1), "Helvetica-Bold"),
                ]
            )
        )

        story.append(item_table)

        # --- Build PDF ---
        doc.build(story)

        # --- Upload to OneDrive ---
        token = get_token()
        folder_id = f"export_order_files/ticket_{ticket_id}/generated_pdf_file_path"
        item_id = upload_file_by_id(token, folder_id, pdf_path, pdf_name)
        pdf_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        if os.path.exists(pdf_path):
            os.remove(pdf_path)

        # --- Persist to DB ---
        file_record.generated_pdf_file_path = pdf_url
        file_record.pdf_generated_by = user_id
        file_record.pdf_generated_at = helpers.get_ist_now()
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "PI PDF generated successfully",
                "pdf_url": get_sas_url(pdf_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def format_hs_usa_code(hsn):
    if not hsn:
        return ""
    clean = "".join(filter(str.isdigit, str(hsn)))
    if len(clean) >= 8:
        return f"{clean[:4]}.{clean[4:6]}.{clean[6:8]}.00"
    return hsn


def get_exchange_rate(file_record_or_currency):
    if isinstance(file_record_or_currency, str):
        c = file_record_or_currency.upper().strip()
        if c == "USD":
            return 94.90
        elif c == "EUR":
            return 102.5
        elif c == "GBP":
            return 120.0
        elif c == "INR":
            return 1.0
        return 94.90
    else:
        file_record = file_record_or_currency
        if file_record and file_record.exchange_rate is not None:
            return file_record.exchange_rate
        currency_code = file_record.currency if file_record else "USD"
        c = (currency_code or "USD").upper().strip()
        if c == "USD":
            return 94.90
        elif c == "EUR":
            return 102.5
        elif c == "GBP":
            return 120.0
        elif c == "INR":
            return 1.0
        return 94.90


def currency_in_words(amount, currency_code="USD"):
    currency_code = (currency_code or "USD").upper().strip()
    to19 = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split()
    tens = "Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split()

    def words(n):
        if n < 20:
            return to19[n]
        if n < 100:
            return tens[n // 10 - 2] + ("" if n % 10 == 0 else " " + to19[n % 10])
        if n < 1000:
            return (
                to19[n // 100]
                + " Hundred"
                + ("" if n % 100 == 0 else " and " + words(n % 100))
            )
        if n < 1000000:
            return (
                words(n // 1000)
                + " Thousand"
                + ("" if n % 1000 == 0 else " " + words(n % 1000))
            )
        return str(n)

    try:
        parts = f"{amount:.2f}".split(".")
        integer_part = int(parts[0])
        decimal_part = int(parts[1]) if len(parts) > 1 else 0
        int_words = words(integer_part)
        dec_words = words(decimal_part) if decimal_part > 0 else ""

        if currency_code == "USD":
            res = f"{int_words} U.S. Dollars"
            if dec_words:
                res += f" and {dec_words} Cents"
        elif currency_code == "EUR":
            res = f"{int_words} Euros"
            if dec_words:
                res += f" and {dec_words} Cents"
        elif currency_code == "INR":
            res = f"{int_words} Rupees"
            if dec_words:
                res += f" and {dec_words} Paise"
        else:
            res = f"{int_words} {currency_code}"
            if dec_words:
                res += f" and {dec_words} Cents"
        return res + " Only"
    except Exception:
        return f"{amount:.2f} {currency_code} Only"


@Export_Order_File_Processing.route(
    "/save-commercial-invoice-details/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_commercial_invoice_details(user_id, user_role, file_id):
    try:
        file_record = ExportOrderFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File record not found"}, 404)

        data = request.get_json() or {}
        if "commercial_invoice_number" in data:
            file_record.commercial_invoice_number = data.get(
                "commercial_invoice_number"
            )
        if "total_packages" in data:
            val = data.get("total_packages")
            file_record.total_packages = (
                int(val) if (val is not None and str(val).strip() != "") else None
            )
        if "total_weight" in data:
            val = data.get("total_weight")
            file_record.total_weight = (
                float(val) if (val is not None and str(val).strip() != "") else None
            )
        if "csb_type" in data:
            file_record.csb_type = data.get("csb_type")
        if "fedex_ewaybill_no" in data:
            file_record.fedex_ewaybill_no = data.get("fedex_ewaybill_no")
        if "exchange_rate" in data:
            val = data.get("exchange_rate")
            file_record.exchange_rate = (
                float(val) if (val is not None and str(val).strip() != "") else None
            )

        # Invalidate the previously generated PDF url so we regenerate on next click
        file_record.commercial_invoice_pdf_url = None

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Commercial Invoice details saved successfully",
                "commercial_invoice_number": file_record.commercial_invoice_number,
                "total_packages": file_record.total_packages,
                "total_weight": file_record.total_weight,
                "csb_type": file_record.csb_type,
                "fedex_ewaybill_no": file_record.fedex_ewaybill_no,
                "exchange_rate": file_record.exchange_rate,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route(
    "/generate-commercial-invoice-pdf/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_commercial_invoice_pdf(user_id, user_role, file_id):
    try:
        file_record = ExportOrderFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File record not found"}, 404)

        data = request.get_json() or {}
        if data:
            if "commercial_invoice_number" in data:
                file_record.commercial_invoice_number = data.get(
                    "commercial_invoice_number"
                )
            if "total_packages" in data:
                val = data.get("total_packages")
                file_record.total_packages = (
                    int(val) if (val is not None and str(val).strip() != "") else None
                )
            if "total_weight" in data:
                val = data.get("total_weight")
                file_record.total_weight = (
                    float(val) if (val is not None and str(val).strip() != "") else None
                )
            if "csb_type" in data:
                file_record.csb_type = data.get("csb_type")
            if "fedex_ewaybill_no" in data:
                file_record.fedex_ewaybill_no = data.get("fedex_ewaybill_no")
            if "exchange_rate" in data:
                val = data.get("exchange_rate")
                file_record.exchange_rate = (
                    float(val) if (val is not None and str(val).strip() != "") else None
                )
            db.session.flush()

        ticket_id = file_record.ticket_id
        ticket = Ticket.query.get(ticket_id)
        is_exports_exclusive = (
            ticket.channel.lower() == "exports-exclusive"
            if (ticket and ticket.channel)
            else False
        )

        items = ExportOrderFileItem.query.filter_by(export_file_id=file_id).all()
        if not items:
            return APIResponse.respond(
                {"message": "No items found to generate PDF"}, 400
            )

        # --- Currency symbol map ---
        currency_symbol_map = {
            "EUR": "\u20ac",  # €
            "USD": "$",
            "GBP": "\u00a3",  # £
            "INR": "\u20b9",  # ₹
        }
        currency = (file_record.currency or "USD").upper().strip()
        currency_sym = currency_symbol_map.get(currency, currency)

        # Calculate values first to use in exporter mandatory details
        exchange_rate = get_exchange_rate(file_record)
        grand_total_usd = 0.0
        grand_total_inr = 0.0
        total_qty = 0
        total_igst_amount = 0.0

        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            hsn_obj = None
            if item.hsn_code:
                hsn_obj = hsnCode.query.filter_by(code=item.hsn_code.strip()).first()
            if not hsn_obj and product and product.hsn:
                hsn_obj = hsnCode.get_by_id(product.hsn)

            igst_rate = hsn_obj.tax if hsn_obj else 5.0

            rate = item.rate or 0.0
            qty = item.qty or 0
            total_val = rate * qty
            total_val_inr = total_val * exchange_rate
            igst_amount = round(total_val_inr * (igst_rate / 100.0))

            grand_total_usd += total_val
            grand_total_inr += total_val_inr
            total_qty += qty
            total_igst_amount += igst_amount

        # --- Setup PDF ---
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        ext_no_safe = (
            file_record.commercial_invoice_number
            or file_record.external_order_number
            or f"EXP_{file_id}"
        ).replace("/", "_")
        pdf_name = f"CI_{ext_no_safe}.pdf"
        pdf_path = os.path.join(temp_dir, pdf_name)

        doc = SimpleDocTemplate(
            pdf_path,
            pagesize=landscape(A4),
            rightMargin=7.5 * mm,
            leftMargin=7.5 * mm,
            topMargin=8 * mm,
            bottomMargin=8 * mm,
        )

        styles = getSampleStyleSheet()
        normal = ParagraphStyle("normal", fontSize=6, leading=8, fontName="Helvetica")
        bold = ParagraphStyle("bold", fontSize=6, leading=8, fontName="Helvetica-Bold")
        small = ParagraphStyle("small", fontSize=5.5, leading=7, fontName="Helvetica")
        header_label = ParagraphStyle(
            "header_label", fontSize=5.5, leading=7, fontName="Helvetica-Bold"
        )
        centered = ParagraphStyle(
            "centered", fontSize=6, leading=8, fontName="Helvetica", alignment=TA_CENTER
        )
        centered_bold = ParagraphStyle(
            "centered_bold",
            fontSize=6,
            leading=8,
            fontName="Helvetica-Bold",
            alignment=TA_CENTER,
        )
        right_bold = ParagraphStyle(
            "right_bold",
            fontSize=6,
            leading=8,
            fontName="Helvetica-Bold",
            alignment=TA_RIGHT,
        )
        pi_label_style = ParagraphStyle(
            "pi_label",
            fontSize=9,
            leading=11,
            fontName="Helvetica-Bold",
            alignment=TA_LEFT,
        )

        story = []

        # SECTION 0: Meta details table grid
        invoice_date_str = datetime.now().strftime("%d/%m/%Y")
        ci_no = (
            file_record.commercial_invoice_number
            or file_record.external_order_number
            or f"CI-{file_id}"
        )

        meta_data = [
            [
                Paragraph("<b>COMMERCIAL INVOICE</b>", pi_label_style),
                "",
                "",
                Paragraph("<b>FedEx INTERNATIONAL AIRWAYBILL</b>", bold),
                Paragraph(f"<b>{file_record.fedex_ewaybill_no or ''}</b>", bold),
            ],
            [
                Paragraph("DATE OF EXPORT", header_label),
                Paragraph(invoice_date_str, normal),
                Paragraph("EXPORT REFERENCE", header_label),
                Paragraph("", normal),
                Paragraph("INVOICE DATE", header_label),
                Paragraph(invoice_date_str, normal),
            ],
            [
                Paragraph("INVOICE NUMBER", header_label),
                Paragraph(f"<b>{ci_no}</b>", bold),
                "",
                "",
                "",
                "",
            ],
        ]
        meta_table = Table(
            meta_data, colWidths=[45 * mm, 50 * mm, 45 * mm, 50 * mm, 45 * mm, 47 * mm]
        )
        meta_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("SPAN", (0, 0), (2, 0)),
                    ("SPAN", (4, 0), (5, 0)),
                    ("SPAN", (1, 2), (5, 2)),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(meta_table)

        # SECTION 1: Shipper / Exporter vs Recipient / Consignee
        shipper_content = [
            Paragraph("<b>SHIPPER / EXPORTER</b>", header_label),
            Paragraph("<b>HAIRDRAMACO INDIA PVT LTD</b>", bold),
            Paragraph(
                "RABARI NAGJI<br/>10TH FLOOR, 1001-1002<br/>KATARIA ARCADE, MAKARBA<br/>AHMEDABAD<br/>GJ 380051 IN",
                normal,
            ),
            Paragraph("EMAIL: nagji@hairdramacompany.com", normal),
            Paragraph("TEL: 9157092062", normal),
            Paragraph("SHIPPER'S TAX NUMBER: GST24AAGCH4798B1ZK", normal),
        ]

        if is_exports_exclusive:
            recipient_name = "Carolyn Butler"
            recipient_namee = "The Many Company"
            recipient_content = [
                Paragraph("<b>RECIPIENT / CONSIGNEE</b>", header_label),
                Paragraph(f"<b>{recipient_name}</b>", bold),
                Paragraph(f"<b>{recipient_namee}</b>", bold),
                Paragraph(
                    file_record.ship_address or file_record.bill_address or "", normal
                ),
                Paragraph(
                    f"{file_record.ship_city or ''} {file_record.ship_state or ''} {file_record.ship_pincode or ''} {file_record.ship_country or ''}",
                    normal,
                ),
                Paragraph(
                    f"PHONE: {file_record.ship_phone or file_record.bill_phone or ''}",
                    normal,
                ),
                Paragraph("Importer on Record: Hair Drama USA Inc.", normal),
                Paragraph("EIN OF Hair Drama USA Inc..: 61- 2327523", normal),
            ]
        else:
            recipient_name = file_record.ship_name or ""
            recipient_namee = file_record.buyer_name or ""
            recipient_content = [
                Paragraph("<b>RECIPIENT / CONSIGNEE</b>", header_label),
                Paragraph(f"<b>{recipient_name}</b>", bold),
            ]
            if recipient_namee:
                recipient_content.append(Paragraph(f"<b>{recipient_namee}</b>", bold))
            recipient_content.extend(
                [
                    Paragraph(
                        file_record.ship_address or file_record.bill_address or "",
                        normal,
                    ),
                    Paragraph(
                        f"{file_record.ship_city or ''} {file_record.ship_state or ''} {file_record.ship_pincode or ''} {file_record.ship_country or ''}",
                        normal,
                    ),
                    Paragraph(
                        f"PHONE: {file_record.ship_phone or file_record.bill_phone or ''}",
                        normal,
                    ),
                ]
            )

        shipper_recipient_data = [[shipper_content, recipient_content]]
        shipper_recipient_table = Table(
            shipper_recipient_data, colWidths=[141 * mm, 141 * mm]
        )
        shipper_recipient_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(shipper_recipient_table)

        # SECTION 2: Importer vs Exporter Mandatory Details
        if is_exports_exclusive:
            importer_content = [
                Paragraph(
                    "<b>IMPORTER OTHER THAN C/NEE OR BILL TO PARTY</b>", header_label
                ),
                Paragraph("<b>PRIYANKA SANGHI</b>", bold),
                Paragraph("<b>HAIR DRAMA FASHION FZCO</b>", bold),
                Paragraph(file_record.bill_address or "", normal),
                Paragraph(
                    f"{file_record.bill_city or ''} {file_record.bill_state or ''} {file_record.bill_pincode or ''} {file_record.bill_country or ''}",
                    normal,
                ),
                Paragraph(f"Email: {file_record.bill_email or ''}", normal),
                Paragraph(f"Tel: {file_record.bill_phone or ''}", normal),
            ]
        else:
            importer_name = file_record.buyer_name or ""
            importer_company = file_record.ship_name or ""
            importer_content = [
                Paragraph(
                    "<b>IMPORTER OTHER THAN C/NEE OR BILL TO PARTY</b>", header_label
                ),
                Paragraph(f"<b>{importer_name}</b>", bold),
            ]
            if importer_company:
                importer_content.append(Paragraph(f"<b>{importer_company}</b>", bold))
            importer_content.extend(
                [
                    Paragraph(file_record.bill_address or "", normal),
                    Paragraph(
                        f"{file_record.bill_city or ''} {file_record.bill_state or ''} {file_record.bill_pincode or ''} {file_record.bill_country or ''}",
                        normal,
                    ),
                    Paragraph(f"Email: {file_record.bill_email or ''}", normal),
                    Paragraph(f"Tel: {file_record.bill_phone or ''}", normal),
                ]
            )

        exporter_mandatory_data = [
            [Paragraph("<b>EXPORTER MANDATORY DETAILS</b>", header_label), ""],
            [
                Paragraph(f"CSB TYPE: {file_record.csb_type or 'CSB V'}", small),
                Paragraph("ECOM TYPE: N", small),
            ],
            [
                Paragraph("INVOICE TYPE: GST", small),
                Paragraph("TERMS OF SALE: DDP", small),
            ],
            [
                Paragraph("AD CODE: 6390030", small),
                Paragraph("IEC NUMBER: AAGCH4798B", small),
            ],
            [
                Paragraph("PURPOSE OF SHIPMENT: Sold (default)", small),
                Paragraph("IGST PAID", small),
            ],
            [
                Paragraph(f"GST PAID if any (INR): {total_igst_amount:.2f}", small),
                Paragraph(
                    f"SHIPMENT FOB VALUE (USD): {'Y' if currency == 'USD' else 'N'}",
                    small,
                ),
            ],
        ]
        exporter_mandatory_table = Table(
            exporter_mandatory_data, colWidths=[68 * mm, 68 * mm]
        )
        exporter_mandatory_table.setStyle(
            TableStyle(
                [
                    ("SPAN", (0, 0), (1, 0)),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )

        importer_exporter_data = [[importer_content, exporter_mandatory_table]]
        importer_exporter_table = Table(
            importer_exporter_data, colWidths=[141 * mm, 141 * mm]
        )
        importer_exporter_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(importer_exporter_table)

        # SECTION 3: Items Table
        col_headers = [
            Paragraph("<b>S.NO</b>", centered_bold),
            Paragraph("<b>FULL DESCRIPTION OF GOODS</b>", centered_bold),
            Paragraph("<b>STATE OF ORIGINS GOODS</b>", centered_bold),
            Paragraph("<b>DISTRICT OF ORIGINS GOODS</b>", centered_bold),
            Paragraph("<b>HSN CODE</b>", centered_bold),
            Paragraph("<b>HSN USA CODE</b>", centered_bold),
            Paragraph("<b>COUNTRY OF MGF</b>", centered_bold),
            Paragraph("<b>QTY</b>", centered_bold),
            Paragraph("<b>UOM</b>", centered_bold),
            Paragraph(f"<b>UNIT VALUE ({currency_sym})</b>", centered_bold),
            Paragraph(f"<b>TOTAL VALUE ({currency_sym})</b>", centered_bold),
            Paragraph("<b>IGST%</b>", centered_bold),
            Paragraph("<b>IGST AMOUNT (INR)</b>", centered_bold),
        ]
        item_rows = [col_headers]

        for idx, item in enumerate(items, start=1):
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku_code = item.item_code or (
                product.sku if product else f"SKU-{item.sku_id}"
            )
            description = item.product_description or (
                product.name if product else "Hair Accessory"
            )
            full_description = f"SKU: {sku_code} / {description}"

            rate = item.rate or 0.0
            qty = item.qty or 0
            total_val = rate * qty
            total_val_inr = total_val * exchange_rate

            hsn_obj = None
            if item.hsn_code:
                hsn_obj = hsnCode.query.filter_by(code=item.hsn_code.strip()).first()
            if (not hsn_obj or not hsn_obj.us_code) and product and product.hsn:
                prod_hsn = hsnCode.get_by_id(product.hsn)
                if prod_hsn:
                    hsn_obj = prod_hsn

            igst_rate = hsn_obj.tax if hsn_obj else 5.0
            igst_amount = round(total_val_inr * (igst_rate / 100.0))

            hsn_display_code = item.hsn_code or (
                hsn_obj.code if hsn_obj else "96159000"
            )
            hsn_usa_code = (
                hsn_obj.us_code
                if (hsn_obj and hsn_obj.us_code)
                else format_hs_usa_code(hsn_display_code)
            )

            item_rows.append(
                [
                    Paragraph(str(idx), centered),
                    Paragraph(full_description, small),
                    Paragraph("GUJARAT", centered),
                    Paragraph("AHMEDABAD", centered),
                    Paragraph(hsn_display_code, centered),
                    Paragraph(hsn_usa_code, centered),
                    Paragraph("IN", centered),
                    Paragraph(str(qty), centered),
                    Paragraph("PCS", centered),
                    Paragraph(f"{rate:.2f}", centered),
                    Paragraph(f"{total_val:.2f}", centered),
                    Paragraph(f"{igst_rate:.0f}", centered),
                    Paragraph(f"{igst_amount:.0f}", centered),
                ]
            )

        item_table = Table(
            item_rows,
            colWidths=[
                10 * mm,
                86 * mm,
                18 * mm,
                20 * mm,
                18 * mm,
                22 * mm,
                14 * mm,
                10 * mm,
                10 * mm,
                20 * mm,
                22 * mm,
                10 * mm,
                22 * mm,
            ],
            repeatRows=1,
        )

        table_style = [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5E7EB")),
            ("BOX", (0, 0), (-1, -1), 1, colors.black),
            ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("ALIGN", (1, 1), (1, -1), "LEFT"),  # Left align description
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]

        for i in range(1, len(item_rows)):
            if i % 2 == 0:
                table_style.append(
                    ("BACKGROUND", (0, i), (-1, i), colors.HexColor("#F9FAFB"))
                )
            else:
                table_style.append(("BACKGROUND", (0, i), (-1, i), colors.white))

        item_table.setStyle(TableStyle(table_style))
        story.append(item_table)

        # SECTION 4: Bottom Layout & Calculations
        courier_charges_usd = file_record.courier_charges or 0.0
        courier_charges_inr = courier_charges_usd * exchange_rate

        invoice_grand_total_usd = grand_total_usd + courier_charges_usd
        invoice_grand_total_inr = grand_total_inr + courier_charges_inr

        right_summary_data = [
            [
                Paragraph("<b>TOTAL:</b>", small),
                Paragraph(f"<b>{grand_total_usd:.2f}</b>", right_bold),
            ],
            [
                Paragraph("TOTAL FREIGHT CHARGES:", small),
                Paragraph(f"{courier_charges_usd:.2f}", centered),
            ],
            [Paragraph("TOTAL INSURANCE CHARGES:", small), Paragraph("0.0", centered)],
            [Paragraph("TAXES:", small), Paragraph("0.0", centered)],
            [
                Paragraph("<b>TOTAL INVOICE AMOUNT</b>", small),
                Paragraph(f"<b>{invoice_grand_total_usd:.2f}</b>", right_bold),
            ],
        ]
        right_summary_table = Table(right_summary_data, colWidths=[62 * mm, 20 * mm])
        right_summary_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )

        right_package_weight_data = [
            [
                Paragraph(
                    f"<b>TOTAL PACKAGE: {file_record.total_packages or 1}</b>", small
                )
            ],
            [
                Paragraph(
                    f"<b>TOTAL WEIGHT: {file_record.total_weight or 0.0} KGS</b>", small
                )
            ],
        ]
        right_package_weight_table = Table(
            right_package_weight_data, colWidths=[82 * mm]
        )
        right_package_weight_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.grey),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )

        right_flowables = [
            right_summary_table,
            Spacer(1, 1 * mm),
            right_package_weight_table,
        ]

        left_declarations = [
            Paragraph(
                "ADDITIONAL SHIPMENT/INVOICE INFO, ANY IF ANY: 1. Supply meant for export on payment of IGST",
                small,
            ),
            Spacer(1, 1 * mm),
            Paragraph(
                f"CURRENCY IN WORDS: {currency_in_words(invoice_grand_total_usd, currency)}",
                small,
            ),
            Spacer(1, 1 * mm),
            Paragraph(
                "I DECLARE ALL THE INFORMATION CONTAINED IN THIS INVOICE IS TRUE AND CORRECT TO THE BEST OF MY KNOWLEDGE.",
                small,
            ),
            Spacer(1, 2 * mm),
        ]

        seal_data = [
            [
                Paragraph(
                    "<font color='#1D4ED8'><b>HAIRDRAMACO INDIA</b></font>",
                    centered_bold,
                )
            ],
            [Paragraph("<font color='#1D4ED8'>PRIVATE LIMITED</font>", centered)],
            [Paragraph("<font color='#1D4ED8'>* SIGNED *</font>", centered)],
        ]
        seal_table = Table(seal_data, colWidths=[50 * mm])
        seal_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1.5, colors.HexColor("#1D4ED8")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )

        left_sig_data = [
            [
                Paragraph(f"DATE: {invoice_date_str}", small),
                Paragraph(
                    "(SIGNATURE REQUIREMENTS<br/>MAY VARY PER COUNTRY)", centered
                ),
                seal_table,
            ],
            [
                Paragraph("NAME - HAIRDRAMACO INDIA PVT LTD", small),
                Paragraph("NAME - RABARI NAGJI", small),
                "",
            ],
        ]
        left_sig_table = Table(left_sig_data, colWidths=[65 * mm, 70 * mm, 55 * mm])
        left_sig_table.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )

        left_flowables = [left_declarations, left_sig_table]

        bottom_table_data = [[left_flowables, right_flowables]]
        bottom_layout_table = Table(bottom_table_data, colWidths=[200 * mm, 82 * mm])
        bottom_layout_table.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.black),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(bottom_layout_table)

        # --- Build PDF ---
        doc.build(story)

        # --- Upload to OneDrive ---
        token = get_token()
        folder_id = f"export_order_files/ticket_{ticket_id}/commercial_invoice_pdf_url"
        item_id = upload_file_by_id(token, folder_id, pdf_path, pdf_name)
        pdf_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        if os.path.exists(pdf_path):
            os.remove(pdf_path)

        # --- Persist to DB ---
        file_record.commercial_invoice_pdf_url = pdf_url
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Commercial Invoice PDF generated successfully",
                "pdf_url": get_sas_url(pdf_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Export_Order_File_Processing.route(
    "/get-live-exchange-rate/<string:base_currency>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_live_exchange_rate(user_id, user_role, base_currency):
    try:
        base = (base_currency or "USD").upper().strip()
        url = f"https://open.er-api.com/v6/latest/{base}"
        response = requests.get(url, timeout=5)
        if response.status_code == 200:
            data = response.json()
            if data.get("result") == "success":
                rates = data.get("rates", {})
                inr_rate = rates.get("INR")
                if inr_rate:
                    return APIResponse.respond(
                        {"base": base, "target": "INR", "rate": inr_rate}, 200
                    )

        # Fallback to local default rates
        fallback_rates = {"USD": 94.90, "EUR": 102.5, "GBP": 120.0, "INR": 1.0}
        return APIResponse.respond(
            {
                "base": base,
                "target": "INR",
                "rate": fallback_rates.get(base, 94.90),
                "is_fallback": True,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Export_Order_File_Processing.route(
    "/commercial-invoices", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_commercial_invoices(user_id, user_role):
    try:
        month_str = request.args.get("month")
        channel = request.args.get("channel")

        query = db.session.query(ExportOrderFile, Ticket).join(
            Ticket, ExportOrderFile.ticket_id == Ticket.project_id
        )

        if channel and channel != "All":
            query = query.filter(Ticket.channel == channel)
        else:
            query = query.filter(Ticket.channel.in_(["Export-orders", "Exports-Exclusive"]))

        if month_str:
            try:
                start_date = datetime.strptime(month_str, "%Y-%m")
                if start_date.month == 12:
                    end_date = start_date.replace(year=start_date.year + 1, month=1)
                else:
                    end_date = start_date.replace(month=start_date.month + 1)
                
                query = query.filter(ExportOrderFile.uploaded_at >= start_date, ExportOrderFile.uploaded_at < end_date)
            except ValueError:
                pass

        results = query.all()
        response_data = []

        for file_record, ticket in results:
            if file_record.commercial_invoice_pdf_url:
                response_data.append({
                    "id": file_record.id,
                    "ticket_id": ticket.project_id,
                    "currency": (file_record.currency or ticket.currency or "USD").upper().strip(),
                    "external_order_number": file_record.external_order_number,
                    "commercial_invoice_number": file_record.commercial_invoice_number,
                    "channel": ticket.channel,
                    "uploaded_at": file_record.uploaded_at.strftime("%Y-%m-%d %H:%M:%S") if file_record.uploaded_at else None,
                    "commercial_invoice_pdf_url": get_sas_url(file_record.commercial_invoice_pdf_url)
                })

        return APIResponse.respond(response_data, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)