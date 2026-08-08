import tempfile
import os
import pandas as pd
from lxml import etree
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy import text, case
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.helpers import (
    get_ist_now,
    get_ist_now_aware,
    send_email,
    get_today_date,
    send_warehouse_email,
)
from core.models.product.product import Product
from core.models.warehouse.packing import (
    PackingOrder,
    PackingOrderItem,
    PackingPicklist,
    PackingPicklistItem,
    PicklistStatusEnum,
    ImageIssueEnum,
    WarehouseActivityLog,
    ActivityTypeEnum,
)

MAX_IDLE_SECONDS = 600  # 10 minutes


def record_activity(reference_id, activity_type):
    now = get_ist_now_aware()
    log = WarehouseActivityLog.query.filter_by(
        reference_id=str(reference_id), activity_type=activity_type
    ).first()

    if not log:
        log = WarehouseActivityLog(
            reference_id=str(reference_id),
            activity_type=activity_type,
            start_time=now,
            last_action_at=now,
            break_duration=0,
        )
        db.session.add(log)
    else:
        if log.last_action_at:
            gap = (now - log.last_action_at).total_seconds()
            if gap > MAX_IDLE_SECONDS:
                log.break_duration += int(gap)
        log.last_action_at = now


def finalize_activity(reference_id, activity_type):
    now = get_ist_now_aware()
    log = WarehouseActivityLog.query.filter_by(
        reference_id=str(reference_id), activity_type=activity_type
    ).first()
    if log and not log.end_time:
        if log.last_action_at:
            gap = (now - log.last_action_at).total_seconds()
            if gap > MAX_IDLE_SECONDS:
                log.break_duration += int(gap)
        log.end_time = now
        log.last_action_at = now


packing_resources = Blueprint("packing_resources", __name__)


@packing_resources.route("/upload", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])  # Admin, Manager, Warehouse
def upload_manifest(user_id, user_role):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"error": "No file uploaded"}, 400)

    temp_path = None
    try:
        # 1. Handle Temporary File
        with tempfile.NamedTemporaryFile(delete=False, suffix=".xml") as tmp:
            file.save(tmp.name)
            temp_path = tmp.name

        # 2. Parse XML/Spreadsheet
        tree = etree.parse(temp_path)
        ns = {"ss": "urn:schemas-microsoft-com:office:spreadsheet"}
        channel = "UNKNOWN"
        manifest_no = "UNKNOWN"

        # Find all Data nodes
        # --- 2. Improved Header Extraction ---
        data_nodes = tree.xpath("//ss:Data", namespaces=ns)

        channel = "UNKNOWN"
        manifest_no = "UNKNOWN"

        for i, node in enumerate(data_nodes):
            # Use itertext() to catch text nested inside other tags like <b> or <span>
            text = "".join(node.itertext()).strip()

            # --- Extract Channel ---
            if "Fullfilment location" in text:
                if ":" in text:
                    parts = text.split(":", 1)
                    if len(parts) > 1 and parts[1].strip():
                        channel = parts[1].strip()
                # If value is in the next cell
                if channel == "UNKNOWN" and i + 1 < len(data_nodes):
                    channel = "".join(data_nodes[i + 1].itertext()).strip()

            # --- Extract Manifest No ---
            if "Manifest No" in text:
                if ":" in text:
                    parts = text.split(":", 1)
                    if len(parts) > 1 and parts[1].strip():
                        manifest_no = parts[1].strip()
                # If value is in the next cell
                if manifest_no == "UNKNOWN" and i + 1 < len(data_nodes):
                    manifest_no = "".join(data_nodes[i + 1].itertext()).strip()

        # Clean up unwanted characters
        channel = channel.replace(":", "").strip()
        manifest_no = manifest_no.replace(":", "").strip()

        if manifest_no == "UNKNOWN" or not manifest_no:
            return APIResponse.respond(
                {
                    "error": "This file does not appear to be a Warehouse Manifest. 'Manifest No' marker not found."
                },
                400,
            )
        # Extract Row Data
        rows = tree.xpath("//ss:Row", namespaces=ns)
        raw_data = []
        for r in rows:
            cells = r.xpath(".//ss:Cell/ss:Data", namespaces=ns)
            raw_data.append([c.text if c.text else "" for c in cells])

        if len(raw_data) < 8:
            return APIResponse.respond(
                {"error": "Manifest data is too short or invalid"}, 400
            )

        transporter_col_idx = None
        for r_idx in range(min(15, len(raw_data))):
            for c_idx, cell in enumerate(raw_data[r_idx]):
                if str(cell).strip() == "External TransporterName":
                    transporter_col_idx = c_idx
                    break
            if transporter_col_idx is not None:
                break

        # 3. Process Data with Order Mapping
        orders_map = {}
        all_cleaned_skus = set()
        now = get_ist_now()

        # Skip header rows (index 8 onwards based on your previous logic)
        for row in raw_data[8:]:
            if len(row) < 8:
                continue

            order_no = (
                str(row[1]).replace("\n", "").replace("\r", "").replace(" ", "").strip()
            )
            barcode = str(row[7]).strip()
            # Clean SKU (Remove spaces/newlines)
            sku_raw = (
                str(row[6]).replace("\n", "").replace("\r", "").replace(" ", "").strip()
            )
            qty_raw = str(row[5]).strip()

            transporter_name = ""
            if transporter_col_idx is not None and len(row) > transporter_col_idx:
                transporter_name = str(row[transporter_col_idx]).strip()

            if not order_no or order_no == "nan" or not barcode:
                continue

            if order_no not in orders_map:
                orders_map[order_no] = {
                    "barcode": barcode,
                    "qty": 0,
                    "skus": [],
                    "transporter": transporter_name,
                }

            # Handle Quantity
            try:
                orders_map[order_no]["qty"] = int(float(qty_raw)) if qty_raw else 1
            except:
                orders_map[order_no]["qty"] = 1

            # Clean and split SKUs
            sku_list = [s.strip() for s in sku_raw.split(",") if s.strip()]
            for s in sku_list:
                orders_map[order_no]["skus"].append(s)
                all_cleaned_skus.add(s)

        # 4. Auto-Create Missing Products in HairDrama Database
        existing_sku_set = Product.get_existing_skus(list(all_cleaned_skus))
        missing_skus = all_cleaned_skus - existing_sku_set

        for sku_code in missing_skus:
            new_prod = Product(
                sku=sku_code,
                name=f"Auto-Created: {sku_code}",
                created_at=now,
                created_by=user_id,
            )
            db.session.add(new_prod)

        db.session.flush()  # Ensure products get IDs

        # Re-fetch all product IDs for mapping
        product_rows = (
            db.session.query(Product.id, Product.sku)
            .filter(Product.sku.in_(list(all_cleaned_skus)))
            .all()
        )
        sku_to_id_map = {p.sku: p.id for p in product_rows}

        # 5. Upsert Packing Orders & Items
        inserted_count = 0
        for order_no, o_data in orders_map.items():
            # Use your model for Upsert logic or find_or_create
            order = PackingOrder.query.filter_by(barcode=o_data["barcode"]).first()
            if not order:
                order = PackingOrder(barcode=o_data["barcode"])
                db.session.add(order)

            order.order_no = order_no
            order.manifest_no = manifest_no
            order.total_qty = o_data["qty"]
            order.channel = channel
            order.status = "pending"
            order.transporter_name = o_data["transporter"]
            order.updated_at = now

            db.session.flush()

            # Clear old items and add new ones (Syncing)
            PackingOrderItem.query.filter_by(packing_order_id=order.id).delete()
            for sku in o_data["skus"]:
                p_id = sku_to_id_map.get(sku)
                if p_id:
                    item = PackingOrderItem(
                        packing_order_id=order.id, product_id=p_id, created_at=now
                    )
                    db.session.add(item)

            inserted_count += 1

        db.session.commit()
        return APIResponse.respond(
            {
                "success": True,
                "inserted": inserted_count,
                "newly_created_count": len(missing_skus),
                "newly_created_skus": list(missing_skus),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


import re


def extract_digits(val):
    if not val:
        return None
    nums = re.findall(r"\d+", str(val))
    return nums[0] if nums else None


def norm(x):
    if x is None:
        return ""
    return str(x).strip().lower().replace(".", "").replace("\n", "").replace(" ", "")


@packing_resources.route("/upload-picklist", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def upload_picklist(user_id, user_role):

    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"error": "No file"}, 400)

    temp_path = None

    try:

        with tempfile.NamedTemporaryFile(delete=False, suffix=".xml") as tmp:
            file.save(tmp.name)
            temp_path = tmp.name

        tree = etree.parse(temp_path)
        ns = {"ss": "urn:schemas-microsoft-com:office:spreadsheet"}

        rows = tree.xpath("//ss:Row", namespaces=ns)

        picklist_no = None
        total_qty_header = 0

        for r in rows:

            cells = r.xpath(".//ss:Cell", namespaces=ns)
            vals = [
                "".join(c.find("ss:Data", namespaces=ns).itertext()).strip()
                for c in cells
                if c.find("ss:Data", namespaces=ns) is not None
            ]

            for i, v in enumerate(vals):

                v_norm = v.lower().strip()

                if "picklist no" in v_norm:
                    if i + 1 < len(vals):
                        num = extract_digits(vals[i + 1])
                        if num:
                            picklist_no = num

                if "picklist qty" in v_norm:
                    if i + 1 < len(vals):
                        num = extract_digits(vals[i + 1])
                        if num:
                            total_qty_header = int(num)

        if not picklist_no:
            return APIResponse.respond(
                {"error": "Picklist No means extraction failed"}, 400
            )

        # ---------- TABLE EXTRACTION ----------
        start_processing = False
        sku_col_idx = None
        total_col_idx = None

        picklist_items = []
        all_skus = set()

        for r in rows:

            cells = r.xpath(".//ss:Cell", namespaces=ns)
            current_row_map = {}
            current_idx = 0

            for cell in cells:
                idx_attr = cell.get(f"{{{ns['ss']}}}Index")
                if idx_attr:
                    current_idx = int(idx_attr) - 1

                data_node = cell.find("ss:Data", namespaces=ns)
                if data_node is not None:
                    current_row_map[current_idx] = "".join(data_node.itertext()).strip()

                current_idx += 1

            if not current_row_map:
                continue

            normalized = {k: norm(v) for k, v in current_row_map.items()}

            # ---- HEADER FIND (IGNORE BUNDLE TABLE)
            if not start_processing:

                if "bundlesku" in normalized.values():
                    continue

                if "sku" in normalized.values():

                    for idx, val in normalized.items():
                        if val == "sku":
                            sku_col_idx = idx
                        if val in ["total", "totalqty", "qty"]:
                            total_col_idx = idx

                    if sku_col_idx is not None and total_col_idx is not None:
                        start_processing = True
                        continue

            # ---- STOP CONDITION
            if start_processing:

                if "bundlesku" in normalized.values():
                    break

                sku_raw = current_row_map.get(sku_col_idx, "")
                qty_raw = current_row_map.get(total_col_idx)

                sku = norm(sku_raw)

                if sku in ["", "sku"]:
                    break

                try:
                    qty = int(float(qty_raw)) if qty_raw else 0
                except:
                    continue

                if qty > 0:
                    sku = sku_raw.replace(" ", "").strip().upper()
                    picklist_items.append({"sku": sku, "qty": qty})
                    all_skus.add(sku)

        # ---------- DB UPSERT ----------
        now = get_ist_now()

        existing_skus = Product.get_existing_skus(list(all_skus))

        for s in all_skus - existing_skus:
            db.session.add(
                Product(
                    sku=s, name=f"Auto-Created: {s}", created_at=now, created_by=user_id
                )
            )

        db.session.flush()

        sku_map = {
            p.sku: p.id
            for p in db.session.query(Product.id, Product.sku)
            .filter(Product.sku.in_(list(all_skus)))
            .all()
        }

        pl_record = PackingPicklist.query.filter_by(picklist_no=picklist_no).first()

        if not pl_record:
            pl_record = PackingPicklist(picklist_no=picklist_no, created_at=now)
            db.session.add(pl_record)

        db.session.flush()  # 🔴 ID must exist before delete

        PackingPicklistItem.query.filter(
            PackingPicklistItem.picklist_id == pl_record.id
        ).delete(synchronize_session=False)

        pl_record.total_qty = total_qty_header
        pl_record.updated_at = now
        pl_record.status = PicklistStatusEnum.pending

        for item in picklist_items:

            p_id = sku_map.get(item["sku"])

            if p_id:
                db.session.add(
                    PackingPicklistItem(
                        picklist_id=pl_record.id,
                        product_id=p_id,
                        total_qty=item["qty"],
                        status=PicklistStatusEnum.pending,
                    )
                )

        db.session.commit()

        return APIResponse.respond(
            {"success": True, "picklist_no": picklist_no, "count": len(picklist_items)},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)

    finally:
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


@packing_resources.route("/order/<barcode>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])
def get_order(user_id, user_role, barcode):
    try:
        order = PackingOrder.query.filter_by(barcode=barcode).first()
        if not order:
            return APIResponse.respond({"error": "Order not found"}, 404)

        # Get items using your model relationships
        items_data = []
        for item in order.items:
            items_data.append(
                {
                    "sku": item.product.sku,
                    "name": item.product.name,
                    "image_url": safe_image_url(item.product.image_url),
                }
            )

        return APIResponse.respond(
            {
                "order_no": order.order_no,
                "total_qty": order.total_qty,
                "barcode": order.barcode,
                "transporter_name": order.transporter_name,
                "items": items_data,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/submit", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])
def submit_order(user_id, user_role):
    data = request.get_json()
    barcode = data.get("barcode")
    issue_map = data.get("issues", {})

    try:
        order = PackingOrder.query.filter_by(barcode=barcode).first()
        if not order:
            return APIResponse.respond({"error": "Order not found"}, 404)

        if order.packed_at:
            return APIResponse.respond({"error": "Order already processed"}, 400)

        now = get_ist_now()

        # Update Image Issues
        for sku, status in issue_map.items():
            product = Product.get_by_sku(sku)
            if product:
                item = PackingOrderItem.query.filter_by(
                    packing_order_id=order.id, product_id=product.id
                ).first()
                if item:
                    item.image_issue = status

        order.packed_at = now

        record_activity(order.manifest_no, ActivityTypeEnum.manifest_qc)

        db.session.commit()
        return APIResponse.respond({"message": "Order QC Successful"}, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route("/enquiry/<string:query>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])
def order_enquiry(user_id, user_role, query):
    clean_query = query.strip()
    try:
        # Search by Barcode or Order Number
        orders = (
            PackingOrder.query.filter(
                (PackingOrder.barcode == clean_query)
                | (PackingOrder.order_no == clean_query)
            )
            .order_by(PackingOrder.packed_at.desc())
            .all()
        )

        if not orders:
            return APIResponse.respond({"error": "No records found"}, 404)

        results = []
        for o in orders:
            items_data = []
            # Grouping SKUs to show counts
            for item in o.items:
                items_data.append(
                    {
                        "sku": item.product.sku,
                        "name": item.product.name,
                        "image": safe_image_url(item.product.image_url),
                        "qty": 1,  # Since each row in packing_order_items is 1 unit
                    }
                )

            results.append(
                {
                    "order_no": o.order_no,
                    "barcode": o.barcode,
                    "total_qty": o.total_qty,
                    "qc_done_at": (
                        o.packed_at.strftime("%d-%m-%Y %I:%M %p")
                        if o.packed_at
                        else "Pending"
                    ),
                    "items": items_data,
                }
            )
        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/report/image-issues", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])
def get_image_report(user_id, user_role):
    start = request.args.get("start")
    end = request.args.get("end")

    # We join with Product to get images and SKU details
    query = (
        db.session.query(
            Product.sku,
            Product.name,
            Product.image_url,
            PackingOrderItem.image_issue,
            db.func.count(PackingOrderItem.id).label("occurrences"),
            db.func.max(PackingOrderItem.created_at).label("last_seen"),
        )
        .join(PackingOrderItem, Product.id == PackingOrderItem.product_id)
        .filter(PackingOrderItem.image_issue != "none")
    )

    if start:
        query = query.filter(PackingOrderItem.created_at >= f"{start} 00:00:00")
    if end:
        query = query.filter(PackingOrderItem.created_at <= f"{end} 23:59:59")

    results = (
        query.group_by(
            Product.sku, Product.name, Product.image_url, PackingOrderItem.image_issue
        )
        .order_by(db.text("last_seen DESC"))
        .all()
    )

    return APIResponse.respond(
        [
            {
                "sku": r[0],
                "name": r[1],
                "image": get_sas_url(r[2], is_image=True) if r[2] else None,
                "issue": (
                    r[3].value if hasattr(r[3], "value") else str(r[3])
                ),  # Fix here
                "occurrences": r[4],
                "last_seen": r[5].strftime("%d-%m-%Y %I:%M %p"),
            }
            for r in results
        ],
        200,
    )


@packing_resources.route("/report/send-email", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10])
def email_report(user_id, user_role):
    data = request.get_json()
    start = data.get("start")
    end = data.get("end")
    sku_data = data.get("sku_data")

    if not sku_data:
        return APIResponse.respond({"error": "No data to send"}, 400)

    try:
        # 1. Define Recipients (Matching your PR email style)
        main_recipients = [
            "aarti@hairdramacompany.com",
            "manali@hairdramacompany.com",
            "Abhishek@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
            "kusum.chauhan@hairdramacompany.com",
            "vivek.pawar@hairdramacompany.com",
            "tulsiram.prajapat@hairdramacompany.com",
        ]
        # cc_recipients = ["vivek.pawar@hairdramacompany.com"]

        # main_recipients = ["shiva@hairdramacompany.com"]
        # cc_recipients = ["shiva@hairdramacompany.com"]

        subject = f"Priority Action: Image Issue Report ({start} to {end})"

        # 2. Build the HTML Table Rows
        table_rows = ""
        for item in sku_data:
            # Ensure issue is a string (handles potential Enum objects)
            issue_str = (
                item["issue"].value
                if hasattr(item["issue"], "value")
                else str(item["issue"])
            )
            issue_color = "#d97706" if issue_str == "wrong" else "#dc2626"

            table_rows += f"""
            <tr>
                <td style="padding:10px; border:1px solid #e2e8f0; font-family:monospace;">{item['sku']}</td>
                <td style="padding:10px; border:1px solid #e2e8f0; color:{issue_color}; font-weight:bold; text-transform:uppercase;">
                    {issue_str}
                </td>
                <td style="padding:10px; border:1px solid #e2e8f0; font-size:12px;">{item['name']}</td>
                <td style="padding:10px; border:1px solid #e2e8f0; text-align:center; font-weight:bold;">
                    {item['occurrences']}
                </td>
            </tr>
            """

        html_body = f"""
        <html>
        <body style="font-family:sans-serif; color:#1e293b; line-height:1.5;">
            <h2 style="color:#2563eb;">Warehouse Image Correction Report</h2>
            <p>Hello Team,</p>
            <p>The following SKUs have been flagged by the Warehouse team. Please update the images in the Product Master.</p>
            <table style="width:100%; border-collapse:collapse; font-size:13px; margin-top:20px;">
                <thead>
                    <tr style="background:#f1f5f9; text-align:left;">
                        <th style="padding:10px; border:1px solid #e2e8f0;">SKU</th>
                        <th style="padding:10px; border:1px solid #e2e8f0;">Issue Type</th>
                        <th style="padding:10px; border:1px solid #e2e8f0;">Product Name</th>
                        <th style="padding:10px; border:1px solid #e2e8f0; text-align:center;">Reports</th>
                    </tr>
                </thead>
                <tbody>{table_rows}</tbody>
            </table>
            <p style="margin-top:25px; font-size:11px; color:#64748b;">Report Period: {start} to {end}</p>
        </body>
        </html>
        """

        # Call the NEW dedicated warehouse sender
        from core.libs.helpers import send_warehouse_email

        success = send_warehouse_email(
            subject=subject, recipients=main_recipients, html=html_body
        )

        if success:
            return APIResponse.respond({"message": "Report emailed successfully!"}, 200)
        else:
            return APIResponse.respond({"error": "Failed to send email instance"}, 500)

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/picklists", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_picklist_summary(user_id, user_role):
    try:
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 10, type=int)

        base_query = (
            db.session.query(
                PackingPicklist.id,
                PackingPicklist.picklist_no,
                PackingPicklist.created_at,
                PackingPicklist.status,
                db.func.sum(PackingPicklistItem.total_qty).label("total"),
                db.func.sum(PackingPicklistItem.picked_qty).label("picked"),
                db.func.sum(PackingPicklistItem.label_missing_qty).label(
                    "label_issues"
                ),
            )
            .join(PackingPicklistItem)
            .filter(PackingPicklist.status == "pending")
            .group_by(PackingPicklist.id)
            .order_by(PackingPicklist.created_at.desc())
        )

        # Count total matching records (before pagination)
        total = (
            db.session.query(db.func.count(PackingPicklist.id))
            .filter(PackingPicklist.status == "pending")
            .scalar()
            or 0
        )

        # Apply pagination (limit=-1 means fetch all)
        if limit == -1:
            results = base_query.all()
        else:
            offset = (page - 1) * limit
            results = base_query.offset(offset).limit(limit).all()

        # Collect IDs on this page to batch-fetch logs and issue items
        result_ids = [r.id for r in results]

        # Batch-fetch activity logs for all picklists on this page
        logs = WarehouseActivityLog.query.filter(
            WarehouseActivityLog.activity_type == ActivityTypeEnum.picklist,
            WarehouseActivityLog.reference_id.in_([str(i) for i in result_ids]),
        ).all()
        log_map = {str(l.reference_id): l for l in logs}

        # Batch-fetch issue items for all picklists on this page
        issue_rows = (
            db.session.query(
                PackingPicklistItem.picklist_id,
                Product.sku,
                PackingPicklistItem.label_missing_qty,
            )
            .join(Product, PackingPicklistItem.product_id == Product.id)
            .filter(
                PackingPicklistItem.picklist_id.in_(result_ids),
                PackingPicklistItem.label_missing_qty > 0,
            )
            .all()
        )
        issues_by_picklist: dict = {}
        for row in issue_rows:
            issues_by_picklist.setdefault(row.picklist_id, []).append(
                {"sku": row.sku, "qty": row.label_missing_qty}
            )

        picklists = []
        for r in results:
            issue_list = issues_by_picklist.get(r.id, [])

            log = log_map.get(str(r.id))
            avg_time = "N/A"
            total_net_time = "N/A"
            if log and log.start_time:
                end_t = log.end_time or log.last_action_at or log.start_time
                start_naive = (
                    log.start_time.replace(tzinfo=None)
                    if log.start_time.tzinfo
                    else log.start_time
                )
                end_naive = end_t.replace(tzinfo=None) if end_t.tzinfo else end_t
                gross_secs = (end_naive - start_naive).total_seconds()
                net_secs = max(0, gross_secs - log.break_duration)

                hrs = int(net_secs // 3600)
                mins = int((net_secs % 3600) // 60)
                if hrs > 0:
                    total_net_time = f"{hrs}h {mins}m"
                elif mins > 0:
                    total_net_time = f"{mins}m"
                else:
                    total_net_time = f"{int(net_secs)}s"

                picked_units = int(r.picked) if r.picked else 0
                if picked_units > 0:
                    avg = int(net_secs / picked_units)
                    if avg >= 60:
                        m = avg // 60
                        s = avg % 60
                        avg_time = f"{m}m {s}s / unit"
                    else:
                        avg_time = f"{avg}s / unit"

            picklists.append(
                {
                    "id": r.id,
                    "picklist_no": r.picklist_no,
                    "created_at": r.created_at.strftime("%d %b, %I:%M %p"),
                    "status": r.status.value,
                    "progress": f"{int(r.picked)}/{int(r.total)}",
                    "label_issues": int(r.label_issues or 0),
                    "issue_details": issue_list,
                    "percent": (r.picked / r.total * 100) if r.total > 0 else 0,
                    "avg_time": avg_time,
                    "total_net_time": total_net_time,
                }
            )

        return APIResponse.respond({"data": picklists, "total": total}, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/picklist/<int:picklist_id>", methods=["GET"])
@check_jwt
def get_picklist_details(user_id, user_role, picklist_id):
    try:
        picklist = PackingPicklist.query.get_or_404(picklist_id)
        # Fetch items and join with Product to get Name, Image, and Barcode
        items = (
            db.session.query(
                PackingPicklistItem.id,
                PackingPicklistItem.total_qty,
                PackingPicklistItem.picked_qty,
                Product.sku,
                Product.name,
                Product.image_url.label("image"),
                Product.bin,
                Product.barcode,
            )
            .join(Product, PackingPicklistItem.product_id == Product.id)
            .filter(PackingPicklistItem.picklist_id == picklist_id)
            .all()
        )

        processed_items = []
        for row in items:
            row_dict = dict(row._asdict())
            row_dict["image"] = (
                get_sas_url(row_dict.get("image"), is_image=True)
                if row_dict.get("image")
                else None
            )
            processed_items.append(row_dict)

        return APIResponse.respond(
            {
                "info": {"picklist_no": picklist.picklist_no},
                "items": processed_items,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/pick-item/<int:item_id>", methods=["POST"])
@check_jwt
def update_pick_progress(user_id, user_role, item_id):
    try:
        item = PackingPicklistItem.query.get_or_404(item_id)
        increment = request.json.get("increment", 1)

        if item.picked_qty + increment <= item.total_qty:
            item.picked_qty += increment
            if item.picked_qty == item.total_qty:
                item.status = "picked"
            record_activity(item.picklist_id, ActivityTypeEnum.picklist)
            db.session.commit()
            return APIResponse.respond(
                {"success": True, "new_qty": item.picked_qty}, 200
            )

        return APIResponse.respond({"error": "Exceeds total quantity"}, 400)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route("/report-label-issue/<int:item_id>", methods=["POST"])
@check_jwt
def report_label_issue(user_id, user_role, item_id):
    try:
        item = PackingPicklistItem.query.get_or_404(item_id)
        # Increment both picked_qty and label_missing_qty
        if item.picked_qty < item.total_qty:
            item.picked_qty += 1
            item.label_missing_qty += 1
            if item.picked_qty == item.total_qty:
                item.status = "picked"
            record_activity(item.picklist_id, ActivityTypeEnum.picklist)
            db.session.commit()
            return APIResponse.respond({"success": True}, 200)
        return APIResponse.respond({"error": "Already fully picked"}, 400)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route("/finalize-picklist/<int:picklist_id>", methods=["POST"])
@check_jwt
def finalize_picklist(user_id, user_role, picklist_id):
    try:
        picklist = PackingPicklist.query.get_or_404(picklist_id)

        # Optional: Check if picking is actually complete
        # if any(item.picked_qty < item.total_qty for item in picklist.items):
        #     return APIResponse.respond({"error": "Picking not complete"}, 400)

        picklist.status = "picked"  # Ensure your Enum supports this string
        finalize_activity(picklist.id, ActivityTypeEnum.picklist)
        db.session.commit()
        return APIResponse.respond({"success": True}, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route("/manifests", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_manifest_summary(user_id, user_role):
    try:
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 10, type=int)

        # -------------------------------
        # ORDER LEVEL AGGREGATION
        # -------------------------------
        manifest_orders = (
            db.session.query(
                PackingOrder.manifest_no.label("manifest_no"),
                PackingOrder.channel.label("channel"),
                db.func.min(PackingOrder.created_at).label("uploaded_at"),
                db.func.count(PackingOrder.id).label("total_orders"),
                db.func.count(db.case((PackingOrder.packed_at.isnot(None), 1))).label(
                    "packed_orders"
                ),
                db.func.sum(PackingOrder.total_qty).label("total_qty"),
            )
            .filter(PackingOrder.status == "pending")
            .group_by(PackingOrder.manifest_no, PackingOrder.channel)
            .subquery()
        )

        # -------------------------------
        # ITEM LEVEL IMAGE ISSUES
        # -------------------------------
        manifest_issues = (
            db.session.query(
                PackingOrder.manifest_no.label("manifest_no"),
                db.func.count(PackingOrderItem.id).label("image_issues"),
            )
            .join(
                PackingOrderItem, PackingOrder.id == PackingOrderItem.packing_order_id
            )
            .filter(PackingOrderItem.image_issue != ImageIssueEnum.none)
            .group_by(PackingOrder.manifest_no)
            .subquery()
        )

        # -------------------------------
        # MERGED BASE QUERY
        # -------------------------------
        merged_query = (
            db.session.query(
                manifest_orders.c.manifest_no,
                manifest_orders.c.channel,
                manifest_orders.c.uploaded_at,
                manifest_orders.c.total_orders,
                manifest_orders.c.packed_orders,
                manifest_orders.c.total_qty,
                db.func.coalesce(manifest_issues.c.image_issues, 0).label(
                    "image_issues"
                ),
            )
            .outerjoin(
                manifest_issues,
                manifest_orders.c.manifest_no == manifest_issues.c.manifest_no,
            )
            .order_by(manifest_orders.c.uploaded_at.desc())
        )

        # Count total distinct manifests (before pagination)
        total = (
            db.session.query(db.func.count(db.distinct(PackingOrder.manifest_no)))
            .filter(PackingOrder.status == "pending")
            .scalar()
            or 0
        )

        # Apply pagination
        if limit == -1:
            final = merged_query.all()
        else:
            offset = (page - 1) * limit
            final = merged_query.offset(offset).limit(limit).all()

        # Batch-fetch activity logs only for manifest_nos on this page
        page_manifest_nos = [str(r.manifest_no) for r in final]
        logs = WarehouseActivityLog.query.filter(
            WarehouseActivityLog.activity_type == ActivityTypeEnum.manifest_qc,
            WarehouseActivityLog.reference_id.in_(page_manifest_nos),
        ).all()
        log_map = {str(l.reference_id): l for l in logs}

        manifests = []
        for r in final:
            log = log_map.get(str(r.manifest_no))
            avg_time = "N/A"
            total_net_time = "N/A"
            if log and log.start_time:
                end_t = log.end_time or log.last_action_at or log.start_time
                start_naive = (
                    log.start_time.replace(tzinfo=None)
                    if log.start_time.tzinfo
                    else log.start_time
                )
                end_naive = end_t.replace(tzinfo=None) if end_t.tzinfo else end_t
                gross_secs = (end_naive - start_naive).total_seconds()
                net_secs = max(0, gross_secs - log.break_duration)

                hrs = int(net_secs // 3600)
                mins = int((net_secs % 3600) // 60)
                if hrs > 0:
                    total_net_time = f"{hrs}h {mins}m"
                elif mins > 0:
                    total_net_time = f"{mins}m"
                else:
                    total_net_time = f"{int(net_secs)}s"

                packed_orders = int(r.packed_orders) if r.packed_orders else 0
                if packed_orders > 0:
                    avg = int(net_secs / packed_orders)
                    if avg >= 60:
                        m = avg // 60
                        s = avg % 60
                        avg_time = f"{m}m {s}s / order"
                    else:
                        avg_time = f"{avg}s / order"

            manifests.append(
                {
                    "manifest_no": r.manifest_no,
                    "channel": r.channel,
                    "created_at": r.uploaded_at.strftime("%d %b, %I:%M %p"),
                    "progress": f"{int(r.packed_orders)}/{int(r.total_orders)}",
                    "total_orders": int(r.total_orders or 0),
                    "total_qty": int(r.total_qty or 0),
                    "image_issues": int(r.image_issues or 0),
                    "percent": (
                        (r.packed_orders / r.total_orders) * 100
                        if r.total_orders > 0
                        else 0
                    ),
                    "avg_time": avg_time,
                    "total_net_time": total_net_time,
                }
            )

        return APIResponse.respond({"data": manifests, "total": total}, 200)

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route(
    "/manifest/<string:manifest_no>/pending",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_pending_manifest_orders(user_id, user_role, manifest_no):
    try:
        orders = (
            db.session.query(
                PackingOrder.order_no,
                PackingOrder.barcode,
                PackingOrder.channel,
                PackingOrder.total_qty,
                PackingOrder.created_at,
            )
            .filter(
                PackingOrder.manifest_no == manifest_no,
                PackingOrder.packed_at.is_(None),
            )
            .order_by(PackingOrder.created_at.asc())
            .all()
        )

        pending = []

        for o in orders:
            pending.append(
                {
                    "order_no": o.order_no,
                    "barcode": o.barcode,
                    "channel": o.channel,
                    "total_qty": o.total_qty,
                    "created_at": o.created_at.strftime("%d %b, %I:%M %p"),
                }
            )

        return APIResponse.respond(pending, 200)

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route(
    "/manifest/<string:manifest_no>/send-email",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def send_manifest_issue_email(user_id, user_role, manifest_no):
    try:
        results = (
            db.session.query(
                Product.sku,
                Product.name,
                PackingOrder.channel,
                PackingOrderItem.image_issue,
                db.func.count(PackingOrderItem.id).label("occurrences"),
            )
            .join(PackingOrderItem, Product.id == PackingOrderItem.product_id)
            .join(PackingOrder, PackingOrder.id == PackingOrderItem.packing_order_id)
            .filter(
                PackingOrder.manifest_no == manifest_no,
                PackingOrderItem.image_issue != ImageIssueEnum.none,
            )
            .group_by(
                Product.sku,
                Product.name,
                PackingOrder.channel,
                PackingOrderItem.image_issue,
            )
            .all()
        )

        if not results:
            return APIResponse.respond({"message": "No issues found"}, 200)
        channel = results[0].channel
        # --------------------------
        # BUILD TABLE ROWS
        # --------------------------
        table_rows = ""

        for r in results:
            issue_str = r.image_issue.value
            issue_color = "#d97706" if issue_str == "wrong" else "#dc2626"

            table_rows += f"""
            <tr>
                <td style="padding:10px; border:1px solid #e2e8f0; font-family:monospace;text-align:center;">
                    {r.sku}
                </td>
                <td style="padding:10px; border:1px solid #e2e8f0; color:{issue_color}; font-weight:bold; text-align:center;">
                    {issue_str}
                </td>
                <td style="padding:10px; border:1px solid #e2e8f0; text-align:center;">
                    {r.name}
                </td>
                <td style="padding:10px; border:1px solid #e2e8f0; text-align:center;">
                    {r.occurrences}
                </td>
            </tr>
            """

        # --------------------------
        # BUILD EMAIL OUTSIDE LOOP
        # --------------------------
        subject = f"Image Issues - Manifest {manifest_no} - {channel}"

        html_body = f"""
        <html>
        <body>
        <h2 style="color:#2563eb;">Warehouse Image Correction Report</h2>
            <p>Hello Team,</p>
            <p>The following SKUs have been flagged by the Warehouse team. Please update the images in the Product Master.</p>
            <p>Manifest: <b>{manifest_no} - {channel}</b></p>
            <table style="width:100%; border-collapse:collapse;">
                <thead>
                    <tr>
                        <th style="padding:10px; border:1px solid #e2e8f0;">SKU</th>
                        <th style="padding:10px; border:1px solid #e2e8f0;">Issue</th>
                        <th style="padding:10px; border:1px solid #e2e8f0;">Name</th>
                        <th style="padding:10px; border:1px solid #e2e8f0;">Reports</th>
                    </tr>
                </thead>
                <tbody>{table_rows}</tbody>
            </table>
        </body>
        </html>
        """

        from core.libs.helpers import send_warehouse_email

        recipients = [
            "aarti@hairdramacompany.com",
            "manali@hairdramacompany.com",
            "Abhishek@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
            "kusum.chauhan@hairdramacompany.com",
            "vivek.pawar@hairdramacompany.com",
            "tulsiram.prajapat@hairdramacompany.com",
        ]
        # recipients = ["shiva@hairdramacompany.com"]
        success = send_warehouse_email(
            subject=subject, recipients=recipients, html=html_body
        )

        if success:
            return APIResponse.respond({"message": "Mail Sent"}, 200)
        else:
            return APIResponse.respond({"error": "Mail Failed"}, 500)

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route(
    "/manifest/<string:manifest_no>/close",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def close_manifest(user_id, user_role, manifest_no):
    try:
        (
            db.session.query(PackingOrder)
            .filter(PackingOrder.manifest_no == manifest_no)
            .update({"status": "packed"}, synchronize_session=False)
        )

        finalize_activity(manifest_no, ActivityTypeEnum.manifest_qc)
        db.session.commit()

        return APIResponse.respond({"message": f"{manifest_no} closed"}, 200)

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route("/transporters", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_transporter_summary(user_id, user_role):
    try:
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 10, type=int)

        # Cast created_at to date to group by day
        date_expr = db.func.date(PackingOrder.created_at)
        transporter_expr = db.func.coalesce(PackingOrder.transporter_name, "UNASSIGNED")

        base_query = (
            db.session.query(
                date_expr.label("upload_date"),
                transporter_expr.label("transporter_name"),
                db.func.count(PackingOrder.id).label("total_orders"),
                db.func.count(db.case((PackingOrder.packed_at.isnot(None), 1))).label(
                    "qc_done"
                ),
            )
            .filter(PackingOrder.is_transporter_picked == False)  # noqa: E712
            .group_by(date_expr, transporter_expr)
            .order_by(date_expr.desc())
        )

        # Count distinct (date, transporter) groups
        total = (
            db.session.query(db.func.count())
            .select_from(
                db.session.query(
                    date_expr.label("d"),
                    transporter_expr.label("t"),
                )
                .filter(PackingOrder.is_transporter_picked == False)  # noqa: E712
                .group_by(date_expr, transporter_expr)
                .subquery()
            )
            .scalar()
        ) or 0

        # Apply pagination
        if limit == -1:
            results = base_query.all()
        else:
            offset = (page - 1) * limit
            results = base_query.offset(offset).limit(limit).all()

        transporters = []
        for r in results:
            date_str = (
                r.upload_date.strftime("%d %b %Y")
                if hasattr(r.upload_date, "strftime")
                else str(r.upload_date)
            )
            transporters.append(
                {
                    "date": date_str,
                    "raw_date": str(r.upload_date),
                    "transporter": r.transporter_name,
                    "total_orders": r.total_orders,
                    "qc_done": r.qc_done,
                    "progress": f"{r.qc_done}/{r.total_orders}",
                    "percent": (
                        (r.qc_done / r.total_orders * 100) if r.total_orders > 0 else 0
                    ),
                }
            )

        return APIResponse.respond({"data": transporters, "total": total}, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@packing_resources.route(
    "/transporter/mark-picked", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def mark_transporter_picked(user_id, user_role):
    try:
        data = request.get_json()
        transporter = data.get("transporter")
        date_str = data.get("date")

        if not transporter or not date_str:
            return APIResponse.respond({"error": "Missing parameters"}, 400)

        # Match exactly what was grouped
        if transporter == "UNASSIGNED":
            trans_filter = (PackingOrder.transporter_name.is_(None)) | (
                PackingOrder.transporter_name == ""
            )
        else:
            trans_filter = PackingOrder.transporter_name == transporter

        (
            db.session.query(PackingOrder)
            .filter(trans_filter)
            .filter(db.func.date(PackingOrder.created_at) == date_str)
            .filter(PackingOrder.is_transporter_picked == False)
            .update({"is_transporter_picked": True}, synchronize_session=False)
        )
        db.session.commit()

        return APIResponse.respond(
            {"message": "Successfully marked transporter orders as true."}, 200
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route("/mark-all-packed", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def mark_all_packed_by_date(user_id, user_role):
    """
    Bulk-mark all pending packing_orders as 'packed'
    where created_at is on or before the given date.

    Body: { "date": "YYYY-MM-DD" }
    """
    try:
        from datetime import datetime, timezone

        data = request.get_json()
        date_str = data.get("date") if data else None

        if not date_str:
            return APIResponse.respond({"error": "Missing 'date' parameter"}, 400)

        try:
            # Parse the date and build the upper bound as end-of-day (23:59:59 UTC)
            cutoff_date = datetime.strptime(date_str, "%Y-%m-%d").replace(
                hour=23, minute=59, second=59, tzinfo=timezone.utc
            )
        except ValueError:
            return APIResponse.respond(
                {"error": "Invalid date format. Use YYYY-MM-DD"}, 400
            )

        updated = (
            db.session.query(PackingOrder)
            .filter(
                PackingOrder.status == "pending",
                PackingOrder.created_at <= cutoff_date,
            )
            .update({"status": "packed"}, synchronize_session=False)
        )

        db.session.commit()

        return APIResponse.respond(
            {"message": f"{updated} order(s) marked as packed up to {date_str}"},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route(
    "/transporter/mark-all-picked", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def mark_all_transporter_picked_by_date(user_id, user_role):
    """
    Bulk-mark is_transporter_picked = True for all packing_orders
    where is_transporter_picked is False and created_at <= end-of-day on given date.

    Body: { "date": "YYYY-MM-DD" }
    """
    try:
        from datetime import datetime, timezone

        data = request.get_json()
        date_str = data.get("date") if data else None

        if not date_str:
            return APIResponse.respond({"error": "Missing 'date' parameter"}, 400)

        try:
            cutoff_date = datetime.strptime(date_str, "%Y-%m-%d").replace(
                hour=23, minute=59, second=59, tzinfo=timezone.utc
            )
        except ValueError:
            return APIResponse.respond(
                {"error": "Invalid date format. Use YYYY-MM-DD"}, 400
            )

        updated = (
            db.session.query(PackingOrder)
            .filter(
                PackingOrder.is_transporter_picked == False,  # noqa: E712
                PackingOrder.created_at <= cutoff_date,
            )
            .update({"is_transporter_picked": True}, synchronize_session=False)
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"{updated} order(s) marked as transporter picked up to {date_str}"
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)


@packing_resources.route(
    "/picklist/mark-all-picked", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def mark_all_picklists_picked_by_date(user_id, user_role):
    """
    Bulk-mark status = 'picked' for all packing_picklists
    where status == 'pending' and created_at <= end-of-day on the given date.

    Body: { "date": "YYYY-MM-DD" }
    """
    try:
        from datetime import datetime, timezone

        data = request.get_json()
        date_str = data.get("date") if data else None

        if not date_str:
            return APIResponse.respond({"error": "Missing 'date' parameter"}, 400)

        try:
            cutoff_date = datetime.strptime(date_str, "%Y-%m-%d").replace(
                hour=23, minute=59, second=59, tzinfo=timezone.utc
            )
        except ValueError:
            return APIResponse.respond(
                {"error": "Invalid date format. Use YYYY-MM-DD"}, 400
            )

        updated = (
            db.session.query(PackingPicklist)
            .filter(
                PackingPicklist.status == PicklistStatusEnum.pending,
                PackingPicklist.created_at <= cutoff_date,
            )
            .update({"status": PicklistStatusEnum.picked}, synchronize_session=False)
        )

        db.session.commit()

        return APIResponse.respond(
            {"message": f"{updated} picklist(s) marked as picked up to {date_str}"},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=True)
