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
from core.models.Project.HamleysStores import HamleysStore
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Notification_ticket import TicketNotification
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


def resolve_hamleys_store_and_location(header_info, original_filename="", page1_text=""):
    """
    Intelligently identifies the HamleysStore, destination State, and destination City
    from extracted PO header, delivery address, GST number, filename, and page text.
    Returns: (HamleysStore object or None, State object or None, city_name or None)
    """
    all_stores = HamleysStore.query.all()
    all_states = State.query.all()

    combined_text = f"{original_filename} {header_info.get('store_name') or ''} {header_info.get('ship_address') or ''} {page1_text or ''}".lower()
    gst_no = str(header_info.get("gst_no") or "").strip()

    STORE_KEYWORDS = [
        ("1000082_JWD", ["jwd", "jio world drive", "jwd mumbai", "bandra kurla", "bkc"]),
        ("1000082_PAL", ["palladium", "high street phoenix", "lower parel"]),
        ("1000053", ["hamleys play", "hamleysplay"]),
        ("1000096", ["mall of asia", "mallofasia", "yelahanka"]),
        ("1000080", ["pmc bangalore", "pmc banglore", "phoenix market city bangalore", "phoenix marketcity bangalore", "whitefield"]),
        ("1000078_EXP", ["express avenue", "royapettah"]),
        ("1000078_PMC", ["pmc chennai", "phoenix market city chennai", "phoenix marketcity chennai", "velachery"]),
        ("1000057", ["elante", "chandigarh"]),
        ("1000054", ["ambience mall - v", "ambience mall v", "vasant kunj", "vasantkunj", "avk"]),
        ("1000085", ["ambience mall gur", "ambience gurgaon", "ambience gurugram", "gurugram"]),
        ("1000055", ["select city", "selectcity", "saket", "select citywalk", "select city walk"]),
        ("1000059", ["mall of india", "noida", "sector 18"]),
        ("1000065", ["hyd", "hyderabad", "inorbit hyd", "sarath city"]),
        ("1000071", ["south city", "southcity", "kolkata"]),
        ("1000081", ["hsr", "hsr layout", "hsrlayout"]),
    ]

    matched_store = None

    # 1. Match by keyword fingerprints (with state awareness)
    gst_prefix = gst_no[:2] if len(gst_no) >= 2 else ""

    for key, kws in STORE_KEYWORDS:
        if any(kw in combined_text for kw in kws):
            if key == "1000082_JWD":
                matched_store = next((s for s in all_stores if "jwd" in (s.store_name or "").lower()), None)
            elif key == "1000082_PAL":
                # Only match Mumbai Palladium if it's NOT Ahmedabad / Gujarat (GST 24)
                if gst_prefix == "24" or "ahmedabad" in combined_text or "gujarat" in combined_text:
                    matched_store = next((s for s in all_stores if "play" in (s.store_name or "").lower() or ("palladium" in (s.store_name or "").lower() and ("gj" in (s.store_name or "").lower() or s.id == 3))), None)
                else:
                    matched_store = next((s for s in all_stores if "palladium" in (s.store_name or "").lower() and "play" not in (s.store_name or "").lower()), None)
            elif key == "1000053":
                matched_store = next((s for s in all_stores if "play" in (s.store_name or "").lower() or s.id == 3 or s.store_code == "1000053"), None)
            elif key == "1000078_EXP":
                matched_store = next((s for s in all_stores if "express" in (s.store_name or "").lower()), None)
            elif key == "1000078_PMC":
                matched_store = next((s for s in all_stores if "pmc chennai" in (s.store_name or "").lower() or s.id == 8), None)
            else:
                matched_store = next((s for s in all_stores if s.store_code == key), None)
            if matched_store:
                break

    # 2. Check direct store code if present
    if not matched_store:
        for store in all_stores:
            if store.store_code and store.store_code in combined_text:
                matched_store = store
                break

    # 3. Fuzzy store name check against existing stores
    if not matched_store:
        for store in all_stores:
            s_name = (store.store_name or "").lower()
            clean_s_name = re.sub(r"^(?:rbl|rlhl)[\s\-_]+(?:hamleys[\s\-_]*)?", "", s_name).strip()
            if clean_s_name and clean_s_name in combined_text:
                matched_store = store
                break

    # 4. Resolve City and State
    GST_STATE_MAP = {
        "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
        "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
        "09": "Uttar Pradesh", "10": "Bihar", "18": "Assam", "19": "West Bengal",
        "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
        "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "32": "Kerala",
        "33": "Tamil Nadu", "36": "Telangana", "37": "Andhra Pradesh"
    }

    matched_state = None
    if gst_no and len(gst_no) >= 2 and gst_no[:2] in GST_STATE_MAP:
        state_name = GST_STATE_MAP[gst_no[:2]]
        matched_state = next((s for s in all_states if s.state_name.lower() == state_name.lower()), None)

    COMMON_CITIES = [
        ("Mumbai", ["mumbai", "bombay", "thane", "lower parel", "bkc"]),
        ("Delhi", ["delhi", "new delhi", "saket", "vasant kunj"]),
        ("Gurgaon", ["gurgaon", "gurugram"]),
        ("Bangalore", ["bangalore", "bengaluru", "whitefield", "hsr"]),
        ("Chandigarh", ["chandigarh"]),
        ("Chennai", ["chennai", "madras", "velachery", "royapettah"]),
        ("Noida", ["noida"]),
        ("Kolkata", ["kolkata", "calcutta"]),
        ("Hyderabad", ["hyderabad", "secunderabad"]),
        ("Pune", ["pune"]),
        ("Ahmedabad", ["ahmedabad"]),
    ]

    matched_city = None
    for city_name, city_kws in COMMON_CITIES:
        if any(kw in combined_text for kw in city_kws):
            matched_city = city_name
            break

    if not matched_state:
        CITY_STATE_MAP = {
            "Mumbai": "Maharashtra", "Pune": "Maharashtra", "Delhi": "Delhi",
            "Gurgaon": "Haryana", "Bangalore": "Karnataka", "Chandigarh": "Chandigarh",
            "Chennai": "Tamil Nadu", "Noida": "Uttar Pradesh", "Kolkata": "West Bengal",
            "Hyderabad": "Telangana", "Ahmedabad": "Gujarat"
        }
        if matched_city and matched_city in CITY_STATE_MAP:
            s_name = CITY_STATE_MAP[matched_city]
            matched_state = next((s for s in all_states if s.state_name.lower() == s_name.lower()), None)

    if not matched_state:
        for s in all_states:
            if s.state_name.lower() in combined_text:
                matched_state = s
                break

    return matched_store, matched_state, matched_city


@Hamleys_file_processing_resources.route("/stores", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_all_hamleys_stores(user_id, user_role):
    """Returns list of all available Hamleys stores for mapping and selection."""
    try:
        stores = HamleysStore.query.order_by(HamleysStore.id).all()
        return APIResponse.respond([
            {
                "id": s.id,
                "store_name": s.store_name,
                "store_code": s.store_code,
                "gst_no": s.gst_no,
            }
            for s in stores
        ], 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Hamleys_file_processing_resources.route("/auto-create-po-ticket", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def auto_create_po_ticket(user_id, user_role):
    """
    Automated Hamleys PO Ingestion Endpoint:
    1. Validates and extracts PO data (PO No, Store, Line Items, Barcodes).
    2. Validates all line item barcodes against Product master.
       -> If any barcode is missing, stops and returns actionable error.
    3. Resolves Hamleys store, city, and state.
       -> If store is unresolvable, stops and returns actionable error.
    4. Creates Ticket (Bulk / Hamleys-Stores).
    5. Saves PO file to storage and creates HamleysFile.
    6. Populates HamleysFileItem table.
    7. Adds all unique SKUs to TicketSku table with aggregated quantities.
    8. Logs activity and returns detailed success summary.
    """
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify({
            "status": "error",
            "file_name": getattr(file, "filename", "Unknown"),
            "error_type": "NO_FILE",
            "message": "No file was uploaded.",
            "resolution": "Please choose a valid Hamleys PO PDF file to process."
        }), 400

    if not file.filename.lower().endswith(".pdf"):
        return jsonify({
            "status": "error",
            "file_name": file.filename,
            "error_type": "INVALID_FILE_FORMAT",
            "message": f"File '{file.filename}' is not a PDF file.",
            "resolution": "Hamleys PO automatic processing requires PDF format."
        }), 400

    owner_id = request.form.get("owner_id", type=int) or user_id
    deadline_date_str = request.form.get("deadline_date")
    assigned_department = request.form.get("assigned_department") or "collection"
    location = request.form.get("location") or "Ahmedabad"
    manual_store_id = request.form.get("manual_store_id", type=int)

    if deadline_date_str:
        try:
            deadline_date = datetime.strptime(deadline_date_str.strip(), "%Y-%m-%d").date()
        except Exception:
            deadline_date = (datetime.now() + timedelta(days=7)).date()
    else:
        deadline_date = (datetime.now() + timedelta(days=7)).date()

    # Save file temporarily for pdfplumber extraction
    ext = file.filename.rsplit(".", 1)[1].lower()
    unique_name = f"{uuid4().hex}.{ext}"
    temp_dir = os.path.join(os.getcwd(), "upload")
    os.makedirs(temp_dir, exist_ok=True)
    temp_path = os.path.join(temp_dir, unique_name)
    file.save(temp_path)

    try:
        extracted_data = extract_hamleys_po_data(temp_path)
        header_info = extracted_data.get("header", {})
        item_rows = extracted_data.get("items", [])

        # 1. Validate line items
        if not item_rows or len(item_rows) == 0:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return jsonify({
                "status": "error",
                "file_name": file.filename,
                "error_type": "NO_ITEMS_FOUND",
                "message": f"No item rows could be parsed from '{file.filename}'.",
                "resolution": "Ensure this PDF contains line items on page 2+ with Article Number, EAN barcode, and prices."
            }), 400

        # 2. Extract PO Number
        po_number = header_info.get("external_no")
        if not po_number:
            po_fn_match = re.search(r"\b(5\d{7,9})\b", file.filename)
            if po_fn_match:
                po_number = po_fn_match.group(1)
            else:
                po_fn_match2 = re.search(r"\b(\d{7,10})\b", file.filename)
                if po_fn_match2:
                    po_number = po_fn_match2.group(1)

        if not po_number:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return jsonify({
                "status": "error",
                "file_name": file.filename,
                "error_type": "PO_NUMBER_NOT_FOUND",
                "message": f"Could not find PO Number in '{file.filename}'.",
                "resolution": "Ensure the PDF header contains 'PO NO.: <number>' or include the PO number in the file name."
            }), 400

        # 3. Check for existing duplicate ticket (ignore completed, closed, or cancelled tickets)
        allow_reimport = request.form.get("allow_reimport", "false").lower() in ["true", "1"]
        if not allow_reimport:
            existing_file_items = HamleysFileItem.query.filter_by(external_order_number=str(po_number)).all()
            active_ticket = None
            for item in existing_file_items:
                if item.file and item.file.ticket_id:
                    t = db.session.get(Ticket, item.file.ticket_id)
                    if t:
                        t_status = (t.status or "").strip().lower()
                        t_state = (t.state or "").strip().lower()
                        # If the ticket is completed, closed, or cancelled, it is NOT an active duplicate
                        if t_status not in ["completed", "closed", "cancelled"] and t_state not in ["completed", "closed", "cancelled"]:
                            active_ticket = t
                            break

            if active_ticket:
                existing_ticket_id = active_ticket.project_id
                if os.path.exists(temp_path):
                    os.remove(temp_path)
                return jsonify({
                    "status": "error",
                    "file_name": file.filename,
                    "error_type": "DUPLICATE_PO",
                    "message": f"Hamleys PO #{po_number} is already active as Ticket #{existing_ticket_id} (Status: {active_ticket.status}).",
                    "resolution": f"Ticket #{existing_ticket_id} is currently active ({active_ticket.status}). Skip this file or click 'Import Anyway' to create a new ticket.",
                    "details": {
                        "po_number": str(po_number),
                        "existing_ticket_id": existing_ticket_id,
                        "existing_ticket_status": active_ticket.status,
                    }
                }), 400

        # 4. Validate all product barcodes against Product master
        missing_barcodes = []
        processed_rows = []

        for row in item_rows:
            ean = str(row.get("ean_code") or "").strip()
            art_no = str(row.get("article_no") or "").strip()

            prod = None
            if ean:
                prod = Product.query.filter(Product.barcode == ean).first()
                if not prod:
                    prod = Product.query.filter(db.func.trim(Product.barcode) == ean).first()
            if not prod and art_no:
                prod = Product.query.filter(Product.sku == art_no).first()
                if not prod:
                    prod = Product.query.filter(db.func.trim(Product.sku) == art_no).first()

            if not prod:
                missing_barcodes.append({
                    "ean_code": ean,
                    "article_no": art_no,
                    "qty": row.get("qty"),
                    "mrp": row.get("mrp")
                })
            else:
                def safe_float(v):
                    try:
                        return float(str(v).replace(",", "").strip()) if v else 0.0
                    except ValueError:
                        return 0.0

                base_cost = safe_float(row.get("base_cost"))
                raw_tax = row.get("tax_rate") or row.get("igst_percent")
                tax_rate = safe_float(raw_tax) if raw_tax is not None else 0.0
                if tax_rate <= 0:
                    tax_rate = 18.0
                tax_value = (base_cost * tax_rate) / 100.0
                final_unit_price = round(base_cost + tax_value, 2)
                qty_val = safe_float(row.get("qty"))
                mrp_val = safe_float(row.get("mrp"))

                processed_rows.append({
                    "product": prod,
                    "sku_id": prod.id,
                    "ean_code": ean,
                    "article_no": art_no,
                    "qty": qty_val,
                    "mrp": mrp_val,
                    "base_cost": base_cost,
                    "tax_rate": tax_rate,
                    "final_unit_price": final_unit_price,
                })

        if len(missing_barcodes) > 0:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            seen_eans = set()
            unique_missing = []
            for m in missing_barcodes:
                k = m["ean_code"] or m["article_no"]
                if k not in seen_eans:
                    seen_eans.add(k)
                    unique_missing.append(m)

            missing_desc = ", ".join([f"Barcode: {m['ean_code'] or 'N/A'} (Art: {m['article_no'] or 'N/A'})" for m in unique_missing[:3]])
            if len(unique_missing) > 3:
                missing_desc += f" and {len(unique_missing) - 3} more"

            return jsonify({
                "status": "error",
                "file_name": file.filename,
                "error_type": "PRODUCT_NOT_FOUND",
                "message": f"Product barcode(s) in '{file.filename}' not found in Product Master: {missing_desc}",
                "resolution": "Please add or update the missing barcode in Product Master, then click Retry to process this file.",
                "details": {
                    "po_number": str(po_number),
                    "missing_count": len(unique_missing),
                    "missing_items": unique_missing
                }
            }), 400

        # 5. Resolve Store, City, and State
        matched_store = None
        matched_state = None
        matched_city = None
        is_new_store = False
        needs_customer_code = False  # True when state has no existing customer code

        # State-level Reliance Vinculum Customer Code map based on 2-digit GST prefix
        STATE_GST_CUSTOMER_CODE_MAP = {
            "33": "1000078",  # Tamil Nadu (Chennai)
            "27": "1000082",  # Maharashtra (Mumbai/Pune)
            "07": "1000055",  # Delhi
            "06": "1000085",  # Haryana (Gurgaon)
            "09": "1000059",  # Uttar Pradesh (Noida)
            "36": "1000065",  # Telangana (Hyderabad)
            "19": "1000071",  # West Bengal (Kolkata)
            "04": "1000057",  # Chandigarh
            "29": "1000080",  # Karnataka (Bangalore)
            "24": "1000053",  # Gujarat (Ahmedabad / Rajkot)
            "21": "1000135",  # Odisha (Bhubaneswar)
            "18": "1000139",  # Assam (Guwahati)
        }

        GST_STATE_NAME_MAP = {
            "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab",
            "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
            "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
            "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
            "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
            "16": "Tripura", "17": "Meghalaya", "18": "Assam",
            "19": "West Bengal", "20": "Jharkhand", "21": "Odisha",
            "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
            "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
            "32": "Kerala", "33": "Tamil Nadu", "36": "Telangana",
            "37": "Andhra Pradesh",
        }

        # Keep original PO store name for ticket project_name (even if manual store is picked)
        original_po_store_name = header_info.get("store_name") or ""

        if manual_store_id:
            matched_store = HamleysStore.query.get(manual_store_id)

        if not matched_store:
            matched_store, matched_state, matched_city = resolve_hamleys_store_and_location(
                header_info, original_filename=file.filename
            )

        if not matched_store:
            extracted_store_title = header_info.get("store_name")
            if extracted_store_title:
                # Check if this specific store title already exists
                existing = HamleysStore.query.filter(
                    HamleysStore.store_name.ilike(f"%{extracted_store_title}%")
                ).first()

                if existing:
                    matched_store = existing
                else:
                    site_code = header_info.get("site_code")
                    if not site_code and "ship_address" in header_info and "Site :" in str(header_info.get("ship_address", "")):
                        sm = re.search(r"Site\s*:\s*([A-Za-z0-9]+)", header_info["ship_address"])
                        if sm:
                            site_code = sm.group(1)

                    # Resolve customer code in priority order:
                    # 1. From existing store with same exact GSTIN
                    # 2. From any store in same state (GST prefix)
                    # 3. From STATE_GST_CUSTOMER_CODE_MAP
                    # 4. Flag as needs_customer_code if unknown state
                    inherited_code = None
                    gst_no_clean = (header_info.get("gst_no") or "").strip().upper()

                    if gst_no_clean:
                        # Priority 1: Same GSTIN store
                        same_gst_store = HamleysStore.query.filter_by(gst_no=gst_no_clean).filter(
                            HamleysStore.store_code != None, HamleysStore.store_code != ""
                        ).first()
                        if same_gst_store and same_gst_store.store_code:
                            inherited_code = same_gst_store.store_code
                        else:
                            gst_prefix = gst_no_clean[:2]
                            # Priority 2: Any store in same state (2-digit GST prefix)
                            same_state_stores = HamleysStore.query.filter(
                                HamleysStore.gst_no.ilike(f"{gst_prefix}%"),
                                HamleysStore.store_code != None,
                                HamleysStore.store_code != ""
                            ).all()
                            if same_state_stores:
                                inherited_code = same_state_stores[0].store_code
                            else:
                                # Priority 3: Hardcoded state-level customer code map
                                inherited_code = STATE_GST_CUSTOMER_CODE_MAP.get(gst_prefix)

                            if not inherited_code:
                                # Unknown state (Odisha, Assam, etc.) - flag for Nagji
                                needs_customer_code = True

                    matched_store = HamleysStore(
                        store_name=extracted_store_title,
                        store_code=inherited_code or site_code or "",
                        gst_no=header_info.get("gst_no")
                    )
                    db.session.add(matched_store)
                    db.session.flush()
                    is_new_store = True

        if not matched_store:
            if os.path.exists(temp_path):
                os.remove(temp_path)
            return jsonify({
                "status": "error",
                "file_name": file.filename,
                "error_type": "STORE_NOT_FOUND",
                "message": f"Could not automatically detect the Hamleys Store for '{file.filename}'.",
                "resolution": "Select the Hamleys store manually from the dropdown below and click Retry.",
                "details": {
                    "po_number": str(po_number),
                    "extracted_store_name": header_info.get("store_name"),
                    "extracted_address": header_info.get("ship_address"),
                    "extracted_pincode": header_info.get("pincode"),
                    "gst_no": header_info.get("gst_no"),
                }
            }), 400

        # If existing store has empty customer code, try to resolve it
        if matched_store and (not matched_store.store_code or matched_store.store_code.strip() == ""):
            gst_for_code = (matched_store.gst_no or header_info.get("gst_no") or "").strip().upper()
            if gst_for_code:
                gst_prefix = gst_for_code[:2]
                same_state_stores = HamleysStore.query.filter(
                    HamleysStore.gst_no.ilike(f"{gst_prefix}%"),
                    HamleysStore.store_code != None,
                    HamleysStore.store_code != "",
                    HamleysStore.id != matched_store.id
                ).all()
                if same_state_stores:
                    matched_store.store_code = same_state_stores[0].store_code
                else:
                    inherited = STATE_GST_CUSTOMER_CODE_MAP.get(gst_prefix)
                    if inherited:
                        matched_store.store_code = inherited
                    else:
                        needs_customer_code = True

        if not matched_state and matched_store:
            _, matched_state, matched_city = resolve_hamleys_store_and_location(
                {"store_name": matched_store.store_name, "ship_address": header_info.get("ship_address")},
                original_filename=file.filename
            )

        # Use ORIGINAL PO store name for ticket project_name, even when manual store was selected
        store_name_for_ticket = original_po_store_name or matched_store.store_name or "Store"
        state_id = matched_state.id if matched_state else None
        state_name = matched_state.state_name if matched_state else None
        city_name = matched_city or "Mumbai"

        # Resolve state name from GSTIN if state matching failed
        gst_no_val = (matched_store.gst_no or header_info.get("gst_no") or "").strip().upper()
        if not state_name and gst_no_val and len(gst_no_val) >= 2:
            state_name = GST_STATE_NAME_MAP.get(gst_no_val[:2])

        total_qty = sum(r["qty"] for r in processed_rows)
        total_amount = header_info.get("net_amount") or sum(r["qty"] * r["final_unit_price"] for r in processed_rows)

        # 6. Create the Ticket
        ticket = Ticket(
            requester_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            project_name=f"Hamleys {store_name_for_ticket} - PO {po_number}",
            owner_id=owner_id,
            ticket_type="Bulk",
            channel="Hamleys-Stores",
            assigned_department=assigned_department,
            location=location,
            deadline_date=deadline_date,
            shipped_to_state_id=state_id,
            shipped_to_city=city_name,
            hamleys_store_id=matched_store.id,
            qty=int(total_qty),
            status="Raised",
            state="raised",
        )
        db.session.add(ticket)
        db.session.flush()

        # 7. Upload PO file to Azure/storage
        view_url = f"hamleys_files/ticket_{ticket.project_id}/file_path/{unique_name}"
        try:
            token = get_token()
            folder_id = f"hamleys_files/ticket_{ticket.project_id}/file_path"
            item_id = upload_file_by_id(
                access_token=token,
                folder_id=folder_id,
                file_path=temp_path,
                file_name=unique_name,
            )
            view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        except Exception as upload_err:
            print(f"Warning: File storage upload failed ({upload_err}), storing fallback path: {view_url}")

        file_record = HamleysFile(
            ticket_id=ticket.project_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
        )
        db.session.add(file_record)
        db.session.flush()

        if os.path.exists(temp_path):
            os.remove(temp_path)

        # 8. Create HamleysFileItem records
        for r in processed_rows:
            item = HamleysFileItem(
                file_id=file_record.id,
                ean_code=r["ean_code"],
                article_no=r["article_no"],
                sku_id=r["sku_id"],
                qty=r["qty"],
                mrp=r["mrp"],
                unit_rate=r["base_cost"],
                igst_rate=r["tax_rate"],
                final_unit_price=r["final_unit_price"],
                external_order_number=str(po_number),
                store_name=header_info.get("store_name") or matched_store.store_name,
                store_code=(matched_store.store_code if matched_store else None) or header_info.get("site_code"),
                ship_address=header_info.get("ship_address"),
                ship_pincode=header_info.get("pincode"),
                ship_city=city_name,
                ship_state=state_name,
                gst_no=header_info.get("gst_no"),
                net_amount=header_info.get("net_amount"),
            )
            db.session.add(item)

        # 9. Add all SKUs to TicketSku table (grouped by sku_id)
        sku_qty_agg = {}
        for r in processed_rows:
            s_id = r["sku_id"]
            sku_qty_agg[s_id] = sku_qty_agg.get(s_id, 0) + int(r["qty"])

        for s_id, s_qty in sku_qty_agg.items():
            ts = TicketSku(
                ticket_id=ticket.project_id,
                sku_id=s_id,
                qty=s_qty,
            )
            db.session.add(ts)

        # 10. Notifications and Ticket Log
        user_obj = db.session.get(User, user_id)
        creator_email = user_obj.email if user_obj else "System"
        ticket.add_log(
            f"Auto-created from Hamleys PO {po_number} ({file.filename}) with {len(processed_rows)} line items. {len(sku_qty_agg)} unique SKUs linked.",
            creator_email,
        )

        notification = TicketNotification(
            ticket_id=ticket.project_id,
            recipient_id=ticket.owner_id,
            sender_id=user_id,
            event_type="TICKET_ASSIGNED",
            title=f"New Hamleys Ticket: {ticket.project_name}",
            message=f"Ticket #{ticket.project_id} (PO #{po_number}) created with {len(sku_qty_agg)} SKUs.",
        )
        db.session.add(notification)

        db.session.commit()

        return jsonify({
            "status": "success",
            "file_name": file.filename,
            "ticket_id": ticket.project_id,
            "project_name": ticket.project_name,
            "po_number": str(po_number),
            "store_name": store_name_for_ticket,
            "store_id": matched_store.id,
            "store_code": matched_store.store_code or "",
            "is_new_store": is_new_store,
            "needs_customer_code": needs_customer_code,
            "store_details": {
                "id": matched_store.id,
                "store_name": matched_store.store_name,
                "store_code": matched_store.store_code or "",
                "site_code": header_info.get("site_code") or "",
                "gst_no": matched_store.gst_no or "",
                "city": city_name,
                "state": state_name or "",
                "ticket_id": ticket.project_id,
                "po_number": str(po_number),
                "is_new": is_new_store,
                "needs_customer_code": needs_customer_code,
            },
            "city": city_name,
            "state_id": state_id,
            "state_name": state_name or "",
            "items_count": len(processed_rows),
            "skus_count": len(sku_qty_agg),
            "total_qty": int(total_qty),
            "net_amount": float(total_amount),
        }), 200

    except Exception as e:
        db.session.rollback()
        if os.path.exists(temp_path):
            os.remove(temp_path)
        return jsonify({
            "status": "error",
            "file_name": getattr(file, "filename", "Unknown"),
            "error_type": "SERVER_ERROR",
            "message": f"Server processing error: {str(e)}",
            "resolution": "Please check server logs or contact support if the problem persists."
        }), 500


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

            # Customer code resolution with full fallback
            cust_code = None
            ticket_store = item.file.ticket.hamleys_store if (item.file and item.file.ticket) else None

            # 1. Prefer store's latest configured Vinculum customer code if available
            if ticket_store and ticket_store.store_code and ticket_store.store_code.strip():
                cust_code = ticket_store.store_code.strip()

            # 2. Use item.store_code if it looks like a valid customer code (e.g. numeric 1000xxx)
            if not cust_code and item.store_code and item.store_code.strip():
                cust_code = item.store_code.strip()

            # 3. Fallback: match by same GSTIN
            gst_clean = (item.gst_no or "").strip().upper()
            if not cust_code and gst_clean:
                same_gst = HamleysStore.query.filter_by(gst_no=gst_clean).filter(
                    HamleysStore.store_code != None, HamleysStore.store_code != ""
                ).first()
                if same_gst and same_gst.store_code:
                    cust_code = same_gst.store_code

            # 4. Fallback: match by state GST prefix
            if not cust_code and gst_clean and len(gst_clean) >= 2:
                gst_pfx = gst_clean[:2]
                same_state_store = HamleysStore.query.filter(
                    HamleysStore.gst_no.ilike(f"{gst_pfx}%"),
                    HamleysStore.store_code != None,
                    HamleysStore.store_code != ""
                ).first()
                if same_state_store and same_state_store.store_code:
                    cust_code = same_state_store.store_code
                else:
                    EXCEL_STATE_CUSTOMER_MAP = {
                        "33": "1000078", "27": "1000082", "07": "1000055", "06": "1000085",
                        "09": "1000059", "36": "1000065", "19": "1000071", "04": "1000057",
                        "29": "1000080", "24": "1000053", "21": "1000135", "18": "1000139"
                    }
                    cust_code = EXCEL_STATE_CUSTOMER_MAP.get(gst_pfx, "")

            ws.append(
                [
                    item.external_order_number or "",  # 1. External Order Number (PO No)
                    "Prepaid",  # 2. Order Type
                    "HAIR",  # 3. Order Owner
                    "INR",  # 4. Order Currency
                    cust_code,  # 5. Customer Code (Hamleys Store ID)
                    "Hamleys (Reliance Brand Limited)",  # 6. Site Location
                    "",  # 7. Customer_TinNo (GST)
                    "",
                    "",  # 8-9. Discount Code, Discount Amt
                    "",  # 10. Address Type
                    "Reliance Brands Limited",  # 11. Ship To Name
                    final_address or "",  # 12. Ship Address 1
                    "",  # 13. Ship Address 2
                    "9289090710",  # 14. Ship Phone1 (Hamleys POs often lack phone)
                    "Abhishek@hairdramacompany.com",  # 15. Ship Email1
                    "India",  # 16. Ship Country
                    item.ship_state or "",  # 17. Ship State
                    item.ship_city or "",  # 18. Ship City
                    item.ship_pincode or "",  # 19. Ship Pincode
                    "YES",  # 20. Bill Address Same as Ship Address
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",  # 21-29. Billing fields (Same as Ship)
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",  # 35. Warehouse Location
                    "",
                    "",
                    "",
                    "",  # 36-39. Hold, Payment, Commissions, Shipping Fees
                    "Confirmed",  # 40. Status
                    order_date,  # 41. Order Date
                    sku_code,  # 42. SKU
                    item.article_no or "",  # 43. Alternate SKU Code (Hamleys Article No)
                    item.qty or 0,  # 44. Order Qty
                    "01",  # 45. UOM
                    item.final_unit_price or 0,  # 46. Unit Cost (Base Rate + Tax)
                    "",  # 47. Tax Percent
                    "",  # 48. Discount Amount
                    "",  # 49. MRP
                    "",  # 50. MFG Date
                    "",
                    "",
                    "",  # 51-53. UDF fields
                    "Normal",  # 54. Priority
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
