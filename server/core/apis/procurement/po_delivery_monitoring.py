from datetime import date, datetime, timedelta
import io
import csv
from flask import Blueprint, request, jsonify, make_response
from sqlalchemy import or_, and_, desc, asc, cast, String

from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs import helpers
from core.models.procurement.mr import MR
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from core.models.procurement.mr_payment_timeline import MRPaymentTimeline
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.product.product import Product
from core.models.user.user import User
from core.models.procurement.gate_entry_point import GateEntry
from core.models.procurement.po_delivery_monitoring import (
    FollowUpLog,
    AuditLog,
    DataIssueLog,
    get_ist_today,
)

po_monitoring_bp = Blueprint("po_monitoring_bp", __name__)

# Allowed PO/MR Types for PO Delivery Timeline Monitoring
# 1: Raw Material, 2: Finished Goods, 3: Job Work, 4: Packaging Material
ALLOWED_MR_TYPE_IDS = [1, 2, 3, 4]


def _trigger_planner_sync_safe():
    try:
        from core.apis.planner.beauty_planner import (
            invalidate_planner_cache,
            sync_po_deliveries_to_planner,
        )

        invalidate_planner_cache()
        sync_po_deliveries_to_planner()
        try:
            from core import cache

            if cache:
                cache.set("planner_po_synced", True, timeout=300)
        except Exception:
            pass
    except Exception as e:
        print(f"Warning: Failed to sync PO deliveries to planner: {e}")
        try:
            from core.apis.planner.beauty_planner import invalidate_planner_cache

            invalidate_planner_cache()
        except Exception:
            pass


def parse_strict_dmy(date_str):
    """Strictly parse dd-mm-yyyy or yyyy-mm-dd format. Returns date object or None."""
    if not date_str or not isinstance(date_str, str):
        return None
    date_str = date_str.strip()
    for fmt in ("%d-%m-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(date_str, fmt).date()
        except ValueError:
            continue
    return None


def get_current_user_info():
    """Extract optional user info from Authorization header or fallback."""
    auth_header = request.headers.get("Authorization")
    user_name = "Procurement Executive"
    user_role = 1
    if auth_header and "Bearer " in auth_header:
        token = auth_header.split()[1]
        try:
            import jwt, os

            data = jwt.decode(
                token, os.getenv("FLASK_SECRET_KEY"), algorithms=["HS256"]
            )
            user = User.get_by_id(data.get("user_id"))
            if user:
                user_name = user.name or user.email or f"User-{user.id}"
                user_role = data.get("role", 1)
        except Exception:
            pass
    return user_name, user_role


def compute_timeline_status(
    delivery_date,
    planned_qty,
    dispatched_qty=0,
    received_qty=0,
    awb="",
    actual_dispatch_date="",
    status_override="",
    today=None,
):
    if today is None:
        today = get_ist_today()

    planned_qty = float(planned_qty or 0)
    dispatched_qty = float(dispatched_qty or 0)
    received_qty = float(received_qty or 0)

    # 0. Explicit Gate-Entry driven statuses (Closed / Inward Received / QC Pending)
    if status_override in ["Closed", "Completed"]:
        return {
            "status": "Closed",
            "pending_qty": 0,
            "delay_days": 0,
        }
    if status_override == "Inward Received":
        return {
            "status": "Inward Received",
            "pending_qty": max(0, planned_qty - received_qty),
            "delay_days": 0,
        }
    if status_override == "QC Pending":
        return {
            "status": "QC Pending",
            "pending_qty": max(0, planned_qty - received_qty),
            "delay_days": 0,
        }

    # 1. Received / Inwarded / Completed check (via Gate Entry, GRN, or explicit receive)
    if (received_qty >= planned_qty and planned_qty > 0) or status_override in [
        "Received"
    ]:
        status = "Received"
        pending_qty = 0
        delay_days = 0
    elif received_qty > 0 and received_qty < planned_qty:
        status = "Partially Received"
        pending_qty = max(0, planned_qty - received_qty)
        delay_days = (
            (today - delivery_date).days
            if (delivery_date and today > delivery_date)
            else 0
        )
    # 2. Pending / Due Today / Delayed check based on delivery date
    elif delivery_date == today:
        status = "Due Today"
        pending_qty = max(0, planned_qty - received_qty)
        delay_days = 0
    elif delivery_date and delivery_date < today:
        status = "Delayed"
        pending_qty = max(0, planned_qty - received_qty)
        delay_days = (today - delivery_date).days
    else:
        status = "Pending"
        pending_qty = max(0, planned_qty - received_qty)
        delay_days = 0

    return {
        "status": status,
        "pending_qty": pending_qty,
        "delay_days": max(0, delay_days),
    }


def get_po_gate_entries_map(po_numbers=None):
    """Fetches GateEntry records and maps them by PO number.
    Returns:
      po_ge_list: dict mapping clean_po_number -> list of GateEntry dicts
      po_sku_received: dict mapping clean_po_number -> { skuid: total_received_qty }
    """
    try:
        query = GateEntry.query.filter(GateEntry.po_number.isnot(None))
        if po_numbers:
            clean_pos = [p.strip() for p in po_numbers if p and p.strip()]
            if clean_pos:
                query = query.filter(GateEntry.po_number.in_(clean_pos))

        ges = query.order_by(GateEntry.in_time.asc()).all()
        po_ge_list = {}
        po_sku_received = {}

        for g in ges:
            po = (g.po_number or "").strip()
            if not po:
                continue
            if po not in po_ge_list:
                po_ge_list[po] = []
            po_ge_list[po].append(
                {
                    "id": g.id,
                    "gate_entry_no": g.gate_entry_no,
                    "status": g.status,
                    "in_time": g.in_time.strftime("%d-%m-%Y") if g.in_time else "",
                    "grn_number": g.grn_number or "",
                    "purchase_booking_number": g.purchase_booking_number or "",
                    "bill_no": g.bill_no or "",
                }
            )

            if po not in po_sku_received:
                po_sku_received[po] = {}

            for item in g.identified_items or []:
                if isinstance(item, dict) and item.get("skuid"):
                    sid = int(item["skuid"])
                    rq = float(item.get("received_qty") or item.get("qty") or 0)
                    po_sku_received[po][sid] = po_sku_received[po].get(sid, 0.0) + rq

        return po_ge_list, po_sku_received
    except Exception as e:
        print(f"Error querying gate entries: {e}")
        return {}, {}


def get_timeline_audit_aggregates():
    """Returns mapping of timeline_id -> {received_qty, dispatched_qty, awb, actual_dispatch_date, status, dispatched_by, dispatched_at}."""
    agg = {}
    logs = (
        AuditLog.query.filter(
            AuditLog.entity_name == "mr_delivery_timeline",
            AuditLog.action.in_(["RECEIVE", "DISPATCH"]),
        )
        .order_by(AuditLog.timestamp.asc())
        .all()
    )
    for log in logs:
        tid = str(log.entity_id)
        if tid not in agg:
            agg[tid] = {
                "received_qty": 0.0,
                "dispatched_qty": 0.0,
                "awb": "",
                "actual_dispatch_date": "",
                "status": "Pending",
                "dispatched_by": "",
                "dispatched_at": "",
            }
        val = log.new_value or {}
        if log.action == "RECEIVE":
            agg[tid]["received_qty"] = max(
                agg[tid]["received_qty"], float(val.get("received_qty") or 0)
            )
        elif log.action == "DISPATCH":
            d_qty = float(val.get("dispatch_qty") or 0)
            agg[tid]["dispatched_qty"] = max(agg[tid]["dispatched_qty"], d_qty)
            if val.get("awb"):
                agg[tid]["awb"] = val.get("awb")
            if val.get("actual_dispatch_date"):
                agg[tid]["actual_dispatch_date"] = val.get("actual_dispatch_date")
            if val.get("status"):
                agg[tid]["status"] = val.get("status")
            disp_by = val.get("dispatched_by") or log.user_id
            if disp_by:
                agg[tid]["dispatched_by"] = disp_by
            disp_at = val.get("dispatched_at") or (
                log.timestamp.strftime("%d-%b-%Y %I:%M %p") if log.timestamp else ""
            )
            if disp_at:
                agg[tid]["dispatched_at"] = disp_at
    return agg


def get_released_or_completed_mr_filter():
    """Only include POs that are released or completed."""
    return or_(
        MR.po_released_date.isnot(None),
        MR.po_drive_id.isnot(None),
        MR.vendor_informed.is_(True),
        MR.purchase_booking_ref_number.isnot(None),
    )


# ==============================================================================
# 1. CONTROL TOWER / DASHBOARD METRICS
# ==============================================================================
@po_monitoring_bp.route("/dashboard", methods=["GET"], strict_slashes=False)
def get_control_tower_metrics():
    try:
        today = get_ist_today()
        seven_days_later = today + timedelta(days=7)
        agg = get_timeline_audit_aggregates()
        ge_list_map, ge_sku_map = get_po_gate_entries_map()

        # Query all real delivery timelines connected to released or completed MRs
        timelines_query = (
            db.session.query(MRDeliveryTimeline, MR, Product, User, MRType)
            .join(MR, MRDeliveryTimeline.mrid == MR.id)
            .join(Product, MRDeliveryTimeline.skuid == Product.id)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .order_by(MRDeliveryTimeline.delivery_date.asc())
            .all()
        )

        total_open_pos = set()
        delayed_lines_count = 0
        due_today_count = 0
        due_next_7_days_count = 0
        total_pending_qty = 0
        needs_action_today = []
        vendor_delays = {}
        weekly_trend = {
            "3 Weeks Ago": {"on_time": 0, "delayed": 0},
            "2 Weeks Ago": {"on_time": 0, "delayed": 0},
            "Last Week": {"on_time": 0, "delayed": 0},
            "This Week": {"on_time": 0, "delayed": 0},
        }

        for dt, mr, prod, vendor_user, mr_type in timelines_query:
            vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")
            po_number = mr.po_number or f"MR-{mr.id}"
            po_type = mr_type.name if mr_type else "Standard PO"
            planned_qty = int(dt.quantity or 0)
            info = agg.get(
                str(dt.id),
                {
                    "received_qty": 0.0,
                    "dispatched_qty": 0.0,
                    "awb": "",
                    "actual_dispatch_date": "",
                },
            )

            po_clean = (mr.po_number or "").strip()
            ge_sku_rec = ge_sku_map.get(po_clean, {}).get(dt.skuid, 0.0)
            final_received_qty = max(info["received_qty"], ge_sku_rec)

            dt_act_disp = (
                dt.actual_dispatch_date.strftime("%d-%m-%Y")
                if getattr(dt, "actual_dispatch_date", None)
                else ""
            )
            dt_awb = getattr(dt, "awb", "") or ""
            dt_disp_qty = float(getattr(dt, "dispatched_qty", 0) or 0)
            dt_status = getattr(dt, "status", "") or ""

            final_awb = dt_awb or info.get("awb", "")
            final_disp_date = dt_act_disp or info.get("actual_dispatch_date", "")
            final_disp_qty = (
                dt_disp_qty if dt_disp_qty > 0 else info.get("dispatched_qty", 0.0)
            )
            final_status_override = (
                dt_status
                if dt_status and dt_status != "Pending"
                else info.get("status", "")
            )

            effective_date = (
                getattr(dt, "revised_delivery_date", None) or dt.delivery_date
            )
            status_info = compute_timeline_status(
                effective_date,
                planned_qty,
                dispatched_qty=final_disp_qty,
                received_qty=final_received_qty,
                awb=final_awb,
                actual_dispatch_date=final_disp_date,
                status_override=final_status_override,
                today=today,
            )
            st = status_info["status"]
            pending = status_info["pending_qty"]
            del_days = status_info["delay_days"]

            if pending > 0:
                total_open_pos.add(po_number)
                total_pending_qty += pending

            if st == "Delayed":
                delayed_lines_count += 1
                vendor_delays[vendor_name] = vendor_delays.get(vendor_name, 0) + 1
            elif st == "Due Today":
                due_today_count += 1

            if (
                effective_date
                and today <= effective_date <= seven_days_later
                and pending > 0
            ):
                due_next_7_days_count += 1

            # Needs action today (Delayed or Due Today)
            if st in ["Delayed", "Due Today"] and pending > 0:
                needs_action_today.append(
                    {
                        "schedule_id": dt.id,
                        "po_number": po_number,
                        "po_type": po_type,
                        "mr_id": f"MR {mr.id}",
                        "vendor": vendor_name,
                        "sku": prod.sku,
                        "part_no": dt.delivery_label or "Part 1",
                        "planned_qty": planned_qty,
                        "pending_qty": pending,
                        "original_promised_dispatch_date": (
                            dt.delivery_date.strftime("%d-%m-%Y")
                            if dt.delivery_date
                            else ""
                        ),
                        "revised_delivery_date": (
                            dt.revised_delivery_date.strftime("%d-%m-%Y")
                            if getattr(dt, "revised_delivery_date", None)
                            else ""
                        ),
                        "planned_dispatch_date": (
                            effective_date.strftime("%d-%m-%Y")
                            if effective_date
                            else ""
                        ),
                        "split_from_label": getattr(dt, "split_from_label", "") or "",
                        "delay_days": del_days,
                        "status": st,
                        "awb": info["awb"],
                        "last_follow_up": "Pending Follow-up",
                        "next_follow_up": (
                            effective_date.strftime("%d-%m-%Y")
                            if effective_date
                            else "-"
                        ),
                    }
                )

        # Sort needs action today by delay days desc
        needs_action_today.sort(
            key=lambda x: (x["delay_days"], x["status"] == "Due Today"), reverse=True
        )

        # Real payment timeline query from MRPaymentTimeline (for released or completed POs)
        payments_query = (
            db.session.query(MRPaymentTimeline, MR)
            .join(MR, MRPaymentTimeline.mrid == MR.id)
            .filter(
                get_released_or_completed_mr_filter(),
                MRPaymentTimeline.payment_date <= seven_days_later,
            )
            .all()
        )
        payments_due_count = len(payments_query)
        payments_due_amount = sum(float(p.amount or 0) for p, _ in payments_query)

        # Weekly trend
        for dt, mr, prod, vendor_user, _ in timelines_query:
            if dt.delivery_date:
                days_diff = (today - dt.delivery_date).days
                bucket = None
                if 0 <= days_diff < 7:
                    bucket = "This Week"
                elif 7 <= days_diff < 14:
                    bucket = "Last Week"
                elif 14 <= days_diff < 21:
                    bucket = "2 Weeks Ago"
                elif 21 <= days_diff < 28:
                    bucket = "3 Weeks Ago"

                if bucket:
                    calc = compute_timeline_status(
                        dt.delivery_date, int(dt.quantity or 0), today=today
                    )
                    if calc["status"] == "Delayed":
                        weekly_trend[bucket]["delayed"] += 1
                    else:
                        weekly_trend[bucket]["on_time"] += 1

        delays_by_vendor = [
            {"vendor": v, "delayed_lines": count}
            for v, count in sorted(
                vendor_delays.items(), key=lambda x: x[1], reverse=True
            )
        ]

        weekly_chart = [
            {"week": k, "on_time": v["on_time"], "delayed": v["delayed"]}
            for k, v in weekly_trend.items()
        ]

        # Vendor scorecard from real data
        all_vendors = list(
            set((u.name if u else "Unknown") for _, _, _, u, _ in timelines_query)
        )
        vendor_performance = []
        for v in all_vendors:
            v_items = [
                t
                for t, m, p, u, _ in timelines_query
                if (u.name if u else "Unknown") == v
            ]
            total_v = len(v_items)
            delayed_v = sum(
                1
                for t in v_items
                if compute_timeline_status(
                    t.delivery_date,
                    int(t.quantity or 0),
                    dispatched_qty=agg.get(str(t.id), {}).get("dispatched_qty", 0),
                    received_qty=agg.get(str(t.id), {}).get("received_qty", 0),
                    awb=agg.get(str(t.id), {}).get("awb", ""),
                    today=today,
                )["status"]
                == "Delayed"
            )
            on_time_pct = (
                round(((total_v - delayed_v) / total_v * 100), 1)
                if total_v > 0
                else 100
            )
            delays = [
                compute_timeline_status(
                    t.delivery_date,
                    int(t.quantity or 0),
                    dispatched_qty=agg.get(str(t.id), {}).get("dispatched_qty", 0),
                    received_qty=agg.get(str(t.id), {}).get("received_qty", 0),
                    today=today,
                )["delay_days"]
                for t in v_items
                if compute_timeline_status(
                    t.delivery_date,
                    int(t.quantity or 0),
                    dispatched_qty=agg.get(str(t.id), {}).get("dispatched_qty", 0),
                    received_qty=agg.get(str(t.id), {}).get("received_qty", 0),
                    today=today,
                )["delay_days"]
                > 0
            ]
            avg_delay = round(sum(delays) / len(delays), 1) if delays else 0

            vendor_performance.append(
                {
                    "vendor": v,
                    "total_lines": total_v,
                    "on_time_pct": on_time_pct,
                    "avg_delay_days": avg_delay,
                    "fill_rate_pct": 100,
                    "splits_count": sum(
                        1 for t in v_items if "Part" in (t.delivery_label or "")
                    ),
                }
            )

        # Count Open & Overdue POs missing delivery timelines (exclude Tally closed/short-closed)
        open_opr_pos_subquery = (
            db.session.query(OpenPurchaseOrder.order_number)
            .filter(OpenPurchaseOrder.is_open == True)
            .distinct()
        )
        timelines_mrid_subquery = db.session.query(MRDeliveryTimeline.mrid).distinct()
        unscheduled_pos_count = (
            db.session.query(MR.id)
            .filter(MR.po_number.in_(open_opr_pos_subquery))
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .filter(~MR.id.in_(timelines_mrid_subquery))
            .count()
        )
        all_unscheduled_pos_count = (
            db.session.query(MR.id)
            .filter(get_released_or_completed_mr_filter())
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .filter(~MR.id.in_(timelines_mrid_subquery))
            .count()
        )

        return APIResponse.respond(
            {
                "kpis": {
                    "total_open_pos": len(total_open_pos),
                    "delayed_lines": delayed_lines_count,
                    "due_today": due_today_count,
                    "due_next_7_days": due_next_7_days_count,
                    "total_pending_qty": total_pending_qty,
                    "payments_due_next_7_days_count": payments_due_count,
                    "payments_due_next_7_days_amount": payments_due_amount,
                    "unscheduled_pos_count": unscheduled_pos_count,
                },
                "needs_action_today": needs_action_today,
                "delays_by_vendor": delays_by_vendor,
                "weekly_trend": weekly_chart,
                "vendor_performance": vendor_performance,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ==============================================================================
# 2. MAIN PO TRACKER TABLE (Includes PO Type: Job Work / Raw Material / etc.)
# ==============================================================================
@po_monitoring_bp.route("/schedules", methods=["GET"], strict_slashes=False)
def list_delivery_schedules():
    try:
        today = get_ist_today()
        agg = get_timeline_audit_aggregates()
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 1000, type=int)
        vendor_filter = request.args.get("vendor", "").strip()
        po_filter = request.args.get("po_number", "").strip()
        po_type_filter = request.args.get("po_type", "").strip()
        sku_filter = request.args.get("sku", "").strip()
        status_filter = request.args.get("status", "").strip()
        search_filter = request.args.get("search", "").strip()
        delayed_only = request.args.get("delayed_only", "false").lower() == "true"
        sort_by = request.args.get("sort_by", "delivery_date_asc").strip()
        date_filter = request.args.get("date_filter", "all").strip()

        query = (
            db.session.query(MRDeliveryTimeline, MR, Product, User, MRType)
            .join(MR, MRDeliveryTimeline.mrid == MR.id)
            .join(Product, MRDeliveryTimeline.skuid == Product.id)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
        )

        if vendor_filter and vendor_filter.lower() != "all":
            query = query.filter(User.name.ilike(f"%{vendor_filter}%"))
        if po_filter:
            query = query.filter(MR.po_number.ilike(f"%{po_filter}%"))
        if po_type_filter and po_type_filter.lower() != "all":
            query = query.filter(MRType.name.ilike(f"%{po_type_filter}%"))
        if sku_filter:
            query = query.filter(Product.sku.ilike(f"%{sku_filter}%"))

        if search_filter:
            sf = f"%{search_filter}%"
            query = query.filter(
                or_(
                    MR.po_number.ilike(sf),
                    User.name.ilike(sf),
                    Product.sku.ilike(sf),
                    MRType.name.ilike(sf),
                    MRDeliveryTimeline.delivery_label.ilike(sf),
                    cast(MR.id, String).ilike(sf),
                )
            )

        if date_filter and date_filter.lower() != "all":
            df = date_filter.lower()
            if df == "today":
                query = query.filter(
                    cast(MRDeliveryTimeline.created_at, db.Date) == today
                )
            elif df == "this_week":
                query = query.filter(
                    MRDeliveryTimeline.created_at >= (today - timedelta(days=7))
                )
            elif df == "this_month":
                query = query.filter(
                    MRDeliveryTimeline.created_at >= today.replace(day=1)
                )
            elif df == "due_today":
                query = query.filter(MRDeliveryTimeline.delivery_date == today)
            elif df == "due_this_week":
                query = query.filter(
                    MRDeliveryTimeline.delivery_date >= today,
                    MRDeliveryTimeline.delivery_date <= today + timedelta(days=7),
                )

        ge_list_map, ge_sku_map = get_po_gate_entries_map()

        if sort_by == "created_desc":
            query = query.order_by(
                desc(MRDeliveryTimeline.created_at), desc(MRDeliveryTimeline.id)
            )
        elif sort_by == "created_asc":
            query = query.order_by(
                asc(MRDeliveryTimeline.created_at), asc(MRDeliveryTimeline.id)
            )
        elif sort_by == "updated_desc":
            query = query.order_by(
                desc(MRDeliveryTimeline.updated_at), desc(MRDeliveryTimeline.id)
            )
        elif sort_by == "delivery_date_desc":
            query = query.order_by(
                desc(MRDeliveryTimeline.delivery_date), desc(MRDeliveryTimeline.id)
            )
        else:
            query = query.order_by(
                asc(MRDeliveryTimeline.delivery_date), asc(MRDeliveryTimeline.id)
            )

        results = query.all()

        rows = []
        for dt, mr, prod, vendor_user, mr_type in results:
            vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")
            po_number = mr.po_number or f"MR-{mr.id}"
            po_type = mr_type.name if mr_type else "Standard PO"
            planned_qty = int(dt.quantity or 0)
            info = agg.get(
                str(dt.id),
                {
                    "received_qty": 0.0,
                    "dispatched_qty": 0.0,
                    "awb": "",
                    "actual_dispatch_date": "",
                    "status": "Pending",
                    "dispatched_by": "",
                    "dispatched_at": "",
                },
            )

            # Gate Entry mapping
            po_clean = (mr.po_number or "").strip()
            ge_list = ge_list_map.get(po_clean, [])
            ge_sku_rec = ge_sku_map.get(po_clean, {}).get(dt.skuid, 0.0)
            final_received_qty = max(info["received_qty"], ge_sku_rec)

            ge_nos = getattr(dt, "gate_entry_no", None) or ", ".join(
                filter(None, [g.get("gate_entry_no") for g in ge_list])
            )
            ge_statuses = ", ".join(
                filter(
                    None, list(set(g.get("status") for g in ge_list if g.get("status")))
                )
            )
            if getattr(dt, "status", None) in [
                "Inward Received",
                "Closed",
                "QC Pending",
            ]:
                ge_statuses = dt.status
            ge_dates = ", ".join(
                filter(None, [g.get("in_time") for g in ge_list if g.get("in_time")])
            )
            grn_nos = ", ".join(
                filter(
                    None, [g.get("grn_number") for g in ge_list if g.get("grn_number")]
                )
            )

            # Gate Entry mapping
            po_clean = (mr.po_number or "").strip()
            ge_list = ge_list_map.get(po_clean, [])
            ge_sku_rec = ge_sku_map.get(po_clean, {}).get(dt.skuid, 0.0)
            final_received_qty = max(info["received_qty"], ge_sku_rec)

            ge_nos = getattr(dt, "gate_entry_no", None) or ", ".join(
                filter(None, [g.get("gate_entry_no") for g in ge_list])
            )
            ge_statuses = ", ".join(
                filter(
                    None, list(set(g.get("status") for g in ge_list if g.get("status")))
                )
            )
            if getattr(dt, "status", None) in [
                "Inward Received",
                "Closed",
                "QC Pending",
            ]:
                ge_statuses = dt.status
            ge_dates = ", ".join(
                filter(None, [g.get("in_time") for g in ge_list if g.get("in_time")])
            )
            grn_nos = ", ".join(
                filter(
                    None, [g.get("grn_number") for g in ge_list if g.get("grn_number")]
                )
            )

            # Check direct columns on dt, fallback to audit agg
            dt_act_disp = (
                dt.actual_dispatch_date.strftime("%d-%m-%Y")
                if getattr(dt, "actual_dispatch_date", None)
                else ""
            )
            dt_awb = getattr(dt, "awb", "") or ""
            dt_disp_qty = float(getattr(dt, "dispatched_qty", 0) or 0)
            dt_status = getattr(dt, "status", "") or ""
            dt_disp_by = getattr(dt, "dispatched_by", "") or ""
            dt_disp_at = (
                dt.dispatched_at.strftime("%d-%b-%Y %I:%M %p")
                if getattr(dt, "dispatched_at", None)
                else ""
            )

            final_awb = dt_awb or info.get("awb", "")
            final_disp_date = dt_act_disp or info.get("actual_dispatch_date", "")
            final_disp_qty = (
                dt_disp_qty if dt_disp_qty > 0 else info.get("dispatched_qty", 0.0)
            )
            final_status_override = (
                dt_status
                if dt_status and dt_status != "Pending"
                else info.get("status", "")
            )
            final_disp_by = dt_disp_by or info.get("dispatched_by", "")
            final_disp_at = dt_disp_at or info.get("dispatched_at", "")

            effective_date = (
                getattr(dt, "revised_delivery_date", None) or dt.delivery_date
            )
            calc = compute_timeline_status(
                effective_date,
                planned_qty,
                dispatched_qty=final_disp_qty,
                received_qty=final_received_qty,
                awb=final_awb,
                actual_dispatch_date=final_disp_date,
                status_override=final_status_override,
                today=today,
            )
            st = calc["status"]
            delay = calc["delay_days"]

            if delayed_only and st != "Delayed":
                continue
            if status_filter and status_filter.lower() != "all":
                sf_lower = status_filter.lower()
                st_lower = st.lower()
                if sf_lower in ["received", "completed"]:
                    if st_lower not in ["received", "completed"]:
                        continue
                elif sf_lower in ["in transit", "dispatched"]:
                    if st_lower not in ["in transit", "dispatched"]:
                        continue
                elif st_lower != sf_lower:
                    continue

            delivery_label = dt.delivery_label or f"{mr.id}/Delivery 1"
            rows.append(
                {
                    "id": dt.id,
                    "schedule_id": dt.id,
                    "po_line_id": dt.skuid,
                    "mr_id": f"MR {mr.id}",
                    "mrid_raw": mr.id,
                    "po_number": po_number,
                    "po_type": po_type,
                    "vendor": vendor_name,
                    "sku": prod.sku,
                    "product_name": prod.name or "",
                    "part_no": delivery_label,
                    "delivery_label": delivery_label,
                    "delivery_group_key": f"{mr.id}::{delivery_label}",
                    "promised_qty": planned_qty,
                    "original_promised_dispatch_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "revised_delivery_date": (
                        dt.revised_delivery_date.strftime("%d-%m-%Y")
                        if getattr(dt, "revised_delivery_date", None)
                        else ""
                    ),
                    "planned_qty": planned_qty,
                    "dispatched_qty": final_disp_qty,
                    "received_qty": final_received_qty,
                    "pending_qty": calc["pending_qty"],
                    "planned_dispatch_date": (
                        effective_date.strftime("%d-%m-%Y") if effective_date else ""
                    ),
                    "actual_dispatch_date": final_disp_date,
                    "split_from_label": getattr(dt, "split_from_label", "") or "",
                    "delay_days": delay,
                    "awb": final_awb,
                    "status": st,
                    "dispatched_by": final_disp_by,
                    "dispatched_at": final_disp_at,
                    "gate_entry_no": ge_nos,
                    "gate_entry_status": ge_statuses,
                    "gate_entry_date": ge_dates,
                    "grn_number": grn_nos,
                    "gate_entries": ge_list,
                    "delay_reason": "",
                    "confirmed_by_vendor": "",
                    "remarks": f"Connected to MR {mr.id}",
                    "last_follow_up": "Initial schedule",
                    "next_follow_up": (
                        effective_date.strftime("%d-%m-%Y") if effective_date else "-"
                    ),
                    "last_vendor_response": "",
                    "created_at": (
                        dt.created_at.strftime("%d-%b-%Y %I:%M %p")
                        if getattr(dt, "created_at", None)
                        else ""
                    ),
                    "created_date_iso": (
                        dt.created_at.isoformat()
                        if getattr(dt, "created_at", None)
                        else ""
                    ),
                    "updated_at": (
                        dt.updated_at.strftime("%d-%b-%Y %I:%M %p")
                        if getattr(dt, "updated_at", None)
                        else ""
                    ),
                    "updated_date_iso": (
                        dt.updated_at.isoformat()
                        if getattr(dt, "updated_at", None)
                        else ""
                    ),
                }
            )

        total_count = len(rows)
        start_idx = (page - 1) * limit
        end_idx = start_idx + limit
        paginated_rows = rows[start_idx:end_idx]

        return APIResponse.respond(
            {
                "items": paginated_rows,
                "total": total_count,
                "page": page,
                "limit": limit,
                "total_pages": (total_count + limit - 1) // limit if limit > 0 else 1,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ==============================================================================
# 3. PO DETAIL PAGE (Supports paths with slashes e.g. PO/G/26-27/OCT004)
# ==============================================================================
@po_monitoring_bp.route("/po/<path:po_number>", methods=["GET"], strict_slashes=False)
@po_monitoring_bp.route("/po-detail", methods=["GET"], strict_slashes=False)
def get_po_detail(po_number=None):
    try:
        today = get_ist_today()
        if not po_number:
            po_number = request.args.get("po_number")

        if not po_number:
            return APIResponse.respond({"message": "PO number is required"}, 400)

        po_number = po_number.strip()

        # Find MR by po_number or by MR id
        mr = None
        if po_number.startswith("MR-") or po_number.startswith("MR "):
            mr_id_str = po_number.replace("MR-", "").replace("MR ", "").strip()
            if mr_id_str.isdigit():
                mr = MR.get_by_id(int(mr_id_str))

        if not mr:
            mr = MR.query.filter(MR.po_number == po_number).first()

        # If still not found, try partial or trimmed match
        if not mr:
            mr = MR.query.filter(MR.po_number.ilike(f"%{po_number}%")).first()

        if not mr:
            return APIResponse.respond(
                {"message": f"PO / MR '{po_number}' not found"}, 404
            )

        vendor_user = User.get_by_id(mr.vendor_code) if mr.vendor_code else None
        vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")

        mr_type = MRType.get_by_id(mr.type) if mr.type else None
        po_type = mr_type.name if mr_type else "Standard PO"

        # Delivery timelines for this MR
        timelines = MRDeliveryTimeline.get_by_mrid(mr.id)
        prod_map = {}
        agg = get_timeline_audit_aggregates()
        ge_list_map, ge_sku_map = (
            get_po_gate_entries_map([mr.po_number]) if mr.po_number else ({}, {})
        )
        po_clean = (mr.po_number or "").strip()
        ge_list = ge_list_map.get(po_clean, [])

        if timelines:
            skuid_list = [t.skuid for t in timelines]
            products = Product.query.filter(Product.id.in_(skuid_list)).all()
            prod_map = {p.id: p for p in products}

        lines_dict = {}
        for dt in timelines:
            prod = prod_map.get(dt.skuid)
            sku_name = prod.sku if prod else f"SKU-{dt.skuid}"
            info = agg.get(
                str(dt.id),
                {
                    "received_qty": 0.0,
                    "dispatched_qty": 0.0,
                    "awb": "",
                    "actual_dispatch_date": "",
                },
            )
            ge_sku_rec = ge_sku_map.get(po_clean, {}).get(dt.skuid, 0.0)
            final_rec_qty = max(info["received_qty"], ge_sku_rec)

            if sku_name not in lines_dict:
                lines_dict[sku_name] = {
                    "id": dt.skuid,
                    "sku": sku_name,
                    "promised_qty": 0,
                    "original_promised_dispatch_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "schedules": [],
                    "follow_ups": [],
                }
            lines_dict[sku_name]["promised_qty"] += int(dt.quantity or 0)
            effective_date = (
                getattr(dt, "revised_delivery_date", None) or dt.delivery_date
            )
            calc = compute_timeline_status(
                effective_date,
                int(dt.quantity or 0),
                dispatched_qty=info["dispatched_qty"],
                received_qty=final_rec_qty,
                awb=info["awb"],
                today=today,
            )
            lines_dict[sku_name]["schedules"].append(
                {
                    "id": dt.id,
                    "part_no": dt.delivery_label or "Part 1",
                    "planned_qty": int(dt.quantity or 0),
                    "original_delivery_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "revised_delivery_date": (
                        dt.revised_delivery_date.strftime("%d-%m-%Y")
                        if getattr(dt, "revised_delivery_date", None)
                        else ""
                    ),
                    "planned_dispatch_date": (
                        effective_date.strftime("%d-%m-%Y") if effective_date else ""
                    ),
                    "split_from_label": getattr(dt, "split_from_label", "") or "",
                    "status": calc["status"],
                    "delay_days": calc["delay_days"],
                    "dispatch_qty": info["dispatched_qty"],
                    "received_qty": final_rec_qty,
                    "awb": info["awb"],
                    "actual_dispatch_date": info["actual_dispatch_date"],
                    "revised": bool(getattr(dt, "revised_delivery_date", None)),
                }
            )

        # Payment timeline for this MR
        payments = MRPaymentTimeline.get_by_mrid(mr.id)
        payments_data = []
        for p in payments:
            is_overdue = bool(p.payment_date and p.payment_date < today)
            payments_data.append(
                {
                    "id": p.id,
                    "milestone": p.payment_label or "Milestone",
                    "linked_delivery_label": p.linked_delivery_label,
                    "credit_days": p.credit_days,
                    "amount": float(p.amount or 0),
                    "due_date": (
                        p.payment_date.strftime("%d-%m-%Y") if p.payment_date else ""
                    ),
                    "status": "Overdue" if is_overdue else "Pending",
                    "payment_due_before_goods_received": is_overdue,
                }
            )

        # Audit logs
        audits = (
            AuditLog.query.filter(
                or_(
                    and_(
                        AuditLog.entity_name == "mr", AuditLog.entity_id == str(mr.id)
                    ),
                    and_(
                        AuditLog.entity_name == "mr_delivery_timeline",
                        AuditLog.entity_id.in_([str(t.id) for t in timelines]),
                    ),
                )
            )
            .order_by(AuditLog.timestamp.desc())
            .all()
        )

        return APIResponse.respond(
            {
                "purchase_order": {
                    "po_number": mr.po_number or f"MR-{mr.id}",
                    "po_type": po_type,
                    "mr_id": f"MR {mr.id}",
                    "vendor": vendor_name,
                    "po_date": mr.date.strftime("%d-%m-%Y") if mr.date else "",
                    "total_promised_qty": sum(int(t.quantity or 0) for t in timelines),
                    "payment_terms": mr.payment_terms or "Standard",
                },
                "lines": list(lines_dict.values()),
                "payments": payments_data,
                "gate_entries": ge_list,
                "audit_logs": [a.to_dict() for a in audits],
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ==============================================================================
# 3B. PO DELIVERIES FOR GATE ENTRY INWARD (Lists milestones & SKU breakdown)
# ==============================================================================
@po_monitoring_bp.route("/po-deliveries", methods=["GET"], strict_slashes=False)
def get_po_deliveries_for_inward():
    try:
        po_number = request.args.get("po_number")
        if not po_number:
            return APIResponse.respond({"has_deliveries": False, "deliveries": []}, 200)

        po_number = po_number.strip()
        mr = None
        if po_number.startswith("MR-") or po_number.startswith("MR "):
            mr_id_str = po_number.replace("MR-", "").replace("MR ", "").strip()
            if mr_id_str.isdigit():
                mr = MR.get_by_id(int(mr_id_str))

        if not mr:
            mr = MR.query.filter(MR.po_number == po_number).first()
        if not mr:
            mr = MR.query.filter(MR.po_number.ilike(f"%{po_number}%")).first()

        if not mr:
            return APIResponse.respond({"has_deliveries": False, "deliveries": []}, 200)

        timelines = MRDeliveryTimeline.get_by_mrid(mr.id)
        if not timelines:
            return APIResponse.respond({"has_deliveries": False, "deliveries": []}, 200)

        from core.models.procurement.job_work import JobWork
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.sku_bifurcation import SkuBifurcation

        sb_rates = {}
        sbs = SkuBifurcation.query.filter_by(mrid=mr.id).all()
        for sb in sbs:
            if sb.rate:
                sb_rates[sb.skuid] = float(sb.rate)

        jw_rates = {}
        pr_links = SkuPRBifurcation.query.filter_by(mrid=mr.id).all()
        for p in pr_links:
            jws = JobWork.query.filter_by(prid=p.prid).all()
            for j in jws:
                if j.Vendor_rate:
                    jw_rates[j.skuid] = float(j.Vendor_rate)

        opo_rates = {}
        if mr.po_number:
            from core.models.procurement.open_purchase_order import OpenPurchaseOrder
            opos = OpenPurchaseOrder.query.filter_by(order_number=mr.po_number).all()
            for opo in opos:
                if opo.rate:
                    item_key = (opo.item_name or "").strip().lower()
                    opo_rates[item_key] = float(opo.rate)

        skuid_list = [t.skuid for t in timelines]
        prods = Product.query.filter(Product.id.in_(skuid_list)).all()
        prod_map = {p.id: p for p in prods}

        deliveries_map = {}
        for dt in timelines:
            dl = dt.delivery_label or f"{mr.id}/Delivery 1"
            if dl not in deliveries_map:
                deliveries_map[dl] = {
                    "delivery_label": dl,
                    "delivery_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "revised_delivery_date": (
                        dt.revised_delivery_date.strftime("%d-%m-%Y")
                        if dt.revised_delivery_date
                        else ""
                    ),
                    "actual_dispatch_date": (
                        dt.actual_dispatch_date.strftime("%d-%m-%Y")
                        if dt.actual_dispatch_date
                        else ""
                    ),
                    "awb": dt.awb or "",
                    "is_dispatched": bool(
                        dt.actual_dispatch_date or dt.status == "Dispatched"
                    ),
                    "status": dt.status or "Pending",
                    "gate_entry_no": dt.gate_entry_no or "",
                    "gate_entry_id": dt.gate_entry_id,
                    "items": [],
                }
            prod = prod_map.get(dt.skuid)
            sku_clean = (prod.sku or "").strip().lower() if prod else ""
            name_clean = (prod.name or "").strip().lower() if prod else ""
            rate = (
                jw_rates.get(dt.skuid)
                or sb_rates.get(dt.skuid)
                or opo_rates.get(sku_clean)
                or opo_rates.get(name_clean)
                or 0.0
            )
            deliveries_map[dl]["items"].append(
                {
                    "timeline_id": dt.id,
                    "skuid": dt.skuid,
                    "sku": prod.sku if prod else f"SKU-{dt.skuid}",
                    "product_name": prod.name if prod else "",
                    "image_url": prod.image_url if prod else "",
                    "planned_qty": float(dt.quantity or 0),
                    "rate": rate,
                    "uom": prod.unit_of_measure if prod else "PCS",
                    "is_job_work": bool(dt.skuid in jw_rates),
                }
            )

        deliveries_list = list(deliveries_map.values())
        # Prioritize deliveries with actual_dispatch_date or is_dispatched
        deliveries_list.sort(
            key=lambda d: (
                not bool(d["actual_dispatch_date"] or d["is_dispatched"]),
                d["delivery_date"],
            )
        )

        return APIResponse.respond(
            {
                "po_number": mr.po_number,
                "mr_id": mr.id,
                "has_deliveries": len(deliveries_list) > 0,
                "deliveries": deliveries_list,
            },
            200,
        )
    except Exception as e:
        return APIResponse.respond(
            {"has_deliveries": False, "deliveries": [], "error": str(e)}, 200
        )


# ==============================================================================
# 4. SPLIT / RESCHEDULE CORE FEATURE (Updates real mr_delivery_timeline)
# ==============================================================================
@po_monitoring_bp.route("/split", methods=["POST"], strict_slashes=False)
def split_delivery():
    try:
        data = request.get_json() or {}
        timeline_id = data.get("schedule_id")
        parts = data.get("parts", [])
        delay_reason = (data.get("delay_reason") or "").strip()
        confirmed_by_vendor = (data.get("confirmed_by_vendor") or "").strip()
        user_name, _ = get_current_user_info()

        if not timeline_id:
            return APIResponse.respond(
                {"message": "Delivery Timeline ID is required"}, 400
            )

        dt = db.session.get(MRDeliveryTimeline, timeline_id)
        if not dt:
            return APIResponse.respond(
                {"message": f"Timeline #{timeline_id} not found"}, 404
            )

        today = get_ist_today()
        pending_qty = int(dt.quantity or 0)
        if pending_qty <= 0:
            return APIResponse.respond(
                {"message": "Cannot split a timeline with 0 quantity"}, 400
            )

        if not delay_reason:
            return APIResponse.respond(
                {"message": "Reason for delay is mandatory"}, 400
            )
        if not confirmed_by_vendor:
            return APIResponse.respond(
                {"message": "Vendor confirmation contact is mandatory"}, 400
            )

        if not parts or not isinstance(parts, list):
            return APIResponse.respond(
                {"message": "At least one split part is required"}, 400
            )

        # Validate parts
        total_split_qty = 0
        parsed_parts = []
        for idx, p in enumerate(parts):
            p_qty = p.get("planned_qty")
            p_date_str = p.get("planned_dispatch_date")
            p_remarks = (p.get("remarks") or "").strip()

            try:
                p_qty = int(p_qty)
            except (ValueError, TypeError):
                return APIResponse.respond(
                    {"message": f"Part #{idx+1}: Quantity must be positive integer"},
                    400,
                )

            if p_qty <= 0:
                return APIResponse.respond(
                    {"message": f"Part #{idx+1}: Quantity must be greater than 0"}, 400
                )

            p_date = parse_strict_dmy(p_date_str)
            if not p_date:
                return APIResponse.respond(
                    {"message": f"Part #{idx+1}: Please select a valid date"}, 400
                )

            if p_date < today:
                return APIResponse.respond(
                    {
                        "message": f"Part #{idx+1}: New dispatch date cannot be in the past"
                    },
                    400,
                )

            total_split_qty += p_qty
            parsed_parts.append({"qty": p_qty, "date": p_date, "remarks": p_remarks})

        # Strict validation: sum of parts == pending qty
        if total_split_qty != pending_qty:
            return APIResponse.respond(
                {
                    "message": f"Sum of new parts ({total_split_qty}) does not equal pending quantity ({pending_qty}). Remaining: {pending_qty - total_split_qty}",
                    "pending_qty": pending_qty,
                    "allocated_qty": total_split_qty,
                    "remaining_to_allocate": pending_qty - total_split_qty,
                },
                400,
            )

        # 1. Update the original timeline row as Part 1
        orig_delivery_date = dt.delivery_date
        orig_label = dt.delivery_label
        old_val = {
            "id": dt.id,
            "label": dt.delivery_label,
            "qty": dt.quantity,
            "date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
        }
        dt.quantity = parsed_parts[0]["qty"]
        if parsed_parts[0]["date"] != dt.delivery_date:
            dt.revised_delivery_date = parsed_parts[0]["date"]
        dt.delivery_label = (
            f"Part 1 ({parsed_parts[0]['remarks']})"
            if parsed_parts[0]["remarks"]
            else "Part 1"
        )

        # 2. Insert the subsequent parts into mr_delivery_timeline
        created_timelines = [dt]
        for idx, p in enumerate(parsed_parts[1:], start=2):
            new_dt = MRDeliveryTimeline(
                mrid=dt.mrid,
                skuid=dt.skuid,
                delivery_label=(
                    f"Part {idx} ({p['remarks']})" if p["remarks"] else f"Part {idx}"
                ),
                delivery_date=orig_delivery_date,
                revised_delivery_date=p["date"],
                split_from_label=orig_label or "Part 1",
                quantity=float(p["qty"]),
            )
            db.session.add(new_dt)
            created_timelines.append(new_dt)

        db.session.flush()

        # 3. Log audit entry
        audit = AuditLog(
            entity_name="mr_delivery_timeline",
            entity_id=str(dt.id),
            action="SPLIT",
            old_value=old_val,
            new_value={
                "mrid": dt.mrid,
                "skuid": dt.skuid,
                "delay_reason": delay_reason,
                "confirmed_by_vendor": confirmed_by_vendor,
                "parts": [
                    {"qty": p["qty"], "date": p["date"].strftime("%d-%m-%Y")}
                    for p in parsed_parts
                ],
            },
            user_id=user_name,
        )
        db.session.add(audit)

        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Successfully split delivery into {len(parsed_parts)} parts directly in MR #{dt.mrid} delivery timeline!",
                "parts_count": len(parsed_parts),
            },
            201,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ==============================================================================
# 5. QUICK ACTIONS & DATA ISSUES
# ==============================================================================
@po_monitoring_bp.route("/vendor-follow-up-info", methods=["GET"], strict_slashes=False)
def get_vendor_follow_up_info():
    """Fetches vendor details and latest logged phone number from previous follow-ups for reference."""
    try:
        vendor_name = (request.args.get("vendor_name") or "").strip()
        mrid = request.args.get("mrid", type=int)

        vendor_user = None
        if mrid:
            mr = MR.get_by_id(mrid)
            if mr and mr.vendor_code:
                vendor_user = User.get_by_id(mr.vendor_code)
        if not vendor_user and vendor_name:
            vendor_user = User.get_by_name(vendor_name)

        base_phone = (vendor_user.phone_number if vendor_user else "") or ""
        base_email = (vendor_user.email if vendor_user else "") or ""

        # Retrieve past follow-up logs from AuditLog
        logs = (
            AuditLog.query.filter(
                AuditLog.action == "FOLLOW_UP",
                or_(
                    AuditLog.entity_name == "vendor_follow_up",
                    AuditLog.entity_name == "mr",
                ),
            )
            .order_by(AuditLog.timestamp.desc())
            .all()
        )

        history = []
        last_logged_phone = ""
        for log in logs:
            val = log.new_value or {}
            log_vendor = val.get("vendor_name") or ""
            log_mrid = val.get("mrid")
            is_match = False
            if (
                vendor_name
                and log_vendor
                and (
                    vendor_name.lower() in log_vendor.lower()
                    or log_vendor.lower() in vendor_name.lower()
                )
            ):
                is_match = True
            elif mrid and str(log_mrid) == str(mrid):
                is_match = True
            elif mrid and str(log.entity_id) == str(mrid):
                is_match = True

            if is_match:
                p_num = val.get("phone_number") or val.get("contact") or ""
                if p_num and not last_logged_phone:
                    last_logged_phone = p_num

                history.append(
                    {
                        "id": log.id,
                        "date": (
                            log.timestamp.strftime("%d-%b-%Y %I:%M %p")
                            if log.timestamp
                            else ""
                        ),
                        "user": log.user_id or "Procurement Executive",
                        "phone_number": p_num,
                        "contact_person": val.get("contact_person") or "",
                        "response": val.get("response") or "",
                        "next_follow_up_date": val.get("next_follow_up_date") or "",
                        "delivery_label": val.get("delivery_label") or "",
                        "po_number": val.get("po_number") or "",
                    }
                )

        final_phone = last_logged_phone or base_phone

        return APIResponse.respond(
            {
                "vendor_name": vendor_name or (vendor_user.name if vendor_user else ""),
                "vendor_phone": final_phone,
                "vendor_email": base_email,
                "history": history[:20],
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_monitoring_bp.route("/follow-up", methods=["POST", "OPTIONS"], strict_slashes=False)
def log_follow_up():
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        mrid = data.get("mrid") or data.get("po_line_id")
        po_number = (data.get("po_number") or "").strip()
        delivery_label = (data.get("delivery_label") or "").strip()
        vendor_name = (data.get("vendor_name") or "").strip()
        phone_number = (
            data.get("phone_number") or data.get("vendor_contact") or ""
        ).strip()
        contact_person = (data.get("contact_person") or "").strip()
        vendor_response = (data.get("vendor_response") or "").strip()
        next_follow_up_date = (data.get("next_follow_up_date") or "").strip()
        user_name, _ = get_current_user_info()

        if not vendor_response:
            return APIResponse.respond(
                {"message": "Vendor response/discussion note is required"}, 400
            )

        audit = AuditLog(
            entity_name="vendor_follow_up",
            entity_id=str(mrid or "general"),
            action="FOLLOW_UP",
            new_value={
                "mrid": mrid,
                "po_number": po_number,
                "delivery_label": delivery_label,
                "vendor_name": vendor_name,
                "phone_number": phone_number,
                "contact_person": contact_person,
                "response": vendor_response,
                "next_follow_up_date": next_follow_up_date,
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"Follow-up discussion logged successfully for {vendor_name or 'vendor'}!",
                "phone_number": phone_number,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route("/data-issues", methods=["GET"], strict_slashes=False)
def get_data_issues():
    try:
        issues = DataIssueLog.query.order_by(DataIssueLog.created_at.desc()).all()
        return APIResponse.respond([i.to_dict() for i in issues], 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_monitoring_bp.route(
    "/data-issues/<int:issue_id>/resolve", methods=["POST"], strict_slashes=False
)
def resolve_data_issue(issue_id):
    try:
        issue = db.session.get(DataIssueLog, issue_id)
        if issue:
            issue.resolved = True
            db.session.commit()
        return APIResponse.respond({"message": "Issue resolved"}, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route("/dispatch", methods=["POST", "OPTIONS"], strict_slashes=False)
def record_dispatch():
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        schedule_id = data.get("schedule_id")
        dispatch_qty = data.get("dispatch_qty")
        awb = (data.get("awb") or "").strip()
        dispatch_date_str = data.get("actual_dispatch_date")
        user_name, _ = get_current_user_info()

        if not schedule_id:
            return APIResponse.respond({"message": "Schedule ID is required"}, 400)

        dt = db.session.get(MRDeliveryTimeline, schedule_id)
        if not dt:
            return APIResponse.respond(
                {"message": f"Delivery timeline #{schedule_id} not found"}, 404
            )

        try:
            dispatch_qty = float(dispatch_qty)
        except (ValueError, TypeError):
            return APIResponse.respond(
                {"message": "Valid dispatch quantity is required"}, 400
            )

        if dispatch_qty <= 0:
            return APIResponse.respond(
                {"message": "Dispatch quantity must be greater than 0"}, 400
            )

        d_date = parse_strict_dmy(dispatch_date_str) or get_ist_today()
        now_dt = helpers.get_ist_now_datetime()
        now_time_str = now_dt.strftime("%d-%b-%Y %I:%M %p")

        dt.actual_dispatch_date = d_date
        if awb:
            dt.awb = awb
        dt.dispatched_qty = max(float(dt.dispatched_qty or 0), dispatch_qty)
        dt.status = (
            "Dispatched"
            if float(dt.dispatched_qty or 0) >= float(dt.quantity or 0)
            else "Partially Dispatched"
        )
        dt.dispatched_by = user_name
        dt.dispatched_at = now_dt

        audit = AuditLog(
            entity_name="mr_delivery_timeline",
            entity_id=str(dt.id),
            action="DISPATCH",
            new_value={
                "mrid": dt.mrid,
                "skuid": dt.skuid,
                "dispatch_qty": dispatch_qty,
                "awb": awb,
                "actual_dispatch_date": d_date.strftime("%d-%m-%Y"),
                "status": dt.status,
                "dispatched_by": user_name,
                "dispatched_at": now_time_str,
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Recorded dispatch of {int(dispatch_qty) if dispatch_qty.is_integer() else dispatch_qty} pcs (AWB: {awb or 'N/A'}) for timeline #{dt.id}",
                "schedule_id": dt.id,
                "dispatch_qty": dispatch_qty,
                "awb": awb,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route("/receive", methods=["POST", "OPTIONS"], strict_slashes=False)
def record_receive():
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        schedule_id = data.get("schedule_id")
        received_qty = data.get("received_qty")
        receiving_date_str = data.get("receiving_date")
        user_name, _ = get_current_user_info()

        if not schedule_id:
            return APIResponse.respond({"message": "Schedule ID is required"}, 400)

        dt = db.session.get(MRDeliveryTimeline, schedule_id)
        if not dt:
            return APIResponse.respond(
                {"message": f"Delivery timeline #{schedule_id} not found"}, 404
            )

        try:
            received_qty = float(received_qty)
        except (ValueError, TypeError):
            return APIResponse.respond(
                {"message": "Valid received quantity is required"}, 400
            )

        if received_qty <= 0:
            return APIResponse.respond(
                {"message": "Received quantity must be greater than 0"}, 400
            )

        r_date = parse_strict_dmy(receiving_date_str) or get_ist_today()

        audit = AuditLog(
            entity_name="mr_delivery_timeline",
            entity_id=str(dt.id),
            action="RECEIVE",
            new_value={
                "mrid": dt.mrid,
                "skuid": dt.skuid,
                "received_qty": received_qty,
                "receiving_date": r_date.strftime("%d-%m-%Y"),
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Recorded receipt of {int(received_qty) if received_qty.is_integer() else received_qty} pcs for timeline #{dt.id}. Remaining balance updated automatically.",
                "schedule_id": dt.id,
                "received_qty": received_qty,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route("/export", methods=["GET"], strict_slashes=False)
def export_csv():
    try:
        today = get_ist_today()
        agg = get_timeline_audit_aggregates()
        timelines_query = (
            db.session.query(MRDeliveryTimeline, MR, Product, User, MRType)
            .join(MR, MRDeliveryTimeline.mrid == MR.id)
            .join(Product, MRDeliveryTimeline.skuid == Product.id)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .order_by(MRDeliveryTimeline.delivery_date.asc())
            .all()
        )

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "MR ID",
                "PO Number",
                "PO Type",
                "Vendor",
                "SKU",
                "Part Label",
                "Planned Qty",
                "Original Delivery Date",
                "Revised Delivery Date",
                "Split From",
                "Delay Days",
                "Status",
            ]
        )

        for dt, mr, prod, vendor_user, mr_type in timelines_query:
            info = agg.get(
                str(dt.id),
                {
                    "received_qty": 0.0,
                    "dispatched_qty": 0.0,
                    "awb": "",
                    "actual_dispatch_date": "",
                },
            )
            effective_date = (
                getattr(dt, "revised_delivery_date", None) or dt.delivery_date
            )
            calc = compute_timeline_status(
                effective_date,
                int(dt.quantity or 0),
                dispatched_qty=info["dispatched_qty"],
                received_qty=info["received_qty"],
                awb=info["awb"],
                today=today,
            )
            writer.writerow(
                [
                    f"MR {mr.id}",
                    mr.po_number or "",
                    mr_type.name if mr_type else "Standard PO",
                    vendor_user.name if vendor_user else (mr.details or ""),
                    prod.sku,
                    dt.delivery_label or "",
                    dt.quantity,
                    dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                    (
                        dt.revised_delivery_date.strftime("%d-%m-%Y")
                        if getattr(dt, "revised_delivery_date", None)
                        else ""
                    ),
                    getattr(dt, "split_from_label", "") or "",
                    calc["delay_days"],
                    calc["status"],
                ]
            )

        response = make_response(output.getvalue())
        response.headers["Content-Disposition"] = (
            f"attachment; filename=mr_delivery_timelines_{today.strftime('%d-%m-%Y')}.csv"
        )
        response.headers["Content-type"] = "text/csv; charset=utf-8"
        return response
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ==============================================================================
# 6. UNSCHEDULED POS & SETUP TIMELINE (For POs missing delivery timelines)
# ==============================================================================
def get_mr_skus(mr_id):
    """Returns list of {skuid, sku, name, qty} for an MR."""
    mr = MR.get_by_id(mr_id)
    if not mr:
        return []
    mr_type = MRType.get_by_id(mr.type) if mr.type else None
    is_job_work = False
    if mr_type and "job work" in (mr_type.name or "").lower():
        is_job_work = True

    skus = []
    seen = set()
    if is_job_work:
        try:
            from core.models.Worker.JobWorkPlan import JobWorkPlan
            from core.models.procurement.job_work import JobWork
            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation

            pr_bifs = SkuPRBifurcation.query.filter_by(mrid=mr_id).all()
            pr_ids = list({b.prid for b in pr_bifs if b.prid})
            if pr_ids:
                for jw in JobWork.query.filter(JobWork.prid.in_(pr_ids)).all():
                    prod = Product.get_by_id(jw.skuid)
                    if prod and prod.id not in seen:
                        seen.add(prod.id)
                        skus.append(
                            {
                                "skuid": prod.id,
                                "sku": prod.sku,
                                "name": prod.name or "",
                                "qty": float(jw.qty or 0),
                            }
                        )
                for plan in JobWorkPlan.query.filter(
                    JobWorkPlan.pr_id.in_(pr_ids)
                ).all():
                    for item in plan.items:
                        prod = Product.get_by_id(item.sku_id)
                        if prod and prod.id not in seen:
                            seen.add(prod.id)
                            skus.append(
                                {
                                    "skuid": prod.id,
                                    "sku": prod.sku,
                                    "name": prod.name or "",
                                    "qty": float(item.qty or 0),
                                }
                            )
        except Exception:
            pass

    if not skus:
        from core.models.procurement.sku_bifurcation import SkuBifurcation

        bifs = SkuBifurcation.get_by_mrid(mr_id)
        for b in bifs:
            prod = Product.get_by_id(b.skuid)
            if prod and prod.id not in seen:
                seen.add(prod.id)
                skus.append(
                    {
                        "skuid": prod.id,
                        "sku": prod.sku,
                        "name": prod.name or "",
                        "qty": float(b.qty or 0),
                    }
                )
    return skus


@po_monitoring_bp.route("/unscheduled-pos", methods=["GET"], strict_slashes=False)
def list_unscheduled_pos():
    """Lists POs that do not yet have delivery timelines set up, supporting filter for open/overdue vs closed."""
    try:
        page = request.args.get("page", 1, type=int)
        limit = request.args.get("limit", 20, type=int)
        search = request.args.get("search", "").strip()
        status_filter = request.args.get("status", "open").strip().lower()

        timelines_mrid_subquery = db.session.query(MRDeliveryTimeline.mrid).distinct()
        open_opr_sub = (
            db.session.query(OpenPurchaseOrder.order_number)
            .filter(OpenPurchaseOrder.is_open == True)
            .distinct()
        )
        closed_opr_sub = (
            db.session.query(OpenPurchaseOrder.order_number)
            .filter(OpenPurchaseOrder.is_open == False)
            .distinct()
        )

        # Base query of eligible MRs missing delivery timelines
        base_query = (
            db.session.query(MR, User, MRType)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .filter(~MR.id.in_(timelines_mrid_subquery))
        )

        # Count active open vs closed
        open_count = base_query.filter(MR.po_number.in_(open_opr_sub)).count()
        closed_count = base_query.filter(MR.po_number.in_(closed_opr_sub)).count()
        all_count = base_query.count()

        query = base_query
        if status_filter == "open":
            query = query.filter(MR.po_number.in_(open_opr_sub))
        elif status_filter == "closed":
            query = query.filter(MR.po_number.in_(closed_opr_sub))

        if search:
            sf = f"%{search}%"
            query = query.filter(
                or_(
                    MR.po_number.ilike(sf),
                    User.name.ilike(sf),
                    MRType.name.ilike(sf),
                    cast(MR.id, String).ilike(sf),
                )
            )

        total_count = query.count()
        results = (
            query.order_by(MR.id.desc()).offset((page - 1) * limit).limit(limit).all()
        )

        # Fetch OPR records for the current page
        po_nums = [mr.po_number for mr, _, _ in results if mr.po_number]
        opr_map = {}
        if po_nums:
            opr_records = (
                db.session.query(OpenPurchaseOrder)
                .filter(OpenPurchaseOrder.order_number.in_(po_nums))
                .all()
            )
            for opr in opr_records:
                if opr.order_number not in opr_map:
                    opr_map[opr.order_number] = opr

        today = get_ist_today()
        items = []
        for mr, vendor_user, mr_type in results:
            vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")
            po_number = mr.po_number or f"MR-{mr.id}"
            po_type = mr_type.name if mr_type else "Standard PO"
            skus = get_mr_skus(mr.id)
            total_qty = sum(s["qty"] for s in skus)

            opr_item = opr_map.get(mr.po_number)
            if opr_item:
                if not opr_item.is_open:
                    tally_status = "Tally Short-Closed"
                elif opr_item.due_on and opr_item.due_on < today:
                    tally_status = "Overdue"
                else:
                    tally_status = "Open"
            else:
                tally_status = (
                    "Open" if not mr.purchase_booking_ref_number else "Closed"
                )

            items.append(
                {
                    "mrid": mr.id,
                    "mr_id": f"MR {mr.id}",
                    "po_number": po_number,
                    "po_type": po_type,
                    "vendor": vendor_name,
                    "date": mr.date.strftime("%d-%m-%Y") if mr.date else "",
                    "po_released_date": (
                        mr.po_released_date.strftime("%d-%m-%Y")
                        if mr.po_released_date
                        else ""
                    ),
                    "total_qty": total_qty,
                    "skus": skus,
                    "tally_status": tally_status,
                    "due_on": (
                        opr_item.due_on.strftime("%d-%m-%Y")
                        if (opr_item and opr_item.due_on)
                        else ""
                    ),
                }
            )

        return APIResponse.respond(
            {
                "items": items,
                "total": total_count,
                "open_count": open_count,
                "closed_count": closed_count,
                "all_count": all_count,
                "page": page,
                "limit": limit,
                "total_pages": (total_count + limit - 1) // limit if limit > 0 else 1,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_monitoring_bp.route(
    "/po-timeline-status-map", methods=["GET"], strict_slashes=False
)
def get_po_timeline_status_map():
    """Returns mapping of po_number -> timeline setup status for fast lookups in OPR PO tables."""
    try:
        results = (
            db.session.query(
                MR.po_number,
                db.func.count(MRDeliveryTimeline.id),
                db.func.min(MRDeliveryTimeline.delivery_date),
                db.func.max(MRDeliveryTimeline.delivery_date),
                MR.id,
            )
            .join(MRDeliveryTimeline, MR.id == MRDeliveryTimeline.mrid)
            .filter(MR.type.in_(ALLOWED_MR_TYPE_IDS))
            .group_by(MR.po_number, MR.id)
            .all()
        )
        data = {}
        for po_num, count, min_d, max_d, mrid in results:
            if po_num:
                data[po_num] = {
                    "has_timeline": True,
                    "mrid": mrid,
                    "milestones_count": count,
                    "earliest_date": min_d.strftime("%d-%m-%Y") if min_d else "",
                    "latest_date": max_d.strftime("%d-%m-%Y") if max_d else "",
                }
        return APIResponse.respond(data, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@po_monitoring_bp.route("/setup-timeline", methods=["POST"], strict_slashes=False)
def setup_delivery_timeline():
    """Sets up initial delivery timeline for an MR/PO with one or multiple delivery milestones."""
    try:
        data = request.get_json() or {}
        mrid = data.get("mrid")
        deliveries = data.get("deliveries", [])
        user_name, _ = get_current_user_info()

        if not mrid:
            return APIResponse.respond({"message": "MR ID is required"}, 400)

        mr = MR.get_by_id(int(mrid))
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        if not deliveries or not isinstance(deliveries, list):
            return APIResponse.respond(
                {"message": "At least one delivery milestone is required"}, 400
            )

        existing = MRDeliveryTimeline.get_by_mrid(mr.id)
        if existing:
            agg = get_timeline_audit_aggregates()
            has_activity = any(str(t.id) in agg for t in existing)
            if has_activity:
                return APIResponse.respond(
                    {
                        "message": "Cannot overwrite delivery timeline: Dispatches or receipts already recorded. Use Split instead."
                    },
                    400,
                )
            MRDeliveryTimeline.query.filter_by(mrid=mr.id).delete()

        created_count = 0
        for d_idx, d in enumerate(deliveries, start=1):
            raw_label = (d.get("delivery_label") or "").strip()
            if not raw_label:
                raw_label = f"Delivery {d_idx}"
            if not str(mr.id) in raw_label:
                label = f"{mr.id}/{raw_label}"
            else:
                label = raw_label

            date_str = d.get("delivery_date")
            parsed_date = parse_strict_dmy(date_str)
            if not parsed_date:
                return APIResponse.respond(
                    {
                        "message": f"Delivery '{label}': Valid delivery date (dd-mm-yyyy or yyyy-mm-dd) is required"
                    },
                    400,
                )

            items = d.get("items", [])
            for it in items:
                skuid = it.get("skuid")
                try:
                    qty = float(it.get("quantity") or 0)
                except (ValueError, TypeError):
                    continue

                if skuid and qty > 0:
                    prod = Product.get_by_id(skuid)
                    if not prod:
                        continue
                    dt = MRDeliveryTimeline(
                        mrid=mr.id,
                        skuid=skuid,
                        delivery_label=label,
                        delivery_date=parsed_date,
                        quantity=qty,
                    )
                    db.session.add(dt)
                    created_count += 1

        if created_count == 0:
            return APIResponse.respond(
                {
                    "message": "No valid delivery items with positive quantities found to save"
                },
                400,
            )

        audit = AuditLog(
            entity_name="mr",
            entity_id=str(mr.id),
            action="SETUP_TIMELINE",
            new_value={
                "deliveries_count": len(deliveries),
                "timelines_count": created_count,
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Successfully set up {created_count} delivery timeline schedules across {len(deliveries)} deliveries for MR #{mr.id} ({mr.po_number or 'PO'})!",
                "mrid": mr.id,
                "created_count": created_count,
            },
            201,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route(
    "/dispatch-delivery", methods=["POST", "OPTIONS"], strict_slashes=False
)
def dispatch_delivery_milestone():
    """Records dispatch for an entire delivery milestone (or selected SKU quantities within it)."""
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        delivery_label = (data.get("delivery_label") or "").strip()
        mrid = data.get("mrid")
        awb = (data.get("awb") or "").strip()
        dispatch_date_str = data.get("actual_dispatch_date")
        revised_delivery_date_str = data.get("revised_delivery_date") or data.get(
            "delivery_date"
        )
        items = data.get("items", [])
        user_name, _ = get_current_user_info()

        if not items or not isinstance(items, list):
            return APIResponse.respond(
                {"message": "No SKU items provided for dispatch"}, 400
            )

        dispatch_date = parse_strict_dmy(dispatch_date_str) or get_ist_today()
        revised_date = (
            parse_strict_dmy(revised_delivery_date_str)
            if revised_delivery_date_str
            else None
        )

        now_dt = helpers.get_ist_now_datetime()
        now_time_str = now_dt.strftime("%d-%b-%Y %I:%M %p")

        dispatched_items = []
        for it in items:
            schedule_id = it.get("schedule_id")
            try:
                d_qty = float(it.get("dispatch_qty") or 0)
            except (ValueError, TypeError):
                continue

            if not schedule_id or d_qty <= 0:
                continue

            dt = db.session.get(MRDeliveryTimeline, schedule_id)
            if not dt:
                continue

            status = (
                "Dispatched"
                if d_qty >= float(dt.quantity or 0)
                else "Partially Dispatched"
            )

            # Directly update model columns on dt
            dt.actual_dispatch_date = dispatch_date
            dt.awb = awb
            dt.dispatched_qty = d_qty
            dt.status = status
            dt.dispatched_by = user_name
            dt.dispatched_at = now_dt

            if revised_date:
                dt.revised_delivery_date = (
                    revised_date if revised_date != dt.delivery_date else None
                )

            audit = AuditLog(
                entity_name="mr_delivery_timeline",
                entity_id=str(dt.id),
                action="DISPATCH",
                new_value={
                    "mrid": dt.mrid,
                    "skuid": dt.skuid,
                    "delivery_label": delivery_label or dt.delivery_label,
                    "dispatch_qty": d_qty,
                    "awb": awb,
                    "actual_dispatch_date": dispatch_date.strftime("%d-%m-%Y"),
                    "original_delivery_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "revised_delivery_date": (
                        dt.revised_delivery_date.strftime("%d-%m-%Y")
                        if getattr(dt, "revised_delivery_date", None)
                        else None
                    ),
                    "status": status,
                    "dispatched_by": user_name,
                    "dispatched_at": now_time_str,
                },
                user_id=user_name,
            )
            db.session.add(audit)
            dispatched_items.append({"schedule_id": dt.id, "dispatch_qty": d_qty})

        if not dispatched_items:
            return APIResponse.respond(
                {"message": "No valid dispatch items with positive quantities"}, 400
            )

        db.session.commit()
        _trigger_planner_sync_safe()
        return APIResponse.respond(
            {
                "message": f"Successfully marked dispatch for {len(dispatched_items)} items under {delivery_label or 'delivery'} (AWB: {awb or 'N/A'}) by {user_name}!",
                "delivery_label": delivery_label,
                "dispatched_by": user_name,
                "dispatched_at": now_time_str,
                "dispatched_items": dispatched_items,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route(
    "/update-delivery-date", methods=["POST", "OPTIONS"], strict_slashes=False
)
def update_delivery_milestone_date():
    """Allows rescheduling/updating delivery date for all SKUs under a delivery milestone."""
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        mrid = data.get("mrid")
        delivery_label = (data.get("delivery_label") or "").strip()
        new_delivery_date_str = data.get("new_delivery_date")
        reason = (data.get("reason") or "Rescheduled by procurement").strip()
        user_name, _ = get_current_user_info()

        if not mrid:
            return APIResponse.respond({"message": "MR ID is required"}, 400)
        if not delivery_label:
            return APIResponse.respond({"message": "Delivery label is required"}, 400)
        if not new_delivery_date_str:
            return APIResponse.respond(
                {"message": "New delivery date is required"}, 400
            )

        new_date = parse_strict_dmy(new_delivery_date_str)
        if not new_date:
            return APIResponse.respond(
                {"message": "Valid date format required (DD-MM-YYYY)"}, 400
            )

        timelines = MRDeliveryTimeline.query.filter(
            MRDeliveryTimeline.mrid == mrid,
            MRDeliveryTimeline.delivery_label == delivery_label,
        ).all()
        if not timelines:
            return APIResponse.respond(
                {"message": f"No milestones found for {delivery_label}"}, 404
            )

        now_dt = helpers.get_ist_now_datetime()
        now_time_str = now_dt.strftime("%d-%b-%Y %I:%M %p")

        for t in timelines:
            t.revised_delivery_date = new_date if new_date != t.delivery_date else None

        # Synchronize payment date (WITHOUT touching payment amount)
        payments = MRPaymentTimeline.get_by_mrid(mrid)
        for p in payments:
            if p.linked_delivery_label and match_delivery_label_helper(
                p.linked_delivery_label, delivery_label
            ):
                if p.credit_days is not None:
                    p.payment_date = new_date + timedelta(days=p.credit_days)

        audit = AuditLog(
            entity_name="mr_delivery_timeline",
            entity_id=str(timelines[0].id),
            action="RESCHEDULE",
            new_value={
                "mrid": mrid,
                "delivery_label": delivery_label,
                "original_delivery_date": (
                    timelines[0].delivery_date.strftime("%d-%m-%Y")
                    if timelines[0].delivery_date
                    else ""
                ),
                "new_delivery_date": new_date.strftime("%d-%m-%Y"),
                "revised_delivery_date": new_date.strftime("%d-%m-%Y"),
                "reason": reason,
                "rescheduled_by": user_name,
                "rescheduled_at": now_time_str,
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Successfully updated delivery date to {new_date.strftime('%d-%m-%Y')} for {delivery_label}!",
                "delivery_label": delivery_label,
                "new_delivery_date": new_date.strftime("%d-%m-%Y"),
                "rescheduled_by": user_name,
                "rescheduled_at": now_time_str,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@po_monitoring_bp.route(
    "/split-delivery", methods=["POST", "OPTIONS"], strict_slashes=False
)
def split_delivery_milestone():
    """Splits a delivery milestone (e.g. 2040/Delivery 1) into a new delivery milestone (e.g. 2040/Delivery 2)."""
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        mrid = data.get("mrid")
        current_delivery_label = (data.get("current_delivery_label") or "").strip()
        new_delivery_label = (data.get("new_delivery_label") or "").strip()
        new_delivery_date_str = data.get("new_delivery_date")
        delay_reason = (data.get("delay_reason") or "Vendor split request").strip()
        confirmed_by_vendor = (data.get("confirmed_by_vendor") or "").strip()
        splits = data.get("splits", [])
        user_name, _ = get_current_user_info()

        if not mrid:
            return APIResponse.respond({"message": "MR ID is required"}, 400)
        if not new_delivery_label:
            return APIResponse.respond(
                {"message": "New delivery label is required (e.g. Delivery 2)"}, 400
            )
        if not new_delivery_date_str:
            return APIResponse.respond(
                {"message": "New delivery date is required"}, 400
            )

        new_date = parse_strict_dmy(new_delivery_date_str)
        if not new_date:
            return APIResponse.respond(
                {"message": "Valid new delivery date is required"}, 400
            )

        today = get_ist_today()
        if new_date < today:
            return APIResponse.respond(
                {"message": "New delivery date cannot be in the past"}, 400
            )

        if not splits or not isinstance(splits, list):
            return APIResponse.respond({"message": "Split lines are required"}, 400)

        if not str(mrid) in new_delivery_label:
            final_new_label = f"{mrid}/{new_delivery_label}"
        else:
            final_new_label = new_delivery_label

        processed = []
        for s in splits:
            schedule_id = s.get("schedule_id")
            keep_qty = float(s.get("current_qty") or 0)
            move_qty = float(s.get("new_qty") or 0)

            if not schedule_id or move_qty <= 0:
                continue

            dt = db.session.get(MRDeliveryTimeline, schedule_id)
            if not dt:
                continue

            orig_qty = float(dt.quantity or 0)
            if round(keep_qty + move_qty, 2) != round(orig_qty, 2):
                return APIResponse.respond(
                    {
                        "message": f"Quantity mismatch for timeline #{dt.id}: Keep ({keep_qty}) + Move ({move_qty}) must equal Original ({orig_qty})"
                    },
                    400,
                )

            old_val = {
                "id": dt.id,
                "label": dt.delivery_label,
                "qty": dt.quantity,
                "date": str(dt.delivery_date),
            }
            dt.quantity = keep_qty

            new_dt = MRDeliveryTimeline(
                mrid=dt.mrid,
                skuid=dt.skuid,
                delivery_label=final_new_label,
                delivery_date=dt.delivery_date,
                revised_delivery_date=new_date,
                split_from_label=dt.delivery_label or current_delivery_label,
                quantity=move_qty,
                status="Pending",
                dispatched_qty=0.0,
            )
            db.session.add(new_dt)
            db.session.flush()

            audit = AuditLog(
                entity_name="mr_delivery_timeline",
                entity_id=str(dt.id),
                action="SPLIT",
                old_value=old_val,
                new_value={
                    "mrid": dt.mrid,
                    "skuid": dt.skuid,
                    "delay_reason": delay_reason,
                    "confirmed_by_vendor": confirmed_by_vendor,
                    "kept_qty": keep_qty,
                    "moved_qty": move_qty,
                    "new_delivery_label": final_new_label,
                    "original_delivery_date": (
                        dt.delivery_date.strftime("%d-%m-%Y")
                        if dt.delivery_date
                        else ""
                    ),
                    "new_delivery_date": new_date.strftime("%d-%m-%Y"),
                    "revised_delivery_date": new_date.strftime("%d-%m-%Y"),
                    "split_from_label": dt.delivery_label or current_delivery_label,
                    "new_timeline_id": new_dt.id,
                },
                user_id=user_name,
            )
            db.session.add(audit)
            processed.append(
                {"old_id": dt.id, "new_id": new_dt.id, "move_qty": move_qty}
            )

        if not processed:
            return APIResponse.respond(
                {"message": "No items were moved to the new delivery"}, 400
            )

        db.session.commit()
        _trigger_planner_sync_safe()
        return APIResponse.respond(
            {
                "message": f"Successfully split delivery! Created '{final_new_label}' scheduled for {new_date.strftime('%d-%m-%Y')}.",
                "processed": processed,
            },
            201,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ==============================================================================
# 7. DELIVERY-WISE EDIT, DATE REVISION, STATUS & REALLOCATION
# ==============================================================================
def match_delivery_label_helper(p_label, d_label):
    if not p_label or not d_label:
        return False
    p_norm = p_label.strip().lower()
    d_norm = d_label.strip().lower()
    if p_norm == d_norm:
        return True
    p_part = p_norm.split("/")[-1].strip()
    d_part = d_norm.split("/")[-1].strip()
    return p_part == d_part


@po_monitoring_bp.route(
    "/edit-delivery-reallocate", methods=["POST", "OPTIONS"], strict_slashes=False
)
def edit_delivery_reallocate():
    """Edits delivery date, sets dispatched/AWB status, edits SKU quantities,
    reallocates remaining quantities/SKUs to existing or new deliveries,
    and recalculates mr_payment_timeline amounts and dates accordingly.
    """
    if request.method == "OPTIONS":
        return make_response("", 200)

    try:
        data = request.get_json() or {}
        mrid = data.get("mrid")
        current_delivery_label = (data.get("current_delivery_label") or "").strip()
        revised_delivery_date_str = data.get("revised_delivery_date")
        dispatched_date_str = data.get("dispatched_date")
        awb = (data.get("awb") or "").strip()
        delay_reason = (
            data.get("delay_reason") or "Delivery rescheduled / reallocated"
        ).strip()
        confirmed_by_vendor = (data.get("confirmed_by_vendor") or "").strip()
        items = data.get("items", [])
        user_name, _ = get_current_user_info()

        if not mrid:
            return APIResponse.respond({"message": "MR ID is required"}, 400)
        if not current_delivery_label:
            return APIResponse.respond(
                {"message": "Current delivery label is required"}, 400
            )

        mr = MR.get_by_id(int(mrid))
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        revised_date = (
            parse_strict_dmy(revised_delivery_date_str)
            if revised_delivery_date_str
            else None
        )
        dispatched_date = (
            parse_strict_dmy(dispatched_date_str) if dispatched_date_str else None
        )

        now_dt = helpers.get_ist_now_datetime()
        now_time_str = now_dt.strftime("%d-%b-%Y %I:%M %p")

        # Detect whether SKU quantities were modified or items were reallocated
        is_qty_changed = False
        for it in items:
            schedule_id = it.get("schedule_id")
            if not schedule_id:
                continue
            dt_check = db.session.get(MRDeliveryTimeline, schedule_id)
            if not dt_check:
                continue
            k_qty = float(it.get("keep_qty", dt_check.quantity) or 0)
            reallocs = it.get("reallocations", [])
            if abs(k_qty - float(dt_check.quantity or 0)) > 1e-4 or len(reallocs) > 0:
                is_qty_changed = True
                break

        # 1. Process items in the current delivery
        for it in items:
            schedule_id = it.get("schedule_id")
            if not schedule_id:
                continue

            dt = db.session.get(MRDeliveryTimeline, schedule_id)
            if not dt:
                continue

            keep_qty = float(it.get("keep_qty", dt.quantity) or 0)
            reallocations = it.get("reallocations", [])

            # Update revised delivery date if specified (maintains original dt.delivery_date)
            if revised_date:
                dt.revised_delivery_date = (
                    revised_date if revised_date != dt.delivery_date else None
                )

            # Update dispatch status if dispatched date given
            if dispatched_date:
                dt.actual_dispatch_date = dispatched_date
                dt.status = "Dispatched"
                dt.dispatched_qty = keep_qty
                dt.dispatched_by = user_name
                dt.dispatched_at = now_dt
            if awb:
                dt.awb = awb

            # If keep_qty is 0, SKU is completely moved/removed from this delivery
            if keep_qty <= 0:
                db.session.delete(dt)
            else:
                dt.quantity = keep_qty

            # Process any reallocations
            for r in reallocations:
                target_label = (r.get("target_delivery_label") or "").strip()
                target_qty = float(r.get("quantity") or 0)
                target_date_str = r.get("target_delivery_date")

                if not target_label or target_qty <= 0:
                    continue

                # Ensure prefix consistency
                if not str(mr.id) in target_label and not (
                    mr.po_number and mr.po_number in target_label
                ):
                    target_label = f"{mr.id}/{target_label}"

                # Check if target delivery milestone already exists
                existing_target_milestones = MRDeliveryTimeline.query.filter(
                    MRDeliveryTimeline.mrid == mr.id,
                    MRDeliveryTimeline.delivery_label == target_label,
                ).all()

                if existing_target_milestones:
                    target_orig_date = existing_target_milestones[0].delivery_date
                    target_rev_date = existing_target_milestones[
                        0
                    ].revised_delivery_date
                else:
                    target_orig_date = (
                        parse_strict_dmy(target_date_str) or get_ist_today()
                    )
                    target_rev_date = None

                # Check if target delivery already has this SKU
                existing_sku_dt = MRDeliveryTimeline.query.filter(
                    MRDeliveryTimeline.mrid == mr.id,
                    MRDeliveryTimeline.delivery_label == target_label,
                    MRDeliveryTimeline.skuid == dt.skuid,
                ).first()

                if existing_sku_dt:
                    existing_sku_dt.quantity = (
                        float(existing_sku_dt.quantity or 0) + target_qty
                    )
                else:
                    new_dt = MRDeliveryTimeline(
                        mrid=mr.id,
                        skuid=dt.skuid,
                        delivery_label=target_label,
                        delivery_date=target_orig_date,
                        revised_delivery_date=target_rev_date,
                        split_from_label=dt.delivery_label or current_delivery_label,
                        quantity=target_qty,
                        status="Pending",
                        dispatched_qty=0.0,
                    )
                    db.session.add(new_dt)

        db.session.flush()

        # 2. Synchronize mr_payment_timeline
        # Fetch SkuBifurcation rates to value each delivery part
        sku_bifs = SkuBifurcation.get_by_mrid(mr.id)
        sku_rates = {}
        for b in sku_bifs:
            tax_factor = 1.0 + (float(b.tax or 0) / 100.0)
            sku_rates[b.skuid] = float(b.rate or 0) * tax_factor

        # Group all current deliveries by label
        all_dts = MRDeliveryTimeline.get_by_mrid(mr.id)
        delivery_groups = {}
        for d in all_dts:
            lbl = d.delivery_label or f"{mr.id}/Delivery 1"
            if lbl not in delivery_groups:
                delivery_groups[lbl] = []
            delivery_groups[lbl].append(d)

        # Existing payments
        existing_payments = MRPaymentTimeline.get_by_mrid(mr.id)
        default_credit_days = 30
        for p in existing_payments:
            if p.credit_days is not None:
                default_credit_days = p.credit_days

        total_authoritative_amount = float(mr.total_amount or 0)
        if total_authoritative_amount <= 0:
            total_authoritative_amount = sum(
                float(p.amount or 0)
                for p in existing_payments
                if float(p.amount or 0) > 0
            )
        if total_authoritative_amount <= 0:
            total_authoritative_amount = sum(
                float(b.qty or 0) * sku_rates.get(b.skuid, 0.0) for b in sku_bifs
            )
        total_po_qty = sum(float(d.quantity or 0) for d in all_dts)

        def calc_delivery_value(dt_list):
            if total_authoritative_amount > 0 and total_po_qty > 0:
                g_qty = sum(float(d.quantity or 0) for d in dt_list)
                return round((g_qty / total_po_qty) * total_authoritative_amount, 2)
            val = sum(
                float(d.quantity or 0) * sku_rates.get(d.skuid, 0.0) for d in dt_list
            )
            return round(val, 2)

        matched_delivery_labels = set()

        # Update existing payments that match delivery labels
        for p in existing_payments:
            if not p.linked_delivery_label:
                continue

            matched_d_label = None
            for d_lbl in delivery_groups.keys():
                if match_delivery_label_helper(p.linked_delivery_label, d_lbl):
                    matched_d_label = d_lbl
                    break

            if matched_d_label and matched_d_label in delivery_groups:
                matched_delivery_labels.add(matched_d_label)
                dt_list = delivery_groups[matched_d_label]
                eff_date = dt_list[0].revised_delivery_date or dt_list[0].delivery_date
                if p.credit_days is not None and eff_date:
                    p.payment_date = eff_date + timedelta(days=p.credit_days)
                # CRITICAL: If quantities did not change (e.g. only delivery date or dispatch date changed),
                # DO NOT touch p.amount! Preserve the original payment milestone amount!
                if is_qty_changed:
                    p.amount = calc_delivery_value(dt_list)
            elif not any(
                match_delivery_label_helper(p.linked_delivery_label, d_lbl)
                for d_lbl in delivery_groups.keys()
            ):
                # Only zero out if quantities changed and this delivery part was eliminated
                if is_qty_changed:
                    p.amount = 0.0

        # Create new payment milestones for any new delivery milestones not linked to an existing payment (only when splitting/reallocating)
        if is_qty_changed:
            for d_lbl, dt_list in delivery_groups.items():
                if d_lbl not in matched_delivery_labels:
                    already_has_p = any(
                        match_delivery_label_helper(p.linked_delivery_label, d_lbl)
                        for p in existing_payments
                    )
                    if not already_has_p:
                        eff_date = (
                            dt_list[0].revised_delivery_date or dt_list[0].delivery_date
                        )
                        p_date = (
                            eff_date + timedelta(days=default_credit_days)
                            if eff_date
                            else get_ist_today()
                        )
                        new_payment = MRPaymentTimeline(
                            mrid=mr.id,
                            payment_label=f"Payment {len(existing_payments) + 1}",
                            linked_delivery_label=d_lbl,
                            credit_days=default_credit_days,
                            payment_date=p_date,
                            amount=calc_delivery_value(dt_list),
                        )
                        db.session.add(new_payment)
                        existing_payments.append(new_payment)
                        matched_delivery_labels.add(d_lbl)

        # 3. Log audit entry
        audit = AuditLog(
            entity_name="mr_delivery_timeline",
            entity_id=str(mrid),
            action="REALLOCATE_DELIVERY",
            new_value={
                "mrid": mr.id,
                "current_delivery_label": current_delivery_label,
                "revised_delivery_date": (
                    revised_date.strftime("%d-%m-%Y") if revised_date else None
                ),
                "dispatched_date": (
                    dispatched_date.strftime("%d-%m-%Y") if dispatched_date else None
                ),
                "awb": awb,
                "delay_reason": delay_reason,
                "confirmed_by_vendor": confirmed_by_vendor,
                "updated_deliveries_count": len(delivery_groups),
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        _trigger_planner_sync_safe()

        return APIResponse.respond(
            {
                "message": f"Successfully updated {current_delivery_label}! Delivery timeline and payment schedule synchronized.",
                "delivery_label": current_delivery_label,
                "revised_delivery_date": (
                    revised_date.strftime("%d-%m-%Y") if revised_date else None
                ),
                "dispatched_date": (
                    dispatched_date.strftime("%d-%m-%Y") if dispatched_date else None
                ),
                "awb": awb,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


def sync_open_pos_to_deliveries_core(actor="Dev"):
    """
    Core function to synchronize New & Overdue POs from OpenPurchaseOrder into Active Deliveries.
    Strictly filters MR type to:
    1: Raw Material
    2: Finished Goods
    3: Job Work
    4: Packaging Material
    Creates ${mr.id}/Delivery 1 with all SKUs, set to the PO due date, status Pending.
    """
    ALLOWED_MR_TYPE_IDS = [1, 2, 3, 4]

    # 1. Fetch all open purchase orders from OpenPurchaseOrder
    opos = OpenPurchaseOrder.query.filter(OpenPurchaseOrder.is_open == True).all()
    opo_map = {}
    for o in opos:
        po_num = (o.order_number or "").strip()
        if not po_num:
            continue
        if po_num not in opo_map:
            opo_map[po_num] = o
        elif not opo_map[po_num].due_on and o.due_on:
            opo_map[po_num] = o

    open_po_numbers = list(opo_map.keys())
    if not open_po_numbers:
        return {
            "synced_pos_count": 0,
            "created_timelines_count": 0,
            "skipped_pos_count": 0,
            "message": "No open purchase orders found in PO tracking pool.",
        }

    # 2. Query MRs matching open POs and restricted to the 4 MR Types
    mrs = (
        MR.query.filter(
            MR.po_number.in_(open_po_numbers),
            MR.type.in_(ALLOWED_MR_TYPE_IDS),
        )
        .order_by(MR.id.asc())
        .all()
    )

    synced_pos = []
    created_timelines_count = 0
    skipped_count = 0

    for mr in mrs:
        # Check if already has delivery timeline
        existing_timelines = MRDeliveryTimeline.query.filter_by(mrid=mr.id).all()
        if existing_timelines:
            skipped_count += 1
            continue

        # Determine due date
        opo = opo_map.get((mr.po_number or "").strip())
        due_date = None
        if opo:
            due_date = opo.revised_due_on or opo.due_on
        if not due_date:
            due_date = mr.revised_po_due_date or mr.po_due_date
        if not due_date and mr.date:
            due_date = mr.date + timedelta(days=15)
        if not due_date:
            due_date = get_ist_today()

        # Fetch SKUs for this MR
        skus = get_mr_skus(mr.id)
        if not skus:
            # Fallback to SkuBifurcation
            bifs = SkuBifurcation.get_by_mrid(mr.id)
            for b in bifs:
                prod = Product.get_by_id(b.skuid)
                if prod:
                    skus.append(
                        {
                            "skuid": prod.id,
                            "sku": prod.sku,
                            "name": prod.name or "",
                            "qty": float(b.qty or 0),
                        }
                    )

        delivery_label = f"{mr.id}/Delivery 1"
        mr_timelines_created = 0

        for sku in skus:
            skuid = sku.get("skuid")
            qty = float(sku.get("qty") or 0)
            if skuid and qty > 0:
                dt = MRDeliveryTimeline(
                    mrid=mr.id,
                    skuid=skuid,
                    delivery_label=delivery_label,
                    delivery_date=due_date,
                    quantity=qty,
                    status="Pending",
                    dispatched_qty=0.0,
                )
                db.session.add(dt)
                mr_timelines_created += 1

        if mr_timelines_created > 0:
            # Ensure MR has release flag so it passes get_released_or_completed_mr_filter()
            if not (
                mr.po_released_date
                or mr.po_drive_id
                or mr.vendor_informed
                or mr.purchase_booking_ref_number
            ):
                mr.vendor_informed = True

            # Ensure payment timeline milestone exists
            existing_payments = MRPaymentTimeline.query.filter_by(mrid=mr.id).all()
            if not existing_payments:
                payment = MRPaymentTimeline(
                    mrid=mr.id,
                    payment_label="Payment 1",
                    linked_delivery_label=delivery_label,
                    payment_date=due_date,
                    amount=float(mr.total_amount or 0.0),
                    credit_days=0,
                )
                db.session.add(payment)

            # Audit log
            audit = AuditLog(
                entity_name="mr",
                entity_id=str(mr.id),
                action="DEV_SYNC_TO_ACTIVE_DELIVERIES",
                new_value={
                    "po_number": mr.po_number,
                    "mr_type": mr.type,
                    "delivery_label": delivery_label,
                    "delivery_date": due_date.strftime("%d-%m-%Y"),
                    "skus_count": mr_timelines_created,
                },
                user_id=actor,
            )
            db.session.add(audit)

            synced_pos.append(mr.po_number)
            created_timelines_count += mr_timelines_created

    db.session.commit()
    _trigger_planner_sync_safe()

    return {
        "synced_pos_count": len(synced_pos),
        "created_timelines_count": created_timelines_count,
        "skipped_pos_count": skipped_count,
        "synced_pos": synced_pos,
        "message": f"Successfully synchronized {len(synced_pos)} open/overdue POs ({created_timelines_count} SKU delivery milestones) to Active Deliveries!",
    }


@po_monitoring_bp.route(
    "/sync-open-pos-to-deliveries", methods=["POST", "OPTIONS"], strict_slashes=False
)
def sync_open_pos_to_deliveries():
    """Dev-only endpoint to sync Open & Overdue POs into Active Deliveries."""
    if request.method == "OPTIONS":
        return "", 204

    try:
        user_name, user_role = get_current_user_info()

        # Dev role is 7 (also allow admin 1)
        if user_role not in [1, 7]:
            return APIResponse.respond(
                {
                    "message": "Access restricted: Only Dev role can trigger this synchronization."
                },
                403,
            )

        result = sync_open_pos_to_deliveries_core(
            actor=f"{user_name} (Role {user_role})"
        )
        return APIResponse.respond(result, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
