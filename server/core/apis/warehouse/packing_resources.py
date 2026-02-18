import tempfile
import os
from lxml import etree
from flask import Blueprint, request
from sqlalchemy import text
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.helpers import (
    get_ist_now,
    send_email,
    get_today_date,
    send_warehouse_email,
)
from core.models.product.product import Product
from core.models.warehouse.packing import PackingOrder, PackingOrderItem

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

        # Extract Channel (e.g., Shopify, Amazon)
        channel_node = tree.xpath(
            "//ss:Data[contains(text(),'Fulfilment location')]", namespaces=ns
        )
        channel = "UNKNOWN"
        if channel_node:
            val = channel_node[0].text
            if ":" in val:
                channel = val.split(":")[1].strip()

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

        # 3. Process Data with Order Mapping
        orders_map = {}
        all_cleaned_skus = set()
        now = get_ist_now()

        # Skip header rows (index 8 onwards based on your previous logic)
        for row in raw_data[8:]:
            if len(row) < 8:
                continue

            order_no = str(row[1]).strip()
            barcode = str(row[7]).strip()
            # Clean SKU (Remove spaces/newlines)
            sku_raw = (
                str(row[6]).replace("\n", "").replace("\r", "").replace(" ", "").strip()
            )
            qty_raw = str(row[5]).strip()

            if not order_no or order_no == "nan" or not barcode:
                continue

            if order_no not in orders_map:
                orders_map[order_no] = {"barcode": barcode, "qty": 0, "skus": []}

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
            order.total_qty = o_data["qty"]
            order.channel = channel
            order.status = "pending"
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
        db.session.rollback()
        return HDCoError.server_error(error=e)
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
                    "image_url": item.product.image_url,
                }
            )

        return APIResponse.respond(
            {
                "order_no": order.order_no,
                "total_qty": order.total_qty,
                "barcode": order.barcode,
                "items": items_data,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e)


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

        # Mark as Packed
        order.packed_at = now
        order.status = "packed"

        db.session.commit()
        return APIResponse.respond({"message": "Order QC Successful"}, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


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
                        "image": item.product.image_url,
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
        return HDCoError.server_error(error=e)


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
                "image": r[2],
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
        # main_recipients = [
        #     "aarti@hairdramacompany.com",
        #     "manali@hairdramacompany.com",
        #     "Abhishek@hairdramacompany.com",
        #     "Preksha@hairdramacompany.com",
        #     "kusum.chauhan@hairdramacompany.com",
        # ]
        # cc_recipients = ["vivek.pawar@hairdramacompany.com"]

        main_recipients = ["shiva@hairdramacompany.com"]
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
        return HDCoError.server_error(error=e)
