from core import db
import os
import re
from uuid import uuid4

import io
from datetime import datetime
from openpyxl import Workbook
from flask import Blueprint, current_app, request, send_file
import pdfplumber

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.libs.azure_blob import optimize_and_upload, get_sas_url, get_container_client
from core.libs.helpers import get_ist_now

from core.models.Project.Aza_file import AzaFile, AzaFileItem
from core.models.Project.States import State
from core.models.Project.Ticket import Ticket


AzaFashion_file_processing_resources = Blueprint(
    "AzaFashion_file_processing_resources", __name__
)

OUR_COMPANY_GST = "24AAGCH4798B1ZK"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def allowed_file(filename):
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "xls"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


def safe_float(value):
    try:
        cleaned = str(value).replace(",", "").strip()
        return float(cleaned) if cleaned else 0.0
    except (ValueError, TypeError):
        return 0.0


def words_to_text(word_list):
    """
    Reconstruct plain text from a list of pdfplumber word dicts.
    Words are grouped into lines by their vertical (top) position,
    then joined left-to-right within each line.
    """
    if not word_list:
        return ""

    BUCKET = 4
    line_buckets = {}
    for w in word_list:
        key = round(w["top"] / BUCKET) * BUCKET
        line_buckets.setdefault(key, []).append(w)

    lines = []
    for key in sorted(line_buckets):
        row_words = sorted(line_buckets[key], key=lambda w: w["x0"])
        lines.append(" ".join(w["text"] for w in row_words))

    return "\n".join(lines)


def split_columns(pdf_path):
    """
    Open a two-column PDF with pdfplumber and return three items:
      left_text    – text from the LEFT half of each page
      right_text   – text from the RIGHT half of each page
      all_tables   – list (per page) of tables extracted from full page
    """
    left_parts  = []
    right_parts = []
    all_tables  = []

    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            mid_x = page.width / 2

            words = page.extract_words(
                x_tolerance=3,
                y_tolerance=3,
                keep_blank_chars=False,
            )

            left_words  = [w for w in words if w["x0"] < mid_x]
            right_words = [w for w in words if w["x0"] >= mid_x]

            left_parts.append(words_to_text(left_words))
            right_parts.append(words_to_text(right_words))

            all_tables.append(page.extract_tables() or [])

    return (
        "\n".join(left_parts),
        "\n".join(right_parts),
        all_tables,
    )


# ---------------------------------------------------------------------------
# Main extractor
# ---------------------------------------------------------------------------

def extract_aza_po_data(pdf_path, db_session=None):
    """
    Extract fields from an Aza Fashion PO PDF.
    """

    extracted = {"header": {}, "items": []}

    left_text, right_text, all_pages_tables = split_columns(pdf_path)

    with pdfplumber.open(pdf_path) as pdf:
        full_text = "\n".join(p.extract_text() or "" for p in pdf.pages)

    print("[AzaFashion] ===== LEFT COLUMN TEXT =====")
    print(left_text)
    print("[AzaFashion] ===== RIGHT COLUMN TEXT =====")
    print(right_text)
    print("[AzaFashion] ===================================")

    right_lines = right_text.splitlines()

    # ==================================================================
    # STEP 1 – PO Number
    # ==================================================================
    po_match = re.search(
        r"(?:PO\s*Number|Order\s*Number|PO\s*NO)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)",
        full_text, re.IGNORECASE
    )
    extracted["header"]["po_number"] = po_match.group(1).strip() if po_match else ""
    print(f"[AzaFashion] PO Number: {extracted['header']['po_number']!r}")

    # ==================================================================
    # STEP 2 – GST NO (Excluding Our Company GST: 24AAGCH4798B1ZK)
    # ==================================================================
    gst_no = ""

    # Search in RIGHT column first for a GSTIN different from our company GST
    gst_hits_right = re.findall(
        r"\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b",
        right_text
    )
    gst_hits_right = [g for g in gst_hits_right if g.upper() != OUR_COMPANY_GST]

    if gst_hits_right:
        gst_no = gst_hits_right[0]
        print(f"[AzaFashion] GST NO (RIGHT column, excluding company GST): {gst_no}")
    else:
        # Search full document for any GSTIN != OUR_COMPANY_GST
        all_gst_hits = re.findall(
            r"\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b",
            full_text
        )
        other_gst = [g for g in all_gst_hits if g.upper() != OUR_COMPANY_GST]
        if other_gst:
            gst_no = other_gst[0]
            print(f"[AzaFashion] GST NO (Full doc fallback, excluding company GST): {gst_no}")
        else:
            print("[AzaFashion] WARNING: No non-company GST NO found in document.")

    extracted["header"]["gst_no"] = gst_no

    # ==================================================================
    # STEP 3 – ship_pincode from RIGHT column (Delivery Address / Purchaser Info)
    # ==================================================================
    ship_pincode = ""
    pin_label_match = re.search(
        r"Pin(?:code)?\s*[:\-]?\s*(\d{5,6})",
        right_text, re.IGNORECASE
    )
    if pin_label_match:
        ship_pincode = pin_label_match.group(1).strip()
        print(f"[AzaFashion] ship_pincode (label-anchored, RIGHT column): {ship_pincode}")
    else:
        pin_any = re.search(r"\b(\d{5,6})\b", right_text)
        ship_pincode = pin_any.group(1) if pin_any else ""
        if ship_pincode:
            print(f"[AzaFashion] ship_pincode (first numeric, RIGHT column fallback): {ship_pincode}")
        else:
            print("[AzaFashion] WARNING: Pincode not found in RIGHT column.")
    extracted["header"]["ship_pincode"] = ship_pincode

    # ==================================================================
    # STEP 4 – Delivery Address block from RIGHT column
    # ==================================================================
    delivery_block_raw = []
    in_delivery = False

    for line in right_lines:
        stripped = line.strip()

        if re.search(r"Delivery\s+Address\s*[:\-]?", stripped, re.IGNORECASE):
            in_delivery = True
            after_label = re.sub(
                r"Delivery\s+Address\s*[:\-]?", "", stripped, flags=re.IGNORECASE
            ).strip()
            if after_label:
                delivery_block_raw.append(after_label)
            continue

        if in_delivery:
            if not stripped:
                if delivery_block_raw:
                    break
                continue
            if re.match(
                r"^(?:GST\s*(?:NO|NUMBER)|PO\s*(?:Date|Number|NO)|"
                r"Payment|Terms|Remarks|Product\s+Information|Purchase\s+Information)",
                stripped, re.IGNORECASE
            ):
                break
            delivery_block_raw.append(stripped)

    print(f"[AzaFashion] Delivery block raw lines: {delivery_block_raw}")

    # Filter address lines: remove pincode, emails, phone numbers & trailing commas
    address_lines = []
    pincode_in_delivery = ""
    for line in delivery_block_raw:
        line_clean = line.strip()
        if not line_clean:
            continue

        # 1. Pincode line
        pin_match = re.match(
            r"^Pin(?:code)?\s*[:\-]?\s*(\d{5,6}).*$", line_clean, re.IGNORECASE
        )
        if pin_match:
            pincode_in_delivery = pin_match.group(1).strip()
            print(f"[AzaFashion] Pincode in delivery block (debug): {pincode_in_delivery}")
            continue

        # 2. Email address line (e.g. contactus@azafashions.com)
        if "@" in line_clean or re.search(r"[\w\.-]+@[\w\.-]+", line_clean):
            print(f"[AzaFashion] Excluded email line from address: {line_clean!r}")
            continue

        # 3. Pure phone number line
        if re.match(r"^\+?\d{7,15}$", line_clean):
            continue

        # Clean trailing commas/punctuation
        clean_addr_line = line_clean.rstrip(".,;")
        if clean_addr_line:
            address_lines.append(clean_addr_line)

    ship_address = "\n".join(address_lines).strip()
    extracted["header"]["ship_address"] = ship_address
    print(f"[AzaFashion] ship_address:\n{ship_address}")

    non_empty_addr = [l for l in address_lines if l.strip()]
    if len(non_empty_addr) >= 2:
        extracted["header"]["ship_city"] = non_empty_addr[-2].strip()
    elif len(non_empty_addr) == 1:
        extracted["header"]["ship_city"] = non_empty_addr[-1].strip()
    else:
        extracted["header"]["ship_city"] = ""
    print(f"[AzaFashion] ship_city (parsed): {extracted['header']['ship_city']!r}")

    state_name_raw = non_empty_addr[-1].strip() if non_empty_addr else ""
    state_name_raw = state_name_raw.rstrip(".,;")
    print(f"[AzaFashion] State raw (last address line): {state_name_raw!r}")

    # ==================================================================
    # STEP 5 – State ID lookup
    # ==================================================================
    ship_state_id = None
    if state_name_raw and db_session:
        state_obj = db_session.query(State).filter(
            State.state_name.ilike(f"%{state_name_raw.strip()}%")
        ).first()
        if not state_obj:
            for word in re.findall(r"[A-Za-z]{4,}", state_name_raw):
                state_obj = db_session.query(State).filter(
                    State.state_name.ilike(f"%{word}%")
                ).first()
                if state_obj:
                    break
        if state_obj:
            ship_state_id = state_obj.id
            print(f"[AzaFashion] State matched: '{state_obj.state_name}' → id={ship_state_id}")
        else:
            print(
                f"[AzaFashion] WARNING: No state matched for {state_name_raw!r}. "
                "ship_state_id will be NULL."
            )
    extracted["header"]["ship_state_id"] = ship_state_id

    # ==================================================================
    # STEP 6 – Line Items
    # ==================================================================
    items = []
    item_totals = []

    for page_tables in all_pages_tables:
        for table in page_tables:
            if not table or len(table) < 2:
                continue

            header_row_idx = None
            header_row = None
            for idx, row in enumerate(table):
                row_text = " ".join(str(c or "").upper() for c in row)
                if ("DESIGNER" in row_text or "PRODUCT ID" in row_text) and "TOTAL" in row_text:
                    header_row_idx = idx
                    header_row = [str(c or "").strip().upper() for c in row]
                    break

            if header_row is None:
                continue

            print(f"[AzaFashion] Product table header: {header_row}")

            def find_col(keywords, hrow=header_row):
                for kw in keywords:
                    for i, h in enumerate(hrow):
                        if h == kw:
                            return i
                candidates = []
                for kw in keywords:
                    for i, h in enumerate(hrow):
                        if kw in h:
                            candidates.append((len(h), i))
                if candidates:
                    candidates.sort()
                    return candidates[0][1]
                return None

            idx_designer = find_col(["DESIGNER CODE", "DESIGNER"])
            idx_product  = find_col(["PRODUCT ID"])
            idx_qty      = find_col(["TOTAL QUANTITY", "QUANTITY", "QTY"])

            idx_cost = None
            for i, h in enumerate(header_row):
                if h == "TOTAL":
                    idx_cost = i
                    break
            if idx_cost is None:
                for i, h in enumerate(header_row):
                    if "TOTAL" in h and "QUANTITY" not in h and "COST" not in h:
                        idx_cost = i
                        break
            if idx_cost is None:
                idx_cost = find_col(["TOTAL"])

            print(
                f"[AzaFashion] Col indices — designer:{idx_designer}, "
                f"product:{idx_product}, qty:{idx_qty}, cost(TOTAL):{idx_cost}"
            )

            for row in table[header_row_idx + 1:]:
                if not row or all(c is None or str(c).strip() == "" for c in row):
                    continue

                row_str = [str(c or "").strip() for c in row]

                def get_col(col_idx, rs=row_str):
                    if col_idx is not None and col_idx < len(rs):
                        return rs[col_idx]
                    return ""

                designer_code  = get_col(idx_designer)
                product_id_val = get_col(idx_product)
                qty_str        = get_col(idx_qty)
                cost_str       = get_col(idx_cost)

                if not designer_code:
                    continue
                if designer_code.upper() in ("DESIGNER CODE", "DESIGNER", "S.NO", ""):
                    continue
                if re.match(r"^(?:total|grand|net|sub|s\.?no)", designer_code, re.IGNORECASE):
                    continue

                qty_val  = safe_float(qty_str)
                cost_val = safe_float(cost_str)

                print(
                    f"[AzaFashion] Item → sku_id={designer_code!r}  "
                    f"product_id={product_id_val!r}  "
                    f"total_quantity={qty_val}  cost(TOTAL)={cost_val}"
                )

                item_totals.append(cost_val)
                items.append({
                    "sku_id": designer_code,
                    "product_id": product_id_val,
                    "total_quantity": qty_val,
                    "cost": cost_val,
                })

    if not items:
        print("[AzaFashion] WARNING: Table extraction found no items. Trying regex fallback.")
        for line in full_text.splitlines():
            parts = line.strip().split()
            if len(parts) < 4:
                continue
            try:
                cost_val = safe_float(parts[-1])
                qty_val  = safe_float(parts[-2])
                if cost_val <= 0 or qty_val <= 0:
                    continue
                designer_code  = parts[0]
                product_id_val = parts[1] if len(parts) > 2 else ""
                if designer_code.upper() in (
                    "DESIGNER", "PRODUCT", "S.NO", "SNO", "TOTAL", "QUANTITY"
                ):
                    continue
                item_totals.append(cost_val)
                items.append({
                    "sku_id": designer_code,
                    "product_id": product_id_val,
                    "total_quantity": qty_val,
                    "cost": cost_val,
                })
            except Exception:
                continue

    extracted["items"] = items

    # ==================================================================
    # STEP 7 – total_amount
    # ==================================================================
    if item_totals:
        po_total = sum(item_totals)
        print(f"[AzaFashion] total_amount (sum of item TOTAL column): {po_total}")
    else:
        total_regex = re.search(
            r"(?:Grand\s*Total|Net\s*Amount|Net\s*Payable)\s*[:\-]?\s*([\d,]+\.?\d*)",
            full_text, re.IGNORECASE
        )
        po_total = safe_float(total_regex.group(1)) if total_regex else 0.0
        print(f"[AzaFashion] total_amount (regex fallback): {po_total}")

    extracted["header"]["total_amount"] = po_total

    # ==================================================================
    # Final summary log
    # ==================================================================
    print("[AzaFashion] ===== EXTRACTION SUMMARY =====")
    print(f"  po_number     : {extracted['header'].get('po_number')!r}")
    print(f"  gst_no        : {extracted['header'].get('gst_no')!r}  ← Excluded company GST")
    print(f"  ship_pincode  : {extracted['header'].get('ship_pincode')!r}  ← RIGHT column")
    print(f"  ship_address  :\n{extracted['header'].get('ship_address')}")
    print(f"  ship_city     : {extracted['header'].get('ship_city')!r}")
    print(f"  state_raw     : {state_name_raw!r}")
    print(f"  ship_state_id : {extracted['header'].get('ship_state_id')}")
    print(f"  total_amount  : {extracted['header'].get('total_amount')}")
    print(f"  items count   : {len(extracted['items'])}")
    for i, it in enumerate(extracted["items"], 1):
        print(
            f"  item[{i}]  sku_id={it['sku_id']!r}  "
            f"product_id={it['product_id']!r}  "
            f"total_quantity={it['total_quantity']}  "
            f"cost={it['cost']}"
        )
    print("[AzaFashion] ===================================")

    return extracted


# ---------------------------------------------------------------------------
# POST /upload/<ticket_id>
# ---------------------------------------------------------------------------
@AzaFashion_file_processing_resources.route("/upload/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_aza_file(user_id, user_role, ticket_id):
    if "file" not in request.files:
        return APIResponse.respond({"message": "No file part in the request"}, 400)

    file = request.files["file"]
    if file.filename == "":
        return APIResponse.respond({"message": "No selected file"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file type"}, 400)

    try:
        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        blob_name = f"aza_files/ticket_{ticket_id}/uploaded_po/{unique_name}"
        optimize_and_upload(blob_name, temp_path)

        po_data = extract_aza_po_data(temp_path, db_session=db.session)

        try:
            os.remove(temp_path)
        except Exception:
            pass

        header = po_data["header"]

        # Fetch central ticket to get shipped_to_city and shipped_to_state_id if present
        ticket = Ticket.query.get(ticket_id)

        final_ship_city = (
            ticket.shipped_to_city
            if (ticket and ticket.shipped_to_city)
            else header.get("ship_city")
        )
        final_ship_state_id = (
            ticket.shipped_to_state_id
            if (ticket and ticket.shipped_to_state_id)
            else header.get("ship_state_id")
        )

        aza_file = AzaFile(
            ticket_id=ticket_id,
            uploaded_po_url=blob_name,
            original_filename=file.filename,
            uploaded_by=user_id,
            po_number=header.get("po_number"),
            gst_no=header.get("gst_no"),
            ship_address=header.get("ship_address"),
            ship_city=final_ship_city,
            ship_pincode=header.get("ship_pincode"),
            ship_state_id=final_ship_state_id,
            total_amount=header.get("total_amount"),
        )
        db.session.add(aza_file)
        db.session.flush()

        for item in po_data["items"]:
            fi = AzaFileItem(
                file_id=aza_file.id,
                sku_id=item.get("sku_id"),
                product_id=item.get("product_id"),
                total_quantity=item.get("total_quantity"),
                cost=item.get("cost"),
            )
            db.session.add(fi)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Aza Fashion PO uploaded and processed successfully.",
                "file_id": aza_file.id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# GET /get/<ticket_id>
# ---------------------------------------------------------------------------
@AzaFashion_file_processing_resources.route("/get/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def get_aza_file(user_id, user_role, ticket_id):
    try:
        files = (
            AzaFile.query.filter_by(ticket_id=ticket_id)
            .order_by(AzaFile.uploaded_at.desc())
            .all()
        )
        if not files:
            return APIResponse.respond([], 200)

        result = []
        for f in files:
            items = AzaFileItem.query.filter_by(file_id=f.id).all()
            item_list = [
                {
                    "id": item.id,
                    "sku_id": item.sku_id,
                    "product_id": item.product_id,
                    "total_quantity": item.total_quantity,
                    "cost": item.cost,
                }
                for item in items
            ]
            state_name = f.ship_state.state_name if f.ship_state else None
            result.append({
                "file_id": f.id,
                "ticket_id": f.ticket_id,
                "original_filename": f.original_filename,
                "uploaded_po_url": get_sas_url(f.uploaded_po_url) if f.uploaded_po_url else None,
                "uploaded_at": f.uploaded_at.isoformat() if f.uploaded_at else None,
                "po_number": f.po_number,
                "gst_no": f.gst_no,
                "ship_address": f.ship_address,
                "ship_city": f.ship_city,
                "ship_pincode": f.ship_pincode,
                "ship_state_id": f.ship_state_id,
                "total_amount": f.total_amount,
                "is_dispatched_approved": f.is_dispatched_approved,
                "dispatched_approved_at": (
                    f.dispatched_approved_at.isoformat()
                    if f.dispatched_approved_at
                    else None
                ),
                "awb_no": f.awb_no,
                "generated_excel_filename": f.generated_excel_filename,
                "generated_excel_url": get_sas_url(f.generated_excel_url) if f.generated_excel_url else None,
                "items": item_list,
            })

        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# POST /generate-excel/<file_id>
# ---------------------------------------------------------------------------
@AzaFashion_file_processing_resources.route(
    "/generate-excel/<int:file_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def generate_aza_excel(user_id, user_role, file_id):
    try:
        file_record = AzaFile.query.get(file_id)
        if not file_record:
            return APIResponse.respond({"message": "Invalid file_id"}, 404)

        items = AzaFileItem.query.filter_by(file_id=file_id).all()
        if not items:
            return APIResponse.respond({"message": "No items found for this file"}, 400)

        # Resolve state name and Aza customer code
        aza_customer_code = ""
        ship_state_name = ""
        if file_record.ship_state_id:
            state_obj = State.query.get(file_record.ship_state_id)
            if state_obj:
                aza_customer_code = state_obj.aza_customer_code or ""
                ship_state_name = state_obj.state_name or ""

        # Address splitting into Ship Address 1 & Ship Address 2
        raw_addr = (file_record.ship_address or "").strip()
        addr_lines = [l.strip() for l in raw_addr.splitlines() if l.strip()]
        if not addr_lines:
            ship_addr1, ship_addr2 = "", ""
        elif len(addr_lines) == 1:
            ship_addr1, ship_addr2 = addr_lines[0], ""
        else:
            ship_addr1 = addr_lines[0]
            ship_addr2 = ", ".join(addr_lines[1:])

        order_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        wb = Workbook()
        ws = wb.active
        ws.title = "Aza Fashion Order Data"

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

        ws.append([])       # Blank row 1
        ws.append(columns)  # Headers row 2

        for item in items:
            ws.append([
                file_record.po_number or "",                 # External Order Number
                "Prepaid",                                   # Order Type
                "HAIR",                                      # Order Owner
                "INR",                                       # Order Currency
                aza_customer_code,                           # Customer Code (aza_customer_code from states table)
                "Offline Orders",                            # Site Location
                "",                                          # Customer_TinNo
                "",                                          # Discount Code
                "",                                          # Discount Amt
                "",                                          # Address Type
                "Aza Fashions Private Limited",              # Ship To Name
                ship_addr1,                                  # Ship Address 1
                ship_addr2,                                  # Ship Address 2
                "9974406267",                                # Ship Phone1
                "manali@hairdramacompany.com",               # Ship Email1
                "India",                                     # Ship Country
                ship_state_name,                             # Ship State
                file_record.ship_city or "",                 # Ship City
                file_record.ship_pincode or "",              # Ship Pincode
                "YES",                                       # Bill Address Same as Ship Address Flag
                "",                                          # Bill To Name
                "",                                          # Bill To Address 1
                "",                                          # Bill To Address 2
                "",                                          # Bill To Phone1
                "",                                          # Bill To Email1
                "",                                          # Bill To Country
                "",                                          # Bill To State
                "",                                          # Bill To City
                "",                                          # Bill To Pincode
                "",                                          # Disc Credit Coupan
                "",                                          # Shipping Charges
                "",                                          # Other Charge1
                "",                                          # Other Charge2
                "",                                          # Email Notification Flag
                "Gujarat-Bulk",                              # Source Wh Location
                "",                                          # Is Hold
                "",                                          # Payment Fees
                "",                                          # Commissions
                "",                                          # Shipping Fees
                "Confirmed",                                 # Status
                order_date,                                  # Order Date
                item.sku_id or "",                           # SKU (DESIGNER CODE)
                item.product_id or "",                       # Alternate SKU Code (PRODUCT ID)
                item.total_quantity or 0,                    # Order Qty
                "01",                                        # UOM
                item.cost or 0,                              # Unit Cost
                "",                                          # Tax Percent
                "",                                          # Discount Amount
                "",                                          # MRP
                "",                                          # MFG Date
                "",                                          # lineLevelUdf3
                "",                                          # lineLevelUdf4
                "",                                          # lineLevelUdf5
                "Normal",                                    # Priority
            ])

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        excel_name = f"aza-final-{file_id}.xlsx"
        excel_path = os.path.join(temp_dir, excel_name)
        wb.save(excel_path)

        blob_name = f"aza_files/ticket_{file_record.ticket_id}/generated_excel/{excel_name}"
        optimize_and_upload(blob_name, excel_path)
        try:
            os.remove(excel_path)
        except Exception:
            pass

        file_record.generated_excel_url = blob_name
        file_record.generated_excel_filename = excel_name
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Aza Fashion Excel generated successfully",
                "excel_url": get_sas_url(blob_name),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# GET /download-excel/<file_id>
# ---------------------------------------------------------------------------
@AzaFashion_file_processing_resources.route(
    "/download-excel/<int:file_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def download_aza_excel(user_id, user_role, file_id):
    try:
        file_record = AzaFile.query.get(file_id)
        if not file_record or not file_record.generated_excel_url:
            return APIResponse.respond({"message": "Excel not found for this file"}, 404)

        blob_name = file_record.generated_excel_url
        excel_filename = file_record.generated_excel_filename or f"aza-final-{file_id}.xlsx"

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
# POST /approve/<file_id>
# ---------------------------------------------------------------------------
@AzaFashion_file_processing_resources.route("/approve/<int:file_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def approve_aza_dispatch(user_id, user_role, file_id):
    try:
        f = AzaFile.query.get(file_id)
        if not f:
            return APIResponse.respond({"message": "File not found"}, 404)
        data = request.get_json(silent=True) or {}
        print( "data", data)
        awb_no = (data.get("awb_no") or data.get("awb_number") or "").strip()
        if awb_no:
            f.awb_no = awb_no
        f.is_dispatched_approved = True
        f.dispatched_approved_at = get_ist_now()
        f.dispatched_approved_by = user_id
        db.session.commit()
        return APIResponse.respond({"message": "Dispatch approved successfully."}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
