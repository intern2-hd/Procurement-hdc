from core import db
import os
from uuid import uuid4
import pandas as pd
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, current_app, request, jsonify, send_file
from werkzeug.utils import secure_filename
import io
from openpyxl import Workbook
from datetime import datetime

from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    upload_file_by_id,
)
from core.libs.helpers import get_ist_now, safe_filename
from core.models.product.product import Product
from core.models.Project.Ticket import Ticket
from core.models.Project.MyntraSjit_file import (
    MyntraSjitFile,
    MyntraSjitFileItem,
    MyntraSjitCartonLabel,
)
from core.models.Project.States import State

MyntraSjit_file_processing_resources = Blueprint(
    "MyntraSjit_file_processing_resources", __name__
)


def allowed_file(filename):
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS",
        {"xlsx", "xls", "csv"},
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


def parse_myntra_sjit_excel(file_path):
    try:
        ext = file_path.rsplit(".", 1)[1].lower() if "." in file_path else "xlsx"
        if ext == "csv":
            try:
                df = pd.read_csv(file_path)
            except Exception:
                df = pd.read_csv(file_path, sep="\t")
        elif ext in ["xlsx", "xls"]:
            try:
                df = pd.read_excel(file_path)
            except Exception as excel_err:
                print(
                    f"Standard Excel read failed: {excel_err}, retrying with fallbacks..."
                )
                try:
                    df = pd.read_excel(file_path, engine="openpyxl")
                except Exception:
                    try:
                        df = pd.read_csv(file_path, sep="\t")
                    except Exception:
                        raise excel_err
        else:
            df = pd.read_excel(file_path)

        # Clean column names to find exact matches
        columns_map = {}
        for col in df.columns:
            normalized = str(col).strip().lower()
            columns_map[normalized] = col

        items = []
        for index, row in df.iterrows():
            style_id_raw = (
                row.get(columns_map.get("style id"))
                if columns_map.get("style id")
                else row.get(columns_map.get("style_id"))
            )
            sku_code_raw = (
                row.get(columns_map.get("sku code"))
                if columns_map.get("sku code")
                else row.get(columns_map.get("sku_code"))
            )
            qty_raw = (
                row.get(columns_map.get("quantity"))
                if columns_map.get("quantity")
                else row.get(columns_map.get("qty"))
            )

            style_id = str(style_id_raw).strip() if pd.notna(style_id_raw) else None
            sku_code = str(sku_code_raw).strip() if pd.notna(sku_code_raw) else None

            try:
                quantity = int(qty_raw) if pd.notna(qty_raw) else 0
            except:
                quantity = 0

            # Optional/Extracted columns
            def get_str(key):
                val = row.get(columns_map.get(key))
                return str(val).strip() if pd.notna(val) else None

            def get_float(key):
                val = row.get(columns_map.get(key))
                try:
                    return float(val) if pd.notna(val) else 0.0
                except:
                    return 0.0

            vendor_article_no = get_str("vendor article no") or get_str(
                "vendor_article_no"
            )
            vendor_article_name = get_str("vendor article name") or get_str(
                "vendor_article_name"
            )
            size = get_str("size")
            gender = get_str("gender")
            brand_name = get_str("brand name") or get_str("brand_name")
            article_type_name = get_str("article type name") or get_str(
                "article_type_name"
            )
            hsn_code = get_str("hsn code") or get_str("hsn_code")
            source_wh = get_str("source wh") or get_str("source_wh")
            destination_wh = get_str("destination wh") or get_str("destination_wh")

            mrp = get_float("mrp")
            list_price = get_float("list price") or get_float("list_price")
            landed_price = get_float("landed price") or get_float("landed_price")
            igst_rate = get_float("igst rate") or get_float("igst_rate")
            igst_amount = get_float("igst amount") or get_float("igst_amount")
            unit_cost = get_float("unit cost") or get_float("unit_cost")

            if style_id or sku_code:
                items.append({
                    "style_id": style_id,
                    "sku_code": sku_code,
                    "quantity": quantity,
                    "vendor_article_no": vendor_article_no,
                    "vendor_article_name": vendor_article_name,
                    "size": size,
                    "gender": gender,
                    "brand_name": brand_name,
                    "article_type_name": article_type_name,
                    "hsn_code": hsn_code,
                    "source_wh": source_wh,
                    "destination_wh": destination_wh,
                    "mrp": mrp,
                    "list_price": list_price,
                    "landed_price": landed_price,
                    "igst_rate": igst_rate,
                    "igst_amount": igst_amount,
                    "unit_cost": unit_cost
                })
        return items
    except Exception as e:
        print(f"Error parsing Myntra-Sjit excel: {e}")
        return []


@MyntraSjit_file_processing_resources.route(
    "/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_myntra_sjit_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    print("file sjit", file)
    ext_order_no = request.form.get("external_order_number")

    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond(
            {
                "message": "Invalid file format. Please upload an Excel sheet (.xlsx, .xls) or CSV."
            },
            400,
        )

    try:
        # OneDrive setup
        token = get_token()
        folder_id = f"myntra_sjit_files/ticket_{ticket_id}/file_path"

        original_filename = secure_filename(file.filename)
        ext = original_filename.rsplit(".", 1)[1].lower()
        clean_name = original_filename.rsplit(".", 1)[0]
        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Parse local Excel file before uploading
        rows = parse_myntra_sjit_excel(temp_path)

        if not rows:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return APIResponse.respond(
                {"message": "No valid items found in the Excel sheet. Check headers."},
                400,
            )

        # Validate: unit_cost is required for all items
        missing_unit_cost = [
            r.get("sku_code") or r.get("style_id") or f"Row {i+1}"
            for i, r in enumerate(rows)
            if not r.get("unit_cost")
        ]
        if missing_unit_cost:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return APIResponse.respond(
                {
                    "message": "Unit Cost is required for all items. Missing for: "
                    + ", ".join(str(x) for x in missing_unit_cost[:10])
                    + (" and more..." if len(missing_unit_cost) > 10 else "")
                },
                400,
            )

        # Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # Use filename as fallback for external_order_number if not passed
        final_ext_no = ext_order_no if ext_order_no else clean_name

        # Create file record
        myntra_file = MyntraSjitFile(
            ticket_id=ticket_id,
            external_order_number=final_ext_no,
            file_path=view_url,
            original_filename=original_filename,
            uploaded_by=user_id,
        )

        db.session.add(myntra_file)
        db.session.flush()

        mapped_count = 0
        unmapped_count = 0

        # Create file items
        for r in rows:
            # Look up product by myntra_sjit_style_id or by sku code
            product = None
            if r["style_id"]:
                product = Product.query.filter_by(
                    myntra_sjit_style_id=r["style_id"]
                ).first()
            if not product and r["sku_code"]:
                product = Product.query.filter_by(sku=r["sku_code"]).first()

            mapping_status = "mapped" if product else "unmapped"
            if product:
                mapped_count += 1
            else:
                unmapped_count += 1

            item = MyntraSjitFileItem(
                file_id=myntra_file.id,
                sku_id=product.id if product else None,
                style_id=r["style_id"],
                sku_code=r["sku_code"],
                quantity=r["quantity"],
                vendor_article_no=r["vendor_article_no"],
                vendor_article_name=r["vendor_article_name"],
                size=r["size"],
                gender=r["gender"],
                brand_name=r["brand_name"],
                article_type_name=r["article_type_name"],
                hsn_code=r["hsn_code"],
                source_wh=r["source_wh"],
                destination_wh=r["destination_wh"],
                mrp=r["mrp"],
                list_price=r["list_price"],
                landed_price=r["landed_price"],
                igst_rate=r["igst_rate"],
                igst_amount=r["igst_amount"],
                unit_cost=r["unit_cost"]
            )
            db.session.add(item)

        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond(
            {
                "file_id": myntra_file.id,
                "file_url": get_sas_url(view_url),
                "rows_inserted": len(rows),
                "mapped_count": mapped_count,
                "unmapped_count": unmapped_count,
                "external_order_number": myntra_file.external_order_number,
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        if "temp_path" in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/get/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_myntra_sjit_files(user_id, user_role, ticket_id):
    try:
        files = (
            MyntraSjitFile.query.filter_by(ticket_id=ticket_id)
            .order_by(MyntraSjitFile.id.desc())
            .all()
        )

        response = []
        for f in files:
            total_items = f.items.count()
            mapped_items = f.items.filter(MyntraSjitFileItem.sku_id != None).count()
            unmapped_items = total_items - mapped_items

            carton_labels = []
            if f.cartoon_label_path:
                carton_labels.append(
                    {
                        "id": "legacy",
                        "path": get_sas_url(f.cartoon_label_path),
                        "filename": f.cartoon_label_filename,
                    }
                )
            for label in f.carton_labels.all():
                carton_labels.append(
                    {
                        "id": label.id,
                        "path": get_sas_url(label.cartoon_label_path),
                        "filename": label.cartoon_label_filename,
                    }
                )

            response.append(
                {
                    "file_id": f.id,
                    "external_order_number": f.external_order_number,
                    "original_filename": f.original_filename,
                    "file_url": get_sas_url(f.file_path),
                    "uploaded_at": f.uploaded_at.isoformat() if f.uploaded_at else None,
                    "total_items": total_items,
                    "mapped_items": mapped_items,
                    "unmapped_items": unmapped_items,
                    "vinculum_invoice_number": f.vinculum_invoice_number,
                    "vinculum_file_path": get_sas_url(f.vinculum_file_path),
                    "vinculum_file_filename": f.vinculum_file_filename,
                    "cartoon_label_path": get_sas_url(f.cartoon_label_path),
                    "cartoon_label_filename": f.cartoon_label_filename,
                    "carton_labels": carton_labels,
                    "packing_list_path": get_sas_url(f.packing_list_path),
                    "packing_list_filename": f.packing_list_filename,
                    "packing_instruction_note": f.packing_instruction_note,
                }
            )
        return APIResponse.respond(response, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@MyntraSjit_file_processing_resources.route(
    "/file-details/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_myntra_sjit_file_details(user_id, user_role, file_id):
    try:
        file = MyntraSjitFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)

        items_response = []
        for item in file.items.all():
            product = item.product
            items_response.append(
                {
                    "id": item.id,
                    "style_id": item.style_id,
                    "sku_code": item.sku_code,
                    "quantity": item.quantity,
                    "vendor_article_no": item.vendor_article_no,
                    "vendor_article_name": item.vendor_article_name,
                    "size": item.size,
                    "gender": item.gender,
                    "brand_name": item.brand_name,
                    "article_type_name": item.article_type_name,
                    "hsn_code": item.hsn_code,
                    "source_wh": item.source_wh,
                    "destination_wh": item.destination_wh,
                    "mrp": item.mrp,
                    "list_price": item.list_price,
                    "landed_price": item.landed_price,
                    "igst_rate": item.igst_rate,
                    "igst_amount": item.igst_amount,
                    # Product details
                    "sku_id": product.id if product else None,
                    "sku_name": product.sku if product else None,
                    "barcode": product.barcode if product else None,
                    "image_url": safe_image_url(product.image_url) if product else None,
                    "category": product.category if product else None,
                }
            )

        carton_labels = []
        if file.cartoon_label_path:
            carton_labels.append(
                {
                    "id": "legacy",
                    "path": get_sas_url(file.cartoon_label_path),
                    "filename": file.cartoon_label_filename,
                }
            )
        for label in file.carton_labels.all():
            carton_labels.append(
                {
                    "id": label.id,
                    "path": get_sas_url(label.cartoon_label_path),
                    "filename": label.cartoon_label_filename,
                }
            )

        response = {
            "file_id": file.id,
            "external_order_number": file.external_order_number,
            "original_filename": file.original_filename,
            "file_url": get_sas_url(file.file_path),
            "uploaded_at": file.uploaded_at.isoformat() if file.uploaded_at else None,
            "items": items_response,
            "vinculum_invoice_number": file.vinculum_invoice_number,
            "vinculum_file_path": get_sas_url(file.vinculum_file_path),
            "vinculum_file_filename": file.vinculum_file_filename,
            "cartoon_label_path": get_sas_url(file.cartoon_label_path),
            "cartoon_label_filename": file.cartoon_label_filename,
            "carton_labels": carton_labels,
            "packing_list_path": get_sas_url(file.packing_list_path),
            "packing_list_filename": file.packing_list_filename,
            "packing_instruction_note": file.packing_instruction_note,
        }
        return APIResponse.respond(response, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@MyntraSjit_file_processing_resources.route(
    "/generate-excel/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_myntra_sjit_excel(user_id, user_role, file_id):
    try:
        # 1. Fetch file
        file = MyntraSjitFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        # 2. Fetch ticket
        ticket = Ticket.query.get(file.ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # 3. Fetch State and Customer Code
        customer_code = ""
        ship_to_name = "HAIRDRAMACO INDIA PVT.LTD."
        ship_address_1 = ""
        ship_address_2 = ""
        ship_phone = ticket.customer_phone or "9974406267"
        ship_email = "manali@hairdramacompany.com"
        ship_country = "India"
        ship_state = ""
        ship_city = ticket.shipped_to_city or ""
        ship_pincode = ticket.customer_pincode or ""

        if ticket.shipped_to_state_id:
            state = State.query.get(ticket.shipped_to_state_id)
            if state:
                if state.myntra_customer_code:
                    customer_code = state.myntra_customer_code
                ship_state = state.state_name

        # Apply state-specific address overrides
        state_name_lower = ship_state.strip().lower() if ship_state else ""
        if "haryana" in state_name_lower:
            ship_to_name = "HAIRDRAMACO INDIA PVT.LTD."
            ship_address_1 = "Khasra No. 14//6,7,13,14,15,17,18,23,24,2516/"
            ship_address_2 = "/1,2,9,10,1112/1, 17//3,4,5,6,7,8,11/2,12,13,14,,15, Village Binola, Tehsil Manesar"
            ship_city = "Gurgaon"
            ship_state = "Haryana"
            ship_pincode = "122413"
        elif "karnataka" in state_name_lower:
            ship_to_name = "HAIRDRAMACO INDIA PVT.LTD."
            ship_address_1 = (
                "Survey Numbers 231, 232 and 233, Soukya Road, Samethanahalli Village"
            )
            ship_address_2 = "Anugondanahalli Hobli, Hoskote Taluk, Bangalore, 560067"
            ship_city = "Bangalore"
            ship_state = "Karnataka"
            ship_pincode = "560067"
        elif "west bengal" in state_name_lower or "bengal" in state_name_lower:
            ship_to_name = "HAIRDRAMACO INDIA PVT.LTD."
            ship_address_1 = (
                "L.R Dag No- 174,175,176,177,178,179,180,181,182, 185,186,187,"
            )
            ship_address_2 = (
                "L.R Khatian no.- 5820,J.L No.11, mouza- Belumilki, P.S.- Serampore, Pearapur Gram Panchayat"
            )
            ship_city = "kolkata"
            ship_state = "West Bengal"
            ship_pincode = "712223"
        elif "maharashtra" in state_name_lower or ticket.shipped_to_state_id == 14:
            ship_to_name = "HAIRDRAMACO INDIA PVT.LTD."
            ship_address_1 = "Ksquare Industrial Park, Warehouse 4, Before Padgha Toll naka, Nashik-Mumbai Highway,"
            ship_address_2 = "Near Pushkar Mela Hotel Rahul Narkhede, Padgha-Bhiwandi"
            ship_city = "Bhiwandi"
            ship_state = "Maharashtra"
            ship_pincode = "421101"
        else:
            # Fallback to ticket details
            ship_to_name = ticket.customer_name or "HAIRDRAMACO INDIA PVT.LTD."
            raw_address = ticket.customer_address or ""
            # Split address into Address 1 & Address 2
            address_lines = [x.strip() for x in raw_address.split("\n") if x.strip()]
            ship_address_1 = address_lines[0] if len(address_lines) > 0 else raw_address
            ship_address_2 = (
                ", ".join(address_lines[1:]) if len(address_lines) > 1 else ""
            )

        # 4. Fetch file items
        items = MyntraSjitFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found"}, 400)

        # 5. Create Excel Workbook
        wb = Workbook()
        ws = wb.active
        ws.title = "Myntra Sjit Orders"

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

        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku = product.sku if product else (item.sku_code or "")

            ws.append([
                file.external_order_number or "",  # External Order Number
                "Prepaid",                         # Order Type
                "HAIR",                            # Order Owner
                "INR",                             # Order Currency
                customer_code,                     # Customer Code
                "Offline Orders",                  # Site Location
                "",                                # Customer_TinNo
                "",                                # Discount Code
                "",                                # Discount Amt
                "",                                # Address Type
                ship_to_name,                      # Ship To Name
                ship_address_1,                    # Ship Address 1
                ship_address_2,                    # Ship Address 2
                ship_phone,                        # Ship Phone1
                ship_email,                        # Ship Email1
                ship_country,                      # Ship Country
                ship_state,                        # Ship State
                ship_city,                         # Ship City
                ship_pincode,                      # Ship Pincode
                "YES",                             # Bill Address Same as Ship Address Flag
                "",                                # Bill To Name
                "",                                # Bill To Address 1
                "",                                # Bill To Address 2
                "",                                # Bill To Phone1
                "",                                # Bill To Email1
                "",                                # Bill To Country
                "",                                # Bill To State
                "",                                # Bill To City
                "",                                # Bill To Pincode
                "",                                # Disc Credit Coupan
                "",                                # Shipping Charges
                "",                                # Other Charge1
                "",                                # Other Charge2
                "",                                # Email Notification Flag
                "",                                # Source Wh Location
                "",                                # Is Hold
                "",                                # Payment Fees
                "",                                # Commissions
                "",                                # Shipping Fees
                "Confirmed",                       # Status
                order_date,                        # Order Date
                sku,                               # SKU
                "",                                # Alternate SKU Code
                item.quantity or 0,                # Order Qty
                "01",                              # UOM
                item.unit_cost if item.unit_cost else "",  # Unit Cost
                "",                                # Tax Percent
                "",                                # Discount Amount
                item.mrp if item.mrp else "",      # MRP
                "",                                # MFG Date
                "",                                # lineLevelUdf3
                "",                                # lineLevelUdf4
                "",                                # lineLevelUdf5
                "Normal",                          # Priority
            ])

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)

        filename = f"myntra-sjit-vinculum-{file.external_order_number or file_id}.xlsx"
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@MyntraSjit_file_processing_resources.route(
    "/update-file/<int:file_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def update_myntra_sjit_file(user_id, user_role, file_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        myntra_file = MyntraSjitFile.query.get(file_id)
        if not myntra_file:
            return APIResponse.respond({"message": "Record not found"}, 404)

        token = get_token()
        folder_id = (
            f"myntra_sjit_files/ticket_{myntra_file.ticket_id}/original_filename"
        )

        original_filename = secure_filename(file.filename)
        ext = original_filename.rsplit(".", 1)[1].lower()
        clean_name = original_filename.rsplit(".", 1)[0]
        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        rows = parse_myntra_sjit_excel(temp_path)
        if not rows:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return APIResponse.respond(
                {"message": "No valid items found in the Excel sheet"}, 400
            )

        # Upload replacement
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        # Clean old items
        MyntraSjitFileItem.query.filter_by(file_id=file_id).delete()

        mapped_count = 0
        unmapped_count = 0

        # Add new items
        for r in rows:
            product = None
            if r["style_id"]:
                product = Product.query.filter_by(
                    myntra_sjit_style_id=r["style_id"]
                ).first()
            if not product and r["sku_code"]:
                product = Product.query.filter_by(sku=r["sku_code"]).first()

            mapping_status = "mapped" if product else "unmapped"
            if product:
                mapped_count += 1
            else:
                unmapped_count += 1

            item = MyntraSjitFileItem(
                file_id=file_id,
                sku_id=product.id if product else None,
                style_id=r["style_id"],
                sku_code=r["sku_code"],
                quantity=r["quantity"],
                vendor_article_no=r["vendor_article_no"],
                vendor_article_name=r["vendor_article_name"],
                size=r["size"],
                gender=r["gender"],
                brand_name=r["brand_name"],
                article_type_name=r["article_type_name"],
                hsn_code=r["hsn_code"],
                source_wh=r["source_wh"],
                destination_wh=r["destination_wh"],
                mrp=r["mrp"],
                list_price=r["list_price"],
                landed_price=r["landed_price"],
                igst_rate=r["igst_rate"],
                igst_amount=r["igst_amount"],
                unit_cost=r["unit_cost"]
            )
            db.session.add(item)

        # Update metadata
        myntra_file.file_path = view_url
        myntra_file.original_filename = original_filename
        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond({"message": "File updated successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        if "temp_path" in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


# =========================================================
# SCHEMA ENSURE & METADATA/LABELS API
# =========================================================


def ensure_schema():
    try:
        # Check existing columns
        result = db.session.execute(
            db.text(
                "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'myntra_sjit_files'"
            )
        )
        existing_columns = [row[0].lower() for row in result.fetchall()]

        # Columns to verify
        new_cols = {
            "vinculum_invoice_number": "VARCHAR(100) NULL",
            "vinculum_file_path": "VARCHAR(500) NULL",
            "vinculum_file_filename": "VARCHAR(300) NULL",
            "cartoon_label_path": "VARCHAR(500) NULL",
            "cartoon_label_filename": "VARCHAR(300) NULL",
            "packing_list_path": "VARCHAR(500) NULL",
            "packing_list_filename": "VARCHAR(300) NULL",
            "packing_instruction_note": (
                "TEXT NULL"
                if os.getenv("DBVARIANT", "").lower() == "postgres"
                else "NVARCHAR(MAX) NULL"
            ),
        }

        altered = False
        for col_name, col_type in new_cols.items():
            if col_name.lower() not in existing_columns:
                print(f"Adding column {col_name} to myntra_sjit_files table...")
                db.session.execute(
                )
            db.session.commit()
            print("DB Schema checks passed, altered columns successfully.")

        # Ensure new table exists
        MyntraSjitCartonLabel.__table__.create(db.engine, checkfirst=True)
    except Exception as e:
        print(f"Error checking/adding columns to myntra_sjit_files: {e}")


_schema_ensured = False


@MyntraSjit_file_processing_resources.before_request
def init_myntra_sjit_db():
    global _schema_ensured
    if not _schema_ensured:
        ensure_schema()
        _schema_ensured = True


@MyntraSjit_file_processing_resources.route(
    "/update-metadata/<int:file_id>", methods=["POST", "PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def update_myntra_sjit_metadata(user_id, user_role, file_id):
    try:
        file_rec = MyntraSjitFile.query.get(file_id)
        if not file_rec:
            return APIResponse.respond({"message": "File not found"}, 404)

        data = request.get_json()
        if "vinculum_invoice_number" in data:
            file_rec.vinculum_invoice_number = data["vinculum_invoice_number"]
        if "packing_instruction_note" in data:
            file_rec.packing_instruction_note = data["packing_instruction_note"]

        db.session.commit()
        return APIResponse.respond({"message": "Metadata updated successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/upload-cartoon-label/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_myntra_sjit_cartoon_label(user_id, user_role, file_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    try:
        file_rec = MyntraSjitFile.query.get(file_id)
        if not file_rec:
            return APIResponse.respond({"message": "Record not found"}, 404)

        token = get_token()
        folder_id = (
            f"myntra_sjit_carton_labels/ticket_{file_rec.ticket_id}/cartoon_label_path"
        )

        original_filename = secure_filename(file.filename)
        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else "pdf"
        )
        clean_name = (
            original_filename.rsplit(".", 1)[0]
            if "." in original_filename
            else "cartoon_label"
        )
        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        new_label = MyntraSjitCartonLabel(
            file_id=file_id,
            cartoon_label_path=view_url,
            cartoon_label_filename=original_filename,
        )
        db.session.add(new_label)
        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond(
            {
                "message": "Carton label uploaded successfully",
                "cartoon_label_path": get_sas_url(view_url),
                "cartoon_label_filename": original_filename,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        if "temp_path" in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/delete-cartoon-label/<int:label_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def delete_myntra_sjit_cartoon_label(user_id, user_role, label_id):
    try:
        label = MyntraSjitCartonLabel.query.get(label_id)
        if not label:
            return APIResponse.respond({"message": "Label not found"}, 404)

        db.session.delete(label)
        db.session.commit()
        return APIResponse.respond(
            {"message": "Carton label deleted successfully"}, 200
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/upload-packing-list/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_myntra_sjit_packing_list(user_id, user_role, file_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    try:
        file_rec = MyntraSjitFile.query.get(file_id)
        if not file_rec:
            return APIResponse.respond({"message": "Record not found"}, 404)

        token = get_token()
        folder_id = f"myntra_sjit_files/ticket_{file_rec.ticket_id}/packing_list_path"

        original_filename = secure_filename(file.filename)
        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else "pdf"
        )
        clean_name = (
            original_filename.rsplit(".", 1)[0]
            if "." in original_filename
            else "packing_list"
        )
        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        file_rec.packing_list_path = view_url
        file_rec.packing_list_filename = original_filename
        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond(
            {
                "message": "Packing list uploaded successfully",
                "packing_list_path": get_sas_url(view_url),
                "packing_list_filename": original_filename,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        if "temp_path" in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/upload-vinculum-file/<int:file_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_myntra_sjit_vinculum_file(user_id, user_role, file_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    try:
        file_rec = MyntraSjitFile.query.get(file_id)
        if not file_rec:
            return APIResponse.respond({"message": "Record not found"}, 404)

        token = get_token()
        folder_id = f"myntra_sjit_files/ticket_{file_rec.ticket_id}/vinculum_file_path"

        original_filename = secure_filename(file.filename)
        ext = (
            original_filename.rsplit(".", 1)[1].lower()
            if "." in original_filename
            else "xlsx"
        )
        clean_name = (
            original_filename.rsplit(".", 1)[0]
            if "." in original_filename
            else "vinculum_file"
        )
        unique_name = f"{clean_name}_{uuid4().hex[:6]}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )
        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

        file_rec.vinculum_file_path = view_url
        file_rec.vinculum_file_filename = original_filename
        db.session.commit()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        return APIResponse.respond(
            {
                "message": "Vinculum file uploaded successfully",
                "vinculum_file_path": get_sas_url(view_url),
                "vinculum_file_filename": original_filename,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        if "temp_path" in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        return HDCoError.server_error(rollback_db=True, error=e)


@MyntraSjit_file_processing_resources.route(
    "/carton-labels/view-all/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def view_all_myntra_sjit_carton_labels(user_id, user_role, file_id):
    try:
        from pypdf import PdfReader, PdfWriter
        from PIL import Image
        import requests
        from core.libs.azure_blob import download_blob_bytes

        file_rec = MyntraSjitFile.query.get(file_id)
        if not file_rec:
            return APIResponse.respond({"message": "File record not found"}, 404)

        labels = []
        if file_rec.cartoon_label_path:
            labels.append({
                "path": file_rec.cartoon_label_path,
                "filename": file_rec.cartoon_label_filename or "carton_label_1.pdf"
            })
        for cl in file_rec.carton_labels.all():
            if cl.cartoon_label_path:
                labels.append({
                    "path": cl.cartoon_label_path,
                    "filename": cl.cartoon_label_filename or f"carton_label_{cl.id}.pdf"
                })

        if not labels:
            return APIResponse.respond({"message": "No carton labels found"}, 404)

        writer = PdfWriter()
        total_pages = 0

        for label in labels:
            path = label["path"]
            file_bytes = None

            # 1. Try Azure Blob download
            try:
                file_bytes = download_blob_bytes(path)
            except Exception:
                pass

            # 2. Try HTTP download via requests
            if not file_bytes:
                try:
                    target_url = get_sas_url(path) if not path.startswith("http") else path
                    if not target_url.startswith("http"):
                        target_url = get_sas_url(path)
                    resp = requests.get(target_url, timeout=15)
                    if resp.status_code == 200:
                        file_bytes = resp.content
                except Exception as req_err:
                    print(f"Failed to fetch carton label {label['filename']}: {req_err}")

            if not file_bytes:
                continue

            # Check if PDF or Image
            try:
                reader = PdfReader(io.BytesIO(file_bytes))
                for page in reader.pages:
                    writer.add_page(page)
                    total_pages += 1
            except Exception:
                try:
                    img = Image.open(io.BytesIO(file_bytes))
                    if img.mode in ("RGBA", "P"):
                        img = img.convert("RGB")
                    img_pdf_io = io.BytesIO()
                    img.save(img_pdf_io, format="PDF")
                    img_pdf_io.seek(0)
                    img_reader = PdfReader(img_pdf_io)
                    for page in img_reader.pages:
                        writer.add_page(page)
                        total_pages += 1
                except Exception as img_err:
                    print(f"Failed to process {label['filename']} as image/pdf: {img_err}")

        if total_pages == 0:
            return APIResponse.respond({"message": "Failed to compile carton labels into PDF"}, 500)

        output = io.BytesIO()
        writer.write(output)
        output.seek(0)

        order_no = file_rec.external_order_number or f"PO_{file_rec.id}"
        return send_file(
            output,
            mimetype="application/pdf",
            as_attachment=False,
            download_name=f"Carton_Labels_{order_no}.pdf"
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)



