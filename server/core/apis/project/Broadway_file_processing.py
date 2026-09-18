from core import db
import os
import re
import io
import random
import string
from uuid import uuid4
from datetime import datetime

from flask import Blueprint, current_app, request, send_file
from werkzeug.utils import secure_filename
from PIL import Image
from openpyxl import Workbook

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.libs.azure_blob import get_sas_url, optimize_and_upload, upload_file, get_container_client
from core.libs.helpers import get_ist_now, extract_vinculum_invoice_fields, extract_eway_bill_fields

from core.models.product.product import Product
from core.models.product.hsn import hsnCode
from core.models.Project.Broadway_file import BroadwayFile, BroadwayFileItem
from core.models.Project.States import State
from core.models.Project.Ticket import Ticket


Broadway_file_processing_resources = Blueprint(
    "Broadway_file_processing_resources", __name__
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def allowed_file(filename):
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


def safe_float(value):
    try:
        return float(str(value).replace(",", "").strip()) if value else 0.0
    except ValueError:
        return 0.0


def clean_broadway_address(address_raw):
    """
    Strips the Broadway PO header noise that pdfplumber picks up before the
    real street address.  The raw text looks like:

        "Think9 Retail Private Limited-Telangana Purchase Order Region
         8-2-269/12, Vamsiram BSR One, Road no 2 ..."

    We want everything AFTER the keyword "Region" (case-insensitive).
    If "Region" is not present, fall back to returning the whole string.
    """
    if not address_raw:
        return ""

    # Try to find "Region" (or "REGION") and return everything after it
    region_match = re.search(r"\bRegion\b", address_raw, re.IGNORECASE)
    if region_match:
        address_raw = address_raw[region_match.end():].strip()

    # Collapse extra whitespace / newlines
    address_raw = re.sub(r"\s+", " ", address_raw).strip()
    return address_raw

def extract_broadway_po_data(pdf_path):
    """
    Extract fields from a Broadway PO PDF.

    Expected layout (based on the sample PO provided):
    - Top-left:  GSTIN of Broadway (supplier) e.g. "36AALCT0067G1ZA"
    - Top area:  Ship-to address block (multiline) ending with pincode
    - Table rows: EAN/Barcode | Description | HSN | Qty | Rate | ...
    - Bottom tax table: HSN Code | Taxable Value | Qty | UOM | IGST Rate | IGST Amount | ...

    Returns dict:
        header:  { gst_no, ship_address, ship_city, ship_pincode, net_amount, order_number }
        items:   [ { ean_code, hsn_code, qty, unit_rate, igst_rate } ]
    """
    import pdfplumber

    extracted = {"header": {}, "items": []}

    with pdfplumber.open(pdf_path) as pdf:
        full_text = "\n".join(
            page.extract_text() or "" for page in pdf.pages
        )

    print("[Broadway] Raw extracted text:\n", full_text)

    # ------------------------------------------------------------------
    # 1. GST Number  (first GSTIN-shaped token in the doc)
    # ------------------------------------------------------------------
    gst_pattern = r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}"
    gst_matches = re.findall(gst_pattern, full_text)
    extracted["header"]["gst_no"] = gst_matches[0] if gst_matches else None

    # ------------------------------------------------------------------
    # 2. Order / PO Number
    # ------------------------------------------------------------------
    po_match = re.search(
        r"(?:PO\s*(?:No|Number|NO)[\.\s:]+|Order\s*No[\.\s:]+)([\w/-]+)",
        full_text, re.IGNORECASE
    )
    extracted["header"]["order_number"] = po_match.group(1).strip() if po_match else None

    # ------------------------------------------------------------------
    # 3. Ship-to address + city + pincode
    # ------------------------------------------------------------------
    address_raw = None
    ship_city   = None
    ship_pincode = None

    addr_section_match = re.search(
        r"(?:Ship\s*To|Deliver\s*To|Delivery\s*Address)[:\s]*(.*?)(?:\n{2,}|\bGSTIN\b|\bPO\b|\bItem\b)",
        full_text, re.IGNORECASE | re.DOTALL
    )
    if addr_section_match:
        address_raw = addr_section_match.group(1).strip()
    else:
        lines = full_text.splitlines()
        addr_lines = []
        for line in lines:
            addr_lines.append(line.strip())
            if re.search(r"\b\d{6}\b", line):
                break
        address_raw = " ".join(l for l in addr_lines if l)

    if address_raw:
        pin_match = re.search(r"\b(\d{6})\b", address_raw)
        if pin_match:
            ship_pincode = pin_match.group(1)

        city_match = re.search(
            r"\b([A-Z]{3,})\b[\s,]*" + re.escape(ship_pincode) if ship_pincode else r"\b([A-Z]{3,})\b",
            address_raw
        )
        if city_match:
            ship_city = city_match.group(1).title()

    extracted["header"]["ship_address"] = address_raw
    extracted["header"]["ship_city"]    = ship_city
    extracted["header"]["ship_pincode"] = ship_pincode

    # ------------------------------------------------------------------
    # 4. Net Amount
    #    The PDF has a dedicated "Net Amount" row near the bottom:
    #      Net Amount 7,564.62
    #    We must match ONLY that label and not the intermediate "Total" row
    #    ("Total 40.000 7,204.40") which the generic regex would hit first.
    # ------------------------------------------------------------------

    # Try exact "Net Amount" label first
    net_match = re.search(
        r"Net\s+Amount\s+([\d,]+\.\d{2})",
        full_text, re.IGNORECASE
    )
    if net_match:
        extracted["header"]["net_amount"] = safe_float(net_match.group(1))
    else:
        # Fallback: Grand Total / Total Amount (avoid bare "Total" which catches sub-totals)
        net_match2 = re.search(
            r"(?:Grand\s*Total|Total\s+Amount)[^\d]*([\d,]+\.\d{2})",
            full_text, re.IGNORECASE
        )
        if net_match2:
            extracted["header"]["net_amount"] = safe_float(net_match2.group(1))
        else:
            all_amounts = re.findall(r"\b([\d,]+\.\d{2})\b", full_text)
            extracted["header"]["net_amount"] = safe_float(all_amounts[-1]) if all_amounts else None

    # ------------------------------------------------------------------
    # 5. Parse bottom HSN tax summary table to get IGST rate per HSN code
    #
    #    Format (from sample PDF):
    #    HSN Code | Taxable Value | Qty | UOM | IGST Rate | IGST Amount | CGST Rate | ...
    #    96159000   7204.4          40.00  Pcs   5.00        360.22        0.00 ...
    #
    #    Strategy: look for the header row containing both "HSN" and "IGST",
    #    then parse subsequent data rows until we hit "Total" line.
    # ------------------------------------------------------------------
    hsn_igst_map: dict[str, float] = {}  # { hsn_code_str: igst_rate_float }

    lines_all = full_text.splitlines()
    tax_table_start = None
    for idx, line in enumerate(lines_all):
        # Detect the header row of the tax summary table
        if re.search(r"HSN", line, re.IGNORECASE) and re.search(r"IGST", line, re.IGNORECASE):
            tax_table_start = idx
            break

    if tax_table_start is not None:
        # Determine column positions by finding where "Rate" appears after "IGST"
        # Then parse data rows below the header until a blank or "Total" line
        for row_line in lines_all[tax_table_start + 1:]:
            stripped = row_line.strip()
            # Stop at Total row or blank line
            if not stripped or re.match(r"Total\s*:", stripped, re.IGNORECASE):
                break
            # A data row starts with an HSN-like number (4-8 digits)
            hsn_row_match = re.match(r"(\d{4,8})", stripped)
            if not hsn_row_match:
                continue
            row_hsn = hsn_row_match.group(1)
            # Extract all decimal numbers from the row
            # Layout: HSN | Taxable Value | Qty | UOM | IGST_Rate | IGST_Amount | ...
            decimals = re.findall(r"\b(\d{1,3}(?:,\d{3})*\.\d+)\b", stripped)
            # Also grab pure integers (like qty)
            # We need: taxable_value, qty, then IGST_rate
            # Simpler: get all numbers in order, skip the HSN, find rate
            # After HSN: taxable_value(float) qty(float) UOM(text) igst_rate igst_amount ...
            nums_in_row = re.findall(r"\b(\d+(?:\.\d+)?)\b", stripped)
            # Remove the HSN itself from nums
            nums_in_row = [n for n in nums_in_row if n != row_hsn]
            # nums order (without UOM text tokens): taxable_value, qty, igst_rate, igst_amount, cgst_rate, ...
            # UOM is non-numeric so findall skips it naturally
            # Index 0 = taxable value, 1 = qty, 2 = igst_rate, 3 = igst_amount
            if len(nums_in_row) >= 3:
                igst_rate_val = safe_float(nums_in_row[2])
                hsn_igst_map[row_hsn] = igst_rate_val
                print(f"[Broadway] HSN tax table: HSN={row_hsn}, IGST rate={igst_rate_val}")

    print("[Broadway] HSN→IGST map from PDF:", hsn_igst_map)

    # ------------------------------------------------------------------
    # 6. Line items — EAN (13-digit barcode), HSN, Rate, Qty
    #
    #    Column order in Broadway PO after EAN+description:
    #      HSN Code | Rate | Qty | UOM | Basic Amount
    #    e.g. 96159000 180.110 35.000 Pcs 6303.85
    #    So after excluding EAN and HSN from numbers:
    #      index 0 = Rate  → unit_rate
    #      index 1 = Qty   → qty
    # ------------------------------------------------------------------
    lines = full_text.splitlines()
    for i, line in enumerate(lines):
        ean_match = re.search(r"\b(\d{13})\b", line)
        if not ean_match:
            continue

        try:
            # Use 4 lines of lookahead to capture split description lines
            lookahead = " ".join(lines[i: i + 4])

            # HSN code: 4-8 digit number that is NOT the EAN
            hsn_match = re.search(r"\b(\d{4,8})\b", lookahead)
            hsn_code_val = hsn_match.group(1) if hsn_match and hsn_match.group(1) != ean_match.group(1) else None

            # Extract all numeric tokens, exclude EAN and HSN
            nums = re.findall(r"\b(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\b", lookahead)
            nums = [
                n for n in nums
                if n.replace(",", "") != ean_match.group(1)
                and (hsn_code_val is None or n.replace(",", "") != hsn_code_val)
            ]

            # Column order: Rate (index 0), Qty (index 1)
            rate_val = safe_float(nums[0]) if len(nums) > 0 else 0.0
            qty_val  = safe_float(nums[1]) if len(nums) > 1 else 0.0

            extracted["items"].append({
                "ean_code":  ean_match.group(1),
                "hsn_code":  hsn_code_val,
                "qty":       qty_val,
                "unit_rate": rate_val,
            })
        except Exception as exc:
            print(f"[Broadway] Row parse error line {i}: {exc}")

    print("[Broadway] Extracted data:", extracted)
    return extracted


# ---------------------------------------------------------------------------
# POST /upload-broadway/<ticket_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/upload-broadway/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_broadway_file(user_id, user_role, ticket_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Convert image → PDF for uniform processing
        if ext in ["jpg", "jpeg", "png", "webp"]:
            img = Image.open(temp_path).convert("RGB")
            pdf_name = f"{uuid4().hex}.pdf"
            pdf_path = os.path.join(temp_dir, pdf_name)
            img.save(pdf_path, "PDF", resolution=100.0)
            os.remove(temp_path)
            temp_path = pdf_path
            unique_name = pdf_name

        # ----------------------------------------------------------------
        # Upload to Azure Blob
        # Path: broadway_files/ticket_<id>/uploaded_po/<filename>
        # ----------------------------------------------------------------
        blob_name = f"broadway_files/ticket_{ticket_id}/uploaded_po/{unique_name}"
        optimize_and_upload(blob_name, temp_path)

        # ----------------------------------------------------------------
        # Extract PO data
        # ----------------------------------------------------------------
        extracted_data = extract_broadway_po_data(temp_path)
        os.remove(temp_path)

        header = extracted_data.get("header", {})
        item_rows = extracted_data.get("items", [])

        # Fetch ticket for state info
        ticket = Ticket.query.get(ticket_id)
        state_obj = None
        broadway_customer_code = None
        if ticket and ticket.shipped_to_state_id:
            state_obj = State.query.get(ticket.shipped_to_state_id)
            if state_obj:
                broadway_customer_code = state_obj.broadway_customer_code

        # ----------------------------------------------------------------
        # Save BroadwayFile record
        # ----------------------------------------------------------------
        file_record = BroadwayFile(
            ticket_id=ticket_id,
            uploaded_po_url=blob_name,
            original_filename=file.filename,
            uploaded_by=user_id,
            order_number=header.get("order_number"),
            # Clean address at save time so DB always has the real street address
            ship_address=clean_broadway_address(header.get("ship_address") or ""),
            ship_city=header.get("ship_city"),
            ship_pincode=header.get("ship_pincode"),
            ship_state_id=ticket.shipped_to_state_id if ticket else None,
            net_amount=header.get("net_amount"),
            gst_no=header.get("gst_no"),
        )
        db.session.add(file_record)
        db.session.flush()

        # ----------------------------------------------------------------
        # Save BroadwayFileItem records
        # ----------------------------------------------------------------
        for row in item_rows:
            ean = row.get("ean_code")
            hsn_val = row.get("hsn_code")
            unit_rate = safe_float(row.get("unit_rate"))

            # Lookup product by EAN barcode
            product = Product.query.filter(Product.barcode == ean).first()

            # Lookup tax rate from hsn_code DB table matching hsn_code.code column
            igst_rate = 0.0
            if hsn_val:
                hsn_obj = hsnCode.get_by_code(str(hsn_val).strip())
                if hsn_obj and hsn_obj.tax is not None:
                    igst_rate = safe_float(hsn_obj.tax)

            tax_value = (unit_rate * igst_rate) / 100
            final_unit_price = round(unit_rate + tax_value, 2)

            item = BroadwayFileItem(
                file_id=file_record.id,
                ean_code=ean,
                sku_id=product.id if product else None,
                qty=row.get("qty"),
                unit_rate=unit_rate,
                final_unit_price=final_unit_price,
                igst_rate=igst_rate,
                hsn_code=hsn_val,
            )
            db.session.add(item)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Broadway PO processed successfully",
                "file_id": file_record.id,
                "broadway_customer_code": broadway_customer_code,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# GET /get-broadway-data/<ticket_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/get-broadway-data/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_broadway_data(user_id, user_role, ticket_id):
    try:
        files = BroadwayFile.query.filter_by(ticket_id=ticket_id).all()
        if not files:
            return APIResponse.respond([], 200)

        result = []
        for file_record in files:
            items = BroadwayFileItem.query.filter_by(file_id=file_record.id).all()

            # Resolve customer code from state
            broadway_customer_code = None
            if file_record.ship_state_id:
                state_obj = State.query.get(file_record.ship_state_id)
                if state_obj:
                    broadway_customer_code = state_obj.broadway_customer_code

            item_list = []
            for item in items:
                item_list.append(
                    {
                        "id": item.id,
                        "ean_code": item.ean_code,
                        "sku_id": item.sku_id,
                        "qty": item.qty,
                        "unit_rate": item.unit_rate,
                        "igst_rate": item.igst_rate,
                        "final_unit_price": item.final_unit_price,
                        "hsn_code": item.hsn_code,
                        # Expose customer code at item level for frontend display
                        "customer_code": broadway_customer_code,
                    }
                )

            result.append(
                {
                    "file_id": file_record.id,
                    "original_filename": file_record.original_filename,
                    "uploaded_po_url": get_sas_url(file_record.uploaded_po_url),
                    "uploaded_at": (
                        file_record.uploaded_at.isoformat() if hasattr(file_record.uploaded_at, "isoformat") else str(file_record.uploaded_at)
                    ) if file_record.uploaded_at else None,
                    "uploaded_by": file_record.uploaded_by,
                    "generated_excel_url": get_sas_url(file_record.generated_excel_url),
                    "generated_excel_filename": file_record.generated_excel_filename,
                    "is_dispatched_approved": file_record.is_dispatched_approved,
                    "approval_remarks": file_record.approval_remarks,
                    "approval_at": (
                        file_record.dispatched_approved_at.isoformat() if hasattr(file_record.dispatched_approved_at, "isoformat") else str(file_record.dispatched_approved_at)
                    ) if file_record.dispatched_approved_at else None,
                    "courier_charges": file_record.courier_charges,
                    "is_courier_charges_available": file_record.is_courier_charges_available,
                    "security_otp": file_record.security_otp,
                    "remaining_qty_remark": file_record.remaining_qty_remark,
                    "otp_generated_at": (
                        file_record.otp_generated_at.isoformat() if hasattr(file_record.otp_generated_at, "isoformat") else str(file_record.otp_generated_at)
                    ) if file_record.otp_generated_at else None,
                    "order_number": file_record.order_number,
                    "ship_address": file_record.ship_address,
                    "ship_city": file_record.ship_city,
                    "ship_pincode": file_record.ship_pincode,
                    "net_amount": file_record.net_amount,
                    "gst_no": file_record.gst_no,
                    "broadway_customer_code": broadway_customer_code,
                    # Vinculum invoice data
                    "uploaded_vinculum_url": get_sas_url(file_record.uploaded_vinculum_url),
                    "uploaded_vinculum_filename": file_record.uploaded_vinculum_filename,
                    "vinculum_gst_no": file_record.vinculum_gst_no,
                    "vinculum_order_no": file_record.vinculum_order_no,
                    "vinculum_net_amount": file_record.vinculum_net_amount,
                    "vinculum_ship_address": file_record.vinculum_ship_address,
                    # Eway bill data
                    "uploaded_eway_url": get_sas_url(file_record.uploaded_eway_url),
                    "uploaded_eway_filename": file_record.uploaded_eway_filename,
                    "eway_gst_no": file_record.eway_gst_no,
                    "eway_net_amount": file_record.eway_net_amount,
                    "eway_pincode": file_record.eway_pincode,
                    "items_count": len(item_list),
                    "items": item_list,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# POST /generate-broadway-excel/<file_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/generate-broadway-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_broadway_excel(user_id, user_role, file_id):
    try:
        file_record = BroadwayFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        items = BroadwayFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found for this file"}, 400)

        # Resolve state name and Broadway customer code
        broadway_customer_code = ""
        ship_state_name = ""
        if file_record.ship_state_id:
            state_obj = State.query.get(file_record.ship_state_id)
            if state_obj:
                broadway_customer_code = state_obj.broadway_customer_code or ""
                ship_state_name = state_obj.state_name or ""

        # Clean the ship address (strip "Think9 ... Region" header noise)
        ship_address_clean = clean_broadway_address(file_record.ship_address or "")

        order_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        wb = Workbook()
        ws = wb.active
        ws.title = "Broadway Order Data"

        # ----------------------------------------------------------------
        # Vinculum-format columns (same order as Hamleys dispatch excel)
        # ----------------------------------------------------------------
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

        ws.append([])       # blank row 1 (matches Hamleys format)
        ws.append(columns)  # headers on row 2

        for item in items:
            product = Product.query.get(item.sku_id) if item.sku_id else None
            sku_code = product.sku if product else ""

            ws.append(
                [
                    file_record.order_number or "",         # External Order Number
                    "Prepaid",                              # Order Type
                    "HAIR",                                 # Order Owner
                    "INR",                                  # Order Currency
                    broadway_customer_code,                 # Customer Code (broadway_customer_code)
                    "Offline Orders",                       # Site Location
                    "",                                     # Customer_TinNo
                    "",                                     # Discount Code
                    "",                                     # Discount Amt
                    "",                                     # Address Type
                    "Think9 Retail Private Limited",        # Ship To Name
                    ship_address_clean,                     # Ship Address 1
                    "",                                     # Ship Address 2
                    "9211232234",                           # Ship Phone1
                    "Abhishek@hairdramacompany.com",        # Ship Email1
                    "India",                                # Ship Country
                    ship_state_name,                        # Ship State (from states table)
                    file_record.ship_city or "",            # Ship City
                    file_record.ship_pincode or "",         # Ship Pincode
                    "YES",                                  # Bill Address Same as Ship Address Flag
                    "",                                     # Bill To Name
                    "",                                     # Bill To Address 1
                    "",                                     # Bill To Address 2
                    "",                                     # Bill To Phone1
                    "",                                     # Bill To Email1
                    "",                                     # Bill To Country
                    "",                                     # Bill To State
                    "",                                     # Bill To City
                    "",                                     # Bill To Pincode
                    "",                                     # Disc Credit Coupan
                    "",                                     # Shipping Charges
                    "",                                     # Other Charge1
                    "",                                     # Other Charge2
                    "",                                     # Email Notification Flag
                    "",                                     # Source Wh Location
                    "",                                     # Is Hold
                    "",                                     # Payment Fees
                    "",                                     # Commissions
                    "",                                     # Shipping Fees
                    "Confirmed",                            # Status
                    order_date,                             # Order Date (YYYY-MM-DD HH:MM:SS)
                    sku_code,                               # SKU
                    "",                                     # Alternate SKU Code
                    item.qty or 0,                          # Order Qty
                    "01",                                   # UOM
                    item.final_unit_price or 0,             # Unit Cost
                    "",                                     # Tax Percent
                    "",                                     # Discount Amount
                    "",                                     # MRP
                    "",                                     # MFG Date
                    "",                                     # lineLevelUdf3
                    "",                                     # lineLevelUdf4
                    "",                                     # lineLevelUdf5
                    "Normal",                               # Priority
                ]
            )

        # Save and upload to Azure
        # Path: broadway_files/ticket_<id>/generated_excel/<filename>
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"broadway-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        blob_name = f"broadway_files/ticket_{file_record.ticket_id}/generated_excel/{excel_name}"
        upload_file(blob_name, excel_path)
        os.remove(excel_path)

        file_record.generated_excel_url = blob_name
        file_record.generated_excel_filename = excel_name
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Broadway Excel generated successfully",
                "excel_url": get_sas_url(blob_name),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# POST /upload-vinculum/<file_id>  — upload & process vinculum invoice PDF
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/upload-vinculum/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_broadway_vinculum(user_id, user_role, file_id):
    try:
        pdf_file = request.files.get("file")
        if not pdf_file or not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Valid PDF file required"}, 400)

        file_record = BroadwayFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Broadway file not found"}, 404)

        # 1. Save temp & extract
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"broadway_vinc_{uuid4().hex}.pdf")
        pdf_file.save(temp_path)

        extracted = extract_vinculum_invoice_fields(temp_path)
        print("[Broadway Vinculum] Extracted:", extracted)

        # 2. Upload to Azure: broadway_files/ticket_<id>/uploaded_vinculum/<name>
        unique_name = f"{uuid4().hex}_{secure_filename(pdf_file.filename)}"
        blob_name = f"broadway_files/ticket_{file_record.ticket_id}/uploaded_vinculum/{unique_name}"
        upload_file(blob_name, temp_path)
        try:
            os.remove(temp_path)
        except Exception:
            pass

        # 3. Save to DB
        vinc_gst   = extracted.get("gst_no") or ""
        vinc_order = extracted.get("ro_number") or ""
        vinc_amt   = extracted.get("net_amount")
        vinc_addr  = extracted.get("ship_address") or ""

        # Clean vinculum address: trim "Think9 Retail PVT LTD" from the start
        vinc_addr = re.sub(r'(?i)^Think9\s+Retail\s+PVT\s+LTD\.?\s*', '', vinc_addr.strip())
        # Also trim variations just in case
        vinc_addr = re.sub(r'(?i)^Think9\s+Retail\s+Private\s+Limited\.?\s*', '', vinc_addr.strip())

        file_record.uploaded_vinculum_url = blob_name
        file_record.uploaded_vinculum_filename = pdf_file.filename
        file_record.vinculum_gst_no = vinc_gst
        file_record.vinculum_order_no = vinc_order
        file_record.vinculum_net_amount = float(vinc_amt) if vinc_amt is not None else None
        file_record.vinculum_ship_address = vinc_addr
        db.session.commit()

        # 4. Comparison against PO values
        def _norm(s):
            return re.sub(r"\s+", " ", str(s or "").upper().strip())

        po_addr_norm   = _norm(file_record.ship_address)
        vinc_addr_norm = _norm(vinc_addr)
        addr_match = (po_addr_norm in vinc_addr_norm) or (vinc_addr_norm in po_addr_norm)

        try:
            amt_match = abs(float(file_record.net_amount or 0) - float(vinc_amt or 0)) < 1.0
        except Exception:
            amt_match = False

        comparison = {
            "gst_no": {
                "po": file_record.gst_no,
                "vinculum": vinc_gst,
                "match": _norm(file_record.gst_no) == _norm(vinc_gst),
            },
            "order_number": {
                "po": file_record.order_number,
                "vinculum": vinc_order,
                "match": _norm(file_record.order_number) == _norm(vinc_order),
            },
            "net_amount": {
                "po": file_record.net_amount,
                "vinculum": file_record.vinculum_net_amount,
                "match": amt_match,
            },
            "ship_address": {
                "po": file_record.ship_address,
                "vinculum": vinc_addr,
                "match": addr_match,
            },
        }

        return APIResponse.respond(
            {
                "message": "Vinculum invoice uploaded and processed successfully",
                "vinculum_url": get_sas_url(blob_name),
                "comparison": comparison,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# POST /upload-ewaybill/<file_id>  — upload & process Eway bill PDF
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/upload-ewaybill/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_broadway_ewaybill(user_id, user_role, file_id):
    try:
        pdf_file = request.files.get("file")
        if not pdf_file or not pdf_file.filename.lower().endswith(".pdf"):
            return APIResponse.respond({"message": "Valid PDF file required"}, 400)

        file_record = BroadwayFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Broadway file not found"}, 404)

        # 1. Save temp & extract
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"broadway_eway_{uuid4().hex}.pdf")
        pdf_file.save(temp_path)

        extracted = extract_eway_bill_fields(temp_path)
        print("[Broadway Eway] Extracted:", extracted)

        # 2. Upload to Azure: broadway_files/ticket_<id>/uploaded_eway/<name>
        unique_name = f"{uuid4().hex}_{secure_filename(pdf_file.filename)}"
        blob_name = f"broadway_files/ticket_{file_record.ticket_id}/uploaded_eway/{unique_name}"
        upload_file(blob_name, temp_path)
        try:
            os.remove(temp_path)
        except Exception:
            pass

        # 3. Clean fields per user requirement
        # GSTIN: trim blank spaces, only keep first 15 chars, trim after ','
        raw_gst = extracted.get("gstin_of_recipient") or ""
        eway_gst = raw_gst.replace(" ", "").split(",")[0][:15]

        # Value of goods
        eway_amt = extracted.get("net_amount")

        # Pincode
        eway_pin = extracted.get("pincode_of_delivery") or ""

        # 4. Save to DB
        file_record.uploaded_eway_url = blob_name
        file_record.uploaded_eway_filename = pdf_file.filename
        file_record.eway_gst_no = eway_gst
        file_record.eway_net_amount = float(eway_amt) if eway_amt is not None else None
        file_record.eway_pincode = eway_pin
        db.session.commit()

        # 5. Comparison against PO values
        def _norm(s):
            return re.sub(r"\s+", " ", str(s or "").upper().strip())

        po_pin_norm = _norm(file_record.ship_pincode)
        eway_pin_norm = _norm(eway_pin)
        pin_match = bool(po_pin_norm and eway_pin_norm and (po_pin_norm in eway_pin_norm or eway_pin_norm in po_pin_norm))

        try:
            amt_match = abs(float(file_record.net_amount or 0) - float(eway_amt or 0)) < 1.0
        except Exception:
            amt_match = False

        po_gst_norm = _norm(file_record.gst_no).replace(" ", "")[:15]
        gst_match = bool(po_gst_norm and eway_gst.upper() and po_gst_norm == eway_gst.upper())

        comparison = {
            "gst_no": {
                "po": file_record.gst_no,
                "eway": eway_gst,
                "match": gst_match,
            },
            "net_amount": {
                "po": file_record.net_amount,
                "eway": file_record.eway_net_amount,
                "match": amt_match,
            },
            "ship_pincode": {
                "po": file_record.ship_pincode,
                "eway": eway_pin,
                "match": pin_match,
            },
        }

        return APIResponse.respond(
            {
                "message": "Eway bill uploaded and processed successfully",
                "eway_url": get_sas_url(blob_name),
                "comparison": comparison,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# GET /download-broadway-excel/<file_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route(
    "/download-broadway-excel/<int:file_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def download_broadway_excel(user_id, user_role, file_id):
    try:
        file_record = BroadwayFile.query.get(file_id)
        if not file_record or not file_record.generated_excel_url:
            return APIResponse.respond({"message": "Excel not found for this file"}, 404)

        blob_name = file_record.generated_excel_url
        excel_filename = file_record.generated_excel_filename or f"broadway-final-{file_id}.xlsx"

        # Stream blob bytes directly from Azure into an in-memory buffer
        container_client = get_container_client()
        blob_client = container_client.get_blob_client(blob_name)
        stream = io.BytesIO()
        blob_client.download_blob().readinto(stream)
        stream.seek(0)

        return send_file(
            stream,
            as_attachment=True,
            download_name=excel_filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# POST /broadway-remaining-qty-remark/<file_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route("/broadway-remaining-qty-remark/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def save_broadway_remaining_qty_remark(user_id, user_role, file_id):
    """Save a remark explaining why some PO quantity was not packed before dispatch."""
    try:
        data = request.get_json()
        remark = (data.get("remark") or "").strip()
        if not remark:
            return APIResponse.respond({"message": "Remark is required"}, 400)
        file = BroadwayFile.query.get(file_id)
        if not file:
            return APIResponse.respond({"message": "File not found"}, 404)
        file.remaining_qty_remark = remark
        db.session.commit()
        return APIResponse.respond({"message": "Remark saved", "remaining_qty_remark": remark}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# POST /approve-dispatch/<file_id>
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route("/approve-dispatch/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_broadway_dispatch(user_id, user_role, file_id):
    try:
        file = BroadwayFile.query.get(file_id)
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
            file.is_courier_charges_available = True
            file.courier_charges = float(courier_charges)
            file.courier_charges_added_by = user_id
            file.courier_charges_added_at = get_ist_now()
        else:
            file.is_courier_charges_available = False
            file.courier_charges = None

        # 2. Generate Security OTP
        otp = "".join(random.choices(string.digits, k=6))
        file.security_otp = otp
        file.otp_generated_at = get_ist_now()

        # 3. Mark Dispatch Approved
        file.is_dispatched_approved = True
        file.dispatched_approved_at = get_ist_now()
        file.dispatched_approved_by = user_id
        file.approval_remarks = data.get("remarks", "")

        # 4. Activity Log
        from core.models.user.user import User
        updater = User.query.get(user_id)
        updater_email = updater.email if updater else f"User {user_id}"
        delay_remark = data.get("delay_remark", "")
        final_status_remark = f"Dispatch Approved. OTP generated for Security Gate. Courier charges {'added: Rs.' + str(courier_charges) if is_courier else 'Not Available'}."
        if delay_remark:
            final_status_remark += f" | Delay Reason: {delay_remark}"
        ticket.status_remarks = final_status_remark

        ticket.add_log(
            final_status_remark,
            updater_email,
        )

        db.session.commit()
        return APIResponse.respond({
            "message": "Dispatch approved & OTP Generated",
            "security_otp": otp
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# GET /ready-for-security  (used by security dashboard)
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route("/ready-for-security", methods=["GET"])
@check_jwt
@role_required([1, 7, 12])
def get_ready_for_security(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket
        from core.models.Project.Ticket_carton import TicketCarton

        files = BroadwayFile.query.join(Ticket).filter(
            BroadwayFile.generated_excel_url.isnot(None),
            db.or_(Ticket.is_dispatched == False, Ticket.is_dispatched == None),
            Ticket.status.notin_(["Completed", "Cancelled", "completed", "cancelled"])
        ).order_by(BroadwayFile.id.asc()).all()

        response = []
        for file in files:
            ticket = file.ticket
            total_qty = file.items.with_entities(db.func.sum(BroadwayFileItem.qty)).scalar() or 0
            
            # Carton Scans count
            total_cartons = TicketCarton.query.filter_by(ticket_id=ticket.project_id).count()
            unscanned_cartons = TicketCarton.query.filter_by(ticket_id=ticket.project_id, is_scanned=False).count()

            response.append({
                "file_id": file.id,
                "ticket_id": ticket.project_id,
                "project_name": ticket.project_name,
                "channel": "broadway",
                "po_number": file.order_number or file.original_filename,
                "total_items": file.items.count(),
                "total_qty": total_qty,
                "approved_at": (file.dispatched_approved_at.isoformat() if hasattr(file.dispatched_approved_at, "isoformat") else str(file.dispatched_approved_at)) if file.dispatched_approved_at else None,
                "otp_generated_at": (file.otp_generated_at.isoformat() if hasattr(file.otp_generated_at, "isoformat") else str(file.otp_generated_at)) if file.otp_generated_at else None,
                "total_cartons_count": total_cartons,
                "unscanned_cartons_count": unscanned_cartons
            })
        return APIResponse.respond({"data": response}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# POST /verify-otp/<file_id>  (security gate dispatch)
# ---------------------------------------------------------------------------

@Broadway_file_processing_resources.route("/verify-otp/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def verify_security_otp(user_id, user_role, file_id):
    try:
        from core.models.Project.Ticket_carton import TicketCarton
        
        file = BroadwayFile.query.get(file_id)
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

        from core.models.user.user import User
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
