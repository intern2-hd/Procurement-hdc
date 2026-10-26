from flask import current_app
from flask_mail import Mail, Message
import os
import threading
import logging
import datetime
import pytz
import math
from core import app, db
from core.models.product.product import Product, TypeEnum
from core.models.product.bombing import ProductBombing, ProductBOM
from core.models.product.BOMMaterial import BOMMaterial
from core.models.user.user import User
from core.models.product.category.category import productCategory


def format_creation_time(created_val):
    if not created_val:
        return "N/A"
    dt = None
    if isinstance(created_val, str):
        try:
            dt = datetime.datetime.strptime(created_val, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            try:
                dt = datetime.datetime.fromisoformat(created_val)
            except ValueError:
                pass
    elif hasattr(created_val, "strftime"):
        dt = created_val

    if not dt:
        return str(created_val)

    # Note: Product timestamps use IST values stored in UTC-tagged timestamptz
    # columns (via helpers.get_ist_now()). The raw value IS already IST,
    # so no timezone conversion is needed here.
    if dt.tzinfo is not None:
        dt = dt.replace(tzinfo=None)

    # Format: 08:10 AM 19th may, 2026
    time_str = dt.strftime("%I:%M %p")
    day = dt.day
    if 10 <= day <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")
    month = dt.strftime("%B").lower()
    year = dt.strftime("%Y")
    return f"{time_str} {day}{suffix} {month}, {year}"


def format_duration(start_dt, end_dt):
    if not start_dt or not end_dt:
        return "N/A"

    if isinstance(start_dt, str):
        try:
            start_dt = datetime.datetime.strptime(start_dt, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            try:
                start_dt = datetime.datetime.fromisoformat(start_dt)
            except ValueError:
                return "N/A"

    if isinstance(end_dt, str):
        try:
            end_dt = datetime.datetime.strptime(end_dt, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            try:
                end_dt = datetime.datetime.fromisoformat(end_dt)
            except ValueError:
                return "N/A"

    if hasattr(start_dt, "tzinfo") and start_dt.tzinfo is not None:
        start_dt = start_dt.replace(tzinfo=None)
    if hasattr(end_dt, "tzinfo") and end_dt.tzinfo is not None:
        end_dt = end_dt.replace(tzinfo=None)

    diff = end_dt - start_dt
    total_seconds = int(diff.total_seconds())
    if total_seconds < 0:
        return "0m"

    days = total_seconds // 86400
    hours = (total_seconds % 86400) // 3600
    minutes = (total_seconds % 3600) // 60

    parts = []
    if days > 0:
        parts.append(f"{days}d")
    if hours > 0:
        parts.append(f"{hours}h")
    if minutes > 0 or not parts:
        parts.append(f"{minutes}m")

    return " ".join(parts)


def format_seconds(total_seconds):
    if total_seconds is None:
        return "N/A"

    total_seconds = int(total_seconds)
    if total_seconds < 0:
        return "0s"

    days = total_seconds // 86400
    hours = (total_seconds % 86400) // 3600
    minutes = (total_seconds % 3600) // 60
    seconds = total_seconds % 60

    parts = []
    if days > 0:
        parts.append(f"{days}d")
        if hours > 0 or minutes > 0:
            parts.append(f"{hours}h")
        if minutes > 0:
            parts.append(f"{minutes}m")
    elif hours > 0:
        parts.append(f"{hours}h")
        if minutes > 0:
            parts.append(f"{minutes}m")
    elif minutes > 0:
        parts.append(f"{minutes}m")
        if seconds > 0:
            parts.append(f"{seconds}s")
    else:
        parts.append(f"{seconds}s")

    return " ".join(parts)


def get_pending_stage_info(product):
    """
    Evaluates the current state of a Finished Goods product and returns:
    (current_stage, pending_dict)

    Stages:
      2: Core Data Completion (Operational Data)
      3: Barcode Registration
      4: ERP Sync Checkpoints
      5: Final Approval
      None: Product is fully configured and approved, or is not Finished Goods.

    pending_dict is structured as: { recipient_email: [list of pending field descriptions] }
    """
    # 1. Verify Finished Goods Type
    is_fg = False
    if product.type:
        if isinstance(product.type, str):
            is_fg = product.type.lower() in ("finished_goods", "finished goods")
        elif hasattr(product.type, "value"):
            is_fg = product.type.value.lower() in ("finished goods", "finished_goods")
        else:
            is_fg = str(product.type).lower() in ("finished_goods", "finished goods")

    if not is_fg:
        return None, {}

    if product.is_product_approved:
        return None, {}

    # Get creator email
    creator_email = None
    if product.created_by:
        creator = User.query.get(product.created_by)
        if creator and creator.email:
            creator_email = creator.email.strip()
    if not creator_email:
        creator_email = "admin@admin.com"  # Fallback admin

    # --- STAGE 2: Core Data Audits ---
    stage2_pending = {}

    # A. Name & Description (Mitva Shah)
    mitva_pending = []
    if not product.name or not product.name.strip():
        mitva_pending.append("Product Name")
    if not product.description or not product.description.strip():
        mitva_pending.append("Product Description")
    if mitva_pending:
        stage2_pending["mitva.shah@hairdramacompany.com"] = (
            stage2_pending.get("mitva.shah@hairdramacompany.com", []) + mitva_pending
        )

    # B. MRP, ASP, Collections (Aarti)
    has_tags = len(product.tag_links) > 0 if product.tag_links else False
    aarti_pending = []
    if not product.mrp or product.mrp <= 0:
        aarti_pending.append("MRP")
    if not product.asp or product.asp <= 0:
        aarti_pending.append("ASP")
    if not has_tags:
        aarti_pending.append("Collections (Tags)")
    if aarti_pending:
        stage2_pending["aarti@hairdramacompany.com"] = (
            stage2_pending.get("aarti@hairdramacompany.com", []) + aarti_pending
        )

    # C. COGS, Weight, Height, Length, Width
    creator_pending = []
    if not product.cogs or product.cogs <= 0:
        creator_pending.append("COGS")

    dimensions_pending = []
    if product.requires_dimensions is not False:
        if not product.weight or product.weight <= 0:
            dimensions_pending.append("Weight")
        if not product.height_dimension or product.height_dimension <= 0:
            dimensions_pending.append("Height")
        if not product.length_dimension or product.length_dimension <= 0:
            dimensions_pending.append("Length")
        if not product.width_dimension or product.width_dimension <= 0:
            dimensions_pending.append("Width")

    if creator_pending:
        stage2_pending[creator_email] = (
            stage2_pending.get(creator_email, []) + creator_pending
        )

    if dimensions_pending:
        dimensions_email = (
            "nagji@hairdramacompany.com" if product.is_bundle else creator_email
        )
        stage2_pending[dimensions_email] = (
            stage2_pending.get(dimensions_email, []) + dimensions_pending
        )

    # C.5 Procurement Type (Creator)
    if not product.procurement_types:
        stage2_pending[creator_email] = stage2_pending.get(creator_email, []) + [
            "Procurement Type"
        ]

    # E. BOM (Creator) - Only if Job-work or In-house (IDs 1, 3)
    is_inhouse_or_jobwork = any(
        pt.id in (1, 3) or (pt.name and pt.name.lower() in ("in-house", "job-work"))
        for pt in product.procurement_types
    )
    has_bom = (
        BOMMaterial.query.filter_by(parent_id=product.id).first() is not None
        or ProductBOM.query.filter_by(parent_id=product.id).first() is not None
        or ProductBombing.query.filter_by(product_id=product.id).first() is not None
    )

    if is_inhouse_or_jobwork and not has_bom:
        stage2_pending[creator_email] = stage2_pending.get(creator_email, []) + [
            "Bill of Materials (BOM) components"
        ]

    # F. Min Batch Qty (Preksha) - Only if In-house (ID 1)
    is_inhouse = any(
        pt.id == 1 or (pt.name and pt.name.lower() == "in-house")
        for pt in product.procurement_types
    )
    if is_inhouse and (not product.min_batch_qty or product.min_batch_qty <= 0):
        stage2_pending["preksha@hairdramacompany.com"] = stage2_pending.get(
            "preksha@hairdramacompany.com", []
        ) + ["Minimum Batch Quantity"]

    # G. HSN (Tulsiram Prajapat)
    if not product.hsn:
        stage2_pending["tulsiram.prajapat@hairdramacompany.com"] = stage2_pending.get(
            "tulsiram.prajapat@hairdramacompany.com", []
        ) + ["HSN Code"]

    # H. Final Images (Sanket) - No longer mandatory, removed from stage 2 requirements

    # --- PARALLEL DATA (Required for final approval, sent at every stage) ---
    parallel_pending = {}
    if not product.competitor_price:
        parallel_pending["manali@hairdramacompany.com"] = [
            "Competitor Price / Sweet Spot Price"
        ]
    if not product.min_launch_qty:
        parallel_pending["aarti@hairdramacompany.com"] = ["Min Launch Qty"]

    is_packaging_bom_missing = False
    if product.is_bundle:
        has_packaging_bom = (
            db.session.query(BOMMaterial.id)
            .join(Product, BOMMaterial.component_id == Product.id)
            .filter(
                BOMMaterial.parent_id == product.id, Product.type == TypeEnum.packaging
            )
            .first()
            is not None
        )
        if not has_packaging_bom:
            is_packaging_bom_missing = True
            parallel_pending["sanket@hairdramacompany.com"] = parallel_pending.get(
                "sanket@hairdramacompany.com", []
            ) + ["BOM Packaging Component"]

    def merge_parallel(target_dict):
        for k, v in parallel_pending.items():
            target_dict[k] = target_dict.get(k, []) + v
        return target_dict

    # If anything in Stage 2 is pending, block later stages
    if stage2_pending:
        return 2, merge_parallel(stage2_pending)

    # --- STAGE 3: Barcode Check ---
    requires_barcode = product.requires_barcode_sku is not False

    stage3_pending = {}

    if requires_barcode and (not product.barcode or not product.barcode.strip()):
        barcode_pending = {
            "nagji@hairdramacompany.com": ["Barcode Registration"],
            "tulsiram.prajapat@hairdramacompany.com": ["Barcode Registration"],
        }
        for k, v in barcode_pending.items():
            stage3_pending[k] = stage3_pending.get(k, []) + v

    if stage3_pending or is_packaging_bom_missing:
        return 3, merge_parallel(stage3_pending)

    # --- STAGE 4: ERP Integrations (Vinculum & Tally) ---
    erp_pending = {}
    if not product.created_in_vinculum:
        erp_pending["sabina.shaikh@hairdramacompany.com"] = ["Register in Vinculum"]
        erp_pending["nagji@hairdramacompany.com"] = ["Register in Vinculum (Backup)"]
    if not product.created_in_tally:
        erp_pending["tulsiram.prajapat@hairdramacompany.com"] = [
            "Register in Tally ERP"
        ]
        erp_pending["bhaskar@hairdramacompany.com"] = ["Register in Tally ERP"]

    if erp_pending:
        return 4, merge_parallel(erp_pending)

    # --- STAGE 5: Final Approval & Parallel Data ---
    if parallel_pending:
        return 5, parallel_pending

    if not product.is_product_approved:
        approval_pending = {
            "tulsiram.prajapat@hairdramacompany.com": ["Final Product Approval to Live"]
        }
        return 5, approval_pending

    return None, {}


def _send_new_sku_creation_email_sync(product):
    """
    Sends a combined creation email containing the SKU, creation details, and a table
    mapping action person to their pending data fields.
    """
    # 1. Evaluate current pending stage details
    stage, pending_dict = get_pending_stage_info(product)
    if not stage:
        return

    # Build table rows from pending_dict
    table_rows = ""
    for idx, (email, fields) in enumerate(pending_dict.items()):
        fields_list = ", ".join(fields)
        table_rows += f"""
        <tr style="background-color: { '#f9f9f9' if idx % 2 == 0 else '#ffffff' };">
            <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold; color: #333;">{email}</td>
            <td style="padding: 10px; border: 1px solid #ddd; color: #c62828;">{fields_list}</td>
        </tr>
        """

    # Fetch creator details
    creator_name = "N/A"
    if product.created_by:
        creator = User.query.get(product.created_by)
        if creator:
            creator_name = (
                creator.name or creator.email or f"User ID {product.created_by}"
            )

    created_at_str = format_creation_time(product.created_at)

    # To recipients: anyone holding pending Stage 2 (or other) actions
    recipients = list(pending_dict.keys())
    if not recipients:
        return

    from core.libs.mr_email import setup_mail

    mail = setup_mail()
    cc_list = [
        "vivek.pawar@hairdramacompany.com",
        "shiva@hairdramacompany.com",
        "utsav@hairdramacompany.com",
    ]

    mail_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h2 style="color: #2e7d32; border-bottom: 2px solid #2e7d32; padding-bottom: 8px;">new SKU creation</h2>
        <p>Hello Team,</p>
        <p>A new Finished Goods SKU has been successfully created. Below are the details:</p>
        <table style="width: 100%; max-width: 600px; border-collapse: collapse; margin-bottom: 20px;">
            <tr>
                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9; width: 180px;">SKU</td>
                <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace; font-size: 1.1em; color: #c62828; font-weight: bold;">{product.sku}</td>
            </tr>
            <tr>
                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created At</td>
                <td style="padding: 8px; border: 1px solid #ddd;">{created_at_str}</td>
            </tr>
            <tr>
                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created By</td>
                <td style="padding: 8px; border: 1px solid #ddd;">{creator_name}</td>
            </tr>
        </table>

        <h3 style="color: #c62828;">Pending Stage {stage} Action Requirements:</h3>
        <table style="width: 100%; max-width: 600px; border-collapse: collapse;">
            <thead>
                <tr style="background-color: #f44336; color: white;">
                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left; width: 250px;">Action Person</th>
                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Pending Data / Fields</th>
                </tr>
            </thead>
            <tbody>
                {table_rows}
            </tbody>
        </table>
        <p style="margin-top: 20px;">Please check the product master in Procure  portal to configure or verify the required operational data.</p>
        <br>
        <p style="font-size: 0.9em; color: #777;">Regards,<br>HairDrama Company Portal</p>
    </body>
    </html>
    """

    msg = Message(
        subject="new SKU creation", recipients=recipients, cc=cc_list, html=mail_body
    )
    mail.send(msg)
    print(
        f"SKU Creation combined email sent for {product.sku} to {recipients} with CC to {cc_list}"
    )


def send_individual_sla_mail(product, recipient, items, stage):
    """
    Sends an individual, targeted notification email to a pending stage task owner without CC.
    """
    from core.libs.mr_email import setup_mail

    mail = setup_mail()

    items_str = ", ".join(items)

    if stage == 2:
        subject = f"Action Required: Pending Stage 2 details for SKU - {product.sku}"
        stage_desc = "Stage 2 (Core Data Completion)"
        detail_msg = f"Please complete the following missing fields for this product:<br><b style='color: #c62828;'>- {items_str}</b>"
    elif stage == 3:
        subject = (
            f"Action Required: Barcode registration needed for SKU - {product.sku}"
        )
        stage_desc = "Stage 3 (Barcode Registration)"
        detail_msg = "All core Stage 2 details are complete. Please register and update the barcode (EAN) for this SKU."
    elif stage == 4:
        subject = f"Action Required: ERP registration needed for SKU - {product.sku}"
        stage_desc = "Stage 4 (ERP Integration Sync)"
        detail_msg = f"This product is ready for ERP sync. Please complete:<br><b style='color: #0277bd;'>- {items_str}</b>"
    elif stage == 5:
        subject = f"Action Required: Final SKU approval needed for SKU - {product.sku}"
        stage_desc = "Stage 5 (Final Approval)"
        detail_msg = "This product has been fully configured and registered in ERP. Please review and approve this product to make it live."
    else:
        return

    # Calculate total SLA time taken since creation
    sla_time_taken = format_duration(product.created_at, datetime.datetime.utcnow())

    mail_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h3 style="color: #c62828;">Pending SKU Approval Action Required</h3>
        <p>Hello,</p>
        <p>The Finished Goods SKU <b style="font-family: monospace; font-size: 1.1em; color: #2e7d32;">{product.sku}</b> is currently pending at <b>{stage_desc}</b>.</p>
        <div style="background-color: #f9f9f9; padding: 15px; border-left: 4px solid #c62828; margin: 15px 0;">
            {detail_msg}
        </div>
        <p><b>Total SLA time taken since creation:</b> {sla_time_taken}</p>
        <p>Please log in to the Procure portal to complete your pending task.</p>
        <br>
        <p style="font-size: 0.9em; color: #777;">Regards,<br>Procure Portal</p>
    </body>
    </html>
    """

    msg = Message(subject=subject, recipients=[recipient], cc=[], html=mail_body)
    mail.send(msg)
    print(f"SLA Individual email sent for {product.sku} to {recipient} (no CC)")


def send_combined_sla_overdue_mail(product, pending_dict, stage, overdue_days):
    """
    Sends a combined notification email for an SLA-crossed SKU to all pending owners,
    with CC to management, listing all pending fields and who is responsible,
    showing 'overdue by X days' in the subject and first line.
    """
    from core.libs.mr_email import setup_mail

    mail = setup_mail()

    recipients = list(pending_dict.keys())
    if not recipients:
        return

    cc_list = [
        "vivek.pawar@hairdramacompany.com",
        "shiva@hairdramacompany.com",
    ]

    table_rows = ""
    for idx, (email, fields) in enumerate(pending_dict.items()):
        fields_list = ", ".join(fields)
        table_rows += f"""
        <tr style="background-color: { '#f9f9f9' if idx % 2 == 0 else '#ffffff' };">
            <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold; color: #333;">{email}</td>
            <td style="padding: 10px; border: 1px solid #ddd; color: #c62828;">{fields_list}</td>
        </tr>
        """

    subject = f"Overdue by {overdue_days} days: Pending actions for SKU - {product.sku}"

    mail_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h2 style="color: #c62828; border-bottom: 2px solid #c62828; padding-bottom: 8px;">
            Overdue by {overdue_days} days: Pending SKU Action Notice
        </h2>
        <p>Hello Team,</p>
        <p>The Finished Goods SKU <b style="font-family: monospace; font-size: 1.1em; color: #2e7d32;">{product.sku}</b> has crossed its 48-hour SLA and is currently overdue by <b>{overdue_days} days</b>.</p>

        <h3 style="color: #c62828;">Pending Stage {stage} Responsibilities:</h3>
        <table style="width: 100%; max-width: 600px; border-collapse: collapse; margin-top: 15px;">
            <thead>
                <tr style="background-color: #f44336; color: white;">
                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left; width: 250px;">Action Person</th>
                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Pending Data / Fields</th>
                </tr>
            </thead>
            <tbody>
                {table_rows}
            </tbody>
        </table>

        <p style="margin-top: 20px;">Please complete the outstanding attributes in the Product Master portal as soon as possible.</p>
        <br>
        <p style="font-size: 0.9em; color: #777;">Regards,<br>HairDrama Company Portal</p>
    </body>
    </html>
    """

    msg = Message(subject=subject, recipients=recipients, cc=cc_list, html=mail_body)
    mail.send(msg)
    print(
        f"SLA Combined Overdue email sent for {product.sku} to {recipients} with CC {cc_list}"
    )


# =========================================================================
# ASYNCHRONOUS / BACKGROUND THREAD WRAPPERS (TO AVOID API RESPONSE DELAYS)
# =========================================================================


def send_smart_product_notification(product_id, is_creation=False):
    """
    Triggers smart combined creation email notifications asynchronously in a background thread.
    This guarantees the API response returns instantly without blocking.
    """

    def thread_task():
        import time

        # Delay for 60 seconds to allow the frontend to submit BOM and image API requests
        time.sleep(60)

        # Open Application Context for SQLAlchemy database access in the thread
        with app.app_context():
            try:
                logging.info(
                    f"Background thread: Evaluating SKU email triggers for product ID {product_id}"
                )
                product = Product.query.get(product_id)
                if product:
                    # Verify Finished Goods Type & Not Approved
                    is_fg = False
                    if product.type:
                        if isinstance(product.type, str):
                            is_fg = product.type.lower() in (
                                "finished_goods",
                                "finished goods",
                            )
                        elif hasattr(product.type, "value"):
                            is_fg = product.type.value.lower() in (
                                "finished goods",
                                "finished_goods",
                            )
                        else:
                            is_fg = str(product.type).lower() in (
                                "finished_goods",
                                "finished goods",
                            )

                    if is_fg and not product.is_product_approved and is_creation:
                        _send_new_sku_creation_email_sync(product)
                logging.info(
                    f"Background thread: SKU email notifications sent successfully for product ID {product_id}"
                )
            except Exception as thread_err:
                logging.error(
                    f"Background thread error sending SKU email notifications for product ID {product_id}: {thread_err}"
                )

    # Spin up background thread
    bg_thread = threading.Thread(target=thread_task)
    bg_thread.start()


# =========================================================================
# SLA-BASED REMINDER AND INDIVIDUAL ALERTS (CRON TRIGGERED)
# =========================================================================


def send_daily_approval_reminder():
    """
    Gathers all unapproved Finished Goods products.
    Evaluates their pending stages and groups them:
      - Individual Digests (No CC): One email per responsible person with a table of all their pending SKUs.
      - Combined Overdue CC Digest (With CC): One email with all SLA-crossed SKUs sent to pending owners and CCed to management.
    """
    # 1. Fetch all unapproved products
    unapproved_products = Product.query.filter(
        Product.is_product_approved == False
    ).all()

    # 2. Filter only Finished Goods
    fg_products = []
    for product in unapproved_products:
        is_fg = False
        if product.type:
            if isinstance(product.type, str):
                is_fg = product.type.lower() in ("finished_goods", "finished goods")
            elif hasattr(product.type, "value"):
                is_fg = product.type.value.lower() in (
                    "finished goods",
                    "finished_goods",
                )
            else:
                is_fg = str(product.type).lower() in (
                    "finished_goods",
                    "finished_goods",
                )
        if is_fg:
            fg_products.append(product)

    if not fg_products:
        print("No unapproved Finished Goods found for SLA reminder.")
        return {"message": "No unapproved Finished Goods found"}, 200

    india_timezone = pytz.timezone("Asia/Kolkata")
    now_ist = datetime.datetime.now(pytz.utc).astimezone(india_timezone)

    recipient_digests = {}
    overdue_items = []

    for product in fg_products:
        stage, pending_dict = get_pending_stage_info(product)
        if not stage or not pending_dict:
            continue

        stage_desc_map = {
            2: "Stage 2 (Core Data Completion)",
            3: "Stage 3 (Barcode Registration)",
            4: "Stage 4 (ERP Integration Sync)",
            5: "Stage 5 (Final Approval)",
        }
        stage_desc = stage_desc_map.get(stage, f"Stage {stage}")

        # Parse created_at and localize to IST
        created_at_dt = product.created_at
        if created_at_dt:
            if isinstance(created_at_dt, str):
                try:
                    created_at_dt = datetime.datetime.strptime(
                        created_at_dt, "%Y-%m-%d %H:%M:%S"
                    )
                except ValueError:
                    created_at_dt = datetime.datetime.fromisoformat(created_at_dt)

            if created_at_dt.tzinfo is not None:
                created_at_dt = created_at_dt.replace(tzinfo=None)
            created_at_dt = india_timezone.localize(created_at_dt)
        else:
            created_at_dt = now_ist

        # Calculate age in hours
        age_hours = (now_ist - created_at_dt).total_seconds() / 3600
        is_overdue = age_hours > 48

        # Format age / status string
        if is_overdue:
            overdue_hours = age_hours - 48
            overdue_days = math.ceil(overdue_hours / 24)
            age_str = f"Overdue by {overdue_days} day(s)"
        else:
            if age_hours < 1:
                mins = math.ceil(age_hours * 60)
                age_str = f"Waiting for {mins} min"
            elif age_hours < 24:
                hours = math.ceil(age_hours)
                age_str = f"Waiting for {hours} hr(s)"
            else:
                days = int(age_hours // 24)
                hours = math.ceil(age_hours % 24)
                age_str = f"Waiting for {days}d {hours}h"

        # Populating individual digests
        for recipient, items in pending_dict.items():
            if recipient:
                if recipient not in recipient_digests:
                    recipient_digests[recipient] = []
                recipient_digests[recipient].append(
                    {
                        "sku": product.sku,
                        "items": items,
                        "stage_desc": stage_desc,
                        "age_str": age_str,
                        "is_overdue": is_overdue,
                    }
                )

        # Populating overdue list for CC email
        if is_overdue:
            overdue_hours = age_hours - 48
            overdue_days = math.ceil(overdue_hours / 24)
            overdue_items.append(
                {
                    "product": product,
                    "pending_dict": pending_dict,
                    "stage_desc": stage_desc,
                    "overdue_days": overdue_days,
                }
            )

    from core.libs.mr_email import setup_mail

    mail = setup_mail()

    sent_individual_count = 0
    # Send individual digests (no CC)
    for recipient, items_list in recipient_digests.items():
        table_rows = ""
        for idx, item in enumerate(items_list):
            fields_str = ", ".join(item["items"])
            color_style = (
                "color: #c62828; font-weight: bold;"
                if item["is_overdue"]
                else "color: #2e7d32;"
            )
            table_rows += f"""
            <tr style="background-color: { '#f9f9f9' if idx % 2 == 0 else '#ffffff' };">
                <td style="padding: 10px; border: 1px solid #ddd; font-family: monospace; font-weight: bold; color: #333;">{item["sku"]}</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #555;">{item["stage_desc"]}</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #777;">{fields_str}</td>
                <td style="padding: 10px; border: 1px solid #ddd; {color_style}">{item["age_str"]}</td>
            </tr>
            """

        mail_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <h3 style="color: #1565c0; border-bottom: 2px solid #1565c0; padding-bottom: 8px;">
                Daily Action Required: Pending SKU Approvals Digest
            </h3>
            <p>Hello,</p>
            <p>You have pending actions for the following Finished Goods SKUs. Please review and update them in the Product Master portal:</p>
            <table style="width: 100%; max-width: 800px; border-collapse: collapse; margin-top: 15px;">
                <thead>
                    <tr style="background-color: #1565c0; color: white;">
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">SKU</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Pending Stage</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Pending Fields</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">SLA Status</th>
                    </tr>
                </thead>
                <tbody>
                    {table_rows}
                </tbody>
            </table>
            <p style="margin-top: 20px;">Please complete the outstanding attributes in the Product Master portal as soon as possible.</p>
            <br>
            <p style="font-size: 0.9em; color: #777;">Regards,<br>HairDrama Company Portal</p>
        </body>
        </html>
        """

        try:
            msg = Message(
                subject="Daily Action Required: Pending SKU Approvals Digest",
                recipients=[recipient],
                cc=[],
                html=mail_body,
            )
            mail.send(msg)
            sent_individual_count += 1
            print(f"Digest email sent to pending owner: {recipient}")
        except Exception as e:
            print(f"Failed sending digest email to {recipient}: {e}")

    sent_combined_count = 0
    # Send combined overdue CC digest if there are overdue items
    if overdue_items:
        table_rows = ""
        all_overdue_recipients = set()

        # Sort by overdue days descending
        overdue_items.sort(key=lambda x: x["overdue_days"], reverse=True)
        max_overdue_days = overdue_items[0]["overdue_days"]

        for idx, item in enumerate(overdue_items):
            prod = item["product"]
            p_dict = item["pending_dict"]

            creator_name = "N/A"
            if prod.created_by:
                creator = User.query.get(prod.created_by)
                if creator:
                    creator_name = (
                        creator.name or creator.email or f"User ID {prod.created_by}"
                    )

            created_at_str = format_creation_time(prod.created_at)

            action_rows_text = []
            for email, fields in p_dict.items():
                if email:
                    all_overdue_recipients.add(email)
                    fields_str = ", ".join(fields)
                    action_rows_text.append(f"<b>{email}</b>: {fields_str}")

            actions_cell = "<br>".join(action_rows_text)

            table_rows += f"""
            <tr style="background-color: { '#f9f9f9' if idx % 2 == 0 else '#ffffff' };">
                <td style="padding: 10px; border: 1px solid #ddd; font-family: monospace; font-weight: bold; color: #c62828;">{prod.sku}</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #333;">{created_at_str}</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #555;">{creator_name}</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #c62828; font-weight: bold;">{item["overdue_days"]} day(s) overdue</td>
                <td style="padding: 10px; border: 1px solid #ddd; color: #333; font-size: 0.95em;">{actions_cell}</td>
            </tr>
            """

        cc_list = [
            "vivek.pawar@hairdramacompany.com",
            "shiva@hairdramacompany.com",
        ]
        recipients = list(all_overdue_recipients)
        if not recipients:
            recipients = cc_list

        subject = f"Overdue Alert: Pending SKU Approvals (Max Overdue by {max_overdue_days} days)"

        mail_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <h2 style="color: #c62828; border-bottom: 2px solid #c62828; padding-bottom: 8px;">
                Overdue SKU Approvals Digest
            </h2>
            <p>Hello Team,</p>
            <p>The following Finished Goods SKUs have crossed their 48-hour SLA and are currently overdue. Please review and expedite:</p>

            <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                <thead>
                    <tr style="background-color: #c62828; color: white;">
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">SKU</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Created At</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Created By</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Overdue Status</th>
                        <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Responsible & Pending Fields</th>
                    </tr>
                </thead>
                <tbody>
                    {table_rows}
                </tbody>
            </table>

            <p style="margin-top: 20px;">Please complete the outstanding attributes in the Product Master portal as soon as possible.</p>
            <br>
            <p style="font-size: 0.9em; color: #777;">Regards,<br>HairDrama Company Portal</p>
        </body>
        </html>
        """

        try:
            msg = Message(
                subject=subject, recipients=recipients, cc=cc_list, html=mail_body
            )
            mail.send(msg)
            sent_combined_count += 1
            print(
                f"SLA Combined Overdue digest email sent to {recipients} with CC {cc_list}"
            )
        except Exception as e:
            print(f"Failed sending combined SLA overdue digest email: {e}")

    return {
        "message": "SLA daily reminder processing completed",
        "combined_sent": sent_combined_count,
        "individual_sent": sent_individual_count,
    }, 200


def send_stage_transition_notification(product_id, stage_before):
    """
    Triggers stage transition notifications asynchronously in a background thread.
    """

    def thread_task():
        with app.app_context():
            try:
                logging.info(
                    f"Checking stage transition for product ID {product_id} (before: {stage_before})"
                )
                product = Product.query.get(product_id)
                if not product:
                    return

                # Verify Finished Goods Type
                is_fg = False
                if product.type:
                    if isinstance(product.type, str):
                        is_fg = product.type.lower() in (
                            "finished_goods",
                            "finished goods",
                        )
                    elif hasattr(product.type, "value"):
                        is_fg = product.type.value.lower() in (
                            "finished goods",
                            "finished_goods",
                        )
                    else:
                        is_fg = str(product.type).lower() in (
                            "finished_goods",
                            "finished goods",
                        )

                if not is_fg or product.is_product_approved:
                    return

                stage_after, pending_after = get_pending_stage_info(product)

                # Send email only if stage has progressed (stage_after > stage_before)
                # and both stage_before and stage_after are valid integers
                if (
                    stage_before is not None
                    and stage_after is not None
                    and stage_after > stage_before
                ):

                    logging.info(
                        f"Stage transition detected for SKU {product.sku}: {stage_before} -> {stage_after}"
                    )

                    recipients = list(pending_after.keys())
                    if not recipients:
                        return

                    stage_desc_map = {
                        2: "Stage 2 (Core Data Completion)",
                        3: "Stage 3 (Barcode Registration)",
                        4: "Stage 4 (ERP Integration Sync)",
                        5: "Stage 5 (Final Approval)",
                    }
                    stage_desc = stage_desc_map.get(stage_after, f"Stage {stage_after}")

                    # Build table rows from pending_after
                    table_rows = ""
                    for idx, (email, fields) in enumerate(pending_after.items()):
                        fields_list = ", ".join(fields)
                        table_rows += f"""
                        <tr style="background-color: { '#f9f9f9' if idx % 2 == 0 else '#ffffff' };">
                            <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold; color: #333;">{email}</td>
                            <td style="padding: 10px; border: 1px solid #ddd; color: #c62828;">{fields_list}</td>
                        </tr>
                        """

                    # Calculate current SLA time
                    sla_time_taken = format_duration(
                        product.created_at, datetime.datetime.utcnow()
                    )

                    # Fetch creator details
                    creator_name = "N/A"
                    if product.created_by:
                        creator = User.query.get(product.created_by)
                        if creator:
                            creator_name = (
                                creator.name
                                or creator.email
                                or f"User ID {product.created_by}"
                            )

                    created_at_str = format_creation_time(product.created_at)

                    from core.libs.mr_email import setup_mail

                    mail = setup_mail()

                    mail_body = f"""
                    <html>
                    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                        <h2 style="color: #1565c0; border-bottom: 2px solid #1565c0; padding-bottom: 8px;">
                            Action Required: SKU moved to {stage_desc}
                        </h2>
                        <p>Hello Team,</p>
                        <p>The Finished Goods SKU <b style="font-family: monospace; font-size: 1.1em; color: #1565c0;">{product.sku}</b> has progressed and is now pending at <b>{stage_desc}</b>.</p>

                        <h3 style="color: #333;">Product Details:</h3>
                        <table style="width: 100%; max-width: 600px; border-collapse: collapse; margin-bottom: 20px;">
                            <tr>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9; width: 180px;">SKU</td>
                                <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace; font-size: 1.1em; color: #1565c0; font-weight: bold;">{product.sku}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created At</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{created_at_str}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created By</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{creator_name}</td>
                            </tr>
                            <tr>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Current SLA Time</td>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">{sla_time_taken}</td>
                            </tr>
                        </table>

                        <h3 style="color: #1565c0;">Pending Stage Action Requirements:</h3>
                        <table style="width: 100%; max-width: 600px; border-collapse: collapse;">
                            <thead>
                                <tr style="background-color: #1565c0; color: white;">
                                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left; width: 250px;">Action Person</th>
                                    <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">Pending Data / Fields</th>
                                </tr>
                            </thead>
                            <tbody>
                                {table_rows}
                            </tbody>
                        </table>

                        <p style="margin-top: 20px;">Please check the product master in the Procure portal to configure or verify the required operational data.</p>
                        <br>
                        <p style="font-size: 0.9em; color: #777;">Regards,<br>Procure Portal Team</p>
                    </body>
                    </html>
                    """

                    msg = Message(
                        subject=f"Action Required: SKU {product.sku} moved to {stage_desc}",
                        recipients=recipients,
                        cc=[],
                        html=mail_body,
                    )
                    mail.send(msg)
                    logging.info(
                        f"Stage transition combined email sent for SKU {product.sku} to {recipients} (no CC)"
                    )
            except Exception as thread_err:
                logging.error(
                    f"Background thread error in send_stage_transition_notification: {thread_err}"
                )

    bg_thread = threading.Thread(target=thread_task)
    bg_thread.start()


def send_product_approval_notification(product_id):
    """
    Triggers SKU approval notification email asynchronously in a background thread.
    """

    def thread_task():
        with app.app_context():
            try:
                logging.info(
                    f"Sending product approval email for product ID {product_id}"
                )
                product = Product.query.get(product_id)
                if not product or not product.is_product_approved:
                    return

                # Recipient lists from environment variables
                recipients_env = os.getenv("PRODUCT_APPROVAL_RECIPIENTS")
                if recipients_env:
                    recipients = [
                        email.strip()
                        for email in recipients_env.split(",")
                        if email.strip()
                    ]
                else:
                    recipients = [
                        "tulsiram.prajapat@hairdramacompany.com",
                        "shiva@hairdramacompany.com",
                    ]

                cc_env = os.getenv("PRODUCT_APPROVAL_CC")
                if cc_env:
                    cc_list = [
                        email.strip() for email in cc_env.split(",") if email.strip()
                    ]
                else:
                    cc_list = [
                        "vivek.pawar@hairdramacompany.com",
                        "shiva@hairdramacompany.com",
                    ]

                from core.libs import helpers

                # Format creation / approval times
                created_at_str = format_creation_time(product.created_at)
                approved_at_str = format_creation_time(
                    product.approved_at or helpers.get_ist_now_datetime()
                )

                # Calculate total SLA time taken for approval
                total_sla_taken = format_duration(
                    product.created_at,
                    product.approved_at or helpers.get_ist_now_datetime(),
                )

                # Fetch creator and approver names
                creator_name = "N/A"
                if product.created_by:
                    creator = User.query.get(product.created_by)
                    if creator:
                        creator_name = (
                            creator.name
                            or creator.email
                            or f"User ID {product.created_by}"
                        )

                approver_name = "N/A"
                if product.approved_by_id:
                    approver = User.query.get(product.approved_by_id)
                    if approver:
                        approver_name = (
                            approver.name
                            or approver.email
                            or f"User ID {product.approved_by_id}"
                        )

                # Fetch Category and Size names
                category_name = "N/A"
                if product.category:
                    try:
                        cat = productCategory.query.get(product.category)
                        if cat:
                            category_name = cat.name or "N/A"
                    except Exception:
                        category_name = str(product.category)

                size_name = "N/A"
                if product.size:
                    try:
                        from core.models.product.size import Size

                        sz = Size.query.get(product.size)
                        if sz:
                            size_name = sz.name or "N/A"
                    except Exception:
                        size_name = str(product.size)

                from core.models.product.approval_event import ProductApprovalEvent

                events = (
                    ProductApprovalEvent.query.filter_by(product_id=product.id)
                    .order_by(ProductApprovalEvent.stage.asc())
                    .all()
                )
                timeline_html = """
                <h3 style="color: #333; margin-top: 30px;">Stage Wise Timeline:</h3>
                <table style="width: 100%; max-width: 800px; border-collapse: collapse; margin-bottom: 20px;">
                    <tr>
                        <th style="padding: 8px; border: 1px solid #ddd; background-color: #f9f9f9; text-align: left;">Stage & Total Time</th>
                        <th style="padding: 8px; border: 1px solid #ddd; background-color: #f9f9f9; text-align: left;">Fields</th>
                        <th style="padding: 8px; border: 1px solid #ddd; background-color: #f9f9f9; text-align: left;">Time Taken & Done By</th>
                    </tr>
                """
                if not events:
                    timeline_html += "<tr><td colspan='3' style='padding: 8px; border: 1px solid #ddd;'>No timeline data available.</td></tr>"
                else:
                    stages = {}
                    for ev in events:
                        stage_name = (
                            "Parallel Requirements"
                            if ev.stage == 0
                            else f"Stage {ev.stage}"
                        )
                        if stage_name not in stages:
                            stages[stage_name] = {"total_time": 0, "events": []}

                        time_taken = ev.time_taken_seconds or 0
                        stages[stage_name]["total_time"] = max(
                            stages[stage_name]["total_time"], time_taken
                        )

                        user_name = "System"
                        if ev.action_by_id:
                            u = User.query.get(ev.action_by_id)
                            if u:
                                user_name = u.name or u.email

                        stages[stage_name]["events"].append(
                            {
                                "field": ev.field_name.replace("_", " ").title(),
                                "time": format_seconds(time_taken),
                                "user": user_name,
                            }
                        )

                    for s_name, s_data in stages.items():
                        total_str = format_seconds(s_data["total_time"])
                        fields_col = "<br>".join(
                            [f"• {e['field']}" for e in s_data["events"]]
                        )
                        time_user_col = "<br>".join(
                            [f"{e['time']} (by {e['user']})" for e in s_data["events"]]
                        )

                        timeline_html += f"""
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; vertical-align: top;">
                                <strong>{s_name}</strong><br>
                                <span style="color: #2e7d32; font-size: 0.9em; font-weight: bold;">SLA: {total_str}</span>
                            </td>
                            <td style="padding: 8px; border: 1px solid #ddd; vertical-align: top;">
                                {fields_col}
                            </td>
                            <td style="padding: 8px; border: 1px solid #ddd; vertical-align: top; color: #555;">
                                {time_user_col}
                            </td>
                        </tr>
                        """
                timeline_html += "</table>"

                from core.libs.mr_email import setup_mail

                mail = setup_mail()

                mail_body = f"""
                <html>
                <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <h2 style="color: #2e7d32; border-bottom: 2px solid #2e7d32; padding-bottom: 8px;">
                        SKU Approved & Live
                    </h2>
                    <p>Hello Team,</p>
                    <p>We are pleased to inform you that the Finished Goods SKU <b style="font-family: monospace; font-size: 1.1em; color: #2e7d32;">{product.sku}</b> has been fully approved and is now live across all platforms (Vinculum, Tally, and catalogs).</p>

                    <h3 style="color: #333;">Product Live Configuration Details:</h3>
                    <table style="width: 100%; max-width: 600px; border-collapse: collapse; margin-bottom: 20px;">
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9; width: 180px;">SKU</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace; font-size: 1.1em; color: #2e7d32; font-weight: bold;">{product.sku}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Product Name</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{product.name or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Category</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{category_name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Size</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{size_name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Color</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{product.color or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Material</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{product.material or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Weight</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{product.weight or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Dimensions (L x W x H)</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{product.length_dimension or 0} x {product.width_dimension or 0} x {product.height_dimension or 0}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">MRP</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">₹{product.mrp or 0}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">ASP</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">₹{product.asp or 0}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">HSN</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">{product.hsn or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Barcode</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">{product.barcode or 'N/A'}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created At</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{created_at_str}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Created By</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{creator_name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Approved At</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{approved_at_str}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #f9f9f9;">Approved By</td>
                            <td style="padding: 8px; border: 1px solid #ddd;">{approver_name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; background-color: #e8f5e9; color: #2e7d32;">Total SLA Taken</td>
                            <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold; color: #2e7d32;">{total_sla_taken}</td>
                        </tr>
                    </table>

                    {timeline_html}

                    <br>
                    <p style="font-size: 0.9em; color: #777;">Regards,<br>Procure Portal Team</p>
                </body>
                </html>
                """

                msg = Message(
                    subject=f"SKU Approved & Live - {product.sku}",
                    recipients=recipients,
                    cc=cc_list,
                    html=mail_body,
                )
                mail.send(msg)
                logging.info(
                    f"Approval email sent for SKU {product.sku} to {recipients} with CC to {cc_list}"
                )
            except Exception as e:
                logging.error(
                    f"Failed sending approval email for product {product_id}: {e}"
                )

    bg_thread = threading.Thread(target=thread_task)
    bg_thread.start()


def send_product_transfer_notification(
    transferred_skus, user_id=None, source_type="Sample"
):
    """
    Sends an email when a product (and its BOM) is transferred from Sample/Customization to Commercial.
    """

    def thread_task():
        with app.app_context():
            try:
                from core.libs.mr_email import setup_mail

                # the global import handles User
                mail = setup_mail()

                # Setup recipients
                recipients = [
                    "modiutsav2003@gmail.com",
                    "veerendra.kumar@hairdramacompany.com",
                    "preksha@hairdramacompany.com",
                    "kusum.chauhan@hairdramacompany.com",
                ]

                if user_id:
                    user = User.query.get(user_id)
                    if user and user.email and user.email not in recipients:
                        recipients.append(user.email)

                # Format the list of transferred SKUs for the email body
                skus_list_html = "".join(
                    [f"<li>{old} ➔ <b>{new}</b></li>" for old, new in transferred_skus]
                )

                mail_body = f"""
                <html>
                <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <h2 style="color: #1976D2; border-bottom: 2px solid #1976D2; padding-bottom: 8px;">
                        {source_type} to Commercial Transfer Notice
                    </h2>
                    <p>Hello Team,</p>
                    <p>A {source_type} Product (and its relevant BOM components) has been successfully transferred to Commercial.</p>
                    <p>The following SKUs were generated:</p>
                    <ul>
                        {skus_list_html}
                    </ul>
                    <p>The main Finished Good has been moved to the Pending Approval state for review of commercial conditions.</p>
                    <br>
                    <p style="font-size: 0.9em; color: #777;">Regards,<br>HairDrama Company Portal</p>
                </body>
                </html>
                """

                msg = Message(
                    subject=f"{source_type} to Commercial Transfer Notification",
                    recipients=recipients,
                    html=mail_body,
                )
                mail.send(msg)
                logging.info(
                    f"{source_type} transfer email sent for {len(transferred_skus)} SKUs"
                )
            except Exception as e:
                logging.error(f"Failed sending transfer email: {e}")

    bg_thread = threading.Thread(target=thread_task)
    bg_thread.start()
