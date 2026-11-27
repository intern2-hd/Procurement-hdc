import traceback
from datetime import datetime
from sqlalchemy.orm import joinedload

from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core import db
from core.models.product.product import Product
from core.models.Worker.ManufacturingPlan import (
    ManufacturingPlan,
    ManufacturingPlanItem,
)
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
from core.libs.production_lead_time_service import complete_mfg_ticket_link
import math
from flask import send_file
import pandas as pd
from io import BytesIO
import os
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)
import re
from uuid import uuid4
import uuid
from flask import make_response
from core.models.Worker.Mra_mfg_plan import ManufacturingPlanMRA
from core.models.Worker.DailyProductionBatch import (
    DailyProductionPlan,
    RawMaterialIssueNote,
)
from core.models.Worker.ProductionDailyPlan import (
    ProductionDispatch,
    DispatchManifest,
    MaterialIssueLine,
)
from core.models.Worker.ProductionTask import ProductionTask
from core.models.Worker.TaskSession import TaskSession
from core.models.product.BOMMaterial import BOMMaterial
from core.models.user.user import User
import math  # Make sure this is at the top of your file
from core.models.product.bombing import ProductBombing
from core.models.Worker.ProductionQc import ProductionQc, ProductionQcLine

Manufacturing_Plan_Routes = Blueprint("ManufacturingPlanRoutes", __name__)


def calculate_batch_qty(requested_qty, min_batch):
    """Logic: Round UP to the nearest multiple of the batch size."""
    if not min_batch or min_batch <= 1:
        return requested_qty

    batches_needed = math.ceil(requested_qty / min_batch)
    return batches_needed * min_batch

from core.libs.helpers import async_task
from flask_mail import Message

@async_task
def send_shortage_mail_task(app, p_name, viol, u_email, plan_location=None):
    with app.app_context():
        mail = app.extensions.get('mail')
        if not mail:
            from core.libs.helpers import setup_mail
            mail = setup_mail()
            
        recipients = ["preksha@hairdramacompany.com", "bhuvi@hairdramacompany.com"]
        
        # If manufacturing plan is from Delhi, route email to Veerendra & Bhaskar
        if plan_location and "delhi" in str(plan_location).lower():
            recipients.extend(["veerendra.kumar@hairdramacompany.com", "bhaskar@hairdramacompany.com"])
        else:
            recipients.append("inv.ahmd@hairdramacompany.com")

        if u_email and u_email not in recipients:
            recipients.append(u_email)
            
        msg = Message(
            subject=f"Action Required: BOM Shortage for Plan - {p_name}",
            recipients=recipients
        )
        reason_map = {
            "no_batch": "No Batch Created",
            "raw_material_pending": "Raw Material Issue Pending",
            "production_pending": "Production Pending",
            "extra_material_pending": "Extra Material Submission Pending",
            "tally_pending": "Tally Entry Pending"
        }
        
        html = f"<h3>Plan: {p_name} has BOM Shortages</h3>"
        if plan_location:
            html += f"<p><strong>Location:</strong> {plan_location}</p>"
        html += "<ul>"
        for v in viol:
            reason = reason_map.get(v.get('lock_reason'), v.get('lock_reason', 'N/A'))
            html += f"<li><strong>{v.get('fg_sku', 'N/A')}</strong> requires <strong>{v.get('sfg_sku', 'N/A')}</strong> ({v.get('sfg_name', '')}) - Reason: {reason} (Available Stock: {v.get('available_stock', 0)})</li>"
        html += "</ul><p>Please complete the required Tally entries, material submissions, or batch creations.</p>"
        msg.html = html
        try:
            mail.send(msg)
        except Exception as e:
            print("Error sending mail:", str(e))

def _build_best_link_map(links):
    """Map sku_id -> ManufacturingTicketLink, prioritizing batched links and links with material issued
    over leftover unbatched links (daily_plan_id is None).
    """
    result = {}
    for link in links:
        if link.sku_id not in result:
            result[link.sku_id] = link
        else:
            current = result[link.sku_id]
            # 1. Prefer batched link (daily_plan_id is not None) over unbatched leftover link
            if not current.daily_plan_id and link.daily_plan_id:
                result[link.sku_id] = link
            # 2. If both or neither are batched, prefer the one where material is issued
            elif not current.is_material_issued and link.is_material_issued:
                result[link.sku_id] = link
            # 3. If both have same issuance status, prefer higher daily_plan_id
            elif link.daily_plan_id and current.daily_plan_id and link.daily_plan_id > current.daily_plan_id:
                result[link.sku_id] = link
    return result


@Manufacturing_Plan_Routes.route("/send-shortage-email", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 4, 3])
def send_shortage_email(user_id, user_role):
    try:
        data = request.get_json()
        plan_id = data.get("plan_id")
        plan_name = data.get("plan_name")
        violations = data.get("violations", [])
        
        plan = ManufacturingPlan.query.get(plan_id) if plan_id else None
        plan_location = plan.location if plan else None
        if not plan_name and plan:
            plan_name = plan.plan_name

        req_user = User.get_by_id(user_id)
        
        send_shortage_mail_task(plan_name, violations, req_user.email if req_user else None, plan_location)
        
        return APIResponse.respond({"message": "Shortage report email sent successfully"}, 200)
    except Exception as e:
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/adjust-stock", methods=["POST"], strict_slashes=False)
@check_jwt
def adjust_product_stock(user_id, user_role):
    """
    Adjust product available stock.
    Restricted to dev role 7, user_id 11, user_id 16, or user_id 466.
    """
    try:
        # Authorization check: role 7 (dev/superadmin) or user_id 11, 16, 466
        if user_role != 7 and user_id not in [11, 16, 466]:
            return APIResponse.respond(
                {"error": "Unauthorized: Only Role 7 or User IDs 11, 16, and 466 can adjust stock."},
                403,
            )

        data = request.get_json() or {}
        sku_id = data.get("sku_id") or data.get("product_id")
        new_stock = data.get("new_stock")
        remarks = data.get("remarks", "")
        plan_id = data.get("plan_id")
        action_source = data.get("action_source", "Manufacturing Plan")

        if sku_id is None or new_stock is None:
            return APIResponse.respond(
                {"error": "sku_id and new_stock are required"}, 400
            )

        try:
            new_stock_val = int(new_stock)
            if new_stock_val < 0:
                return APIResponse.respond(
                    {"error": "Stock quantity cannot be negative"}, 400
                )
        except (ValueError, TypeError):
            return APIResponse.respond(
                {"error": "Invalid stock quantity"}, 400
            )

        product = db.session.get(Product, sku_id)
        if not product:
            return APIResponse.respond({"error": "Product not found"}, 404)

        old_stock = int(product.available_stock or 0)
        product.available_stock = new_stock_val
        now_ts = helpers.get_ist_now_aware()
        product.stock_updated_at = now_ts

        # Record audit history in stock_adjustment_history
        from core.libs.stock_history import record_stock_adjustment
        history_entry = record_stock_adjustment(
            sku_id=product.id,
            previous_stock=old_stock,
            new_stock=new_stock_val,
            updated_by=user_id,
            plan_id=plan_id,
            action_source=action_source,
            remarks=remarks,
            sku=product.sku,
            product_name=product.name,
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Stock for {product.sku} updated from {old_stock} to {new_stock_val}",
                "sku_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "old_stock": old_stock,
                "new_stock": new_stock_val,
                "history_id": history_entry.id,
                "updated_at": product.stock_updated_at.isoformat() if product.stock_updated_at else None,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/stock-adjustment-history", methods=["GET"], strict_slashes=False)
@check_jwt
def get_stock_adjustment_history(user_id, user_role):
    """
    Get paginated stock adjustment history audit log.
    Filters: sku_id, sku, plan_id, updated_by, search, page, limit
    """
    try:
        from core.models.product.stock_adjustment_history import StockAdjustmentHistory
        sku_id = request.args.get("sku_id", type=int)
        sku = request.args.get("sku", type=str)
        plan_id = request.args.get("plan_id", type=int)
        updated_by = request.args.get("updated_by", type=int)
        search = request.args.get("search", type=str)
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 50, type=int)

        query = db.session.query(StockAdjustmentHistory).outerjoin(
            User, StockAdjustmentHistory.updated_by == User.id
        )

        if sku_id:
            query = query.filter(StockAdjustmentHistory.sku_id == sku_id)
        if sku:
            query = query.filter(StockAdjustmentHistory.sku.ilike(f"%{sku}%"))
        if plan_id:
            query = query.filter(StockAdjustmentHistory.plan_id == plan_id)
        if updated_by:
            query = query.filter(StockAdjustmentHistory.updated_by == updated_by)
        if search:
            query = query.filter(
                db.or_(
                    StockAdjustmentHistory.sku.ilike(f"%{search}%"),
                    StockAdjustmentHistory.product_name.ilike(f"%{search}%"),
                    StockAdjustmentHistory.plan_name.ilike(f"%{search}%"),
                    StockAdjustmentHistory.remarks.ilike(f"%{search}%"),
                )
            )

        total = query.count()
        records = (
            query.order_by(StockAdjustmentHistory.updated_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
            .all()
        )

        items = []
        for r in records:
            user_obj = r.user
            user_display = (
                user_obj.name.strip()
                if user_obj and getattr(user_obj, "name", None)
                else (user_obj.email if user_obj else "System")
            )
            items.append({
                "id": r.id,
                "sku_id": r.sku_id,
                "sku": r.sku,
                "product_name": r.product_name,
                "previous_stock": r.previous_stock,
                "new_stock": r.new_stock,
                "difference": r.difference,
                "plan_id": r.plan_id,
                "plan_name": r.plan_name,
                "action_source": r.action_source,
                "remarks": r.remarks,
                "updated_by": r.updated_by,
                "updated_by_name": user_display or (user_obj.email if user_obj else None),
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            })

        return APIResponse.respond(
            {
                "items": items,
                "total": total,
                "page": page,
                "limit": limit,
                "total_pages": (total + limit - 1) // limit if limit else 1,
            },
            200,
        )
    except Exception as e:
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/stock-adjustment-summary", methods=["GET"], strict_slashes=False)
@check_jwt
def get_stock_adjustment_summary(user_id, user_role):
    """
    Get aggregated stock adjustment stats per SKU for dashboard.
    Returns: SKU, live_stock, image_url, adjustment_count, total_difference,
             last_adjustment_qty, last_previous_stock, last_new_stock, last_updated_at, last_updated_by
    """
    try:
        from core.models.product.stock_adjustment_history import StockAdjustmentHistory
        from core.models.product.product import Product
        search = request.args.get("search", type=str)
        limit = request.args.get("limit", 150, type=int)

        # High-level KPIs
        total_adjustments = db.session.query(db.func.count(StockAdjustmentHistory.id)).scalar() or 0
        total_skus = db.session.query(db.func.count(db.func.distinct(StockAdjustmentHistory.sku_id))).scalar() or 0
        total_net_diff = db.session.query(db.func.sum(StockAdjustmentHistory.difference)).scalar() or 0

        subquery = (
            db.session.query(
                StockAdjustmentHistory.sku_id,
                StockAdjustmentHistory.sku,
                StockAdjustmentHistory.product_name,
                db.func.count(StockAdjustmentHistory.id).label("adjustment_count"),
                db.func.sum(StockAdjustmentHistory.difference).label("total_difference"),
                db.func.max(StockAdjustmentHistory.updated_at).label("last_updated_at"),
            )
            .group_by(
                StockAdjustmentHistory.sku_id,
                StockAdjustmentHistory.sku,
                StockAdjustmentHistory.product_name,
            )
        )

        if search:
            subquery = subquery.filter(
                db.or_(
                    StockAdjustmentHistory.sku.ilike(f"%{search}%"),
                    StockAdjustmentHistory.product_name.ilike(f"%{search}%"),
                )
            )

        summary_rows = subquery.order_by(db.desc("last_updated_at"), db.desc("adjustment_count")).limit(limit).all()

        sku_ids = [r.sku_id for r in summary_rows]
        products_map = {}
        if sku_ids:
            prods = Product.query.filter(Product.id.in_(sku_ids)).all()
            products_map = {p.id: p for p in prods}

        results = []
        for row in summary_rows:
            latest_adj = (
                StockAdjustmentHistory.query.filter_by(sku_id=row.sku_id)
                .order_by(StockAdjustmentHistory.updated_at.desc())
                .first()
            )
            user_obj = latest_adj.user if latest_adj else None
            user_display = (
                user_obj.name.strip()
                if user_obj and getattr(user_obj, "name", None)
                else (user_obj.email if user_obj else "System")
            )
            prod = products_map.get(row.sku_id)
            live_stock = prod.available_stock if prod and prod.available_stock is not None else (latest_adj.new_stock if latest_adj else 0)
            image_url = prod.image_url if prod else None

            results.append({
                "sku_id": row.sku_id,
                "sku": row.sku,
                "product_name": row.product_name or (prod.name if prod else ""),
                "image_url": image_url,
                "live_stock": live_stock,
                "adjustment_count": row.adjustment_count,
                "total_difference": int(row.total_difference or 0),
                "last_adjustment_qty": latest_adj.difference if latest_adj else 0,
                "last_previous_stock": latest_adj.previous_stock if latest_adj else 0,
                "last_new_stock": latest_adj.new_stock if latest_adj else 0,
                "last_updated_at": row.last_updated_at.isoformat() if row.last_updated_at else None,
                "last_updated_by": user_display or (user_obj.email if user_obj else "Unknown"),
                "last_remarks": latest_adj.remarks if latest_adj else None,
                "last_plan_id": latest_adj.plan_id if latest_adj else None,
                "last_plan_name": latest_adj.plan_name if latest_adj else None,
                "last_action_source": latest_adj.action_source if latest_adj else None,
            })

        return APIResponse.respond({
            "summary": results,
            "total_skus": len(results),
            "kpis": {
                "total_adjustments": total_adjustments,
                "unique_skus_adjusted": total_skus,
                "total_net_difference": int(total_net_diff or 0),
            }
        }, 200)

    except Exception as e:
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)



@Manufacturing_Plan_Routes.route("/create-plan", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 4, 3])
def create_mfg_plan(user_id, user_role):
    try:
        data = request.get_json()
        plan_name = data.get("plan_name")
        plan_month = data.get("plan_month")
        plan_year = data.get("plan_year")
        items_input = data.get("items", [])  # List of {sku_id, qty, ticket_id, remark}

        req_user = User.get_by_id(user_id)
        location = data.get("location")
        if user_role not in [7] or not location:
            location = getattr(req_user, "location", "Ahmedabad")

        if not plan_name or not items_input:
            return APIResponse.respond(
                {"error": "Plan name and items are required"}, 400
            )

        # 1. Create the Main Plan Header
        new_plan = ManufacturingPlan(
            plan_name=plan_name,
            plan_month=plan_month,
            plan_year=plan_year,
            status="Open",
            created_by=user_id,
            location=location,
        )
        db.session.add(new_plan)
        db.session.flush()  # Generate new_plan.id for links

        items_processed = 0

        # 2. Process Line Items
        for item in items_input:
            sku_id = item.get("sku_id")
            raw_qty = float(item.get("qty") or item.get("raw_qty") or 0)
            ticket_id = item.get("ticket_id")  # Optional field

            if not sku_id or raw_qty <= 0:
                continue

            product = db.session.get(Product, sku_id)
            if not product:
                continue

            # Calculate batch adjusted quantity
            adjusted_qty = calculate_batch_qty(raw_qty, product.min_batch_qty)

            # --- A. Update Summary Table (Total Plan qty) ---
            # Even if 2 tickets add the same SKU, we group them into one plan item row
            plan_item = ManufacturingPlanItem.query.filter_by(
                plan_id=new_plan.id, sku_id=sku_id
            ).first()
            if plan_item:
                plan_item.raw_qty_requested += raw_qty
                plan_item.batch_adjusted_qty = calculate_batch_qty(
                    plan_item.raw_qty_requested, product.min_batch_qty
                )
            else:
                plan_item = ManufacturingPlanItem(
                    plan_id=new_plan.id,
                    sku_id=sku_id,
                    raw_qty_requested=raw_qty,
                    batch_adjusted_qty=adjusted_qty,
                    remark=item.get("remark"),
                )
                db.session.add(plan_item)

            # --- B. Update Traceability Link (Dashboard Logic) ---
            # Only runs if created via Ticket Modal
            if ticket_id:
                new_link = ManufacturingTicketLink(
                    plan_id=new_plan.id,
                    ticket_id=ticket_id,
                    sku_id=sku_id,
                    qty=None,
                    Adjusted_batch_qty=adjusted_qty,
                )
                db.session.add(new_link)

            items_processed += 1

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Manufacturing plan created and linked successfully",
                "plan_id": new_plan.id,
                "items_processed": items_processed,
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        print(f"Error creating mfg plan: {str(e)}")
        return APIResponse.respond({"error": str(e)}, 500)


def _attach_skus_to_plans(plans):
    plan_ids = [p.id for p in plans]
    sku_map = {}
    if plan_ids:
        items_and_links = (
            db.session.query(ManufacturingPlanItem.plan_id.label("plan_id"), Product.sku.label("sku"))
            .join(Product, ManufacturingPlanItem.sku_id == Product.id)
            .filter(ManufacturingPlanItem.plan_id.in_(plan_ids))
        ).union(
            db.session.query(ManufacturingTicketLink.plan_id.label("plan_id"), Product.sku.label("sku"))
            .join(Product, ManufacturingTicketLink.sku_id == Product.id)
            .filter(ManufacturingTicketLink.plan_id.in_(plan_ids))
        ).all()

        for pid, sku in items_and_links:
            if pid not in sku_map:
                sku_map[pid] = set()
            if sku:
                clean_sku = sku.strip()
                if clean_sku:
                    sku_map[pid].add(clean_sku)

    return [
        {
            "id": p.id,
            "name": p.plan_name,
            "month": p.plan_month,
            "year": p.plan_year,
            "status": p.status,
            "is_priority": bool(p.is_priority),
            "created_at": p.created_at.strftime("%Y-%m-%d") if p.created_at else None,
            "skus": sorted(list(sku_map.get(p.id, set()))),
        }
        for p in plans
    ]


def _apply_plan_sku_filter(query, sku_filter):
    if not sku_filter:
        return query
    sku_clean = sku_filter.strip()
    if not sku_clean:
        return query
    sku_pattern = f"%{sku_clean}%"
    matching_plan_ids = (
        db.session.query(ManufacturingPlanItem.plan_id.label("plan_id"))
        .join(Product, ManufacturingPlanItem.sku_id == Product.id)
        .filter(Product.sku.ilike(sku_pattern))
    ).union(
        db.session.query(ManufacturingTicketLink.plan_id.label("plan_id"))
        .join(Product, ManufacturingTicketLink.sku_id == Product.id)
        .filter(Product.sku.ilike(sku_pattern))
    ).subquery()

    clean_id = sku_clean.lstrip("#")
    id_conds = [ManufacturingPlan.id == int(clean_id)] if clean_id.isdigit() else []

    return query.filter(
        db.or_(
            ManufacturingPlan.id.in_(db.session.query(matching_plan_ids.c.plan_id)),
            ManufacturingPlan.plan_name.ilike(sku_pattern),
            *id_conds
        )
    )


@Manufacturing_Plan_Routes.route("/list-plans", methods=["GET"], strict_slashes=False)
@check_jwt
def list_plans(user_id, user_role):
    """List all plans for the dashboard."""
    req_user = User.get_by_id(user_id)
    location = request.args.get("location")
    sku_filter = request.args.get("sku") or request.args.get("search")
    if user_role not in [1, 7] or not location:
        location = getattr(req_user, "location", "Ahmedabad")

    query = ManufacturingPlan.query
    if location:
        query = query.filter(ManufacturingPlan.location == location)

    query = _apply_plan_sku_filter(query, sku_filter)

    plans = query.order_by(
        ManufacturingPlan.is_priority.desc().nullslast(),
        ManufacturingPlan.created_at.desc()
    ).all()
    return APIResponse.respond(_attach_skus_to_plans(plans), 200)


@Manufacturing_Plan_Routes.route("/list-active-plans", methods=["GET"], strict_slashes=False)
@check_jwt
def list_active_plans(user_id, user_role):
    """List active plans (status is not Closed)."""
    req_user = User.get_by_id(user_id)
    location = request.args.get("location")
    sku_filter = request.args.get("sku") or request.args.get("search")
    if user_role not in [1, 7] or not location:
        location = getattr(req_user, "location", "Ahmedabad")

    query = ManufacturingPlan.query.filter(ManufacturingPlan.status != "closed", ManufacturingPlan.status != "Closed")
    if location:
        query = query.filter(ManufacturingPlan.location == location)

    query = _apply_plan_sku_filter(query, sku_filter)

    plans = query.order_by(
        ManufacturingPlan.is_priority.desc().nullslast(),
        ManufacturingPlan.created_at.desc()
    ).all()
    return APIResponse.respond(_attach_skus_to_plans(plans), 200)


@Manufacturing_Plan_Routes.route("/list-closed-plans", methods=["GET"], strict_slashes=False)
@check_jwt
def list_closed_plans(user_id, user_role):
    """List closed plans."""
    req_user = User.get_by_id(user_id)
    location = request.args.get("location")
    sku_filter = request.args.get("sku") or request.args.get("search")
    if user_role not in [1, 7] or not location:
        location = getattr(req_user, "location", "Ahmedabad")

    query = ManufacturingPlan.query.filter(ManufacturingPlan.status == "closed")
    if location:
        query = query.filter(ManufacturingPlan.location == location)

    query = _apply_plan_sku_filter(query, sku_filter)

    plans = query.order_by(
        ManufacturingPlan.is_priority.desc().nullslast(),
        ManufacturingPlan.created_at.desc()
    ).all()
    return APIResponse.respond(_attach_skus_to_plans(plans), 200)


@Manufacturing_Plan_Routes.route(
    "/list-open-plans", methods=["GET"], strict_slashes=False
)
@check_jwt
def list_open_plans(user_id, user_role):
    """Fetch only plans that are currently Open."""
    try:
        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = getattr(req_user, "location", "Ahmedabad")

        query = ManufacturingPlan.query.filter_by(status="Open")
        if location:
            query = query.filter(ManufacturingPlan.location == location)

        # Filter strictly for 'Open' status
        open_plans = query.order_by(
            ManufacturingPlan.is_priority.desc().nullslast(),
            ManufacturingPlan.created_at.desc()
        ).all()
        return APIResponse.respond(
            [
                {
                    "id": p.id,
                    "plan_name": p.plan_name,  # Key matches frontend dropdown logic
                    "month": p.plan_month,
                    "year": p.plan_year,
                    "status": p.status,
                    "is_priority": bool(p.is_priority),
                    "created_at": p.created_at.strftime("%Y-%m-%d"),
                }
                for p in open_plans
            ],
            200,
        )

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route(
    "/update-priority/<int:plan_id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def update_plan_priority(user_id, user_role, plan_id):
    """Toggle or set is_priority for a manufacturing plan."""
    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return APIResponse.respond({"error": "Plan not found"}, 404)

        data = request.get_json(silent=True) or {}
        if "is_priority" in data:
            plan.is_priority = bool(data["is_priority"])
        else:
            plan.is_priority = not bool(plan.is_priority)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"Plan #{plan.id} priority updated",
                "id": plan.id,
                "is_priority": bool(plan.is_priority),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route(
    "/get-plan-details",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 7, 4, 3])
def get_plan_details(user_id, user_role):

    plan_id = request.args.get("id")

    if not plan_id:
        return APIResponse.respond({"error": "Plan ID is required"}, 400)

    try:

        # Eager load items and their related product to prevent N+1 queries
        plan = (
            db.session.query(ManufacturingPlan)
            .options(
                joinedload(ManufacturingPlan.items).joinedload(
                    ManufacturingPlanItem.product
                )
            )
            .filter(ManufacturingPlan.id == plan_id)
            .first()
        )

        if not plan:
            return APIResponse.respond({"error": "Plan not found"}, 404)

        # =====================================================
        # SKU IDS
        # =====================================================

        sku_ids = [item.sku_id for item in plan.items]

        mfg_link_map = {}
        batched_map = {}

        if sku_ids:
            # =====================================================
            # MFG LINKS
            # =====================================================

            mfg_links = (
                db.session.query(ManufacturingTicketLink)
                .filter(
                    ManufacturingTicketLink.plan_id == plan.id,
                    ManufacturingTicketLink.sku_id.in_(sku_ids),
                )
                .all()
            )

            mfg_link_map = _build_best_link_map(mfg_links)

            # =====================================================
            # BATCHED QTY
            # =====================================================

            batched_rows = (
                db.session.query(
                    DispatchManifest.product_id,
                    db.func.coalesce(
                        db.func.sum(DispatchManifest.planned_qty), 0
                    ).label("already_batched"),
                )
                .join(ProductionDispatch)
                .filter(ProductionDispatch.plan_id == plan.id)
                .group_by(DispatchManifest.product_id)
                .all()
            )

            batched_map = {
                row.product_id: float(row.already_batched) for row in batched_rows
            }

        # =====================================================
        # PLAN ITEMS
        # =====================================================

        from core.models.product.BOMMaterial import BOMMaterial

        sku_ids = [item.sku_id for item in plan.items]
        skus_with_bom = set()
        if sku_ids:
            bom_parents = (
                db.session.query(BOMMaterial.parent_id)
                .filter(BOMMaterial.parent_id.in_(sku_ids))
                .distinct()
                .all()
            )
            skus_with_bom = {row[0] for row in bom_parents}

        # =====================================================
        # WORKER ASSIGNED QUANTITIES (PARALLEL & SEQUENTIAL)
        # =====================================================
        all_plan_links = (
            db.session.query(ManufacturingTicketLink)
            .filter(ManufacturingTicketLink.plan_id == plan.id)
            .all()
        )
        all_plan_link_ids = [l.id for l in all_plan_links]
        all_plan_ticket_ids = [l.ticket_id for l in all_plan_links if l.ticket_id]

        task_filters = []
        if all_plan_link_ids:
            task_filters.append(ProductionTask.mfg_link_id.in_(all_plan_link_ids))
        if all_plan_ticket_ids:
            task_filters.append(ProductionTask.ticket_id.in_(all_plan_ticket_ids))

        plan_tasks = []
        if task_filters:
            plan_tasks = (
                db.session.query(ProductionTask)
                .filter(
                    db.or_(*task_filters),
                    ProductionTask.status != "cancelled",
                    ProductionTask.is_replaced != True,
                    ProductionTask.work_type != "qc_rework",
                )
                .all()
            )

        from collections import defaultdict
        tasks_by_sku = defaultdict(list)
        for t in plan_tasks:
            tasks_by_sku[t.sku_id].append(t)

        assigned_by_sku = {}
        for s_id, s_tasks in tasks_by_sku.items():
            total_assigned = 0.0
            seq_groups = defaultdict(list)
            for t in s_tasks:
                if t.flow_type == "sequential":
                    gid = t.group_id or f"single_{t.id}"
                    seq_groups[gid].append(t.assigned_qty or 0)
                else:
                    total_assigned += float(t.assigned_qty or 0)
            for gid, qtys in seq_groups.items():
                total_assigned += float(max(qtys) if qtys else 0)
            assigned_by_sku[s_id] = total_assigned

        items_data = []

        for item in plan.items:

            mfg_link = mfg_link_map.get(item.sku_id)

            already_batched = batched_map.get(item.sku_id, 0.0)

            remaining_to_batch = max(0, item.batch_adjusted_qty - already_batched)

            items_data.append(
                {
                    "id": item.id,
                    "mfg_link_id": mfg_link.id if mfg_link else None,
                    "sku_id": item.sku_id,
                    "sku_code": item.product.sku if item.product else None,
                    "image_url": (
                        safe_image_url(item.product.image_url) if item.product else None
                    ),
                    "product_name": item.product.name if item.product else None,
                    "raw_qty": item.raw_qty_requested,
                    "adjusted_qty": item.batch_adjusted_qty,
                    "already_batched": already_batched,
                    "available_stock": (
                        item.product.available_stock if item.product else 0
                    ),
                    "remaining_qty": remaining_to_batch,
                    "is_fully_assigned": remaining_to_batch <= 0,
                    "is_active_daily": already_batched > 0,
                    "min_batch": item.product.min_batch_qty if item.product else 1,
                    "remark": item.remark,
                    "completed_qty": mfg_link.completed_qty if mfg_link else 0,
                    "is_production_complete": (
                        mfg_link.is_production_complete if mfg_link else False
                    ),
                    "has_bom": item.sku_id in skus_with_bom,
                    "is_sfg": False,
                    "already_worker_assigned": assigned_by_sku.get(item.sku_id, 0.0),
                }
            )

        # =====================================================
        # SFG ITEMS
        # =====================================================

        sfg_links = (
            db.session.query(ManufacturingTicketLink)
            .options(joinedload(ManufacturingTicketLink.product))
            .filter(
                ManufacturingTicketLink.plan_id == plan.id,
                ~ManufacturingTicketLink.sku_id.in_(sku_ids) if sku_ids else True,
            )
            .all()
        )

        for sfg_link in sfg_links:
            already_batched = batched_map.get(sfg_link.sku_id, 0.0)
            items_data.append(
                {
                    "id": f"sfg_{sfg_link.id}",
                    "mfg_link_id": sfg_link.id,
                    "sku_id": sfg_link.sku_id,
                    "sku_code": sfg_link.product.sku if sfg_link.product else None,
                    "image_url": (
                        safe_image_url(sfg_link.product.image_url)
                        if sfg_link.product
                        else None
                    ),
                    "product_name": sfg_link.product.name if sfg_link.product else None,
                    "raw_qty": 0,
                    "adjusted_qty": sfg_link.qty,
                    "already_batched": already_batched,
                    "available_stock": (
                        sfg_link.product.available_stock if sfg_link.product else 0
                    ),
                    "remaining_qty": max(0, sfg_link.qty - already_batched),
                    "is_fully_assigned": max(0, sfg_link.qty - already_batched) <= 0,
                    "is_active_daily": already_batched > 0,
                    "min_batch": 1,
                    "remark": "",
                    "completed_qty": sfg_link.completed_qty,
                    "is_production_complete": sfg_link.is_production_complete,
                    "has_bom": False,
                    "is_sfg": True,
                    "already_worker_assigned": assigned_by_sku.get(sfg_link.sku_id, 0.0),
                }
            )

        # =====================================================
        # QC REWORK ITEMS
        # =====================================================

        qc_rework_items = []

        # Eager load component and product to prevent N+1
        qc_lines = (
            ProductionQcLine.query.join(
                ProductionQc, ProductionQc.id == ProductionQcLine.qc_id
            )
            .options(
                joinedload(ProductionQcLine.component),
                joinedload(ProductionQcLine.product),
            )
            .filter(
                ProductionQc.plan_id == plan.id,
                ProductionQcLine.action_required == "rework",
            )
            .order_by(ProductionQcLine.created_at.desc())
            .all()
        )

        qc_sku_ids = []
        for line in qc_lines:
            if line.failure_type == "component" and line.component_id:
                qc_sku_ids.append(line.component_id)
            elif line.failure_type == "finished_good" and line.product_id:
                qc_sku_ids.append(line.product_id)

        task_agg_map = {}
        if qc_sku_ids:
            task_aggregates = (
                db.session.query(
                    ProductionTask.sku_id,
                    db.func.coalesce(db.func.sum(ProductionTask.assigned_qty), 0).label(
                        "total_assigned"
                    ),
                    db.func.coalesce(
                        db.func.sum(ProductionTask.completed_qty), 0
                    ).label("total_completed"),
                )
                .filter(
                    ProductionTask.sku_id.in_(qc_sku_ids),
                    ProductionTask.work_type == "qc_rework",
                )
                .group_by(ProductionTask.sku_id)
                .all()
            )
            task_agg_map = {
                row.sku_id: {
                    "assigned": float(row.total_assigned),
                    "completed": float(row.total_completed),
                }
                for row in task_aggregates
            }

        for line in qc_lines:

            # COMPONENT FAILURE
            if line.failure_type == "component" and line.component:

                agg = task_agg_map.get(
                    line.component.id, {"assigned": 0.0, "completed": 0.0}
                )
                already_assigned = agg["assigned"]
                completed_qty = agg["completed"]

                qc_rework_items.append(
                    {
                        "qc_line_id": line.id,
                        "failure_type": "component",
                        "dispatch_id": line.rework_dispatch_id,
                        "sku_id": line.component.id,
                        "sku_code": line.component.sku,
                        "product_name": line.component.name,
                        "image_url": safe_image_url(line.component.image_url),
                        "qty": line.failed_qty,
                        "reason": line.reason,
                        "status": line.status,
                        "action_required": line.action_required,
                        "already_worker_assigned": already_assigned,
                        "completed_qty": completed_qty,
                    }
                )

            # FINISHED GOOD FAILURE
            elif line.failure_type == "finished_good" and line.product:

                agg = task_agg_map.get(
                    line.product.id, {"assigned": 0.0, "completed": 0.0}
                )
                already_assigned = agg["assigned"]
                completed_qty = agg["completed"]

                qc_rework_items.append(
                    {
                        "qc_line_id": line.id,
                        "failure_type": "finished_good",
                        "dispatch_id": line.rework_dispatch_id,
                        "sku_id": line.product.id,
                        "sku_code": line.product.sku,
                        "product_name": line.product.name,
                        "image_url": safe_image_url(line.product.image_url),
                        "qty": line.failed_qty,
                        "reason": line.reason,
                        "status": line.status,
                        "action_required": line.action_required,
                        "already_worker_assigned": already_assigned,
                        "completed_qty": completed_qty,
                    }
                )

        # =====================================================
        # RESPONSE
        # =====================================================

        from core.models.Project.Ticket import Ticket
        is_repair_plan = False
        if plan.plan_name and ("repair" in plan.plan_name.lower() or "r&m" in plan.plan_name.lower()):
            is_repair_plan = True
        else:
            has_repair_ticket = (
                db.session.query(ManufacturingTicketLink.id)
                .join(Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id)
                .filter(
                    ManufacturingTicketLink.plan_id == plan.id,
                    db.or_(
                        Ticket.ticket_type == "Repair-Maintenance",
                        Ticket.ticket_type == "Repair & Maintenance",
                        Ticket.ticket_type.ilike("%repair%"),
                        Ticket.ticket_type.ilike("%maint%"),
                    ),
                )
                .first()
            )
            if has_repair_ticket:
                is_repair_plan = True

        return APIResponse.respond(
            {
                "id": plan.id,
                "plan_name": plan.plan_name,
                "created_at": plan.created_at.strftime("%d-%m-%Y"),
                "month": plan.plan_month,
                "year": plan.plan_year,
                "status": plan.status,
                "is_priority": bool(plan.is_priority),
                "is_repair": is_repair_plan,
                "items": items_data,
                "qc_rework_items": qc_rework_items,
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(rollback_db=False, error=str(e))


@Manufacturing_Plan_Routes.route(
    "/get-bom-status", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_bom_status(user_id, user_role):
    plan_id = request.args.get("plan_id")
    sku_id = request.args.get("sku_id")

    if not plan_id or not sku_id:
        return APIResponse.respond({"error": "plan_id and sku_id are required"}, 400)

    try:
        from core.models.product.BOMMaterial import BOMMaterial

        print(f"[DEBUG get_bom_status] Received plan_id: {plan_id}, sku_id: {sku_id}")

        # Get all BOM components for this parent SKU
        bom_items = (
            BOMMaterial.query.options(joinedload(BOMMaterial.component))
            .filter_by(parent_id=sku_id)
            .all()
        )
        print(
            f"[DEBUG get_bom_status] Found {len(bom_items)} bom items for sku_id {sku_id}"
        )

        if not bom_items:
            print(
                f"[DEBUG get_bom_status] Returning empty list because no BOM items found."
            )
            return APIResponse.respond([], 200)

        # 1. Fetch Material Issue Lines for the PARENT SKU's batches in this plan
        # This tells us if the component was "issued" to the parent batch, and if "extra" was issued
        issue_lines = (
            db.session.query(
                MaterialIssueLine.component_id,
                db.func.sum(MaterialIssueLine.issued_qty).label("total_issued"),
                db.func.sum(MaterialIssueLine.extra_issued_qty).label("total_extra"),
            )
            .join(
                DispatchManifest, DispatchManifest.id == MaterialIssueLine.manifest_id
            )
            .join(
                ProductionDispatch,
                ProductionDispatch.id == DispatchManifest.dispatch_id,
            )
            .filter(
                ProductionDispatch.plan_id == plan_id,
                DispatchManifest.product_id == sku_id,
            )
            .group_by(MaterialIssueLine.component_id)
            .all()
        )

        issue_map = {
            row.component_id: {
                "issued": float(row.total_issued or 0),
                "extra": float(row.total_extra or 0),
            }
            for row in issue_lines
        }

        # 2. Fetch Production Progress for SFG components (batches created for the component itself)
        # We look for batches in THIS plan where the product_id is the component.
        component_ids = [b.component_id for b in bom_items]
        prod_progress = (
            db.session.query(
                DispatchManifest.product_id,
                db.func.sum(DispatchManifest.planned_qty).label("planned"),
                db.func.sum(DispatchManifest.produced_qty).label("produced"),
            )
            .join(
                ProductionDispatch,
                ProductionDispatch.id == DispatchManifest.dispatch_id,
            )
            .filter(
                ProductionDispatch.plan_id == plan_id,
                DispatchManifest.product_id.in_(component_ids),
            )
            .group_by(DispatchManifest.product_id)
            .all()
        )

        prod_map = {
            row.product_id: {
                "planned": float(row.planned or 0),
                "produced": float(row.produced or 0),
            }
            for row in prod_progress
        }

        # 3. Fetch ManufacturingTicketLinks for SFG components in this plan to check accurate workflow stages
        sfg_links = (
            db.session.query(ManufacturingTicketLink)
            .filter(
                ManufacturingTicketLink.plan_id == plan_id,
                ManufacturingTicketLink.sku_id.in_(component_ids),
            )
            .all()
        )
        sfg_link_map = _build_best_link_map(sfg_links)

        result = []
        for bom in bom_items:
            c_id = bom.component_id
            c_sku = bom.component.sku if bom.component else "Unknown"
            c_name = bom.component.name if bom.component else "Unknown"

            # --- Stock & Type fields for frontend lock logic ---
            c_available_stock = int(bom.component.available_stock or 0) if bom.component else 0
            c_product_type = bom.component.type.value if (bom.component and bom.component.type) else None

            issued_data = issue_map.get(c_id, {"issued": 0.0, "extra": 0.0})
            prod_data = prod_map.get(c_id, {"planned": 0.0, "produced": 0.0})

            has_batch_in_plan = prod_data["planned"] > 0
            link = sfg_link_map.get(c_id)

            # Workflow stages from ManufacturingTicketLink
            link_is_material_issued = bool(link.is_material_issued) if link else (issued_data["issued"] > 0)
            link_is_production_complete = bool(link.is_production_complete) if link else (prod_data["planned"] > 0 and prod_data["produced"] >= prod_data["planned"])
            link_is_extra_submitted = bool(link.is_extra_material_submitted) if link else (issued_data["extra"] > 0)
            sfg_tally_complete = bool(link.tally_entry_complete) if link else False
            tally_voucher_no = link.tally_voucher_no if link else None

            # Calculate detailed pipeline stage
            if not has_batch_in_plan:
                stage = "no_batch"
                stage_label = "No Batch"
            elif not link_is_material_issued:
                stage = "raw_material_pending"
                stage_label = "RM Pending"
            elif not link_is_production_complete:
                stage = "production_pending"
                stage_label = "Production Pending"
            elif not link_is_extra_submitted:
                stage = "extra_material_pending"
                stage_label = "Extra Material Pending"
            elif not sfg_tally_complete:
                stage = "tally_pending"
                stage_label = "Tally Pending"
            else:
                stage = "tally_done"
                stage_label = "Tally Done"

            is_produced = link_is_production_complete
            prod_status_text = "N/A (Raw Material)"
            if has_batch_in_plan:
                prod_status_text = (
                    f"{prod_data['produced']} / {prod_data['planned']} Produced"
                )
                if is_produced:
                    prod_status_text += " (Completed)"

            result.append(
                {
                    "component_id": c_id,
                    "sku_code": c_sku,
                    "product_name": c_name,
                    "qty_per_unit": bom.qty_per_unit,
                    "available_stock": c_available_stock,
                    "product_type": c_product_type,
                    "has_batch_in_plan": has_batch_in_plan,
                    "sfg_tally_complete": sfg_tally_complete,
                    "tally_voucher_no": tally_voucher_no,
                    "raw_material_issued": link_is_material_issued,
                    "issued_qty": issued_data["issued"],
                    "is_extra_material_submitted": link_is_extra_submitted,
                    "extra_issued_qty": issued_data["extra"],
                    "production_completed": is_produced,
                    "production_status_text": prod_status_text,
                    "stage": stage,
                    "stage_label": stage_label,
                }
            )

        print(f"[DEBUG get_bom_status] Returning result length: {len(result)}")
        return APIResponse.respond(result, 200)

    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


# --- 4. EXPORT EXCEL (PURE BINARY) ---
@Manufacturing_Plan_Routes.route(
    "/export-plan-excel", methods=["GET"], strict_slashes=False
)
def export_plan_excel():
    plan_id = request.args.get("id")
    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return make_response("Plan not found", 404)

        # Prepare Data
        data = []
        for item in plan.items:
            data.append(
                {
                    "SKU Code": item.product.sku,
                    "Product Name": item.product.name,
                    "Requested Qty": item.raw_qty_requested,
                    "Batch Size": item.product.min_batch_qty,
                    "Planned Qty (Tally Export)": item.batch_adjusted_qty,
                    "UOM": item.product.unit_of_measure or "Nos",
                }
            )

        df = pd.DataFrame(data)
        output = BytesIO()

        # Using openpyxl engine for modern .xlsx
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="ProductionPlan")

        output.seek(0)
        excel_binary = output.getvalue()
        output.close()

        # Build Response
        response = make_response(excel_binary)
        response.headers["Content-Type"] = (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        response.headers["Content-Disposition"] = (
            f"attachment; filename=MFG_Plan_{plan_id}.xlsx"
        )
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"

        return response

    except Exception as e:
        return str(e), 500


@Manufacturing_Plan_Routes.route(
    "/update-plan-items/<int:plan_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
def update_plan_items(user_id, user_role, plan_id):
    data = request.json
    items_to_sync = data.get("items", [])

    try:
        for entry in items_to_sync:
            # 1. IDENTIFY THE TARGET
            # 'item_id' usually comes from the Edit Page (PK of ManufacturingPlanItem)
            # 'sku_id' usually comes from the Ticket Modal (PK of Product)
            item_pk = entry.get("item_id")
            sku_id = entry.get("sku_id")

            # Handle case where frontend sends SKU ID in the item_id field for new rows
            if item_pk and not str(item_pk).isdigit():
                if not sku_id:
                    sku_id = item_pk
                item_pk = None

            # Resolve sku_id if it's a string like "sfg_1788" instead of the integer ID
            if sku_id and not str(sku_id).isdigit():
                prod = Product.query.filter_by(sku=sku_id).first()
                if prod:
                    sku_id = prod.id
                else:
                    print(f"Skipping entry: Product not found for sku {sku_id}")
                    continue

            # Use parseFloat/float for strings like '10'
            raw_qty = float(entry.get("raw_qty") or entry.get("qty") or 0)
            ticket_id = entry.get("ticket_id")

            item = None

            # 2. FIND EXISTING RECORD
            if item_pk:
                # If we have a Primary Key, get it directly
                item = db.session.get(ManufacturingPlanItem, int(item_pk))
            elif sku_id:
                # If we only have a SKU ID, find it within this plan
                item = ManufacturingPlanItem.query.filter_by(
                    plan_id=plan_id, sku_id=sku_id
                ).first()

            # 3. UPDATE OR CREATE
            if item:
                # If coming from Edit Page, we probably want to OVERWRITE
                # If coming from Ticket Sync (ticket_id exists), we probably want to ADD
                if ticket_id:
                    item.raw_qty_requested = (item.raw_qty_requested or 0) + raw_qty
                else:
                    item.raw_qty_requested = raw_qty
            else:
                # If it doesn't exist and we have a sku_id, create it
                if not sku_id:
                    print(f"Skipping entry: No SKU_ID provided for new item")
                    continue

                item = ManufacturingPlanItem(
                    plan_id=plan_id, sku_id=sku_id, raw_qty_requested=raw_qty
                )
                db.session.add(item)

            # 4. RECALCULATE MATH
            item.remark = entry.get("remark", item.remark)

            # Safety check for product relationship
            target_sku = sku_id or item.sku_id
            product = db.session.get(Product, target_sku)
            batch_size = (product.min_batch_qty or 1) if product else 1
            if product:
                item.batch_adjusted_qty = (
                    math.ceil(item.raw_qty_requested / batch_size) * batch_size
                )

            # 5. DASHBOARD LINK (Traceability)
            if ticket_id and sku_id:
                link = ManufacturingTicketLink.query.filter_by(
                    plan_id=plan_id,
                    ticket_id=ticket_id,
                    sku_id=sku_id,
                ).first()
                if link:
                    link.qty = (link.qty or 0) + raw_qty
                    link.Adjusted_batch_qty = (
                        math.ceil(link.qty / batch_size) * batch_size
                    )
                else:
                    new_link = ManufacturingTicketLink(
                        plan_id=plan_id,
                        ticket_id=ticket_id,
                        sku_id=sku_id,
                        qty=raw_qty,
                        Adjusted_batch_qty=item.batch_adjusted_qty,
                        daily_plan_id=None,
                    )
                    db.session.add(new_link)
            else:
                # Update all existing ticket links proportionally
                links = ManufacturingTicketLink.query.filter_by(
                    plan_id=plan_id, sku_id=target_sku
                ).all()
                if links:
                    total_old_link_qty = sum(l.qty for l in links if l.qty)
                    if total_old_link_qty > 0:
                        for l in links:
                            proportion = (l.qty or 0) / total_old_link_qty
                            l.qty = proportion * item.raw_qty_requested
                            l.Adjusted_batch_qty = (
                                math.ceil(l.qty / batch_size) * batch_size
                            )
                    else:
                        for l in links:
                            l.qty = item.raw_qty_requested / len(links)
                            l.Adjusted_batch_qty = (
                                math.ceil(l.qty / batch_size) * batch_size
                            )

            # 6. UPDATE DAILY BATCH MANIFESTS AND MATERIAL ISSUE LINES
            # Find only normal, open/active manifests for this product in dispatches belonging to this plan
            manifests = (
                DispatchManifest.query.join(ProductionDispatch)
                .filter(
                    ProductionDispatch.plan_id == plan_id,
                    DispatchManifest.product_id == target_sku,
                    ProductionDispatch.batch_type != "rework",
                    db.func.lower(ProductionDispatch.status).notin_(
                        ["completed", "closed"]
                    ),
                )
                .all()
            )

            if manifests:
                total_old_planned_qty = sum(m.planned_qty for m in manifests)
                if total_old_planned_qty > 0:
                    for m in manifests:
                        old_planned_qty = m.planned_qty
                        new_planned_qty = (
                            old_planned_qty / total_old_planned_qty
                        ) * item.batch_adjusted_qty

                        # Scale material issue lines in proportion to the change in manifest qty
                        if old_planned_qty > 0:
                            for line in m.material_lines:
                                line.theoretical_req_qty = (
                                    line.theoretical_req_qty / old_planned_qty
                                ) * new_planned_qty

                        m.planned_qty = new_planned_qty

        db.session.commit()
        return APIResponse.respond({"message": "Sync successful"}, 200)

    except Exception as e:
        db.session.rollback()
        print(f"Update Error Trace: {str(e)}")
        return APIResponse.respond({"error": str(e)}, 500)


def find_column(df, keywords):
    """Searches headers for keywords, handling Tally's newlines and spaces."""
    for col in df.columns:
        clean_col = str(col).replace("\n", " ").strip().lower()
        if any(key.lower() in clean_col for key in keywords):
            return col
    return None


def parse_tally_qty(value):
    """Splits '120.000 Mtr' into (120.0, 'Mtr')."""
    if pd.isna(value) or str(value).strip() in ["", "-"]:
        return 0.0, ""
    val_str = str(value).strip()
    match = re.match(r"^([0-9\.-]+)\s*(.*)$", val_str)
    if match:
        try:
            qty = float(match.group(1))
            uom = match.group(2).strip()
            return qty, uom
        except ValueError:
            return 0.0, ""
    return 0.0, ""


# --- MAIN ROUTE ---


@Manufacturing_Plan_Routes.route(
    "/upload-mra/<int:plan_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def upload_mra_excel(user_id, user_role, plan_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "No file received"}, 400)

    plan = db.session.get(ManufacturingPlan, plan_id)
    if not plan:
        return APIResponse.respond({"message": "Plan not found"}, 404)

    temp_path = None
    try:
        # 1. SAVE FILE
        token = get_token()
        folder_id = ensure_nested_folder(
            token, "manufacturing_plans", f"plan_{plan_id}"
        )
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"MRA_{plan_id}_{uuid4().hex[:6]}.xlsx")
        file.save(temp_path)

        # 2. UNIVERSAL SHEET & HEADER DETECTION
        header_row_index = None
        target_sheet = None
        df = None

        # 🚀 FIX: Use 'with' so the file handle is closed automatically
        with pd.ExcelFile(temp_path) as reader:
            for sheet in reader.sheet_names:
                temp_df = pd.read_excel(reader, sheet_name=sheet, header=None, nrows=20)
                for i, row in temp_df.iterrows():
                    row_str = " ".join(
                        [str(val).lower() for val in row.values if pd.notna(val)]
                    )
                    if "explode" in row_str and "material" in row_str:
                        header_row_index = i
                        target_sheet = sheet
                        break
                if header_row_index is not None:
                    break

            if header_row_index is None:
                return APIResponse.respond(
                    {"message": "Could not find MRA data table."}, 400
                )

            # Reload with identified header while still inside the 'with' block
            df = pd.read_excel(
                reader, sheet_name=target_sheet, skiprows=header_row_index
            )

        # 🚀 Now that we are OUT of the 'with' block, the file is free to be deleted!

        df = df.dropna(how="all")
        df.columns = [str(c).replace("\n", " ").strip() for c in df.columns]

        # 3. COLUMN MAPPING & PROCESSING
        products = Product.query.with_entities(
            Product.id, Product.sku, Product.unit_of_measure
        ).all()
        sku_map = {str(p.sku).strip().upper(): p.id for p in products}
        uom_map = {str(p.sku).strip().upper(): p.unit_of_measure for p in products}

        mra_items_to_save = []
        current_fg_id = None
        detected_cols = {
            "lvl": find_column(df, ["Explode", "Level"]),
            "fg": find_column(df, ["FG Item", "Parent"]),
            "grp": find_column(df, ["Group Name", "Group"]),
            "comp": find_column(df, ["Raw Material", "Component"]),
            "req": find_column(df, ["Required", "Qty.1"]),
            "bal": find_column(df, ["Closing", "Balance"]),
        }

        for _, row in df.iterrows():
            level_raw = str(row.get(detected_cols["lvl"], "")).strip().upper()
            fg_sku_raw = str(row.get(detected_cols["fg"], "")).strip().upper()

            if fg_sku_raw and fg_sku_raw != "NAN" and fg_sku_raw != "":
                potential_parent_id = sku_map.get(fg_sku_raw)
                if potential_parent_id:
                    current_fg_id = potential_parent_id

            if not level_raw or "L-" not in level_raw:
                continue

            comp_sku_raw = str(row.get(detected_cols["comp"], "")).strip().upper()
            comp_id = sku_map.get(comp_sku_raw)
            req_qty, uom_req = parse_tally_qty(row.get(detected_cols["req"]))
            close_bal, uom_bal = parse_tally_qty(row.get(detected_cols["bal"]))

            final_uom = uom_req if uom_req else uom_bal
            if not final_uom and comp_sku_raw in uom_map:
                final_uom = uom_map[comp_sku_raw]
            if not final_uom:
                final_uom = "Nos"

            mra_items_to_save.append(
                ManufacturingPlanMRA(
                    plan_id=plan.id,
                    parent_product_id=current_fg_id,
                    component_id=comp_id,
                    explode_level=level_raw,
                    group_name=str(
                        row.get(detected_cols["grp"], "Raw Materials")
                    ).strip(),
                    required_qty=req_qty,
                    closing_balance=close_bal,
                    excel_uom=final_uom,
                )
            )

        # 4. FINALIZE & SYNC
        if mra_items_to_save:
            from core.libs.azure_blob import optimize_and_upload

            blob_name = f"manufacturing_plans/plan_{plan.id}/mra/{file.filename}"
            optimize_and_upload(blob_name, temp_path)
            view_url = blob_name

            plan.mra_excel_url = view_url
            plan.status = "mra_received"

            ManufacturingPlanMRA.query.filter_by(plan_id=plan.id).delete()
            db.session.bulk_save_objects(mra_items_to_save)
            db.session.commit()

        # 5. CLEANUP (Safe to remove now)
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception as cleanup_err:
                print(f"Cleanup warning: {cleanup_err}")

        return APIResponse.respond(
            {"message": "Success", "items_count": len(mra_items_to_save)}, 201
        )

    except Exception as e:
        db.session.rollback()
        # 🚀 Double-safety: Always wrap the cleanup in an extra try-except block
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except:
                pass
        return HDCoError.server_error(rollback_db=True, error=e)


@Manufacturing_Plan_Routes.route("/get-mra-details/<int:plan_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_mra_details(user_id, user_role, plan_id):
    try:
        mra_items = ManufacturingPlanMRA.query.filter_by(plan_id=plan_id).all()
        result = []
        for item in mra_items:
            result.append(
                {
                    "id": item.id,
                    "level": item.explode_level,
                    "group": item.group_name,
                    # Parent Details
                    "parent_sku": (
                        item.parent_product.sku if item.parent_product else "N/A"
                    ),
                    "parent_name": (
                        item.parent_product.name if item.parent_product else "N/A"
                    ),
                    "parent_image": (
                        safe_image_url(item.parent_product.image_url)
                        if item.parent_product
                        else None
                    ),
                    # Component Details
                    "component_sku": (
                        item.component.sku if item.component else "Unknown"
                    ),
                    "component_name": item.component.name if item.component else "N/A",
                    "component_image": (
                        safe_image_url(item.component.image_url)
                        if item.component
                        else None
                    ),
                    "component_description": (
                        item.component.description if item.component else ""
                    ),
                    # Quantities
                    "required_qty": item.required_qty,
                    "closing_balance": item.closing_balance,
                    "uom": item.excel_uom,
                    "shortage": max(0, item.required_qty - item.closing_balance),
                }
            )
        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# daily production batch APIs will go here, but I will implement them in the next phase after we finalize the MRA and plan details views.


@Manufacturing_Plan_Routes.route("/create-daily-production-batch", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def create_production_dispatch(user_id, user_role):
    try:
        data = request.get_json()
        plan_id = data.get("plan_id")
        custom_plan_name = data.get("daily_plan_name")
        items_to_process = data.get("items", [])

        if not plan_id or not items_to_process:
            return APIResponse.respond({"error": "Missing Plan ID or Items list"}, 400)

        # Check if plan is a Repair & Maintenance plan
        main_plan = ManufacturingPlan.query.get(plan_id)
        batch_type = (data.get("batch_type") or "").strip().lower()
        is_repair_plan = False

        if "repair" in batch_type or "maint" in batch_type or "r&m" in batch_type:
            is_repair_plan = True
        elif main_plan and main_plan.plan_name and ("repair" in main_plan.plan_name.lower() or "r&m" in main_plan.plan_name.lower()):
            is_repair_plan = True
        elif plan_id:
            from core.models.Project.Ticket import Ticket
            has_repair_ticket = (
                db.session.query(ManufacturingTicketLink.id)
                .join(Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id)
                .filter(
                    ManufacturingTicketLink.plan_id == plan_id,
                    db.or_(
                        Ticket.ticket_type == "Repair-Maintenance",
                        Ticket.ticket_type == "Repair & Maintenance",
                        Ticket.ticket_type.ilike("%repair%"),
                        Ticket.ticket_type.ilike("%maint%"),
                    ),
                )
                .first()
            )
            if has_repair_ticket:
                is_repair_plan = True

        # ─────────────────────────────────────────────────────────────────────
        # 🔒 SFG BATCH LOCK VALIDATION (tally_entry_complete gate)
        #
        # For every FG SKU being batched, check ALL its SFG BOM components.
        # A SFG component passes only when tally_entry_complete = True on its
        # ManufacturingTicketLink in this plan. All violations across ALL
        # selected FG SKUs are collected and returned in one 409 response
        # so the user sees the full pre-flight report at once.
        #
        # ⚠️ Bypassed for Repair & Maintenance plans since reworked/repaired
        # goods do not require new SFG component batches or Tally entries.
        # ─────────────────────────────────────────────────────────────────────
        from core.models.product.BOMMaterial import BOMMaterial
        from core.models.product.product import TypeEnum

        lock_violations = []
        locked_fg_ids = set()
        clean_fg_ids = set()

        if not is_repair_plan:
            # --- OPTIMIZED PRE-FETCH ---
            payload_sku_ids = [item.get("sku_id") for item in items_to_process if item.get("sku_id") and not item.get("is_sfg", False)]
            
            if payload_sku_ids:
                monthly_items_dict = {
                    mi.sku_id: mi for mi in ManufacturingPlanItem.query.filter(
                        ManufacturingPlanItem.plan_id == plan_id,
                        ManufacturingPlanItem.sku_id.in_(payload_sku_ids)
                    ).all()
                }
                
                all_sfg_boms = db.session.query(BOMMaterial).join(Product, Product.id == BOMMaterial.component_id).filter(
                    BOMMaterial.parent_id.in_(payload_sku_ids),
                    Product.type == TypeEnum.semi_finished
                ).all()
                
                # Pre-fetch Products for parent SKUs and SFG components
                all_product_ids = set(payload_sku_ids)
                sfg_component_ids_set = set()
                bom_map = {}
                
                for bom in all_sfg_boms:
                    bom_map.setdefault(bom.parent_id, []).append(bom)
                    sfg_component_ids_set.add(bom.component_id)
                    all_product_ids.add(bom.component_id)
                    
                sfg_component_ids = list(sfg_component_ids_set)
                all_products_dict = {p.id: p for p in Product.query.filter(Product.id.in_(list(all_product_ids))).all()}
                
                # Pre-fetch SFG links & statuses
                tally_done_sfg_ids = set()
                batched_sfg_ids = set()
                sfg_link_map = {}
                if sfg_component_ids:
                    tally_done_sfg_ids = set(
                        row[0] for row in db.session.query(ManufacturingTicketLink.sku_id).filter(
                            ManufacturingTicketLink.plan_id == plan_id,
                            ManufacturingTicketLink.sku_id.in_(sfg_component_ids),
                            ManufacturingTicketLink.tally_entry_complete == True
                        ).distinct().all()
                    )
                    batched_sfg_ids = set(
                        row[0] for row in db.session.query(DispatchManifest.product_id)
                        .join(ProductionDispatch, ProductionDispatch.id == DispatchManifest.dispatch_id)
                        .filter(
                            ProductionDispatch.plan_id == plan_id,
                            DispatchManifest.product_id.in_(sfg_component_ids)
                        ).distinct().all()
                    )
                    sfg_links = db.session.query(ManufacturingTicketLink).filter(
                        ManufacturingTicketLink.plan_id == plan_id,
                        ManufacturingTicketLink.sku_id.in_(sfg_component_ids)
                    ).all()
                    sfg_link_map = _build_best_link_map(sfg_links)

                # Validating each SKU
                for sku_id in payload_sku_ids:
                    if sku_id not in monthly_items_dict:
                        continue

                    sfg_bom_items = bom_map.get(sku_id, [])
                    if not sfg_bom_items:
                        clean_fg_ids.add(sku_id)
                        continue
                        
                    parent_product = all_products_dict.get(sku_id)
                    fg_sku_code = parent_product.sku if parent_product else str(sku_id)
                    
                    fg_has_violation = False
                    for bom in sfg_bom_items:
                        component = all_products_dict.get(bom.component_id)
                        sfg_stock = int(component.available_stock or 0) if component else 0
                        tally_done = bom.component_id in tally_done_sfg_ids
                        has_batch = bom.component_id in batched_sfg_ids
                        
                        if sfg_stock > 0 or tally_done:
                            continue
                            
                        link = sfg_link_map.get(bom.component_id)
                        
                        if not has_batch:
                            lock_reason = "no_batch"
                        else:
                            if link:
                                if not link.is_material_issued:
                                    lock_reason = "raw_material_pending"
                                elif not link.is_production_complete:
                                    lock_reason = "production_pending"
                                elif not link.is_extra_material_submitted:
                                    lock_reason = "extra_material_pending"
                                else:
                                    lock_reason = "tally_pending"
                            else:
                                lock_reason = "tally_pending"

                        lock_violations.append({
                            "fg_sku": fg_sku_code,
                            "fg_sku_id": sku_id,
                            "sfg_sku": component.sku if component else str(bom.component_id),
                            "sfg_sku_id": bom.component_id,
                            "sfg_name": component.name if component else "Unknown",
                            "available_stock": sfg_stock,
                            "lock_reason": lock_reason,
                        })
                        fg_has_violation = True

                    if fg_has_violation:
                        locked_fg_ids.add(sku_id)
                    else:
                        clean_fg_ids.add(sku_id)

            if lock_violations:
                # Build per-FG summary for the pre-flight dialog
                fg_summary = {}
                for v in lock_violations:
                    fg_summary.setdefault(v["fg_sku"], []).append(v)

                violation_summary = "; ".join(
                    f"{fg}: {', '.join(v['sfg_sku'] for v in issues)} ({[v['lock_reason'] for v in issues]})"
                    for fg, issues in fg_summary.items()
                )
                return APIResponse.respond(
                    {
                        "error": "SFG_BATCH_LOCK",
                        "message": f"Pre-flight check failed for {len(locked_fg_ids)} SKU(s). {violation_summary}",
                        "violations": lock_violations,
                        "locked_fg_ids": list(locked_fg_ids),
                        "ready_fg_ids": list(clean_fg_ids),
                    },
                    409,
                )
        # ─────────────────────────────────────────────────────────────────────

        # 1. Update the Parent Manufacturing Plan Status
        main_plan = ManufacturingPlan.query.get(plan_id)
        if main_plan:
            main_plan.status = "Processing"  # Change status to Processing

        # Generate Dispatch Number
        current_time = helpers.get_ist_now()
        date_str = (
            datetime.now().strftime("%Y%m%d")
            if isinstance(current_time, str)
            else current_time.strftime("%Y%m%d")
        )
        dispatch_no = f"DISP-{date_str}-{str(uuid.uuid4())[:4].upper()}"

        # Check if any SKU being dispatched is linked to a "Repair-Maintenance" ticket
        from core.models.Project.Ticket import Ticket

        is_repair_maintenance = False
        has_sfg = False
        from core.models.product.BOMMaterial import BOMMaterial
        
        # Pre-fetch data for the batch creation loop
        all_item_skus = [item.get("sku_id") for item in items_to_process if item.get("sku_id")]
        
        is_repair_maintenance = False
        has_sfg = False
        
        if all_item_skus:
            # Check repair maintenance links for all skus
            from core.models.Project.Ticket import Ticket
            repair_link = db.session.query(ManufacturingTicketLink).join(
                Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id
            ).filter(
                ManufacturingTicketLink.plan_id == plan_id,
                ManufacturingTicketLink.sku_id.in_(all_item_skus),
                db.or_(
                    Ticket.ticket_type == "Repair-Maintenance",
                    Ticket.ticket_type == "Repair & Maintenance",
                    Ticket.ticket_type.ilike("%repair%"),
                    Ticket.ticket_type.ilike("%maint%"),
                ),
            ).first()
            
            if repair_link:
                is_repair_maintenance = True
                
            # Pre-fetch all monthly items for the skus
            monthly_items_dict = {
                mi.sku_id: mi for mi in ManufacturingPlanItem.query.filter(
                    ManufacturingPlanItem.plan_id == plan_id,
                    ManufacturingPlanItem.sku_id.in_(all_item_skus)
                ).all()
            }
            
            # Identify SFGs
            for sku_id in all_item_skus:
                if sku_id not in monthly_items_dict:
                    sfg_check = db.session.query(BOMMaterial).join(
                        ManufacturingPlanItem,
                        ManufacturingPlanItem.sku_id == BOMMaterial.parent_id
                    ).filter(
                        ManufacturingPlanItem.plan_id == plan_id,
                        BOMMaterial.component_id == sku_id
                    ).first()
                    if sfg_check:
                        has_sfg = True
                        break

        # Also check if the manufacturing plan as a whole is linked to a Repair ticket
        if not is_repair_maintenance:
            from core.models.Project.Ticket import Ticket
            any_repair_link = db.session.query(ManufacturingTicketLink).join(
                Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id
            ).filter(
                ManufacturingTicketLink.plan_id == plan_id,
                db.or_(
                    Ticket.ticket_type == "Repair-Maintenance",
                    Ticket.ticket_type == "Repair & Maintenance",
                    Ticket.ticket_type.ilike("%repair%"),
                    Ticket.ticket_type.ilike("%maint%"),
                ),
            ).first()
            if any_repair_link:
                is_repair_maintenance = True

        # Check plan name, custom daily plan name, or explicit batch_type
        if not is_repair_maintenance:
            if main_plan and main_plan.plan_name:
                p_name = main_plan.plan_name.lower().strip()
                if "repair" in p_name or "r&m" in p_name or "maint" in p_name:
                    is_repair_maintenance = True
            if custom_plan_name:
                c_name = custom_plan_name.lower().strip()
                if "repair" in c_name or c_name.startswith("r&m") or "r&m" in c_name or "maint" in c_name:
                    is_repair_maintenance = True
            payload_batch_type = data.get("batch_type")
            if payload_batch_type and ("repair" in payload_batch_type.lower() or "r&m" in payload_batch_type.lower()):
                is_repair_maintenance = True

        # 1. Determine Batch Type based on repair check, SFG, payload, or custom name
        batch_type_str = "normal"
        if is_repair_maintenance:
            batch_type_str = "repair & maintance"
        elif any(
            i.get("is_sfg", False) for i in items_to_process
        ) or (custom_plan_name and custom_plan_name.lower().startswith("sfg")):
            batch_type_str = "SFG"
        elif data.get("batch_type"):
            batch_type_str = data.get("batch_type")

        # 2. Create the Daily Plan (Level 1)
        new_dispatch = ProductionDispatch(
            plan_id=plan_id,
            dispatch_no=dispatch_no,
            daily_plan_name=custom_plan_name,
            status="Open",
            batch_type=batch_type_str,
            created_by=user_id,
        )
        db.session.add(new_dispatch)
        db.session.flush()  # Generates new_dispatch.id

        processed_count = 0

        # Optimization: Pre-fetch Ticket links and BOMs and MRAs
        all_unassigned_links = ManufacturingTicketLink.query.filter(
            ManufacturingTicketLink.plan_id == plan_id,
            ManufacturingTicketLink.sku_id.in_(all_item_skus),
            ManufacturingTicketLink.daily_plan_id == None
        ).order_by(ManufacturingTicketLink.id.asc()).all()
        
        unassigned_link_map = {}
        for link in all_unassigned_links:
            unassigned_link_map.setdefault(link.sku_id, []).append(link)
            
        all_any_links = {
            link.sku_id: link for link in ManufacturingTicketLink.query.filter(
                ManufacturingTicketLink.plan_id == plan_id,
                ManufacturingTicketLink.sku_id.in_(all_item_skus)
            ).all()
        }
        
        # Pre-calculate already assigned sums
        already_assigned_query = db.session.query(
            ManufacturingTicketLink.ticket_id,
            ManufacturingTicketLink.sku_id,
            db.func.coalesce(db.func.sum(ManufacturingTicketLink.qty), 0.0)
        ).filter(
            ManufacturingTicketLink.plan_id == plan_id,
            ManufacturingTicketLink.sku_id.in_(all_item_skus),
            ManufacturingTicketLink.daily_plan_id.isnot(None)
        ).group_by(ManufacturingTicketLink.ticket_id, ManufacturingTicketLink.sku_id).all()
        
        already_assigned_map = {(row[0], row[1]): row[2] for row in already_assigned_query}
        
        # Pre-fetch BOMs for all SKUs
        all_approved_products = {p.id: p for p in Product.query.filter(Product.id.in_(all_item_skus), Product.is_bom_approved == True).all()}
        all_boms = BOMMaterial.query.filter(BOMMaterial.parent_id.in_(all_item_skus)).all()
        bom_materials_map = {}
        for bom in all_boms:
            bom_materials_map.setdefault(bom.parent_id, []).append(bom)
            
        all_mras = ManufacturingPlanMRA.query.filter(ManufacturingPlanMRA.plan_id == plan_id, ManufacturingPlanMRA.parent_product_id.in_(all_item_skus)).all()
        mra_map = {}
        for mra in all_mras:
            mra_map.setdefault(mra.parent_product_id, []).append(mra)
            
        # 🚀 NEW: Pre-fetch SFG data for parent tickets
        sfg_data_map = {}
        if all_item_skus:
            sfg_data_query = db.session.query(BOMMaterial, ManufacturingTicketLink).join(
                ManufacturingPlanItem, ManufacturingPlanItem.sku_id == BOMMaterial.parent_id
            ).join(
                ManufacturingTicketLink,
                db.and_(
                    ManufacturingTicketLink.plan_id == plan_id,
                    ManufacturingTicketLink.sku_id == BOMMaterial.parent_id
                )
            ).filter(
                ManufacturingPlanItem.plan_id == plan_id,
                BOMMaterial.component_id.in_(all_item_skus)
            ).all()
            for bom, link in sfg_data_query:
                sfg_data_map[bom.component_id] = (bom, link)

        # 3. Loop through selected SKUs (Level 2)
        for item in items_to_process:
            sku_id = item.get("sku_id")
            batch_qty = float(item.get("batch_qty", 0))

            if not sku_id or batch_qty <= 0:
                continue

            monthly_item = monthly_items_dict.get(sku_id)

            is_sfg_item = False
            parent_ticket_id_for_sfg = None
            if not monthly_item:
                sfg_data = sfg_data_map.get(sku_id)
                if not sfg_data:
                    continue
                is_sfg_item = True
                parent_ticket_id_for_sfg = sfg_data[1].ticket_id if sfg_data[1] else None

            # Create the Manifest Item
            manifest_item = DispatchManifest(
                dispatch_id=new_dispatch.id,
                product_id=sku_id,
                planned_qty=batch_qty,
                status="Pending",
            )
            db.session.add(manifest_item)
            db.session.flush()

            ticket_links = unassigned_link_map.get(sku_id, [])

            remaining_qty = batch_qty
            for link in ticket_links:
                if remaining_qty <= 0:
                    break

                already_assigned = already_assigned_map.get((link.ticket_id, sku_id), 0.0)
                link_target_qty = max(0.0, (link.Adjusted_batch_qty or 0.0) - already_assigned)
                
                if link_target_qty <= 0:
                    continue

                if remaining_qty >= (link_target_qty - 0.001):
                    link.daily_plan_id = new_dispatch.id
                    if not link.batch_created_at:
                        link.batch_created_at = helpers.get_ist_now()
                    link.qty = link_target_qty
                    remaining_qty = max(0.0, remaining_qty - link_target_qty)
                    already_assigned_map[(link.ticket_id, sku_id)] = already_assigned + link_target_qty
                else:
                    leftover_qty = link_target_qty - remaining_qty
                    link.daily_plan_id = new_dispatch.id
                    if not link.batch_created_at:
                        link.batch_created_at = helpers.get_ist_now()
                    link.qty = remaining_qty

                    if leftover_qty > 0.01:
                        leftover_link = ManufacturingTicketLink(
                            plan_id=link.plan_id,
                            ticket_id=link.ticket_id,
                            sku_id=link.sku_id,
                            qty=None,
                            Adjusted_batch_qty=link.Adjusted_batch_qty,
                            bom_updated_procure=link.bom_updated_procure,
                            bom_updated_tally=link.bom_updated_tally,
                            tally_entry_complete=link.tally_entry_complete,
                            is_qc_complete=link.is_qc_complete,
                            is_vinculum_updated=link.is_vinculum_updated,
                            daily_plan_id=None,
                        )
                        db.session.add(leftover_link)

                    remaining_qty = 0.0

            if remaining_qty > 0:
                if is_sfg_item:
                    sfg_link = ManufacturingTicketLink(
                        plan_id=plan_id,
                        ticket_id=parent_ticket_id_for_sfg,
                        sku_id=sku_id,
                        qty=remaining_qty,
                        Adjusted_batch_qty=remaining_qty,
                        bom_updated_procure="Completed",
                        bom_updated_tally="Completed",
                        tally_entry_complete=False,
                        is_qc_complete=False,
                        is_vinculum_updated=False,
                        daily_plan_id=new_dispatch.id,
                        batch_created_at=helpers.get_ist_now(),
                        is_material_issued=False,
                        is_production_complete=False,
                        is_extra_material_submitted=False,
                    )
                    db.session.add(sfg_link)
                else:
                    any_link = all_any_links.get(sku_id)
                    if any_link:
                        new_link = ManufacturingTicketLink(
                            plan_id=any_link.plan_id,
                            ticket_id=any_link.ticket_id,
                            sku_id=any_link.sku_id,
                            qty=remaining_qty,
                            Adjusted_batch_qty=any_link.Adjusted_batch_qty,
                            bom_updated_procure=any_link.bom_updated_procure,
                            bom_updated_tally=any_link.bom_updated_tally,
                            tally_entry_complete=any_link.tally_entry_complete,
                            is_qc_complete=any_link.is_qc_complete,
                            is_vinculum_updated=any_link.is_vinculum_updated,
                            daily_plan_id=new_dispatch.id,
                            batch_created_at=helpers.get_ist_now(),
                        )
                        db.session.add(new_link)

            # 4. Create Material Issue Lines (Level 3)
            product = all_approved_products.get(sku_id)
            if product:
                bom_materials = bom_materials_map.get(sku_id, [])
                for bom in bom_materials:
                    theoretical_qty = bom.qty_per_unit * batch_qty
                    issue_line = MaterialIssueLine(
                        manifest_id=manifest_item.id,
                        parent_id=sku_id,
                        component_id=bom.component_id,
                        theoretical_req_qty=theoretical_qty,
                        issued_qty=0.0,
                        returned_qty=0.0,
                        line_status="allocated",
                    )
                    db.session.add(issue_line)
            else:
                mra_requirements = mra_map.get(sku_id, [])
                for mra in mra_requirements:
                    divisor = (
                        monthly_item.batch_adjusted_qty
                        if monthly_item and monthly_item.batch_adjusted_qty > 0
                        else 1
                    )
                    theoretical_qty = (mra.required_qty / divisor) * batch_qty
                    issue_line = MaterialIssueLine(
                        manifest_id=manifest_item.id,
                        parent_id=sku_id,
                        component_id=mra.component_id,
                        theoretical_req_qty=theoretical_qty,
                        issued_qty=0.0,
                        returned_qty=0.0,
                        line_status="allocated",
                    )
                    db.session.add(issue_line)

            processed_count += 1

            processed_count += 1

        if processed_count == 0:
            db.session.rollback()
            return APIResponse.respond({"error": "No valid items processed"}, 400)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"Daily Plan {custom_plan_name} created and plan status updated.",
                "dispatch_id": new_dispatch.id,
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/list-production-dispatches", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def list_production_dispatches(user_id, user_role):
    try:
        from sqlalchemy.orm import joinedload

        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        # Fetching all dispatch folders with eager loading to prevent N+1 queries
        query = ProductionDispatch.query.join(ManufacturingPlan).options(
            joinedload(ProductionDispatch.plan),
            joinedload(ProductionDispatch.manifest_items).joinedload(
                DispatchManifest.product
            ),
        )
        if location:
            query = query.filter(ManufacturingPlan.location == location)

        dispatches = query.order_by(ProductionDispatch.created_at.desc()).all()
        print(f"DEBUG: location={location}, count={len(dispatches)}", flush=True)

        results = []
        for d in dispatches:
            sku_count = len(d.manifest_items)
            preview_images = [
                safe_image_url(m.product.image_url)
                for m in d.manifest_items[:3]
                if m.product
            ]

            # Extract all SKUs and Names for global search filtering
            manifest_skus = [m.product.sku for m in d.manifest_items if m.product]
            manifest_sku_names = [m.product.name for m in d.manifest_items if m.product]

            results.append(
                {
                    "id": d.id,
                    "dispatch_no": d.dispatch_no,
                    "plan_id": d.plan_id,
                    "plan_name": d.plan.plan_name if d.plan else "N/A",
                    "status": d.status,
                    "batch_type": d.batch_type or "normal",
                    "sku_count": sku_count,
                    "preview_images": preview_images,
                    "manifest_skus": manifest_skus,  # Used for SKU search
                    "manifest_sku_names": manifest_sku_names,  # Used for name search
                    "created_at": (
                        d.created_at.strftime("%Y-%m-%d %H:%M")
                        if hasattr(d.created_at, "strftime")
                        else d.created_at
                    ),
                }
            )

        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/get-dispatch-details/<int:dispatch_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_dispatch_details(user_id, user_role, dispatch_id):
    try:
        # 1. Fetch the Top-Level Dispatch (The Folder)
        dispatch = db.session.get(ProductionDispatch, dispatch_id)
        if not dispatch:
            return APIResponse.respond({"error": "Dispatch folder not found"}, 404)

        # 2. Fetch all SKUs (Manifest Items) in this dispatch
        manifests = DispatchManifest.query.filter_by(dispatch_id=dispatch_id).all()
        print(f"Found {len(manifests)} manifest items for Dispatch ID {dispatch_id}")

        sku_list = []
        for sku in manifests:
            # --- Safety Check for Product ---
            if not sku.product:
                print(
                    f"CRITICAL: Manifest ID {sku.id} points to missing Product ID {sku.product_id}"
                )
                continue  # Skip or handle orphaned manifest records

            # 3. Fetch Material Lines for each SKU (Level 3)
            material_lines = []
            for line in sku.material_lines:
                # 🚀 SAFETY CHECK: Prevent 'NoneType' has no attribute 'sku'
                if line.component:
                    c_sku = line.component.sku
                    c_name = line.component.name
                    c_img = safe_image_url(line.component.image_url)
                    c_uom = line.component.unit_of_measure or "Nos"
                else:
                    # Fallback data so the UI doesn't break
                    c_sku = "MISSING"
                    c_name = f"Unknown Component (ID: {line.component_id})"
                    c_img = None
                    c_uom = "Nos"

                required = line.theoretical_req_qty or 0
                issued = line.issued_qty or 0
                returned = line.returned_qty or 0
                extra_issued = getattr(line, "extra_issued_qty", 0.0) or 0.0
                extra_returned = getattr(line, "extra_returned_qty", 0.0) or 0.0

                # 🧮 Calculations
                actual_consumption = issued - returned
                variance = actual_consumption - required

                material_lines.append(
                    {
                        "line_id": line.id,
                        "component_sku": c_sku,
                        "component_name": c_name,
                        "component_image": c_img,
                        "required": required,
                        "issued": issued,
                        "returned": returned,
                        "extra_issued": extra_issued,
                        "extra_returned": extra_returned,
                        "actual_consumption": actual_consumption,
                        "variance": variance,
                        "uom": c_uom,
                        "status": line.line_status,
                        "tally_issue_voucher_no": getattr(line, "tally_issue_voucher_no", None),
                        "tally_issue_voucher_added_at": (
                            line.tally_issue_voucher_added_at.strftime("%Y-%m-%d %H:%M")
                            if getattr(line, "tally_issue_voucher_added_at", None) else None
                        ),
                        "tally_issue_voucher_added_by": (
                            (line.tally_issue_user.name or line.tally_issue_user.email.split("@")[0])
                            if getattr(line, "tally_issue_user", None) else None
                        ),
                        "tally_return_voucher_no": getattr(line, "tally_return_voucher_no", None),
                        "tally_return_voucher_added_at": (
                            line.tally_return_voucher_added_at.strftime("%Y-%m-%d %H:%M")
                            if getattr(line, "tally_return_voucher_added_at", None) else None
                        ),
                        "tally_return_voucher_added_by": (
                            (line.tally_return_user.name or line.tally_return_user.email.split("@")[0])
                            if getattr(line, "tally_return_user", None) else None
                        ),
                    }
                )

            sku_list.append(
                {
                    "manifest_id": sku.id,
                    "dispatch_id": dispatch_id,
                    "product_name": sku.product.name,
                    "product_sku": sku.product.sku,
                    "product_image": safe_image_url(sku.product.image_url),
                    "planned_qty": sku.planned_qty,
                    "status": sku.status,
                    "materials": material_lines,
                }
            )

        return APIResponse.respond(
            {
                "dispatch_info": {
                    "id": dispatch.id,
                    "dispatch_no": dispatch.dispatch_no,
                    "status": dispatch.status,
                    "batch_type": dispatch.batch_type,
                    "plan_name": dispatch.plan.plan_name if dispatch.plan else "N/A",
                    "created_at": (
                        dispatch.created_at.strftime("%Y-%m-%d %H:%M")
                        if dispatch.created_at
                        else None
                    ),
                },
                "manifest_items": sku_list,
            },
            200,
        )

    except Exception as e:
        # Logging the exact line and error for faster debugging
        import traceback

        print(f"DATABASE ERROR at get_dispatch_details: {str(e)}")
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/update-material-allocation", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def update_material_allocation(user_id, user_role):
    data = request.get_json()
    manifest_id = data.get("manifest_id")
    allocations = data.get("allocations", [])

    if not manifest_id:
        return APIResponse.respond({"error": "Manifest ID is required"}, 400)

    try:
        # 1. Update individual material lines
        for entry in allocations:
            line_id = entry.get("line_id")
            issued_val = entry.get("issued_qty")
            returned_val = entry.get("returned_qty")
            extra_issued_val = entry.get("extra_issued_qty")
            extra_returned_val = entry.get("extra_returned_qty")

            line = db.session.get(MaterialIssueLine, line_id)
            if line:
                if issued_val is not None:
                    line.issued_qty = float(issued_val)
                    line.added_at = helpers.get_ist_now()

                if returned_val is not None:
                    line.returned_qty = float(returned_val)
                    line.returned_at = helpers.get_ist_now()

                if extra_issued_val is not None:
                    line.extra_issued_qty = float(extra_issued_val)

                if extra_returned_val is not None:
                    line.extra_returned_qty = float(extra_returned_val)

                # Calculate derived values
                issued = line.issued_qty or 0.0
                returned = line.returned_qty or 0.0
                line.actual_consumption = issued - returned
                line.wastage_variance = (
                    line.actual_consumption - line.theoretical_req_qty
                )

                # Update line status
                if line.returned_qty is not None and line.returned_qty >= 0:
                    line.line_status = "returned"
                elif (line.issued_qty or 0.0) > 0 or (line.extra_issued_qty or 0.0) > 0:
                    line.line_status = "issued"

        # 2. Update Manifest Status logic
        manifest = db.session.get(DispatchManifest, manifest_id)
        if manifest:
            all_lines = MaterialIssueLine.query.filter_by(manifest_id=manifest_id).all()

            # Checks for Dashboard Sync
            is_fully_issued = (
                any((l.issued_qty or 0) > 0 or (l.extra_issued_qty or 0) > 0 for l in all_lines) if all_lines else False
            )
            # Check if returns are done for every line that was issued
            is_fully_returned = (
                all(l.returned_qty >= 0 for l in all_lines) if all_lines else False
            )
            is_any_returned = any(l.returned_qty >= 0 for l in all_lines)

            # Update Internal Manifest Status
            if is_fully_issued and is_fully_returned:
                manifest.status = "issued_started"

            elif is_fully_issued:
                manifest.status = "issued_completed"
            elif is_any_returned:
                manifest.status = "partially_returned"

            # 3. Sync to ManufacturingTicketLink (Dashboard Checklist)
            links = ManufacturingTicketLink.query.filter_by(
                daily_plan_id=manifest.dispatch_id, sku_id=manifest.product_id
            ).all()

            for link in links:
                # Checkbox: Material Issued
                link.is_material_issued = is_fully_issued

                # Logic for Issued Qty
                if is_fully_issued:
                    link.issued_qty = link.qty

        db.session.commit()
        return APIResponse.respond(
            {"message": "Inventory and Dashboard synced successfully"}, 200
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/get-plan-batches/<int:plan_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_plan_batches(user_id, user_role, plan_id):
    try:
        # Fetch dispatches linked to this plan
        batches = (
            ProductionDispatch.query.filter_by(plan_id=plan_id)
            .order_by(ProductionDispatch.created_at.desc())
            .all()
        )

        results = []
        for b in batches:
            results.append(
                {
                    "id": b.id,
                    "dispatch_no": b.dispatch_no,
                    "daily_plan_name": b.daily_plan_name or "Unnamed Batch",
                    "status": b.status,
                    "sku_count": len(b.manifest_items),
                    "created_at": b.created_at.strftime("%Y-%m-%d %H:%M"),
                }
            )

        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/get-batch-skus-for-allocation", methods=["GET"])
@check_jwt
@role_required([1, 2, 7])
def get_batch_skus_for_allocation(user_id, user_role):
    try:
        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        query = (
            DispatchManifest.query.join(ProductionDispatch)
            .join(ManufacturingPlan)
            .filter(ProductionDispatch.status != "closed")
        )
        if location:
            query = query.filter(ManufacturingPlan.location == location)

        active_manifests = query.order_by(ProductionDispatch.created_at.desc()).all()

        unique_sku_ids = list(set([m.product_id for m in active_manifests]))
        assigned_totals_map = {}
        if unique_sku_ids:
            totals = (
                db.session.query(
                    ProductionTask.sku_id, db.func.sum(ProductionTask.assigned_qty)
                )
                .filter(
                    ProductionTask.sku_id.in_(unique_sku_ids),
                    ProductionTask.work_type == "production",
                    ProductionTask.ticket_id == None,
                )
                .group_by(ProductionTask.sku_id)
                .all()
            )
            assigned_totals_map = {row[0]: (row[1] or 0) for row in totals}

        grouped_data = {}

        for m in active_manifests:
            sku_code = m.product.sku
            sku_id = m.product_id

            # Initialize SKU group if not present
            if sku_code not in grouped_data:
                total_assigned_to_karigars = assigned_totals_map.get(sku_id, 0)

                grouped_data[sku_code] = {
                    "sku_id": sku_id,
                    "sku_code": sku_code,
                    "product_name": m.product.name,
                    "image_url": safe_image_url(m.product.image_url),
                    "total_planned": 0,
                    "total_completed": 0,  # Total produced across all batches
                    "total_assigned": total_assigned_to_karigars,
                    "current_stock": m.product.available_stock
                    or 0,  # Real-time stock from Product table
                    "batches": [],
                }

            # Batch-specific progress
            # 'produced_qty' is what's actually finished in this batch
            grouped_data[sku_code]["total_planned"] += m.planned_qty
            grouped_data[sku_code]["total_completed"] += m.produced_qty or 0

            batch_type = m.dispatch_header.batch_type if m.dispatch_header else "normal"
            if batch_type == "SFG":
                grouped_data[sku_code]["is_sfg"] = True

            grouped_data[sku_code]["batches"].append(
                {
                    "manifest_id": m.id,
                    "dispatch_no": m.dispatch_header.dispatch_no,
                    "daily_plan_name": m.dispatch_header.daily_plan_name,
                    "batch_type": batch_type,
                    "created_at": (
                        m.dispatch_header.created_at.strftime("%d-%m-%Y")
                        if m.dispatch_header.created_at
                        else "N/A"
                    ),
                    "planned_qty": m.planned_qty,
                    "completed_qty": m.produced_qty or 0,
                    "remaining_to_assign": max(
                        0, m.planned_qty - (m.produced_qty or 0)
                    ),  # Logic for the cell badge
                }
            )

        # 3. Filter out SKUs where all work is done
        final_results = []
        for sku_code, data in grouped_data.items():
            # Total remaining across all active batches for this SKU
            data["total_remaining"] = max(
                0, data["total_planned"] - data["total_completed"]
            )

            if data["total_remaining"] > 0:
                final_results.append(data)

        return APIResponse.respond(final_results, 200)

    except Exception as e:
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/scan-and-issue-material", methods=["POST"])
@check_jwt
@role_required([1, 2, 8, 7, 3, 4])
def scan_and_issue_material(user_id, user_role):
    try:
        data = request.get_json()
        # Clean the input: treat the scanned value as the SKU
        scanned_val = data.get("barcode", "")
        sku_to_find = str(scanned_val).strip()
        manifest_id = data.get("manifest_id")

        if not sku_to_find or not manifest_id:
            return APIResponse.respond({"message": "SKU and Manifest ID required"}, 400)

        # 1. Identify the Material using the SKU column
        # Use ilike and trim to make it case-insensitive and ignore accidental trailing spaces in the DB
        from sqlalchemy import func

        material = Product.query.filter(
            func.trim(Product.sku).ilike(sku_to_find)
        ).first()

        if not material:
            print(f"DEBUG: SKU '{sku_to_find}' not found in Product table.")
            return APIResponse.respond(
                {"message": f"SKU '{sku_to_find}' not recognized in database."}, 404
            )



        # 2. Identify the Finished Good Batch (Manifest)
        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"message": "Target SKU Batch not found"}, 404)

        # 3. Upsert into MaterialIssueLine
        # Check if this component is already linked to this specific manifest
        line = MaterialIssueLine.query.filter_by(
            manifest_id=manifest_id, component_id=material.id
        ).first()

        if not line:
            line = MaterialIssueLine(
                manifest_id=manifest_id,
                parent_id=manifest.product_id,
                component_id=material.id,
                theoretical_req_qty=0.0,  # Placeholder for BOM calculation
                line_status="scanned",
                added_by=user_id,
            )
            db.session.add(line)
        else:
            line.line_status = "scanned"

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Material {material.sku} linked successfully",
                "line_details": {
                    "id": line.id,
                    "material_name": material.name,
                    "material_sku": material.sku,
                    "uom": material.unit_of_measure,
                    "theoretical": line.theoretical_req_qty,
                },
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()  # Helps see the exact line of failure in logs
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/sync-batch-bom", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 8, 7, 3, 4])
def sync_batch_bom(user_id, user_role):
    """
    Synchronizes the live Bill of Materials (BOM) data with the batch allocations.
    Updates BOM targets (theoretical_req_qty), adds newly introduced components,
    and removes or zeros out deleted components.

    Accepts:
    - manifest_id: To sync a specific SKU manifest
    - dispatch_id: To sync all SKUs in a daily batch / dispatch
    """
    try:
        data = request.get_json() or {}
        manifest_id = data.get("manifest_id")
        dispatch_id = data.get("dispatch_id")

        if not manifest_id and not dispatch_id:
            return APIResponse.respond(
                {"error": "Either manifest_id or dispatch_id is required."}, 400
            )

        manifests_to_process = []
        if manifest_id:
            manifest = db.session.get(DispatchManifest, int(manifest_id))
            if not manifest:
                return APIResponse.respond({"error": f"Manifest ID {manifest_id} not found."}, 404)
            manifests_to_process.append(manifest)
        elif dispatch_id:
            dispatch = db.session.get(ProductionDispatch, int(dispatch_id))
            if not dispatch:
                return APIResponse.respond({"error": f"Dispatch ID {dispatch_id} not found."}, 404)
            manifests_to_process = DispatchManifest.query.filter_by(dispatch_id=int(dispatch_id)).all()
            if not manifests_to_process:
                return APIResponse.respond({"error": "No SKU manifests found in this batch."}, 404)

        total_updated = 0
        total_added = 0
        total_removed = 0
        sku_reports = []

        for manifest in manifests_to_process:
            if manifest.status == "issued_completed":
                sku_reports.append({
                    "manifest_id": manifest.id,
                    "sku": manifest.product.sku if manifest.product else f"ID {manifest.product_id}",
                    "status": "skipped_locked",
                    "message": "Manifest issuance is locked/completed."
                })
                continue

            product_id = manifest.product_id
            planned_qty = float(manifest.planned_qty or 0.0)
            product = manifest.product or db.session.get(Product, product_id)
            sku_label = product.sku if product else f"ID {product_id}"

            # 1. Fetch Live BOM entries
            # Primary: BOMMaterial table
            live_boms = (
                BOMMaterial.query.filter_by(parent_id=product_id)
                .options(joinedload(BOMMaterial.component))
                .all()
            )

            # Fallback: ManufacturingPlanMRA if BOMMaterial not yet configured
            live_bom_dict = {}
            if live_boms:
                for b in live_boms:
                    if not b.component:
                        continue
                    live_bom_dict[b.component_id] = {
                        "component_id": b.component_id,
                        "qty_per_unit": float(b.qty_per_unit or 0.0),
                        "sku": b.component.sku,
                        "name": b.component.name,
                        "uom": b.uom or b.component.unit_of_measure or "Nos",
                    }
            else:
                # Check MRA table
                plan_id = manifest.dispatch_header.plan_id if manifest.dispatch_header else None
                if plan_id:
                    monthly_item = ManufacturingPlanItem.query.filter_by(
                        plan_id=plan_id, sku_id=product_id
                    ).first()
                    divisor = (
                        float(monthly_item.batch_adjusted_qty)
                        if (monthly_item and monthly_item.batch_adjusted_qty and monthly_item.batch_adjusted_qty > 0)
                        else 1.0
                    )
                    mras = (
                        ManufacturingPlanMRA.query.filter_by(
                            plan_id=plan_id, parent_product_id=product_id
                        )
                        .options(joinedload(ManufacturingPlanMRA.component))
                        .all()
                    )
                    for mra in mras:
                        if not mra.component:
                            continue
                        per_unit = float(mra.required_qty or 0.0) / divisor
                        live_bom_dict[mra.component_id] = {
                            "component_id": mra.component_id,
                            "qty_per_unit": per_unit,
                            "sku": mra.component.sku,
                            "name": mra.component.name,
                            "uom": mra.excel_uom or mra.component.unit_of_measure or "Nos",
                        }

            if not live_bom_dict:
                sku_reports.append({
                    "manifest_id": manifest.id,
                    "sku": sku_label,
                    "status": "no_bom_found",
                    "message": "No active BOM or MRA items found for this SKU."
                })
                continue

            # 2. Existing lines for this manifest
            existing_lines = MaterialIssueLine.query.filter_by(manifest_id=manifest.id).all()
            existing_by_comp = {}
            for l in existing_lines:
                existing_by_comp.setdefault(l.component_id, []).append(l)

            sku_updated = []
            sku_added = []
            sku_removed = []

            # 3A. Match & Update existing or add newly introduced components
            for comp_id, bom_info in live_bom_dict.items():
                expected_target = round(bom_info["qty_per_unit"] * planned_qty, 4)
                if comp_id in existing_by_comp:
                    lines = existing_by_comp[comp_id]
                    primary_line = lines[0]
                    curr_target = float(primary_line.theoretical_req_qty or 0.0)
                    if abs(curr_target - expected_target) > 0.0001:
                        primary_line.theoretical_req_qty = expected_target
                        primary_line.parent_id = product_id
                        actual = (primary_line.issued_qty or 0.0) - (primary_line.returned_qty or 0.0)
                        primary_line.actual_consumption = actual
                        primary_line.wastage_variance = actual - expected_target
                        primary_line.last_updated_at = helpers.get_ist_now()
                        sku_updated.append({
                            "component_sku": bom_info["sku"],
                            "component_name": bom_info["name"],
                            "old_target": curr_target,
                            "new_target": expected_target,
                        })
                        total_updated += 1
                else:
                    # New component added in live BOM
                    new_line = MaterialIssueLine(
                        manifest_id=manifest.id,
                        parent_id=product_id,
                        component_id=comp_id,
                        theoretical_req_qty=expected_target,
                        issued_qty=0.0,
                        returned_qty=0.0,
                        actual_consumption=0.0,
                        wastage_variance=-expected_target,
                        extra_issued_qty=0.0,
                        extra_returned_qty=0.0,
                        line_status="allocated",
                        added_by=user_id,
                        added_at=helpers.get_ist_now(),
                    )
                    db.session.add(new_line)
                    sku_added.append({
                        "component_sku": bom_info["sku"],
                        "component_name": bom_info["name"],
                        "target_qty": expected_target,
                    })
                    total_added += 1

            # 3B. Identify removed components
            for comp_id, lines in existing_by_comp.items():
                if comp_id not in live_bom_dict:
                    for line in lines:
                        # Safety: If this line was specifically marked as a classified WIP child, preserve it
                        if line.parent_id and line.parent_id != product_id and line.line_status == "classified":
                            continue

                        # Don't delete lines explicitly scanned on the fly
                        if line.line_status in ["scanned", "classified"]:
                            continue

                        has_activity = (
                            (line.issued_qty and line.issued_qty > 0)
                            or (line.returned_qty and line.returned_qty > 0)
                            or (line.extra_issued_qty and line.extra_issued_qty > 0)
                            or (line.extra_returned_qty and line.extra_returned_qty > 0)
                            or line.tally_issue_voucher_no
                            or line.tally_return_voucher_no
                        )
                        c_sku = line.component.sku if line.component else f"ID {comp_id}"
                        c_name = line.component.name if line.component else "Unknown"

                        if not has_activity:
                            db.session.delete(line)
                            sku_removed.append({
                                "component_sku": c_sku,
                                "component_name": c_name,
                                "action": "deleted",
                            })
                            total_removed += 1
                        else:
                            # Retain row for physical audit and vouchers, but reset target to 0
                            old_tgt = float(line.theoretical_req_qty or 0.0)
                            line.theoretical_req_qty = 0.0
                            actual = (line.issued_qty or 0.0) - (line.returned_qty or 0.0)
                            line.actual_consumption = actual
                            line.wastage_variance = actual
                            line.last_updated_at = helpers.get_ist_now()
                            sku_removed.append({
                                "component_sku": c_sku,
                                "component_name": c_name,
                                "old_target": old_tgt,
                                "new_target": 0.0,
                                "action": "target_zeroed",
                            })
                            total_removed += 1

            # Audit logging on manifest
            log_parts = []
            if sku_updated:
                log_parts.append(f"{len(sku_updated)} target(s) updated")
            if sku_added:
                log_parts.append(f"{len(sku_added)} component(s) added")
            if sku_removed:
                log_parts.append(f"{len(sku_removed)} component(s) removed/zeroed")

            if log_parts:
                manifest.add_log(f"BOM Synced: {', '.join(log_parts)}")

            sku_reports.append({
                "manifest_id": manifest.id,
                "sku": sku_label,
                "status": "synced",
                "updated": sku_updated,
                "added": sku_added,
                "removed": sku_removed,
                "changes_count": len(sku_updated) + len(sku_added) + len(sku_removed),
            })

        db.session.commit()

        total_changes = total_updated + total_added + total_removed
        return APIResponse.respond(
            {
                "message": (
                    f"BOM synchronization completed: {total_updated} target(s) updated, {total_added} added, {total_removed} removed."
                    if total_changes > 0
                    else "All components are already in sync with the live BOM."
                ),
                "total_changes": total_changes,
                "total_updated": total_updated,
                "total_added": total_added,
                "total_removed": total_removed,
                "sku_reports": sku_reports,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route(
    "/delete-material-issue-line/<int:line_id>", methods=["DELETE"]
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def delete_material_issue_line(user_id, user_role, line_id):
    try:
        line = db.session.get(MaterialIssueLine, line_id)
        if not line:
            return APIResponse.respond({"error": "Line not found"}, 404)

        if line.manifest_item and line.manifest_item.status == "issued_completed":
            return APIResponse.respond(
                {"error": "Cannot delete line from a locked manifest"}, 400
            )

        db.session.delete(line)
        db.session.commit()

        return APIResponse.respond(
            {"message": "Material issue line deleted successfully"}, 200
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/ledgers", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_mfg_plan_ledgers(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket
        from core.models.user.user import User

        req_user = User.query.get(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        ledgers = (
            db.session.query(
                ManufacturingTicketLink,
                ManufacturingPlan,
                Product,
                ProductionDispatch,
                DispatchManifest,
                Ticket,
            )
            .join(
                ManufacturingPlan,
                ManufacturingTicketLink.plan_id == ManufacturingPlan.id,
            )
            .join(Product, ManufacturingTicketLink.sku_id == Product.id)
            .join(Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id)
            .outerjoin(
                ProductionDispatch,
                ManufacturingTicketLink.daily_plan_id == ProductionDispatch.id,
            )
            # Match the manifest using the daily plan (dispatch) and the SKU
            .outerjoin(
                DispatchManifest,
                db.and_(
                    DispatchManifest.dispatch_id == ProductionDispatch.id,
                    DispatchManifest.product_id == Product.id,
                ),
            )
            .filter(
                db.or_(
                    ManufacturingTicketLink.is_material_issued == False,
                    ManufacturingTicketLink.is_production_complete == False,
                    ManufacturingTicketLink.is_qc_complete == False,
                    ManufacturingTicketLink.is_vinculum_updated == False,
                )
            )
            .filter(ManufacturingPlan.location == location)
            .filter(Ticket.ticket_type != "Repair-Maintenance")
            .order_by(ManufacturingTicketLink.created_at.desc())
            .all()
        )

        last_auto_transfer = (
            db.session.query(ManufacturingTicketLink.updated_at)
            .filter(ManufacturingTicketLink.auto_transfer == True)
            .order_by(ManufacturingTicketLink.updated_at.desc())
            .first()
        )
        last_auto_transfer_time = last_auto_transfer[0].isoformat() if last_auto_transfer and last_auto_transfer[0] else None

        link_ids = [link.id for link, _, _, _, _, _ in ledgers]
        links_with_tasks = set()
        ticket_sku_map = {}
        if link_ids:
            task_links = (
                db.session.query(ProductionTask.mfg_link_id)
                .filter(ProductionTask.mfg_link_id.in_(link_ids))
                .distinct()
                .all()
            )
            links_with_tasks = {r[0] for r in task_links if r[0] is not None}

            from core.models.Project.Ticket_sku import TicketSku

            ticket_sku_pairs = [
                (link.ticket_id, link.sku_id)
                for link, _, _, _, _, _ in ledgers
                if link.ticket_id and link.sku_id
            ]
            if ticket_sku_pairs:
                ticket_skus = (
                    db.session.query(TicketSku)
                    .filter(
                        db.tuple_(TicketSku.ticket_id, TicketSku.sku_id).in_(ticket_sku_pairs)
                    )
                    .all()
                )
                ticket_sku_map = {(ts.ticket_id, ts.sku_id): ts for ts in ticket_skus}

        result = []
        img_cache = {}
        for link, plan, product, dispatch, manifest, ticket in ledgers:
            raw_img_url = getattr(product, "image_url", None)
            if raw_img_url not in img_cache:
                img_cache[raw_img_url] = safe_image_url(raw_img_url) or getattr(
                    product, "main_image", None
                )
            img = img_cache[raw_img_url]

            # Determine overall SKU Status for the Ledger
            overall_status = "Pending"
            if manifest:
                if manifest.status == "completed":
                    overall_status = "Return Completed"
                elif manifest.status == "issued_completed":
                    overall_status = "Material Issued"
                elif manifest.status == "Issued_Started":
                    overall_status = "Issue in Progress"

            ts = ticket_sku_map.get((link.ticket_id, link.sku_id))
            ts_qty = ts.qty if ts else 0
            ts_sent = ts.sent_qty if ts else 0
            ts_completed = (
                ts.completion_qty if (ts and ts.completion_qty is not None) else 0
            )

            result.append(
                {
                    "id": link.id,
                    "ticket_id": link.ticket_id,
                    "plan_id": link.plan_id,
                    "manifest_id": manifest.id if manifest else None,
                    "plan_name": plan.plan_name,
                    "daily_plan_id": link.daily_plan_id,
                    "daily_plan_name": (
                        dispatch.daily_plan_name if dispatch else "Not Assigned"
                    ),
                    "sku_code": product.sku,
                    "sku_name": product.name,
                    "product_image": img,
                    "qty": link.qty,
                    "adjusted_batch_qty": link.Adjusted_batch_qty,
                    "ticket_qty": ts_qty,
                    "sent_qty": ts_sent,
                    "completion_qty": ts_completed,
                    "overall_status": overall_status,  # Use this for a badge in UI
                    "is_material_issued": link.is_material_issued,
                    "is_production_complete": link.is_production_complete,
                    "is_extra_material_submitted": link.is_extra_material_submitted,
                    "bom_updated_procure": link.bom_updated_procure,
                    "bom_updated_tally": link.bom_updated_tally,
                    "tally_production_entry": link.tally_entry_complete,
                    "is_qc_complete": link.is_qc_complete,
                    "is_vinculum_updated": link.is_vinculum_updated,
                    "issued_qty": link.issued_qty,
                    "completed_qty": link.completed_qty,
                    "batch_type": dispatch.batch_type if dispatch else "normal",
                    # main Product part
                    "is_Bom_Apporved_Procure": product.is_bom_approved,
                    "is_Bom_Apporved_tally": product.is_bom_updated_tally,
                    "has_tasks": link.id in links_with_tasks,
                    "auto_transfer": link.auto_transfer,
                    "is_locked": ticket.is_locked,
                    "has_variance": link.has_variance,
                    "is_variance_resolved": link.is_variance_resolved,
                    "lead_time_days": link.lead_time_days,
                    "variance_remarks": getattr(manifest, "variance_remarks", None) if manifest else None,
                }
            )

        return APIResponse.respond({"data": result, "last_auto_transfer_time": last_auto_transfer_time}, 200)
    except Exception as e:
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )


@Manufacturing_Plan_Routes.route(
    "/ledgers/completed", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_mfg_plan_completed_ledgers(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket
        from core.models.user.user import User

        req_user = User.query.get(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        ledgers = (
            db.session.query(
                ManufacturingTicketLink,
                ManufacturingPlan,
                Product,
                ProductionDispatch,
                DispatchManifest,
                Ticket,
            )
            .join(
                ManufacturingPlan,
                ManufacturingTicketLink.plan_id == ManufacturingPlan.id,
            )
            .join(Product, ManufacturingTicketLink.sku_id == Product.id)
            .join(Ticket, ManufacturingTicketLink.ticket_id == Ticket.project_id)
            .outerjoin(
                ProductionDispatch,
                ManufacturingTicketLink.daily_plan_id == ProductionDispatch.id,
            )
            # Match the manifest using the daily plan (dispatch) and the SKU
            .outerjoin(
                DispatchManifest,
                db.and_(
                    DispatchManifest.dispatch_id == ProductionDispatch.id,
                    DispatchManifest.product_id == Product.id,
                ),
            )
            .filter(
                ManufacturingTicketLink.is_material_issued == True,
                ManufacturingTicketLink.is_production_complete == True,
                ManufacturingTicketLink.is_qc_complete == True,
                ManufacturingTicketLink.is_vinculum_updated == True,
            )
            .filter(ManufacturingPlan.location == location)
            .filter(Ticket.ticket_type != "Repair-Maintenance")
            .order_by(ManufacturingTicketLink.created_at.desc())
            .all()
        )

        last_auto_transfer = (
            db.session.query(ManufacturingTicketLink.updated_at)
            .filter(ManufacturingTicketLink.auto_transfer == True)
            .order_by(ManufacturingTicketLink.updated_at.desc())
            .first()
        )
        last_auto_transfer_time = last_auto_transfer[0].isoformat() if last_auto_transfer and last_auto_transfer[0] else None

        from core.models.product.BOMMaterial import BOMMaterial
        bom_rows = (
            db.session.query(
                BOMMaterial.parent_id,
                BOMMaterial.component_id,
                BOMMaterial.qty_per_unit,
            )
            .all()
        )
        bom_dict = {}
        for p_id, c_id, qpu in bom_rows:
            bom_dict.setdefault(p_id, []).append({
                "component_id": c_id,
                "qty_per_unit": float(qpu) if qpu is not None else 1.0,
            })

        manifest_ids = [
            manifest.id for _, _, _, _, manifest, _ in ledgers if manifest and manifest.id
        ]
        manifest_material_map = {}
        if manifest_ids:
            from core.models.Worker.ProductionDailyPlan import MaterialIssueLine
            issue_lines = (
                db.session.query(
                    MaterialIssueLine.manifest_id,
                    MaterialIssueLine.component_id,
                    MaterialIssueLine.actual_consumption,
                )
                .filter(
                    MaterialIssueLine.manifest_id.in_(manifest_ids),
                    MaterialIssueLine.actual_consumption > 0,
                )
                .all()
            )
            for m_id, c_id, act in issue_lines:
                manifest_material_map.setdefault(m_id, {})[c_id] = float(act or 0)

        link_ids = [link.id for link, _, _, _, _, _ in ledgers]
        links_with_tasks = set()
        ticket_sku_map = {}
        if link_ids:
            task_links = (
                db.session.query(ProductionTask.mfg_link_id)
                .filter(ProductionTask.mfg_link_id.in_(link_ids))
                .distinct()
                .all()
            )
            links_with_tasks = {r[0] for r in task_links if r[0] is not None}

            from core.models.Project.Ticket_sku import TicketSku

            ticket_sku_pairs = [
                (link.ticket_id, link.sku_id)
                for link, _, _, _, _, _ in ledgers
                if link.ticket_id and link.sku_id
            ]
            if ticket_sku_pairs:
                ticket_skus = (
                    db.session.query(TicketSku)
                    .filter(
                        db.tuple_(TicketSku.ticket_id, TicketSku.sku_id).in_(ticket_sku_pairs)
                    )
                    .all()
                )
                ticket_sku_map = {(ts.ticket_id, ts.sku_id): ts for ts in ticket_skus}

        result = []
        img_cache = {}
        for link, plan, product, dispatch, manifest, ticket in ledgers:
            raw_img_url = getattr(product, "image_url", None)
            if raw_img_url not in img_cache:
                img_cache[raw_img_url] = safe_image_url(raw_img_url) or getattr(
                    product, "main_image", None
                )
            img = img_cache[raw_img_url]

            # Determine overall SKU Status for the Ledger
            overall_status = "Pending"
            if manifest:
                if manifest.status == "completed":
                    overall_status = "Return Completed"
                elif manifest.status == "issued_completed":
                    overall_status = "Material Issued"
                elif manifest.status == "Issued_Started":
                    overall_status = "Issue in Progress"

            ts = ticket_sku_map.get((link.ticket_id, link.sku_id))
            ts_qty = ts.qty if ts else 0
            ts_sent = ts.sent_qty if ts else 0
            ts_completed = (
                ts.completion_qty if (ts and ts.completion_qty is not None) else 0
            )

            total_theoretical = 0
            total_actual = 0
            variance_percentage = 0
            if manifest:
                actual_map = manifest_material_map.get(manifest.id, {})
                
                def get_theo_sum(p_id, parent_qty_to_make, visited=None):
                    if visited is None:
                        visited = set()
                    if p_id in visited:
                        return 0
                    visited.add(p_id)
                    t_sum = 0
                    for bom in bom_dict.get(p_id, []):
                        qpu = bom["qty_per_unit"]
                        theoretical = qpu * parent_qty_to_make
                        actual_used = actual_map.get(bom["component_id"], 0.0)
                        
                        t_sum += theoretical
                        
                        if bom["component_id"] in bom_dict:
                            shortfall = max(0.0, float(theoretical) - float(actual_used))
                            t_sum += get_theo_sum(bom["component_id"], shortfall, visited.copy())
                    return t_sum
                
                total_theoretical = get_theo_sum(manifest.product_id, manifest.planned_qty or 0.0)
                total_actual = sum(actual_map.values())
                
                if total_theoretical > 0:
                    variance_percentage = ((total_actual - total_theoretical) / total_theoretical) * 100
                elif total_actual > 0:
                    variance_percentage = 100

            result.append(
                {
                    "id": link.id,
                    "ticket_id": link.ticket_id,
                    "plan_id": link.plan_id,
                    "manifest_id": manifest.id if manifest else None,
                    "plan_name": plan.plan_name,
                    "daily_plan_id": link.daily_plan_id,
                    "daily_plan_name": (
                        dispatch.daily_plan_name if dispatch else "Not Assigned"
                    ),
                    "sku_code": product.sku,
                    "sku_name": product.name,
                    "product_image": img,
                    "qty": link.qty,
                    "adjusted_batch_qty": link.Adjusted_batch_qty,
                    "ticket_qty": ts_qty,
                    "sent_qty": ts_sent,
                    "completion_qty": ts_completed,
                    "overall_status": overall_status,  # Use this for a badge in UI
                    "is_material_issued": link.is_material_issued,
                    "is_production_complete": link.is_production_complete,
                    "is_extra_material_submitted": link.is_extra_material_submitted,
                    "bom_updated_procure": link.bom_updated_procure,
                    "bom_updated_tally": link.bom_updated_tally,
                    "tally_production_entry": link.tally_entry_complete,
                    "is_qc_complete": link.is_qc_complete,
                    "is_vinculum_updated": link.is_vinculum_updated,
                    "issued_qty": link.issued_qty,
                    "completed_qty": link.completed_qty,
                    "batch_type": dispatch.batch_type if dispatch else "normal",
                    # main Product part
                    "is_Bom_Apporved_Procure": product.is_bom_approved,
                    "is_Bom_Apporved_tally": product.is_bom_updated_tally,
                    "has_tasks": link.id in links_with_tasks,
                    "auto_transfer": link.auto_transfer,
                    "is_locked": ticket.is_locked,
                    "total_actual_consumption": total_actual,
                    "total_variance_percentage": variance_percentage,
                    "lead_time_days": link.lead_time_days,
                    "variance_remarks": getattr(manifest, "variance_remarks", None) if manifest else None,
                }
            )

        return APIResponse.respond({"data": result, "last_auto_transfer_time": last_auto_transfer_time}, 200)
    except Exception as e:
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )


@Manufacturing_Plan_Routes.route("/variance-remark", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def update_variance_remark(user_id, user_role):
    try:
        data = request.json
        print("Data varience ",data)
        manifest_id = data.get("manifest_id")
        remark = data.get("remark")

        if not manifest_id:
            return APIResponse.respond({"error": "Manifest ID is required"}, 400)

        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"error": "Manifest not found"}, 404)

        manifest.variance_remarks = remark
        
        # Set variance resolved on link
        link = ManufacturingTicketLink.query.filter_by(
            daily_plan_id=manifest.dispatch_id, sku_id=manifest.product_id
        ).first()
        if link:
            link.is_variance_resolved = True

        # Audit Log
        from core.models.user.user import User
        user = User.query.get(user_id)
        user_name = user.name if user else f"User {user_id}"
        manifest.add_log(f"Variance remark updated by {user_name}: {remark}")

        db.session.commit()
        return APIResponse.respond({"message": "Variance remark saved successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )

@Manufacturing_Plan_Routes.route("/reset-batch", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def reset_batch_manifest(user_id, user_role):
    try:
        data = request.json
        manifest_id = data.get("manifest_id")
        reason = data.get("reason")

        if not manifest_id or not reason:
            return APIResponse.respond({"error": "Manifest ID and reason are required"}, 400)

        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"error": "Manifest not found"}, 404)

        # Revert manifest to pending
        manifest.status = 'pending'
        manifest.variance_remarks = None
        
        # Reset ticket link if it exists
        link = ManufacturingTicketLink.query.filter_by(
            daily_plan_id=manifest.dispatch_id, sku_id=manifest.product_id
        ).first()

        if link:
            link.is_material_issued = False
        
            link.is_extra_material_submitted = False
            link.issued_qty = 0.0
            link.has_variance = False
            link.is_variance_resolved = False
            link.tally_entry_complete = False
            link.bom_updated_procure = "Pending"
            link.bom_updated_tally = "Pending"
            link.is_qc_complete = False
            link.is_vinculum_updated = False

        # Add audit log
        from core.models.user.user import User
        user = User.query.get(user_id)
        user_name = user.name if user else f"User {user_id}"
        manifest.add_log(f"Batch Reset triggered by {user_name}. Reason: {reason}")

        db.session.commit()
        return APIResponse.respond({"message": "Batch successfully reset to pending"}, 200)

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )

def _evaluate_manifest_variance(manifest, links):
    """Evaluates and updates the variance status on the ticket links based on +/- 5% threshold."""
    if not links:
        return
        
    actual_map = {line.component_id: line.actual_consumption for line in manifest.material_lines if line.actual_consumption}
    bom_entries = BOMMaterial.query.all()
    bom_dict = {}
    for entry in bom_entries:
        bom_dict.setdefault(entry.parent_id, []).append(entry)
        
    def get_theo_sum(p_id, parent_qty_to_make, visited=None):
        if visited is None:
            visited = set()
        if p_id in visited:
            return 0
        visited.add(p_id)
        t_sum = 0
        for bom in bom_dict.get(p_id, []):
            qpu = bom.qty_per_unit or 1.0
            theoretical = qpu * parent_qty_to_make
            actual_used = actual_map.get(bom.component_id, 0.0)
            
            if bom.component_id in bom_dict:
                shortfall = max(0.0, float(theoretical) - float(actual_used))
                t_sum += (theoretical - shortfall)
                t_sum += get_theo_sum(bom.component_id, shortfall, visited.copy())
            else:
                t_sum += theoretical
        return t_sum

    total_theoretical = get_theo_sum(manifest.product_id, manifest.planned_qty or 0.0)
    total_actual = sum(actual_map.values())

    # If there is no BOM (theoretical=0), we cannot determine variance, so we assume None/False.
    if total_theoretical <= 0:
        for link in links:
            link.has_variance = False
            link.is_variance_resolved = False
        return

    variance_pct = ((total_actual - total_theoretical) / total_theoretical) * 100

    has_variance = False
    if variance_pct > 5.0 or variance_pct < -5.0:
        has_variance = True

    for link in links:
        link.has_variance = has_variance
        if not has_variance:
            link.is_variance_resolved = False

@Manufacturing_Plan_Routes.route("/update-manifest-status", methods=["POST"])
@check_jwt
def update_manifest_status(user_id, user_role):
    try:
        data = request.get_json()
        manifest_id = data.get("manifest_id")
        new_status = data.get("status")  # 'issued_completed' or 'completed'

        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"message": "Manifest not found"}, 404)

        manifest.status = new_status

        # If moving to issued_completed, we can also update the parent dispatch status
        if new_status == "issued_completed":
            manifest.dispatch_header.status = "Completed"
            manifest.dispatch_header.issued_at = helpers.get_ist_now()
            manifest.dispatch_header.issued_by = user_id

            # Sync to ManufacturingTicketLink (Dashboard Checklist)
            links = ManufacturingTicketLink.query.filter_by(
                daily_plan_id=manifest.dispatch_id, sku_id=manifest.product_id
            ).all()

            for link in links:
                link.is_material_issued = True
                link.is_extra_material_submitted = True
                link.issued_qty = link.qty or 0.0
                
            # Evaluate Variance upon lock
            _evaluate_manifest_variance(manifest, links)

        db.session.commit()
        return APIResponse.respond({"message": f"Status updated to {new_status}"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/bulk-auto-transfer", methods=["POST"])
@check_jwt
@role_required([1, 2, 8, 7, 3, 4])
def bulk_auto_transfer(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket
        from core.models.Project.Transfer import Transfer, TransferTicket

        data = request.get_json()
        link_ids = data.get("link_ids", [])
        
        if not link_ids:
            return APIResponse.respond({"error": "No items provided for transfer."}, 400)
            
        links = db.session.query(ManufacturingTicketLink).filter(ManufacturingTicketLink.id.in_(link_ids)).all()
        if not links:
            return APIResponse.respond({"error": "No valid items found."}, 404)
            
        # Group by ticket
        ticket_map = {}
        for link in links:
            if not link.is_production_complete:
                continue
            if link.auto_transfer:
                continue # Already transferred
                
            if link.ticket_id not in ticket_map:
                ticket_map[link.ticket_id] = []
            ticket_map[link.ticket_id].append(link)
            
        if not ticket_map:
            return APIResponse.respond({"error": "No eligible items for transfer found."}, 400)
            
        # Check locks and build payload
        tickets = db.session.query(Ticket).filter(Ticket.project_id.in_(list(ticket_map.keys()))).all()
        ticket_obj_map = {t.project_id: t for t in tickets}
        
        from core.models.Project.Ticket_sku import TicketSku
        ticket_skus = db.session.query(TicketSku).filter(TicketSku.ticket_id.in_(list(ticket_map.keys()))).all()
        ts_map = {(ts.ticket_id, ts.sku_id): ts for ts in ticket_skus}
        
        locked_tickets = []
        payload_by_ticket = {}
        processed_links = []
        
        for ticket_id, mfg_links in ticket_map.items():
            ticket = ticket_obj_map.get(ticket_id)
            if not ticket:
                continue
                
            if ticket.is_locked:
                locked_tickets.append(ticket.project_id)
                continue
                
            for link in mfg_links:
                ts = ts_map.get((ticket_id, link.sku_id))
                if not ts:
                    continue
                
                remaining_needed = max(0, ts.qty - (ts.completion_qty or 0))
                if remaining_needed <= 0:
                    # Ticket is already completed, skip it
                    continue
                    
                intended_qty = link.completed_qty or link.qty
                actual_sent_qty = min(intended_qty, remaining_needed)
                
                if ticket_id not in payload_by_ticket:
                    payload_by_ticket[ticket_id] = {}
                    
                payload_by_ticket[ticket_id][str(link.sku_id)] = {
                    "sent_qty": actual_sent_qty
                }
                processed_links.append(link)
                
        if not payload_by_ticket:
            return APIResponse.respond({"error": "All selected items belong to locked tickets and cannot be transferred."}, 400)
            
        # Generate one Draft Transfer
        new_transfer = Transfer(status="Draft", created_by=user_id, updated_by=user_id)
        db.session.add(new_transfer)
        db.session.flush() # To get ID
        
        for ticket_id, skus_payload in payload_by_ticket.items():
            tt = TransferTicket(
                transfer_id=new_transfer.id,
                ticket_id=ticket_id,
                skus_payload=skus_payload
            )
            db.session.add(tt)
            
        for link in processed_links:
            link.auto_transfer = True
            
        db.session.commit()
        
        message = f"Successfully created 1 Draft Transfer for {len(processed_links)} items."
        if locked_tickets:
            message += f" Skipped items from {len(locked_tickets)} locked tickets."
            
        return APIResponse.respond({"message": message}, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/force-complete-production", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 8, 7, 3, 4])  # Only Admins/Managers can Force Close
def force_complete_production(user_id, user_role):
    try:
        data = request.get_json()
        target_id = data.get("id")
        level = data.get("level")  # 'plan', 'batch', or 'manifest'
        now = helpers.get_ist_now()

        # --- LEVEL: MAIN MANUFACTURING PLAN ---
        if level == "plan":
            plan = db.session.get(ManufacturingPlan, target_id)
            plan.status = "closed"
            # Find all batches under this plan
            batches = ProductionDispatch.query.filter_by(plan_id=target_id).all()
            for b in batches:
                b.status = "Completed"
                b.closed_at = now
                # Find all manifests under each batch
                manifests = DispatchManifest.query.filter_by(dispatch_id=b.id).all()
                for m in manifests:
                    m.status = "Completed"

        # --- LEVEL: DAILY BATCH (DISPATCH) ---
        elif level == "batch":
            batch = db.session.get(ProductionDispatch, target_id)
            batch.status = "Completed"
            batch.closed_at = now
            manifests = DispatchManifest.query.filter_by(dispatch_id=target_id).all()
            for m in manifests:
                m.status = "Completed"

        # --- LEVEL: SKU MANIFEST ---
        elif level == "manifest":
            manifest = db.session.get(DispatchManifest, target_id)
            manifest.status = "Completed"

        # --- LEVEL: TICKET LINK (SKU) ---
        elif level == "link":
            link = db.session.get(ManufacturingTicketLink, target_id)
            if not link:
                return APIResponse.respond({"error": "Ticket link not found"}, 404)

            link.is_material_issued = True
            link.is_production_complete = True
            link.is_qc_complete = True
            link.is_vinculum_updated = True
            link.is_extra_material_submitted = True
            complete_mfg_ticket_link(link)
            link.completed_qty = (
                link.qty if link.qty is not None else (link.Adjusted_batch_qty or 0.0)
            )
            link.issued_qty = (
                link.qty if link.qty is not None else (link.Adjusted_batch_qty or 0.0)
            )

            # Find and complete all production tasks for this link
            tasks = ProductionTask.query.filter_by(mfg_link_id=link.id).all()
            for task in tasks:
                task.status = "completed"
                task.completed_qty = task.assigned_qty

                # Close any active task sessions
                active_sessions = TaskSession.query.filter_by(
                    task_id=task.id, status="active"
                ).all()
                for session in active_sessions:
                    session.status = "completed"
                    session.end_time = now
                    if session.start_time:
                        duration = now - session.start_time
                        session.total_seconds = int(duration.total_seconds())

            # Find and complete any associated DispatchManifest records
            if link.daily_plan_id:
                manifests = DispatchManifest.query.filter_by(
                    dispatch_id=link.daily_plan_id, product_id=link.sku_id
                ).all()
                for manifest in manifests:
                    manifest.status = "Completed"

            from core.apis.Worker.ProductionTask import send_production_completed_email_async
            send_production_completed_email_async(link.id)

        db.session.commit()
        return APIResponse.respond(
            {"message": f"Force completion successful at {level} level"}, 200
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


import logging


@Manufacturing_Plan_Routes.route(
    "/bom-classification-data/<int:link_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_bom_classification_data(user_id, user_role, link_id):
    try:
        link = db.session.get(ManufacturingTicketLink, link_id)
        if not link:
            return APIResponse.respond({"error": "Ticket link not found"}, 404)

        main_product = link.product
        batch_qty = link.qty if link.qty is not None else (link.Adjusted_batch_qty or 1)

        # 🔹 1. MASTER BOM
        master_bom = BOMMaterial.query.filter_by(parent_id=link.sku_id).all()

        template_structure = []
        wip_map = {}

        for b in master_bom:
            if not b.component:
                continue

            bom_item = {
                "component_id": b.component_id,
                "sku": b.component.sku,
                "name": b.component.name,
                "image_url": safe_image_url(b.component.image_url),
                "qty_per_piece": b.qty_per_unit,
                "uom": b.uom or b.component.unit_of_measure,
                "level": b.level,
                "children": [],
            }

            if b.level == 2:
                wip_map[b.component_id] = bom_item

            template_structure.append(bom_item)

        # 🔹 2. WIP CHILDREN
        for wip_id in wip_map.keys():
            children = BOMMaterial.query.filter_by(parent_id=wip_id).all()
            wip_map[wip_id]["children"] = [
                {
                    "component_id": c.component_id,
                    "sku": c.component.sku,
                    "qty_per_piece": c.qty_per_unit,
                    "uom": c.uom or c.component.unit_of_measure,
                    "image_url": safe_image_url(c.component.image_url),
                }
                for c in children
                if c.component
            ]

        # 🔹 3. SCANNED POOL
        manifest = DispatchManifest.query.filter_by(
            dispatch_id=link.daily_plan_id, product_id=link.sku_id
        ).first()

        scanned_pool = []

        if manifest:
            planned_qty = manifest.planned_qty or 1

            print(f"DEBUG: Manifest {manifest.id}, planned_qty={planned_qty}")

            lines = MaterialIssueLine.query.filter_by(manifest_id=manifest.id).all()

            for line in lines:
                if not line.component:
                    continue

                # ✅ SAFE actual consumption
                actual_consumption = (
                    line.actual_consumption
                    if line.actual_consumption is not None
                    else (line.issued_qty or 0) - (line.returned_qty or 0)
                )

                per_piece_consumption = (
                    actual_consumption / planned_qty if planned_qty > 0 else 0
                )

                print(
                    f"Line {line.id} | {line.component.sku} | "
                    f"Issued {line.issued_qty} | Returned {line.returned_qty} | "
                    f"Actual {actual_consumption} | PerPiece {per_piece_consumption}"
                )

                # ✅ CORRECT (append, not overwrite)
                scanned_pool.append(
                    {
                        "line_id": line.id,
                        "component_id": line.component_id,
                        "sku": line.component.sku,
                        "image_url": safe_image_url(line.component.image_url),
                        "scanned_qty": line.issued_qty,
                        "actual_consumption": actual_consumption,
                        "per_piece_consumption": round(per_piece_consumption, 4),
                        "uom": line.component.unit_of_measure,
                        "parent_id": line.parent_id,
                        "is_allocated": bool(line.parent_id),  # 🔥 optional for UI
                    }
                )

        # 🔹 4. FINAL RESPONSE
        return APIResponse.respond(
            {
                "main_sku": {
                    "id": link.sku_id,
                    "sku": main_product.sku,
                    "name": main_product.name,
                    "image_url": safe_image_url(main_product.image_url),
                    "batch_planned_qty": batch_qty,
                    "is_approved": main_product.is_bom_approved,
                    "uom": main_product.unit_of_measure,
                },
                "template": template_structure,
                "scanned_pool": scanned_pool,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# services/manufacturing_service.py

# services/manufacturing_service.py


class BOMApprovalService:
    @staticmethod
    def approve_and_bifurcate(ticket_link_id, user_id, payload):
        try:
            link = db.session.get(ManufacturingTicketLink, ticket_link_id)
            if not link:
                raise ValueError("Manufacturing Ticket Link not found")

            hierarchy = payload.get("hierarchy", [])
            direct_materials = payload.get("direct_materials", [])

            # --- PART A: UPDATE MASTER BOM (The Standard Recipe) ---
            # Preserve existing levels and materials so master BOM does not vanish or revert to level 1
            existing_boms = {
                b.component_id: b
                for b in BOMMaterial.query.filter_by(parent_id=link.sku_id).all()
            }
            bifurcate_history_events = []

            for item in direct_materials:
                comp_id = item["component_id"]
                existing_entry = existing_boms.get(comp_id)
                raw_level = item.get("level")
                if raw_level is not None and str(raw_level).strip() != "":
                    try:
                        lvl = int(raw_level)
                    except (ValueError, TypeError):
                        lvl = existing_entry.level if existing_entry and existing_entry.level else 1
                elif existing_entry and existing_entry.level:
                    lvl = existing_entry.level
                else:
                    lvl = 1

                qty = item.get("qty_per_piece", 1)

                if existing_entry:
                    old_qty = existing_entry.qty_per_unit
                    old_lvl = existing_entry.level
                    old_uom = existing_entry.uom
                    new_uom = item.get("uom") or old_uom

                    if old_qty != qty or old_lvl != lvl or old_uom != new_uom:
                        bifurcate_history_events.append({
                            "parent_id": link.sku_id,
                            "component_id": comp_id,
                            "action": "UPDATED",
                            "action_source": "Manufacturing Plan BOM Bifurcation",
                            "context_id": f"TicketLink #{ticket_link_id}",
                            "performed_by": user_id,
                            "old_data": {"qty_per_unit": old_qty, "uom": old_uom, "level": old_lvl},
                            "new_data": {"qty_per_unit": qty, "uom": new_uom, "level": lvl},
                            "remarks": "Direct material updated via BOM Bifurcation",
                        })

                    existing_entry.qty_per_unit = qty
                    existing_entry.level = lvl
                    if item.get("uom"):
                        existing_entry.uom = item.get("uom")
                    existing_entry.updated_by = user_id
                    existing_entry.updated_at = helpers.get_ist_now()
                else:
                    new_bom_item = BOMMaterial(
                        parent_id=link.sku_id,
                        component_id=comp_id,
                        qty_per_unit=qty,
                        level=lvl,
                        uom=item.get("uom"),
                        created_by=user_id,
                        created_at=helpers.get_ist_now(),
                    )
                    db.session.add(new_bom_item)
                    bifurcate_history_events.append({
                        "parent_id": link.sku_id,
                        "component_id": comp_id,
                        "action": "CREATED",
                        "action_source": "Manufacturing Plan BOM Bifurcation",
                        "context_id": f"TicketLink #{ticket_link_id}",
                        "performed_by": user_id,
                        "new_data": {"qty_per_unit": qty, "uom": item.get("uom"), "level": lvl},
                        "remarks": "Direct material added via BOM Bifurcation",
                    })

            for wip in hierarchy:
                wip_comp_id = wip["component_id"]
                existing_wip_entry = existing_boms.get(wip_comp_id)
                raw_level = wip.get("level")
                if raw_level is not None and str(raw_level).strip() != "":
                    try:
                        wip_lvl = int(raw_level)
                    except (ValueError, TypeError):
                        wip_lvl = existing_wip_entry.level if existing_wip_entry and existing_wip_entry.level else 2
                elif existing_wip_entry and existing_wip_entry.level:
                    wip_lvl = existing_wip_entry.level
                else:
                    wip_lvl = 2

                wip_qty = wip.get("qty_per_unit", 1)

                if existing_wip_entry:
                    old_w_qty = existing_wip_entry.qty_per_unit
                    old_w_lvl = existing_wip_entry.level
                    old_w_uom = existing_wip_entry.uom
                    new_w_uom = wip.get("uom") or old_w_uom

                    if old_w_qty != wip_qty or old_w_lvl != wip_lvl or old_w_uom != new_w_uom:
                        bifurcate_history_events.append({
                            "parent_id": link.sku_id,
                            "component_id": wip_comp_id,
                            "action": "UPDATED",
                            "action_source": "Manufacturing Plan BOM Bifurcation",
                            "context_id": f"TicketLink #{ticket_link_id}",
                            "performed_by": user_id,
                            "old_data": {"qty_per_unit": old_w_qty, "uom": old_w_uom, "level": old_w_lvl},
                            "new_data": {"qty_per_unit": wip_qty, "uom": new_w_uom, "level": wip_lvl},
                            "remarks": "WIP component updated via BOM Bifurcation",
                        })

                    existing_wip_entry.qty_per_unit = wip_qty
                    existing_wip_entry.level = wip_lvl
                    if wip.get("uom"):
                        existing_wip_entry.uom = wip.get("uom")
                    existing_wip_entry.updated_by = user_id
                    existing_wip_entry.updated_at = helpers.get_ist_now()
                else:
                    new_wip_link = BOMMaterial(
                        parent_id=link.sku_id,
                        component_id=wip_comp_id,
                        qty_per_unit=wip_qty,
                        level=wip_lvl,
                        uom=wip.get("uom"),
                        created_by=user_id,
                        created_at=helpers.get_ist_now(),
                    )
                    db.session.add(new_wip_link)
                    bifurcate_history_events.append({
                        "parent_id": link.sku_id,
                        "component_id": wip_comp_id,
                        "action": "CREATED",
                        "action_source": "Manufacturing Plan BOM Bifurcation",
                        "context_id": f"TicketLink #{ticket_link_id}",
                        "performed_by": user_id,
                        "new_data": {"qty_per_unit": wip_qty, "uom": wip.get("uom"), "level": wip_lvl},
                        "remarks": "WIP component added via BOM Bifurcation",
                    })

                children_payload = wip.get("children", [])
                if children_payload:
                    existing_children_map = {
                        c.component_id: c
                        for c in BOMMaterial.query.filter_by(parent_id=wip["component_id"]).all()
                    }
                    for child in children_payload:
                        child_comp_id = child["component_id"]
                        child_qty = child.get("qty_per_piece", 1)
                        existing_child = existing_children_map.get(child_comp_id)
                        child_raw_lvl = child.get("level")
                        if child_raw_lvl is not None and str(child_raw_lvl).strip() != "":
                            try:
                                child_lvl = int(child_raw_lvl)
                            except (ValueError, TypeError):
                                child_lvl = existing_child.level if existing_child and existing_child.level else 1
                        elif existing_child and existing_child.level:
                            child_lvl = existing_child.level
                        else:
                            child_lvl = 1

                        if existing_child:
                            old_c_qty = existing_child.qty_per_unit
                            old_c_lvl = existing_child.level
                            old_c_uom = existing_child.uom
                            new_c_uom = child.get("uom") or old_c_uom

                            if old_c_qty != child_qty or old_c_lvl != child_lvl or old_c_uom != new_c_uom:
                                bifurcate_history_events.append({
                                    "parent_id": wip["component_id"],
                                    "component_id": child_comp_id,
                                    "action": "UPDATED",
                                    "action_source": "Manufacturing Plan BOM Bifurcation",
                                    "context_id": f"TicketLink #{ticket_link_id}",
                                    "performed_by": user_id,
                                    "old_data": {"qty_per_unit": old_c_qty, "uom": old_c_uom, "level": old_c_lvl},
                                    "new_data": {"qty_per_unit": child_qty, "uom": new_c_uom, "level": child_lvl},
                                    "remarks": "WIP child material updated via BOM Bifurcation",
                                })

                            existing_child.qty_per_unit = child_qty
                            existing_child.level = child_lvl
                            if child.get("uom"):
                                existing_child.uom = child.get("uom")
                            existing_child.updated_by = user_id
                            existing_child.updated_at = helpers.get_ist_now()
                        else:
                            child_bom = BOMMaterial(
                                parent_id=wip["component_id"],
                                component_id=child_comp_id,
                                qty_per_unit=child_qty,
                                level=child_lvl,
                                uom=child.get("uom"),
                                created_by=user_id,
                                created_at=helpers.get_ist_now(),
                            )
                            db.session.add(child_bom)
                            bifurcate_history_events.append({
                                "parent_id": wip["component_id"],
                                "component_id": child_comp_id,
                                "action": "CREATED",
                                "action_source": "Manufacturing Plan BOM Bifurcation",
                                "context_id": f"TicketLink #{ticket_link_id}",
                                "performed_by": user_id,
                                "new_data": {"qty_per_unit": child_qty, "uom": child.get("uom"), "level": child_lvl},
                                "remarks": "WIP child material added via BOM Bifurcation",
                            })

                # Approve WIP Product
                wip_product = db.session.get(Product, wip["component_id"])
                if wip_product:
                    wip_product.is_bom_approved = True
                    wip_product.bom_approved_by = user_id
                    wip_product.bom_approved_at = helpers.get_ist_now_aware()
                    wip_product.has_bom = True

            if bifurcate_history_events:
                from core.libs.bom_history import record_bom_events_bulk
                record_bom_events_bulk(bifurcate_history_events)

            # --- PART B: UPDATE BATCH BIFURCATION (Physical Reality) ---
            # Find the main manifest to link any manually added material lines
            manifest = None
            if link.daily_plan_id:
                manifest = DispatchManifest.query.filter_by(
                    dispatch_id=link.daily_plan_id, product_id=link.sku_id
                ).first()

            # Here we link the specific scanned lines to their parents
            for item in direct_materials:
                line_id = item.get("line_id")
                if not line_id:
                    continue

                is_manual = isinstance(line_id, str) and not line_id.isdigit()

                if is_manual:
                    if manifest:
                        # Create a new MaterialIssueLine in DB for the manually added item
                        new_line = MaterialIssueLine(
                            manifest_id=manifest.id,
                            parent_id=link.sku_id,
                            component_id=item["component_id"],
                            theoretical_req_qty=0.0,
                            issued_qty=float(item.get("qty_per_piece", 0)),
                            actual_consumption=float(item.get("qty_per_piece", 0)),
                            line_status="classified",
                            added_by=user_id,
                        )
                        db.session.add(new_line)
                else:
                    if isinstance(line_id, str):
                        line_id = int(line_id)
                    line = db.session.get(MaterialIssueLine, line_id)
                    if line:
                        line.parent_id = link.sku_id
                        line.line_status = "classified"

            for wip in hierarchy:
                for child in wip.get("children", []):
                    line_id = child.get("line_id")
                    if not line_id:
                        continue

                    is_manual = isinstance(line_id, str) and not line_id.isdigit()

                    if is_manual:
                        if manifest:
                            # Create a new MaterialIssueLine in DB for the manually added WIP child
                            new_line = MaterialIssueLine(
                                manifest_id=manifest.id,
                                parent_id=wip["component_id"],
                                component_id=child["component_id"],
                                theoretical_req_qty=0.0,
                                issued_qty=float(child.get("qty_per_piece", 0)),
                                actual_consumption=float(child.get("qty_per_piece", 0)),
                                line_status="classified",
                                added_by=user_id,
                            )
                            db.session.add(new_line)
                    else:
                        if isinstance(line_id, str):
                            line_id = int(line_id)
                        line = db.session.get(MaterialIssueLine, line_id)
                        if line:
                            line.parent_id = wip["component_id"]
                            line.line_status = "classified"

            # --- PART C: FINAL STATUS UPDATES ---
            # 1. Update the Dashboard Link Status
            link.bom_updated_procure = "Completed"

            # 2. Update Main Product Master Status
            main_product = link.product
            main_product.is_bom_approved = True
            main_product.bom_approved_by = user_id
            main_product.bom_approved_at = helpers.get_ist_now()
            main_product.has_bom = True

            db.session.commit()
            return True

        except Exception as e:
            db.session.rollback()
            raise e


@Manufacturing_Plan_Routes.route(
    "/approve-bom-bifurcation/<int:link_id>", methods=["POST"]
)
@check_jwt
@role_required([1, 2, 3, 4, 7])  # Including Kusum Ji and Admins
def approve_bom_bifurcation(user_id, user_role, link_id):
    try:
        data = request.get_json()
        print("Bom data ", data)
        if not data:
            return APIResponse.respond({"error": "Payload is required"}, 400)

        # Call the service to handle the complex DB logic
        BOMApprovalService.approve_and_bifurcate(link_id, user_id, data)

        return APIResponse.respond(
            {
                "message": "BOM Approved and Materials Bifurcated successfully",
                "status": "Completed",
            },
            200,
        )

    except ValueError as ve:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(ve)}, 404)
    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


# services/manufacturing_service.py


class TallyBomApprovalService:
    @staticmethod
    def mark_tally_Bom_complete(ticket_link_id, user_id):
        try:
            # 1. Fetch the Ticket Link
            link = db.session.get(ManufacturingTicketLink, ticket_link_id)
            if not link:
                raise ValueError("Manufacturing Ticket Link not found")

            # 2. Update the ManufacturingTicketLink (The Batch Status)
            link.bom_updated_tally = "Completed"

            # 3. Update the Product Master (Tulsi Sir's Requirement)
            product = link.product
            if product:
                product.is_bom_updated_tally = True
                product.bom_updated_tally_by = user_id
                product.bom_updated_tally_at = helpers.get_ist_now()

            db.session.commit()
            return True
        except Exception as e:
            db.session.rollback()
            raise e


@Manufacturing_Plan_Routes.route("/approve-tally-entry/<int:link_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 7])  # Admin, Production Head, or Tally Role
def approve_tally_entry(user_id, user_role, link_id):
    try:
        TallyBomApprovalService.mark_tally_Bom_complete(link_id, user_id)
        return APIResponse.respond(
            {"message": "Tally entry marked as completed", "status": "Completed"}, 200
        )
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route(
    "/get-tally-analysis/<int:manifest_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 7])
def get_tally_analysis(user_id, user_role, manifest_id):
    try:
        # 1. Fetch manifest & physical consumption logs
        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"message": "Manifest not found"}, 404)

        # 🟢 THE FIX: Filter by daily_plan_id and sku_id instead of manifest_id
        # manifest.dispatch_id maps to daily_plan_id in your TicketLink model
        ledger_entry = ManufacturingTicketLink.query.filter_by(
            daily_plan_id=manifest.dispatch_id, sku_id=manifest.product_id
        ).first()

        tally_voucher_no = ledger_entry.tally_voucher_no if ledger_entry else None
        is_tally_complete = ledger_entry.tally_entry_complete if ledger_entry else False

        planned_qty = manifest.planned_qty
        parent_product_id = manifest.product_id

        # Fetch actual consumption logs
        issue_lines = MaterialIssueLine.query.filter_by(manifest_id=manifest_id).all()
        actual_map = {}
        for line in issue_lines:
            actual_map[line.component_id] = actual_map.get(line.component_id, 0.0) + (
                line.actual_consumption or 0.0
            )

        # Pre-load BOM tree so we avoid N+1 queries and guard cycles
        bom_entries_all = (
            BOMMaterial.query.options(joinedload(BOMMaterial.component)).all()
        )
        bom_dict = {}
        for entry in bom_entries_all:
            bom_dict.setdefault(entry.parent_id, []).append(entry)

        # Track consumed MaterialIssueLine IDs so a Level 1 FG line is never
        # double-displayed under a Level 2 SFG component that shares the same RM.
        consumed_line_ids = set()

        def consume_lines_for_node(p_id, comp_id):
            """Match MaterialIssueLines for (p_id, comp_id), preferring explicit parent_id matches."""
            exact_matches = [
                l
                for l in issue_lines
                if l.id not in consumed_line_ids
                and l.component_id == comp_id
                and l.parent_id == p_id
            ]
            if exact_matches:
                chosen = exact_matches
            elif p_id == parent_product_id:
                # Top-level fallback for legacy/unclassified lines on this manifest
                chosen = [
                    l
                    for l in issue_lines
                    if l.id not in consumed_line_ids
                    and l.component_id == comp_id
                    and (l.parent_id is None or l.parent_id == parent_product_id)
                ]
            else:
                # For nested SFGs, only use lines not already matched at Level 1
                # (preferring lines not owned by another parent_id)
                chosen = [
                    l
                    for l in issue_lines
                    if l.id not in consumed_line_ids
                    and l.component_id == comp_id
                    and (l.parent_id is None or l.parent_id == p_id)
                ]

            for l in chosen:
                consumed_line_ids.add(l.id)

            return (
                sum((l.actual_consumption or 0.0) for l in chosen),
                sum((l.extra_issued_qty or 0.0) for l in chosen),
                sum((l.extra_returned_qty or 0.0) for l in chosen),
            )

        # 2. Recursive Function to explode BOM levels
        def explode_bom(p_id, parent_req_qty, level=1, context_name=None, visited=None):
            if visited is None:
                visited = set()
            if p_id in visited:
                return []
            visited.add(p_id)

            report = []
            bom_entries = bom_dict.get(p_id, [])

            for bom in bom_entries:
                theoretical = (bom.qty_per_unit or 0.0) * parent_req_qty
                actual_used, extra_issued, extra_returned = consume_lines_for_node(
                    p_id, bom.component_id
                )

                # Only include in report if there is a requirement OR it was actually used
                if theoretical > 0 or actual_used > 0 or extra_issued > 0 or extra_returned > 0:
                    comp_sku = bom.component.sku if bom.component else f"ID:{bom.component_id}"
                    comp_name = bom.component.name if bom.component else "Unknown"
                    item = {
                        "component_id": bom.component_id,
                        "component_sku": comp_sku,
                        "component_name": comp_name,
                        "uom": bom.uom,
                        "theoretical_qty": theoretical,
                        "actual_consumption": actual_used,
                        "extra_issued_qty": extra_issued,
                        "extra_returned_qty": extra_returned,
                        "variance": actual_used - theoretical,
                        "level": level,
                        "parent_context": context_name,
                    }
                    report.append(item)

                # Only explode SFG/WIP children when there is an unissued shortfall
                # (or explicit child issue lines assigned to this SFG parent on this manifest).
                if bom.component_id in bom_dict:
                    shortfall = max(0.0, float(theoretical) - float(actual_used))
                    has_explicit_child_lines = any(
                        l.id not in consumed_line_ids
                        and l.parent_id == bom.component_id
                        and (
                            (l.actual_consumption or 0.0) > 0
                            or (l.extra_issued_qty or 0.0) > 0
                            or (l.extra_returned_qty or 0.0) > 0
                        )
                        for l in issue_lines
                    )
                    if shortfall > 0.0001 or has_explicit_child_lines:
                        sub_report = explode_bom(
                            bom.component_id,
                            shortfall,
                            level + 1,
                            bom.component.sku if bom.component else None,
                            visited.copy(),
                        )
                        report.extend(sub_report)
            return report

        def get_theo_sum(p_id, parent_qty_to_make, visited=None):
            if visited is None:
                visited = set()
            if p_id in visited:
                return 0
            visited.add(p_id)
            t_sum = 0
            for bom in bom_dict.get(p_id, []):
                qpu = bom.qty_per_unit or 1.0
                theoretical = qpu * parent_qty_to_make
                actual_used = actual_map.get(bom.component_id, 0.0)
                
                if bom.component_id in bom_dict:
                    shortfall = max(0.0, float(theoretical) - float(actual_used))
                    t_sum += (theoretical - shortfall)
                    t_sum += get_theo_sum(bom.component_id, shortfall, visited.copy())
                else:
                    t_sum += theoretical
            return t_sum

        total_theoretical = get_theo_sum(parent_product_id, planned_qty)
        total_actual = sum(actual_map.values())
        total_variance_percentage = 0
        if total_theoretical > 0:
            total_variance_percentage = ((total_actual - total_theoretical) / total_theoretical) * 100

        tally_report = explode_bom(parent_product_id, planned_qty)

        return APIResponse.respond(
            {
                "manifest_id": manifest.id,
                "ledger_id": (
                    ledger_entry.id if ledger_entry else None
                ),  # Include this for the UI
                "parent_sku": manifest.product.sku,
                "planned_batch_qty": planned_qty,
                "tally_report": tally_report,
                "tally_voucher_no": tally_voucher_no,
                "is_tally_complete": is_tally_complete,
                "variance_remarks": manifest.variance_remarks if manifest else None,
                "has_variance": ledger_entry.has_variance if ledger_entry else False,
                "total_variance_percentage": total_variance_percentage,
                "total_actual": total_actual,
                "total_theoretical": total_theoretical,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/submit-tally-voucher", methods=["POST"])
@check_jwt
@role_required([1, 2, 7])
def submit_tally_voucher(user_id, user_role):
    try:
        data = request.get_json()
        print(
            f"DEBUG: Received Tally Voucher Submission Data: {data}"
        )  # Debug log to verify incoming data
        ledger_id = data.get("ledger_id")
        voucher_no = data.get("voucher_no")

        if not ledger_id or not voucher_no:
            return APIResponse.respond(
                {"message": "Missing Ledger ID or Voucher Number"}, 400
            )

        # Find the specific ledger entry
        link = ManufacturingTicketLink.query.get(ledger_id)
        if not link:
            return APIResponse.respond({"message": "Ledger record not found"}, 404)

        # Update the status
        link.tally_voucher_no = voucher_no
        link.tally_entry_complete = True
        
        # Evaluate Variance again just to be sure
        manifest = DispatchManifest.query.filter_by(
            dispatch_id=link.daily_plan_id, product_id=link.sku_id
        ).first()
        if manifest:
            _evaluate_manifest_variance(manifest, [link])

        # ── Auto-complete QC + Vinculum for SFG batches ──
        # When a Semi-Finished Good tally is submitted, these steps are automatic
        # (SFGs don't go to Vinculum or QC as standalone products)
        from core.models.product.product import TypeEnum
        sfg_product = db.session.get(Product, link.sku_id)
        if sfg_product and sfg_product.type == TypeEnum.semi_finished:
            link.is_qc_complete = True
            link.is_vinculum_updated = True
            complete_mfg_ticket_link(link, is_sfg=True)

        # Evaluate Variance again just to be sure
        manifest = DispatchManifest.query.filter_by(
            dispatch_id=link.daily_plan_id, product_id=link.sku_id
        ).first()
        if manifest:
            _evaluate_manifest_variance(manifest, [link])

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Tally Voucher submitted successfully",
                "voucher_no": voucher_no,
                "ledger_id": ledger_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/previous-approved-bom/<int:product_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_previous_approved_bom(user_id, user_role, product_id):
    try:

        bom_rows = ProductBombing.query.filter_by(product_id=product_id).all()

        response = []

        print(
            f"DEBUG: Found {len(bom_rows)} BOM entries for product_id {product_id}"
        )  # Debug log to verify DB query results

        for row in bom_rows:

            # 🔥 Find actual product using SKU
            component = Product.query.filter_by(sku=row.sku).first()

            response.append(
                {
                    "id": row.id,
                    "component_id": component.id if component else None,
                    "sku": row.sku,
                    "qty_per_piece": row.quantity,
                    "uom": row.unit_of_measure,
                    "image_url": (
                        safe_image_url(component.image_url)
                        if component
                        else safe_image_url(row.image_url)
                    ),
                }
            )

        return APIResponse.respond(response, 200)

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

        # qc production plan ..


@Manufacturing_Plan_Routes.route("/production-qc-data/<int:plan_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_production_qc_data(user_id, user_role, plan_id):

    try:

        plan = db.session.get(ManufacturingPlan, plan_id)

        if not plan:
            return APIResponse.respond({"error": "Manufacturing Plan not found"}, 404)

        dispatches = (
            ProductionDispatch.query.filter_by(plan_id=plan_id)
            .order_by(ProductionDispatch.created_at.desc())
            .all()
        )

        dispatch_data = []

        for dispatch in dispatches:

            manifests = DispatchManifest.query.filter_by(dispatch_id=dispatch.id).all()

            sku_rows = []

            for manifest in manifests:

                product = manifest.product

                if not product:
                    continue

                # ==================================================
                # BOM MATERIALS
                # ==================================================
                bom_materials = []

                bom_rows = BOMMaterial.query.filter_by(
                    parent_id=manifest.product_id
                ).all()

                for bom in bom_rows:

                    if not bom.component:
                        continue

                    bom_materials.append(
                        {
                            "component_id": bom.component_id,
                            "sku": bom.component.sku,
                            "name": bom.component.name,
                            "image_url": safe_image_url(bom.component.image_url),
                            "qty_per_piece": bom.qty_per_unit,
                            "uom": bom.uom or bom.component.unit_of_measure,
                            "level": bom.level,
                        }
                    )

                # ==================================================
                # CONSUMED MATERIALS
                # ==================================================
                consumed_materials = []

                issue_lines = MaterialIssueLine.query.filter_by(
                    manifest_id=manifest.id
                ).all()

                for line in issue_lines:

                    if not line.component:
                        continue

                    consumed_materials.append(
                        {
                            "line_id": line.id,
                            "component_id": line.component_id,
                            "sku": line.component.sku,
                            "name": line.component.name,
                            "image_url": safe_image_url(line.component.image_url),
                            "issued_qty": line.issued_qty,
                            "returned_qty": line.returned_qty,
                            "actual_consumption": line.actual_consumption,
                            "uom": line.component.unit_of_measure,
                        }
                    )

                # ==================================================
                # QC RECORDS
                # ==================================================
                qc_records = []

                qc_lines = ProductionQcLine.query.filter_by(
                    dispatch_id=dispatch.id, manifest_id=manifest.id
                ).all()

                for qc_line in qc_lines:

                    qc_header = qc_line.qc

                    failed_sku_code = "N/A"
                    failed_sku_name = "N/A"
                    if qc_line.failure_type == "component" and qc_line.component:
                        failed_sku_code = qc_line.component.sku
                        failed_sku_name = qc_line.component.name
                    elif qc_line.failure_type == "finished_good" and qc_line.product:
                        failed_sku_code = qc_line.product.sku
                        failed_sku_name = qc_line.product.name

                    qc_records.append(
                        {
                            "qc_id": qc_header.id if qc_header else None,
                            "qc_no": qc_header.qc_no if qc_header else None,
                            "qc_line_id": qc_line.id,
                            "sku_code": failed_sku_code,
                            "product_name": failed_sku_name,
                            "failed_qty": qc_line.failed_qty,
                            "failure_type": qc_line.failure_type,
                            "reason": qc_line.reason,
                            "action_required": qc_line.action_required,
                            "status": qc_line.status,
                            "rework_dispatch_id": qc_line.rework_dispatch_id,
                            "qc_type": (qc_header.qc_type if qc_header else None),
                            "qc_status": (qc_header.status if qc_header else None),
                            "remarks": (qc_header.remarks if qc_header else None),
                            "checked_at": (
                                qc_header.checked_at.isoformat()
                                if qc_header and qc_header.checked_at
                                else None
                            ),
                            "created_at": (
                                qc_line.created_at.isoformat()
                                if qc_line.created_at
                                else None
                            ),
                        }
                    )

                # ==================================================
                # SKU DATA
                # ==================================================
                sku_rows.append(
                    {
                        "manifest_id": manifest.id,
                        "sku_id": product.id,
                        "sku_code": product.sku,
                        "product_name": product.name,
                        "image_url": safe_image_url(product.image_url),
                        "planned_qty": manifest.planned_qty,
                        "produced_qty": manifest.produced_qty,
                        "status": manifest.status,
                        "bom_materials": bom_materials,
                        "consumed_materials": consumed_materials,
                        "qc_records": qc_records,
                    }
                )

            dispatch_data.append(
                {
                    "dispatch_id": dispatch.id,
                    "dispatch_no": dispatch.dispatch_no,
                    "daily_plan_name": dispatch.daily_plan_name,
                    "status": dispatch.status,
                    "batch_type": dispatch.batch_type,
                    "parent_dispatch_id": dispatch.parent_dispatch_id,
                    "source_qc_id": dispatch.source_qc_id,
                    "created_at": (
                        dispatch.created_at.isoformat() if dispatch.created_at else None
                    ),
                    "skus": sku_rows,
                }
            )

        return APIResponse.respond(
            {
                "plan_id": plan.id,
                "plan_name": plan.plan_name,
                "dispatches": dispatch_data,
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        import traceback

        traceback.print_exc()

        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/create-dispatch-with-qc", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def create_dispatch_with_qc(user_id, user_role):
    try:

        data = request.get_json()

        plan_id = data.get("plan_id")
        daily_plan_name = data.get("daily_plan_name", "QC Rework Batch")

        dispatch_items = data.get("dispatch_items", [])

        qc_items = data.get("qc_items", [])

        if not plan_id:
            return APIResponse.respond({"error": "plan_id is required"}, 400)

        if not qc_items:
            return APIResponse.respond({"error": "qc_items required"}, 400)

        # =====================================================
        # UPDATE PLAN STATUS
        # =====================================================

        main_plan = db.session.get(ManufacturingPlan, plan_id)

        if main_plan:
            main_plan.status = "Processing"

        # =====================================================
        # CREATE QC HEADER
        # =====================================================

        current_time = helpers.get_ist_now()

        qc_no = f"QC-{current_time}-" f"{str(uuid.uuid4())[:4].upper()}"

        qc = ProductionQc(
            qc_no=qc_no,
            plan_id=plan_id,
            qc_type="inline",
            status="open",
            remarks=data.get("remarks"),
            checked_by=user_id,
            checked_at=current_time,
            created_at=current_time,
        )

        db.session.add(qc)
        db.session.flush()

        # =====================================================
        # CREATE REWORK DISPATCH
        # ONLY IF REWORK ITEMS EXIST
        # =====================================================

        new_dispatch = None
        dispatch_id = None

        rework_items = [
            item for item in qc_items if item.get("action_required") == "rework"
        ]

        if rework_items:

            dispatch_no = f"DISP-{current_time}-" f"{str(uuid.uuid4())[:4].upper()}"

            new_dispatch = ProductionDispatch(
                plan_id=plan_id,
                dispatch_no=dispatch_no,
                daily_plan_name=daily_plan_name,
                status="Open",
                batch_type="rework",
                source_qc_id=qc.id,
                created_by=user_id,
            )

            db.session.add(new_dispatch)
            db.session.flush()

            dispatch_id = new_dispatch.id

        # =====================================================
        # CREATE REWORK MANIFESTS
        # =====================================================

        manifest_map = {}

        if new_dispatch:

            grouped_skus = {}

            for item in rework_items:

                if item.get("failure_type") == "component":
                    sku_id = item.get("component_id")
                else:
                    sku_id = item.get("product_id")

                failed_qty = float(item.get("failed_qty", 0))

                if sku_id not in grouped_skus:
                    grouped_skus[sku_id] = 0

                grouped_skus[sku_id] += failed_qty

            for sku_id, qty in grouped_skus.items():

                manifest = DispatchManifest(
                    dispatch_id=new_dispatch.id,
                    product_id=sku_id,
                    planned_qty=qty,
                    status="Pending",
                )

                db.session.add(manifest)
                db.session.flush()

                manifest_map[sku_id] = manifest.id

        # =====================================================
        # CREATE QC LINES
        # =====================================================

        qc_lines = []

        for item in qc_items:

            product_id = item.get("product_id")

            qc_line = ProductionQcLine(
                qc_id=qc.id,
                dispatch_id=item.get("dispatch_id"),
                manifest_id=item.get("manifest_id"),
                product_id=product_id,
                component_id=item.get("component_id"),
                failed_qty=float(item.get("failed_qty", 0)),
                failure_type=item.get("failure_type", "component"),
                reason=item.get("reason"),
                action_required=item.get("action_required", "rework"),
                status="open",
                created_at=current_time,
            )

            # ----------------------------------
            # REWORK BATCH LINK
            # ----------------------------------

            if item.get("action_required") == "rework" and new_dispatch:
                qc_line.rework_dispatch_id = new_dispatch.id

            qc_lines.append(qc_line)

        db.session.add_all(qc_lines)

        # =====================================================
        # CREATE REWORK MATERIAL LINES
        # =====================================================

        # if new_dispatch:

        #     for item in rework_items:

        #         if (
        #             item.get("failure_type")
        #             != "component"
        #         ):
        #             continue

        #         sku_id = item.get("product_id")

        #         manifest_id = manifest_map.get(
        #             sku_id
        #         )

        #         component_id = item.get(
        #             "component_id"
        #         )

        #         failed_qty = float(
        #             item.get(
        #                 "failed_qty",
        #                 0
        #             )
        #         )

        #         if (
        #             not manifest_id
        #             or not component_id
        #         ):
        #             continue

        #         material_line = MaterialIssueLine(
        #             manifest_id=manifest_id,
        #             parent_id=sku_id,
        #             component_id=component_id,

        #             theoretical_req_qty=failed_qty,

        #             issued_qty=0,
        #             returned_qty=0,

        #             line_status="allocated"
        #         )

        #         db.session.add(material_line)

        # =====================================================
        # COMMIT
        # =====================================================

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "QC Batch Created Successfully",
                "qc_id": qc.id,
                "qc_no": qc.qc_no,
                "dispatch_id": new_dispatch.id if new_dispatch else None,
                "dispatch_no": new_dispatch.dispatch_no if new_dispatch else None,
                "qc_lines": len(qc_lines),
                "rework_items": len(rework_items),
            },
            201,
        )

    except Exception as e:

        db.session.rollback()

        import traceback

        traceback.print_exc()

        return APIResponse.respond({"error": str(e)}, 500)


@Manufacturing_Plan_Routes.route("/list-repair-tickets", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def list_repair_tickets(user_id, user_role):
    try:
        from core.models.Project.Ticket import Ticket

        tickets = (
            Ticket.query.filter(
                Ticket.ticket_type == "Repair-Maintenance",
                Ticket.status.in_(["Accepted", "Raised"]),
            )
            .order_by(Ticket.created_at.desc())
            .all()
        )

        result = []
        for t in tickets:
            result.append(
                {
                    "ticket_id": t.project_id,
                    "ticket_name": t.project_name,
                    "status": t.status,
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                }
            )
        return APIResponse.respond(result, 200)
    except Exception as e:
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )


@Manufacturing_Plan_Routes.route(
    "/get-repair-ticket-skus/<int:ticket_id>", methods=["GET"]
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_repair_ticket_skus(user_id, user_role, ticket_id):
    try:
        from core.models.Project.Ticket_sku import TicketSku
        from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
        from core.models.product.product import Product

        # Find all SKU IDs already associated with a plan for this ticket
        already_planned_skus = (
            db.session.query(ManufacturingTicketLink.sku_id)
            .filter_by(ticket_id=ticket_id)
            .all()
        )
        planned_sku_ids = [item[0] for item in already_planned_skus]
        # Query ticket SKUs that are not in the planned list
        skus = (
            db.session.query(TicketSku)
            .join(Product, TicketSku.sku_id == Product.id)
            .filter(
                TicketSku.ticket_id == ticket_id, ~TicketSku.sku_id.in_(planned_sku_ids)
            )
            .all()
        )

        result = []
        for ts in skus:
            img = safe_image_url(getattr(ts.sku, "image_url", None)) or getattr(
                ts.sku, "main_image", None
            )
            result.append(
                {
                    "sku_id": ts.sku_id,
                    "sku_code": ts.sku.sku,
                    "sku_name": ts.sku.name,
                    "product_image": img,
                    "qty": ts.qty,
                    "min_batch": ts.sku.min_batch_qty or 1,
                }
            )

        return APIResponse.respond(result, 200)
    except Exception as e:
        return APIResponse.respond(
            {"error": "Internal Server Error", "details": str(e)}, 500
        )


# ─────────────────────────────────────────────────────────────────────────────
# TALLY VOUCHER DASHBOARD ROUTES
# ─────────────────────────────────────────────────────────────────────────────


@Manufacturing_Plan_Routes.route(
    "/tally-issue-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def tally_issue_dashboard(user_id, user_role):
    """
    Returns a component-centric view of all issued materials.
    Groups components by (component_id, tally_issue_voucher_no).
    Excludes dispatches belonging to a closed ManufacturingPlan.
    """
    try:
        from sqlalchemy import or_
        from sqlalchemy.orm import joinedload
        from core.models.Worker.ManufacturingPlan import ManufacturingPlan
        from core.models.user.user import User

        req_user = User.query.get(user_id)
        req_loc = request.args.get("location")
        if req_loc and req_loc.strip():
            user_location = req_loc.strip()
        else:
            user_location = getattr(req_user, "location", "Ahmedabad") or "Ahmedabad"

        if user_location.lower() == "all":
            loc_filter = None
        elif user_location.lower() == "ahmedabad":
            loc_filter = or_(
                ManufacturingPlan.location == "Ahmedabad",
                ManufacturingPlan.location.ilike("%ahmedabad%"),
                ManufacturingPlan.location.is_(None),
            )
        else:
            loc_filter = or_(
                ManufacturingPlan.location == user_location,
                ManufacturingPlan.location.ilike(f"%{user_location}%"),
            )

        query = (
            db.session.query(ProductionDispatch)
            .join(ManufacturingPlan, ManufacturingPlan.id == ProductionDispatch.plan_id)
            .join(DispatchManifest, DispatchManifest.dispatch_id == ProductionDispatch.id)
            .join(MaterialIssueLine, MaterialIssueLine.manifest_id == DispatchManifest.id)
            .filter(
                ~ManufacturingPlan.status.ilike('closed'),
                ~ManufacturingPlan.ticket_links.any(ManufacturingTicketLink.is_vinculum_updated == True),
                or_(
                    MaterialIssueLine.issued_qty > 0,
                    MaterialIssueLine.extra_issued_qty > 0,
                )
            )
        )
        if loc_filter is not None:
            query = query.filter(loc_filter)

        dispatches = (
            query.options(
                joinedload(ProductionDispatch.manifest_items)
                .joinedload(DispatchManifest.material_lines)
                .joinedload(MaterialIssueLine.component)
            )
            .distinct()
            .all()
        )

        component_map = {}
        for dispatch in dispatches:
            for manifest in dispatch.manifest_items:
                for line in manifest.material_lines:
                    total_issued = (line.issued_qty or 0) + (line.extra_issued_qty or 0)
                    if total_issued <= 0:
                        continue

                    comp = line.component
                    cid = line.component_id
                    voucher_no = line.tally_issue_voucher_no or ""
                    
                    group_key = f"{cid}_{voucher_no}"
                    if group_key not in component_map:
                        component_map[group_key] = {
                            "line_ids": [],
                            "component_id": cid,
                            "component_sku": comp.sku if comp else "N/A",
                            "component_name": comp.name if comp else f"ID:{cid}",
                            "uom": comp.unit_of_measure if comp else "Nos",
                            "total_issued": 0.0,
                            "tally_issue_voucher_no": line.tally_issue_voucher_no,
                        }
                    
                    component_map[group_key]["line_ids"].append(line.id)
                    component_map[group_key]["total_issued"] += total_issued

        # Sort: Pending (no voucher) first, then by component name
        result = list(component_map.values())
        result.sort(key=lambda x: (1 if x["tally_issue_voucher_no"] else 0, x["component_name"] or ""))

        return APIResponse.respond(result, 200)
    except Exception as e:
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/tally-return-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def tally_return_dashboard(user_id, user_role):
    """
    Returns a component-centric view of all returned materials.
    Groups components by (component_id, tally_return_voucher_no).
    Excludes dispatches belonging to a closed ManufacturingPlan.
    """
    try:
        from sqlalchemy import or_
        from sqlalchemy.orm import joinedload
        from core.models.Worker.ManufacturingPlan import ManufacturingPlan
        from core.models.user.user import User

        req_user = User.query.get(user_id)
        req_loc = request.args.get("location")
        if req_loc and req_loc.strip():
            user_location = req_loc.strip()
        else:
            user_location = getattr(req_user, "location", "Ahmedabad") or "Ahmedabad"

        if user_location.lower() == "all":
            loc_filter = None
        elif user_location.lower() == "ahmedabad":
            loc_filter = or_(
                ManufacturingPlan.location == "Ahmedabad",
                ManufacturingPlan.location.ilike("%ahmedabad%"),
                ManufacturingPlan.location.is_(None),
            )
        else:
            loc_filter = or_(
                ManufacturingPlan.location == user_location,
                ManufacturingPlan.location.ilike(f"%{user_location}%"),
            )

        query = (
            db.session.query(ProductionDispatch)
            .join(ManufacturingPlan, ManufacturingPlan.id == ProductionDispatch.plan_id)
            .join(DispatchManifest, DispatchManifest.dispatch_id == ProductionDispatch.id)
            .join(MaterialIssueLine, MaterialIssueLine.manifest_id == DispatchManifest.id)
            .filter(
                ~ManufacturingPlan.status.ilike('closed'),
                DispatchManifest.status == "issued_completed",
                or_(
                    MaterialIssueLine.returned_qty > 0,
                    MaterialIssueLine.extra_returned_qty > 0,
                )
            )
        )
        if loc_filter is not None:
            query = query.filter(loc_filter)

        dispatches = (
            query.options(
                joinedload(ProductionDispatch.manifest_items)
                .joinedload(DispatchManifest.material_lines)
                .joinedload(MaterialIssueLine.component)
            )
            .distinct()
            .all()
        )

        component_map = {}
        for dispatch in dispatches:
            for manifest in dispatch.manifest_items:
                if manifest.status != "issued_completed":
                    continue
                for line in manifest.material_lines:
                    total_returned = (line.returned_qty or 0) + (line.extra_returned_qty or 0)
                    if total_returned <= 0:
                        continue

                    comp = line.component
                    cid = line.component_id
                    voucher_no = line.tally_return_voucher_no or ""
                    
                    group_key = f"{cid}_{voucher_no}"
                    if group_key not in component_map:
                        component_map[group_key] = {
                            "line_ids": [],
                            "component_id": cid,
                            "component_sku": comp.sku if comp else "N/A",
                            "component_name": comp.name if comp else f"ID:{cid}",
                            "uom": comp.unit_of_measure if comp else "Nos",
                            "total_returned": 0.0,
                            "tally_return_voucher_no": line.tally_return_voucher_no,
                        }
                    
                    component_map[group_key]["line_ids"].append(line.id)
                    component_map[group_key]["total_returned"] += total_returned

        # Sort: Pending (no voucher) first, then by component name
        result = list(component_map.values())
        result.sort(key=lambda x: (1 if x["tally_return_voucher_no"] else 0, x["component_name"] or ""))

        return APIResponse.respond(result, 200)
    except Exception as e:
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/save-tally-voucher", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def save_tally_voucher(user_id, user_role):
    """
    Save a Tally voucher number for one or more material issue lines.
    Option B: per-line granular voucher tracking, but can apply bulk from dashboard.

    Body: { line_id (optional), line_ids (optional list), voucher_no, voucher_type: 'issue' | 'return' }
    Returns 409 if the voucher number is already set (prevents duplicates).
    Stamps added_at (IST) and added_by (user_id) for SLA tracking.
    """
    try:
        data = request.get_json()
        print("save tally vouchar./",data)
        
        # Support both single line_id or array of line_ids
        line_ids = data.get("line_ids", [])
        single_line_id = data.get("line_id")
        if single_line_id and single_line_id not in line_ids:
            line_ids.append(single_line_id)

        voucher_no = (data.get("voucher_no") or "").strip()
        voucher_type = data.get("voucher_type")  # 'issue' or 'return'

        if not line_ids or not voucher_no or voucher_type not in ("issue", "return"):
            return APIResponse.respond(
                {"error": "line_id(s), voucher_no, and voucher_type ('issue' or 'return') are required"},
                400,
            )

        now = helpers.get_ist_now()

        # Update all provided lines
        for lid in line_ids:
            line = db.session.get(MaterialIssueLine, lid)
            if not line:
                continue

            if voucher_type == "issue":
                if line.tally_issue_voucher_no and line.tally_issue_voucher_no != voucher_no:
                    return APIResponse.respond(
                        {
                            "error": "Duplicate entry prevented",
                            "message": f"Line {lid} already has Tally Issue Voucher: {line.tally_issue_voucher_no}",
                            "existing_voucher": line.tally_issue_voucher_no,
                        },
                        409,
                    )
                line.tally_issue_voucher_no = voucher_no
                line.tally_issue_voucher_added_at = now
                line.tally_issue_voucher_added_by = user_id

            elif voucher_type == "return":
                if line.tally_return_voucher_no and line.tally_return_voucher_no != voucher_no:
                    return APIResponse.respond(
                        {
                            "error": "Duplicate entry prevented",
                            "message": f"Line {lid} already has Tally Return Voucher: {line.tally_return_voucher_no}",
                            "existing_voucher": line.tally_return_voucher_no,
                        },
                        409,
                    )
                line.tally_return_voucher_no = voucher_no
                line.tally_return_voucher_added_at = now
                line.tally_return_voucher_added_by = user_id

        db.session.commit()

        # Build user name for response
        saved_by_user = User.query.get(user_id)
        saved_by_name = (
            saved_by_user.name or saved_by_user.email.split("@")[0]
            if saved_by_user else f"User {user_id}"
        )

        return APIResponse.respond(
            {
                "message": f"Tally {voucher_type} voucher saved successfully",
                "line_ids": line_ids,
                "voucher_no": voucher_no,
                "saved_at": now,
                "saved_by": saved_by_name,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))

@Manufacturing_Plan_Routes.route(
    "/remove-sku/<int:plan_id>/<int:sku_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def remove_sku_from_plan(user_id, user_role, plan_id, sku_id):
    try:
        # 1. Find all ManufacturingTicketLinks for this plan + sku
        links = ManufacturingTicketLink.query.filter_by(plan_id=plan_id, sku_id=sku_id).all()
        link_ids = [l.id for l in links]

        # 2. Delete ProductionTasks associated with these links
        if link_ids:
            tasks = ProductionTask.query.filter(ProductionTask.mfg_link_id.in_(link_ids)).all()
            task_ids = [t.id for t in tasks]
            if task_ids:
                from core.models.Worker.TaskSession import TaskSession
                TaskSession.query.filter(TaskSession.task_id.in_(task_ids)).delete(synchronize_session=False)
            ProductionTask.query.filter(ProductionTask.mfg_link_id.in_(link_ids)).delete(synchronize_session=False)

        # 3. Delete the Ticket Links
        if link_ids:
            ManufacturingTicketLink.query.filter(ManufacturingTicketLink.id.in_(link_ids)).delete(synchronize_session=False)

        # 4. Find all DispatchManifests (SKU batches) for this sku linked to this plan
        dispatches = ProductionDispatch.query.filter_by(plan_id=plan_id).all()
        dispatch_ids = [d.id for d in dispatches]

        if dispatch_ids:
            manifests = DispatchManifest.query.filter(
                DispatchManifest.dispatch_id.in_(dispatch_ids),
                DispatchManifest.product_id == sku_id
            ).all()
            
            # ORM delete to trigger cascades (material_issue_line)
            for m in manifests:
                db.session.delete(m)

        # 5. Delete the ManufacturingPlanItem
        plan_item = ManufacturingPlanItem.query.filter_by(plan_id=plan_id, sku_id=sku_id).first()
        if plan_item:
            db.session.delete(plan_item)

        db.session.commit()
        
        # Cleanup empty ProductionDispatches if they have no remaining manifests
        if dispatch_ids:
            for d in dispatches:
                remaining_manifests = DispatchManifest.query.filter_by(dispatch_id=d.id).count()
                if remaining_manifests == 0:
                    db.session.delete(d)
            db.session.commit()

        return APIResponse.respond({"message": "SKU successfully removed from plan"}, 200)
    except Exception as e:
        db.session.rollback()
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


def _resolve_tally_export_location(user_id, user_role, requested_location):
    """Resolve effective location and AppSettings key for Tally BOM vs Actual export."""
    req_user = User.query.get(user_id)
    location = requested_location.strip() if requested_location and requested_location.strip() else None
    if user_role not in [1, 7] or not location:
        location = getattr(req_user, "location", None) or "Ahmedabad"
    loc_slug = re.sub(r"[^a-z0-9]+", "_", location.lower()).strip("_") or "ahmedabad"
    setting_key = f"bom_vs_actual_tally_last_download_{loc_slug}"
    return location, setting_key


@Manufacturing_Plan_Routes.route(
    "/tally-bom-vs-actual-last-download", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_tally_bom_vs_actual_last_download(user_id, user_role):
    """Returns the last date range used to download the Tally BOM vs Actual Excel."""
    try:
        import json
        from core.models.app_settings import AppSettings

        location, setting_key = _resolve_tally_export_location(
            user_id, user_role, request.args.get("location")
        )
        setting = AppSettings.query.filter_by(setting_key=setting_key).first()
        last_download = None
        if setting and setting.setting_value:
            try:
                last_download = json.loads(setting.setting_value)
            except Exception:
                last_download = None

        return APIResponse.respond(
            {"location": location, "last_download": last_download}, 200
        )
    except Exception as e:
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route(
    "/export-tally-bom-vs-actual-excel", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def export_tally_bom_vs_actual_excel(user_id, user_role):
    """
    Exports BOM vs Actual consumption Excel (with per-unit rate and total amount)
    for batches in the given date range where Tally entry is completed, and records
    the downloaded range in AppSettings.
    """
    try:
        import json
        from datetime import timedelta
        from sqlalchemy import text
        from openpyxl.styles import Font, PatternFill, Alignment
        from core.models.app_settings import AppSettings

        from_date_str = (request.args.get("from_date") or "").strip()
        to_date_str = (request.args.get("to_date") or "").strip()

        if not from_date_str or not to_date_str:
            return APIResponse.respond(
                {"message": "from_date and to_date are required (YYYY-MM-DD)"}, 400
            )

        try:
            from_dt = datetime.strptime(from_date_str, "%Y-%m-%d")
            to_dt = datetime.strptime(to_date_str, "%Y-%m-%d")
        except ValueError:
            return APIResponse.respond(
                {"message": "Invalid date format. Expected YYYY-MM-DD."}, 400
            )

        if from_dt > to_dt:
            return APIResponse.respond(
                {"message": "from_date cannot be after to_date."}, 400
            )

        to_dt_exclusive = to_dt + timedelta(days=1)

        location, setting_key = _resolve_tally_export_location(
            user_id, user_role, request.args.get("location")
        )

        params = {
            "from_dt": from_dt.strftime("%Y-%m-%d 00:00:00"),
            "to_dt_exclusive": to_dt_exclusive.strftime("%Y-%m-%d 00:00:00"),
        }

        if location.lower() == "all":
            location_filter = ""
        elif location.lower() == "ahmedabad":
            location_filter = (
                "AND (LOWER(COALESCE(mp.location, 'ahmedabad')) LIKE '%ahmedabad%')"
            )
        else:
            location_filter = "AND LOWER(mp.location) = LOWER(:location)"
            params["location"] = location

        sql = f"""
        WITH date_manifests AS (
            SELECT
                dm.id AS manifest_id,
                dm.dispatch_id,
                dm.product_id AS fg_id,
                dm.planned_qty,
                pd.dispatch_no,
                COALESCE(pd.batch_type, 'normal') AS batch_type,
                pd.created_at AS dispatch_created_at,
                fg.sku AS fg_sku,
                fg.name AS fg_name
            FROM production_dispatch pd
            JOIN manufacturing_plans mp
                ON mp.id = pd.plan_id
            JOIN dispatch_manifest dm
                ON dm.dispatch_id = pd.id
            JOIN products fg
                ON fg.id = dm.product_id
            WHERE
                LOWER(COALESCE(pd.status, '')) <> 'draft'
                AND pd.created_at >= :from_dt
                AND pd.created_at < :to_dt_exclusive
                {location_filter}
        ),
        ticket_link_summary AS (
            SELECT
                mtl.daily_plan_id,
                mtl.sku_id,
                BOOL_OR(COALESCE(mtl.tally_entry_complete, FALSE)) AS tally_entry_complete,
                STRING_AGG(DISTINCT mtl.tally_voucher_no, ', ')
                    FILTER (WHERE mtl.tally_voucher_no IS NOT NULL AND mtl.tally_voucher_no <> '') AS tally_voucher_no
            FROM mfg_plan_ticket_links mtl
            WHERE mtl.daily_plan_id IN (SELECT DISTINCT dispatch_id FROM date_manifests)
            GROUP BY mtl.daily_plan_id, mtl.sku_id
        ),
        target_manifests AS (
            SELECT
                dm.manifest_id,
                dm.fg_id,
                dm.planned_qty,
                dm.dispatch_no,
                dm.batch_type,
                dm.dispatch_created_at,
                dm.fg_sku,
                dm.fg_name,
                tls.tally_voucher_no
            FROM date_manifests dm
            JOIN ticket_link_summary tls
                ON tls.daily_plan_id = dm.dispatch_id
               AND tls.sku_id = dm.fg_id
            WHERE tls.tally_entry_complete = TRUE
        ),
        bom_direct AS (
            SELECT
                tm.manifest_id,
                bm.component_id,
                MAX(bm.qty_per_unit) AS qty_per_unit
            FROM target_manifests tm
            JOIN bom_materials bm
                ON bm.parent_id = tm.fg_id
            GROUP BY tm.manifest_id, bm.component_id
        ),
        issued_agg AS (
            SELECT
                tm.manifest_id,
                mil.component_id,
                MAX(COALESCE(mil.theoretical_req_qty, 0)) AS theoretical_req_qty,
                SUM(COALESCE(mil.issued_qty, 0)) AS issued_qty,
                SUM(COALESCE(mil.returned_qty, 0)) AS returned_qty,
                SUM(COALESCE(mil.extra_issued_qty, 0)) AS extra_issued_qty,
                SUM(COALESCE(mil.extra_returned_qty, 0)) AS extra_returned_qty,
                SUM(COALESCE(mil.issued_qty, 0) - COALESCE(mil.returned_qty, 0)) AS actual_consumption
            FROM target_manifests tm
            JOIN material_issue_line mil
                ON mil.manifest_id = tm.manifest_id
            GROUP BY tm.manifest_id, mil.component_id
        ),
        combined_lines AS (
            SELECT
                COALESCE(b.manifest_id, i.manifest_id) AS manifest_id,
                COALESCE(b.component_id, i.component_id) AS component_id,
                COALESCE(b.qty_per_unit, 0) AS qty_per_unit,
                b.qty_per_unit AS raw_bom_qpu,
                COALESCE(i.theoretical_req_qty, 0) AS line_theoretical_req_qty,
                COALESCE(i.issued_qty, 0) AS issued_qty,
                COALESCE(i.returned_qty, 0) AS returned_qty,
                COALESCE(i.extra_issued_qty, 0) AS extra_issued_qty,
                COALESCE(i.extra_returned_qty, 0) AS extra_returned_qty,
                COALESCE(i.actual_consumption, 0) AS actual_consumption
            FROM bom_direct b
            FULL OUTER JOIN issued_agg i
                ON i.manifest_id = b.manifest_id
               AND i.component_id = b.component_id
        )
        SELECT
            tm.manifest_id,
            tm.dispatch_no,
            tm.batch_type,
            TO_CHAR(tm.dispatch_created_at, 'YYYY-MM-DD') AS batch_date,
            COALESCE(tm.tally_voucher_no, '') AS tally_voucher_no,
            tm.fg_sku,
            tm.fg_name,
            rm.sku AS rm_sku,
            rm.name AS rm_name,
            COALESCE(rm.unit_of_measure, 'Nos') AS uom,
            tm.planned_qty,
            ROUND(cl.qty_per_unit::numeric, 4) AS qty_per_unit,
            ROUND(
                CASE
                    WHEN cl.raw_bom_qpu IS NOT NULL THEN (tm.planned_qty * cl.raw_bom_qpu)
                    ELSE cl.line_theoretical_req_qty
                END::numeric,
                2
            ) AS bom_required_qty,
            ROUND(cl.issued_qty::numeric, 2) AS issued_qty,
            ROUND(cl.extra_issued_qty::numeric, 2) AS extra_issued_qty,
            ROUND(cl.returned_qty::numeric, 2) AS returned_qty,
            ROUND(cl.extra_returned_qty::numeric, 2) AS extra_returned_qty,
            ROUND(cl.actual_consumption::numeric, 2) AS actual_consumption,
            ROUND(
                (
                    cl.actual_consumption -
                    CASE
                        WHEN cl.raw_bom_qpu IS NOT NULL THEN (tm.planned_qty * cl.raw_bom_qpu)
                        ELSE cl.line_theoretical_req_qty
                    END
                )::numeric,
                2
            ) AS variance_qty,
            ROUND(
                COALESCE(
                    NULLIF(rm.purchase_unit_rate, 0),
                    NULLIF(rm.cop, 0),
                    NULLIF(rm.landing_price, 0),
                    NULLIF(rm.cogs, 0),
                    0
                )::numeric,
                2
            ) AS rate_per_unit,
            ROUND(
                (
                    cl.actual_consumption *
                    COALESCE(
                        NULLIF(rm.purchase_unit_rate, 0),
                        NULLIF(rm.cop, 0),
                        NULLIF(rm.landing_price, 0),
                        NULLIF(rm.cogs, 0),
                        0
                    )
                )::numeric,
                2
            ) AS total_amount
        FROM combined_lines cl
        JOIN target_manifests tm
            ON tm.manifest_id = cl.manifest_id
        JOIN products rm
            ON rm.id = cl.component_id
        WHERE
            cl.issued_qty > 0
            OR cl.extra_issued_qty > 0
            OR cl.actual_consumption > 0
            OR (
                CASE
                    WHEN cl.raw_bom_qpu IS NOT NULL THEN (tm.planned_qty * cl.raw_bom_qpu)
                    ELSE cl.line_theoretical_req_qty
                END
            ) > 0
        ORDER BY
            tm.manifest_id,
            tm.fg_sku,
            rm.sku
        """

        rows = db.session.execute(text(sql), params).fetchall()
        if not rows:
            return APIResponse.respond(
                {
                    "message": f"No Tally-completed batches found between {from_date_str} and {to_date_str}."
                },
                404,
            )

        records = []
        for r in rows:
            records.append(
                {
                    "manifest_id": int(r[0]),
                    "dispatch_no": r[1] or "",
                    "batch_type": r[2] or "normal",
                    "batch_date": r[3] or "",
                    "tally_voucher_no": r[4] or "",
                    "fg_sku": r[5] or "",
                    "fg_name": r[6] or "",
                    "rm_sku": r[7] or "",
                    "rm_name": r[8] or "",
                    "uom": r[9] or "Nos",
                    "planned_qty": float(r[10] or 0),
                    "qty_per_unit": float(r[11] or 0),
                    "bom_required_qty": float(r[12] or 0),
                    "issued_qty": float(r[13] or 0),
                    "extra_issued_qty": float(r[14] or 0),
                    "returned_qty": float(r[15] or 0),
                    "extra_returned_qty": float(r[16] or 0),
                    "actual_consumption": float(r[17] or 0),
                    "variance_qty": float(r[18] or 0),
                    "rate_per_unit": float(r[19] or 0),
                    "total": float(r[20] or 0),
                }
            )

        df = pd.DataFrame(records)

        output = BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            sheet_name = "BOM_Vs_Actual_Tally"
            df.to_excel(writer, index=False, sheet_name=sheet_name)
            ws = writer.sheets[sheet_name]

            header_fill = PatternFill(
                start_color="0F172A", end_color="0F172A", fill_type="solid"
            )
            header_font = Font(bold=True, color="FFFFFF")
            for col_idx in range(1, len(df.columns) + 1):
                cell = ws.cell(row=1, column=col_idx)
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center", vertical="center")

            numeric_cols = {
                "planned_qty",
                "qty_per_unit",
                "bom_required_qty",
                "issued_qty",
                "extra_issued_qty",
                "returned_qty",
                "extra_returned_qty",
                "actual_consumption",
                "variance_qty",
                "rate_per_unit",
                "total",
            }
            col_names = list(df.columns)
            total_row_idx = len(df) + 2
            ws.cell(row=total_row_idx, column=1, value="TOTAL").font = Font(bold=True)

            sum_cols = {
                "bom_required_qty",
                "issued_qty",
                "extra_issued_qty",
                "returned_qty",
                "extra_returned_qty",
                "actual_consumption",
                "variance_qty",
                "total",
            }

            for idx, col_name in enumerate(col_names, start=1):
                if col_name in numeric_cols:
                    num_fmt = "0.0000" if col_name == "qty_per_unit" else "#,##0.00"
                    for row_idx in range(2, total_row_idx):
                        ws.cell(row=row_idx, column=idx).number_format = num_fmt
                    if col_name in sum_cols:
                        col_letter = ws.cell(row=1, column=idx).column_letter
                        total_cell = ws.cell(
                            row=total_row_idx,
                            column=idx,
                            value=f"=SUM({col_letter}2:{col_letter}{total_row_idx - 1})",
                        )
                        total_cell.font = Font(bold=True)
                        total_cell.number_format = "#,##0.00"

                max_len = max(
                    [len(str(col_name))]
                    + [len(str(v)) for v in df[col_name].head(200).tolist()]
                )
                ws.column_dimensions[
                    ws.cell(row=1, column=idx).column_letter
                ].width = min(max_len + 4, 42)

        output.seek(0)

        req_user = User.query.get(user_id)
        user_name = (
            getattr(req_user, "name", None)
            or (
                req_user.email.split("@")[0]
                if getattr(req_user, "email", None)
                else f"User #{user_id}"
            )
        )
        now_ist = helpers.get_ist_now()
        last_meta = {
            "from_date": from_date_str,
            "to_date": to_date_str,
            "downloaded_at": (
                now_ist.isoformat() if hasattr(now_ist, "isoformat") else str(now_ist)
            ),
            "downloaded_by": user_name,
            "location": location,
            "row_count": len(records),
        }
        setting = AppSettings.query.filter_by(setting_key=setting_key).first()
        if setting:
            setting.setting_value = json.dumps(last_meta)
        else:
            db.session.add(
                AppSettings(setting_key=setting_key, setting_value=json.dumps(last_meta))
            )
        db.session.commit()

        filename = f"BOM_Vs_Actual_Tally_{from_date_str}_to_{to_date_str}.xlsx"
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        db.session.rollback()
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))
