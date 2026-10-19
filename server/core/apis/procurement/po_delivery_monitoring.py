from datetime import date, datetime, timedelta
import io
import csv
from flask import Blueprint, request, jsonify, make_response
from sqlalchemy import or_, and_, desc, asc

from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.procurement.mr import MR
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from core.models.procurement.mr_payment_timeline import MRPaymentTimeline
from core.models.product.product import Product
from core.models.user.user import User
from core.models.procurement.po_delivery_monitoring import (
    FollowUpLog,
    AuditLog,
    DataIssueLog,
    get_ist_today,
)

po_monitoring_bp = Blueprint("po_monitoring_bp", __name__)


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
            data = jwt.decode(token, os.getenv("FLASK_SECRET_KEY"), algorithms=["HS256"])
            user = User.get_by_id(data.get("user_id"))
            if user:
                user_name = user.name or user.email or f"User-{user.id}"
                user_role = data.get("role", 1)
        except Exception:
            pass
    return user_name, user_role


def compute_timeline_status(delivery_date, planned_qty, dispatched_qty=0, received_qty=0, awb="", today=None):
    if today is None:
        today = get_ist_today()

    pending_qty = max(0, planned_qty - (received_qty or 0))
    delay_days = 0
    if delivery_date and today > delivery_date and pending_qty > 0:
        delay_days = (today - delivery_date).days

    if (received_qty or 0) >= planned_qty and planned_qty > 0:
        status = "Completed"
    elif (received_qty or 0) > 0 and (received_qty or 0) < planned_qty:
        status = "Partially Received"
    elif awb or ((dispatched_qty or 0) > 0 and (received_qty or 0) < (dispatched_qty or 0)):
        status = "In Transit"
    elif (dispatched_qty or 0) > 0:
        status = "Partially Dispatched"
    elif delivery_date == today:
        status = "Due Today"
    elif delivery_date and delivery_date < today and pending_qty > 0:
        status = "Delayed"
    else:
        status = "Pending"

    return {
        "status": status,
        "pending_qty": pending_qty,
        "delay_days": max(0, delay_days),
    }


def get_timeline_audit_aggregates():
    """Returns mapping of timeline_id -> {received_qty, dispatched_qty, awb, actual_dispatch_date}."""
    logs = (
        AuditLog.query.filter(
            AuditLog.entity_name == "mr_delivery_timeline",
            AuditLog.action.in_(["RECEIVE", "DISPATCH"]),
        )
        .order_by(AuditLog.timestamp.asc())
        .all()
    )
    agg = {}
    for log in logs:
        tid = str(log.entity_id)
        if tid not in agg:
            agg[tid] = {
                "received_qty": 0.0,
                "dispatched_qty": 0.0,
                "awb": "",
                "actual_dispatch_date": "",
            }
        val = log.new_value or {}
        if log.action == "RECEIVE":
            agg[tid]["received_qty"] += float(val.get("received_qty") or 0)
        elif log.action == "DISPATCH":
            agg[tid]["dispatched_qty"] += float(val.get("dispatch_qty") or 0)
            if val.get("awb"):
                agg[tid]["awb"] = val.get("awb")
            if val.get("actual_dispatch_date"):
                agg[tid]["actual_dispatch_date"] = val.get("actual_dispatch_date")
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

        # Query all real delivery timelines connected to released or completed MRs
        timelines_query = (
            db.session.query(MRDeliveryTimeline, MR, Product, User, MRType)
            .join(MR, MRDeliveryTimeline.mrid == MR.id)
            .join(Product, MRDeliveryTimeline.skuid == Product.id)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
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
            info = agg.get(str(dt.id), {"received_qty": 0.0, "dispatched_qty": 0.0, "awb": "", "actual_dispatch_date": ""})

            status_info = compute_timeline_status(
                dt.delivery_date,
                planned_qty,
                dispatched_qty=info["dispatched_qty"],
                received_qty=info["received_qty"],
                awb=info["awb"],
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

            if dt.delivery_date and today <= dt.delivery_date <= seven_days_later and pending > 0:
                due_next_7_days_count += 1

            # Needs action today (Delayed or Due Today)
            if st in ["Delayed", "Due Today"] and pending > 0:
                needs_action_today.append({
                    "schedule_id": dt.id,
                    "po_number": po_number,
                    "po_type": po_type,
                    "mr_id": f"MR {mr.id}",
                    "vendor": vendor_name,
                    "sku": prod.sku,
                    "part_no": dt.delivery_label or "Part 1",
                    "planned_qty": planned_qty,
                    "pending_qty": pending,
                    "planned_dispatch_date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                    "delay_days": del_days,
                    "status": st,
                    "awb": info["awb"],
                    "last_follow_up": "Pending Follow-up",
                    "next_follow_up": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "-",
                })

        # Sort needs action today by delay days desc
        needs_action_today.sort(key=lambda x: (x["delay_days"], x["status"] == "Due Today"), reverse=True)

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
                    calc = compute_timeline_status(dt.delivery_date, int(dt.quantity or 0), today=today)
                    if calc["status"] == "Delayed":
                        weekly_trend[bucket]["delayed"] += 1
                    else:
                        weekly_trend[bucket]["on_time"] += 1

        delays_by_vendor = [
            {"vendor": v, "delayed_lines": count}
            for v, count in sorted(vendor_delays.items(), key=lambda x: x[1], reverse=True)
        ]

        weekly_chart = [
            {"week": k, "on_time": v["on_time"], "delayed": v["delayed"]}
            for k, v in weekly_trend.items()
        ]

        # Vendor scorecard from real data
        all_vendors = list(set((u.name if u else "Unknown") for _, _, _, u, _ in timelines_query))
        vendor_performance = []
        for v in all_vendors:
            v_items = [t for t, m, p, u, _ in timelines_query if (u.name if u else "Unknown") == v]
            total_v = len(v_items)
            delayed_v = sum(
                1 for t in v_items
                if compute_timeline_status(
                    t.delivery_date,
                    int(t.quantity or 0),
                    dispatched_qty=agg.get(str(t.id), {}).get("dispatched_qty", 0),
                    received_qty=agg.get(str(t.id), {}).get("received_qty", 0),
                    awb=agg.get(str(t.id), {}).get("awb", ""),
                    today=today,
                )["status"] == "Delayed"
            )
            on_time_pct = round(((total_v - delayed_v) / total_v * 100), 1) if total_v > 0 else 100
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
                )["delay_days"] > 0
            ]
            avg_delay = round(sum(delays) / len(delays), 1) if delays else 0

            vendor_performance.append({
                "vendor": v,
                "total_lines": total_v,
                "on_time_pct": on_time_pct,
                "avg_delay_days": avg_delay,
                "fill_rate_pct": 100,
                "splits_count": sum(1 for t in v_items if "Part" in (t.delivery_label or "")),
            })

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
        limit = request.args.get("limit", 50, type=int)
        vendor_filter = request.args.get("vendor", "").strip()
        po_filter = request.args.get("po_number", "").strip()
        po_type_filter = request.args.get("po_type", "").strip()
        sku_filter = request.args.get("sku", "").strip()
        status_filter = request.args.get("status", "").strip()
        search_filter = request.args.get("search", "").strip()
        delayed_only = request.args.get("delayed_only", "false").lower() == "true"

        query = (
            db.session.query(MRDeliveryTimeline, MR, Product, User, MRType)
            .join(MR, MRDeliveryTimeline.mrid == MR.id)
            .join(Product, MRDeliveryTimeline.skuid == Product.id)
            .outerjoin(User, MR.vendor_code == User.id)
            .outerjoin(MRType, MR.type == MRType.id)
            .filter(get_released_or_completed_mr_filter())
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
                )
            )

        results = query.order_by(MRDeliveryTimeline.delivery_date.asc(), MRDeliveryTimeline.id.asc()).all()

        rows = []
        for dt, mr, prod, vendor_user, mr_type in results:
            vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")
            po_number = mr.po_number or f"MR-{mr.id}"
            po_type = mr_type.name if mr_type else "Standard PO"
            planned_qty = int(dt.quantity or 0)
            info = agg.get(str(dt.id), {"received_qty": 0.0, "dispatched_qty": 0.0, "awb": "", "actual_dispatch_date": ""})

            calc = compute_timeline_status(
                dt.delivery_date,
                planned_qty,
                dispatched_qty=info["dispatched_qty"],
                received_qty=info["received_qty"],
                awb=info["awb"],
                today=today,
            )
            st = calc["status"]
            delay = calc["delay_days"]

            if delayed_only and st != "Delayed":
                continue
            if status_filter and status_filter.lower() != "all" and st.lower() != status_filter.lower():
                continue

            rows.append({
                "id": dt.id,
                "po_line_id": dt.skuid,
                "mr_id": f"MR {mr.id}",
                "po_number": po_number,
                "po_type": po_type,
                "vendor": vendor_name,
                "sku": prod.sku,
                "part_no": dt.delivery_label or "Part 1",
                "promised_qty": planned_qty,
                "original_promised_dispatch_date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                "planned_qty": planned_qty,
                "dispatched_qty": info["dispatched_qty"],
                "received_qty": info["received_qty"],
                "pending_qty": calc["pending_qty"],
                "planned_dispatch_date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                "actual_dispatch_date": info["actual_dispatch_date"],
                "delay_days": delay,
                "awb": info["awb"],
                "status": st,
                "delay_reason": "",
                "confirmed_by_vendor": "",
                "remarks": f"Connected to MR {mr.id}",
                "last_follow_up": "Initial schedule",
                "next_follow_up": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "-",
                "last_vendor_response": "",
            })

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
            return APIResponse.respond({"message": f"PO / MR '{po_number}' not found"}, 404)

        vendor_user = User.get_by_id(mr.vendor_code) if mr.vendor_code else None
        vendor_name = vendor_user.name if vendor_user else (mr.details or "Unknown")

        mr_type = MRType.get_by_id(mr.type) if mr.type else None
        po_type = mr_type.name if mr_type else "Standard PO"

        # Delivery timelines for this MR
        timelines = MRDeliveryTimeline.get_by_mrid(mr.id)
        prod_map = {}
        agg = get_timeline_audit_aggregates()
        if timelines:
            skuid_list = [t.skuid for t in timelines]
            products = Product.query.filter(Product.id.in_(skuid_list)).all()
            prod_map = {p.id: p for p in products}

        lines_dict = {}
        for dt in timelines:
            prod = prod_map.get(dt.skuid)
            sku_name = prod.sku if prod else f"SKU-{dt.skuid}"
            info = agg.get(str(dt.id), {"received_qty": 0.0, "dispatched_qty": 0.0, "awb": "", "actual_dispatch_date": ""})
            if sku_name not in lines_dict:
                lines_dict[sku_name] = {
                    "id": dt.skuid,
                    "sku": sku_name,
                    "promised_qty": 0,
                    "original_promised_dispatch_date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                    "schedules": [],
                    "follow_ups": [],
                }
            lines_dict[sku_name]["promised_qty"] += int(dt.quantity or 0)
            calc = compute_timeline_status(
                dt.delivery_date,
                int(dt.quantity or 0),
                dispatched_qty=info["dispatched_qty"],
                received_qty=info["received_qty"],
                awb=info["awb"],
                today=today,
            )
            lines_dict[sku_name]["schedules"].append({
                "id": dt.id,
                "part_no": dt.delivery_label or "Part 1",
                "planned_qty": int(dt.quantity or 0),
                "planned_dispatch_date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                "status": calc["status"],
                "delay_days": calc["delay_days"],
                "dispatch_qty": info["dispatched_qty"],
                "received_qty": info["received_qty"],
                "awb": info["awb"],
                "actual_dispatch_date": info["actual_dispatch_date"],
                "revised": False,
            })

        # Payment timeline for this MR
        payments = MRPaymentTimeline.get_by_mrid(mr.id)
        payments_data = []
        for p in payments:
            is_overdue = bool(p.payment_date and p.payment_date < today)
            payments_data.append({
                "id": p.id,
                "milestone": p.payment_label or "Milestone",
                "linked_delivery_label": p.linked_delivery_label,
                "credit_days": p.credit_days,
                "amount": float(p.amount or 0),
                "due_date": p.payment_date.strftime("%d-%m-%Y") if p.payment_date else "",
                "status": "Overdue" if is_overdue else "Pending",
                "payment_due_before_goods_received": is_overdue,
            })

        # Audit logs
        audits = AuditLog.query.filter(
            or_(
                and_(AuditLog.entity_name == "mr", AuditLog.entity_id == str(mr.id)),
                and_(AuditLog.entity_name == "mr_delivery_timeline", AuditLog.entity_id.in_([str(t.id) for t in timelines])),
            )
        ).order_by(AuditLog.timestamp.desc()).all()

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
                "audit_logs": [a.to_dict() for a in audits],
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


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
            return APIResponse.respond({"message": "Delivery Timeline ID is required"}, 400)

        dt = db.session.get(MRDeliveryTimeline, timeline_id)
        if not dt:
            return APIResponse.respond({"message": f"Timeline #{timeline_id} not found"}, 404)

        today = get_ist_today()
        pending_qty = int(dt.quantity or 0)
        if pending_qty <= 0:
            return APIResponse.respond({"message": "Cannot split a timeline with 0 quantity"}, 400)

        if not delay_reason:
            return APIResponse.respond({"message": "Reason for delay is mandatory"}, 400)
        if not confirmed_by_vendor:
            return APIResponse.respond({"message": "Vendor confirmation contact is mandatory"}, 400)

        if not parts or not isinstance(parts, list):
            return APIResponse.respond({"message": "At least one split part is required"}, 400)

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
                return APIResponse.respond({"message": f"Part #{idx+1}: Quantity must be positive integer"}, 400)

            if p_qty <= 0:
                return APIResponse.respond({"message": f"Part #{idx+1}: Quantity must be greater than 0"}, 400)

            p_date = parse_strict_dmy(p_date_str)
            if not p_date:
                return APIResponse.respond({"message": f"Part #{idx+1}: Please select a valid date"}, 400)

            if p_date < today:
                return APIResponse.respond({"message": f"Part #{idx+1}: New dispatch date cannot be in the past"}, 400)

            total_split_qty += p_qty
            parsed_parts.append({"qty": p_qty, "date": p_date, "remarks": p_remarks})

        # Strict validation: sum of parts == pending qty
        if total_split_qty != pending_qty:
            return APIResponse.respond({
                "message": f"Sum of new parts ({total_split_qty}) does not equal pending quantity ({pending_qty}). Remaining: {pending_qty - total_split_qty}",
                "pending_qty": pending_qty,
                "allocated_qty": total_split_qty,
                "remaining_to_allocate": pending_qty - total_split_qty,
            }, 400)

        # 1. Update the original timeline row as Part 1
        old_val = {
            "id": dt.id,
            "label": dt.delivery_label,
            "qty": dt.quantity,
            "date": dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
        }
        dt.quantity = parsed_parts[0]["qty"]
        dt.delivery_date = parsed_parts[0]["date"]
        dt.delivery_label = f"Part 1 ({parsed_parts[0]['remarks']})" if parsed_parts[0]['remarks'] else "Part 1"

        # 2. Insert the subsequent parts into mr_delivery_timeline
        created_timelines = [dt]
        for idx, p in enumerate(parsed_parts[1:], start=2):
            new_dt = MRDeliveryTimeline(
                mrid=dt.mrid,
                skuid=dt.skuid,
                delivery_label=f"Part {idx} ({p['remarks']})" if p['remarks'] else f"Part {idx}",
                delivery_date=p["date"],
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
                "parts": [{"qty": p["qty"], "date": p["date"].strftime("%d-%m-%Y")} for p in parsed_parts],
            },
            user_id=user_name,
        )
        db.session.add(audit)

        db.session.commit()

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
@po_monitoring_bp.route("/follow-up", methods=["POST"], strict_slashes=False)
def log_follow_up():
    try:
        data = request.get_json() or {}
        po_line_id = data.get("po_line_id")
        vendor_contact = (data.get("vendor_contact") or "").strip()
        vendor_response = (data.get("vendor_response") or "").strip()
        user_name, _ = get_current_user_info()

        audit = AuditLog(
            entity_name="mr",
            entity_id=str(po_line_id or "general"),
            action="FOLLOW_UP",
            new_value={"contact": vendor_contact, "response": vendor_response},
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()
        return APIResponse.respond({"message": "Follow-up logged successfully"}, 200)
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


@po_monitoring_bp.route("/data-issues/<int:issue_id>/resolve", methods=["POST"], strict_slashes=False)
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
            return APIResponse.respond({"message": f"Delivery timeline #{schedule_id} not found"}, 404)

        try:
            dispatch_qty = float(dispatch_qty)
        except (ValueError, TypeError):
            return APIResponse.respond({"message": "Valid dispatch quantity is required"}, 400)

        if dispatch_qty <= 0:
            return APIResponse.respond({"message": "Dispatch quantity must be greater than 0"}, 400)

        d_date = parse_strict_dmy(dispatch_date_str) or get_ist_today()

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
            },
            user_id=user_name,
        )
        db.session.add(audit)
        db.session.commit()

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
            return APIResponse.respond({"message": f"Delivery timeline #{schedule_id} not found"}, 404)

        try:
            received_qty = float(received_qty)
        except (ValueError, TypeError):
            return APIResponse.respond({"message": "Valid received quantity is required"}, 400)

        if received_qty <= 0:
            return APIResponse.respond({"message": "Received quantity must be greater than 0"}, 400)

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
            .order_by(MRDeliveryTimeline.delivery_date.asc())
            .all()
        )

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["MR ID", "PO Number", "PO Type", "Vendor", "SKU", "Part Label", "Planned Qty", "Delivery Date", "Delay Days", "Status"])

        for dt, mr, prod, vendor_user, mr_type in timelines_query:
            info = agg.get(str(dt.id), {"received_qty": 0.0, "dispatched_qty": 0.0, "awb": "", "actual_dispatch_date": ""})
            calc = compute_timeline_status(
                dt.delivery_date,
                int(dt.quantity or 0),
                dispatched_qty=info["dispatched_qty"],
                received_qty=info["received_qty"],
                awb=info["awb"],
                today=today,
            )
            writer.writerow([
                f"MR {mr.id}",
                mr.po_number or "",
                mr_type.name if mr_type else "Standard PO",
                vendor_user.name if vendor_user else (mr.details or ""),
                prod.sku,
                dt.delivery_label or "",
                dt.quantity,
                dt.delivery_date.strftime("%d-%m-%Y") if dt.delivery_date else "",
                calc["delay_days"],
                calc["status"],
            ])

        response = make_response(output.getvalue())
        response.headers["Content-Disposition"] = f"attachment; filename=mr_delivery_timelines_{today.strftime('%d-%m-%Y')}.csv"
        response.headers["Content-type"] = "text/csv; charset=utf-8"
        return response
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
