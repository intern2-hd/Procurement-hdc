from core.models.Project.Pmn_file import PmnFile, PmnFileItem
from flask import Response
from uuid import uuid4
import os
import logging

import pandas as pd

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
from sqlalchemy import text


from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from io import BytesIO

from core.libs.helpers import (
    extract_pmn_rows,
    send_pmn_upload_notification_mail,
    send_approval_mail_async,
    trigger_pmn_upload_mail,
)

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

from core.models.Project.Ticket import Ticket, TicketAttachment
from core.models.Project.Ticket_sku import TicketSku

from core.libs import helpers
from core.libs.azure_blob import get_sas_url


Pmn_file_processing_resources = Blueprint("Pmn_file_processing_resources", __name__)


def validate_product_data(product: Product, is_pmn=False):
    missing = []

    # PMN Checks (COGS)
    if is_pmn:
        if product.cogs is None or product.cogs <= 0:
            missing.append("COGS value is missing or zero")

    return missing


@Pmn_file_processing_resources.route("/upload/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_pmn_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    temp_path = None
    try:
        # 1. Ticket Validation
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # 2. Setup OneDrive & Save File
        token = get_token()
        folder_id = ensure_nested_folder(token, "demo_pmn_file", f"ticket_{ticket_id}")
        filename = secure_filename(file.filename)
        temp_path = os.path.join(os.getcwd(), "upload", f"{uuid4().hex}_{filename}")
        file.save(temp_path)

        # 3. Extract Excel Rows
        rows = extract_pmn_rows(temp_path)
        if not rows:
            return APIResponse.respond({"message": "No data found in Excel"}, 400)

        # 4. Validation Pre-Check
        # We check everything BEFORE creating any records
        invalid_skus = []

        is_pmn = ticket.ticket_type == "PMN"

        processed_products = []  # Store found products to avoid re-querying

        for row in rows:
            sku_str = str(row.get("sku")).strip()
            product = Product.query.filter(Product.sku.ilike(sku_str)).first()

            if not product:
                invalid_skus.append(
                    {"sku": sku_str, "reasons": ["Product not found in database"]}
                )
                continue

            # Run the combined validation
            errors = validate_product_data(product, is_pmn=is_pmn)
            if errors:
                invalid_skus.append({"sku": sku_str, "reasons": errors})
            else:
                processed_products.append((row, product))

        # If there are any validation errors, stop here and inform the user
        if invalid_skus:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return APIResponse.respond(
                {
                    "message": "Some SKUs failed validation",
                    "invalid_skus": invalid_skus,
                },
                400,
            )
        print("invalid skus", invalid_skus)

        # 5. Upload to OneDrive (Only if validation passed)
        item_id = upload_file_by_id(token, folder_id, temp_path, filename)
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # 6. Prepare for Smart Merge
        current_ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        sku_map = {ts.sku_id: ts for ts in current_ticket_skus}

        # 7. Create PMN Parent Record
        pmn_record = PmnFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
            external_no=PmnFile.generate_next_external_no(),
            deadline=rows[0].get("deadline"),
            remarks=rows[0].get("remarks"),
        )
        db.session.add(pmn_record)
        db.session.flush()

        # 8. Process validated products
        for row, product in processed_products:
            qty = row.get("qty", 1)

            # --- A. Create PMN File Item ---
            pmn_item = PmnFileItem(
                file_id=pmn_record.id,
                name=row.get("name"),
                address=row.get("address"),
                state=row.get("state"),
                city=row.get("city"),
                pincode=row.get("pincode"),
                phone_no=row.get("phone_no"),
                sku=product.sku,
                sku_id=product.id,
                cogs=product.cogs,
                qty=qty,
            )
            db.session.add(pmn_item)

            # --- B. Smart Merge ---
            if product.id in sku_map:
                sku_map[product.id].qty += qty
            else:
                new_ticket_sku = TicketSku(
                    ticket_id=ticket_id,
                    sku_id=product.id,
                    qty=qty,
                    uom=product.unit_of_measure or "Pcs",
                )
                db.session.add(new_ticket_sku)
                sku_map[product.id] = new_ticket_sku

        # 9. Update Ticket Audit Fields
        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now()

        db.session.commit()
        if os.path.exists(temp_path):
            os.remove(temp_path)

        # 10. Trigger Mail
        try:
            trigger_pmn_upload_mail(
                ticket_id=ticket_id,
                project_name=ticket.project_name,
                remarks=ticket.remarks,
                recipient_emails=[
                    "banshi.makadiya@hairdramacompany.com",
                    "sabina.shaikh@hairdramacompany.com",
                    "kusum.chauhan@hairdramacompany.com",
                    "nagji@hairdramacompany.com",
                ],
            )
        except Exception as mail_err:
            print(f"Mail failed: {mail_err}")

        return APIResponse.respond(
            {
                "message": "PMN uploaded and Ticket SKUs merged successfully",
                "file_id": pmn_record.id,
                "view_url": get_sas_url(view_url),
                "rows_processed": len(rows),
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


@Pmn_file_processing_resources.route("/get/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_pmn_file_details(user_id, user_role, ticket_id):
    try:
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        pmn_file = (
            PmnFile.query.filter_by(ticket_id=ticket_id)
            .order_by(PmnFile.id.desc())
            .first()
        )
        attachments = TicketAttachment.query.filter_by(ticket_id=ticket_id).all()

        response_data = {
            "file_info": {
                "id": pmn_file.id if pmn_file else None,  # Added ID for frontend use
                "external_no": pmn_file.external_no if pmn_file else "Not Generated",
                "generated_excel_url": get_sas_url(
                    pmn_file.generated_excel_url if pmn_file else None
                ),
                "generated_excel_filename": (
                    pmn_file.generated_excel_filename if pmn_file else None
                ),
                "is_approved": (
                    pmn_file.is_approved if pmn_file else False
                ),  # Added Approval Flag
                "approved_at": (
                    pmn_file.approved_at.isoformat()
                    if pmn_file and pmn_file.approved_at
                    else None
                ),
                "approved_by": pmn_file.approved_by if pmn_file else None,
            },
            "attachments": [
                {
                    "id": att.id,
                    "file_url": get_sas_url(att.file_url),
                    "file_name": att.file_name,
                    "attachment_type": att.file_type,
                    "uploaded_at": (
                        att.uploaded_at.isoformat() if att.uploaded_at else None
                    ),
                }
                for att in attachments
            ],
            "customer_info": {
                "name": ticket.customer_name,
                "phone": ticket.customer_phone,
                "pincode": ticket.customer_pincode,
                "address": ticket.customer_address,
                "city": ticket.shipped_to_city,
                "state_id": ticket.shipped_to_state_id,
            },
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        print(f"Error in get_pmn_file_details: {e}")
        return HDCoError.server_error(rollback_db=True, error=e)


@Pmn_file_processing_resources.route(
    "/generate-excel/<int:ticket_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_pmn_excel(user_id, user_role, ticket_id):
    try:
        # 1. Fetch Pmn record
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        pmn_file = (
            PmnFile.query.filter_by(ticket_id=ticket.project_id)
            .order_by(PmnFile.id.desc())
            .first()
        )

        if not pmn_file:
            return APIResponse.respond(
                {"message": "PMN Record not found. Please approve the report first."},
                400,
            )

        if not pmn_file.is_approved:
            return APIResponse.respond(
                {"message": "This report has not been approved yet."}, 403
            )

        ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        if not ticket_skus:
            return APIResponse.respond(
                {"message": "No SKUs found for this ticket"}, 400
            )

        # 2. Create the PmnFile record "On the Fly" to get an External No
        # This acts as our 'Header' for the Excel generation

        # 2. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "PMN Order Data"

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

        # 3. Process Rows
        full_addr = ticket.customer_address or ""
        addr1 = full_addr[:45]
        addr2 = full_addr[45:90]

        # State & Product logic
        state_name = (
            ticket.shipped_to_state.state_name if ticket.shipped_to_state else ""
        )

        for ts in ticket_skus:
            # ts.sku is the relationship to the Product model
            product = ts.sku

            # Determine row-specific address details
            item_city = ticket.shipped_to_city or ""
            item_state_name = state_name or ""
            item_pincode = ticket.customer_pincode or ""

            pmn_item = PmnFileItem.query.filter_by(
                file_id=pmn_file.id, sku_id=ts.sku_id
            ).first()
            if pmn_item:
                if pmn_item.city:
                    item_city = pmn_item.city
                if pmn_item.state:
                    item_state_name = pmn_item.state
                if pmn_item.pincode:
                    item_pincode = pmn_item.pincode

            ws.append(
                [
                    pmn_file.external_no or "",  # External Order Number
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    "INR",  # Order Currency
                    "999999",  # Customer Code
                    "Promotional",  # Site Location
                    "",
                    "",
                    "",  # Customer_TinNo, Discount Code, Discount Amt
                    "",  # Address Type
                    ticket.customer_name or "",  # Ship To Name
                    addr1,  # Ship Address 1
                    addr2,  # Ship Address 2
                    ticket.customer_phone or "7299032443",  # Ship Phone1
                    "mitva.shah@hairdramacompany.com",  # Ship Email1
                    "India",  # Ship Country
                    item_state_name,  # Ship State
                    item_city,  # Ship City
                    item_pincode,  # Ship Pincode
                    "YES",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    item_state_name,
                    item_city,
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Confirmed",
                    order_date,  # Order Date
                    product.sku if product else "N/A",  # SKU
                    "",  # Alternate SKU Code
                    ts.qty or 0,  # Order Qty
                    "01",  # UOM (hardcoded)
                    product.cogs if product else 0,  # Unit Cost
                    "",
                    "",  # Tax Percent, Discount Amount
                    "",  # MRP
                    "",
                    "",
                    "",
                    "",  # MFG Date, lineLevelUdf3..5
                    "Normal",  # Priority
                ]
            )

        # 4. Save and Upload
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        # Unique filename using existing PmnFile ID
        excel_name = f"PMN_T{ticket.project_id}_F{pmn_file.id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        folder_id = ensure_nested_folder(token, "demo_pmn_file", f"ticket_{ticket_id}")

        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # 6. Cleanup and Update the EXISTING pmn_file record
        os.remove(excel_path)
        pmn_file.generated_excel_url = excel_url
        pmn_file.generated_excel_filename = excel_name
        pmn_file.file_path = f"onedrive://{item_id}"  # Update placeholder to real path

        # 6.5. Update sub-tickets mapped via parent_id to Completed (excluding Production)
        db.session.query(Ticket).filter(
            Ticket.parent_id == ticket.project_id,
            (Ticket.assigned_department != "Production")
            | (Ticket.assigned_department.is_(None)),
        ).update(
            {"status": "Completed", "state": "completed"}, synchronize_session=False
        )

        db.session.commit()

        # 7. Mail Notification
        try:
            trigger_pmn_upload_mail(
                ticket_id=ticket_id,
                project_name=ticket.project_name,
                remarks=ticket.remarks,
                recipient_emails=[
                    "banshi.makadiya@hairdramacompany.com",
                    "sabina.shaikh@hairdramacompany.com",
                    "kusum.chauhan@hairdramacompany.com",
                    "nagji@hairdramacompany.com",
                ],
            )
        except Exception as mail_err:
            print(f"Mail failed: {mail_err}")

        return APIResponse.respond(
            {
                "message": "PMN Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
                "external_no": pmn_file.external_no,
            },
            200,
        )

    except Exception as e:
        print(f"Error in generate_pmn_excel: {e}")
        return HDCoError.server_error(rollback_db=True, error=e)


@Pmn_file_processing_resources.route(
    "/generate-customization-excel/<int:ticket_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_customization_excel(user_id, user_role, ticket_id):
    try:
        # 1. Fetch Ticket Data
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        channel = (ticket.channel or "").strip()
        print("channeltype ", channel)

        is_offline_order = channel == "Offline-Order"
        is_promotional = channel == "Promotional"

        # Approval Gate: Check if ticket has been approved before allowing Excel generation
        existing_pmn = (
            PmnFile.query.filter_by(ticket_id=ticket_id)
            .order_by(PmnFile.id.desc())
            .first()
        )
        if not existing_pmn or not existing_pmn.is_approved:
            return APIResponse.respond(
                {
                    "message": "This ticket has not been approved yet. Please get approval before generating Excel."
                },
                403,
            )

        # Fetch SKUs associated via TicketSku
        ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
        if not ticket_skus:
            return APIResponse.respond(
                {"message": "No SKUs found for this customization request"}, 400
            )

        # 2. Update the existing PmnFile record instead of creating a duplicate
        new_file_record = existing_pmn
        new_file_record.file_path = "GENERATED_FROM_CUSTOMIZATION"
        new_file_record.original_filename = (
            f"Customization_{ticket.project_id}_Export.xlsx"
        )
        new_file_record.external_no = (
            PmnFile.generateCustom_next_external_no()
            if is_offline_order
            else (existing_pmn.external_no or PmnFile.generate_next_external_no())
        )

        # 3. Excel Setup
        wb = Workbook()
        ws = wb.active
        ws.title = "Customization Order Data"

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
        ws.append([])  # Top empty row
        ws.append(columns)

        order_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # Address logic (Splitting for Excel cells)
        full_addr = ticket.customer_address or ""
        addr1 = full_addr[:45]
        addr2 = full_addr[45:90]
        state_name = (
            ticket.shipped_to_state.state_name if ticket.shipped_to_state else ""
        )

        # 4. Process Rows
        for ts in ticket_skus:
            product = ts.sku

            if product:
                if is_promotional:
                    price = product.cogs or 0
                elif is_offline_order:
                    price = product.mrp or 0
                else:
                    price = product.mrp or 0
            else:
                price = 0

            ws.append(
                [
                    new_file_record.external_no or "",
                    "Prepaid",
                    "HAIR",
                    "INR",
                    "999999",
                    (
                        "Promotional" if is_promotional else "Offline Orders"
                    ),  # Site Location identified as Custom
                    "",
                    "",
                    "",
                    "",
                    ticket.customer_name or "",
                    addr1,
                    addr2,
                    ticket.customer_phone or "7299032443",
                    "mitva.shah@hairdramacompany.com",  # Specific warehouse email
                    "India",
                    state_name or "",
                    ticket.shipped_to_city or "",
                    ticket.customer_pincode or "",
                    "YES",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    state_name or "",
                    ticket.shipped_to_city or "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Confirmed",
                    order_date,
                    product.sku if product else "N/A",
                    "",
                    ts.qty or 0,
                    "01",
                    price,
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Normal",  # Customization set to High Priority
                ]
            )

        # 5. Save and Upload to OneDrive
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"CUSTOM_T{ticket.project_id}_{new_file_record.id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        token = get_token()
        # Stored in a customization specific folder
        folder_id = ensure_nested_folder(
            token, "customization_orders", f"ticket_{ticket_id}"
        )

        item_id = upload_file_by_id(token, folder_id, excel_path, excel_name)
        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # 6. Cleanup and Update DB
        os.remove(excel_path)
        new_file_record.generated_excel_url = excel_url
        new_file_record.generated_excel_filename = excel_name

        # 6.5. Update all sub-tickets of this ticket to Completed
        print(f"[DEBUG] Updating sub-tickets where parent_id = {ticket.project_id}")
        updated_count = (
            db.session.query(Ticket)
            .filter(Ticket.parent_id == ticket.project_id)
            .update(
                {"status": "Completed", "state": "completed"}, synchronize_session=False
            )
        )
        print(f"[DEBUG] Sub-tickets updated: {updated_count}")

        db.session.commit()

        # 7. Trigger Customization Specific Email

        return APIResponse.respond(
            {
                "message": "Customization Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
                "external_no": new_file_record.external_no,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Pmn_file_processing_resources.route(
    "/get-customization/<int:ticket_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_customization_details(user_id, user_role, ticket_id):
    try:
        # 1. Fetch the Ticket to ensure it exists
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # 2. Fetch the most recent Excel generation record
        # (This provides the external_no and download link)
        pmn_file = (
            PmnFile.query.filter_by(ticket_id=ticket_id)
            .order_by(PmnFile.id.desc())
            .first()
        )

        # 3. Fetch all Attachments (Images & Voice) for this ticket
        attachments = TicketAttachment.query.filter_by(ticket_id=ticket_id).all()

        # 4. Prepare Response
        response_data = {
            "file_info": {
                "id": pmn_file.id if pmn_file else None,
                "external_no": pmn_file.external_no if pmn_file else "Not Generated",
                "generated_excel_url": get_sas_url(
                    pmn_file.generated_excel_url if pmn_file else None
                ),
                "generated_excel_filename": (
                    pmn_file.generated_excel_filename if pmn_file else None
                ),
                "is_approved": pmn_file.is_approved if pmn_file else False,
                "approved_at": (
                    pmn_file.approved_at.isoformat()
                    if pmn_file and pmn_file.approved_at
                    else None
                ),
                "approved_by": pmn_file.approved_by if pmn_file else None,
            },
            # Map attachments to the format your CustomizationSection.tsx expects
            "attachments": [
                {
                    "id": att.id,
                    "file_url": get_sas_url(att.file_url),
                    "file_name": att.file_name,
                    "attachment_type": att.file_type,  # 'image' or 'voice_message'
                    "uploaded_at": (
                        att.uploaded_at.isoformat() if att.uploaded_at else None
                    ),
                }
                for att in attachments
            ],
            # Optional: Add customer info for context in the frontend
            "customer_info": {
                "name": ticket.customer_name,
                "phone": ticket.customer_phone,
                "city": ticket.shipped_to_city,
            },
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Pmn_file_processing_resources.route("/bulk-update-cogs", methods=["POST"])
@check_jwt
@role_required([1, 7])
def bulk_update_cogs(user_id, user_role):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    filename = secure_filename(file.filename)
    temp_path = os.path.join(
        os.getcwd(), "upload", f"cogs_update_{uuid4().hex}_{filename}"
    )
    file.save(temp_path)

    try:
        # 1. Read only the columns we need to save memory
        df = pd.read_excel(temp_path, usecols=["Sku Code", "Base Cost"])
        df.columns = ["sku", "cogs"]  # Rename for easier SQL handling
        df["sku"] = df["sku"].astype(str).str.strip()

        # 2. Upload the entire dataframe to a temporary staging table
        # This is extremely fast
        df.to_sql("temp_cogs_staging", db.engine, if_exists="replace", index=False)

        # 3. Perform a Bulk Update join
        # This updates all 2800 rows in one single database operation
        query = text(
            """
            UPDATE products p
            SET cogs = CAST(s.cogs AS NUMERIC),
                updated_by = :user_id

            FROM temp_cogs_staging s
            WHERE p.sku = s.sku;
        """
        )

        result = db.session.execute(query, {"user_id": user_id})

        # 4. Find which SKUs were missed (optional but helpful)
        missed_query = text(
            """
            SELECT s.sku FROM temp_cogs_staging s
            LEFT JOIN products p ON s.sku = p.sku
            WHERE p.sku IS NULL;
        """
        )
        missed_skus = [row[0] for row in db.session.execute(missed_query)]

        db.session.commit()

        # Cleanup staging table
        db.session.execute(text("DROP TABLE IF EXISTS temp_cogs_staging;"))
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Bulk update completed successfully",
                "updated_records": result.rowcount,
                "skipped_skus": missed_skus,
                "total_processed": len(df),
            },
            200,
        )

    except Exception as e:

        return HDCoError.server_error(rollback_db=True, error=e)
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)


@Pmn_file_processing_resources.route(
    "/approve-by-ticket/<int:ticket_id>", methods=["POST"]
)
@check_jwt
def approve_pmn_by_ticket(user_id, user_role, ticket_id):
    try:
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # Check Authorization
        if user_id == 225:
            return APIResponse.respond(
                {"message": "You are not authorized to approve tickets."}, 403
            )

        if not (user_role in [1, 2] or ticket.created_by == user_id):
            return APIResponse.respond({"message": "Unauthorized"}, 403)

        # 1. Generate the next External Number
        # We generate it once here to ensure consistency if multiple records are updated
        new_external_no = PmnFile.generate_next_external_no()

        existing_pmns = PmnFile.query.filter_by(ticket_id=ticket_id).all()

        if not existing_pmns:
            # Case: No record exists, create a new approved draft
            pmn_file = PmnFile(
                ticket_id=ticket_id,
                uploaded_by=user_id,
                file_path="draft",
                is_approved=True,
                approved_by=user_id,
                approved_at=helpers.get_ist_now(),
                external_no=new_external_no,  # Assign generated number
            )
            db.session.add(pmn_file)
        else:
            # Case: Records exist, approve them and assign the external_no
            # Note: Using a loop instead of .update() here because .update()
            # with synchronize_session=False won't trigger SQLAlchemy events
            # if you add them later, and it's cleaner for assigning the same number.
            for pmn in existing_pmns:
                pmn.is_approved = True
                pmn.approved_by = user_id
                pmn.approved_at = helpers.get_ist_now()
                # Only assign a number if it doesn't have one already
                if not pmn.external_no:
                    pmn.external_no = new_external_no

        db.session.commit()

        # Fetch the record for response
        latest_file = (
            PmnFile.query.filter_by(ticket_id=ticket_id)
            .order_by(PmnFile.id.desc())
            .first()
        )

        return APIResponse.respond(
            {
                "message": "Approved successfully",
                "file_info": {
                    "id": latest_file.id,
                    "is_approved": True,
                    "external_no": latest_file.external_no,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
