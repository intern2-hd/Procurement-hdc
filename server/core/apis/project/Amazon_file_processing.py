from core import db
import os
from uuid import uuid4
import requests
import random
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

from core.models.Project.Amazon_file import AmazonFBAFile, AmazonFBAFileItem


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import (
    extract_amazon_fba_rows,
    extract_amazon_pdf_fields,
    safe_filename,
)


from core.models.Project.Ticket import Ticket

from core.libs.helpers import get_ist_now
from core.libs.azure_blob import get_sas_url


Amazon_file_processing_resources = Blueprint(
    "Amazon_file_processing_resources", __name__
)

USER_ID = os.getenv("ONEDRIVE_USER_ID")


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Amazon_file_processing_resources.route(
    "/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_amazon_file(user_id, user_role, ticket_id):

    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()

        folder_id = f"amazon_fba_files/ticket_{ticket_id}/file_url"

        # 💾 Save temporarily
        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        if ext in ["jpg", "jpeg", "png", "webp"]:
            img = Image.open(temp_path).convert("RGB")
            pdf_name = f"{uuid4().hex}.pdf"
            pdf_path = os.path.join(temp_dir, pdf_name)
            img.save(pdf_path, "PDF", resolution=100.0)
            os.remove(temp_path)
            temp_path = pdf_path
            unique_name = pdf_name

        # ☁️ Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        data = extract_amazon_fba_rows(temp_path)

        os.remove(temp_path)

        # 🧾 Create Amazon file record
        file_record = AmazonFBAFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
        )

        db.session.add(file_record)
        db.session.commit()
        print("Extracted Amazon FBA data:", data)

        rows = data["rows"]

        file_record.total_skus = data["total_skus"]
        file_record.total_units = data["total_units"]
        file_record.fba_shipment_id = data.get("shipment_id")

        for row in rows:
            product = Product.query.filter_by(sku=row.get("sku")).first()

            item = AmazonFBAFileItem(
                file_id=file_record.id,
                external_order_number=row["external_order_number"],
                sku=row["sku"],
                product_description=row.get("product_description"),
                asin=row["asin"],
                fnsku=row["fnsku"],
                sku_id=product.id if product else None,
                shipped_qty=row["shipped_qty"],
                unit_cost=row["unit_cost"],
                cogs=product.cogs if product else "0.0",
            )

            db.session.add(item)

        db.session.commit()

        return APIResponse.respond(
            {
                "file_id": file_record.id,
                "file_url": get_sas_url(view_url),
                "download_url": get_sas_url(download_url),
                "rows_inserted": len(rows),
                "total_skus": file_record.total_skus,
                "total_units": file_record.total_units,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def serialize_amazon_file(file_record, ticket=None):
    if not ticket:
        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(file_record.ticket_id)

    items = AmazonFBAFileItem.query.filter_by(file_id=file_record.id).all()

    return {
        "file_id": file_record.id,
        "ticket_id": file_record.ticket_id,
        "ticket_status": ticket.status if ticket else None,
        "file_url": get_sas_url(file_record.file_path),
        "original_filename": file_record.original_filename,
        "fba_shipment_id": file_record.fba_shipment_id,
        "uploaded_pdf_filename": file_record.uploaded_pdf_filename,
        "uploaded_pdf_url": get_sas_url(file_record.uploaded_pdf_url),
        "generated_excel_filename": file_record.generated_excel_filename,
        "generated_excel_url": get_sas_url(file_record.generated_excel_url),
        "fba_box_pdf_filename": file_record.fba_box_pdf_filename,
        "fba_box_pdf_url": get_sas_url(file_record.fba_box_pdf_url),
        "fba_label_pdf_filename": file_record.fba_label_pdf_filename,
        "fba_label_pdf_url": get_sas_url(file_record.fba_label_pdf_url),
        "uploaded_at": file_record.uploaded_at.isoformat() if hasattr(file_record.uploaded_at, "isoformat") else str(file_record.uploaded_at) if file_record.uploaded_at else None,
        "uploaded_by": file_record.uploaded_by,
        "total_skus": file_record.total_skus,
        "total_units": file_record.total_units,
        "is_dispatch_approved": file_record.is_dispatch_approved,
        "approved_at": file_record.approved_at.isoformat() if hasattr(file_record.approved_at, "isoformat") else str(file_record.approved_at) if file_record.approved_at else None,
        "approval_remarks": file_record.approval_remarks,
        "is_courier_charge_available": file_record.is_courier_charge_available,
        "courier_charges": file_record.courier_charges,
        "security_otp": file_record.security_otp,
        "remaining_qty_remark": file_record.remaining_qty_remark,
        "ticket_deadline": (
            ticket.deadline_date.isoformat()
            if ticket and ticket.deadline_date
            else None
        ),
        "items": [
            {
                "id": i.id,
                "external_order_number": i.external_order_number,
                "sku": i.sku,
                "product_description": i.product_description,
                "fnsku": i.fnsku,
                "asin": i.asin,
                "sku_id": i.sku_id,
                "shipped_qty": i.shipped_qty,
                "cogs": i.cogs,
                "unit_cost": i.unit_cost,
                "net_amount": i.net_amount,
                "item_status": i.item_status,
                "barcode": i.barcode,
            }
            for i in items
        ],
    }


@Amazon_file_processing_resources.route(
    "/get/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_amazon_file(user_id, user_role, ticket_id):

    try:
        file_id = request.args.get("file_id")
        if file_id:
            file_record = AmazonFBAFile.query.filter_by(id=file_id, ticket_id=ticket_id).first()
        else:
            file_record = AmazonFBAFile.query.filter_by(ticket_id=ticket_id).first()

        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(ticket_id)

        if not file_record:
            return APIResponse.respond({"message": "No Amazon FBA file found"}, 404)

        return APIResponse.respond(serialize_amazon_file(file_record, ticket), 200)

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=False,
            error=e,
            message="Unable to fetch Amazon FBA file details",
        )


@Amazon_file_processing_resources.route(
    "/get-all/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_all_amazon_files(user_id, user_role, ticket_id):

    try:
        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(ticket_id)

        file_records = (
            AmazonFBAFile.query.filter_by(ticket_id=ticket_id)
            .order_by(AmazonFBAFile.id.asc())
            .all()
        )

        response_data = [
            serialize_amazon_file(f, ticket)
            for f in file_records
        ]

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=False,
            error=e,
            message="Unable to fetch all Amazon FBA files",
        )


@Amazon_file_processing_resources.route(
    "/delete/<int:file_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def delete_amazon_file(user_id, user_role, file_id):

    try:
        file_record = AmazonFBAFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "File not found"}, 404)

        if file_record.is_dispatch_approved:
            return APIResponse.respond(
                {"message": "Cannot delete an approved PO / shipment."}, 400
            )

        db.session.delete(file_record)
        db.session.commit()

        return APIResponse.respond(
            {"message": "Amazon FBA file/PO deleted successfully"}, 200
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=e, message="Failed to delete Amazon FBA file"
        )


@Amazon_file_processing_resources.route(
    "/upload-pdf/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_amazon_pdf(user_id, user_role, file_id):
    try:
        pdf_file = request.files.get("file")
        if not pdf_file:
            return APIResponse.respond({"message": "PDF file not provided"}, 400)

        if not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Only PDF file allowed"}, 400)

        # -------------------------------------------------
        # Fetch Amazon FBA File
        # -------------------------------------------------
        file_record = AmazonFBAFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket_id = file_record.ticket_id

        ticket = Ticket.query.filter_by(project_id=ticket_id).first()
        if not ticket:
            return APIResponse.respond(
                {"message": "Ticket not found for this file"}, 404
            )

        # -------------------------------------------------
        # TEMP SAVE PDF
        # -------------------------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_name = f"{uuid4().hex}.pdf"
        temp_path = os.path.join(temp_dir, temp_name)
        pdf_file.save(temp_path)

        extracted = extract_amazon_pdf_fields(temp_path)

        items = AmazonFBAFileItem.query.filter_by(file_id=file_id).all()

        for item in items:
            item.ship_address = extracted.get("address_raw")
            item.ship_pincode = extracted.get("ship_pincode")
            item.ship_state = extracted.get("ship_state")
            item.ship_city = ticket.shipped_to_city
            item.gst_no = extracted.get("gst_no")
            item.net_amount = extracted.get("net_amount")

        # -------------------------------------------------
        # Upload to OneDrive
        # -------------------------------------------------
        token = get_token()

        pdf_folder_id = f"amazon_fba_files/ticket_{ticket_id}/uploaded_pdf_url"

        safe_name = safe_filename(pdf_file.filename)

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=pdf_folder_id,
            file_path=temp_path,
            file_name=safe_name,
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        # cleanup temp file
        try:
            os.remove(temp_path)
        except:
            pass

        # -------------------------------------------------
        # UPDATE AmazonFBAFile (USING EXISTING FIELDS)
        # -------------------------------------------------
        file_record.uploaded_pdf_url = view_url
        file_record.uploaded_pdf_filename = pdf_file.filename
        file_record.uploaded_pdf_onedrive_id = uploaded_item_id

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Amazon delivery challan uploaded successfully",
                "file_id": file_id,
                "pdf": {
                    "view_url": get_sas_url(view_url),
                    "download_url": get_sas_url(download_url),
                    "filename": pdf_file.filename,
                    "onedrive_id": uploaded_item_id,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Amazon_file_processing_resources.route(
    "/generate-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_amazon_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch file
        file = AmazonFBAFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket_id = file.ticket_id

        # 2. Fetch items
        items = AmazonFBAFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found"}, 400)

        # 3. Excel creation
        wb = Workbook()
        ws = wb.active
        ws.title = "Amazon Orders"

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

        for i, col in enumerate(columns):
            print(i, col)

        order_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        def safe_address(address: str):
            if not address:
                return ""

            remove_texts = [
                "Amazon Seller Services Pvt. Ltd.",
                "Amazon Seller Services Private Limited",
                "AMAZON SELLER SERVICES PVT. LTD.",
            ]
            cleaned = address
            for text in remove_texts:
                cleaned = cleaned.replace(text, "")

            cleaned = re.sub(r"\n+", "\n", cleaned)
            cleaned = cleaned.strip()

            return cleaned

        # 4. Write rows
        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku = product.sku if product else item.sku

            ws.append(
                [
                    file.fba_shipment_id or "",  # External Order Number
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    "INR",  # Order Currency
                    "999999",  # Customer Code (HARDCODED)
                    "Offline Orders",  # Site Location
                    "",
                    "",
                    "",  # Tin, Discount
                    "",  # Address Type
                    "Amazon Seller Services Pvt. Ltd.",  # Ship To Name (HARDCODED)
                    safe_address(item.ship_address or ""),  # Ship Address 1
                    "",  # Ship Address 2
                    "9974406267",  # Phone
                    "manali@hairdramacompany.com",  # Email
                    "India",  # Country
                    item.ship_state or "",  # State
                    item.ship_city or "",  # City
                    item.ship_pincode or "",  # Pincode
                    "YES",
                    "",
                    "",
                    "",
                    "",  # Billing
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
                    "",
                    "",
                    "",
                    "",
                    "Confirmed",  # Status
                    order_date,  # Order Date
                    sku,  # SKU
                    "",  # Alternate SKU
                    item.shipped_qty or 0,  # Order Qty
                    "01",  # UOM
                    item.cogs or 0,  # Unit Cost (COGS)
                    "",
                    "",  # Tax / Discount
                    "",  # MRP
                    "",
                    "",
                    "",
                    "",  # UDFs
                    "Normal",  # Priority
                ]
            )

        # 5. Save locally
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        excel_name = f"amazon-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        # 6. Upload to OneDrive
        token = get_token()
        folder_id = f"amazon_fba_files/ticket_{ticket_id}/generated_excel_url"

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=excel_path,
            file_name=excel_name,
        )

        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        os.remove(excel_path)

        # 7. Save DB
        file.generated_excel_url = excel_url
        file.generated_excel_filename = excel_name
        file.generated_excel_onedrive_id = item_id

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Amazon Excel generated successfully",
                "excel_url": get_sas_url(excel_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=e, message="Failed to generate Amazon Excel"
        )


@Amazon_file_processing_resources.route(
    "/upload-fba-box-pdf/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_amazon_fba_box_pdf(user_id, user_role, file_id):

    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if file.content_type != "application/pdf":
        return APIResponse.respond({"message": "Only PDF files allowed"}, 400)

    amazon_file = AmazonFBAFile.query.get(file_id)
    if not amazon_file:
        return APIResponse.respond({"message": "Invalid file_id"}, 404)

    try:
        token = get_token()

        folder_id = f"amazon_fba_files/ticket_{amazon_file.ticket_id}/fba_box_pdf_url"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        unique_name = f"fba-box-{uuid4().hex}.pdf"
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        os.remove(temp_path)

        # Save to DB
        amazon_file.fba_box_pdf_url = view_url
        amazon_file.fba_box_pdf_filename = file.filename
        amazon_file.fba_box_pdf_onedrive_id = item_id

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "FBA Box PDF uploaded successfully",
                "pdf_url": get_sas_url(view_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=e, message="Failed to upload FBA Box PDF"
        )


@Amazon_file_processing_resources.route(
    "/upload-fba-label-pdf/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_amazon_fba_label_pdf(user_id, user_role, file_id):

    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if file.content_type != "application/pdf":
        return APIResponse.respond({"message": "Only PDF files allowed"}, 400)

    amazon_file = AmazonFBAFile.query.get(file_id)
    if not amazon_file:
        return APIResponse.respond({"message": "Invalid file_id"}, 404)

    try:
        token = get_token()

        folder_id = f"amazon_fba_files/ticket_{amazon_file.ticket_id}/fba_label_pdf_url"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        unique_name = f"fba-label-{uuid4().hex}.pdf"
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        os.remove(temp_path)

        # Save to DB
        amazon_file.fba_label_pdf_url = view_url
        amazon_file.fba_label_pdf_filename = file.filename
        amazon_file.fba_label_pdf_onedrive_id = item_id

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "FBA Label PDF uploaded successfully",
                "pdf_url": get_sas_url(view_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=True, error=e, message="Failed to upload FBA Label PDF"
        )


@Amazon_file_processing_resources.route("/amazon-remaining-qty-remark/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_amazon_remaining_qty_remark(user_id, user_role, file_id):
    """Save a remark explaining why some PO quantity was not packed before dispatch."""
    try:
        data = request.get_json()
        remark = (data.get("remark") or "").strip()
        if not remark:
            return APIResponse.respond({"message": "Remark is required"}, 400)
        file = AmazonFBAFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)
        file.remaining_qty_remark = remark
        db.session.commit()
        return APIResponse.respond({"message": "Remark saved", "remaining_qty_remark": remark}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Amazon_file_processing_resources.route("/approve-dispatch/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_amazon_dispatch(user_id, user_role, file_id):
    try:
        file = AmazonFBAFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)

        ticket = file.ticket
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        data = request.json or {}
        
        # 1. Handle Courier Charges
        is_courier = data.get("is_courier_charge_available", False)
        courier_charges = data.get("courier_charges")

        if is_courier and courier_charges is not None:
            file.is_courier_charge_available = True
            file.courier_charges = float(courier_charges)
            file.courier_charges_added_by = user_id
            file.courier_charges_added_at = get_ist_now()
        else:
            file.is_courier_charge_available = False
            file.courier_charges = None

        # 2. Generate Security OTP
        otp = str(random.randint(100000, 999999))
        file.security_otp = otp
        file.otp_generated_at = get_ist_now()

        # 3. Mark Dispatch Approved
        file.is_dispatch_approved = True
        file.approved_at = get_ist_now()
        file.approved_by = user_id
        file.approval_remarks = data.get("remarks", "")

        # 4. Activity Log
        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"
        ticket.add_log(
            f"Dispatch Approved. OTP generated for Security Gate. Courier charges {'added: Rs.' + str(courier_charges) if is_courier else 'Not Available'}.",
            updater_email,
        )

        db.session.commit()
        return APIResponse.respond({
            "message": "Dispatch approved & OTP Generated",
            "security_otp": otp
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Amazon_file_processing_resources.route("/ready-for-security", methods=["GET"])
@check_jwt
@role_required([1, 7, 12])
def get_ready_for_security(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket

        files = AmazonFBAFile.query.join(Ticket).filter(
            AmazonFBAFile.generated_excel_url.isnot(None),
            db.or_(Ticket.is_dispatched == False, Ticket.is_dispatched == None),
            Ticket.status.notin_(["Completed", "Cancelled", "completed", "cancelled"])
        ).order_by(AmazonFBAFile.id.asc()).all()

        response = []
        from core.models.Project.Ticket_carton import TicketCarton
        
        for file in files:
            ticket = file.ticket
            total_qty = file.items.with_entities(db.func.sum(AmazonFBAFileItem.shipped_qty)).scalar() or 0
            
            cartons = TicketCarton.query.filter_by(ticket_id=ticket.project_id).all()
            total_cartons_count = len(cartons)
            unscanned_cartons_count = sum(1 for c in cartons if not c.is_scanned)
            
            response.append({
                "file_id": file.id,
                "ticket_id": ticket.project_id,
                "project_name": ticket.project_name,
                "channel": "amazon",
                "po_number": file.fba_shipment_id or file.original_filename,
                "total_items": file.total_skus,
                "total_qty": total_qty,
                "approved_at": file.approved_at.isoformat() if file.approved_at else None,
                "otp_generated_at": file.otp_generated_at.isoformat() if file.otp_generated_at else None,
                "total_cartons_count": total_cartons_count,
                "unscanned_cartons_count": unscanned_cartons_count,
            })
        return APIResponse.respond({"data": response}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Amazon_file_processing_resources.route("/verify-otp/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def verify_security_otp(user_id, user_role, file_id):
    try:
        from core.models.Project.Ticket_carton import TicketCarton
        
        file = AmazonFBAFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)

        ticket = file.ticket
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        data = request.json or {}
        otp = data.get("otp")

        if not otp:
            return APIResponse.respond({"message": "OTP is required"}, 400)
            
        if file.security_otp != otp:
            return APIResponse.respond({"message": "Invalid OTP"}, 400)

        # Ensure all cartons are scanned
        unscanned_cartons = TicketCarton.query.filter_by(ticket_id=ticket.project_id, is_scanned=False).count()
        if unscanned_cartons > 0:
            return APIResponse.respond({
                "message": f"Cannot dispatch: {unscanned_cartons} cartons are not scanned yet."
            }, 400)

        # Clear OTP and mark complete
        file.security_otp = None
        ticket.is_dispatched = True
        ticket.status = "Completed"
        ticket.updated_by = user_id
        ticket.completion_date = get_ist_now()

        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"
        ticket.add_log(
            "Security Gate OTP verified. Ticket dispatched & completed.",
            updater_email
        )

        db.session.commit()
        return APIResponse.respond({"message": "OTP Verified and Ticket Dispatched"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
