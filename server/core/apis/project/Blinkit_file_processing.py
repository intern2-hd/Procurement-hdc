from core import db
import os
import json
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

from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem
from core.models.Project.Ticket_sku import TicketSku
from core.apis.project.Ticket import validate_product_requirements
from core.libs.azure_blob import get_sas_url


from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
import re


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs import helpers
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
)
from core.models.Project.States import State
from core.models.Project.Blinkit_Vinculum import VinculumInvoice, VinculumInvoiceData
from core.models.Project.Eway_bill import EWayBill, EWayBillData
from core.models.Project.Ticket import Ticket

from difflib import SequenceMatcher


Blinkit_file_processing_resources = Blueprint(
    "Blinkit_file_processing_resources", __name__
)

USER_ID = os.getenv("ONEDRIVEUSERID")


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Blinkit_file_processing_resources.route(
    "/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_blinkit_file(user_id, user_role, ticket_id):

    file = request.files.get("file")

    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    temp_path = None

    try:

        token = get_token()

        # ---------------------------------------------------
        # Create OneDrive Folder
        # ---------------------------------------------------
        folder_id = f"blinkit_files/ticket_{ticket_id}/file_path"

        # ---------------------------------------------------
        # Prepare File Names
        # ---------------------------------------------------
        original_filename = file.filename

        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else ""
        )

        clean_base_name = original_filename.rsplit(".", 1)[0].replace(" ", "_")

        unique_name = f"{clean_base_name}_{uuid4().hex[:6]}.{ext}"

        # ---------------------------------------------------
        # Save Temporary File
        # ---------------------------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")

        os.makedirs(temp_dir, exist_ok=True)

        temp_path = os.path.join(temp_dir, unique_name)

        file.save(temp_path)

        print("TEMP PATH:", temp_path)
        print("FILE EXISTS:", os.path.exists(temp_path))
        print("FILE SIZE:", os.path.getsize(temp_path))

        # ---------------------------------------------------
        # Convert Image → PDF
        # ---------------------------------------------------
        if ext in ["jpg", "jpeg", "png", "webp"]:

            try:

                img = Image.open(temp_path).convert("RGB")

                pdf_name = f"{uuid4().hex}.pdf"

                pdf_path = os.path.join(temp_dir, pdf_name)

                img.save(pdf_path, "PDF", resolution=100.0)

                # remove old image
                os.remove(temp_path)

                temp_path = pdf_path
                unique_name = pdf_name

            except Exception as e:
                return APIResponse.respond(
                    {"message": "Invalid image file", "error": str(e)}, 400
                )

        # ---------------------------------------------------
        # Extract Excel Rows LOCALLY & Validate SKU Mapping
        # ---------------------------------------------------
        rows = []
        row_product_map = {}

        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            if temp_path and os.path.exists(temp_path):
                os.remove(temp_path)
            return APIResponse.respond({"message": f"Ticket {ticket_id} not found"}, 404)

        if ext in ["xlsx", "xls"]:

            rows = extract_blinkit_rows(temp_path)

            print("ROWS EXTRACTED:", len(rows))

            if not rows:
                if temp_path and os.path.exists(temp_path):
                    os.remove(temp_path)
                return APIResponse.respond(
                    {"message": "No valid rows found in the uploaded Excel file"}, 400
                )

            # 1. Collect unique barcodes and item codes
            barcodes = list(
                {
                    str(r.get("barcode")).replace(".0", "").strip()
                    for r in rows
                    if r.get("barcode")
                    and str(r.get("barcode")).replace(".0", "").strip()
                    not in ["", "None", "nan"]
                }
            )
            item_codes = list(
                {
                    str(r.get("item_code")).replace(".0", "").strip()
                    for r in rows
                    if r.get("item_code")
                    and str(r.get("item_code")).replace(".0", "").strip()
                    not in ["", "None", "nan"]
                }
            )

            if not barcodes and not item_codes:
                if temp_path and os.path.exists(temp_path):
                    os.remove(temp_path)
                return APIResponse.respond(
                    {"message": "No barcodes or item codes found in the uploaded Excel file"},
                    400,
                )

            # 2. Query products by barcode and by blinkit_item_code
            products_by_barcode = {}
            if barcodes:
                found_by_barcode = Product.query.filter(
                    Product.barcode.in_(barcodes)
                ).all()
                for p in found_by_barcode:
                    if p.barcode:
                        b_key = str(p.barcode).replace(".0", "").strip()
                        products_by_barcode[b_key] = p

            products_by_item_code = {}
            if item_codes:
                found_by_item_code = Product.query.filter(
                    Product.blinkit_item_code.in_(item_codes)
                ).all()
                for p in found_by_item_code:
                    if p.blinkit_item_code:
                        i_key = str(p.blinkit_item_code).replace(".0", "").strip()
                        products_by_item_code[i_key] = p

            # 3. Map rows by barcode match (with fallback to blinkit_item_code)
            #    and validate required fields (barcode, blinkit_item_code, category)
            invalid_skus_dict = {}

            for idx, row in enumerate(rows):
                raw_b = row.get("barcode")
                raw_i = row.get("item_code")
                b_code = (
                    str(raw_b).replace(".0", "").strip()
                    if raw_b and str(raw_b).replace(".0", "").strip() not in ["", "None", "nan"]
                    else None
                )
                i_code = (
                    str(raw_i).replace(".0", "").strip()
                    if raw_i and str(raw_i).replace(".0", "").strip() not in ["", "None", "nan"]
                    else None
                )

                # Primary mapping: by barcode match!
                product = None
                if b_code:
                    product = products_by_barcode.get(b_code)
                # Fallback mapping: by blinkit_item_code if barcode not matched
                if not product and i_code:
                    product = products_by_item_code.get(i_code)

                if not product:
                    key = f"unmapped_{b_code}_{i_code}"
                    if key not in invalid_skus_dict:
                        label_parts = []
                        if b_code:
                            label_parts.append(f"Barcode: {b_code}")
                        if i_code:
                            label_parts.append(f"Item Code: {i_code}")
                        if row.get("product_description"):
                            label_parts.append(f"({row.get('product_description')})")
                        label = " - ".join(label_parts) if label_parts else "Unknown Item"
                        invalid_skus_dict[key] = {
                            "sku": label,
                            "reasons": [
                                "Product not found in product table with this barcode or item code"
                            ],
                        }
                else:
                    row_product_map[idx] = product
                    # Validate Blinkit required fields: barcode, blinkit_item_code, category
                    missing_fields = validate_product_requirements(
                        product, is_blinkit=True
                    )
                    if missing_fields:
                        key = f"prod_{product.id}"
                        if key not in invalid_skus_dict:
                            sku_label = product.sku or product.name or f"SKU {product.id}"
                            invalid_skus_dict[key] = {
                                "sku": sku_label,
                                "reasons": [
                                    f"Missing required data: {', '.join(missing_fields)}"
                                ],
                            }

            if invalid_skus_dict:
                if temp_path and os.path.exists(temp_path):
                    os.remove(temp_path)
                return APIResponse.respond(
                    {
                        "message": "Some SKUs failed validation for Blinkit channel",
                        "invalid_skus": list(invalid_skus_dict.values()),
                    },
                    400,
                )

        # ---------------------------------------------------
        # Upload To OneDrive
        # ---------------------------------------------------
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        public_link_data = get_public_link(token, item_id)

        view_url = public_link_data["link"]["webUrl"].split("?")[0]

        download_url = view_url + "?download=1"

        # ---------------------------------------------------
        # Clean up existing BlinkitFile if any for this ticket
        # ---------------------------------------------------
        existing_file = BlinkitFile.query.filter_by(ticket_id=ticket_id).first()
        if existing_file:
            db.session.delete(existing_file)
            db.session.flush()

        # ---------------------------------------------------
        # Save File Record
        # ---------------------------------------------------
        file_record = BlinkitFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=original_filename,
            uploaded_by=user_id,
        )

        db.session.add(file_record)

        db.session.commit()

        # ---------------------------------------------------
        # Save Excel Rows (BULK OPTIMIZED)
        # ---------------------------------------------------
        items_to_add = []
        for idx, row in enumerate(rows):
            prod = row_product_map.get(idx)
            item = BlinkitFileItem(
                file_id=file_record.id,
                item_code=row.get("item_code") or (prod.blinkit_item_code if prod else ""),
                sku_id=prod.id if prod else None,
                qty=row.get("qty"),
                mrp=row.get("mrp"),
                barcode=row.get("barcode") or (prod.barcode if prod else None),
                product_description=row.get("product_description"),
                unit_cost=row.get("unit_cost"),
            )
            items_to_add.append(item)

        if items_to_add:
            db.session.bulk_save_objects(items_to_add)

        # ---------------------------------------------------
        # Add SKUs to Ticket (TicketSku) without Duplication
        # ---------------------------------------------------
        current_skus = db.session.query(TicketSku).filter_by(ticket_id=ticket_id).all()
        current_sku_map = {ts.sku_id: ts for ts in current_skus}

        # Aggregate Excel quantities by product ID
        excel_sku_quantities = {}
        for idx, row in enumerate(rows):
            prod = row_product_map.get(idx)
            if not prod:
                continue
            qty = row.get("qty") or 0
            if prod.id not in excel_sku_quantities:
                excel_sku_quantities[prod.id] = {
                    "product": prod,
                    "qty": 0,
                }
            excel_sku_quantities[prod.id]["qty"] += qty

        added_to_ticket_count = 0
        for prod_id, info in excel_sku_quantities.items():
            if prod_id not in current_sku_map:
                new_ticket_sku = TicketSku(
                    ticket_id=ticket_id,
                    sku_id=prod_id,
                    qty=info["qty"],
                    uom=getattr(info["product"], "unit_of_measure", None) or "pcs",
                )
                db.session.add(new_ticket_sku)
                current_sku_map[prod_id] = new_ticket_sku
                added_to_ticket_count += 1
            else:
                # SKU is already in the ticket. Avoid duplication of SKU and qty.
                existing_ts = current_sku_map[prod_id]
                if not existing_ts.qty or existing_ts.qty == 0:
                    existing_ts.qty = info["qty"]

        # Audit log on Ticket
        if ticket:
            ticket.updated_by = user_id
            ticket.updated_at = get_ist_now()
            user_obj = db.session.get(User, user_id)
            updater_email = user_obj.email if user_obj else f"User {user_id}"
            if added_to_ticket_count > 0:
                ticket.add_log(
                    f"Blinkit Excel uploaded — {added_to_ticket_count} new SKU(s) added to ticket without duplication",
                    updater_email,
                )

        db.session.commit()

        # ---------------------------------------------------
        # Cleanup Temp File
        # ---------------------------------------------------
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)

        # ---------------------------------------------------
        # Success Response
        # ---------------------------------------------------
        return APIResponse.respond(
            {
                "file_id": file_record.id,
                "file_url": get_sas_url(view_url),
                "download_url": get_sas_url(download_url),
                "rows_inserted": len(rows),
                "skus_added": added_to_ticket_count,
            },
            201,
        )

    except Exception as e:

        # cleanup in exception also
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)

        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route("get/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_blinkit_file(user_id, user_role, ticket_id):
    """
    Fetch the uploaded Blinkit file and its extracted items.
    """
    try:
        # Fetch File
        file_record = BlinkitFile.query.filter_by(ticket_id=ticket_id).first()

        if not file_record:
            return APIResponse.respond({"message": "No Blinkit file found"}, 404)

        from core.models.Project.Ticket import Ticket
        ticket = Ticket.query.get(ticket_id)

        # Fetch All Items with Product joined
        from sqlalchemy.orm import joinedload

        items = (
            BlinkitFileItem.query.options(joinedload(BlinkitFileItem.product))
            .filter_by(file_id=file_record.id)
            .all()
        )

        total_qty = sum((i.qty or 0) for i in items)
        charge_per_qty = 0
        if total_qty > 0 and file_record.courier_charges:
            charge_per_qty = file_record.courier_charges / total_qty

        response_data = {
            "file_id": file_record.id,
            "file_url": get_sas_url(file_record.file_path),
            "original_filename": file_record.original_filename,
            "uploaded_at": file_record.uploaded_at,
            "uploaded_by": file_record.uploaded_by,
            "uploaded_pdf_url": get_sas_url(file_record.uploaded_pdf_url),
            "uploaded_pdf_filename": file_record.uploaded_pdf_filename,
            "uploaded_pdf_onedrive_id": file_record.uploaded_pdf_onedrive_id,
            "warehouse_name": file_record.warehouse_name,
            "is_dispatched_approved": file_record.is_dispatched_approved,
            "dispatched_approved_at": (
                file_record.dispatched_approved_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                if file_record.dispatched_approved_at
                else None
            ),
            "approval_remarks": file_record.approval_remarks,
            "courier_charges": file_record.courier_charges,
            "courier_charges_added_by": file_record.courier_charges_added_by,
            "courier_charges_added_at": (
                file_record.courier_charges_added_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                if file_record.courier_charges_added_at
                else None
            ),
            "security_otp": file_record.security_otp,
            "remaining_qty_remark": file_record.remaining_qty_remark,
            "otp_generated_at": (
                file_record.otp_generated_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                if file_record.otp_generated_at
                else None
            ),
            "ticket_deadline": (
                ticket.deadline_date.isoformat()
                if ticket and ticket.deadline_date
                else None
            ),
            "total_qty": total_qty,
            "charge_per_qty": round(charge_per_qty, 4),
            "items": [
                {
                    "id": i.id,
                    "item_code": i.item_code,
                    "ro_number": i.ro_number,
                    "ship_address": i.ship_address,
                    "sku_id": i.sku_id,
                    "sku_name": i.product.sku if i.product else None,
                    "qty": i.qty,
                    "mrp": i.mrp,
                    "barcode": i.barcode,
                    "product_description": i.product_description,
                    "allocated_courier_charge": round((i.qty or 0) * charge_per_qty, 2),
                }
                for i in items
            ],
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=False, error=e, message="Unable to fetch Blinkit file details"
        )


@Blinkit_file_processing_resources.route("/upload-pdf/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_blinkit_pdf(user_id, user_role, file_id):
    try:
        pdf_file = request.files.get("file")
        original_file = pdf_file.filename if pdf_file else "no file"

        safe_filename = original_file.replace(" ", "_")

        if not pdf_file:
            return APIResponse.respond({"message": "PDF file not provided"}, 400)

        if not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Only PDF is allowed"}, 400)

        # ------------------------------
        # Fetch Blinkit File Record
        # ------------------------------
        file_record = BlinkitFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket = file_record.ticket
        ticket_id = ticket.project_id

        # ------------------------------
        # TEMP SAVE PDF LOCALLY
        # ------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_name = f"{uuid4().hex}.pdf"
        temp_path = os.path.join(temp_dir, temp_name)
        pdf_file.save(temp_path)

        # ------------------------------
        # Extract PDF Fields
        # ------------------------------
        extracted = extract_blinkit_pdf_fields(temp_path)
        print("🔍 Extracted:", extracted)

        # ------------------------------
        # Upload PDF to OneDrive (same method as upload/<ticket_id>)
        # ------------------------------
        token = get_token()

        pdf_folder_id = f"blinkit_files/ticket_{ticket_id}/uploaded_pdf_url"

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=pdf_folder_id,
            file_path=temp_path,
            file_name=safe_filename,
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        # delete temp local
        try:
            os.remove(temp_path)
        except:
            pass

        # ------------------------------
        # Fetch Ticket State
        # ------------------------------
        state_code = None
        ship_state_name = None

        if ticket.shipped_to_state_id:
            state = State.query.get(ticket.shipped_to_state_id)
            if state:
                state_code = state.blinkit_customer_code
                ship_state_name = state.state_name

        # ------------------------------
        # UPDATE BlinkitFile
        # ------------------------------
        file_record.ro_number = extracted.get("ro_number")
        file_record.ship_address = extracted.get("address_raw")
        file_record.ship_city = extracted.get("city")
        file_record.ship_pincode = extracted.get("pincode")
        file_record.ship_phone = extracted.get("phone")
        file_record.ship_state = ship_state_name
        file_record.blinkit_customer_code = state_code

        file_record.gst_no = extracted.get("gst_number")

        file_record.net_amount = extracted.get("net_amount")

        # New PDF Upload Info
        file_record.uploaded_pdf_url = view_url
        file_record.uploaded_pdf_filename = safe_filename
        file_record.uploaded_pdf_onedrive_id = uploaded_item_id
        file_record.warehouse_name = extracted.get("warehouse_name")

        # ------------------------------
        # UPDATE Items
        # ------------------------------
        items = BlinkitFileItem.query.filter_by(file_id=file_id).all()

        for item in items:
            item.ro_number = extracted.get("ro_number")
            item.ship_address = extracted.get("address_raw")
            item.ship_city = extracted.get("city")
            item.ship_pincode = extracted.get("pincode")
            item.ship_phone = extracted.get("phone")
            item.ship_state = ship_state_name
            item.blinkit_customer_code = state_code

            item.gst_no = extracted.get("gst_number")
            item.delivered_to_gst_no = extracted.get("delivered_to_gst_no")
            item.net_amount = extracted.get("net_amount")

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "PDF uploaded, extracted & saved successfully",
                "file_id": file_id,
                "extracted": extracted,
                "pdf": {
                    "view_url": get_sas_url(view_url),
                    "download_url": get_sas_url(download_url),
                    "filename": safe_filename,
                    "onedrive_id": uploaded_item_id,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)



def check_blinkit_mrp_logic(file_id):
    """
    Checks Blinkit RO item MRPs against Vinculum ERP SKU master data.
    Also syncs the internal products table (Product.mrp) with the RO MRP if mismatched.
    Returns: (data_dict, status_code)
    """
    try:
        file = BlinkitFile.query.get(file_id)
        if not file:
            return {"message": "Invalid file_id"}, 404

        items = BlinkitFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return {"message": "No items found for this file"}, 400

        api_key = os.getenv("VINCULUMAPIKEY") or os.getenv("VINCULUM_API_KEY")
        api_owner = "API"
        detail_url = "https://hairdramaco.vineretail.com/RestWS/api/eretail/v1/sku/skuDetail"

        db_updated_count = 0
        sku_set = set()

        # 1. Update internal product mrp if different from RO mrp
        for item in items:
            prod = item.product
            if not prod and item.item_code:
                prod = Product.query.filter_by(blinkit_item_code=item.item_code).first()

            if prod:
                if prod.sku:
                    sku_set.add(prod.sku)

                if item.mrp is not None:
                    try:
                        item_mrp_float = float(item.mrp)
                        if prod.mrp is None or abs(float(prod.mrp) - item_mrp_float) > 0.01:
                            prod.mrp = item_mrp_float
                            db_updated_count += 1
                    except (ValueError, TypeError):
                        pass

        if db_updated_count > 0:
            db.session.commit()

        # 2. Fetch Vinculum ERP SKU Details
        vinculum_sku_map = {}
        if sku_set and api_key:
            sku_list = list(sku_set)
            chunk_size = 100
            for i in range(0, len(sku_list), chunk_size):
                chunk = sku_list[i : i + chunk_size]
                form_data = {
                    "RequestBody": json.dumps({"skuCodes": chunk, "pageNumber": "1"}),
                    "ApiOwner": api_owner,
                    "ApiKey": api_key,
                }
                try:
                    resp = requests.post(detail_url, data=form_data, timeout=30)
                    if resp.status_code == 200:
                        v_json = resp.json()
                        v_items = v_json.get("response", {}).get("skuList", [])
                        for v in v_items:
                            code = v.get("skuCode")
                            mrp_val = v.get("mrp")
                            try:
                                mrp_float = float(mrp_val) if mrp_val is not None else None
                            except (ValueError, TypeError):
                                mrp_float = None
                            vinculum_sku_map[code] = {
                                "mrp": mrp_float,
                                "skuName": v.get("skuName"),
                                "salePrice": v.get("salePrice"),
                            }
                except Exception as ex:
                    current_app.logger.error(f"Vinculum SKU Detail fetch error: {ex}")

        # 3. Compare RO MRP vs Vinculum ERP MRP
        mismatches = []
        seen_skus = set()

        for item in items:
            prod = item.product or (
                Product.query.filter_by(blinkit_item_code=item.item_code).first()
                if item.item_code
                else None
            )
            sku = prod.sku if prod else None
            try:
                ro_mrp = float(item.mrp) if item.mrp is not None else 0.0
            except (ValueError, TypeError):
                ro_mrp = 0.0

            if not sku:
                key = f"unmapped_{item.item_code}"
                if key not in seen_skus:
                    seen_skus.add(key)
                    mismatches.append({
                        "item_code": item.item_code,
                        "sku": "Unmapped",
                        "product_name": item.product_description or "Unmapped SKU",
                        "ro_mrp": ro_mrp,
                        "vinculum_mrp": None,
                        "diff": None,
                        "reason": "Item code not mapped to Product in database",
                    })
                continue

            v_info = vinculum_sku_map.get(sku)
            if not v_info:
                if sku not in seen_skus:
                    seen_skus.add(sku)
                    mismatches.append({
                        "item_code": item.item_code,
                        "sku": sku,
                        "product_name": prod.name if prod else (item.product_description or ""),
                        "ro_mrp": ro_mrp,
                        "vinculum_mrp": None,
                        "diff": None,
                        "reason": "SKU not found in Vinculum ERP",
                    })
                continue

            v_mrp = v_info.get("mrp")
            if v_mrp is None or abs(ro_mrp - v_mrp) > 0.01:
                if sku not in seen_skus:
                    seen_skus.add(sku)
                    diff = round(v_mrp - ro_mrp, 2) if v_mrp is not None else None
                    mismatches.append({
                        "item_code": item.item_code,
                        "sku": sku,
                        "product_name": prod.name if prod else (item.product_description or ""),
                        "ro_mrp": ro_mrp,
                        "vinculum_mrp": v_mrp,
                        "diff": diff,
                        "reason": (
                            f"Vinculum has ₹{v_mrp:.2f}, Blinkit RO has ₹{ro_mrp:.2f}"
                            if v_mrp is not None
                            else "MRP not configured in Vinculum"
                        ),
                    })

        return {
            "has_mismatch": len(mismatches) > 0,
            "total_items": len(items),
            "mismatches": mismatches,
            "db_synced_count": db_updated_count,
            "message": (
                f"{len(mismatches)} MRP mismatches detected with Vinculum ERP."
                if mismatches
                else "All SKUs match Vinculum ERP MRP."
            ),
        }, 200

    except Exception as e:
        return {"message": f"Error checking MRP: {str(e)}"}, 500


@Blinkit_file_processing_resources.route(
    "/check-mrp/<int:file_id>", methods=["GET", "POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def check_blinkit_mrp(user_id, user_role, file_id):
    result, status_code = check_blinkit_mrp_logic(file_id)
    return APIResponse.respond(result, status_code)


@Blinkit_file_processing_resources.route(
    "/generate-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_blinkit_excel(user_id, user_role, file_id):
    try:
        # Check for MRP mismatches before generating Excel
        mrp_check_result, check_status = check_blinkit_mrp_logic(file_id)
        if check_status != 200:
            return APIResponse.respond(mrp_check_result, check_status)
        if mrp_check_result.get("has_mismatch"):
            return APIResponse.respond(
                {
                    "message": "Cannot generate Excel: MRP mismatch detected with Vinculum ERP. Please update MRP in Vinculum first.",
                    "has_mismatch": True,
                    "mismatches": mrp_check_result.get("mismatches", []),
                    "db_synced_count": mrp_check_result.get("db_synced_count", 0),
                },
                400,
            )

        # 1. Fetch file
        file = BlinkitFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket_id = file.ticket_id

        # 2. Get first item (contains all PDF info)
        first_item = BlinkitFileItem.query.filter_by(file_id=file_id).first()
        if not first_item:
            return APIResponse.respond({"message": "No items found"}, 400)

        # Extract PDF fields from items table
        pdf_data = {
            "ro_number": first_item.ro_number,
            "address_raw": first_item.ship_address,
            "city": first_item.ship_city,
            "pincode": first_item.ship_pincode,
            "phone": first_item.ship_phone,
            "state": first_item.ship_state,
            "customer_code": first_item.blinkit_customer_code,
        }

        # 3. Fetch all items
        items = BlinkitFileItem.query.filter_by(file_id=file_id).all()

        # 4. Excel creation
        wb = Workbook()
        ws = wb.active
        ws.title = "Order Data"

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

        # helper to parse address_raw into required columns
        def parse_address_block(address_raw: str):
            """
            Returns tuple: (ship_to_name, ship_address_1, ship_address_2, ship_city, ship_pincode)
            """
            if not address_raw:
                return ("", "", "", "", "")

            # normalize and split
            lines = [ln.strip() for ln in address_raw.splitlines() if ln.strip()]

            # find line containing BLINK / BLINK COMMERCE / BLINK COMMERCE PRIVATE LIMITED
            blink_idx = None
            for i, ln in enumerate(lines):
                if re.search(r"\bBLINK\b", ln, re.I):
                    blink_idx = i
                    break

            if blink_idx is None:
                # fallback: treat first line as ship_to_name
                ship_to_name = lines[0]
                addr_lines = lines[1:]
            else:
                ship_to_name = lines[blink_idx]
                addr_lines = lines[blink_idx + 1 :]

            # If last line matches "City 6digit" pattern, extract city & pincode
            ship_city = ""
            ship_pincode = ""
            if addr_lines:
                last_line = addr_lines[-1]
                m = re.match(r"^([A-Za-z\s]+)\s+(\d{6})$", last_line)
                if m:
                    ship_city = m.group(1).strip()
                    ship_pincode = m.group(2)
                    # drop the last line from address lines (since it's city+pincode)
                    addr_lines = addr_lines[:-1]

            # Compose two address fields (Ship Address 1 = all remaining lines joined, Ship Address 2 = blank or last part)
            if not addr_lines:
                ship_address_1 = ""
                ship_address_2 = ""
            elif len(addr_lines) == 1:
                ship_address_1 = addr_lines[0]
                ship_address_2 = ""
            else:
                # put everything except final line in address1, final line in address2
                ship_address_1 = "\n".join(addr_lines[:-1])
                ship_address_2 = addr_lines[-1]

            return (
                ship_to_name,
                ship_address_1,
                ship_address_2,
                ship_city,
                ship_pincode,
            )

        # 5. Write item rows
        for item in items:
            product = Product.query.filter_by(blinkit_item_code=item.item_code).first()
            sku = product.sku if product else ""

            # parse address
            (
                ship_to_name,
                ship_addr1,
                ship_addr2,
                ship_city_from_addr,
                ship_pincode_from_addr,
            ) = parse_address_block(pdf_data.get("address_raw"))

            # prefer pincode/city from parsed address if present else fallback to pdf_data fields
            ship_city = ship_city_from_addr or pdf_data.get("city") or ""
            ship_pincode = ship_pincode_from_addr or pdf_data.get("pincode") or ""

            # phone from pdf_data (already cleaned earlier)
            ship_phone = pdf_data.get("phone") or ""

            # customer code (from item/pdf)
            customer_code = pdf_data.get("customer_code") or ""

            ws.append(
                [
                    pdf_data.get("ro_number") or "",  # External Order Number
                    "Prepaid",  # Order Type
                    "HAIR",  # Order Owner
                    "INR",  # Order Currency
                    customer_code,  # Customer Code
                    "Offline Orders",  # Site Location
                    "",
                    "",
                    "",  # Customer_TinNo, Discount Code, Discount Amt
                    "",  # Address Type
                    ship_to_name,  # Ship To Name
                    ship_addr1,  # Ship Address 1
                    ship_addr2,  # Ship Address 2
                    ship_phone,  # Ship Phone1
                    "Abhishek@hairdramacompany.com",  # Ship Email1
                    "India",  # Ship Country
                    pdf_data.get("state")
                    or "",  # Ship State (prefer state extracted/stored)
                    ship_city,  # Ship City
                    ship_pincode,  # Ship Pincode
                    "YES",
                    "",
                    "",
                    "",
                    "",  # Bill related and empty fields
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
                    "" "Confirmed",  # Status
                    order_date,  # Order Date
                    sku,  # SKU
                    "",  # Alternate SKU Code
                    item.qty or 0,  # Order Qty
                    "01",  # UOM (hardcoded)
                    item.unit_cost or "",  # Unit Cost
                    "",
                    "",  # Tax Percent, Discount Amount
                    item.mrp if item.mrp is not None else "",  # MRP
                    "",
                    "",
                    "",
                    "",  # MFG Date, lineLevelUdf3..5
                    "Normal",  # Priority
                ]
            )

        # 6. Save local file
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        excel_name = f"blinkit-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        # 7. Upload to OneDrive
        token = get_token()
        folder_id = f"blinkit_files/ticket_{ticket_id}/generated_excel_url"

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=excel_path,
            file_name=excel_name,
        )

        excel_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        os.remove(excel_path)

        # 8. Save to DB
        file.generated_excel_url = excel_url
        file.generated_excel_file_id = item_id
        file.generated_excel_filename = excel_name

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Excel generated & uploaded successfully",
                "excel_url": get_sas_url(excel_url),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route(
    "/generated-excel/<int:file_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_generated_excel(user_id, user_role, file_id):
    try:
        file = BlinkitFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        # Check if Excel is generated
        if not file.generated_excel_url:
            return APIResponse.respond(
                {"message": "Excel not generated for this file"}, 400
            )

        return APIResponse.respond(
            {
                "file_id": file.id,
                "ticket_id": file.ticket_id,
                "generated_excel_url": get_sas_url(file.generated_excel_url),
                "generated_excel_onedrive_id": file.generated_excel_onedrive_id,
                "generated_excel_filename": file.generated_excel_filename,
                "uploaded_pdf_url": get_sas_url(file.uploaded_pdf_url),
                "uploaded_pdf_filename": file.uploaded_pdf_filename,
                "uploaded_pdf_onedrive_id": file.uploaded_pdf_onedrive_id,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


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


@Blinkit_file_processing_resources.route(
    "/vinculum/process/<int:file_id>", methods=["POST", "PUT"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def process_vinculum_invoice(user_id, user_role, file_id):
    """
    Handles PDF upload, invoice extraction, DB saving, and comparison
    in a single API call.
    """
    try:
        pdf_file = request.files.get("file")
        original_name = pdf_file.filename if pdf_file else "No file"
        safe_filename = original_name.replace(" ", "_")
        if not pdf_file:
            return APIResponse.respond({"message": "PDF not provided"}, 400)

        if not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Only PDF allowed"}, 400)

        blinkit_file = BlinkitFile.query.get(file_id)
        if not blinkit_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        # ---------------- 1. TEMP SAVE & EXTRACT DATA ----------------
        # (Same logic as original upload_vinculum_invoice)
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_name = f"{uuid4().hex}.pdf"
        temp_path = os.path.join(temp_dir, temp_name)
        pdf_file.save(temp_path)

        extracted = extract_vinculum_invoice_fields(temp_path)

        # ---------------- 2. UPLOAD TO DRIVE ----------------
        # (Same logic as original upload_vinculum_invoice)
        token = get_token()
        folder_id = f"vinculum_invoices/ticket_{blinkit_file.ticket_id}/invoice_url"
        onedrive_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=safe_filename,
        )
        public_link = get_public_link(token, onedrive_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]

        try:
            os.remove(temp_path)
        except:
            pass

        # ---------------- 3. SAVE DB (Invoice & Data) (UPSERT) ----------------
        invoice = VinculumInvoice.query.filter_by(blinkit_file_id=file_id).first()
        if invoice:
            invoice.invoice_filename = safe_filename
            invoice.invoice_url = view_url
            invoice.invoice_onedrive_id = onedrive_id
            invoice.uploaded_by = user_id
        else:
            invoice = VinculumInvoice(
                blinkit_file_id=file_id,
                invoice_filename=safe_filename,
                invoice_url=view_url,
                invoice_onedrive_id=onedrive_id,
                uploaded_by=user_id,
            )
            db.session.add(invoice)

        db.session.flush()

        invoice_data = VinculumInvoiceData.query.filter_by(
            vinculum_invoice_id=invoice.id
        ).first()
        if invoice_data:
            invoice_data.ro_number = extracted.get("ro_number")
            invoice_data.ship_address = extracted.get("ship_address")
            invoice_data.net_amount = extracted.get("net_amount")
            invoice_data.gst_no = extracted.get("gst_no")
            invoice_data.mrp = extracted.get("mrp")
            invoice_data.raw_extracted = extracted
        else:
            invoice_data = VinculumInvoiceData(
                vinculum_invoice_id=invoice.id,
                ro_number=extracted.get("ro_number"),
                ship_address=extracted.get("ship_address"),
                net_amount=extracted.get("net_amount"),
                gst_no=extracted.get("gst_no"),
                mrp=extracted.get("mrp"),
                raw_extracted=extracted,
            )
            db.session.add(invoice_data)

        db.session.flush()  # Ensure invoice_data is available for comparison save

        # ---------------- 4. PERFORM COMPARISON (New Merged Logic) ----------------

        # Fetch Blinkit data (Only need to query once now)
        blinkit_item = BlinkitFileItem.query.filter_by(file_id=file_id).first()
        if not blinkit_item:
            # We uploaded the file, but can't compare. Still save DB and return.
            db.session.commit()
            return APIResponse.respond(
                {
                    "message": "Upload successful, but Blinkit items not found for comparison.",
                    "invoice_id": invoice.id,
                    "extracted": invoice_data.raw_extracted,
                    "comparison": None,
                    "pdf": {
                        "view_url": get_sas_url(view_url),
                        "filename": pdf_file.filename,
                    },
                },
                200,
            )

        # The new invoice_data is already available, no need for VinculumInvoiceData.query
        from sqlalchemy.orm import joinedload
        blinkit_items = (
            BlinkitFileItem.query.options(joinedload(BlinkitFileItem.product))
            .filter_by(file_id=file_id)
            .all()
        )
        blinkit_mrp = blinkit_item.mrp if blinkit_item else None
        vinculum_mrp = invoice_data.mrp
        v_items = extracted.get("items") or []

        # ── Item-Level MRP Comparison ──
        mrp_item_comparisons = []
        used_v_indices = set()

        for b_idx, b_item in enumerate(blinkit_items):
            b_code = (b_item.item_code or "").strip().lower()
            b_sku = (
                b_item.product.sku.strip().lower()
                if b_item.product and b_item.product.sku
                else ""
            )

            b_pattern_m = re.search(r"([a-z]{2,5}-\d{3,5})", b_code) or (
                re.search(r"([a-z]{2,5}-\d{3,5})", b_sku) if b_sku else None
            )
            b_pattern = b_pattern_m.group(1).lower() if b_pattern_m else None

            matched_v = None
            matched_v_idx = None

            # 1. Exact match on clean SKU code pattern
            for v_idx, v in enumerate(v_items):
                if v_idx in used_v_indices:
                    continue
                v_sku = (v.get("sku") or "").strip().lower()
                if b_pattern and v_sku and b_pattern == v_sku:
                    matched_v = v
                    matched_v_idx = v_idx
                    break
                if b_sku and v_sku and b_sku == v_sku:
                    matched_v = v
                    matched_v_idx = v_idx
                    break
                if b_code and v_sku and b_code == v_sku:
                    matched_v = v
                    matched_v_idx = v_idx
                    break

            # 2. Substring match
            if not matched_v:
                for v_idx, v in enumerate(v_items):
                    if v_idx in used_v_indices:
                        continue
                    v_raw = (v.get("raw_code") or "").strip().lower()
                    v_sku = (v.get("sku") or "").strip().lower()
                    if b_pattern and b_pattern in v_raw:
                        matched_v = v
                        matched_v_idx = v_idx
                        break
                    if b_code and (b_code in v_raw or v_sku in b_code):
                        matched_v = v
                        matched_v_idx = v_idx
                        break
                    if b_sku and (b_sku in v_raw or v_sku in b_sku):
                        matched_v = v
                        matched_v_idx = v_idx
                        break

            # 3. Fallback: match by row index if positions align
            if not matched_v and b_idx < len(v_items) and b_idx not in used_v_indices:
                matched_v = v_items[b_idx]
                matched_v_idx = b_idx

            if matched_v_idx is not None:
                used_v_indices.add(matched_v_idx)

            v_item_mrp = matched_v.get("mrp") if matched_v else None
            b_item_mrp = b_item.mrp

            is_item_match = False
            if b_item_mrp is not None and v_item_mrp is not None:
                is_item_match = abs(float(b_item_mrp) - float(v_item_mrp)) < 0.01

            mrp_item_comparisons.append(
                {
                    "item_code": b_item.item_code,
                    "sku_name": (
                        b_item.product.sku
                        if b_item.product and b_item.product.sku
                        else b_item.item_code
                    ),
                    "product_description": b_item.product_description,
                    "qty": b_item.qty,
                    "blinkit_mrp": b_item_mrp,
                    "vinculum_mrp": v_item_mrp,
                    "match": is_item_match,
                }
            )

        if mrp_item_comparisons:
            mrp_match = all(it["match"] for it in mrp_item_comparisons)
        elif blinkit_mrp is not None and vinculum_mrp is not None:
            mrp_match = abs((blinkit_mrp or 0) - (vinculum_mrp or 0)) < 0.01
        else:
            mrp_match = False

        total_b_mrp = round(sum((b.mrp or 0) for b in blinkit_items), 2)
        total_v_mrp = (
            round(sum((v.get("mrp") or 0) for v in v_items), 2)
            if v_items
            else vinculum_mrp
        )

        comparison = {
            "ro_number": {
                "blinkit": blinkit_item.ro_number,
                "vinculum": invoice_data.ro_number,
                "match": blinkit_item.ro_number == invoice_data.ro_number,
            },
            "gst_no": {
                "blinkit": blinkit_item.delivered_to_gst_no,
                "vinculum": invoice_data.gst_no,
                # Normalize both sides before comparing
                "match": normalize_gstin(blinkit_item.delivered_to_gst_no)
                == normalize_gstin(invoice_data.gst_no),
            },
            "net_amount": {
                "blinkit": blinkit_item.net_amount,
                "vinculum": invoice_data.net_amount,
                "match": abs(
                    (blinkit_item.net_amount or 0) - (invoice_data.net_amount or 0)
                )
                < 0.01,
            },
            "mrp": {
                "blinkit": (
                    blinkit_mrp
                    if len(blinkit_items) <= 1
                    else f"₹{total_b_mrp} (Total)"
                ),
                "vinculum": (
                    vinculum_mrp
                    if len(blinkit_items) <= 1
                    else f"₹{total_v_mrp} (Total)"
                ),
                "match": mrp_match,
                "items": mrp_item_comparisons,
            },
            "ship_address": {
                "blinkit": blinkit_item.ship_address,
                "vinculum": invoice_data.ship_address,
                "match": address_match(
                    blinkit_item.ship_address, invoice_data.ship_address
                ),
            },
        }

        # Save comparison result
        invoice_data.comparison_result = comparison
        db.session.commit()

        raw_net_amt = extracted.get("net_amount", 0)
        try:
            net_amount_val = float(str(raw_net_amt).replace(",", ""))
        except:
            net_amount_val = 0

        if net_amount_val <= 49999:
            ticket = blinkit_file.ticket  # Assuming relationship exists
            recipient_email = (
                ticket.requester.email if ticket and ticket.requester else None
            )

            if recipient_email:
                t_id = blinkit_file.ticket_id
                t_name = ticket.project_name if ticket else "Project"
                deadline_str = (
                    ticket.deadline_date.strftime("%Y-%m-%d")
                    if ticket.deadline_date
                    else (datetime.utcnow() + timedelta(hours=48)).strftime("%Y-%m-%d")
                )

                email_subject = f"🚚 Action Required: Invoice Approval (E-Way Not Required) | Ticket #{t_id}"

                # Reusing the existing mail template helper
                email_html = send_Vinculum_dispatch_approval_mail(
                    user_name=recipient_email,
                    ticket_id=t_id,
                    project_name=t_name,
                    eway_bill_no="N/A (Below Threshold)",  # Informing user E-Way is skipped
                    view_url=view_url,
                    deadline_date=deadline_str,
                )

                send_approval_mail_async(
                    subject=email_subject,
                    recipients=[recipient_email],
                    html_body=email_html,
                )

        # ---------------- 5. FINAL RESPONSE ----------------
        return APIResponse.respond(
            {
                "message": "Vinculum invoice processed, uploaded & compared successfully",
                "invoice_id": invoice.id,
                "extracted": invoice_data.raw_extracted,
                "comparison": comparison,  # Return comparison data directly
                "pdf": {
                    "view_url": get_sas_url(view_url),
                    "filename": pdf_file.filename,
                },
            },
            200,
        )

    except Exception as e:
        # Rollback in case of any error during the long process
        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route(
    "/vinculum/compare/<int:file_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_vinculum_comparison(user_id, user_role, file_id):
    try:
        record = (
            db.session.query(VinculumInvoiceData, VinculumInvoice)
            .join(
                VinculumInvoice,
                VinculumInvoice.id == VinculumInvoiceData.vinculum_invoice_id,
            )
            .filter(VinculumInvoice.blinkit_file_id == file_id)
            .order_by(VinculumInvoice.uploaded_at.desc())
            .first()
        )

        if not record:
            return APIResponse.respond({"message": "No Vinculum invoice found"}, 404)

        invoice_data, invoice = record

        if not invoice_data.comparison_result:
            return APIResponse.respond({"message": "Comparison not available"}, 404)

        return APIResponse.respond(
            {
                "file_id": file_id,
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
        return HDCoError.server_error(rollback_db=True, error=e)


def compare_eway_with_blinkit(blinkit_item, eway_data):
    blinkit_supplier_gstin = normalize_gstin(blinkit_item.gst_no)
    eway_supplier_gstin = normalize_gstin(eway_data.gstin_of_suppliar)

    blinkit_recipient_gstin = normalize_gstin(blinkit_item.delivered_to_gst_no)
    eway_recipient_gstin = normalize_gstin(eway_data.gstin_of_recipient)
    return {
        "gstin_of_suppliar": {
            "blinkit": blinkit_supplier_gstin,
            "eway": eway_supplier_gstin,
            "match": (
                blinkit_supplier_gstin
                and eway_supplier_gstin
                and blinkit_supplier_gstin == eway_supplier_gstin
            ),
        },
        "gstin_of_recipient": {
            "blinkit": blinkit_recipient_gstin,
            "eway": eway_recipient_gstin,
            "match": (
                blinkit_recipient_gstin
                and eway_recipient_gstin
                and blinkit_recipient_gstin == eway_recipient_gstin
            ),
        },
        "net_amount": {
            "blinkit": blinkit_item.net_amount,
            "eway": eway_data.net_amount,
            "match": abs((blinkit_item.net_amount or 0) - (eway_data.net_amount or 0))
            < 1,
        },
        "pincode_of_delivery": {
            "blinkit": blinkit_item.ship_pincode,
            "eway": eway_data.pincode_of_delivery,
            "match": (
                blinkit_item.ship_pincode
                and eway_data.pincode_of_delivery
                and blinkit_item.ship_pincode == eway_data.pincode_of_delivery
            ),
        },
        "place_of_delivery": {
            "blinkit": blinkit_item.ship_address,
            "eway": eway_data.place_of_delivery,
            "match": address_match(
                blinkit_item.ship_address, eway_data.place_of_delivery
            ),
        },
    }


@Blinkit_file_processing_resources.route(
    "/upload-ewaybill/<int:file_id>", methods=["POST", "PUT"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_ewaybill_pdf(user_id, user_role, file_id):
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

        # ------------------------------
        # Validate Blinkit File
        # ------------------------------
        blinkit_file = BlinkitFile.query.get(file_id)
        if not blinkit_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        ticket_id = blinkit_file.ticket.project_id

        ticket = blinkit_file.ticket
        if not ticket:
            return APIResponse.respond(
                {"message": "No ticket associated with this file"}, 404
            )

        # Recipient = The Requester (Requester_id -> User)
        recipient_user = ticket.requester  # Access via relationship owner
        recipient_email = recipient_user.email if recipient_user else None
        recipient_name = recipient_user.name if recipient_user else "Approver"

        # Project Info
        t_id = ticket.project_id
        t_name = ticket.project_name or "Dispatch Project"

        # Deadline calculation (from Ticket table or default 48h)
        deadline_str = (
            ticket.deadline_date.strftime("%Y-%m-%d")
            if ticket.deadline_date
            else (datetime.utcnow() + timedelta(hours=48)).strftime("%Y-%m-%d")
        )

        # ------------------------------
        # TEMP SAVE FILE LOCALLY
        # ------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        ext = os.path.splitext(filename)[1]
        temp_name = f"{uuid4().hex}{ext}"
        temp_path = os.path.join(temp_dir, temp_name)
        uploaded_file.save(temp_path)

        # ------------------------------
        # AUTO OCR / PDF EXTRACTION
        # ------------------------------
        extracted = extract_eway_bill_fields(temp_path)
        print("extrcated words", extracted)

        # ------------------------------
        # Upload file to OneDrive
        # ------------------------------
        token = get_token()

        pdf_folder_id = f"eway_bills/ticket_{ticket_id}/bill_url"

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=pdf_folder_id,
            file_path=temp_path,
            file_name=filename,
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]

        # cleanup local
        try:
            os.remove(temp_path)
        except:
            pass

        # ------------------------------
        # INSERT OR UPDATE eway_bills
        # ------------------------------
        eway_bill = EWayBill.query.filter_by(blinkit_file_id=file_id).first()
        if eway_bill:
            eway_bill.eway_bill_no = extracted.get("eway_bill_no")
            eway_bill.bill_filename = uploaded_file.filename
            eway_bill.bill_url = view_url
            eway_bill.bill_onedrive_id = uploaded_item_id
            eway_bill.uploaded_by = user_id
        else:
            eway_bill = EWayBill(
                blinkit_file_id=file_id,
                eway_bill_no=extracted.get("eway_bill_no"),
                bill_filename=uploaded_file.filename,
                bill_url=view_url,
                bill_onedrive_id=uploaded_item_id,
                uploaded_by=user_id,
            )
            db.session.add(eway_bill)

        db.session.flush()

        # ------------------------------
        # INSERT OR UPDATE eway_bill_data
        # ------------------------------
        eway_data = EWayBillData.query.filter_by(eway_bill_id=eway_bill.id).first()
        if eway_data:
            eway_data.place_of_delivery = extracted.get("place_of_delivery")
            eway_data.pincode_of_delivery = extracted.get("pincode_of_delivery")
            eway_data.gstin_of_suppliar = extracted.get("gstin_of_suppliar")
            eway_data.gstin_of_recipient = extracted.get("gstin_of_recipient")
            eway_data.net_amount = extracted.get("net_amount")
            eway_data.raw_extracted = extracted
        else:
            eway_data = EWayBillData(
                eway_bill_id=eway_bill.id,
                place_of_delivery=extracted.get("place_of_delivery"),
                pincode_of_delivery=extracted.get("pincode_of_delivery"),
                gstin_of_suppliar=extracted.get("gstin_of_suppliar"),
                gstin_of_recipient=extracted.get("gstin_of_recipient"),
                net_amount=extracted.get("net_amount"),
                raw_extracted=extracted,
            )
            db.session.add(eway_data)

        blinkit_item = BlinkitFileItem.query.filter_by(file_id=file_id).first()

        comparison = None
        if blinkit_item:
            comparison = compare_eway_with_blinkit(blinkit_item, eway_data)
            eway_data.comparison_result = comparison

        email_subject = (
            f"🚚 Action Required: E-Way Bill Approval | Ticket #{t_id} - {t_name}"
        )

        email_html = send_ewaybill_dispatch_approval_mail(
            user_name=recipient_email,
            ticket_id=t_id,
            project_name=t_name,
            eway_bill_no=extracted.get("eway_bill_no"),
            view_url=view_url,
            deadline_date=deadline_str,
        )

        # ------------------------------
        # 3. Trigger Async Email
        # ------------------------------
        if recipient_email:
            send_approval_mail_async(
                subject=email_subject,
                recipients=[recipient_email],
                html_body=email_html,
            )
        else:
            print(f"⚠️ Skipping email: No requester email found for Ticket #{t_id}")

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
        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route(
    "/ewaybill/compare/<int:file_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_ewaybill_comparison(user_id, user_role, file_id):
    try:
        record = (
            db.session.query(EWayBillData, EWayBill)
            .join(EWayBill, EWayBill.id == EWayBillData.eway_bill_id)
            .filter(EWayBill.blinkit_file_id == file_id)
            .order_by(EWayBill.uploaded_at.desc())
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
                "uploaded_at": eway_bill.uploaded_at,
                "file": {
                    "view_url": get_sas_url(eway_bill.bill_url),
                    "filename": eway_bill.bill_filename,
                },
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


@Blinkit_file_processing_resources.route("/blinkit-remaining-qty-remark/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_blinkit_remaining_qty_remark(user_id, user_role, file_id):
    """Save a remark explaining why some PO quantity was not packed before dispatch."""
    try:
        data = request.get_json()
        remark = (data.get("remark") or "").strip()
        if not remark:
            return APIResponse.respond({"message": "Remark is required"}, 400)
        file = BlinkitFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)
        file.remaining_qty_remark = remark
        db.session.commit()
        return APIResponse.respond({"message": "Remark saved", "remaining_qty_remark": remark}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@Blinkit_file_processing_resources.route(
    "/approve-dispatch/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_blinkit_dispatch(user_id, user_role, file_id):
    try:
        data = request.get_json()
        force_approve = data.get("force_approve", False)
        user_remarks = data.get("remarks", "")
        delay_remark = data.get("delay_remark", "")  # Get delay remark from body

        blinkit_file = BlinkitFile.query.get_or_404(file_id)
        ticket = Ticket.query.get(blinkit_file.ticket_id)

        errors = []
        warnings = []

        full_now = get_ist_now()
        # If full_now is a string, convert to object, then to date
        if isinstance(full_now, str):
            # Assumes format "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DD"
            current_date = datetime.strptime(full_now.split(" ")[0], "%Y-%m-%d").date()
        else:
            current_date = full_now.date()

        errors = []
        warnings = []

        # 2. VALIDATE DEADLINE
        is_delayed = False
        if ticket.deadline_date and current_date > ticket.deadline_date:
            is_delayed = True
            if not delay_remark and not force_approve:
                errors.append(
                    f"Ticket is delayed. Deadline was {ticket.deadline_date}. Please provide a delay remark."
                )

        # --- 2. DATA COMPARISON (Vinculum & E-Way) ---
        vinc_data = (
            VinculumInvoiceData.query.join(VinculumInvoice)
            .filter(VinculumInvoice.blinkit_file_id == file_id)
            .first()
        )
        eway_data = (
            EWayBillData.query.join(EWayBill)
            .filter(EWayBill.blinkit_file_id == file_id)
            .first()
        )

        if vinc_data and vinc_data.comparison_result:
            v_comp = vinc_data.comparison_result
            if v_comp.get("net_amount", {}).get("match") is False:
                errors.append(f"Vinculum Amount Mismatch")
            if v_comp.get("mrp", {}).get("match") is False:
                errors.append(f"Vinculum MRP Mismatch")
            if v_comp.get("ship_address", {}).get("match") is False:
                if not is_similar(
                    v_comp["ship_address"]["blinkit"],
                    v_comp["ship_address"]["vinculum"],
                ):
                    warnings.append(
                        "Shipping Address formatting differs significantly."
                    )

        if eway_data and eway_data.comparison_result:
            e_comp = eway_data.comparison_result
            if e_comp.get("net_amount", {}).get("match") is False:
                errors.append(f"E-Way Amount Mismatch")


        # --- 3. LOGIC DECISION ---
        if errors and not force_approve:
            return APIResponse.respond(
                {
                    "status": "error",
                    "message": "Validation Failed",
                    "details": errors,
                    "is_delayed": is_delayed,  # Frontend can use this to show Delay Input
                },
                400,
            )

        # --- 4. EXECUTE APPROVAL & STATUS UPDATE ---
        blinkit_file.is_dispatched_approved = True
        blinkit_file.dispatched_approved_at = full_now
        blinkit_file.dispatched_approved_by = user_id
        blinkit_file.approval_remarks = user_remarks

        # Update Ticket Fields (DO NOT mark as Completed yet, happens at OTP verification)
        previous_status = ticket.status

        # Combine remarks: User approval remarks + Delay remarks
        final_status_remark = f"Approved by {user_id}. {user_remarks}"
        if delay_remark:
            final_status_remark += f" | Delay Reason: {delay_remark}"

        ticket.status_remarks = final_status_remark

        # Activity Log
        from core.models.user.user import User

        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"
        ticket.add_log(
            f"Blinkit Dispatch Approved",
            updater_email,
        )

        db.session.commit()
        return APIResponse.respond({"message": "Successfully Approved Dispatch"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


import random
import string


@Blinkit_file_processing_resources.route(
    "/add-courier-charges/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def add_courier_charges(user_id, user_role, file_id):
    try:
        data = request.get_json()
        courier_charges = data.get("courier_charges")

        if courier_charges is None:
            return APIResponse.respond({"message": "Courier charges are required"}, 400)

        blinkit_file = BlinkitFile.query.get(file_id)
        if not blinkit_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        if not blinkit_file.is_dispatched_approved:
            return APIResponse.respond(
                {"message": "Ticket must be approved before adding courier charges"},
                400,
            )

        # Generate OTP
        otp = "".join(random.choices(string.digits, k=6))

        blinkit_file.courier_charges = float(courier_charges)
        blinkit_file.courier_charges_added_by = user_id
        blinkit_file.courier_charges_added_at = get_ist_now()
        blinkit_file.security_otp = otp
        blinkit_file.otp_generated_at = get_ist_now()

        db.session.commit()

        return APIResponse.respond(
            {"message": "Courier charges added and OTP generated", "security_otp": otp},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route("/ready-for-security", methods=["GET"])
@check_jwt
@role_required([1, 7, 12])
def get_ready_for_security(user_id, user_role):
    try:
        from core.models.Project.Ticket_carton import TicketCarton

        # Fetch Blinkit files ready for security gate scanning & dispatch (after operations approval)
        files = (
            BlinkitFile.query.join(Ticket)
            .filter(
                BlinkitFile.is_dispatched_approved == True,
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
                    "project_name": f.ticket.project_name if f.ticket else "",
                    "courier_charges": f.courier_charges,
                    "is_dispatched_approved": bool(f.is_dispatched_approved),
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


@Blinkit_file_processing_resources.route("/verify-otp/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def verify_security_otp(user_id, user_role, file_id):
    try:
        data = request.get_json()
        otp = data.get("otp")

        if not otp:
            return APIResponse.respond({"message": "OTP is required"}, 400)

        blinkit_file = BlinkitFile.query.get(file_id)
        if not blinkit_file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        if blinkit_file.security_otp != str(otp):
            return APIResponse.respond({"message": "Invalid OTP"}, 400)

        # Validate that all cartons (if any) have been scanned
        from core.models.Project.Ticket_carton import TicketCarton

        cartons = TicketCarton.query.filter_by(ticket_id=blinkit_file.ticket_id).all()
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
        ticket = Ticket.query.get(blinkit_file.ticket_id)
        if ticket:
            ticket.is_dispatched = True
            ticket.is_dispatched_at = get_ist_now()
            ticket.is_dispatched_by = user_id

            # Mark the ticket as Completed
            ticket.status = "Completed"
            ticket.state = "completed"

            # Update sub-tickets mapped via parent_id to Completed
            db.session.query(Ticket).filter(
                Ticket.parent_id == ticket.project_id
            ).update(
                {"status": "Completed", "state": "completed"}, synchronize_session=False
            )

            # Add to activity log
            from core.models.user.user import User

            updater = User.query.get(user_id)
            updater_email = updater.email if updater else f"User {user_id}"
            ticket.add_log(
                f"Ticket dispatched from security gate via OTP and marked Completed",
                updater_email,
            )

        db.session.commit()

        return APIResponse.respond({"message": "Ticket successfully dispatched"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


from datetime import datetime
import os


@Blinkit_file_processing_resources.route("/courier-allocation-report", methods=["GET"])
def get_courier_allocation_report():
    """
    API for Data Scientists to extract the Courier Allocation Report for Blinkit tickets.
    Query Params: start_date, end_date (ISO format)
    Headers: X-API-KEY: <secret_key>
    """
    try:
        api_key = request.headers.get("X-API-KEY")
        expected_key = os.environ.get("DATASCIENTISTAPIKEY", "HD_DATA_2026_SECRET")

        if not api_key or api_key != expected_key:
            return APIResponse.respond({"message": "Unauthorized API Key"}, 401)

        start_date_str = request.args.get("start_date")
        end_date_str = request.args.get("end_date")

        query = BlinkitFile.query.join(Ticket).filter(
            BlinkitFile.courier_charges.isnot(None), BlinkitFile.courier_charges > 0
        )

        if start_date_str:
            try:
                start_date = datetime.fromisoformat(
                    start_date_str.replace("Z", "+00:00")
                )
                query = query.filter(BlinkitFile.courier_charges_added_at >= start_date)
            except ValueError:
                pass

        if end_date_str:
            try:
                end_date = datetime.fromisoformat(end_date_str.replace("Z", "+00:00"))
                query = query.filter(BlinkitFile.courier_charges_added_at <= end_date)
            except ValueError:
                pass

        # Order by latest first
        query = query.order_by(BlinkitFile.courier_charges_added_at.desc())
        files = query.all()

        report_data = []

        for f in files:
            items = BlinkitFileItem.query.filter_by(file_id=f.id).all()
            total_qty = sum((i.qty or 0) for i in items)

            charge_per_qty = 0
            if total_qty > 0 and f.courier_charges:
                charge_per_qty = f.courier_charges / total_qty

            items_list = []
            for i in items:
                items_list.append(
                    {
                        "sku_name": i.product.sku if i.product else i.item_code,
                        "qty": i.qty or 0,
                        "allocated_courier_charge": round(
                            (i.qty or 0) * charge_per_qty, 2
                        ),
                    }
                )

            report_data.append(
                {
                    "ticket_id": f.ticket_id,
                    "warehouse_name": f.warehouse_name,
                    "total_courier_charges": f.courier_charges,
                    "total_qty": total_qty,
                    "charge_per_qty": round(charge_per_qty, 4),
                    "date_added": (
                        f.courier_charges_added_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                        if f.courier_charges_added_at
                        else None
                    ),
                    "items": items_list,
                }
            )

        return APIResponse.respond({"data": report_data}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


from core.models.Project.Ticket_carton import TicketCarton
from core.models.Project.Ticket_carton_item import TicketCartonItem
import random
import string
from core.libs.azure_blob import get_sas_url


@Blinkit_file_processing_resources.route("/cartons/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def create_carton(user_id, user_role, ticket_id):
    try:
        data = request.get_json()
        items = data.get("items", [])
        print("items", items)

        if not items:
            return APIResponse.respond(
                {"message": "Items are required to create a carton"}, 400
            )

        new_carton = None
        barcode_str = None
        for attempt in range(5):
            existing_cartons = TicketCarton.query.filter_by(ticket_id=ticket_id).all()
            existing_barcodes = {c.barcode for c in existing_cartons}
            for obj in db.session.new:
                if isinstance(obj, TicketCarton):
                    existing_barcodes.add(obj.barcode)

            prefix = "BLK" if any(b.startswith(f"BLK-{ticket_id}-") for b in existing_barcodes) else "BLK"

            next_num = 1
            while True:
                candidate_barcode = f"{prefix}-{ticket_id}-{next_num:04d}"
                if candidate_barcode not in existing_barcodes:
                    if not TicketCarton.query.filter_by(barcode=candidate_barcode).first():
                        barcode_str = candidate_barcode
                        break
                next_num += 1

            new_carton = TicketCarton(
                ticket_id=ticket_id, barcode=barcode_str, created_by=user_id
            )
            db.session.add(new_carton)
            try:
                db.session.flush()
                break
            except Exception:
                db.session.rollback()
                new_carton = None
                if attempt == 4:
                    raise

        for item in items:
            ticket_sku_id = item.get("ticket_sku_id")
            sku_id = item.get("sku_id")
            qty = item.get("qty", 0)

            if not ticket_sku_id and sku_id:
                from core.models.Project.Ticket_sku import TicketSku

                tsku = TicketSku.query.filter_by(
                    ticket_id=ticket_id, sku_id=sku_id
                ).first()
                if not tsku:
                    tsku = TicketSku(ticket_id=ticket_id, sku_id=sku_id, qty=0)
                    db.session.add(tsku)
                    db.session.flush()
                ticket_sku_id = tsku.id

            if not ticket_sku_id:
                return APIResponse.respond(
                    {"message": "Invalid item mapping, missing SKU ID"}, 400
                )

            carton_item = TicketCartonItem(
                carton_id=new_carton.id, ticket_sku_id=ticket_sku_id, qty=qty
            )
            db.session.add(carton_item)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Carton created",
                "barcode": barcode_str,
                "carton_id": new_carton.id,
            },
            201,
        )
    except Exception as e:
        current_app.logger.exception(e)
        return HDCoError.server_error(rollback_db=True, error=e)


@Blinkit_file_processing_resources.route("/cartons/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def get_cartons(user_id, user_role, ticket_id):
    try:
        from sqlalchemy.orm import joinedload
        from core.models.Project.Ticket_sku import TicketSku

        cartons = (
            TicketCarton.query.filter_by(ticket_id=ticket_id)
            .options(
                joinedload(TicketCarton.items)
                .joinedload(TicketCartonItem.ticket_sku)
                .joinedload(TicketSku.sku)
            )
            .all()
        )
        result = []
        for c in cartons:
            items_data = []
            for i in c.items:
                items_data.append(
                    {
                        "id": i.id,
                        "ticket_sku_id": i.ticket_sku_id,
                        "qty": i.qty,
                        "sku_name": (
                            i.ticket_sku.sku.sku
                            if i.ticket_sku and i.ticket_sku.sku
                            else None
                        ),
                        "product_name": (
                            i.ticket_sku.sku.name
                            if i.ticket_sku and i.ticket_sku.sku
                            else ""
                        ),
                        "mrp": (
                            i.ticket_sku.sku.mrp
                            if i.ticket_sku and i.ticket_sku.sku
                            else ""
                        ),
                        "barcode": (
                            i.ticket_sku.sku.barcode
                            if i.ticket_sku and i.ticket_sku.sku
                            else ""
                        ),
                        "item_code": (
                            i.ticket_sku.sku.blinkit_item_code
                            if i.ticket_sku and i.ticket_sku.sku
                            else ""
                        ),
                    }
                )
            result.append(
                {
                    "id": c.id,
                    "barcode": c.barcode,
                    "is_scanned": c.is_scanned,
                    "scanned_at": (
                        c.scanned_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                        if c.scanned_at
                        else None
                    ),
                    "created_at": (
                        c.created_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                        if c.created_at
                        else None
                    ),
                    "items": items_data,
                }
            )
        return APIResponse.respond({"data": result}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
