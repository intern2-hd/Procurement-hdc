from core.models.Project.Pmn_file import PmnFile,PmnFileItem
from flask import Response
from uuid import uuid4
import os
import logging

from core.models.product.product import Product
from core.models.user.user import User
from core import db
from flask import Blueprint, request, send_file
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json

import re



from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from io import BytesIO

from core.libs.helpers import extract_pmn_rows,send_pmn_upload_notification_mail,send_approval_mail_async,trigger_pmn_upload_mail

from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)

from werkzeug.utils import secure_filename

from datetime import datetime

from core.models.Project.Ticket import Ticket



Pmn_file_processing_resources = Blueprint("Pmn_file_processing_resources", __name__)


@Pmn_file_processing_resources.route("/upload/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def upload_pmn_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    try:
        token = get_token()
        # 1. Setup OneDrive Folder
        folder_id = ensure_nested_folder(token, "demo_pmn_file", f"ticket_{ticket_id}")

        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # 2. Save Temporarily
        filename = secure_filename(file.filename)
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"{uuid4().hex}_{filename}")
        file.save(temp_path)

        # 3. Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=filename,
        )
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        
        # 4. Create Parent Record
     

        # 5. Extract Rows (Assuming helper function 'extract_pmn_rows' exists)
        rows = extract_pmn_rows(temp_path) 
        print("pmn data",rows)

        single_ext_no = PmnFile.generate_next_external_no()

        pmn_record = PmnFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
            
            external_no = single_ext_no,
            deadline= rows[0].get("deadline"),
            remarks = rows[0].get("remarks")
        )
        db.session.add(pmn_record)
        db.session.flush()
        
        # Get starting sequence for external_no
        # Logic: PMN/YY-YY/NUM
        for index, row in enumerate(rows):
            # Generate the unique PMN Serial
             # Call the helper we made earlier
            
            # Map Product
            product = Product.query.filter_by(sku=row.get("sku")).first()

            item = PmnFileItem(
                file_id=pmn_record.id,
                
                name=row.get("name"),
                address=row.get("address"),
                state=row.get("state"),
                city=row.get("city"),
                phone_no=row.get("phone_no"),
                sku=row.get("sku"),
                sku_id=product.id if product else None,
                cogs=row.get("cogs", 0.0),
                qty=row.get("qty", 1)
            )
            db.session.add(item)
            # Flush frequently if using auto-generator to ensure 'last record' check works
            db.session.flush() 

        db.session.commit()
        os.remove(temp_path)


        
        recipients = ["banshi.makadiya@hairdramacompany.com","kusum.chauhan@hairdramacompany.com","nagji@hairdramacompany.com","sabina.shaikh@hairdramacompany.com"] # Add your target users here
        # recipients = ["modiutsav2003@gmail.com"]
        try:
            trigger_pmn_upload_mail(
                ticket_id=ticket_id,
                project_name=ticket.project_name,
                remarks=ticket.remarks, # Use extracted remarks from the file
                recipient_emails=recipients
            )
            print("✅ PMN Mail trigger initiated")
        except Exception as mail_err:
            # We log the error but don't fail the API response 
            # because the file was already successfully saved
            print(f"⚠️ Mail trigger failed: {str(mail_err)}")



        return APIResponse.respond({
            "message": "PMN File uploaded successfully",
            "file_id": pmn_record.id,
            "view_url": view_url,
            "rows_inserted": len(rows)
        }, 201)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)




@Pmn_file_processing_resources.route("/get/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def get_pmn_file_details(user_id, user_role, ticket_id):
    try:
        # Fetch the most recent PMN file for this ticket
        pmn_file = PmnFile.query.filter_by(ticket_id=ticket_id).order_by(PmnFile.id.desc()).first()

        if not pmn_file:
            return APIResponse.respond({"message": "No PMN records found for this ticket"}, 404)

        # Get all items linked to this file
        items = PmnFileItem.query.filter_by(file_id=pmn_file.id).all()

        response_data = {
            "file_info": {
                "id": pmn_file.id,
                "url": pmn_file.file_path,
                "filename": pmn_file.original_filename,
                "uploaded_at": pmn_file.uploaded_at.isoformat() if pmn_file.uploaded_at else None,
                "uploaded_by": pmn_file.user.name if pmn_file.user else "System",
                "remarks": pmn_file.remarks,
                "deadline": pmn_file.deadline,
                "external_no":pmn_file.external_no,
                "generated_excel_url":pmn_file.generated_excel_url,
                "generated_excel_filename":pmn_file.generated_excel_filename
            },
            "items": [
                {
                    "id": item.id,
                    
                    "customer_name": item.name,
                    "sku": item.sku,
                    "qty": item.qty,
                    "cogs": item.cogs,
                    "location": f"{item.city}, {item.state}" if item.city else "N/A",
                    "phone": item.phone_no
                } for item in items
            ]
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True,error=e)



@Pmn_file_processing_resources.route("/generate-excel/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def generate_pmn_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch Pmn record
        file = PmnFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)
        
        external_no = file.external_no

        ticket_id = file.ticket_id
        items = PmnFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found to export"}, 400)

        # 2. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "PMN Order Data"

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

        # 3. Process Rows
        for item in items:
            # --- Pincode Extraction Logic ---
            full_address = item.address or ""
            pincode = ""
            # Regex to find exactly 6 digits at the end of the address
            match = re.search(r"(\d{6})$", full_address.strip())
            if match:
                pincode = match.group(1)

            # Split address into two parts for Excel if needed
            addr_parts = full_address.splitlines()
            addr1 = addr_parts[0] if len(addr_parts) > 0 else full_address
            addr2 = " ".join(addr_parts[1:]) if len(addr_parts) > 1 else ""

            ws.append([
                external_no or "",           # External Order Number
                "Prepaid",                                 # Order Type
                "HAIR",                                    # Order Owner
                "INR",                                     # Order Currency
                "999999",                             # Customer Code
                "Promotional",                          # Site Location
                "", "", "",                                # Customer_TinNo, Discount Code, Discount Amt
                "",                                        # Address Type
                item.name or "",                              # Ship To Name
                addr1,                            # Ship Address 1
                addr2,                            # Ship Address 2
                "7299032443",                                # Ship Phone1
                "mitva.shah@hairdramacompany.com",                                        # Ship Email1
                "India",                                   # Ship Country
                item.state or "",                 # Ship State
                item.city or "",                  # Ship City
                pincode,                               # Ship Pincode
                "YES", "", "", "", "",                      # Bill related and empty fields
                "", "", "", "", "", "", "", "", "", "", "",
                 "","","","",""
                "Confirmed",                               # Status
                order_date,                                # Order Date
                item.sku,                                       # SKU
                "",                                        # Alternate SKU Code
                item.qty or 0,                             # Order Qty
                "01",                                      # UOM (hardcoded)
                item.cogs or "",                      # Unit Cost
                "", "",                                    # Tax Percent, Discount Amount
                 "",                            # MRP
                "", "", "", "",                            # MFG Date, lineLevelUdf3..5
                "Normal"                                   # Priority
            ])
            

        # 4. Save and Upload
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"pmn-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = ensure_nested_folder(token, "demo_pmn_file", f"ticket_{ticket_id}")
        
        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        
        # 5. Cleanup and DB Update
        os.remove(excel_path)
        file.generated_excel_url = excel_url
        file.generated_excel_filename = excel_name
        db.session.commit()

        return APIResponse.respond({
            "message": "PMN Excel generated successfully",
            "excel_url": excel_url
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)











