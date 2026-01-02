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

from core.models.Project.Hamleys_file import HamleysFile,HamleysFileItem


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import extract_blinkit_rows,extract_blinkit_pdf_fields,extract_vinculum_invoice_fields,extract_eway_bill_fields,safe_filename,get_ist_now,send_ewaybill_dispatch_approval_mail,send_approval_mail_async,extract_hamleys_po_data
from core.models.Project.States     import State
from core.models.Project.Blinkit_Vinculum import VinculumInvoice,VinculumInvoiceData
from core.models.Project.Eway_bill import EWayBill,EWayBillData
from core.models.Project.Ticket import Ticket

from difflib import SequenceMatcher


Hamleys_file_processing_resources = Blueprint("Hamleys_file_processing_resources",__name__)

USER_ID = os.getenv("ONEDRIVE_USER_ID")

def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Hamleys_file_processing_resources.route("/upload-hamleys/<int:ticket_id>",methods=["POST"],strict_slashes=False)
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def upload_hamleys_file(user_id,user_role,ticket_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message":"file not found"},400)
    
    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)
    

    try:
        token = get_token()

        # OneDrive folder
        folder_id = ensure_nested_folder(
            token,
            "Hamleys_file_upload",
            f"ticket_{ticket_id}"
        )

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
        download_url = view_url + "?download=1"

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

        ticket_state_name = ticket.shipped_to_state.state_name if ticket.shipped_to_state else None
        ticket_city_name = ticket.shipped_to_city
        ticket_store_code = ticket.hamleys_store.store_code if ticket.hamleys_store else None

        extracted_data = extract_hamleys_po_data(download_url)

        header_info = extracted_data.get("header", {})
        item_rows = extracted_data.get("items", [])

        print("api rows extracted data",extracted_data )


        for row in item_rows:
            # 1. Helper to safely convert extracted strings to numbers
            def safe_float(value):
                try:
                    return float(str(value).replace(',', '').strip()) if value else 0.0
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
                unit_rate=base_cost,           # This is your original base cost
                igst_rate=tax_rate,           # The percentage (e.g., 5.0)
                
                # ADDED CALCULATION HERE
                final_unit_price=round(final_unit_price, 2), 
                
                # Header data
                external_order_number=header_info.get("external_no"),
                store_name=header_info.get("store_name"),
                store_code = ticket_store_code,
                ship_address=header_info.get("ship_address"),
                ship_pincode=header_info.get("pincode") or row.get("ship_pincode"),
                gst_no=header_info.get("gst_no"),
                net_amount=header_info.get("net_amount"),

                # Fallback logic
                ship_city=ticket_city_name,
                ship_state=ticket_state_name
            )
            db.session.add(item)

        db.session.commit()
        return APIResponse.respond({"message": "Hamleys file processed successfully", "file_id": file_record.id}, 200)


        
    except Exception as e:
        return HDCoError.server_error(rollback_db=True,error=e)     



@Hamleys_file_processing_resources.route("/get-hamleys-data/<int:ticket_id>", methods=["GET"], strict_slashes=False)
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

        result = []
        for file_record in files:
            # 2. Query items for each file
            items = HamleysFileItem.query.filter_by(file_id=file_record.id).all()
            
            item_list = []
            for item in items:
                item_list.append({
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
                    "gst_no": item.gst_no
                })

            result.append({
                "file_id": file_record.id,
                "original_filename": file_record.original_filename,
                "file_path": file_record.file_path,
                "uploaded_at": file_record.uploaded_at.isoformat() if file_record.uploaded_at else None,
                "uploaded_by": file_record.uploaded_by,
                "generated_excel_url":file_record.generated_excel_url,
                "generated_excel_filename":file_record.generated_excel_filename,
                "items_count": len(item_list),
                "items": item_list
            })

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
    


def clean_hamleys_address(address_raw):
    if not address_raw:
        return ""
    
    # regex to remove "TOTAL BASIC VALUE INR ..." and "TOTAL IGST INR ..."
    # This looks for the keywords and matches everything until it hits the first quote or the actual address start
    patterns_to_remove = [
        r"TOTAL BASIC VALUE INR [\d,.]+",
        r"TOTAL IGST INR [\d,.]+",
        r"TOTAL GST INR [\d,.]+"
    ]
    
    cleaned_address = address_raw
    for pattern in patterns_to_remove:
        cleaned_address = re.sub(pattern, "", cleaned_address, flags=re.IGNORECASE)
    
    # Remove leading/trailing commas, quotes, and extra whitespace
    cleaned_address = cleaned_address.strip().strip(',').strip('"').strip()
    
    return cleaned_address
    


@Hamleys_file_processing_resources.route("/generate-hamleys-excel/<int:file_id>", methods=["POST"])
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
            "External Order Number", "Order Type", "Order Owner", "Order Currency",
            "Customer Code", "Site Location", "Customer_TinNo", "Discount Code",
            "Discount Amt", "Address Type", "Ship To Name", "Ship Address 1",
            "Ship Address 2", "Ship Phone1", "Ship Email1",
            "Ship Country", "Ship State", "Ship City", "Ship Pincode",
            "Bill Address Same as Ship Address Flag", "Bill To Name",
            "Bill To Address 1", "Bill To Address 2", "Bill To Phone1",
            "Bill To Email1", "Bill To Country", "Bill To State",
            "Bill To City", "Bill To Pincode", "Disc Credit Coupan",
            "Shipping Charges", "Other Charge1", "Other Charge2",
            "Email Notification Flag", "Source Wh Location", "Is Hold",
            "Payment Fees", "Commissions", "Shipping Fees", "Status",
            "Order Date", "SKU", "Alternate SKU Code", "Order Qty", "UOM",
            "Unit Cost", "Tax Percent", "Discount Amount", "MRP",
            "MFG Date", "lineLevelUdf3", "lineLevelUdf4", "lineLevelUdf5",
            "Priority"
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

            ws.append([
                item.external_order_number or "",      # External Order Number (PO No)
                "Prepaid",                             # Order Type
                "HAIR",                                # Order Owner
                "INR",                                 # Order Currency
                item.store_code or "",                 # Customer Code (Hamleys Store ID)
                "Hamleys (Reliance Brands Limited)",                      # Site Location
                "",                     # Customer_TinNo (GST)
                "", "",                                # Discount Code, Discount Amt
                "",                            # Address Type
                "Reliance Brands Limited",                 # Ship To Name
                final_address or "",               # Ship Address 1
                "",                                    # Ship Address 2
                "9289090710",                                    # Ship Phone1 (Hamleys POs often lack phone)
                "Abhishek@hairdramacompany.com",       # Ship Email1
                "India",                               # Ship Country
                item.ship_state or "",                 # Ship State
                item.ship_city or "",                  # Ship City
                item.ship_pincode or "",               # Ship Pincode
                "YES",                                 # Bill Address Same as Ship Address
                "", "", "", "", "", "", "", "", "",    # Billing fields (Same as Ship)
                "", "", "", "", "", "Gujarat-Bulk",                # Charges/Fees
                "", "", "","",                           # Wh Location, Hold, status
                "Confirmed",                           # Status
                order_date,                            # Order Date
                sku_code,                              # SKU
                 "",                 # Alternate SKU Code (Hamleys Article No)
                item.qty or 0,                         # Order Qty
                "01",                                  # UOM
                item.final_unit_price or 0,                   # Unit Cost (Base Rate)
                "",                   # Tax Percent
                "",                                     # Discount Amount
                "",                         # MRP
                "",                                    # MFG Date
                "", "", "",                            # UDF fields
                "Normal"                               # Priority
            ])

        # 5. Save locally and upload to OneDrive
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"hamleys-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = ensure_nested_folder(token, "Hamleys_Excel_Generations", f"ticket_{ticket_id}")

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

        return APIResponse.respond({
            "message": "Hamleys Excel generated & uploaded successfully",
            "excel_url": excel_url
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)




