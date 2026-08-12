from core import db
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.pendency import OrderSku
from core.models.product.product import Product
from core.models.user.user import User
from sqlalchemy import func, or_, case, and_
from datetime import date


deadline_dashboard_bp = Blueprint("deadline_dashboard_bp", __name__)


def _serialize_pendency_group(sku, today):
    actionable = sku.actionable_date
    actionable_date = actionable.date() if hasattr(actionable, "date") else actionable
    days_overdue = (
        (today - actionable_date).days
        if actionable_date and actionable_date < today
        else 0
    )

    return {
        "item_type": "pendency",
        "extern_order_no": sku.extern_order_no,
        "customer_name": sku.customer_name,
        "order_date": sku.order_date.isoformat() if sku.order_date else None,
        "order_status": sku.order_status,
        "priority_flag": sku.priority_flag,
        "actionable_date": actionable.isoformat() if actionable else None,
        "actionable_date_updated_at": (
            sku.actionable_date_updated_at.isoformat()
            if sku.actionable_date_updated_at
            else None
        ),
        "remarks": sku.remarks,
        "remarks_updated_at": (
            sku.remarks_updated_at.isoformat() if sku.remarks_updated_at else None
        ),
        "transporter": getattr(sku, "transporter", None),
        "days_overdue": days_overdue,
        "skus": [],
    }


# ─── Helper: serialize a ticket row ─────────────────────────────────────────
def _serialize_ticket(ticket, owner_name, requester_name, skus_list, today):
    effective = ticket.revised_deadline or ticket.deadline_date
    days_overdue = (today - effective).days if effective and effective < today else 0

    return {
        "item_type": "ticket",
        "project_id": ticket.project_id,
        "project_name": ticket.project_name,
        "ticket_type": ticket.ticket_type,
        "status": ticket.status,
        "deadline_date": (
            ticket.deadline_date.isoformat() if ticket.deadline_date else None
        ),
        "revised_deadline": (
            ticket.revised_deadline.isoformat() if ticket.revised_deadline else None
        ),
        "effective_deadline": effective.isoformat() if effective else None,
        "owner_name": owner_name,
        "requester_name": requester_name,
        "remarks": ticket.remarks,
        "follow_on_remarks": ticket.follow_on_remarks,
        "customer_name": ticket.customer_name,
        "customer_phone": ticket.customer_phone,
        "created_at": ticket.created_at.isoformat() if ticket.created_at else None,
        "days_overdue": days_overdue,
        "skus": skus_list,
    }


# ═══════════════════════════════════════════════════════════════════════════════
#  GET  /deadline-dashboard
# ═══════════════════════════════════════════════════════════════════════════════
@deadline_dashboard_bp.route(
    "/deadline-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_deadline_dashboard(user_id, user_role):
    """
    Combined dashboard pulling from both OrderSku (pendency) and Ticket tables.
    Returns items bucketed into today / overdue / upcoming for each source.
    """
    try:
        today = date.today()
        can_view_sensitive = user_role in [5, 4, 7, 1]

        # ── 1. PENDENCY: Priority-flagged or remarked items ──────────────
        pendency_query = (
            db.session.query(
                OrderSku, Product.image_url, Product.name.label("product_name")
            )
            .outerjoin(Product, OrderSku.sku == Product.sku)
            .filter(
                OrderSku.app_status == "Pending",
                or_(OrderSku.priority_flag == True, OrderSku.remarks != None),
            )
            .order_by(OrderSku.actionable_date.asc().nullslast())
        )

        pendency_grouped = {}

        for sku, image_url, product_name in pendency_query.all():
            ext_order = sku.extern_order_no
            if ext_order not in pendency_grouped:
                item = _serialize_pendency_group(sku, today)

                # Add sensitive fields if allowed
                if can_view_sensitive:
                    item["phone_number"] = sku.phone_number
                    item["order_type"] = sku.order_type
                    item["order_amount"] = sku.order_amount
                    item["ship_city"] = sku.ship_city
                    item["ship_by_date"] = (
                        sku.ship_by_date.isoformat() if sku.ship_by_date else None
                    )

                # Keep the original actionable_date around for bucketing later
                pendency_grouped[ext_order] = {
                    "item": item,
                    "action_date_val": sku.actionable_date,
                }
            else:
                # Merge and deduplicate remarks if this SKU has different remarks
                existing_remarks = pendency_grouped[ext_order]["item"]["remarks"]
                new_remarks = sku.remarks
                if new_remarks:
                    if not existing_remarks:
                        pendency_grouped[ext_order]["item"]["remarks"] = new_remarks
                    else:
                        combined = existing_remarks.split("\n") + new_remarks.split(
                            "\n"
                        )
                        seen = set()
                        deduped = []
                        for line in combined:
                            line = line.strip()
                            if line and line not in seen:
                                seen.add(line)
                                deduped.append(line)
                        pendency_grouped[ext_order]["item"]["remarks"] = "\n".join(
                            deduped
                        )

            # Append SKU details to the group
            pendency_grouped[ext_order]["item"]["skus"].append(
                {
                    "sku": sku.sku,
                    "total_qty": sku.total_qty,
                    "open_qty": sku.open_qty,
                    "allocated_qty": sku.allocated_qty,
                    "pending_qty": (sku.open_qty or 0) - (sku.allocated_qty or 0),
                    "product_name": product_name,
                    "image_url": get_sas_url(image_url),
                }
            )

        pendency_today = []
        pendency_overdue = []
        pendency_upcoming = []

        for group in pendency_grouped.values():
            item = group["item"]
            action_date_val = group["action_date_val"]

            if action_date_val is None:
                pendency_upcoming.append(item)
            else:
                action_date = (
                    action_date_val.date()
                    if hasattr(action_date_val, "date")
                    else action_date_val
                )
                if action_date == today:
                    pendency_today.append(item)
                elif action_date < today:
                    pendency_overdue.append(item)
                else:
                    pendency_upcoming.append(item)

        # ── 2. TICKETS: PMN & Customization with deadlines ───────────────
        target_ticket_types = [
            "PMN",
            "Customization",
            "PMN-Customer-Query",
            "Customization-Customer-Query",
        ]

        # Alias for owner and requester
        Owner = db.aliased(User, name="owner")
        Requester = db.aliased(User, name="requester")

        ticket_query = (
            db.session.query(
                Ticket,
                func.split_part(Owner.email, "@", 1).label("owner_name"),
                func.split_part(Requester.email, "@", 1).label("requester_name"),
            )
            .join(Owner, Ticket.owner_id == Owner.id)
            .join(Requester, Ticket.requester_id == Requester.id)
            .filter(
                Ticket.ticket_type.in_(target_ticket_types),
                Ticket.status.notin_(["Completed", "Cancelled"]),
                Ticket.parent_id.is_(None),
            )
            .order_by(
                func.coalesce(Ticket.revised_deadline, Ticket.deadline_date)
                .asc()
                .nullslast()
            )
        )

        tickets_today = []
        tickets_overdue = []
        tickets_upcoming = []

        for ticket, owner_name, requester_name in ticket_query.all():
            # Fetch SKUs for this ticket
            ticket_skus = (
                db.session.query(
                    Product.sku,
                    Product.name,
                    TicketSku.qty,
                    TicketSku.completion_qty,
                )
                .join(Product, TicketSku.sku_id == Product.id)
                .filter(TicketSku.ticket_id == ticket.project_id)
                .all()
            )

            skus_list = [
                {
                    "sku": ts.sku,
                    "name": ts.name,
                    "qty": ts.qty,
                    "completed_qty": ts.completion_qty or 0,
                }
                for ts in ticket_skus
            ]

            item = _serialize_ticket(
                ticket, owner_name, requester_name, skus_list, today
            )

            effective = ticket.revised_deadline or ticket.deadline_date

            if effective is None:
                tickets_upcoming.append(item)
            elif effective == today:
                tickets_today.append(item)
            elif effective < today:
                tickets_overdue.append(item)
            else:
                tickets_upcoming.append(item)

        # ── 3. Build response ────────────────────────────────────────────
        return APIResponse.respond(
            {
                "pendency": {
                    "today": pendency_today,
                    "overdue": pendency_overdue,
                    "upcoming": pendency_upcoming,
                },
                "tickets": {
                    "today": tickets_today,
                    "overdue": tickets_overdue,
                    "upcoming": tickets_upcoming,
                },
                "summary": {
                    "pendency_today": len(pendency_today),
                    "pendency_overdue": len(pendency_overdue),
                    "pendency_upcoming": len(pendency_upcoming),
                    "tickets_today": len(tickets_today),
                    "tickets_overdue": len(tickets_overdue),
                    "tickets_upcoming": len(tickets_upcoming),
                },
            },
            200,
        )

    except Exception as e:
        print(f"Error in deadline dashboard: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)


# ═══════════════════════════════════════════════════════════════════════════════
#  POST  /deadline-dashboard/add-remark
# ═══════════════════════════════════════════════════════════════════════════════
@deadline_dashboard_bp.route(
    "/deadline-dashboard/add-remark", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def add_dashboard_remark(user_id, user_role):
    """
    Add a remark/comment from the dashboard.
    Supports both 'ticket' and 'pendency' item types.
    """
    data = request.get_json()
    if not data:
        return APIResponse.respond({"message": "Invalid request payload"}, 400)

    item_type = data.get("type")  # 'ticket' or 'pendency'
    remark = data.get("remark", "").strip()

    if not remark:
        return APIResponse.respond({"message": "Remark cannot be empty"}, 400)

    # Get the user's name for attribution
    user = db.session.get(User, user_id)
    user_name = user.email.split("@")[0] if user else "Unknown"

    try:
        if item_type == "ticket":
            ticket_id = data.get("ticket_id")
            if not ticket_id:
                return APIResponse.respond({"message": "ticket_id is required"}, 400)

            ticket = db.session.get(Ticket, ticket_id)
            if not ticket:
                return APIResponse.respond({"message": "Ticket not found"}, 404)

            # Use the existing follow_on_remarks append method
            ticket.add_follow_on_remarks(user_name, remark)
            db.session.commit()

            return APIResponse.respond(
                {
                    "message": f"Remark added to ticket #{ticket_id}",
                    "follow_on_remarks": ticket.follow_on_remarks,
                },
                200,
            )

        elif item_type == "pendency":
            extern_order_no = data.get("extern_order_no", "").strip().upper()

            if not extern_order_no:
                return APIResponse.respond(
                    {"message": "extern_order_no is required"}, 400
                )

            order_skus = OrderSku.query.filter_by(extern_order_no=extern_order_no).all()
            if not order_skus:
                return APIResponse.respond({"message": "Pendency item not found"}, 404)

            # Append to existing remarks with timestamp and user
            from datetime import datetime
            import pytz

            now = datetime.now(pytz.timezone("Asia/Kolkata"))
            new_entry = f"[{now.strftime('%Y-%m-%d %H:%M')} | {user_name}]: {remark}"

            for order_sku in order_skus:
                if order_sku.remarks:
                    order_sku.remarks = f"{order_sku.remarks}\n{new_entry}"
                else:
                    order_sku.remarks = new_entry
                order_sku.remarks_updated_at = datetime.now(pytz.utc)

            db.session.commit()

            # Clear pendency caches
            from core import cache

            cache.delete("all-pendency:sensitive")
            cache.delete("all-pendency:non-sensitive")
            cache.delete("actions:sensitive")
            cache.delete("actions:non-sensitive")

            # We can return the updated remarks from the first sku since they should be identical
            return APIResponse.respond(
                {
                    "message": f"Remark added to pendency group {extern_order_no}",
                    "remarks": order_skus[0].remarks if order_skus else new_entry,
                },
                200,
            )

        else:
            return APIResponse.respond(
                {"message": "Invalid type. Must be 'ticket' or 'pendency'"}, 400
            )

    except Exception as e:
        db.session.rollback()
        print(f"Error adding dashboard remark: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)
