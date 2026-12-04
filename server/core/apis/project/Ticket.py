from datetime import timedelta

from core.apis.project.schema import ticket_schema

from core.models.Project.Ticket import Ticket, TicketAttachment
from flask import Response
import math  #

# from core.__init__ import socketio
import logging


from core.libs.helpers import (
    datetime,
    send_ticket_email_async,
    ticket_created_email,
    send_inventory_update_email,
    send_status_update_email,
    send_sent_sku_info_email,
    customization_ticket_email,
    send_packaging_stock_journal_email,
    send_warehouse_ticket_sku_email,
)


from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product
from core.models.user.user import User
from core import db
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request, send_file, current_app
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required, api_key_or_jwt_required
import json
import logging
import threading
from core.libs import helpers
from core.libs.openwa import send_image_to_whatsapp
from core.models.Project.Notification_ticket import TicketNotification
from sqlalchemy import func, cast, Integer, or_
from collections import defaultdict
from core.libs.production_lead_time_service import complete_mfg_ticket_link
from sqlalchemy.orm import selectinload, contains_eager, aliased
from sqlalchemy.orm.attributes import flag_modified
from core.models.product.bombing import ProductBombing


from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from io import BytesIO

from sqlalchemy.orm import load_only

from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)

from core.models.Worker.ManufacturingPlan import (
    ManufacturingPlan,
    ManufacturingPlanItem,
)
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink

ticket_resources = Blueprint("ticket_resources", __name__)


# Place this helper function either at the top of your file or in a separate helper module


def get_user_email_by_id(user_id):
    """Fetches the email address for a given user ID."""
    try:
        user = db.session.query(User).filter(User.id == user_id).first()
        if user:
            return user.email
        return None
    except Exception as e:
        logging.error(f"Error fetching email for user ID {user_id}: {e}")
        return None


# @socketio.on("join")
# def on_join(data):
#     """
#     Handles the 'join' event from the client and adds them to an email-based room.

#     The client sends: { userId: 'utsavmodi281@gmail.com' }
#     """
#     # 🌟 CRITICAL FIX: Use the 'userId' (email) directly as the room name
#     room = data.get("userId")

#     if room:
#         on_join(room)
#         # This log confirms the client is now in the room named by their email
#         logging.info(f"Socket: Client {request.sid} joined email room: {room}")


def get_available_sku_qty(parent_ticket_id, sku_id):
    """
    Calculates the remaining delegable quantity for an SKU on a parent ticket.

    Available QTY = (QTY assigned to parent) - (SUM of QTY delegated to parent's children)
    """
    # 1. Get the total QTY assigned to the parent ticket for this SKU
    parent_sku_entry = (
        db.session.query(TicketSku)
        .filter_by(ticket_id=parent_ticket_id, sku_id=sku_id)
        .first()
    )

    if not parent_sku_entry:
        # If the parent doesn't have this SKU assigned, available QTY is 0
        return 0

    parent_total_qty = parent_sku_entry.qty

    # 2. Get the sum of QTYs delegated to ALL sub-tickets of the parent for this SKU

    # Get all direct sub-ticket IDs of the parent
    sub_ticket_ids = (
        db.session.query(Ticket.project_id).filter_by(parent_id=parent_ticket_id).all()
    )

    # Flatten the list of IDs
    sub_ticket_ids = [id_tuple[0] for id_tuple in sub_ticket_ids]

    if not sub_ticket_ids:
        return parent_total_qty  # No sub-tickets yet, all QTY is available

    # Sum the delegated QTYs from the TicketSku table for the sub-tickets
    delegated_qty_sum = (
        db.session.query(db.func.sum(TicketSku.qty))
        .filter(TicketSku.ticket_id.in_(sub_ticket_ids), TicketSku.sku_id == sku_id)
        .scalar()
        or 0
    )

    # 3. Calculate remaining available quantity
    available_qty = parent_total_qty - delegated_qty_sum
    return max(0, available_qty)  # Ensure it doesn't return negative


def validate_product_requirements(
    product: Product,
    is_amazon_fba=False,
    is_blinkit=False,
    is_pmn=False,
    is_swiggy=False,
    is_myntra_sjit=False,
):
    missing = []

    if is_blinkit:
        BLINKIT_REQUIRED_FIELDS = ["barcode", "blinkit_item_code", "category"]
        for field in BLINKIT_REQUIRED_FIELDS:
            value = getattr(product, field, None)
            if value is None or str(value).strip() == "":
                missing.append(field)

    # 2. Amazon FBA & PMN Checks (COGS)
    # We check COGS if it's Amazon-FBA OR if it's a PMN ticket
    if is_amazon_fba:
        if product.cogs is None or product.cogs <= 0:
            missing.append("COGS (Cost of Goods Sold)")
    if is_pmn:
        if product.cogs is None or product.cogs <= 0:
            missing.append("COGS (Cost of Goods Sold)")

    if is_swiggy:
        SWIGGY_REQUIRED_FIELDS = ["barcode", "swiggy_item_code", "category"]
        for field in SWIGGY_REQUIRED_FIELDS:
            value = getattr(product, field, None)
            if value is None or str(value).strip() == "":
                missing.append(field)

    if is_myntra_sjit:
        MYNTRA_SJIT_REQUIRED_FIELDS = ["barcode", "myntra_sjit_style_id", "category"]
        for field in MYNTRA_SJIT_REQUIRED_FIELDS:
            value = getattr(product, field, None)
            if value is None or str(value).strip() == "":
                missing.append(field)

    return missing


def upload_ticket_attachment_to_onedrive(
    file, ticket_id, folder_name="ticket_attachments"
):
    """
    Standardizes the upload process for ticket images and voice notes.
    """
    try:
        ext = file.filename.rsplit(".", 1)[1].lower() if "." in file.filename else "bin"
        unique_name = f"{uuid4().hex}.{ext}"

        # Temporary Save
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        from core.libs.azure_blob import optimize_and_upload

        blob_name = f"{folder_name}/ticket_{ticket_id}/{unique_name}"
        optimize_and_upload(blob_name, temp_path)
        view_url = blob_name

        # Cleanup local file
        if os.path.exists(temp_path):
            os.remove(temp_path)

        return view_url
    except Exception as e:
        print(f"❌ Upload failed: {str(e)}")
        return None


@ticket_resources.route("/ticket-creation", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def ticket_creation(user_id, user_role):
    tickets_json = request.form.get("tickets_data")
    print("Received ticket creation request with data:", tickets_json)  # Debug log
    if not tickets_json:
        return APIResponse.respond({"message": "No ticket data provided"}, 400)

    tickets_data = json.loads(tickets_json)
    created_tickets = []

    try:
        # ---------------------------------
        # 1️⃣ CREATE TICKETS & ATTACHMENTS
        # ---------------------------------
        for index, data in enumerate(tickets_data):

            def clean_val(key, default=None):
                val = data.get(key)
                return val if val != "" else default

            owner_id = data.get("owner_id")
            project_name = data.get("project_name")
            parent_id = data.get("parent_id")
            deadline_date = data.get("deadline_date")
            ticket_type = data.get("ticket_type")
            remarks = data.get("remarks")
            assigned_department = data.get("Assigned_department")
            channel = (
                data.get("channel")
                if ticket_type == "Bulk" or ticket_type == "Customization"
                else None
            )

            currency = (
                data.get("currency")
                if channel
                in [
                    "Export-orders",
                    "Amazon-exports",
                    "Amazon-Exports",
                    "Export-Exclusive",
                    "Exports-Exclusive",
                ]
                else None
            )

            # Shared logic for Bulk/PMN/Customization
            is_state_required = ticket_type in [
                "Bulk",
                "PMN",
                "PMN-Customer-Query",
                "Customization",
                "Customization-Customer-Query",
            ] or channel in ["Blinkit", "Amazon-Fba", "Hamleys-Stores", "Swiggy", "Broadway", "Aza-Fashion"]

            shipped_to_state_id = (
                clean_val("shipped_to_state_id") if is_state_required else None
            )
            shipped_to_country = (
                clean_val("shipped_to_country") if is_state_required else None
            )
            shipped_to_state_name = (
                clean_val("shipped_to_state_name") if is_state_required else None
            )
            shipped_to_city = (
                clean_val("shipped_to_city") if is_state_required else None
            )

            hamleys_store_id = (
                data.get("hamleys_store_id")
                if (ticket_type == "Bulk" and channel == "Hamleys-Stores")
                else None
            )

            # Customer Info (for PMN and Customization)
            customer_name = data.get("customer_name")
            company_name = data.get("company_name")
            customer_address = data.get("customer_address")
            customer_pincode = data.get("customer_pincode")
            customer_phone = data.get("customer_phone")

            if not owner_id:
                return APIResponse.respond(
                    {"message": f"Owner is required for ticket at row {index + 1}"}, 400
                )

            # Create the Ticket Object
            # Note: Removed unmigrated fields (currency, shipped_to_country, shipped_to_state_name)
            # to prevent UndefinedColumn errors, as they are now securely stored in ExportOrderFile instead.
            ticket = Ticket(
                requester_id=user_id,
                created_by=user_id,
                updated_by=user_id,
                project_name=project_name,
                owner_id=owner_id,
                ticket_type=ticket_type,
                deadline_date=deadline_date,
                parent_id=parent_id,
                remarks=remarks,
                assigned_department=assigned_department,
                location=clean_val("location", default="Ahmedabad") or "Ahmedabad",
                channel=channel,
                shipped_to_state_id=shipped_to_state_id,
                shipped_to_city=shipped_to_city,
                hamleys_store_id=hamleys_store_id,
                customer_name=customer_name,
                customer_address=customer_address,
                customer_pincode=customer_pincode,
                customer_phone=customer_phone,
            )

            db.session.add(ticket)
            db.session.flush()  # 🔥 Flush here to get ticket.project_id

            # --- AUTO-CREATE EXPORT ORDER FILE IF EXPORT CHANNEL ---
            if channel in [
                "Export-orders",
                "Amazon-exports",
                "Amazon-Exports",
                "Export-Exclusive",
                "Exports-Exclusive",
            ]:
                from core.models.Project.Export_Order import (
                    ExportOrderFile,
                    ExportOrderFileItem,
                )

                ext_order_num = ExportOrderFile.generate_Export_ext_no()

                courier_charges = data.get("courier_charges")
                courier_charges = float(courier_charges) if courier_charges else None

                export_file = ExportOrderFile(
                    ticket_id=ticket.project_id,
                    file_path_url="",  # Bypass NOT NULL constraint if DB migration isn't run
                    external_order_number=ext_order_num,
                    currency=currency or "USD",
                    courier_charges=courier_charges,
                    buyer_name=data.get("bill_name") or customer_name,
                    bill_email=data.get("bill_email") or data.get("customer_email"),
                    bill_phone=data.get("bill_phone") or customer_phone,
                    bill_address=data.get("bill_address") or customer_address,
                    bill_city=data.get("bill_city") or shipped_to_city,
                    bill_state=data.get("bill_state_name")
                    or data.get("bill_state_id")
                    or shipped_to_state_name
                    or shipped_to_state_id,
                    bill_pincode=data.get("bill_pincode") or customer_pincode,
                    bill_country=data.get("bill_country") or shipped_to_country,
                    ship_name=data.get("recipient_company")
                    or data.get("recipient_name")
                    or company_name
                    or customer_name,
                    ship_address=data.get("recipient_address") or customer_address,
                    ship_city=data.get("recipient_city") or shipped_to_city,
                    ship_state=data.get("recipient_state_name")
                    or data.get("recipient_state_id")
                    or shipped_to_state_name
                    or shipped_to_state_id,
                    ship_pincode=data.get("recipient_pincode") or customer_pincode,
                    ship_country=data.get("recipient_country") or shipped_to_country,
                    ship_phone=data.get("recipient_phone") or customer_phone,
                    uploaded_by=user_id,
                )
                db.session.add(export_file)
                db.session.flush()

                # Add Export Items
                export_items_data = data.get("export_items") or []
                for item_data in export_items_data:
                    sku_id = item_data.get("sku_id")
                    qty = item_data.get("quantity")
                    rate = item_data.get("price")

                    if sku_id and qty:
                        item = ExportOrderFileItem(
                            export_file_id=export_file.id,
                            sku_id=sku_id,
                            qty=qty,
                            rate=float(rate) if rate else 0.0,
                            amount=(
                                (float(qty) * float(rate)) if (qty and rate) else 0.0
                            ),
                        )
                        db.session.add(item)

                        # ✅ Also add to TicketSku for global visibility (metrics/previews)
                        ticket_sku = TicketSku(
                            ticket_id=ticket.project_id, sku_id=sku_id, qty=qty
                        )
                        db.session.add(ticket_sku)

            # --- HANDLE ATTACHMENTS (Images) ---
            image_files = request.files.getlist(f"images_{index}")
            for img in image_files:
                if img and img.filename:
                    url = upload_ticket_attachment_to_onedrive(img, ticket.project_id)
                    if url:
                        attachment = TicketAttachment(
                            ticket_id=ticket.project_id,
                            file_url=url,
                            file_name=img.filename,
                            file_type="image",
                            uploaded_by=user_id,
                        )
                        print("image aatchment", attachment)
                        db.session.add(attachment)

            # --- HANDLE VOICE NOTE ---
            voice_file = request.files.get(f"voice_{index}")
            if voice_file and voice_file.filename:
                # We use a different folder name for organization
                v_url = upload_ticket_attachment_to_onedrive(
                    voice_file, ticket.project_id, "ticket_voice_notes"
                )
                if v_url:
                    voice_attachment = TicketAttachment(
                        ticket_id=ticket.project_id,
                        file_url=v_url,
                        file_name="VoiceInstruction.wav",
                        file_type="voice_message",
                        uploaded_by=user_id,
                    )
                    print("voice attachment ", voice_attachment)
                    db.session.add(voice_attachment)

            created_tickets.append(ticket)

        # ---------------------------------
        # 2️⃣ SAVE NOTIFICATIONS + ACTIVITY LOG
        # ---------------------------------
        creator_email = get_user_email_by_id(user_id)
        for ticket in created_tickets:
            notification = TicketNotification(
                ticket_id=ticket.project_id,
                recipient_id=ticket.owner_id,
                sender_id=user_id,
                event_type="TICKET_ASSIGNED",
                title=f"New Ticket Assigned: {ticket.project_name}",
                message=f"Ticket #{ticket.project_id} ({ticket.ticket_type}) requires your attention.",
            )
            db.session.add(notification)
            ticket.add_log(
                f"Ticket created — Type: {ticket.ticket_type}, Dept: {ticket.assigned_department or 'N/A'}, Location: {ticket.location or 'Ahmedabad'}",
                creator_email,
            )

        db.session.commit()

        # ---------------------------------
        # 4️⃣ SEND EMAILS (ASYNC)
        # ---------------------------------
        created_by_user = User.query.get(user_id)
        created_by_name = created_by_user.email if created_by_user else "System"

        for ticket in created_tickets:
            recipient_email = get_user_email_by_id(ticket.owner_id)
            requester_email = get_user_email_by_id(ticket.requester_id)
            if not recipient_email:
                continue

            # Default recipients
            recipients = [
                recipient_email,
                "varun.sahal1@hairdramacompany.com",
                requester_email,
                "sabina.shaikh@hairdramacompany.com",
                "kusum.chauhan@hairdramacompany.com",
                "aarti@hairdramacompany.com",
                "intern2@hairdramacompany.com",
                "nagji@hairdramacompany.com",
                "utsav@hairdramacompany.com",
            ]
            # recipients = [recipient_email,requester_email,"intern1@hairdramacompany.com"]
            # --- BRANCH FOR CUSTOMIZATION TICKETS ---
            if ticket.ticket_type in ["Customization", "Customization-Customer-Query"]:
                # Add specific department or requester email if different
                # recipients.append("customization-team@company.com")

                subject = f"🛠️ New Customization Request | #{ticket.project_id} | {ticket.project_name}"

                # We pass the ticket object which now has the .attachments relationship
                html = customization_ticket_email(ticket, created_by_name)
            else:
                # Standard Ticket Flow
                subject = f"New Ticket Assigned | #{ticket.project_id}"
                html = ticket_created_email(ticket, created_by_name)

            send_ticket_email_async(
                subject=subject,
                recipients=recipients,
                html=html,
            )

        # ---------------------------------
        # 5️⃣ RESPONSE
        # ---------------------------------
        return APIResponse.respond(ticket_schema.dump(created_tickets, many=True), 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def list_all(user_id, user_role):
    try:
        ticket_type = request.args.get("type", "active")
        location = request.args.get("location")
        search = request.args.get("search")

        # Pagination params (only meaningful for closed tickets)
        page = request.args.get("page", 1, type=int)
        per_page = request.args.get("per_page", 25, type=int)  # 0 means "All"

        query = (
            db.select(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.parent_id == None)
        )

        if location and location != "All":
            query = query.filter(Ticket.location == location)

        if search:
            search_term = f"%{search.lower()}%"
            owner_alias = aliased(User)
            requester_alias = aliased(User)

            query = (
                query.outerjoin(owner_alias, Ticket.owner_id == owner_alias.id)
                .outerjoin(requester_alias, Ticket.requester_id == requester_alias.id)
                .filter(
                    or_(
                        Ticket.project_name.ilike(search_term),
                        cast(Ticket.project_id, db.String).ilike(search_term),
                        owner_alias.name.ilike(search_term),
                        owner_alias.email.ilike(search_term),
                        requester_alias.name.ilike(search_term),
                        requester_alias.email.ilike(search_term),
                    )
                )
            )

        if ticket_type == "closed":
            query = query.filter(Ticket.status.in_(["Completed", "Cancelled"]))
            query = query.order_by(Ticket.project_id.desc())
        else:
            query = query.filter(
                or_(
                    Ticket.status.notin_(["Completed", "Cancelled"]),
                    Ticket.status == None,
                )
            )
            query = query.order_by(Ticket.created_at.desc())

        # ── For closed tickets: paginate; for active: return all ─────────────
        if ticket_type == "closed":
            # Count total matching rows (cheap scalar query)
            count_query = db.select(func.count()).select_from(query.subquery())
            total_items = db.session.execute(count_query).scalar()

            if per_page and per_page > 0:
                total_pages = math.ceil(total_items / per_page) if total_items else 1
                page = max(1, min(page, total_pages))
                offset = (page - 1) * per_page
                query = query.limit(per_page).offset(offset)
            else:
                # per_page == 0 means "All"
                total_pages = 1
                page = 1

        root_tickets = db.session.execute(query).scalars().all()

        if not root_tickets and ticket_type == "active":
            return APIResponse.respond({"message": "No Tickets in the database"}, 204)

        sub_counts = dict(
            db.session.query(Ticket.parent_id, func.count(Ticket.project_id))
            .filter(Ticket.parent_id != None)
            .group_by(Ticket.parent_id)
            .all()
        )

        myntra_ticket_ids = [
            t.project_id for t in root_tickets if t.channel == "Myntra-Sjit"
        ]
        myntra_status_map = {}
        if myntra_ticket_ids:
            from core.models.Project.MyntraSjit_file import (
                MyntraSjitFile,
                MyntraSjitCartonLabel,
            )

            myntra_files = (
                db.session.query(MyntraSjitFile)
                .filter(MyntraSjitFile.ticket_id.in_(myntra_ticket_ids))
                .all()
            )

            file_ids = [mf.id for mf in myntra_files]
            carton_labels = (
                db.session.query(MyntraSjitCartonLabel.file_id)
                .filter(MyntraSjitCartonLabel.file_id.in_(file_ids))
                .all()
                if file_ids
                else []
            )
            files_with_new_labels = {cl[0] for cl in carton_labels}

            for mf in myntra_files:
                has_new = mf.id in files_with_new_labels
                has_legacy = bool(mf.cartoon_label_path)
                has_packing = bool(mf.packing_list_path)
                has_po = bool(mf.external_order_number)

                if has_new or has_legacy:
                    myntra_status_map[mf.ticket_id] = "carton_uploaded"
                elif has_packing:
                    myntra_status_map[mf.ticket_id] = "packing_uploaded"
                elif has_po:
                    myntra_status_map[mf.ticket_id] = "po_uploaded"

        def serialize_ticket_for_list(t):
            """Helper to serialize ticket data for the main list view."""
            return {
                "project_id": t.project_id,
                "project_name": t.project_name,
                "owner_id": t.owner_id,
                "requester_id": t.requester_id,
                "deadline_date": t.deadline_date,
                "revised_deadline": t.revised_deadline,
                "remarks": t.remarks,
                "ticket_type": t.ticket_type,
                "channel": t.channel,
                "currency": t.currency,
                "shipped_to_state_id": t.shipped_to_state_id,
                "state": t.state,
                "status": t.status,
                "is_locked": t.is_locked,
                "is_final": t.is_final,
                "created_at": t.created_at,
                "updated_at": t.updated_at,
                "start_date": t.start_date,
                "completion_date": t.completion_date,
                "follow_on_remarks": t.follow_on_remarks,
                "status_remarks": t.status_remarks,
                "assigned_department": t.assigned_department,
                "tally_voucher_no": t.tally_voucher_number,
                "is_component_sheet_downloaded": t.is_component_sheet_downloaded,
                "component_sheet_downloaded_at": t.component_sheet_downloaded_at,
                "is_production_issue_confirmed": t.is_production_issue_confirmed,
                "production_issue_confirmed_at": t.production_issue_confirmed_at,
                "activity_log": t.activity_log,
                "location": t.location,
                "myntra_status": (
                    myntra_status_map.get(t.project_id)
                    if t.channel == "Myntra-Sjit"
                    else None
                ),
                "parent_id": t.parent_id,
                "has_sub_tickets": sub_counts.get(t.project_id, 0) > 0,
                "sub_ticket_count": sub_counts.get(t.project_id, 0),
                "skus": [
                    {
                        "sku_id": s.sku_id,
                        "qty": s.qty,
                        "uom": s.uom,
                        "sent_qty": s.sent_qty or 0,
                        "completion_qty": s.completion_qty or 0,
                        "bin": s.sku.bin if s.sku else None,
                        "product_tally_voucher_no": s.product_tally_voucher_no,
                    }
                    for s in t.skus
                ],
            }

        serialized_tickets = [serialize_ticket_for_list(t) for t in root_tickets]

        # For closed tickets, return a standard pagination envelope
        if ticket_type == "closed":
            effective_per_page = per_page if per_page and per_page > 0 else total_items
            return APIResponse.respond(
                {
                    "tickets": serialized_tickets,
                    "pagination": {
                        "total_items": total_items,
                        "total_pages": total_pages,
                        "current_page": page,
                        "per_page": effective_per_page,
                        "has_next": page < total_pages,
                        "has_prev": page > 1,
                    },
                },
                200,
            )

        return APIResponse.respond(serialized_tickets, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# Assuming get_available_sku_qty helper function is available and correct


@ticket_resources.route(
    "/update-skus/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_ticket_skus(user_id, user_role, ticket_id):
    """
    Update SKUs/Qty for a ticket with smart merge.
    If channel = Blinkit, product must have barcode + blinkit_item_code.
    """
    try:
        data = request.get_json()
        skus_data = data.get("skus")

        if not isinstance(skus_data, list):
            return APIResponse.respond({"message": "Invalid SKUs data format"}, 400)

        # 1. Fetch ticket
        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        # ⭐ NEW — Combined Validation Logic
        is_blinkit = ticket.channel == "Blinkit"
        is_amazon_fba = ticket.channel == "Amazon-Fba"
        is_pmn = ticket.ticket_type == "PMN"
        is_swiggy = ticket.channel == "Swiggy"
        is_myntra_sjit = ticket.channel == "Myntra-Sjit"
        is_production = (
            ticket.ticket_type
            in [
                "Inventory",
                "Pendency",
                "Bulk",
                "PMN",
                "Order",
                "NPD",
                "NPD-Customer-Query",
                "Gate-Pass(GP Returnable)",
                "PMN-Customer-Query",
                "Order-Customer-Query",
                "Customization-Customer-Query",
                "Gate-Pass-Customer-Query",
                "Customization",
            ]
            and ticket.assigned_department == "Production"
        )

        if (
            is_blinkit
            or is_production
            or is_amazon_fba
            or is_pmn
            or is_swiggy
            or is_myntra_sjit
        ):
            invalid_skus = []

            for s in skus_data:
                sku_id = s.get("sku_id")
                if not sku_id:
                    continue

                product = db.session.get(Product, sku_id)
                if not product:
                    return APIResponse.respond(
                        {"message": f"Product (ID: {sku_id}) not found"}, 400
                    )

                sku_label = product.sku or product.name or f"SKU {sku_id}"
                errors = []

                # Check Requirements
                missing_fields = validate_product_requirements(
                    product,
                    is_blinkit=is_blinkit,
                    is_amazon_fba=is_amazon_fba,
                    is_pmn=is_pmn,
                    is_swiggy=is_swiggy,
                    is_myntra_sjit=is_myntra_sjit,
                )

                if missing_fields:
                    errors.append(f"Missing required data: {', '.join(missing_fields)}")

                # Check Production/BOM Requirements
                # if is_production:
                #     # Using the classmethod from your ProductBombing model
                #     has_bom = ProductBombing.has_components(product.id)
                #     if not has_bom:
                #         errors.append(
                #             "BOM (Bill of Materials) data missing for Production"
                #         )

                if errors:
                    invalid_skus.append({"sku": sku_label, "reasons": errors})

            if invalid_skus:
                return APIResponse.respond(
                    {
                        "message": "Some SKUs failed validation for this ticket type/channel",
                        "invalid_skus": invalid_skus,
                    },
                    400,
                )
        # 2. Get current SKUs (handle any existing duplicate rows cleanly)
        current_skus = db.session.query(TicketSku).filter_by(ticket_id=ticket_id).all()
        current_sku_map = {}
        duplicate_skus_to_delete = []
        for ts in current_skus:
            if ts.sku_id in current_sku_map:
                duplicate_skus_to_delete.append(ts)
            else:
                current_sku_map[ts.sku_id] = ts
        updated_skus_list = []

        # 3. Merge logic (update/insert), deduplicating incoming sku_ids
        seen_sku_ids = set()
        for s in skus_data:
            sku_id = s.get("sku_id")
            qty = s.get("qty")
            uom = s.get("uom")

            if not sku_id or qty is None:
                continue

            if sku_id in seen_sku_ids:
                continue
            seen_sku_ids.add(sku_id)

            if sku_id in current_sku_map:
                existing_sku = current_sku_map[sku_id]

                if existing_sku.qty != qty:
                    existing_sku.qty = qty
                if existing_sku.uom != uom:
                    existing_sku.uom = uom

                updated_skus_list.append(existing_sku)
                del current_sku_map[sku_id]

            else:
                new_sku = TicketSku(
                    ticket_id=ticket_id,
                    sku_id=sku_id,
                    qty=qty,
                    uom=uom,
                )
                db.session.add(new_sku)
                updated_skus_list.append(new_sku)

        # 4. Delete removed SKUs and any pre-existing duplicate rows
        for ts in current_sku_map.values():
            db.session.delete(ts)
        for ts in duplicate_skus_to_delete:
            db.session.delete(ts)

        # 5. audit fields
        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now()

        # Activity Log – basic SKU update entry
        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            f"SKUs updated — {len(updated_skus_list)} SKU(s) in final list",
            updater_email,
        )

        db.session.commit()

        # ---------------------------------------------------------------
        # 6. Stock availability check & email notification
        #    Only runs for Bulk-Ond tickets — skip entirely otherwise.
        # ---------------------------------------------------------------
        if ticket.ticket_type != "Bulk-Ond":
            # Not a Bulk-Ond ticket — no stock check or email needed
            pass
        else:
            short_stock_items = []

            for ts in updated_skus_list:
                product = db.session.get(Product, ts.sku_id)
                if not product:
                    continue

                requested_qty = ts.qty or 0
                sku_code = product.sku or str(product.id)
                sku_name = product.name or sku_code

                if product.is_bundle:
                    # Step 1: Check if requested > the bundle SKU's own available stock
                    bundle_available = product.available_stock or 0
                    extra_qty = requested_qty - bundle_available

                    if extra_qty > 0:
                        # Step 2: For the extra qty only, check each BOM component
                        bom_components = ProductBombing.get_by_product(product.id)
                        for bom in bom_components:
                            # bom.quantity = how many of this component per 1 bundle unit
                            component_required = (bom.quantity or 0) * extra_qty

                            component_product = (
                                db.session.query(Product)
                                .filter(Product.sku == bom.sku)
                                .first()
                            )
                            component_available = (
                                component_product.available_stock or 0
                                if component_product
                                else 0
                            )

                            if component_required > component_available:
                                short_stock_items.append(
                                    {
                                        "sku_code": sku_code,
                                        "sku_name": sku_name,
                                        "is_bundle": True,
                                        "component": bom.sku,
                                        # deficit = how much more is needed beyond what's available
                                        "required_qty": component_required - component_available,
                                    }
                                )
                else:
                    # Non-bundle: check SKU's own available_stock
                    available_qty = product.available_stock or 0
                    if requested_qty > available_qty:
                        short_stock_items.append(
                            {
                                "sku_code": sku_code,
                                "sku_name": sku_name,
                                "is_bundle": False,
                                "component": None,
                                # deficit = how much more is needed beyond what's available
                                "required_qty": requested_qty - available_qty,
                            }
                        )

            # Activity log + email dispatch
            if short_stock_items:
                shortage_summary = ", ".join(
                    f"{item['sku_code']}"
                    + (f" (component: {item['component']})" if item.get('component') else "")
                    + f" needs {item['required_qty']}"
                    for item in short_stock_items
                )
                ticket.add_log(
                    f"Stock shortage email sent to bhavin.solanki@hairdramacompany.com — "
                    f"{len(short_stock_items)} SKU(s) below required qty: {shortage_summary}",
                    updater_email,
                )
                db.session.commit()

                # Fire async email only when shortages exist
                send_warehouse_ticket_sku_email(
                    ticket_id=ticket.project_id,
                    ticket_name=ticket.project_name,
                    deadline=ticket.deadline_date,
                    short_stock_items=short_stock_items,
                )
            else:
                ticket.add_log(
                    "Stock check passed — all SKUs have sufficient stock. No shortage email sent.",
                    updater_email,
                )
                db.session.commit()

        return APIResponse.respond(
            {
                "message": "Ticket SKUs updated successfully (Merged)",
                "ticket_id": ticket.project_id,
                "skus": [
                    {"sku_id": ts.sku_id, "qty": ts.qty, "uom": ts.uom}
                    for ts in updated_skus_list
                ],
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


def calculate_batch_qty(requested_qty, min_batch):
    """Logic: Round UP to the nearest multiple of the batch size."""
    if not min_batch or min_batch <= 1:
        return requested_qty

    batches_needed = math.ceil(requested_qty / min_batch)
    return batches_needed * min_batch


@ticket_resources.route(
    "/create-pendency-ticket-batch", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_pendency_ticket_batch(user_id, user_role):
    data = request.get_json()
    header = data.get("ticketHeader")
    items = data.get("skuLineItems")

    # 🚀 NEW: Manufacturing Plan Sync Fields from UI
    mfg_plan_id = data.get("mfg_plan_id")  # ID of an existing plan
    new_mfg_plan_name = data.get("new_mfg_plan_name")  # Name if creating a new plan

    created_tickets = []

    if not header or not items:
        return APIResponse.respond({"message": "Invalid payload"}, 400)

    try:
        # -----------------------
        # BEGIN ATOMIC TRANSACTION
        # -----------------------
        dept = header.get("Assigned_department")
        t_type = header.get("ticket_type")
        invalid_skus = []

        # [EXISTING VALIDATION LOGIC...]
        # ( BOM validation logic placeholder here)
        # Check 1: Inventory + Production = BOM Required
        is_production_inv = (
            t_type in ("Inventory", "Bulk", "Pendency") and dept == "Production"
        )

        # if is_production_inv:
        #     for i in items:
        #         sku_id = i.get("sku_id")
        #         if not sku_id:
        #             continue

        #         product = db.session.get(Product, sku_id)
        #         if not product:
        #             continue

        #         sku_name = product.sku or product.name or f"ID: {sku_id}"
        #         reasons = []

        #         if is_production_inv and not ProductBombing.has_components(sku_id):
        #             reasons.append(
        #                 "BOM (Bill of Materials) data missing for Production"
        #             )

        #         if reasons:
        #             invalid_skus.append({"sku": sku_name, "reasons": reasons})

        if invalid_skus:
            return APIResponse.respond(
                {
                    "message": "Some SKUs failed validation for this department",
                    "invalid_skus": invalid_skus,
                },
                400,
            )

        # 1. Create ticket header
        ticket = Ticket(
            requester_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            project_name=header["project_name"],
            owner_id=header["owner_id"],
            ticket_type=header["ticket_type"],
            deadline_date=header["deadline_date"],
            remarks=header.get("remarks"),
            assigned_department=header["Assigned_department"],
            location=header.get("location", "Ahmedabad"),
        )

        db.session.add(ticket)
        db.session.flush()  # 🎯 REQUIRED: Generates ticket.project_id
        new_ticket_id = ticket.project_id

        # 2. Prepare and Bulk Insert Ticket SKUs
        skus_to_insert = [
            TicketSku(ticket_id=new_ticket_id, sku_id=i["sku_id"], qty=i["qty"])
            for i in items
            if i.get("qty", 0) > 0
        ]

        if not skus_to_insert:
            raise Exception("No valid SKUs to insert.")

        db.session.bulk_save_objects(skus_to_insert)

        # 🚀 3. NEW: MANUFACTURING PLAN SYNC LOGIC
        # If the user selected an existing plan or provided a name for a new one
        if mfg_plan_id or new_mfg_plan_name:
            target_plan = None

            # A. Handle Plan Selection/Creation
            if mfg_plan_id:
                target_plan = db.session.get(ManufacturingPlan, mfg_plan_id)
            elif new_mfg_plan_name:
                target_plan = ManufacturingPlan(
                    plan_name=new_mfg_plan_name,
                    plan_month=datetime.now().month,
                    plan_year=datetime.now().year,
                    status="Open",
                    created_by=user_id,
                )
                db.session.add(target_plan)
                db.session.flush()  # 🎯 Generates target_plan.id

            # B. Link SKUs to the Plan and create Dashboard Links
            if target_plan:
                for item in items:
                    sku_id = item["sku_id"]
                    qty = float(item["qty"])

                    if qty <= 0:
                        continue

                    product = db.session.get(Product, sku_id)
                    if not product:
                        continue

                    # Calculate batch adjusted qty (reusing your helper)
                    # Note: Ensure calculate_batch_qty is imported or defined
                    adjusted_qty = calculate_batch_qty(qty, product.min_batch_qty)

                    # Update/Create ManufacturingPlanItem (The Summary Row)
                    plan_item = ManufacturingPlanItem.query.filter_by(
                        plan_id=target_plan.id, sku_id=sku_id
                    ).first()

                    if plan_item:
                        plan_item.raw_qty_requested += qty
                        plan_item.batch_adjusted_qty = calculate_batch_qty(
                            plan_item.raw_qty_requested, product.min_batch_qty
                        )
                    else:
                        new_plan_item = ManufacturingPlanItem(
                            plan_id=target_plan.id,
                            sku_id=sku_id,
                            raw_qty_requested=qty,
                            batch_adjusted_qty=adjusted_qty,
                            remark=f"Synced from Pendency #{new_ticket_id}",
                        )
                        db.session.add(new_plan_item)

                    # Create the Traceability Link (ManufacturingTicketLink)
                    # 🎯 This links the Ticket ID we just flushed to the Plan
                    mfg_link = ManufacturingTicketLink(
                        plan_id=target_plan.id,
                        ticket_id=new_ticket_id,
                        sku_id=sku_id,
                        qty=None,
                        Adjusted_batch_qty=adjusted_qty,
                    )
                    db.session.add(mfg_link)

        # 4. Notifications & Logs
        notification = TicketNotification(
            ticket_id=new_ticket_id,
            recipient_id=ticket.owner_id,
            sender_id=user_id,
            event_type="TICKET_ASSIGNED",
            title=f"New Pendency Ticket #{new_ticket_id}",
            message=f"{len(skus_to_insert)} SKU(s) synced to Manufacturing.",
        )
        db.session.add(notification)

        creator_email = get_user_email_by_id(user_id)
        ticket.add_log(
            f"Atomic Ticket + Mfg Plan Sync — {len(skus_to_insert)} SKUs",
            creator_email,
        )

        # 5. FINAL COMMIT
        db.session.commit()

        # [EXISTING EMAIL LOGIC...]
        created_by_user = User.query.get(user_id)
        created_by_name = created_by_user.email if created_by_user else "System"
        recipient_email = get_user_email_by_id(ticket.owner_id)
        if recipient_email:
            send_ticket_email_async(
                subject=f"New Ticket Assigned | #{new_ticket_id}",
                recipients=[recipient_email],
                html=ticket_created_email(ticket, created_by_name),
            )

        return APIResponse.respond(
            {
                "message": "Ticket created and synced to Manufacturing Plan successfully",
                "ticket_id": new_ticket_id,
                "mfg_plan_id": (
                    target_plan.id if (mfg_plan_id or new_mfg_plan_name) else None
                ),
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route(
    "/ticket-details/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_ticket_sku_details(user_id, user_role, ticket_id):
    """
    Optimized: Fetch a ticket by ID with all SKUs, Product details and requester/owner info.
    Only 3 total queries.
    """
    try:
        from sqlalchemy.orm import selectinload, load_only
        from core.models.product.product import Product

        # 1️⃣ Fetch Ticket + SKUs + SKU Product in ONE joined eager query
        ticket = (
            db.session.query(Ticket)
            .options(
                selectinload(Ticket.skus)
                .selectinload(TicketSku.sku)
                .load_only(Product.sku, Product.bin)  # Load only required columns
            )
            .filter(Ticket.project_id == ticket_id)
            .first()
        )

        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket ID {ticket_id} not found"}, 404
            )

        # 2️⃣ Fetch requester + owner (2 users at once)
        user_ids = {ticket.requester_id, ticket.owner_id}

        users = db.session.query(User).filter(User.id.in_(user_ids)).all()
        user_map = {u.id: u for u in users}

        requester = user_map.get(ticket.requester_id)
        owner = user_map.get(ticket.owner_id)

        # 3️⃣ Serialize SKUs
        skus_list = []
        completion_list = []

        for ts in ticket.skus:
            sku_data = {
                "id": ts.id,
                "sku_id": ts.sku_id,
                "sku_name": ts.sku.sku if ts.sku else None,
                "qty": ts.qty,
                "uom": ts.uom,
                "completion_qty": ts.completion_qty or 0,
                "sent_qty": ts.sent_qty or 0,
                "sent_history": ts.sent_history,
                "completion_history": ts.completion_history,
                "product_tally_voucher_no": ts.product_tally_voucher_no,
                "bin": ts.sku.bin if ts.sku else None,
            }
            skus_list.append(sku_data)

            if (ts.completion_qty or 0) > 0:
                completion_list.append(
                    {
                        "sku_id": ts.sku_id,
                        "qty": ts.completion_qty,
                    }
                )

        # 4️⃣ Final response structure
        ticket_data = {
            "ticket_id": ticket.project_id,
            "project_name": ticket.project_name,
            "parent_id": ticket.parent_id,
            "requester_id": ticket.requester_id,
            "owner_id": ticket.owner_id,
            "requester_name": requester.email if requester else None,
            "owner_name": owner.email if owner else None,
            "deadline_date": ticket.deadline_date,
            "revised_deadline": ticket.revised_deadline,
            "remarks": ticket.remarks,
            "follow_on_remarks": ticket.follow_on_remarks,
            "ticket_type": ticket.ticket_type,
            "state": ticket.state,
            "status": ticket.status,
            "is_locked": ticket.is_locked,
            "is_final": ticket.is_final,
            "created_at": ticket.created_at,
            "updated_at": ticket.updated_at,
            "status_remarks": ticket.status_remarks,
            "assigned_department": ticket.assigned_department,
            "tally_voucher_no": ticket.tally_voucher_number,
            "is_component_sheet_downloaded": ticket.is_component_sheet_downloaded,
            "component_sheet_downloaded_at": ticket.component_sheet_downloaded_at,
            "is_production_issue_confirmed": ticket.is_production_issue_confirmed,
            "production_issue_confirmed_at": ticket.production_issue_confirmed_at,
            "start_date": ticket.start_date,
            "completion_date": ticket.completion_date,
            "activity_log": ticket.activity_log,
            "location": ticket.location or "Ahmedabad",
            "skus": skus_list,
            "completion_skus": completion_list,
        }

        return APIResponse.respond(ticket_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/all-sub-tickets", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_sub_tickets(user_id, user_role):
    """
    Fetches ALL sub-tickets (parent_id IS NOT NULL) with their SKUs — optimized to avoid N+1 queries.
    """
    try:
        ticket_type = request.args.get("type", "active")

        from sqlalchemy.orm import selectinload, load_only
        from core.models.product.product import Product

        # 1️⃣ Fetch all sub-tickets in one query + eager load SKUs + SKU details
        query = (
            db.session.query(Ticket)
            .options(
                selectinload(Ticket.skus)
                .selectinload(TicketSku.sku)
                .load_only(Product.sku, Product.bin)
            )
            .filter(Ticket.parent_id.isnot(None))
        )

        if ticket_type == "closed":
            query = query.filter(Ticket.status.in_(["Completed", "Cancelled"]))
        else:
            query = query.filter(
                or_(
                    Ticket.status.notin_(["Completed", "Cancelled"]),
                    Ticket.status == None,
                )
            )

        query = query.order_by(Ticket.created_at.desc())

        sub_tickets = query.all()

        if not sub_tickets:
            return APIResponse.respond([], 200)

        # 2️⃣ Serialize efficiently
        result = []
        for t in sub_tickets:
            t_data = {
                "project_id": t.project_id,
                "project_name": t.project_name,
                "parent_id": t.parent_id,
                "requester_id": t.requester_id,
                "owner_id": t.owner_id,
                "deadline_date": t.deadline_date,
                "revised_deadline": t.revised_deadline,
                "remarks": t.remarks,
                "follow_on_remarks": t.follow_on_remarks,
                "ticket_type": t.ticket_type,
                "channel": t.channel,
                "shipped_to_state_id": t.shipped_to_state_id,
                "state": t.state,
                "status": t.status,
                "is_locked": t.is_locked,
                "is_final": t.is_final,
                "created_at": t.created_at,
                "updated_at": t.updated_at,
                "start_date": t.start_date,
                "completion_date": t.completion_date,
                "status_remarks": t.status_remarks,
                "assigned_department": t.assigned_department,
                "tally_voucher_no": t.tally_voucher_number,
                "is_component_sheet_downloaded": t.is_component_sheet_downloaded,
                "component_sheet_downloaded_at": t.component_sheet_downloaded_at,
                "is_production_issue_confirmed": t.is_production_issue_confirmed,
                "production_issue_confirmed_at": t.production_issue_confirmed_at,
                "activity_log": t.activity_log,
                "skus": [
                    {
                        "id": s.id,
                        "sku_id": s.sku_id,
                        "sku_name": getattr(s.sku, "sku", None),  # safe lookup
                        "qty": s.qty,
                        "uom": s.uom,
                        "completion_qty": s.completion_qty or 0,
                        "sent_qty": s.sent_qty or 0,
                        "product_tally_voucher_no": s.product_tally_voucher_no,
                    }
                    for s in t.skus
                ],
            }
            result.append(t_data)

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route(
    "/ticket-status/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_ticket_status(user_id, user_role, ticket_id):
    """
    Updates the status field of a specific ticket.
    Requires the authenticated user to be the owner of the ticket.
    """
    try:
        # 1. Get the new status from the request body
        data = request.json
        new_status = data.get("status")
        remarks = data.get("status_remarks")

        if not new_status or not isinstance(new_status, str):
            # Missing or invalid status value
            return APIResponse.respond(
                {"message": "Invalid or missing 'status' field in request body."}, 400
            )

        # Sanitize and validate the status value (e.g., check against a list of allowed statuses)
        allowed_statuses = [
            "Raised",
            "Accepted",
            "Completed",
            "Cancelled",
        ]  # Extend as needed
        if new_status not in allowed_statuses:
            return APIResponse.respond(
                {
                    "message": f"Invalid status: '{new_status}'. Allowed statuses are {', '.join(allowed_statuses)}."
                },
                400,
            )

        # 2. Fetch the Ticket
        ticket = Ticket.query.filter_by(project_id=ticket_id).first()

        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket with ID {ticket_id} not found."}, 404
            )

        # 3. Authorization Check: Only the Owner can update the status
        # Based on your image and model, the 'owner_id' is the primary person responsible.
        # Role 1 (Admin/Superuser) should also be allowed, check if user_role allows override.
        # is_admin = user_role == 1 # Assuming 1 is the Admin role

        # if not is_admin and ticket.owner_id != user_id:
        #     # Check if the user is neither the admin nor the assigned owner
        #     return APIResponse.respond({"message": "Forbidden: Only the ticket owner or an administrator can update the status."}, 403)

        # 4. Update the Ticket fields
        previous_status = ticket.status
        ticket.status = new_status
        ticket.updated_by = user_id

        # Activity Log for status change
        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            f"Status changed: {previous_status} → {new_status}", updater_email
        )

        if new_status == "Completed" and ticket.ticket_type == "Packaging":
            if not ticket.tally_voucher_number:
                return APIResponse.respond(
                    {
                        "message": "Tally voucher number is required to complete Packaging ticket"
                    },
                    400,
                )

        # set dates logic below stays same

        # store remarks only if sent (FE not sending for New / InProgress)
        if remarks and isinstance(remarks, str):
            ticket.status_remarks = remarks
        # 'updated_at' should be handled automatically by onupdate in the model definition

        if new_status == "Accepted" and ticket.start_date is None:
            ticket.start_date = helpers.get_ist_now()
            print(ticket.start_date)

        if new_status in ["Completed", "Cancelled"] and ticket.completion_date is None:
            ticket.completion_date = helpers.get_ist_now()
            ticket.is_locked = True
            print(ticket.completion_date)

        if new_status in ["Completed", "Cancelled"]:
            # Find all sub-tickets of this ticket
            sub_tickets = Ticket.query.filter_by(parent_id=ticket.project_id).all()

            ist_now = helpers.get_ist_now()

            for sub in sub_tickets:
                # Only update sub-tickets that aren't already closed
                if sub.status not in ["Completed", "Cancelled"]:
                    old_sub_status = sub.status
                    sub.status = new_status
                    sub.updated_by = user_id
                    sub.completion_date = ist_now
                    sub.is_locked = True
                    sub.status_remarks = (
                        f"Automatically {new_status} due to Parent Ticket closure."
                    )
                    sub.add_log(
                        f"Status changed: {old_sub_status} → {new_status} (auto-closed with parent #{ticket.project_id})",
                        updater_email,
                    )

        # 5. Commit the changes to the database
        db.session.commit()
        try:
            # 1. Prepare Recipient List
            recipient_emails = []

            # Fetch User objects to get emails
            updater_user = db.session.get(User, user_id)
            owner_user = db.session.get(User, ticket.owner_id)
            requester_user = db.session.get(User, ticket.requester_id)

            if updater_user and updater_user.email:
                recipient_emails.append(updater_user.email)
            if owner_user and owner_user.email:
                recipient_emails.append(owner_user.email)
            # Add requester email (You fetched it, now add it!)
            if requester_user and requester_user.email:
                recipient_emails.append(requester_user.email)

            # 2. Add Placeholder if Inventory + Production
            if (
                ticket.ticket_type
                in [
                    "Inventory",
                    "Pendency",
                    "Bulk",
                    "PMN",
                    "Order",
                    "NPD",
                    "NPD-Customer-Query",
                    "Gate-Pass(GP Returnable)",
                    "PMN-Customer-Query",
                    "Order-Customer-Query",
                    "Customization-Customer-Query",
                    "Gate-Pass-Customer-Query",
                    "Customization",
                ]
                and ticket.assigned_department == "Production"
                and new_status in ["Completed", "Cancelled"]
            ):
                placeholder_emails = [
                    "nagji@hairdramacompany.com",
                    "sabina.shaikh@hairdramacompany.com",
                ]
            recipient_emails.extend(placeholder_emails)

            # 3. Remove duplicates and send
            final_list = list(set(recipient_emails))
            if final_list:
                # We use the generic status update function
                send_status_update_email(
                    recipients=final_list,
                    ticket_id=ticket_id,
                    old_status=previous_status,
                    new_status=new_status,
                    project_name=ticket.project_name or "N/A",
                    remarks=remarks,
                )

        except Exception as mail_err:
            # We wrap this in a try-except so a mail failure doesn't
            # break the successful DB update response
            print(f"Email trigger failed: {mail_err}")

        print(
            f"Previous Status: {previous_status}, New Status: {new_status}",
            "remarks",
            remarks,
        )

        # 6. Return a success response
        return APIResponse.respond(
            {
                "message": f"Ticket {ticket_id} status successfully updated to '{new_status}'."
            },
            200,
        )

    except Exception as e:
        # Log the error and return a server error response
        db.session.rollback()  # Ensure rollback on failure
        return HDCoError.server_error(rollback_db=False, error=e)


import os
import re

# pyrefly: ignore [missing-import]
import pytesseract
from PIL import Image
from uuid import uuid4

# pyrefly: ignore [missing-import]
from flask import request, render_template_string, current_app

# pyrefly: ignore [missing-import]
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired

CONFIRMATION_PAGE_TEMPLATE = """
<div style="text-align:center; padding:50px; font-family:sans-serif;">
    <div style="max-width:550px; margin:auto; border:1px solid #eee; padding:30px; border-radius:10px; box-shadow: 0 4px 10px rgba(0,0,0,0.1);">
        <h2 style="color:#333;">Action Required: Verification</h2>
        <p>Upload the <strong>Vinculum Screenshot</strong> to {{action}} Ticket <b>#{{tid}}</b>.</p>

        <form method="POST" enctype="multipart/form-data" style="margin-top:30px;">
            <div style="border: 2px dashed #bbb; padding: 40px; border-radius: 8px; background: #fafafa; margin-bottom: 20px;">
                <input type="file" name="screenshot" accept="image/*" required>
            </div>
            <button type="submit"
                style="padding:15px 40px; font-size:16px; color:white; border:none; border-radius:5px; cursor:pointer; font-weight:bold;
                background-color:{% if action=='unlock' %}#f59e0b{% else %}#28a745{% endif %};">
                Upload & Confirm {{action|capitalize}}
            </button>
        </form>
    </div>
</div>
"""

MISMATCH_TEMPLATE = """
<div style="padding:40px; font-family:sans-serif; max-width:1000px; margin:auto;">

    <!-- ERROR SUMMARY -->
    <div style="border: 1px solid #f5c6cb; background-color: #fff5f5; color: #721c24; padding: 25px; border-radius: 8px; margin-bottom: 30px;">
        <h2 style="margin-top:0;">⚠️ Verification Failed</h2>
        <p>The following issues were found in the Vinculum screenshot:</p>

        {% if errors %}
        <div style="background:#ffe0e0; padding:15px; border-radius:6px; border:1px solid #f00;">
            <b>Critical Errors:</b>
            <ul style="margin:10px 0; padding-left:20px;">
                {% for err in errors %}
                    <li>❌ {{err}}</li>
                {% endfor %}
            </ul>
        </div>
        {% endif %}
    </div>

    <!-- MISMATCH TABLE -->
    <table style="width:100%; border-collapse:collapse; margin-bottom:30px; background:white; font-size: 14px;">
        <thead style="background:#f8f9fa;">
            <tr>
                <th style="border:1px solid #ddd; padding:12px; text-align:left;">SKU Code</th>
                <th style="border:1px solid #ddd; padding:12px;">Exp. Qty</th>
                <th style="border:1px solid #ddd; padding:12px;">Found Qty</th>
                <th style="border:1px solid #ddd; padding:12px;">Exp. Bin</th>
                <th style="border:1px solid #ddd; padding:12px;">Found Bin</th>
                <th style="border:1px solid #ddd; padding:12px;">Image Error</th>
                <th style="border:1px solid #ddd; padding:12px;">Mismatch Reason</th>
            </tr>
        </thead>
        <tbody>
            {% for row in results %}
            <tr style="background-color: #fffafa;">
                <td style="border:1px solid #ddd; padding:12px; font-weight:bold;">{{row.sku}}</td>
                <td style="border:1px solid #ddd; padding:12px; text-align:center;">{{row.expected_qty}}</td>
                <td style="border:1px solid #ddd; padding:12px; text-align:center; color:red; font-weight:bold;">{{row.found_qty}}</td>
                <td style="border:1px solid #ddd; padding:12px; text-align:center;">{{row.expected_bin}}</td>
                <td style="border:1px solid #ddd; padding:12px; text-align:center; color:red;">{{row.found_bin}}</td>
                <td style="border:1px solid #ddd; padding:12px; color:#d9534f; font-style:italic;">
                    {{row.img_error or '-'}}
                </td>
                <td style="border:1px solid #ddd; padding:12px; color:#b00020;">
    {{row.reason}}
</td>
            </tr>
            {% endfor %}
        </tbody>
    </table>

    <!-- ACTION BUTTONS -->
    <div style="display:flex; justify-content: space-between;">
        <a href="?token={{token}}"
           style="text-decoration:none; padding:12px 25px; background:#6c757d; color:white; border-radius:5px; font-weight:bold;">
        Re-upload Image
        </a>

        {% if can_force %}
        <form method="POST">
            <input type="hidden" name="force_submit" value="true">
            <button type="submit"
                style="padding:12px 25px; background:#d9534f; color:white; border:none; border-radius:5px; cursor:pointer; font-weight:bold;">
                Force {{action|capitalize}}
            </button>
        </form>
        {% endif %}
    </div>

</div>
"""

SUCCESS_TEMPLATE = """
<div style="text-align:center; padding:40px; font-family:Arial;">
    <h1 style="color:#28a745;">Success</h1>
    <p>{{ message }}</p>
    <p>You can close this tab.</p>
</div>
"""


def verify_vinculum_screenshot(file_path, expected_skus):

    img = Image.open(file_path).convert("L")

    data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    n_boxes = len(data["text"])

    # UPDATED column positions (based on screenshot layout)
    col_bounds = {
        "sku": (40, 220),
        "bin": (220, 380),  # Adjusted Bin
        "qty": (440, 850),  # Adjusted Quantity
        "error": (900, img.width),
    }

    raw_rows = {}

    for i in range(n_boxes):
        txt = data["text"][i].strip()
        if not txt or data["height"][i] < 8:
            continue

        y_center = data["top"][i] + (data["height"][i] // 2)
        bucket = (y_center // 18) * 18

        if bucket not in raw_rows:
            raw_rows[bucket] = {"sku": "", "bin": "", "qty": "", "error": ""}

        x = data["left"][i]

        if col_bounds["sku"][0] <= x <= col_bounds["sku"][1]:
            raw_rows[bucket]["sku"] += " " + txt
        elif col_bounds["bin"][0] <= x <= col_bounds["bin"][1]:
            raw_rows[bucket]["bin"] += " " + txt
        elif col_bounds["qty"][0] <= x <= col_bounds["qty"][1]:
            raw_rows[bucket]["qty"] += " " + txt
        elif x >= col_bounds["error"][0]:
            raw_rows[bucket]["error"] += " " + txt

    found_rows = []

    for y in sorted(raw_rows.keys()):
        row = raw_rows[y]

        sku_text = row["sku"].lower().strip()
        sku_match = re.search(r"[a-z]+[-\s]?\d+[a-z]*", sku_text)

        if not sku_match:
            continue

        raw_sku = sku_match.group().replace(" ", "")

        qty_raw = row["qty"].strip().replace(",", "")  # Remove commas for 1,000.00
        qty_match = re.search(r"\d+(\.\d+)?", qty_raw)  # Matches "100.00" or "1000"
        if qty_match:
            # Convert "10.00" -> 10.0 -> "10"
            qty_clean = str(int(float(qty_match.group())))
        else:
            qty_clean = "0"
        # qty_clean = qty_match.group() if qty_match else "0"
        sku_clean = raw_sku
        for exp in expected_skus:
            e_sku = exp["sku"].lower()
            if raw_sku.replace("l", "i").replace("1", "i") == e_sku.replace(
                "l", "i"
            ).replace("1", "i"):
                sku_clean = e_sku
                break

        found_rows.append(
            {
                "sku": sku_clean,
                "bin": row["bin"].strip().lower(),
                "qty": qty_clean,
                "error": row["error"].strip(),
            }
        )

    expected_sku_set = {e["sku"].lower() for e in expected_skus}
    found_sku_set = {r["sku"].lower() for r in found_rows}

    hard_errors = []

    # STRICT SKU COUNT CHECK
    if len(found_rows) != len(expected_skus):
        hard_errors.append(
            f"Count Mismatch: Expected {len(expected_skus)} SKUs, found {len(found_rows)} in screenshot."
        )

    # EXTRA / MISSING SKU CHECK
    extra = found_sku_set - expected_sku_set
    missing = expected_sku_set - found_sku_set

    if extra:
        hard_errors.append(
            f"Extra SKUs in screenshot (not in ticket): {', '.join(sorted(extra)).upper()}"
        )

    if missing:
        hard_errors.append(
            f"Missing SKUs in screenshot (expected but not found): {', '.join(sorted(missing)).upper()}"
        )

    mismatched_results = []

    for expected in expected_skus:
        e_sku = expected["sku"].lower()
        e_qty = str(int(float(expected["qty"])))
        e_bin = expected["bin"].lower() if expected.get("bin") else ""

        actual = next(
            (
                r
                for r in found_rows
                if r["sku"].replace("-", "") == e_sku.replace("-", "")
            ),
            None,
        )

        row_status = {
            "sku": e_sku.upper(),
            "expected_qty": e_qty,
            "found_qty": actual["qty"] if actual else "Not Found",
            "expected_bin": e_bin.upper(),
            "found_bin": actual["bin"].upper() if actual else "Not Found",
            "img_error": actual["error"] if actual else "",
            "match": False,
        }

        reason = []
        if actual:
            qty_ok = actual["qty"] == e_qty
            bin_ok = (not e_bin) or (e_bin in actual["bin"])

            if not qty_ok:
                reason.append("Qty mismatch")

            if not bin_ok:
                reason.append("Bin mismatch")

            if actual["error"]:
                reason.append("Vinculum error")

            if qty_ok and bin_ok and not actual["error"]:
                row_status["match"] = True

        row_status["reason"] = ", ".join(reason) if reason else "-"

        if not row_status["match"]:
            mismatched_results.append(row_status)

            if actual and actual["error"]:
                hard_errors.append(
                    f"Vinculum Error ({e_sku.upper()}): {actual['error']}"
                )
    # Add EXTRA SKUs as rows so user can see them in the table
    for extra_sku in extra:
        extra_row = next((r for r in found_rows if r["sku"] == extra_sku), None)

        mismatched_results.append(
            {
                "sku": extra_sku.upper(),
                "expected_qty": "-",
                "found_qty": extra_row["qty"] if extra_row else "-",
                "expected_bin": "-",
                "found_bin": extra_row["bin"].upper() if extra_row else "-",
                "img_error": "Extra SKU in screenshot",
                "match": False,
            }
        )

    return {
        "success": len(mismatched_results) == 0 and len(hard_errors) == 0,
        "rows": mismatched_results,
        "errors": hard_errors,
    }


@ticket_resources.route("/direct-update-status", methods=["GET"], strict_slashes=False)
def direct_update_status():
    token = request.args.get("token")
    if not token:
        return "<h3>Invalid request: missing token</h3>", 400

    serializer = URLSafeTimedSerializer(current_app.secret_key)
    try:
        # 3-day expiration (259200 seconds)
        data = serializer.loads(token, salt="ticket-email-action", max_age=259200)
    except SignatureExpired:
        return "<h3>Link expired. Please reopen from portal.</h3>", 410
    except BadSignature:
        return "<h3>Invalid or tampered link.</h3>", 403

    ticket_id = data.get("ticket_id")
    action = data.get("action")
    email = data.get("email")

    # 1. Authorize user via email
    user = User.query.filter_by(email=email).first()
    if not user:
        return "<h3>Unauthorized user.</h3>", 403

    # 2. Load ticket
    ticket = Ticket.query.filter_by(project_id=ticket_id).first()
    if not ticket:
        return f"<h3>Ticket #{ticket_id} not found.</h3>", 404

    # Idempotency checks
    if action == "complete" and ticket.status == "Completed":
        return render_template_string(
            SUCCESS_TEMPLATE, message=f"Ticket #{ticket_id} is already completed."
        )
    if action == "unlock" and ticket.is_locked is False:
        return render_template_string(
            SUCCESS_TEMPLATE, message=f"Ticket #{ticket_id} is already unlocked."
        )

    # --- DB UPDATE (Directly on GET) ---
    previous_status = ticket.status
    try:
        if action == "unlock":
            ticket.is_locked = False
            db.session.query(TicketSku).filter(TicketSku.ticket_id == ticket_id).update(
                {TicketSku.sent_qty: 0}, synchronize_session=False
            )
            ticket.add_log(
                "Ticket unlocked via email action",
                user.email,
            )
        elif action == "complete":
            ticket.status = "Completed"
            ticket.is_locked = True
            ticket.updated_by = user.id
            ticket.status_remarks = "Completed via email action"
            if not ticket.completion_date:
                ticket.completion_date = helpers.get_ist_now()
            ticket.add_log(
                f"Status changed: {previous_status} → Completed via email action",
                user.email,
            )

        db.session.commit()

        # 4. Trigger Notifications
        if action == "complete":
            try:
                recipients = {user.email} if user.email else set()
                owner = db.session.get(User, ticket.owner_id)
                if owner and owner.email:
                    recipients.add(owner.email)

                if (
                    ticket.assigned_department == "Production"
                    and ticket.ticket_type
                    in [
                        "Inventory",
                        "Pendency",
                        "Bulk",
                        "PMN",
                        "Order",
                        "NPD",
                        "NPD-Customer-Query",
                        "Gate-Pass(GP Returnable)",
                        "PMN-Customer-Query",
                        "Order-Customer-Query",
                        "Customization-Customer-Query",
                        "Gate-Pass-Customer-Query",
                        "Customization",
                    ]
                ):
                    recipients.add("nagji@hairdramacompany.com")
                    recipients.add("sabina.shaikh@hairdramacompany.com")

                if recipients:
                    send_status_update_email(
                        recipients=list(recipients),
                        ticket_id=ticket_id,
                        old_status=previous_status,
                        new_status="Completed",
                        project_name=ticket.project_name or "N/A",
                        remarks="Completed via email action",
                    )
            except Exception as mail_err:
                print(f"Email trigger failed: {mail_err}")

        success_msg = f"Ticket #{ticket_id} has been {action}ed successfully."
        return render_template_string(SUCCESS_TEMPLATE, message=success_msg)

    except Exception as e:
        db.session.rollback()
        return f"<h3>Error updating ticket: {str(e)}</h3>", 500


# update completion qty for sku
@ticket_resources.route(
    "/update-completion-skus/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_ticket_completion_skus(user_id, user_role, ticket_id):
    """
    Updates the completion_qty field for specific SKUs associated with a ticket.

    Expected JSON payload:
    {
        "completion_skus": [
            {"sku_id": 1, "qty": 10},
            {"sku_id": 5, "qty": 25}
        ]
    }
    """
    try:
        data = request.get_json()
        completion_data = data.get("completion_skus", [])
        is_final = bool(data.get("is_final", False))

        if not isinstance(completion_data, list):
            return APIResponse.respond(
                {"message": "Invalid 'completion_skus' format. Expected a list."}, 400
            )
        ticket = db.session.query(Ticket).filter(Ticket.project_id == ticket_id).first()

        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        ticket.is_final = is_final

        ticket_skus = (
            db.session.query(TicketSku).filter(TicketSku.ticket_id == ticket_id).all()
        )

        if not ticket_skus:
            return APIResponse.respond(
                {"message": f"No SKUs found for Ticket {ticket_id}"}, 404
            )
        is_packaging_ticket = ticket.ticket_type == "Packaging"

        existing_sku_map = {ts.sku_id: ts for ts in ticket_skus}
        updated_count = 0
        email_sku_list = []
        stock_journal_skus = []
        is_completion_production = (
            ticket.ticket_type
            in [
                "Inventory",
                "Pendency",
                "PMN",
                "PMN-Customer-Query",
                "Customization",
                "Order-Customer-Query",
                "Customization-Customer-Query",
                "Order",
                "NPD",
                "Gate-Pass(GP Returnable)",
                "Gate-Pass-Customer-Query",
                "NPD-Customer-Query",
            ]
            and ticket.assigned_department == "Production"
        )

        is_bulk_production = (
            ticket.ticket_type == "Bulk" and ticket.assigned_department == "Production"
        )

        should_lock_ticket = (
            ticket.assigned_department == "Production"
            and ticket.ticket_type
            in [
                "Inventory",
                "Pendency",
                "Bulk",
                "PMN",
                "PMN-Customer-Query",
                "Order-Customer-Query",
                "Customization-Customer-Query",
                "Customization",
                "Order",
                "NPD",
                "Gate-Pass(GP Returnable)",
                "Gate-Pass-Customer-Query",
                "NPD-Customer-Query",
            ]
        )
        updater_email = get_user_email_by_id(user_id)

        # Validation for Bulk-Ond: completion qty cannot exceed required (assigned) qty
        is_bulk_ond = (
            ticket.ticket_type
            and str(ticket.ticket_type).strip().lower() == "bulk-ond"
        )
        if is_bulk_ond:
            for item in completion_data:
                s_id = item.get("sku_id")
                req_qty = item.get("qty")
                if s_id and s_id in existing_sku_map and req_qty is not None:
                    target_sku = existing_sku_map[s_id]
                    assigned = target_sku.qty or 0
                    if int(req_qty) > assigned:
                        prod = db.session.get(Product, s_id)
                        sku_label = prod.sku if prod else f"SKU#{s_id}"
                        return APIResponse.respond(
                            {
                                "message": f"Completion quantity ({int(req_qty)}) cannot exceed required quantity ({assigned}) for {sku_label}."
                            },
                            400,
                        )
                    if int(req_qty) < 0:
                        prod = db.session.get(Product, s_id)
                        sku_label = prod.sku if prod else f"SKU#{s_id}"
                        return APIResponse.respond(
                            {
                                "message": f"Completion quantity cannot be negative for {sku_label}."
                            },
                            400,
                        )

        # 2. Iterate through input data and update records
        # Track per-SKU changes for the activity log
        sku_log_entries = []

        for item in completion_data:
            sku_id = item.get("sku_id")
            new_completion_qty = item.get("qty")
            new_bin = item.get("bin")
            received_qty = float(item.get("received_qty") or 0)

            if not sku_id or sku_id not in existing_sku_map:
                continue

            ticket_sku_item = existing_sku_map[sku_id]

            # ---- Update completion qty ----
            if new_completion_qty is not None:
                old_qty = ticket_sku_item.completion_qty or 0
                new_qty = int(new_completion_qty)
                if old_qty != new_qty:
                    ticket_sku_item.completion_qty = new_qty
                    ticket_sku_item.completion_qty_added_at = helpers.get_ist_now()

                    history = ticket_sku_item.completion_history or []
                    if not isinstance(history, list):
                        history = []

                    history.append(
                        {
                            "qty": new_qty,
                            "delta": new_qty - old_qty,
                            "updated_at": helpers.get_ist_now(),
                            "updated_by_email": updater_email,
                        }
                    )
                    # Force SQLALchemy to detect the change on mutable types (JSON)
                    ticket_sku_item.completion_history = list(history)
                    flag_modified(ticket_sku_item, "completion_history")

                    # Track for activity log
                    sku_product = db.session.get(Product, sku_id)
                    sku_code = sku_product.sku if sku_product else f"SKU#{sku_id}"
                    delta = new_qty - old_qty
                    sign = "+" if delta >= 0 else ""
                    sku_log_entries.append(
                        f"{sku_code}: {old_qty} → {new_qty} ({sign}{delta})"
                    )

                db.session.add(ticket_sku_item)
                updated_count += 1

                # If completed quantity matches or exceeds assigned quantity in the ticket, mark QC and Vinculum complete
                if (ticket_sku_item.completion_qty or 0) >= (ticket_sku_item.qty or 0):
                    mfg_links = (
                        db.session.query(ManufacturingTicketLink)
                        .filter(
                            ManufacturingTicketLink.ticket_id == ticket_id,
                            ManufacturingTicketLink.sku_id == sku_id,
                        )
                        .all()
                    )
                    for mfg_link in mfg_links:
                        mfg_link.is_qc_complete = True
                        mfg_link.is_vinculum_updated = True
                        db.session.add(mfg_link)
                        complete_mfg_ticket_link(mfg_link)

                # Collect for email only if qty > 0
                if received_qty > 0:

                    product = db.session.get(Product, sku_id)

                    if product:
                        # Only push to hero bucket for Inventory/Pendency tickets from Production
                        if (
                            ticket.ticket_type in ["Inventory", "Pendency"]
                            and ticket.assigned_department == "Production"
                        ):
                            try:
                                from core.apis.planner.hero_planner import (
                                    push_to_hero_allocation_bucket,
                                )

                                push_to_hero_allocation_bucket(
                                    product.sku, received_qty, "TICKET", ticket_id
                                )
                            except Exception as e:
                                print(
                                    f"Failed to push ticket allocation to hero bucket: {e}"
                                )

                    # ---------- PACKAGING JOURNAL FLOW ----------
                    if is_packaging_ticket:
                        stock_journal_skus.append(
                            {
                                "sku": product.sku if product else f"ID:{sku_id}",
                                "received_qty": int(received_qty),
                            }
                        )

                    # ---------- PRODUCTION COMPLETION FLOW ----------
                    else:
                        if is_completion_production:
                            bin_value = new_bin or (product.bin if product else "N/A")
                        elif is_bulk_production:
                            bin_value = "Gujarat-Bulk Saleable"
                        else:
                            bin_value = "N/A"

                        email_sku_list.append(
                            {
                                "sku": product.sku if product else f"ID: {sku_id}",
                                "qty": int(received_qty),
                                "bin": bin_value,
                            }
                        )

            # ---- Update BIN (Inventory tickets ONLY) ----
            if (
                is_completion_production
                and isinstance(new_bin, str)
                and new_bin.strip()
            ):
                product = db.session.get(Product, sku_id)
                if product:
                    product.bin = new_bin.strip()
                    db.session.add(product)

        if should_lock_ticket:
            ticket.is_locked = True
            db.session.add(ticket)

        # Activity Log for completion qty update — include per-SKU detail
        updater_email = get_user_email_by_id(user_id)
        if sku_log_entries:
            sku_detail = "; ".join(sku_log_entries)
            log_msg = f"Completion qty updated — {sku_detail}"
        else:
            log_msg = "Completion quantities updated (no changes)"
        if should_lock_ticket:
            log_msg += " | ticket locked"
        ticket.add_log(log_msg, updater_email)

        db.session.commit()
        should_send_mail = (
            ticket.assigned_department == "Production"
            and ticket.ticket_type
            in [
                "Inventory",
                "Pendency",
                "Bulk",
                "PMN",
                "Customization",
                "PMN-Customer-Query",
                "Order-Customer-Query",
                "Customization-Customer-Query",
                "Order",
                "NPD",
                "Gate-Pass(GP Returnable)",
                "Gate-Pass-Customer-Query",
                "NPD-Customer-Query",
            ]
            and ticket.status not in ["Completed", "Cancelled"]
            and len(email_sku_list) > 0
        )

        if should_send_mail:
            main_admin_email = "sabina.shaikh@hairdramacompany.com"
            # main_admin_email = "modiutsav2003@gmail.com"

            # 2. Build CC list (Owner, Updater, and Utsav)
            cc_list = ["utsav@hairdramacompany.com"]
            updater = db.session.get(User, user_id)
            owner = db.session.get(User, ticket.owner_id)

            if updater and updater.email:
                cc_list.append(updater.email)
            if owner and owner.email:
                cc_list.append(owner.email)

            # Remove duplicates and ensure the main admin isn't in CC
            cc_list = list(set(cc_list))
            if main_admin_email in cc_list:
                cc_list.remove(main_admin_email)
            email_action = "complete" if is_final else "unlock"

            # Trigger the email
            send_inventory_update_email(
                main_recipient=main_admin_email,
                cc_recipients=cc_list,
                ticket_id=ticket_id,
                sku_list=email_sku_list,
                action=email_action,
            )

        if is_packaging_ticket and stock_journal_skus:
            try:
                main_recipients = [
                    "bhaskar@hairdramacompany.com",
                    "utsav@hairdramacompany.com",
                ]
                # main_recipients = ["shiva@hairdramacompany.com"]
                cc_recipients = [
                    "tulsiram.prajapat@hairdramacompany.com",
                    "utsav@hairdramacompany.com",
                ]

                updater = db.session.get(User, user_id)
                owner = db.session.get(User, ticket.owner_id)

                if updater and updater.email:
                    cc_recipients.append(updater.email)
                if owner and owner.email:
                    cc_recipients.append(owner.email)

                cc_recipients = list(set(cc_recipients))

                send_packaging_stock_journal_email(
                    main_recipients=main_recipients,
                    cc_recipients=cc_recipients,
                    ticket_id=ticket_id,
                    sku_list=stock_journal_skus,
                )

            except Exception as mail_err:
                print(f"⚠️ Stock journal mail failed: {mail_err}")

        return APIResponse.respond(
            {
                "message": f"{updated_count} completion quantities updated successfully for Ticket {ticket_id}",
                "ticket_id": ticket_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route(
    "/update-sent-skus/<int:ticket_id>",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_ticket_sent_skus(user_id, user_role, ticket_id):
    try:
        data = request.get_json() or {}
        sent_skus = data.get("sent_skus", [])
        raw_is_final = data.get("is_final", False)
        is_final = True if raw_is_final is True else False

        if not isinstance(sent_skus, list):
            return APIResponse.respond(
                {"message": "Invalid 'sent_skus'. Expected a list."}, 400
            )

        ticket = db.session.query(Ticket).filter(Ticket.project_id == ticket_id).first()

        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        ticket_skus = (
            db.session.query(TicketSku).filter(TicketSku.ticket_id == ticket_id).all()
        )

        if not ticket_skus:
            return APIResponse.respond(
                {"message": f"No SKUs found for Ticket {ticket_id}"}, 404
            )

        sku_map = {ts.sku_id: ts for ts in ticket_skus}
        updated_count = 0
        updater_email = get_user_email_by_id(user_id)

        # 🔒 Validation: Check manufacturing workflow checkmarks for planned SKUs if sending full qty
        from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink

        for item in sent_skus:
            sku_id = item.get("sku_id")
            qty = item.get("sent_qty")

            if sku_id not in sku_map or qty is None:
                continue

            new_qty = int(qty)
            if new_qty < 0:
                continue

            sku_row = sku_map[sku_id]

            # Check if this SKU is in any manufacturing plan links for this ticket
            links = (
                db.session.query(ManufacturingTicketLink)
                .filter(
                    ManufacturingTicketLink.ticket_id == ticket_id,
                    ManufacturingTicketLink.sku_id == sku_id,
                )
                .all()
            )

            if links:
                # If trying to send the full quantity (or more)
                if new_qty >= sku_row.qty:
                    # All checkmarks till tally_entry_complete must be True
                    for link in links:
                        incomplete = []
                        completed = []
                        if not link.is_material_issued:
                            incomplete.append("Material Issued")
                        else:
                            completed.append("Material Issued")
                        if not link.is_production_complete:
                            incomplete.append("Production Complete")
                        else:
                            completed.append("Production Complete")
                        if not link.tally_entry_complete:
                            incomplete.append("Tally Entry")
                        else:
                            completed.append("Tally Entry")

                        if incomplete:
                            product = db.session.get(Product, sku_id)
                            sku_code = product.sku if product else f"SKU#{sku_id}"
                            pending_str = ", ".join(incomplete)
                            completed_str = (
                                ", ".join(completed) if completed else "None"
                            )
                            msg = f"Cannot send full quantity ({new_qty}/{sku_row.qty}) for {sku_code}. The following manufacturing workflow checkmarks are pending: {pending_str}. (Completed: {completed_str})"
                            return APIResponse.respond({"message": msg}, 400)

        for item in sent_skus:
            sku_id = item.get("sku_id")
            qty = item.get("sent_qty")

            if sku_id not in sku_map:
                continue

            if qty is None:
                continue
            if int(qty) < 0:
                continue

            sku_row = sku_map[sku_id]

            # --- Update sent qty and history ---
            old_qty = sku_row.sent_qty or 0
            new_qty = int(qty)
            if old_qty != new_qty:
                sku_row.sent_qty = new_qty
                sku_row.sent_qty_added_at = helpers.get_ist_now()

                history = sku_row.sent_history or []
                if not isinstance(history, list):
                    history = []

                history.append(
                    {
                        "qty": new_qty,
                        "delta": new_qty - old_qty,
                        "updated_at": helpers.get_ist_now(),
                        "updated_by_email": updater_email,
                    }
                )
                # Force SQLAlchemy to detect changes on mutable types (JSON)
                sku_row.sent_history = list(history)

            db.session.add(sku_row)
            updated_count += 1

        # 🔒 Stage-1 lock + persist intent
        ticket.is_final = is_final
        ticket.updated_by = user_id

        # Activity Log
        log_msg = f"Sent quantities updated — {updated_count} SKU(s)"
        if is_final:
            log_msg += " (marked as final)"
        ticket.add_log(log_msg, updater_email)

        db.session.add(ticket)
        db.session.commit()
        # ---- Build email SKU list ----
        email_sku_list = []

        for item in sent_skus:
            sku_id = item.get("sku_id")
            qty = item.get("sent_qty")

            if qty and int(qty) > 0:
                product = db.session.get(Product, sku_id)
                email_sku_list.append(
                    {
                        "sku": product.sku if product else f"ID:{sku_id}",
                        "qty": int(qty),
                    }
                )
        # ---- Recipients ----
        placeholder_mails = [
            "nagji@hairdramacompany.com",
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
        ]

        cc_list = ["bhaskar@hairdramacompany.com"]

        owner = db.session.get(User, ticket.owner_id)
        updater = db.session.get(User, user_id)
        requester = db.session.get(User, ticket.created_by)

        for u in [owner, updater, requester]:
            if u and u.email:
                cc_list.append(u.email)

        cc_list = list(set(cc_list))

        if email_sku_list:
            send_sent_sku_info_email(
                main_recipients=placeholder_mails,
                cc_recipients=cc_list,
                ticket_id=ticket_id,
                sku_list=email_sku_list,
            )

        return APIResponse.respond(
            {
                "message": f"{updated_count} sent quantities updated for Ticket {ticket_id}",
                "ticket_id": ticket_id,
                "is_final": ticket.is_final,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# --- Imports and setup remain the same ---


@ticket_resources.route(
    "/unlock-ticket/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def unlock_ticket(user_id, user_role, ticket_id):
    """
    Unlocks a previously locked ticket by setting is_locked = False.
    """

    try:
        ticket = db.session.query(Ticket).filter(Ticket.project_id == ticket_id).first()

        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"},
                404,
            )

        # Idempotent behavior
        if not ticket.is_locked:
            return APIResponse.respond(
                {
                    "message": f"Ticket {ticket_id} is already unlocked",
                    "ticket_id": ticket_id,
                },
                200,
            )

        ticket.is_locked = False
        ticket.is_final = False

        if ticket.status == "Completed":
            ticket.status = "In Progress"
            ticket.completion_date = None
            ticket.status_remarks = "Reverted to In Progress upon unlock"

        updater_email = get_user_email_by_id(user_id)

        if ticket.is_final:
            ticket.status = "Completed"
            if not ticket.completion_date:
                ticket.completion_date = helpers.get_ist_now()
            ticket.status_remarks = "Completed upon unlock"
            ticket.add_log(
                "Ticket unlocked and marked Completed (is_final is true)", updater_email
            )
        else:
            ticket.add_log(
                "Ticket unlocked — sent quantities reset to 0", updater_email
            )

        (
            db.session.query(TicketSku)
            .filter(TicketSku.ticket_id == ticket_id)
            .update(
                {TicketSku.sent_qty: 0},
                synchronize_session=False,
            )
        )

        db.session.add(ticket)
        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Ticket {ticket_id} unlocked successfully",
                "ticket_id": ticket_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route(
    "/update-tally-voucher/<int:ticket_id>",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_tally_voucher(user_id, user_role, ticket_id):
    try:
        data = request.get_json() or {}
        voucher_no = data.get("tally_voucher_no")

        if not voucher_no or not isinstance(voucher_no, str):
            return APIResponse.respond(
                {"message": "Invalid or missing tally_voucher_no"}, 400
            )

        ticket = Ticket.query.filter_by(project_id=ticket_id).first()
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        # 🔐 HARD RULE: only Packaging tickets
        if ticket.ticket_type != "Packaging":
            return APIResponse.respond(
                {"message": "Tally voucher allowed only for Packaging tickets"},
                400,
            )

        ticket.tally_voucher_number = voucher_no.strip()
        ticket.updated_by = user_id

        # Activity Log
        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(f"Tally voucher updated to: {voucher_no.strip()}", updater_email)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Tally voucher updated successfully",
                "ticket_id": ticket_id,
                "tally_voucher_no": ticket.tally_voucher_number,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route(
    "/ticket-and-subtickets/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_tickets_subtickets(user_id, user_role, ticket_id):
    try:
        # 1️⃣ Fetch Main Ticket and ALL Sub-tickets in ONE single query
        # This reduces network latency significantly.
        stmt = (
            db.select(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(or_(Ticket.project_id == ticket_id, Ticket.parent_id == ticket_id))
            .order_by(Ticket.created_at.asc())
        )

        all_related_tickets = db.session.execute(stmt).scalars().all()

        if not all_related_tickets:
            return APIResponse.respond(
                {"message": f"Ticket ID {ticket_id} not found"}, 404
            )

        # 2️⃣ Separate the main ticket from the sub-tickets using Python (faster than 2 DB calls)
        main_ticket = next(
            (t for t in all_related_tickets if t.project_id == ticket_id), None
        )
        sub_tickets = [t for t in all_related_tickets if t.parent_id == ticket_id]

        if not main_ticket:
            return APIResponse.respond(
                {"message": f"Ticket ID {ticket_id} not found"}, 404
            )

        # 3️⃣ High-Performance Serializer
        # We define this inside to keep it local to the request scope
        def to_dict(t):
            return {
                "project_id": t.project_id,
                "project_name": t.project_name,
                "parent_id": t.parent_id,
                "requester_id": t.requester_id,
                "owner_id": t.owner_id,
                "deadline_date": str(t.deadline_date) if t.deadline_date else None,
                "revised_deadline": (
                    str(t.revised_deadline) if t.revised_deadline else None
                ),
                "remarks": t.remarks,
                "follow_on_remarks": t.follow_on_remarks,
                "ticket_type": t.ticket_type,
                "channel": t.channel,
                "activity_log": t.activity_log,
                "state": t.state,
                "status": t.status,
                "status_remarks": t.status_remarks,
                "is_locked": t.is_locked,
                "is_final": t.is_final,
                "created_at": t.created_at.isoformat() if t.created_at else None,
                "updated_at": t.updated_at.isoformat() if t.updated_at else None,
                "start_date": t.start_date.isoformat() if t.start_date else None,
                "completion_date": (
                    t.completion_date.isoformat() if t.completion_date else None
                ),
                "assigned_department": t.assigned_department,
                "tally_voucher_no": t.tally_voucher_number,
                "is_component_sheet_downloaded": t.is_component_sheet_downloaded,
                "component_sheet_downloaded_at": (
                    t.component_sheet_downloaded_at.isoformat()
                    if t.component_sheet_downloaded_at
                    else None
                ),
                "is_production_issue_confirmed": t.is_production_issue_confirmed,
                "production_issue_confirmed_at": (
                    t.production_issue_confirmed_at.isoformat()
                    if t.production_issue_confirmed_at
                    else None
                ),
                "skus": [
                    {
                        "id": ts.id,
                        "sku_id": ts.sku_id,
                        "sku_name": ts.sku.sku if ts.sku else None,
                        "qty": ts.qty,
                        "uom": ts.uom,
                        "completion_qty": ts.completion_qty or 0,
                        "sent_qty": ts.sent_qty or 0,
                        "product_tally_voucher_no": ts.product_tally_voucher_no,
                    }
                    for ts in t.skus
                ],
            }

        # 4️⃣ Construct Final Payload
        response_data = to_dict(main_ticket)
        response_data["sub_tickets"] = [to_dict(sub) for sub in sub_tickets]

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route(
    "/all-tickets-with-subtickets", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_tickets_and_subtickets(user_id, user_role):
    """
    Fetch all root tickets (parent_id is NULL) and their direct sub-tickets (one level deep),
    plus SKUs for both root and sub tickets. Optimized to avoid N+1 queries.
    """
    try:
        # 1) Load all root tickets (parent_id IS NULL)
        root_query = (
            db.select(Ticket)
            .filter(Ticket.parent_id.is_(None))
            .order_by(Ticket.created_at.desc())
        )
        root_tickets = db.session.execute(root_query).scalars().all()

        if not root_tickets:
            return APIResponse.respond([], 200)

        # Collect IDs for root tickets
        root_ids = [t.project_id for t in root_tickets]

        # 2) Load direct sub-tickets for these root ticket ids in one query
        sub_tickets = (
            db.session.query(Ticket)
            .filter(Ticket.parent_id.in_(root_ids))
            .order_by(Ticket.created_at.asc())
            .all()
        )

        # Collect all ticket IDs we need SKUs for (roots + subs)
        all_ticket_ids = set(root_ids + [s.project_id for s in sub_tickets])

        from sqlalchemy.orm import selectinload, load_only
        from core.models.product.product import Product

        # 3) Load all TicketSku rows for those ticket ids in one query, include sku details
        ticket_skus = (
            db.session.query(TicketSku)
            .options(selectinload(TicketSku.sku).load_only(Product.sku))
            .filter(TicketSku.ticket_id.in_(all_ticket_ids))
            .all()
        )

        # 4) Build lookup maps: skus_by_ticket_id and subs_by_parent_id
        skus_by_ticket = {}
        for ts in ticket_skus:
            skus_by_ticket.setdefault(ts.ticket_id, []).append(
                {
                    "id": ts.id,
                    "sku_id": ts.sku_id,
                    "sku_name": ts.sku.sku if getattr(ts, "sku", None) else None,
                    "qty": ts.qty,
                    "uom": ts.uom,
                    "completion_qty": ts.completion_qty or 0,
                    "sent_qty": ts.sent_qty or 0,
                    "product_tally_voucher_no": ts.product_tally_voucher_no,
                }
            )

        subs_by_parent = {}
        for s in sub_tickets:
            subs_by_parent.setdefault(s.parent_id, []).append(s)

        # 5) Serialize root tickets and attach their direct sub-tickets + skus
        result = []
        for root in root_tickets:
            root_data = {
                "project_id": root.project_id,
                "project_name": root.project_name,
                "parent_id": root.parent_id,
                "requester_id": root.requester_id,
                "owner_id": root.owner_id,
                "deadline_date": root.deadline_date,
                "revised_deadline": root.revised_deadline,
                "remarks": root.remarks,
                "follow_on_remarks": root.follow_on_remarks,
                "ticket_type": root.ticket_type,
                "channel": root.channel,
                "activity_log": root.activity_log,
                "shipped_to_state_id": root.shipped_to_state_id,
                "state": root.state,
                "status": root.status,
                "status_remarks": root.status_remarks,
                "is_locked": root.is_locked,
                "is_final": root.is_final,
                "created_at": root.created_at,
                "updated_at": root.updated_at,
                "start_date": root.start_date,
                "completion_date": root.completion_date,
                "status_remarks": root.status_remarks,
                "assigned_department": root.assigned_department,
                "tally_voucher_no": root.tally_voucher_number,
                "is_component_sheet_downloaded": root.is_component_sheet_downloaded,
                "component_sheet_downloaded_at": root.component_sheet_downloaded_at,
                "is_production_issue_confirmed": root.is_production_issue_confirmed,
                "production_issue_confirmed_at": root.production_issue_confirmed_at,
                # skus for this root (may be empty)
                "skus": skus_by_ticket.get(root.project_id, []),
                # will populate direct sub-tickets (one level deep)
                "sub_tickets": [],
            }

            # Attach direct sub-tickets (if any)
            for sub in subs_by_parent.get(root.project_id, []):
                sub_data = {
                    "project_id": sub.project_id,
                    "project_name": sub.project_name,
                    "parent_id": sub.parent_id,
                    "requester_id": sub.requester_id,
                    "owner_id": sub.owner_id,
                    "deadline_date": sub.deadline_date,
                    "revised_deadline": sub.revised_deadline,
                    "remarks": sub.remarks,
                    "follow_on_remarks": sub.follow_on_remarks,
                    "ticket_type": sub.ticket_type,
                    "activity_log": sub.activity_log,
                    "state": sub.state,
                    "status": sub.status,
                    "is_locked": sub.is_locked,
                    "is_final": sub.is_final,
                    "created_at": sub.created_at,
                    "updated_at": sub.updated_at,
                    "start_date": sub.start_date,
                    "completion_date": sub.completion_date,
                    "status_remarks": sub.status_remarks,
                    "assigned_department": sub.assigned_department,
                    "tally_voucher_no": sub.tally_voucher_number,
                    "is_component_sheet_downloaded": sub.is_component_sheet_downloaded,
                    "component_sheet_downloaded_at": sub.component_sheet_downloaded_at,
                    "is_production_issue_confirmed": sub.is_production_issue_confirmed,
                    "production_issue_confirmed_at": sub.production_issue_confirmed_at,
                    # skus for this sub-ticket
                    "skus": skus_by_ticket.get(sub.project_id, []),
                }
                root_data["sub_tickets"].append(sub_data)

            result.append(root_data)

        return APIResponse.respond(result, 200)

    except Exception as e:
        # keep rollback decision same as your project pattern
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/send-owner-reminers", methods=["POST"], strict_slashes=False)
def send_owner_reminders():
    """
    Identifies 'Open' or 'In-Progress' tickets with deadlines, groups them by owner,
    and triggers a reminder notification for each owner.
    """
    try:

        action_statuses = ["Raised", "Accepted"]

        today = helpers.get_ist_now_datetime().date()

        tickets_for_actions = (
            db.session.query(Ticket)
            .filter(
                Ticket.status.in_(action_statuses), Ticket.deadline_date.isnot(None)
            )
            .all()
        )

        reminder_tickets = []
        for ticket in tickets_for_actions:
            if ticket.deadline_date and ticket.deadline_date < today:
                reminder_tickets.append(ticket)

        if not reminder_tickets:
            return APIResponse.respond(
                {"No overdue or urgent tickets found for reminders."}, 200
            )

        owner_tickets_map = {}

        for ticket in reminder_tickets:
            owner_id = ticket.owner_id

            ticket_data = {
                "project_id": ticket.project_id,
                "project_name": ticket.project_name,
                "status": ticket.status,
                "deadline_date": str(ticket.deadline_date),
            }

            if owner_id not in owner_tickets_map:
                owner_tickets_map[owner_id] = []

            owner_tickets_map[owner_id].append(ticket_data)

        sent_notifications = []

        for owner_id, tickets_list in owner_tickets_map.items():
            owner_user = db.session.get(User, owner_id)
            if not owner_user or not owner_user.email:
                print(f"Warning: Owner ID {owner_id} not found or has no email.")
                continue

            owner_email = owner_user.email

            # --- CALL THE NEW ASYNC HELPER ---
            # IMPORTANT: Ensure 'send_ticket_reminder_email' is imported from 'helpers'
            helpers.send_ticket_reminder_email(
                owner_email=owner_email, tickets_list=tickets_list
            )
            # Since the email is sent in the background, the API response is immediate.

            sent_notifications.append(
                {
                    "owner_id": owner_id,
                    "owner_email": owner_email,
                    "ticket_count": len(tickets_list),
                    "status": "Notification Triggered (Async)",
                }
            )

            print(
                f"Reminder triggered (async) for {owner_email} with {len(tickets_list)} tickets."
            )

        return APIResponse.respond(
            {
                "message": "Ticket owner reminders processed successfully.",
                "owners_notified": len(owner_tickets_map),
                "total_tickets_urgent": len(reminder_tickets),
                "notifications": sent_notifications,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route(
    "/revised-deadline/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_revised_deadline(user_id, user_role, ticket_id):
    """
    Updates the revised deadline for a ticket and logs the change.
    """
    try:
        data = request.get_json()
        new_deadline_str = data.get("revised_deadline")

        if not new_deadline_str:
            return HDCoError.bad_request("Missing 'revised_deadline' field")

        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return HDCoError.not_found("Ticket not found")

        try:
            new_date = datetime.strptime(new_deadline_str, "%Y-%m-%d").date()
        except ValueError:
            return HDCoError.bad_request("Invalid date format. Use YYYY-MM-DD")

        # Parent Deadline Validation
        if ticket.parent_id:
            parent = db.session.get(Ticket, ticket.parent_id)
            if parent:
                parent_deadline = parent.revised_deadline or parent.deadline_date
                if parent_deadline and new_date > parent_deadline:
                    return HDCoError.bad_request(
                        f"Sub-ticket deadline ({new_date}) cannot be later than parent's deadline ({parent_deadline})"
                    )

        old_deadline = ticket.revised_deadline or ticket.deadline_date
        ticket.revised_deadline = new_date
        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now_datetime()

        # Log the change
        user_email = get_user_email_by_id(user_id)
        ticket.add_log(f"Deadline revised: {old_deadline} → {new_date}", user_email)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Revised deadline updated successfully",
                "ticket_id": ticket_id,
                "revised_deadline": new_deadline_str,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route(
    "/start-date/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def set_start_date(user_id, user_role, ticket_id):
    try:
        data = request.get_json()

        new_start_date = data.get("start_date")
        if not new_start_date:
            return HDCoError.bad_request("Missing required 'start_date' field")

        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return HDCoError.not_found("Ticket not found")

        # convert string to python date
        ticket.start_date = datetime.strptime(new_start_date, "%Y-%m-%d").date()
        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now_datetime()

        # Activity Log
        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(f"Start date set to: {new_start_date}", updater_email)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Start date updated successfully",
                "ticket_id": ticket_id,
                "start_date": new_start_date,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e)


@ticket_resources.route(
    "/update-details/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_ticket_details(user_id, user_role, ticket_id):
    """
    Update editable ticket details such as project_name and remarks.
    """
    try:
        data = request.get_json() or {}
        if "project_name" not in data and "remarks" not in data:
            return HDCoError.bad_request(
                "Provide at least 'project_name' or 'remarks' to update"
            )

        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return HDCoError.not_found("Ticket not found")

        changes = []

        if "project_name" in data:
            new_project_name = (data.get("project_name") or "").strip()
            if not new_project_name:
                return HDCoError.bad_request("Project name cannot be empty")
            if new_project_name != (ticket.project_name or ""):
                changes.append(
                    f"Project name updated: '{ticket.project_name or ''}' → '{new_project_name}'"
                )
                ticket.project_name = new_project_name

        if "remarks" in data:
            new_remarks = (data.get("remarks") or "").strip()
            if new_remarks != (ticket.remarks or ""):
                changes.append("Remarks updated")
                ticket.remarks = new_remarks

        if changes:
            ticket.updated_by = user_id
            ticket.updated_at = helpers.get_ist_now_datetime()
            updater_email = get_user_email_by_id(user_id)
            ticket.add_log("; ".join(changes), updater_email)
            db.session.commit()

        return APIResponse.respond(
            {
                "message": "Ticket details updated successfully",
                "ticket_id": ticket_id,
                "project_name": ticket.project_name,
                "remarks": ticket.remarks,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route("/sku-global-capacity", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_sku_global_capacity_with_details(user_id, user_role):
    try:
        # 1. Fetch ALL unfulfilled details for ALL SKUs in ONE query
        all_commitments_query = (
            db.session.query(
                TicketSku.sku_id,
                Ticket.project_id,
                Ticket.parent_id,
                Ticket.project_name,
                Ticket.deadline_date,
                Ticket.assigned_department,
                User.email.label("owner_name"),
                TicketSku.qty,
                TicketSku.completion_qty,
            )
            .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
            .join(User, Ticket.owner_id == User.id)
            .filter(Ticket.status.in_(["Raised", "Accepted"]))
            .all()
        )

        # 2. Aggregate details in Python (O(N))
        details_map = defaultdict(list)
        total_requested_map = defaultdict(int)
        total_completed_map = defaultdict(int)
        active_sku_ids = set()

        for det in all_commitments_query:
            qty = int(det.qty) if det.qty else 0
            completion_qty = int(det.completion_qty) if det.completion_qty else 0

            total_requested_map[det.sku_id] += qty
            total_completed_map[det.sku_id] += completion_qty
            active_sku_ids.add(det.sku_id)

            details_map[det.sku_id].append(
                {
                    "ticket_id": det.project_id,
                    "parent_id": det.parent_id,
                    "project_name": det.project_name,
                    "owner_name": det.owner_name,
                    "deadline": (
                        det.deadline_date.strftime("%Y-%m-%d")
                        if det.deadline_date
                        else "N/A"
                    ),
                    "assigned_department": det.assigned_department,
                    "requested_qty": det.qty,
                    "completed_qty": det.completion_qty or 0,
                }
            )

        # 3. Fetch Products (Only those with stock > 0 OR that have active commitments)
        from sqlalchemy import or_

        if active_sku_ids:
            products = (
                db.session.query(Product.id, Product.sku, Product.available_stock)
                .filter(
                    or_(
                        Product.available_stock > 0,
                        Product.id.in_(list(active_sku_ids)),
                    )
                )
                .all()
            )
        else:
            products = (
                db.session.query(Product.id, Product.sku, Product.available_stock)
                .filter(Product.available_stock > 0)
                .all()
            )

        # 4. Build Final Response
        final_capacity_data = []
        for p in products:
            sku_id = p.id
            available_stock = p.available_stock or 0
            total_req = total_requested_map.get(sku_id, 0)
            total_comp = total_completed_map.get(sku_id, 0)

            net_commitment = total_req - total_comp

            final_capacity_data.append(
                {
                    "sku_id": sku_id,
                    "sku_name": p.sku,
                    "available_stock": available_stock,
                    "total_requested": total_req,
                    "total_completed": total_comp,
                    "net_commitment": net_commitment,
                    "net_available_capacity": available_stock - net_commitment,
                    "commitments_detail": details_map.get(sku_id, []),
                }
            )

        return APIResponse.respond(final_capacity_data, 200)

    except Exception as e:
        print(f"Server Error: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/generate-sku-excel", methods=["GET"], strict_slashes=False)
def generate_sku_excel():
    try:
        project_id = request.args.get("project_id", type=int)
        if not project_id:
            return APIResponse.respond({"error": "project_id is required"}, 400)

        # Load ticket → load ticket.skus → load sku.product
        ticket = (
            db.session.query(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.project_id == project_id)
            .first()
        )

        if not ticket:
            return APIResponse.respond({"error": "Ticket not found"}, 404)

        # Create Excel
        wb = Workbook()
        ws = wb.active
        ws.title = "SKUs"

        ws.append(
            [
                "SKU ID",
                "SKU Code",
                "Product Name",
                "Qty",
                "UOM",
                "Completion Qty",
                "Sent Qty",
            ]
        )

        for cell in ws[1]:
            cell.font = Font(bold=True)

        # Populate rows
        for s in ticket.skus:
            product = s.sku  # Product object

            sku_code = product.sku if product else f"SKU-{s.sku_id}"
            product_name = product.name if product else "Unknown"
            sku_uom = s.uom or (product.unit_of_measure if product else "N/A")
            completion_qty = s.completion_qty or 0
            sent_qty = s.sent_qty or 0

            ws.append(
                [
                    s.sku_id,
                    sku_code,
                    product_name,
                    s.qty,
                    sku_uom,
                    completion_qty,
                    sent_qty,
                ]
            )

        # Save to memory
        output = BytesIO()
        wb.save(output)
        output.seek(0)

        filename = f"ticket_{project_id}_skus.xlsx"

        # Return file
        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@ticket_resources.route("/print-skus", methods=["GET"], strict_slashes=False)
def print_ticket_skus():
    try:
        project_id = request.args.get("project_id", type=int)
        if not project_id:
            return APIResponse.respond({"error": "project_id is required"}, 400)

        ticket = (
            db.session.query(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.project_id == project_id)
            .first()
        )

        if not ticket:
            return APIResponse.respond({"error": "Ticket not found"}, 404)

        sent_skus = [s for s in ticket.skus if (s.sent_qty or 0) > 0]

        if not sent_skus:
            return APIResponse.respond(
                {"error": "No sent SKUs available for printing"},
                400,
            )
        sent_skus.sort(key=lambda s: s.sent_qty or 0, reverse=True)
        rows_html = ""
        for idx, s in enumerate(sent_skus, start=1):
            product = s.sku
            sku_val = product.sku if product else s.sku_id
            rows_html += f"""
              <tr>
                <td>{idx}</td>
                <td class="sku-cell">{sku_val}</td>
                <td>{s.qty}</td>
                <td>{s.sent_qty}</td>
                <td class="empty-cell"></td>
                <td class="empty-cell"></td>
              </tr>
            """

        html = f"""
        <!DOCTYPE html>
        <html>
        <head>
          <title>Ticket {project_id} - Receiving Sheet</title>
          <style>
            body {{
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
              padding: 30px;
              color: #222;
            }}
            .header {{
              margin-bottom: 25px;
              border-bottom: 3px solid #333;
              padding-bottom: 10px;
            }}
            table {{
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed; /* Ensures column widths stay consistent */
            }}
            th, td {{
              border: 1px solid #999;
              padding: 10px 8px;
              text-align: left;
              word-wrap: break-word;
            }}
            th {{
              background: #f0f0f0;
              font-size: 12px;
              text-transform: uppercase;
            }}
            /* Specific column widths for printing utility */
            .col-idx {{ width: 35px; }}
            .col-sku {{ width: auto; }}
            .col-qty {{ width: 100px; }}
            .col-sent {{ width: 100px;}}
            .col-received {{ width: 110px; }}
            .col-bin {{ width: 110px; }}

            .sku-cell {{ font-weight: bold; font-family: monospace; font-size: 1.1em; }}
            .empty-cell {{ background-color: #fff; }}

            .btn-print {{
              background: #007bff;
              color: white;
              padding: 10px 20px;
              border: none;
              border-radius: 4px;
              cursor: pointer;
              margin-bottom: 20px;
              font-weight: bold;
            }}

            @media print {{
              .btn-print {{ display: none; }}
              body {{ padding: 0; }}
              th {{ background: #eee !important; -webkit-print-color-adjust: exact; }}
            }}
          </style>
        </head>
        <body>
          <button class="btn-print" onclick="window.print()">Print Receiving Sheet</button>

          <div class="header">
            <h2 style="margin:0;">Receiving Sheet: Ticket #{project_id}</h2>
            <p style="margin:5px 0 0 0; color: #666;">Generated on {datetime.now().strftime('%Y-%m-%d %H:%M')}</p>
          </div>

          <table>
            <thead>
              <tr>
                <th class="col-idx">#</th>
                <th class="col-sku">SKU</th>
                <th class="col-qty">Requested Qty</th>
                <th class="col-sent">Sent Qty</th>
                <th class="col-received">Received Qty</th>
                <th class="col-bin">BIN</th>
              </tr>
            </thead>
            <tbody>
              {rows_html}
            </tbody>
          </table>
        </body>
        </html>
        """

        return Response(html, mimetype="text/html")

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@ticket_resources.route(
    "/ticket-add-follow-on/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def ticket_review(user_id, user_role, ticket_id):
    data = request.get_json()
    print("data remarks", data)
    remark_text = data.get("follow_on_remarks")
    new_status = data.get("status")  # e.g., "Reviewed", "Approved", or "Rejected"

    if not remark_text:
        return APIResponse.respond({"message": "Remarks are required for review"}, 400)

    try:
        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        user = User.query.get(user_id)

        # 1. Update the remarks using the helper
        ticket.add_follow_on_remarks(user.email, remark_text)

        # 2. Update status if provided
        if new_status:
            old_status = ticket.status
            ticket.status = new_status
            ticket.add_log(
                f"Status changed: {old_status} → {new_status} (via review)", user.email
            )

        # Activity Log for remark
        ticket.add_log(f"Follow-on remark added: {remark_text[:100]}", user.email)

        ticket.updated_by = user_id
        db.session.commit()

        return APIResponse.respond({"message": "Review added successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/production-tickets", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_production_tickets(user_id, user_role):
    """
    Dashboard Fetch with Full SKU Details:
    Retrieves basic ticket info plus full details for every associated SKU.
    """
    try:
        # 1️⃣ Optimization: Eager-load SKUs and the linked Product Master details
        stmt = (
            db.select(Ticket)
            .options(
                # Load specific Ticket columns
                load_only(
                    Ticket.project_id,
                    Ticket.project_name,
                    Ticket.deadline_date,
                    Ticket.status,
                    Ticket.state,
                    Ticket.created_at,
                    Ticket.remarks,
                ),
                # Deep eager-load: Ticket -> TicketSku -> Product (Product Master)
                selectinload(Ticket.skus).selectinload(TicketSku.sku),
            )
            .filter(Ticket.assigned_department.ilike("production"))
            .filter(Ticket.status != "Completed")
            .order_by(Ticket.created_at.desc())
        )

        tickets = db.session.execute(stmt).scalars().all()

        if not tickets:
            return APIResponse.respond([], 200)

        # 2️⃣ Comprehensive Serialization
        result = []
        for t in tickets:
            result.append(
                {
                    "ticket_id": t.project_id,
                    "project_name": t.project_name,
                    "deadline_date": str(t.deadline_date) if t.deadline_date else None,
                    "revised_deadline": (
                        str(t.revised_deadline) if t.revised_deadline else None
                    ),
                    "status": t.status,
                    "state": t.state,
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                    "remarks": t.remarks,
                    "sku_count": len(t.skus),
                    "skus": [
                        {
                            "id": ts.id,
                            "sku_id": ts.sku_id,
                            "sku_code": ts.sku.sku if ts.sku else "N/A",
                            "product_name": ts.sku.name if ts.sku else "Unknown",
                            "image_url": (
                                safe_image_url(ts.sku.image_url) if ts.sku else None
                            ),
                            "uom": ts.uom
                            or (ts.sku.unit_of_measure if ts.sku else "Nos"),
                            "qty": ts.qty,
                            "completion_qty": ts.completion_qty or 0,
                            "available_stock": ts.sku.available_stock if ts.sku else 0,
                        }
                        for ts in t.skus
                    ],
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        print(f"Error in detailed production fetch: {str(e)}")
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route(
    "/production-ticket-detail/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_production_ticket_detail(user_id, user_role, ticket_id):
    """
    Detailed Fetch for a specific Ticket:
    Retrieves full SKU details, product descriptions, and images.
    """
    try:
        # 1️⃣ Fetch the specific ticket by project_id
        # Optimized to eager-load SKUs and the linked Product Master details in one go
        stmt = (
            db.select(Ticket)
            .options(
                selectinload(Ticket.skus).selectinload(
                    TicketSku.sku
                )  # This links to the Product model
            )
            .filter(Ticket.project_id == ticket_id)
        )

        ticket = db.session.execute(stmt).scalar_one_or_none()

        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # 2️⃣ Detailed Serialization
        # Includes image_url and description from the Product master
        result = {
            "ticket_id": ticket.project_id,
            "project_name": ticket.project_name,
            "deadline_date": (
                str(ticket.deadline_date) if ticket.deadline_date else None
            ),
            "revised_deadline": (
                str(ticket.revised_deadline) if ticket.revised_deadline else None
            ),
            "status": ticket.status,
            "state": ticket.state,
            "created_at": ticket.created_at.isoformat() if ticket.created_at else None,
            "remarks": ticket.remarks,
            "skus": [
                {
                    "id": ts.id,
                    "sku_id": ts.sku_id,
                    "sku_code": ts.sku.sku if ts.sku else "N/A",
                    "product_name": ts.sku.name if ts.sku else "Unknown",
                    "image_url": safe_image_url(ts.sku.image_url) if ts.sku else None,
                    "description": ts.sku.description if ts.sku else None,
                    "uom": ts.uom or (ts.sku.unit_of_measure if ts.sku else "Nos"),
                    "qty": ts.qty,
                    "completion_qty": ts.completion_qty or 0,
                    "available_stock": ts.sku.available_stock if ts.sku else 0,
                }
                for ts in ticket.skus
            ],
        }

        return APIResponse.respond(result, 200)

    except Exception as e:
        print(f"Error fetching ticket details: {str(e)}")
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/overview", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def ticket_overview(user_id, user_role):
    """
    Project-House Overview API.
    Returns all open tickets (Raised / Accepted) — both main and sub —
    with SLA metrics, owner-level summaries, and aggregate stats.
    Supports query-string filters: ticket_type, owner_id, view (main|sub|all).
    """
    try:
        from datetime import datetime as dt

        ist_now = helpers.get_ist_now_datetime()
        # Make ist_now naive (no timezone) for safe comparison with DB values
        if ist_now.tzinfo is not None:
            ist_now = ist_now.replace(tzinfo=None)

        def to_dt(val):
            """Safely convert a value to a naive datetime for math."""
            if val is None:
                return None
            if isinstance(val, dt):
                return val.replace(tzinfo=None) if val.tzinfo else val
            if isinstance(val, str):
                try:
                    return dt.strptime(val, "%Y-%m-%d %H:%M:%S")
                except ValueError:
                    try:
                        return dt.strptime(val, "%Y-%m-%d %H:%M:%S.%f")
                    except ValueError:
                        return None
            return None

        # ---------- query-string filters ----------
        qs_ticket_type = request.args.get("ticket_type")  # e.g. "Bulk"
        qs_owner_id = request.args.get("owner_id", type=int)  # e.g. 5
        qs_view = request.args.get("view", "all")  # main | sub | all

        open_statuses = ["Raised", "Accepted"]

        # ---------- 1. Fetch ALL open tickets in one query ----------
        base_q = (
            db.session.query(Ticket)
            .filter(Ticket.status.in_(open_statuses))
            .order_by(Ticket.created_at.desc())
        )

        if qs_ticket_type:
            base_q = base_q.filter(Ticket.ticket_type == qs_ticket_type)
        if qs_owner_id:
            base_q = base_q.filter(Ticket.owner_id == qs_owner_id)

        all_open_tickets = base_q.all()

        if not all_open_tickets:
            return APIResponse.respond(
                {
                    "tickets": [],
                    "owners": [],
                    "summary": {
                        "total_open_main": 0,
                        "total_open_sub": 0,
                        "total_overdue": 0,
                        "by_type": {},
                        "by_status": {},
                    },
                },
                200,
            )

        # ---------- 2. Split into main vs sub ----------
        main_tickets = [t for t in all_open_tickets if t.parent_id is None]
        sub_tickets = [t for t in all_open_tickets if t.parent_id is not None]

        # Build quick lookup   parent_id -> [sub_ticket, ...]
        subs_by_parent = {}
        for s in sub_tickets:
            subs_by_parent.setdefault(s.parent_id, []).append(s)

        # ---------- 3. Collect user IDs and fetch in bulk ----------
        user_ids = set()
        for t in all_open_tickets:
            user_ids.add(t.owner_id)
            user_ids.add(t.requester_id)

        users = db.session.query(User).filter(User.id.in_(user_ids)).all()
        user_map = {u.id: u for u in users}

        def user_name(uid):
            u = user_map.get(uid)
            if not u:
                return f"User#{uid}"
            return u.name or (u.email.split("@")[0] if u.email else f"User#{uid}")

        # ---------- 4. SLA helper ----------
        def compute_sla(ticket):
            effective_deadline = ticket.revised_deadline or ticket.deadline_date

            created = to_dt(ticket.created_at)
            started = to_dt(ticket.start_date)
            completed = to_dt(ticket.completion_date)

            age_hours = 0.0
            if created:
                age_hours = round((ist_now - created).total_seconds() / 3600, 1)

            acceptance_hours = None
            if started and created:
                acceptance_hours = round((started - created).total_seconds() / 3600, 1)

            resolution_hours = None
            if completed and created:
                resolution_hours = round(
                    (completed - created).total_seconds() / 3600, 1
                )

            is_overdue = False
            days_to_deadline = None
            if effective_deadline:
                today = ist_now.date()
                if hasattr(effective_deadline, "date"):
                    eff_date = effective_deadline.date()
                elif isinstance(effective_deadline, str):
                    try:
                        from datetime import date as date_cls

                        eff_date = dt.strptime(
                            effective_deadline[:10], "%Y-%m-%d"
                        ).date()
                    except (ValueError, TypeError):
                        eff_date = None
                else:
                    eff_date = effective_deadline
                if eff_date:
                    delta = (eff_date - today).days
                    days_to_deadline = delta
                    is_overdue = delta < 0 and ticket.status in open_statuses

            return {
                "age_hours": age_hours,
                "acceptance_hours": acceptance_hours,
                "resolution_hours": resolution_hours,
                "is_overdue": is_overdue,
                "days_to_deadline": days_to_deadline,
                "effective_deadline": (
                    str(effective_deadline) if effective_deadline else None
                ),
            }

        # ---------- 5. Serialize ticket ----------
        def serialize(t, include_subs=False):
            sla = compute_sla(t)
            data = {
                "project_id": t.project_id,
                "project_name": t.project_name,
                "ticket_type": t.ticket_type,
                "channel": t.channel,
                "status": t.status,
                "owner_id": t.owner_id,
                "owner_name": user_name(t.owner_id),
                "requester_id": t.requester_id,
                "requester_name": user_name(t.requester_id),
                "assigned_department": t.assigned_department,
                "parent_id": t.parent_id,
                "created_at": t.created_at,
                "start_date": t.start_date,
                "completion_date": t.completion_date,
                "deadline_date": t.deadline_date,
                "revised_deadline": t.revised_deadline,
                "sla": sla,
            }
            if include_subs:
                children = subs_by_parent.get(t.project_id, [])
                data["sub_ticket_count"] = len(children)
                data["sub_tickets"] = [serialize(c) for c in children]
            return data

        # ---------- 6. Build ticket list based on view ----------
        if qs_view == "main":
            ticket_list = [serialize(t, include_subs=True) for t in main_tickets]
        elif qs_view == "sub":
            ticket_list = [serialize(t) for t in sub_tickets]
        else:
            ticket_list = [serialize(t, include_subs=True) for t in main_tickets]
            # Also include orphan subs whose parent is not in the open list
            main_ids = {t.project_id for t in main_tickets}
            for s in sub_tickets:
                if s.parent_id not in main_ids:
                    ticket_list.append(serialize(s))

        # ---------- 7. Owner summary ----------
        owner_stats = {}
        for t in all_open_tickets:
            oid = t.owner_id
            if oid not in owner_stats:
                owner_stats[oid] = {
                    "user_id": oid,
                    "user_name": user_name(oid),
                    "total_open": 0,
                    "total_overdue": 0,
                    "acceptance_hours_list": [],
                    "resolution_hours_list": [],
                }
            s = owner_stats[oid]
            s["total_open"] += 1
            sla = compute_sla(t)
            if sla["is_overdue"]:
                s["total_overdue"] += 1
            if sla["acceptance_hours"] is not None:
                s["acceptance_hours_list"].append(sla["acceptance_hours"])
            if sla["resolution_hours"] is not None:
                s["resolution_hours_list"].append(sla["resolution_hours"])

        owners_list = []
        for s in owner_stats.values():
            acc = s.pop("acceptance_hours_list")
            res = s.pop("resolution_hours_list")
            s["avg_acceptance_hours"] = round(sum(acc) / len(acc), 1) if acc else None
            s["avg_resolution_hours"] = round(sum(res) / len(res), 1) if res else None
            owners_list.append(s)

        owners_list.sort(key=lambda x: x["total_overdue"], reverse=True)

        # ---------- 8. Aggregate summary ----------
        total_overdue = sum(1 for t in all_open_tickets if compute_sla(t)["is_overdue"])
        by_type = {}
        by_status = {}
        for t in all_open_tickets:
            tt = t.ticket_type if t.ticket_type is not None else "Unknown"
            st = t.status if t.status is not None else "Unknown"
            by_type[tt] = by_type.get(tt, 0) + 1
            by_status[st] = by_status.get(st, 0) + 1

        summary = {
            "total_open_main": len(main_tickets),
            "total_open_sub": len(sub_tickets),
            "total_overdue": total_overdue,
            "by_type": by_type,
            "by_status": by_status,
        }

        return APIResponse.respond(
            {
                "tickets": ticket_list,
                "owners": owners_list,
                "summary": summary,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/cron/deadline-summary", methods=["POST"])
def cron_deadline_summary():
    # 1. Security Check for cron-job.org
    auth_token = request.headers.get("Authorization")
    if auth_token != "Bearer HAIRDRAMA_CRON_SECRET_123":  # Use your secret key
        return {"message": "Unauthorized"}, 403

    today = datetime.now().date()
    tomorrow = today + timedelta(days=1)

    # 2. Fetch all relevant pending tickets
    # We fetch tickets due tomorrow, today, or already passed
    active_tickets = Ticket.query.filter(
        Ticket.status != "Completed",
        Ticket.status != "Cancelled",
        Ticket.deadline_date <= tomorrow,
    ).all()

    # 3. Group tickets by Owner
    owner_buckets = {}

    for t in active_tickets:
        if t.owner_id not in owner_buckets:
            owner_buckets[t.owner_id] = {"overdue": [], "today": [], "tomorrow": []}

        # Categorize
        if t.deadline_date < today:
            owner_buckets[t.owner_id]["overdue"].append(t)
        elif t.deadline_date == today:
            owner_buckets[t.owner_id]["today"].append(t)
        elif t.deadline_date == tomorrow:
            owner_buckets[t.owner_id]["tomorrow"].append(t)

    # 4. Generate and Send Emails
    emails_sent = 0
    for owner_id, buckets in owner_buckets.items():
        owner = User.query.get(owner_id)
        if not owner or not owner.email:
            continue

        # Check if they actually have any tickets in the buckets
        if not any(buckets.values()):
            continue

        # Construct Email Data
        subject = f"📅 Hairdrama Ticket Summary: {today.strftime('%d %b')}"
        html_content = helpers.generate_summary_html(owner.email, buckets)

        # Using your existing async mailer
        # CCing the standard list you used in ticket_creation
        recipients = [
            "utsav@hairdramacompany.com",
            owner.email,
        ]

        send_ticket_email_async(
            subject=subject, recipients=recipients, html=html_content
        )
        emails_sent += 1

    return {"status": "success", "emails_sent": emails_sent}, 200


@ticket_resources.route(
    "/unallocated-production-skus",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_unallocated_production_skus(user_id, user_role):
    """
    Fetch all production SKUs
    which are NOT allocated in Manufacturing Plan.
    """

    try:

        search = request.args.get("search", "").strip()

        # ---------------------------------------------------
        # Query
        # ---------------------------------------------------

        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = getattr(req_user, "location", "Ahmedabad")

        stmt = (
            db.session.query(
                Ticket,
                TicketSku,
                Product,
            )
            # JOIN ticket_skus
            .join(
                TicketSku,
                Ticket.project_id == TicketSku.ticket_id,
            )
            # JOIN products
            .join(
                Product,
                Product.id == TicketSku.sku_id,
            )
            # LEFT JOIN manufacturing links
            .outerjoin(
                ManufacturingTicketLink,
                db.and_(
                    ManufacturingTicketLink.ticket_id == TicketSku.ticket_id,
                    ManufacturingTicketLink.sku_id == TicketSku.sku_id,
                ),
            )
            # FILTERS
            .filter(
                Ticket.assigned_department == "Production",
                Ticket.status.notin_(
                    [
                        "Completed",
                        "Cancelled",
                    ]
                ),
                # IMPORTANT:
                # only not allocated SKUs
                ManufacturingTicketLink.id.is_(None),
            )
        )
        if location:
            stmt = stmt.filter(Ticket.location == location)

        # ---------------------------------------------------
        # Search Filter
        # ---------------------------------------------------

        if search:
            search_term = f"%{search}%"

            stmt = stmt.filter(
                db.or_(
                    Product.sku.ilike(search_term),
                    Product.name.ilike(search_term),
                    Ticket.project_name.ilike(search_term),
                )
            )

        # ---------------------------------------------------
        # Order By Latest
        # ---------------------------------------------------

        stmt = stmt.order_by(Ticket.created_at.desc())

        rows = stmt.all()

        # ---------------------------------------------------
        # Response
        # ---------------------------------------------------

        result = []

        for ticket, ticket_sku, product in rows:

            result.append(
                {
                    "ticket_id": ticket.project_id,
                    "project_name": ticket.project_name,
                    "status": ticket.status,
                    "state": ticket.state,
                    "deadline_date": (
                        str(ticket.deadline_date) if ticket.deadline_date else None
                    ),
                    "revised_deadline": (
                        str(ticket.revised_deadline)
                        if ticket.revised_deadline
                        else None
                    ),
                    "created_at": (
                        ticket.created_at.isoformat() if ticket.created_at else None
                    ),
                    # SKU DETAILS
                    "ticket_sku_id": ticket_sku.id,
                    "sku_id": ticket_sku.sku_id,
                    "sku_code": (product.sku if product else "N/A"),
                    "product_name": (product.name if product else "Unknown"),
                    "image_url": (
                        safe_image_url(product.image_url) if product else None
                    ),
                    "description": (product.description if product else None),
                    "uom": (
                        ticket_sku.uom
                        or (product.unit_of_measure if product else "Nos")
                    ),
                    "qty": ticket_sku.qty,
                    "completion_qty": (ticket_sku.completion_qty or 0),
                    "available_stock": (product.available_stock if product else 0),
                    "min_batch_qty": (
                        product.min_batch_qty
                        if product and product.min_batch_qty
                        else 1
                    ),
                }
            )

        return APIResponse.respond(
            {
                "count": len(result),
                "data": result,
            },
            200,
        )

    except Exception as e:
        print(f"Error fetching unallocated production SKUs: {str(e)}")
        return HDCoError.server_error(
            rollback_db=False,
            error=e,
        )


@ticket_resources.route(
    "/pending-dispatch",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def pending_dispatch_dashboard(user_id, user_role):

    try:

        # ✅ Marketing Ticket Types
        marketing_types = [
            "NPD",
            "PMN",
            "Gate-Pass(GP Returnable)",
            "Customization",
            "Order",
        ]

        # ✅ Customer Query Types
        customer_query_types = [
            "PMN-Customer-Query",
            "Customization-Customer-Query",
            "Gate-Pass-Customer-Query",
            "Order-Customer-Query",
            "NPD-Customer-Query",
        ]

        valid_ticket_types = marketing_types + customer_query_types

        # ✅ Show completed tickets
        # from 26-May-2025 onwards
        start_date = datetime.strptime(
            "2026-05-26",
            "%Y-%m-%d",
        )

        print("========== DEBUG START ==========")

        all_completed = (
            db.session.query(Ticket).filter(Ticket.status.ilike("Completed")).all()
        )

        print(
            "Completed Tickets Count:",
            len(all_completed),
        )

        for t in all_completed:
            print(
                {
                    "project_id": t.project_id,
                    "status": t.status,
                    "ticket_type": t.ticket_type,
                    "is_dispatched": t.is_dispatched,
                    "completion_date": t.completion_date,
                }
            )

        print("========== DEBUG END ==========")

        # ✅ Main Query
        query = (
            db.select(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(
                Ticket.parent_id == None,
                Ticket.status.ilike("Completed"),
                Ticket.ticket_type.in_(valid_ticket_types),
                or_(
                    Ticket.is_dispatched == False,
                    Ticket.is_dispatched.is_(None),
                ),
                Ticket.completion_date != None,
                Ticket.completion_date >= start_date,
            )
            .order_by(Ticket.completion_date.desc())
        )

        tickets = db.session.execute(query).scalars().all()

        response = []

        for t in tickets:

            response.append(
                {
                    "project_id": t.project_id,
                    "project_name": t.project_name,
                    "ticket_type": t.ticket_type,
                    "status": t.status,
                    "state": t.state,
                    "owner_id": t.owner_id,
                    "requester_id": t.requester_id,
                    "created_at": (
                        t.created_at.strftime("%Y-%m-%d %H:%M:%S")
                        if t.created_at
                        else None
                    ),
                    "completion_date": (
                        t.completion_date.strftime("%Y-%m-%d %H:%M:%S")
                        if t.completion_date
                        else None
                    ),
                    "deadline_date": (
                        t.deadline_date.strftime("%Y-%m-%d")
                        if t.deadline_date
                        else None
                    ),
                    "customer_name": t.customer_name,
                    "customer_phone": t.customer_phone,
                    "customer_address": (t.customer_address),
                    "customer_pincode": (t.customer_pincode),
                    "channel": t.channel,
                    "currency": t.currency,
                    "remarks": t.remarks,
                    "status_remarks": (t.status_remarks),
                    "is_dispatched": (t.is_dispatched),
                    "is_dispatched_at": (
                        t.is_dispatched_at.strftime("%Y-%m-%d %H:%M:%S")
                        if t.is_dispatched_at
                        else None
                    ),
                    "is_dispatched_by": (t.is_dispatched_by),
                    "skus": [
                        {
                            "sku_id": s.sku_id,
                            "sku_name": (s.sku.sku if s.sku else None),
                            "qty": s.qty,
                            "uom": s.uom,
                            "sent_qty": (s.sent_qty or 0),
                            "completion_qty": (s.completion_qty or 0),
                            "bin": (s.sku.bin if s.sku else None),
                        }
                        for s in t.skus
                    ],
                }
            )

        return APIResponse.respond(
            response,
            200,
        )

    except Exception as e:

        return HDCoError.server_error(
            rollback_db=False,
            error=e,
        )


@ticket_resources.route(
    "/<int:project_id>/mark-dispatched",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def mark_ticket_dispatched(
    user_id,
    user_role,
    project_id,
):

    try:

        ticket = db.session.get(
            Ticket,
            project_id,
        )

        if not ticket:
            return APIResponse.respond(
                {"message": "Ticket not found"},
                404,
            )

        # ✅ Already dispatched
        if ticket.is_dispatched:
            return APIResponse.respond(
                {"message": "Ticket already dispatched"},
                400,
            )

        # ✅ Update Dispatch Status
        ticket.is_dispatched = True

        ticket.is_dispatched_at = helpers.get_ist_now()

        ticket.is_dispatched_by = user_id

        # ✅ Audit
        ticket.updated_by = user_id

        ticket.updated_at = helpers.get_ist_now()

        # ✅ Activity Log
        ticket.add_log(
            message="Ticket marked as dispatched",
            user_email=None,
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Ticket marked as dispatched successfully",
                "data": {
                    "project_id": ticket.project_id,
                    "is_dispatched": ticket.is_dispatched,
                    "is_dispatched_at": (
                        ticket.is_dispatched_at.strftime("%Y-%m-%d %H:%M:%S")
                        if ticket.is_dispatched_at
                        else None
                    ),
                    "is_dispatched_by": (ticket.is_dispatched_by),
                },
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(
            rollback_db=False,
            error=e,
        )


@ticket_resources.route("/my-overdue-tickets", methods=["GET"], strict_slashes=False)
@check_jwt
def get_my_overdue_tickets(user_id, user_role):
    """
    Returns a list of tickets owned by the current user that are past their deadline
    and not completed, cancelled, or closed.
    """
    try:
        from datetime import date

        today = date.today()

        # Check deadline_date and revised_deadline
        query = db.session.query(
            Ticket.project_id,
            Ticket.project_name,
            Ticket.deadline_date,
            Ticket.revised_deadline,
            Ticket.status,
            Ticket.ticket_type,
        ).filter(
            Ticket.requester_id == user_id,
            Ticket.status.notin_(
                ["Completed", "Cancelled", "Closed", "completed", "cancelled", "closed"]
            ),
            or_(
                Ticket.revised_deadline < today,
                db.and_(Ticket.revised_deadline == None, Ticket.deadline_date < today),
            ),
        )

        overdue_tickets = query.all()

        results = []
        for t in overdue_tickets:
            results.append(
                {
                    "project_id": t.project_id,
                    "project_name": t.project_name,
                    "deadline_date": str(t.deadline_date) if t.deadline_date else None,
                    "revised_deadline": (
                        str(t.revised_deadline) if t.revised_deadline else None
                    ),
                    "status": t.status,
                    "ticket_type": t.ticket_type,
                }
            )
        return APIResponse.respond(
            {"is_bypassed": user_role == 7, "overdue_tickets": results}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@ticket_resources.route("/export-vinculum-adj/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def export_vinculum_adj(user_id, user_role, ticket_id):
    try:
        from core.models.product.BOMMaterial import BOMMaterial

        ticket = Ticket.query.get(ticket_id)
        if not ticket:
            return APIResponse.respond({"message": "Ticket not found"}, 404)

        # Group quantities by SKU so duplicates are summed
        component_aggregates = {}
        for ticket_sku in ticket.skus:
            prod = ticket_sku.sku
            if not prod:
                continue

            from core.models.product.category.category import productCategory

            cat = None
            if prod.category:
                cat = productCategory.query.get(prod.category)

            is_sets = cat and cat.code and cat.code.lower() == "sets"

            if prod.is_bundle or is_sets:
                boms = BOMMaterial.query.filter_by(parent_id=prod.id).all()
                for bom in boms:
                    comp = bom.component
                    # Only add if the component is Finished Goods
                    if comp and getattr(comp, "type", None):
                        comp_type_val = getattr(
                            comp.type, "value", str(comp.type)
                        ).lower()
                        if comp_type_val == "finished goods":
                            sku_str = comp.sku if comp else ""
                            qty = bom.qty_per_unit * ticket_sku.qty

                            if sku_str in component_aggregates:
                                component_aggregates[sku_str]["Qty"] += qty
                            else:
                                component_aggregates[sku_str] = {
                                    "SKU": sku_str,
                                    "Adjusted Bin": comp.bin if comp else "",
                                    "Qty": qty,
                                }
            else:
                # If it's a regular product (not bundle/sets), add it if it is a Finished Good
                if getattr(prod, "type", None):
                    prod_type_val = getattr(prod.type, "value", str(prod.type)).lower()
                    if prod_type_val == "finished goods":
                        sku_str = prod.sku
                        qty = ticket_sku.qty
                        if sku_str in component_aggregates:
                            component_aggregates[sku_str]["Qty"] += qty
                        else:
                            component_aggregates[sku_str] = {
                                "SKU": sku_str,
                                "Adjusted Bin": prod.bin if prod.bin else "",
                                "Qty": qty,
                            }

        rows = list(component_aggregates.values())

        wb = Workbook()
        ws = wb.active
        ws.title = "Vinculum Adj"

        headers = [
            "Stock adj Mode",
            "SKU",
            "Adjusted Bin",
            "ID",
            "Qty",
            "Reason",
            "Remarks",
            "IMEI No",
            "Lottable01",
            "Lottable02",
            "Lottable03",
            "Lottable04",
            "Lottable05",
            "Lottable06",
            "Lot",
            "LocCode",
        ]
        ws.append(headers)

        for row in rows:
            ws.append(
                [
                    "Inventory Reduce",
                    row.get("SKU"),
                    row.get("Adjusted Bin"),
                    "",
                    row.get("Qty"),
                    "misc",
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
                ]
            )

        output = BytesIO()
        wb.save(output)
        output.seek(0)

        filename = f"Vinculum_Adj_Ticket_{ticket_id}.xlsx"

        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ─────────────────────────────────────────────────────────────────────────────
#  CRON: Daily Completion Progress Summary Email
# ─────────────────────────────────────────────────────────────────────────────

@ticket_resources.route("/cron/completion-progress-summary", methods=["POST"], strict_slashes=False)
@api_key_required
def cron_completion_progress_summary():
    """
    Cron endpoint — sends a daily email showing cumulative SKU completion progress
    for all active tickets that have at least one SKU with completion_history,
    and sends a screenshot summary to WhatsApp group via OpenWA.

    Each SKU row shows:
      • Assigned qty (target)
      • Cumulative completion qty so far
      • Per-day breakdown from completion_history (date → delta added)

    Secured with @api_key_required (X-API-KEY header).
    """
    try:
        req_json = request.get_json(silent=True) or {}
        target_date_str = (
            request.args.get("date")
            or req_json.get("date")
            or helpers.get_today_date()
        )

        # Fetch active Bulk-Ond tickets only (not Completed / Cancelled)
        active_tickets = (
            db.session.query(Ticket)
            .filter(
                Ticket.ticket_type == "Bulk-Ond",
                Ticket.status.notin_(["Completed", "Cancelled"]),
            )
            .all()
        )

        tickets_with_progress = []

        for ticket in active_tickets:
            sku_rows = ticket.skus  # via backref on TicketSku

            sku_progress = []
            for ts in sku_rows:
                # Only send SKUs which have completion quantity added (> 0)
                actual_comp = ts.completion_qty or 0
                if actual_comp <= 0:
                    continue

                history = ts.completion_history or []
                if not isinstance(history, list):
                    history = []

                # Build per-day delta map: date_str → total delta added that day
                daily_map = {}
                for entry in history:
                    raw_ts = entry.get("updated_at")
                    delta = entry.get("delta", 0)
                    if raw_ts:
                        # Parse to date string (IST) – handle both str and datetime
                        if isinstance(raw_ts, str):
                            day_str = raw_ts[:10]  # "YYYY-MM-DD"
                        else:
                            day_str = raw_ts.strftime("%Y-%m-%d")
                    else:
                        day_str = "Unknown"

                    daily_map[day_str] = daily_map.get(day_str, 0) + delta

                # Reconcile if ts.completion_qty is greater than sum of deltas
                history_sum = sum(daily_map.values())
                if actual_comp > history_sum:
                    unaccounted = actual_comp - history_sum
                    if ts.completion_qty_added_at:
                        c_date = (
                            ts.completion_qty_added_at.strftime("%Y-%m-%d")
                            if hasattr(ts.completion_qty_added_at, "strftime")
                            else str(ts.completion_qty_added_at)[:10]
                        )
                    else:
                        c_date = helpers.get_today_date()
                    daily_map[c_date] = daily_map.get(c_date, 0) + unaccounted

                product = db.session.get(Product, ts.sku_id)
                sku_code = product.sku if product else f"SKU#{ts.sku_id}"

                today_iso = target_date_str
                today_delta = daily_map.get(today_iso, 0)

                # Filter: ONLY send SKUs that had completion quantity added on target date (> 0)
                # If no completion quantity was added (0 today), do NOT include this SKU
                if today_delta <= 0:
                    continue

                sku_progress.append(
                    {
                        "sku": sku_code,
                        "assigned_qty": ts.qty or 0,
                        "completion_qty": actual_comp,
                        "daily_breakdown": daily_map,  # {date: delta}
                    }
                )

            if not sku_progress:
                continue

            # Build owner + requester info
            owner     = db.session.get(User, ticket.owner_id)     if ticket.owner_id     else None
            requester = db.session.get(User, ticket.requester_id) if ticket.requester_id else None

            # Effective deadline: revised_deadline takes priority over deadline_date
            effective_deadline = ticket.revised_deadline or ticket.deadline_date
            deadline_str = (
                effective_deadline.strftime("%Y-%m-%d")
                if hasattr(effective_deadline, "strftime")
                else (str(effective_deadline)[:10] if effective_deadline else None)
            )

            tickets_with_progress.append(
                {
                    "ticket_id": ticket.project_id,
                    "ticket_name": ticket.project_name,
                    "ticket_type": ticket.ticket_type,
                    "status": ticket.status,
                    "assigned_department": ticket.assigned_department,
                    "deadline_date": deadline_str,
                    "owner_email": owner.email if owner else None,
                    "requester_email": requester.email if requester else None,
                    "skus": sku_progress,
                }
            )

        if not tickets_with_progress:
            return {"message": f"No active tickets with completion progress added on {target_date_str}. Skipping email and WhatsApp."}, 200

        # Send the summary email
        recipients = [
            "utsav@hairdramacompany.com",
            "nagji@hairdramacompany.com",
            "tulsiram.prajapat@hairdramacompany.com",
            "vivek.pawar@hairdramacompany.com",
            "priyanka@hairdramacompany.com",
        ]

        # Collect every unique requester email across all tickets → CC
        requester_emails = list({
            t["requester_email"]
            for t in tickets_with_progress
            if t.get("requester_email")
        })
        cc_recipients = list({ *requester_emails,})

        helpers.send_ticket_completion_summary_email(
            recipients=recipients,
            cc_recipients=cc_recipients,
            tickets_data=tickets_with_progress,
            report_date=target_date_str,
        )

        # ── OpenWA: Send email screenshot to WhatsApp group ──
        _app = current_app._get_current_object()
        _url_root = request.url_root

        def _send_openwa_screenshot_bg():
            with _app.app_context():
                try:
                    screenshot_info = helpers.save_ticket_completion_summary_screenshot(
                        tickets_data=tickets_with_progress,
                        url_root=_url_root,
                        report_date=target_date_str,
                    )
                    image_url = (
                        screenshot_info.get("public_url")
                        if isinstance(screenshot_info, dict)
                        else None
                    )
                    if image_url:
                        caption = (
                            "@all Here is the Daily SKU Completion Progress Summary Report.\n\n"
                            "Thank you,\n"
                            "The Hair Drama Company"
                        )
                        send_image_to_whatsapp(
                            image_url=image_url,
                            caption=caption,
                            targets=["120363428680333033@g.us"],
                        )
                    else:
                        print(f"[OpenWA] Screenshot generated no image_url: {screenshot_info}")
                except Exception as img_err:
                    print(f"[OpenWA] Error sending completion progress report WhatsApp: {img_err}")
                    logging.error(f"Error sending completion progress report WhatsApp: {img_err}")

        threading.Thread(target=_send_openwa_screenshot_bg, daemon=False).start()

        return {
            "message": "Completion progress summary email and WhatsApp triggered.",
            "tickets_included": len(tickets_with_progress),
        }, 200

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ─────────────────────────────────────────────────────────────────────────────
#  1-CLICK WHATSAPP SNAPSHOT: Send Planning Matrix Snapshot from UI
# ─────────────────────────────────────────────────────────────────────────────

@ticket_resources.route("/whatsapp/send-matrix-snapshot", methods=["POST"], strict_slashes=False)
@check_jwt
def send_matrix_snapshot_whatsapp(user_id, user_role):
    """
    Receives high-resolution base64 JPEG image(s) captured directly from the
    Warehouse SKU Planning Matrix modal in the frontend, saves them temporarily,
    and dispatches directly to the WhatsApp group via OpenWA.
    Supports single 'image_base64' or multiple 'images': [{'image_base64': ..., 'caption': ...}].
    """
    try:
        import base64
        import uuid
        import io
        import time
        from PIL import Image
        from core.libs.openwa import send_image_to_whatsapp

        data = request.get_json() or {}
        targets = data.get("targets") or ["120363428680333033@g.us"]

        # Normalize incoming payload into a list of items to send
        items_to_send = []
        raw_images = data.get("images")
        if isinstance(raw_images, list) and len(raw_images) > 0:
            for item in raw_images:
                if isinstance(item, dict) and item.get("image_base64"):
                    items_to_send.append({
                        "b64": item["image_base64"],
                        "caption": item.get("caption") or "",
                    })
        else:
            if data.get("summary_image_base64"):
                items_to_send.append({
                    "b64": data["summary_image_base64"],
                    "caption": data.get("summary_caption") or (
                        f"@all 📊 *Warehouse SKU Planning Matrix — Executive Summary* - {helpers.get_ist_now_datetime().strftime('%d %b %Y %I:%M %p')}\n\n"
                        "Thank you,\nThe Hair Drama Company"
                    ),
                })
            if data.get("image_base64"):
                items_to_send.append({
                    "b64": data["image_base64"],
                    "caption": data.get("caption") or (
                        f"@all 📊 *Warehouse SKU Planning Matrix Snapshot* - {helpers.get_ist_now_datetime().strftime('%d %b %Y %I:%M %p')}\n\n"
                        "Thank you,\nThe Hair Drama Company"
                    ),
                })

        if not items_to_send:
            return APIResponse.respond({"message": "image_base64 or images list is required."}, 400)

        upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "..", "upload")
        os.makedirs(upload_dir, exist_ok=True)

        _url_root = request.url_root
        base_url = (
            os.getenv("SERVER_PUBLIC_URL")
            or os.getenv("RENDER_EXTERNAL_URL")
            or (_url_root or "").rstrip("/")
        )
        if "ngrok" in base_url:
            pass
        elif not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
            base_url = "https://ahoy-magnify-caddy.ngrok-free.dev"
        elif base_url.startswith("http://"):
            base_url = "https://" + base_url[len("http://"):]

        sent_count = 0
        all_urls = []

        for idx, item in enumerate(items_to_send):
            b64_str = item["b64"]
            if "," in b64_str:
                b64_str = b64_str.split(",", 1)[1]

            raw_bytes = base64.b64decode(b64_str)
            token = uuid.uuid4().hex
            jpeg_filename = f"matrix_snapshot_{token}.jpeg"
            jpeg_path = os.path.abspath(os.path.join(upload_dir, jpeg_filename))

            with Image.open(io.BytesIO(raw_bytes)) as img:
                rgb_img = img.convert("RGB")
                rgb_img.save(jpeg_path, "JPEG", quality=95, optimize=True, subsampling=0)

            public_url = f"{base_url}/upload/{jpeg_filename}"
            all_urls.append(public_url)
            helpers.delete_file_later(jpeg_path, delay=300)

            if idx > 0:
                time.sleep(1.5)

            openwa_sent = send_image_to_whatsapp(
                image_url=public_url,
                caption=item["caption"],
                targets=targets,
            )
            if openwa_sent:
                sent_count += 1

        return APIResponse.respond(
            {
                "success": True,
                "message": f"Successfully sent {sent_count} of {len(items_to_send)} snapshot image(s) to WhatsApp!",
                "images_sent": sent_count,
                "image_urls": all_urls,
                "openwa_success": sent_count > 0,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ─────────────────────────────────────────────────────────────────────────────
#  CRON: Automated Daily Planning Matrix Snapshot to WhatsApp (No Email)
# ─────────────────────────────────────────────────────────────────────────────

@ticket_resources.route("/cron/planning-matrix-whatsapp", methods=["POST"], strict_slashes=False)
@api_key_or_jwt_required
def cron_planning_matrix_whatsapp():
    """
    Cron endpoint — builds the Warehouse SKU Planning Matrix data and sends
    a high-resolution snapshot directly to WhatsApp group via OpenWA without email.
    """
    try:
        from core.libs.openwa import send_image_to_whatsapp

        # Fetch active Bulk-Ond tickets
        active_tickets = (
            db.session.query(Ticket)
            .filter(
                Ticket.ticket_type == "Bulk-Ond",
                Ticket.status.in_(["Accepted", "Raised"]),
            )
            .all()
        )

        if not active_tickets:
            return {"message": "No active Bulk-Ond tickets found."}, 200

        # Build pivot: sku_id -> deadline -> {qty, completion_qty, ticket_ids}
        pivot = {}
        deadline_set = set()
        sku_completion = {}

        for ticket in active_tickets:
            eff_deadline = (
                ticket.revised_deadline.strftime("%Y-%m-%d")
                if ticket.revised_deadline
                else (
                    ticket.deadline_date.strftime("%Y-%m-%d")
                    if ticket.deadline_date
                    else "No Deadline"
                )
            )
            deadline_set.add(eff_deadline)

            for sku in ticket.skus:
                if sku.sku_id not in pivot:
                    pivot[sku.sku_id] = {}
                if eff_deadline not in pivot[sku.sku_id]:
                    pivot[sku.sku_id][eff_deadline] = {
                        "qty": 0,
                        "completion_qty": 0,
                        "ticket_ids": [],
                    }
                pivot[sku.sku_id][eff_deadline]["qty"] += sku.qty or 0
                pivot[sku.sku_id][eff_deadline]["completion_qty"] += sku.completion_qty or 0
                if ticket.project_id not in pivot[sku.sku_id][eff_deadline]["ticket_ids"]:
                    pivot[sku.sku_id][eff_deadline]["ticket_ids"].append(ticket.project_id)

                if sku.sku_id not in sku_completion:
                    sku_completion[sku.sku_id] = {"planned": 0, "completed": 0}
                sku_completion[sku.sku_id]["planned"] += sku.qty or 0
                sku_completion[sku.sku_id]["completed"] += sku.completion_qty or 0

        # Sort deadlines chronologically
        sorted_deadlines = sorted(
            list(deadline_set),
            key=lambda d: ("9999-99-99" if d == "No Deadline" else d),
        )

        # Build rows
        sku_rows = []
        for sku_id, dates_map in pivot.items():
            prod = db.session.get(Product, sku_id)
            sku_code = prod.sku if prod else f"SKU#{sku_id}"
            prod_name = prod.name if prod else ""
            uom = prod.unit_of_measure if (prod and hasattr(prod, "unit_of_measure")) else "PCS"

            planned_total = sku_completion[sku_id]["planned"]
            completed_total = sku_completion[sku_id]["completed"]
            pct = min(100, int((completed_total / planned_total) * 100)) if planned_total else 0

            sku_rows.append(
                {
                    "sku_id": sku_id,
                    "sku_code": sku_code,
                    "product_name": prod_name,
                    "uom": uom,
                    "planned_total": planned_total,
                    "completed_total": completed_total,
                    "pct": pct,
                    "dates": dates_map,
                }
            )

        # Sort Pareto by planned_total DESC
        sku_rows.sort(key=lambda x: x["planned_total"], reverse=True)

        from datetime import datetime as _dt, timedelta as _td, timezone as _tz
        IST = _tz(_td(hours=5, minutes=30))
        today_date = _dt.now(IST).date()
        today_str = today_date.strftime("%Y-%m-%d")

        grand_total = sum(s["planned_total"] for s in sku_rows)
        grand_completed = sum(s["completed_total"] for s in sku_rows)

        overdue_qty = sum(
            dates_map.get(d, {}).get("qty", 0)
            for dates_map in pivot.values()
            for d in dates_map
            if d != "No Deadline" and _dt.strptime(d, "%Y-%m-%d").date() < today_date
        )
        today_qty = sum(
            dates_map.get(today_str, {}).get("qty", 0)
            for dates_map in pivot.values()
        )
        upcoming_qty = sum(
            dates_map.get(d, {}).get("qty", 0)
            for dates_map in pivot.values()
            for d in dates_map
            if d != "No Deadline" and _dt.strptime(d, "%Y-%m-%d").date() > today_date
        )

        matrix_data = {
            "grand_total": grand_total,
            "grand_completed": grand_completed,
            "overdue_qty": overdue_qty,
            "today_qty": today_qty,
            "upcoming_qty": upcoming_qty,
            "sku_count": len(sku_rows),
            "ticket_count": len(active_tickets),
            "deadlines": sorted_deadlines,
            "sku_rows": sku_rows,
        }

        _app = current_app._get_current_object()
        _url_root = request.url_root

        def _send_matrix_cron_bg():
            with _app.app_context():
                try:
                    import time
                    today_disp = today_date.strftime("%d %b %Y")
                    grand_pct = min(100, int((grand_completed / grand_total) * 100)) if grand_total else 0

                    # Extract Top Urgent Action SKUs (Overdue + Due Today) to show directly in WhatsApp text
                    urgent_skus = []
                    for r in sku_rows:
                        s_code = r.get("sku_code", "")
                        s_overdue = 0
                        s_today = 0
                        for d_str, cell in r.get("dates", {}).items():
                            q = cell.get("qty", 0)
                            if q <= 0:
                                continue
                            if d_str == today_str:
                                s_today += q
                            elif d_str != "No Deadline":
                                try:
                                    if _dt.strptime(d_str[:10], "%Y-%m-%d").date() < today_date:
                                        s_overdue += q
                                except Exception:
                                    pass
                        if s_overdue > 0 or s_today > 0:
                            urgent_skus.append({
                                "code": s_code,
                                "overdue": s_overdue,
                                "today": s_today,
                                "total": s_overdue + s_today,
                            })

                    urgent_skus.sort(key=lambda x: x["total"], reverse=True)
                    urgent_bullets = []
                    for u in urgent_skus[:6]:
                        parts = []
                        if u["overdue"] > 0:
                            parts.append(f"⚡ {u['overdue']:,} overdue")
                        if u["today"] > 0:
                            parts.append(f"⏰ {u['today']:,} today")
                        urgent_bullets.append(f"• *{u['code']}*: {', '.join(parts)}")

                    urgent_block = ""
                    if urgent_bullets:
                        urgent_block = "\n\n🚨 *Top Urgent Action Items (Overdue & Today):*\n" + "\n".join(urgent_bullets)

                    # 1. Executive Summary image (Compact Header + Dates + Total Demand Row only)
                    summary_info = helpers.save_planning_matrix_screenshot(
                        matrix_data=matrix_data,
                        url_root=_url_root,
                        summary_only=True,
                    )
                    summary_url = (
                        summary_info.get("public_url")
                        if isinstance(summary_info, dict)
                        else None
                    )
                    if summary_url:
                        caption_summary = (
                            f"@all 📊 *Warehouse SKU Planning Matrix — Executive Summary* ({today_disp})\n\n"
                            f"📦 Total Demand: {grand_total:,} pcs ({len(sku_rows)} SKUs · {len(active_tickets)} tickets)\n"
                            f"⚡ Overdue: {overdue_qty:,} pcs\n"
                            f"⏰ Today: {today_qty:,} pcs\n"
                            f"📅 Upcoming: {upcoming_qty:,} pcs\n"
                            f"✅ Completed: {grand_completed:,} pcs ({grand_pct}%)"
                            f"{urgent_block}\n\n"
                            "Thank you,\nThe Hair Drama Company"
                        )
                        send_image_to_whatsapp(
                            image_url=summary_url,
                            caption=caption_summary,
                            targets=["120363428680333033@g.us"],
                        )
                        print(f"[OpenWA] Sent Planning Matrix Executive Summary: {summary_url}")
                    else:
                        print(f"[OpenWA] Planning matrix summary screenshot returned no image_url: {summary_info}")

                    # Delay to ensure OpenWA sends messages in clean sequence
                    time.sleep(1.5)

                    # 2. Detailed Breakdown: Chunk into 2 parts if > 22 SKUs to prevent WhatsApp compression blur
                    if len(sku_rows) <= 22:
                        full_info = helpers.save_planning_matrix_screenshot(
                            matrix_data=matrix_data,
                            url_root=_url_root,
                            summary_only=False,
                        )
                        full_url = (
                            full_info.get("public_url")
                            if isinstance(full_info, dict)
                            else None
                        )
                        if full_url:
                            caption_full = (
                                f"@all 📋 *Warehouse SKU Planning Matrix — Full SKU Breakdown* ({today_disp})\n\n"
                                f"Showing all {len(sku_rows)} SKUs across {len(active_tickets)} tickets.\n"
                                f"📦 Total Demand: {grand_total:,} pcs | Completed: {grand_completed:,} pcs ({grand_pct}%)\n\n"
                                "Thank you,\nThe Hair Drama Company"
                            )
                            send_image_to_whatsapp(
                                image_url=full_url,
                                caption=caption_full,
                                targets=["120363428680333033@g.us"],
                            )
                            print(f"[OpenWA] Sent Planning Matrix Full Breakdown: {full_url}")
                    else:
                        # Part 1 (Top Priority SKUs 1 to 22)
                        part1_info = helpers.save_planning_matrix_screenshot(
                            matrix_data=matrix_data,
                            url_root=_url_root,
                            summary_only=False,
                            sku_slice=(0, 22),
                            part_label="SKU BREAKDOWN · PART 1 OF 2 (SKUs 1–22)",
                        )
                        part1_url = part1_info.get("public_url") if isinstance(part1_info, dict) else None
                        if part1_url:
                            caption_p1 = (
                                f"@all 📋 *Warehouse SKU Planning Matrix — Detailed Breakdown (Part 1 of 2: SKUs 1–22)* ({today_disp})\n\n"
                                f"Showing Top Priority SKUs 1 to 22 of {len(sku_rows)} total SKUs.\n\n"
                                "Thank you,\nThe Hair Drama Company"
                            )
                            send_image_to_whatsapp(
                                image_url=part1_url,
                                caption=caption_p1,
                                targets=["120363428680333033@g.us"],
                            )
                            print(f"[OpenWA] Sent Planning Matrix Part 1: {part1_url}")

                        time.sleep(1.5)

                        # Part 2 (Remaining SKUs 23 to end)
                        part2_info = helpers.save_planning_matrix_screenshot(
                            matrix_data=matrix_data,
                            url_root=_url_root,
                            summary_only=False,
                            sku_slice=(22, None),
                            part_label=f"SKU BREAKDOWN · PART 2 OF 2 (SKUs 23–{len(sku_rows)})",
                        )
                        part2_url = part2_info.get("public_url") if isinstance(part2_info, dict) else None
                        if part2_url:
                            caption_p2 = (
                                f"@all 📋 *Warehouse SKU Planning Matrix — Detailed Breakdown (Part 2 of 2: SKUs 23–{len(sku_rows)})* ({today_disp})\n\n"
                                f"Showing Remaining SKUs 23 to {len(sku_rows)}.\n\n"
                                "Thank you,\nThe Hair Drama Company"
                            )
                            send_image_to_whatsapp(
                                image_url=part2_url,
                                caption=caption_p2,
                                targets=["120363428680333033@g.us"],
                            )
                            print(f"[OpenWA] Sent Planning Matrix Part 2: {part2_url}")

                except Exception as img_err:
                    print(f"[OpenWA] Error sending Planning Matrix WhatsApp: {img_err}")
                    logging.error(f"Error sending Planning Matrix WhatsApp: {img_err}")

        threading.Thread(target=_send_matrix_cron_bg, daemon=False).start()

        return {
            "message": "Planning matrix WhatsApp snapshot triggered successfully.",
            "skus_included": len(sku_rows),
            "tickets_included": len(active_tickets),
        }, 200

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
