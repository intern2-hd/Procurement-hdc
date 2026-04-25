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
from flask import Blueprint, current_app, request,jsonify
from werkzeug.utils import secure_filename

from core.models.Project.Blinkit_file import BlinkitFile,BlinkitFileItem


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import extract_export_order_data
from core.models.Project.States     import State
from core.models.Project.Blinkit_Vinculum import VinculumInvoice,VinculumInvoiceData
from core.models.Project.Eway_bill import EWayBill,EWayBillData
from core.models.Project.Ticket import Ticket

from core.models.Project.Export_Order import ExportOrderFile,ExportOrderFileItem
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Ticket import Ticket
from core.libs import helpers 
from core.libs.helpers import trigger_export_upload_mail

from difflib import SequenceMatcher

Export_Order_File_Processing = Blueprint("Export_Order_File_Processing",__name__)

def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Export_Order_File_Processing.route("/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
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
        folder_id = ensure_nested_folder(
            token,
            "export_orders_files",
            f"ticket_{ticket_id}"
        )

        # Save and sanitize filename
        original_filename = file.filename
        ext = original_filename.rsplit(".", 1)[1].lower() if "." in original_filename else ""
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

        # Cleanup local file
        if os.path.exists(temp_path):
            os.remove(temp_path)

        # 1. CALL EXTRACTION HELPER (Logic defined in Step 2)
        # This helper will return a dict with 'header_data' and 'items'
        extracted_data = extract_export_order_data(download_url)

        print("Extracted Data:", extracted_data)

        external_no = ExportOrderFile.generate_Export_ext_no()

        current_ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        sku_map = {ts.sku_id: ts for ts in current_ticket_skus}

        currency = ticket.currency

        # 2. SAVE PARENT RECORD (ExportOrderFile)
        header = extracted_data.get("header_data", {})
        file_record = ExportOrderFile(
            ticket_id=ticket_id,
            file_path_url=view_url,
            file_name=original_filename,
            uploaded_by=user_id,
            currency=currency, # From user input
            # Extracted Header Info
            external_order_number=external_no,
            # bill address
            buyer_name=header.get("buyer_name"),
            bill_address=header.get("bill_address"),
            bill_city=header.get("bill_city"),
            bill_state=header.get("bill_state"),
            bill_pincode = header.get("bill_pincode"),
            bill_country=header.get("bill_country"),
            bill_email = header.get("bill_email"),
            bill_phone = header.get("bill_phone"),

            # ship address
            ship_name=header.get("ship_name"),
            ship_address=header.get("ship_address"),
            ship_phone= header.get("ship_phone"),
            ship_city=header.get("ship_city"),
            
            ship_country = header.get("ship_country"),
            ship_state=header.get("ship_state"),
            ship_pincode=header.get("ship_pincode"),
            
            
        )

        db.session.add(file_record)
        db.session.flush() # Get the file_record.id before committing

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
                courier_charges=row.get("courier_charge", 0)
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
                        uom=product.unit_of_measure or "Pcs"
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
        original_filename=original_filename
            )
        except Exception as mail_err:
            print(f"Mail failed: {mail_err}")          

        db.session.commit()

        return APIResponse.respond({
            "file_id": file_record.id,
            "rows_inserted": len(rows),
            "invoice_no": header.get("invoice_no")
        }, 201)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
    

@Export_Order_File_Processing.route("/update/<int:file_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def update_export_order_file(user_id, user_role, file_id):
    file = request.files.get("file")

    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    # Check existing record
    file_record = ExportOrderFile.query.get(file_id)
    if not file_record:
        return APIResponse.respond({"message": "File record not found"}, 404)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()

        # Save file temporarily
        original_filename = file.filename
        ext = original_filename.rsplit(".", 1)[1].lower() if "." in original_filename else ""
        clean_base_name = secure_filename(original_filename.rsplit(".", 1)[0])
        unique_name = f"{clean_base_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Upload to OneDrive
        folder_id = ensure_nested_folder(
            token,
            "export_orders_files",
            f"ticket_{file_record.ticket_id}"
        )

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # Extract new file data
        extracted_data = extract_export_order_data(view_url + "?download=1")

        header = extracted_data.get("header_data", {})
        rows = extracted_data.get("items", [])

        # Update parent record
        file_record.file_path_url = view_url
        file_record.file_name = original_filename
        file_record.updated_by = user_id
        file_record.updated_at = helpers.get_ist_now()

        # Update extracted header fields
        file_record.buyer_name = header.get("buyer_name")
        file_record.bill_address = header.get("bill_address")
        file_record.bill_city = header.get("bill_city")
        file_record.bill_state = header.get("bill_state")
        file_record.bill_pincode = header.get("bill_pincode")
        file_record.bill_country = header.get("bill_country")
        file_record.bill_email = header.get("bill_email")
        file_record.bill_phone = header.get("bill_phone")

        file_record.ship_name = header.get("ship_name")
        file_record.ship_address = header.get("ship_address")
        file_record.ship_phone = header.get("ship_phone")
        file_record.ship_city = header.get("ship_city")
        file_record.ship_country = header.get("ship_country")
        file_record.ship_state = header.get("ship_state")
        file_record.ship_pincode = header.get("ship_pincode")

        # Delete old child items
        ExportOrderFileItem.query.filter_by(
            export_file_id=file_id
        ).delete()

        # Insert new child items
        for row in rows:
            style_no = str(row.get("style_no")).strip()
            product = Product.query.filter(
                Product.sku.ilike(style_no)
            ).first()

            item = ExportOrderFileItem(
                export_file_id=file_id,
                item_code=row.get("style_no"),
                sku_id=product.id if product else None,
                hsn_code=row.get("hsn"),
                product_description=row.get("description"),
                qty=row.get("qty", 0),
                rate=row.get("rate"),
                amount=row.get("amount"),
                courier_charges=row.get("courier_charge", 0)
            )

            db.session.add(item)

        # Cleanup local file
        if os.path.exists(temp_path):
            os.remove(temp_path)

        db.session.commit()

        return APIResponse.respond({
            "message": "File updated successfully",
            "file_id": file_id,
            "rows_updated": len(rows)
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)

@Export_Order_File_Processing.route("/get-file-info/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def get_export_file_info(user_id, user_role, ticket_id):
    try:
        file_records = ExportOrderFile.query.filter_by(ticket_id=ticket_id).all()

        if not file_records:
            return APIResponse.respond([], 200)

        response_data = [
            {
                "id": record.id,
                "ticket_id": record.ticket_id,
                "external_order_number": record.external_order_number,
                "original_filename": record.file_name,
                "file_url": record.file_path_url,
                # Added Generated Excel Fields
                "generated_excel_url": record.generated_excel_url,
                "generated_excel_filename": record.generated_excel_filename,
                "uploaded_at": record.uploaded_at.strftime('%Y-%m-%d %H:%M:%S') if record.uploaded_at else None,
                "uploaded_by": record.uploaded_by
            } for record in file_records
        ]

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
    

@Export_Order_File_Processing.route("/generate-excel/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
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
        

        # Currency normalization: frontend stores "Eur" but Vinculum expects "EUR"
        currency_map = {"Eur": "EUR", "USD": "USD", "INR": "INR", "GBP": "GBP"}
        normalized_currency = currency_map.get(file_record.currency, file_record.currency or "EUR")

        # 3. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "Export Order Data"

        columns = [
            "Field Name", "Master Order Number", "External Order No", "Order Date",
            "Status", "Order Type", "Order Owner", "Order Currency",
            "Customer Code", "Site Location", "Excpected Ship Date", "Expected Delivery Date",
            "Priority", "Delivery Slot", "Ship Together", "Source Wh Location",
            "Process After Date", "Is Replacement", "Order Processing", "Original Order No",
            "Ext Original Order No", "Shipping Charges", "Other Charge1", "Other Charge",
            "Store Credit", "Gift Voucher", "Discount Code", "Discount Amt",
            "Is Hold", "Pickup Location", "Remarks", "Email Notification Flag",
            "Transporter", "AWB No.", "UDF 1", "UDF 2",
            "UDF 3", "UDF 4", "UDF 5", "UDF 6",
            "UDF 7", "UDF 8", "UDF 9", "UDF 10",
            "UDF11", "UDF12", "UDF13", "UDF14",
            "UDF15", "Is Gift Wrap", "Gift Wrap Message", "Address Type",
            "Ship To Name", "Ship Address 1", "Ship Address 2", "Ship Address 3",
            "Ship Address 4", "Ship Phone1", "Ship Phone2", "Ship Email1",
            "Ship Email2", "Ship Country", "Ship State", "Ship City",
            "Ship Pincode", "Landmark", "Latitude", "Longitude",
            "Geo Type", "Geo Address", "Geo Latitude", "Geo Longitude",
            "Bill Address Same as Ship Address Flag", "Bill To Name", "Bill To Address 1", "Bill To Address 2",
            "Bill Address 3", "Bill Address 4", "Bill To Phone1", "Bill To Phone2",
            "Bill To Email1", "Bill To Email2", "Bill To Country", "Bill To State",
            "Bill To City", "Bill To Pincode", "Customer_TinNo", "Identification ID",
            "Identification Code", "SKU", "channelSkuCode", "ChannelProductId",
            "Alternate SKU Code", "Order Qty is mandatory", "UOM", "Unit Cost",
            "Tax Percentage", "Discount Amount", "Discount Percent", "LotNo",
            "UDF1", "UDF2", "UDF3", "UDF4",
            "UDF5", "UDF6", "UDF7", "UDF8",
            "UDF9", "UDF10", "IsPhysicalGiftcard", "isGiftcard",
            "Gift Card No", "Gift Wrap Type", "Gift Message", "Bag Id",
            "Distribution Type", "SKU MRP", "Order Line Tags", "Order Tags",
        ]
        ws.append(columns)
        ws.append(["Datatype & Length"])

        order_date = datetime.now().strftime("%d-%m-%Y")  # Placeholder, can be extracted from file if available

        # 4. Process Rows using extracted data where available
        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            numeric_rate = item.rate or 0
            formatted_rate = f"{numeric_rate}"

            ws.append([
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
                item.courier_charges if item.courier_charges is not None else 0,  # Shipping Charges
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
                file_record.bill_address[:45] if file_record.ship_address else "",  # Ship Address 1
                file_record.bill_address[45:90] if file_record.ship_address and len(file_record.ship_address) > 45 else "",  # Ship Address 2
                "",  # Ship Address 3
                "",  # Ship Address 4
                "9873776819",  # Ship Phone1
                "",  # Ship Phone2
                "divya.wattal@hairdramacompany.com",  # Ship Email1
                "",  # Ship Email2
                file_record.ship_country if file_record.ship_country else "",  # Ship Country
                file_record.ship_state if file_record.ship_state else "",  # Ship State
                file_record.bill_city if file_record.bill_city else "",  # Ship City
                file_record.bill_pincode if file_record.bill_pincode else "",  # Ship Pincode
                "",  # Landmark
                "",  # Latitude
                "",  # Longitude
                "",  # Geo Type
                "",  # Geo Address
                "",  # Geo Latitude
                "",  # Geo Longitude
                "",  # Bill Address Same as Ship Address Flag
                file_record.ship_name or "",  # Bill To Name
                file_record.ship_address[:45] if file_record.bill_address else "",  # Bill To Address 1
                file_record.ship_address[45:90] if file_record.bill_address and len(file_record.bill_address) > 45 else "",  # Bill To Address 2
                "",  # Bill Address 3
                "",  # Bill Address 4
                file_record.bill_phone if file_record.bill_phone else "7299032443",  # Bill To Phone1
                file_record.bill_phone if file_record.bill_phone else "",  # Bill To Phone2
                file_record.bill_email if file_record.bill_email else "mitva.shah@hairdramacompany.com",  # Bill To Email1
                "",  # Bill To Email2
                file_record.bill_country if file_record.bill_country else "India",  # Bill To Country
                file_record.bill_state if file_record.bill_state else "",  # Bill To State
                file_record.ship_city if file_record.ship_city else "",  # Bill To City
                file_record.bill_pincode if file_record.bill_pincode else "",  # Bill To Pincode
                "",  # Customer_TinNo
                "",  # Identification ID
                "",  # Identification Code
                item.item_code if item.item_code else "",  # SKU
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
            ])

        # 5. Save and Upload
        temp_dir = os.path.join(os.getcwd(), "upload")
        excel_name = f"EXPORT_{file_record.external_order_number.replace('/', '_')}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = ensure_nested_folder(token, "generated_export_excel", f"ticket_{ticket_id}")
        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        
        os.remove(excel_path)
        
        # Update the record instead of creating a new one
        file_record.generated_excel_url = excel_url
        file_record.generated_excel_filename = excel_name
        db.session.commit()

        return APIResponse.respond({
            "message": "Export Excel generated successfully",
            "excel_url": excel_url
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)   



