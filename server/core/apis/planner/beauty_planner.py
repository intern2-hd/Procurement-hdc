from flask import Blueprint, request
from sqlalchemy.orm import joinedload, load_only
from core import db, cache, redis
from core.models.planner.beauty_planner import (
    PlannerDrop,
    PlannerComponentReceipt,
    PlannerBundleDispatch,
)
from core.models.product.product import Product
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse

planner_bp = Blueprint("planner", __name__)


def invalidate_planner_cache():
    """Invalidates all cached planner data and marks sync as dirty in Redis."""
    try:
        if cache:
            cache.delete("planner_po_synced")
            cache.delete("planner_saved_skus")
            cache.delete("planner_skus_details")
    except Exception as e:
        print(f"Error invalidating planner cache: {e}")


def ensure_planner_synced(force=False):
    """
    Ensures PO deliveries are synced into planner tables using Redis lock and cache flag.
    Guarantees that multiple concurrent requests (e.g. from multiple users or parallel Promise.all)
    will NOT duplicate the sync work.
    """
    if not force:
        try:
            if cache and cache.get("planner_po_synced"):
                return
        except Exception:
            pass

    lock_acquired = False
    lock_key = "planner_sync_active_lock"
    try:
        if redis:
            lock_acquired = bool(redis.set(lock_key, "locked", nx=True, ex=30))
        else:
            lock_acquired = True
    except Exception:
        lock_acquired = True

    if not lock_acquired:
        # Another worker is currently syncing PO deliveries.
        # Don't run duplicate sync in parallel.
        return

    try:
        sync_po_deliveries_to_planner()
        try:
            if cache:
                cache.set("planner_po_synced", True, timeout=300)
        except Exception:
            pass
    except Exception as e:
        print(f"Error in ensure_planner_synced: {e}")
        db.session.rollback()
    finally:
        try:
            if redis:
                redis.delete(lock_key)
        except Exception:
            pass


def _can_edit_planner(user_id, user_role):
    """Return True if the user is allowed to modify planner data."""
    return True


def _renumber_drops():
    """Renumber all drops based on expected_date ascending order."""
    drops = PlannerDrop.query.order_by(
        PlannerDrop.expected_date.asc().nullslast(), PlannerDrop.id.asc()
    ).all()
    for i, drop in enumerate(drops, start=1):
        drop.drop_number = i
    db.session.commit()


def _serialize_drop(d):
    return {
        "id": d.id,
        "drop_number": d.drop_number,
        "vendor_dispatch_date": (
            d.vendor_dispatch_date.isoformat() if d.vendor_dispatch_date else None
        ),
        "expected_date": d.expected_date.isoformat() if d.expected_date else None,
    }


def _get_hero_targets_data():
    """
    Get unique SKUs, overall priority (DIAMOND > HERO > NORMAL), total targeted inventory qty,
    channel-wise targets, and ready-by dates from hero_sku_targets and hero_sku_ready_dates
    for current and future months (using latest revision per month).
    Returns (sorted_products, meta_by_sku).
    Sorted by priority (Diamond > Hero > Normal) then sku ascending.
    """
    from core.models.planner.hero_sku_targets import HeroSKUTarget, HeroSKUReadyDate
    from datetime import datetime, timezone
    from sqlalchemy import func

    current_month = datetime.now(timezone.utc).strftime("%Y-%m")

    # Subquery for latest revision per month for current and future months
    latest_rev_subq = (
        db.session.query(
            HeroSKUTarget.month.label("sub_month"),
            func.max(HeroSKUTarget.revision).label("max_rev"),
        )
        .filter(HeroSKUTarget.month >= current_month)
        .group_by(HeroSKUTarget.month)
        .subquery()
    )

    targets = (
        db.session.query(HeroSKUTarget)
        .join(
            latest_rev_subq,
            (HeroSKUTarget.month == latest_rev_subq.c.sub_month)
            & (HeroSKUTarget.revision == latest_rev_subq.c.max_rev),
        )
        .all()
    )

    ready_dates = (
        db.session.query(HeroSKUReadyDate)
        .join(
            latest_rev_subq,
            (HeroSKUReadyDate.month == latest_rev_subq.c.sub_month)
            & (HeroSKUReadyDate.revision == latest_rev_subq.c.max_rev),
        )
        .all()
    )

    meta_by_sku = {}
    for t in targets:
        s = t.sku.strip() if t.sku else ""
        if not s:
            continue
        if s not in meta_by_sku:
            meta_by_sku[s] = {
                "target_inventory_qty": 0.0,
                "priority": "NORMAL",
                "ready_dates": [],
                "channel_targets": [],
            }
        meta_by_sku[s]["target_inventory_qty"] += float(t.inventory_qty or 0.0)
        p_name = (
            t.priority.name if hasattr(t.priority, "name") else str(t.priority)
        ).upper()
        if "DIAMOND" in p_name:
            meta_by_sku[s]["priority"] = "DIAMOND"
        elif "HERO" in p_name and meta_by_sku[s]["priority"] != "DIAMOND":
            meta_by_sku[s]["priority"] = "HERO"

        if (t.inventory_qty or 0.0) > 0 or (t.sales_qty or 0.0) > 0:
            meta_by_sku[s]["channel_targets"].append(
                {
                    "month": t.month,
                    "channel_name": t.channel_name,
                    "inventory_qty": float(t.inventory_qty or 0.0),
                    "sales_qty": float(t.sales_qty or 0.0),
                    "priority": (
                        "DIAMOND"
                        if "DIAMOND" in p_name
                        else ("HERO" if "HERO" in p_name else "NORMAL")
                    ),
                }
            )

    for rd in ready_dates:
        s = rd.sku.strip() if rd.sku else ""
        if s in meta_by_sku:
            meta_by_sku[s]["ready_dates"].append(
                {
                    "month": rd.month,
                    "channel_name": rd.channel_name,
                    "ready_by_date": (
                        rd.ready_by_date.isoformat() if rd.ready_by_date else None
                    ),
                    "qty": float(rd.qty or 0.0),
                }
            )

    sku_list = list(meta_by_sku.keys())
    if not sku_list:
        return [], {}

    products = Product.query.filter(Product.sku.in_(sku_list)).all()
    priority_rank = {"DIAMOND": 0, "HERO": 1, "NORMAL": 2}
    sorted_products = sorted(
        products,
        key=lambda p: (
            priority_rank.get(
                meta_by_sku.get(p.sku.strip(), {}).get("priority", "NORMAL"), 2
            ),
            p.sku,
        ),
    )

    return sorted_products, meta_by_sku


def _get_hero_target_skus():
    """Returns products sorted by priority from _get_hero_targets_data."""
    prods, _ = _get_hero_targets_data()
    return prods


def sync_po_deliveries_to_planner():
    """
    Synchronizes PO delivery timelines and legacy released POs into PlannerDrop and PlannerComponentReceipt.
    - Only includes active components of current Hero Targets (bundles and individual skus).
    - Only includes released POs (vendor_informed == True or po_released_date is not None).
    - Status determination:
        * RECEIVED (green) if received_qty >= quantity or is_received is True
        * DISPATCHED_DELAYED (purple) if dispatched/in-transit, but delivery_date < today and not received
        * DISPATCHED (blue) if actual_dispatch_date is set / dispatched_qty > 0 and delivery_date >= today
        * PROMISED_DELAYED (red) if delivery_date < today and not dispatched
        * PROMISED (yellow/orange) if delivery_date >= today and not dispatched
    - Reconciles drops by distinct expected_date, preserving existing PlannerBundleDispatch.
    """
    from datetime import datetime
    from sqlalchemy import or_
    from core.models.procurement.mr import MR
    from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
    from core.models.procurement.po_delivery_monitoring import AuditLog, get_ist_today
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial
    from core.models.procurement.sku_bifurcation import SkuBifurcation

    today = get_ist_today()

    # 1. Identify all component product IDs used by active Hero Target SKUs (bulk prefetch)
    prods = _get_hero_target_skus()
    if not prods:
        return
    component_ids = set()
    bundle_prod_ids = [p.id for p in prods if p.is_bundle]
    for p in prods:
        if not p.is_bundle:
            component_ids.add(p.id)

    if bundle_prod_ids:
        pboms = ProductBOM.query.filter(ProductBOM.parent_id.in_(bundle_prod_ids)).all()
        for pbom in pboms:
            if pbom.component_id:
                component_ids.add(pbom.component_id)

        bms = BOMMaterial.query.filter(BOMMaterial.parent_id.in_(bundle_prod_ids)).all()
        for bm in bms:
            if bm.component_id:
                component_ids.add(bm.component_id)

        pbs = ProductBombing.query.filter(
            ProductBombing.product_id.in_(bundle_prod_ids)
        ).all()
        old_skus = list({pb.sku for pb in pbs if pb.sku})
        if old_skus:
            old_comps = Product.query.filter(Product.sku.in_(old_skus)).all()
            for cp in old_comps:
                component_ids.add(cp.id)

    if not component_ids:
        return

    # 2. Query MRDeliveryTimeline rows for active bundle components (NO fallbacks, timeline-only)
    timelines = (
        db.session.query(MRDeliveryTimeline, MR)
        .join(MR, MRDeliveryTimeline.mrid == MR.id)
        .filter(MRDeliveryTimeline.skuid.in_(list(component_ids)))
        .all()
    )

    # 3. Fetch AuditLog aggregates for timeline lots
    logs = (
        AuditLog.query.filter(
            AuditLog.entity_name == "mr_delivery_timeline",
            AuditLog.action.in_(["RECEIVE", "DISPATCH"]),
        )
        .order_by(AuditLog.timestamp.asc())
        .all()
    )
    audit_map = {}
    for log in logs:
        tid = str(log.entity_id)
        if tid not in audit_map:
            audit_map[tid] = {
                "received_qty": 0.0,
                "dispatched_qty": 0.0,
                "awb": "",
                "actual_dispatch_date": None,
                "receiving_date": None,
            }
        val = log.new_value or {}
        if log.action == "RECEIVE":
            audit_map[tid]["received_qty"] = max(
                audit_map[tid]["received_qty"], float(val.get("received_qty") or 0)
            )
            if val.get("receiving_date"):
                audit_map[tid]["receiving_date"] = val.get("receiving_date")
        elif log.action == "DISPATCH":
            audit_map[tid]["dispatched_qty"] = max(
                audit_map[tid]["dispatched_qty"], float(val.get("dispatch_qty") or 0)
            )
            if val.get("awb"):
                audit_map[tid]["awb"] = val.get("awb")
            if val.get("actual_dispatch_date"):
                audit_map[tid]["actual_dispatch_date"] = val.get("actual_dispatch_date")

    # 4. Prefetch GateEntries with QC Batches & prefetch QCBatchItems in bulk
    from core.models.procurement.gate_entry_point import GateEntry
    from core.models.procurement.QC_Batch import QCBatch, QCBatchItem

    po_numbers = list(
        {(mr.po_number or "").strip() for _, mr in timelines if mr.po_number}
    )
    gate_entries_by_po = {}
    all_batch_ids = []
    if po_numbers:
        ges = (
            GateEntry.query.options(joinedload(GateEntry.qc_batches))
            .filter(GateEntry.po_number.in_(po_numbers))
            .all()
        )
        for ge in ges:
            po_key = (ge.po_number or "").strip()
            gate_entries_by_po.setdefault(po_key, []).append(ge)
            for batch in ge.qc_batches or []:
                if str(batch.status).lower() in ["completed", "passed"]:
                    all_batch_ids.append(batch.id)

    # Prefetch all QCBatchItems for candidate batches in a single bulk query (eliminates N+1 query loop)
    qc_batch_items_by_batch = {}
    if all_batch_ids:
        items = QCBatchItem.query.filter(QCBatchItem.batch_id.in_(all_batch_ids)).all()
        for item in items:
            qc_batch_items_by_batch.setdefault(item.batch_id, []).append(item)

    # 5. Aggregate by delivery/receiving date and component_id
    from core.models.planner.beauty_planner import ComponentReceiptStatusEnum

    date_comp_map = {}
    status_priority = {
        "PROMISED": 1,
        "PROMISED_DELAYED": 2,
        "DISPATCHED": 3,
        "DELIVERY_DELAYED": 4,
        "RECEIVED": 5,
        "QC_DONE": 6,
    }

    # 5. Group timelines by (po_no, component_id) to enable smart 1-to-1 Gate Entry matching
    timelines_by_po_sku = {}
    for dt, mr in timelines:
        planned_qty = int(dt.quantity or 0)
        if planned_qty <= 0:
            continue
        c_id = dt.skuid
        po_no = (mr.po_number or f"MR-{mr.id}").strip()
        timelines_by_po_sku.setdefault((po_no, c_id), []).append((dt, mr, planned_qty))

    date_comp_map = {}
    status_priority = {
        "PROMISED": 1,
        "PROMISED_DELAYED": 2,
        "DISPATCHED": 3,
        "DELIVERY_DELAYED": 4,
        "RECEIVED": 5,
        "QC_DONE": 6,
    }

    for (po_no, c_id), group_items in timelines_by_po_sku.items():
        # Prepare each timeline with its dates & audit log details
        prepared_timelines = []
        for dt, mr, planned_qty in group_items:
            audit_info = audit_map.get(str(dt.id), {})
            rec_qty = audit_info.get("received_qty", 0.0)
            disp_qty = audit_info.get("dispatched_qty", 0.0)
            act_disp_date_str = audit_info.get("actual_dispatch_date")
            rec_date_str = audit_info.get("receiving_date")
            awb_val = audit_info.get("awb", "")

            act_disp_date = None
            if act_disp_date_str:
                for fmt in ("%d-%m-%Y", "%Y-%m-%d"):
                    try:
                        act_disp_date = datetime.strptime(act_disp_date_str, fmt).date()
                        break
                    except ValueError:
                        pass

            rec_date = None
            if rec_date_str:
                for fmt in ("%d-%m-%Y", "%Y-%m-%d"):
                    try:
                        rec_date = datetime.strptime(rec_date_str, fmt).date()
                        break
                    except ValueError:
                        pass

            eff_delivery_date = (
                getattr(dt, "revised_delivery_date", None) or dt.delivery_date
            )
            eff_disp_date = getattr(dt, "actual_dispatch_date", None) or act_disp_date
            eff_awb = getattr(dt, "awb", None) or awb_val
            eff_disp_qty = max(float(getattr(dt, "dispatched_qty", 0) or 0), disp_qty)

            if eff_disp_date:
                d_date = rec_date or eff_delivery_date
                v_disp_date = eff_disp_date
                is_disp = True
            else:
                d_date = eff_delivery_date
                v_disp_date = None
                is_disp = eff_disp_qty >= planned_qty or (
                    bool(eff_awb) and eff_disp_qty > 0
                )

            prepared_timelines.append(
                {
                    "dt": dt,
                    "mr": mr,
                    "planned_qty": planned_qty,
                    "d_date": d_date,
                    "v_disp_date": v_disp_date,
                    "is_disp": is_disp,
                    "rec_qty": rec_qty,
                    "awb_val": eff_awb,
                    "po_no": po_no,
                }
            )

        # Sort timelines chronologically (FIFO by delivery date)
        prepared_timelines.sort(key=lambda x: x["d_date"] or date.max)

        # Inward Gate Entries for this PO
        ge_candidates = sorted(
            [
                ge
                for ge in gate_entries_by_po.get(po_no, [])
                if ge.is_inward and str(ge.status).lower() not in ["cancelled"]
            ],
            key=lambda g: g.in_time or g.created_at or datetime.min,
        )

        # Smart 1-to-1 matching of Gate Entries to delivery timelines:
        # Match each Gate Entry to the closest unassigned delivery timeline based on arrival date vs delivery date.
        unassigned_timelines = list(prepared_timelines)
        ge_assignments = {}  # timeline_id -> list of assigned GateEntry objects

        for ge in ge_candidates:
            if not unassigned_timelines:
                break
            ge_date = (
                (ge.in_time or ge.created_at).date()
                if (ge.in_time or ge.created_at)
                else today
            )

            # Pick timeline with minimal date difference abs(d_date - ge_date)
            best_t = min(
                unassigned_timelines,
                key=lambda t: (
                    abs((t["d_date"] or today) - ge_date).days if t["d_date"] else 9999
                ),
            )
            unassigned_timelines.remove(best_t)
            ge_assignments.setdefault(best_t["dt"].id, []).append(ge)

        # Now evaluate each timeline in this PO-SKU group
        for item in prepared_timelines:
            dt = item["dt"]
            d_date = item["d_date"]
            if not d_date:
                continue

            planned_qty = item["planned_qty"]
            rec_qty = item["rec_qty"]
            is_disp = item["is_disp"]
            v_disp_date = item["v_disp_date"]
            awb_val = item["awb_val"]
            assigned_ges = ge_assignments.get(dt.id, [])

            # QC Finalization & Batch Deduction for this specific timeline's assigned Gate Entry:
            is_qc_fully_finalized = any(
                ge.qc_completed
                and ge.is_inward
                and str(ge.status).lower() not in ["cancelled"]
                for ge in assigned_ges
            )
            if is_qc_fully_finalized:
                # This drop consignment has completed QC and entered Live Stock. Omit!
                continue

            qc_passed_qty = 0
            qc_inspected_qty = 0
            for ge in assigned_ges:
                for batch in ge.qc_batches:
                    if str(batch.status).lower() in ["completed", "passed"]:
                        for bit in qc_batch_items_by_batch.get(batch.id, []):
                            if bit.sku_id == c_id:
                                v_qty = int(
                                    getattr(bit, "vinculum_qty_added", 0)
                                    or getattr(bit, "passed_qty", 0)
                                    or 0
                                )
                                f_qty = int(getattr(bit, "failed_qty", 0) or 0)
                                qc_passed_qty += v_qty
                                qc_inspected_qty += v_qty + f_qty

            if qc_inspected_qty >= planned_qty and planned_qty > 0:
                # All planned units for this drop have been inspected. Omit!
                continue

            remaining_qty = max(0, planned_qty - qc_passed_qty)
            if remaining_qty <= 0:
                # 100% passed QC into live stock. Omit!
                continue

            # Arrival check: only marked received if this timeline's matched Gate Entry arrived or audit logged
            has_inward_ge = len(assigned_ges) > 0
            is_rec = (rec_qty >= planned_qty and planned_qty > 0) or has_inward_ge

            # Status assignment:
            if is_rec:
                st = "RECEIVED"
            elif is_disp:
                st = "DELIVERY_DELAYED" if d_date < today else "DISPATCHED"
            else:
                st = "PROMISED_DELAYED" if d_date < today else "PROMISED"

            if d_date not in date_comp_map:
                date_comp_map[d_date] = {}
            if c_id not in date_comp_map[d_date]:
                date_comp_map[d_date][c_id] = {
                    "quantity": 0,
                    "original_quantity": 0,
                    "qc_passed_qty": 0,
                    "vendor_dispatch_date": None,
                    "status": st,
                    "po_numbers": set(),
                    "awbs": set(),
                    "is_received": False,
                }

            entry = date_comp_map[d_date][c_id]
            entry["quantity"] += remaining_qty
            entry["original_quantity"] += planned_qty
            entry["qc_passed_qty"] += qc_passed_qty
            if v_disp_date and (
                not entry["vendor_dispatch_date"]
                or v_disp_date < entry["vendor_dispatch_date"]
            ):
                entry["vendor_dispatch_date"] = v_disp_date
            entry["po_numbers"].add(po_no)
            if awb_val:
                entry["awbs"].add(awb_val)
            if is_rec:
                entry["is_received"] = True

            if status_priority.get(st, 0) > status_priority.get(entry["status"], 0):
                entry["status"] = st

    # 7. Reconcile with PlannerDrop & PlannerComponentReceipt
    existing_drops = PlannerDrop.query.all()
    drop_by_date = {d.expected_date: d for d in existing_drops if d.expected_date}
    all_dates = sorted(date_comp_map.keys())

    active_drop_ids = set()
    for d_date in all_dates:
        if d_date in drop_by_date:
            drop = drop_by_date[d_date]
        else:
            drop = PlannerDrop(drop_number=0, expected_date=d_date)
            db.session.add(drop)
            db.session.flush()
            drop_by_date[d_date] = drop

        active_drop_ids.add(drop.id)

        # Update earliest vendor dispatch date on drop if any component has one
        drop_comp_data = date_comp_map[d_date]
        earliest_v_date = None
        for val in drop_comp_data.values():
            if val["vendor_dispatch_date"]:
                if not earliest_v_date or val["vendor_dispatch_date"] < earliest_v_date:
                    earliest_v_date = val["vendor_dispatch_date"]
        drop.vendor_dispatch_date = earliest_v_date

        existing_receipts = PlannerComponentReceipt.query.filter_by(
            drop_id=drop.id
        ).all()
        receipt_map = {r.component_id: r for r in existing_receipts}

        for c_id, val in drop_comp_data.items():
            po_str = ", ".join(sorted(val["po_numbers"]))
            awb_str = ", ".join(sorted(val["awbs"])) if val["awbs"] else None
            st_val = val["status"]
            st_enum = (
                ComponentReceiptStatusEnum[st_val]
                if isinstance(st_val, str)
                and st_val in ComponentReceiptStatusEnum.__members__
                else (
                    st_val
                    if isinstance(st_val, ComponentReceiptStatusEnum)
                    else ComponentReceiptStatusEnum.PROMISED
                )
            )

            if c_id in receipt_map:
                r = receipt_map[c_id]
                r.quantity = val["quantity"]
                r.original_quantity = val["original_quantity"]
                r.qc_passed_qty = val["qc_passed_qty"]
                r.vendor_dispatch_date = val["vendor_dispatch_date"]
                r.status = st_enum
                r.po_number = po_str
                r.awb = awb_str
                r.is_received = val["is_received"]
            else:
                new_r = PlannerComponentReceipt(
                    component_id=c_id,
                    drop_id=drop.id,
                    quantity=val["quantity"],
                    original_quantity=val["original_quantity"],
                    qc_passed_qty=val["qc_passed_qty"],
                    vendor_dispatch_date=val["vendor_dispatch_date"],
                    status=st_enum,
                    po_number=po_str,
                    awb=awb_str,
                    is_received=val["is_received"],
                )
                db.session.add(new_r)

        for c_id, r in receipt_map.items():
            if c_id not in drop_comp_data:
                db.session.delete(r)

    # Clean up empty drops that have no PO delivery items and no user-planned bundle dispatches
    for d in existing_drops:
        if d.id not in active_drop_ids:
            has_dispatches = (
                PlannerBundleDispatch.query.filter_by(drop_id=d.id)
                .filter(PlannerBundleDispatch.dispatch_qty > 0)
                .first()
            )
            if not has_dispatches:
                PlannerComponentReceipt.query.filter_by(drop_id=d.id).delete()
                db.session.delete(d)

    db.session.commit()
    _renumber_drops()
    invalidate_planner_cache()


# ======================== DROPS ========================


@planner_bp.route("/drops", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_drops(user_id, user_role):
    force = request.args.get("force_sync", "").lower() == "true"
    ensure_planner_synced(force=force)

    drops = PlannerDrop.query.order_by(PlannerDrop.drop_number.asc()).all()
    return APIResponse.respond({"drops": [_serialize_drop(d) for d in drops]}, 200)


@planner_bp.route("/drops", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def create_drop(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json
    if not data.get("expected_date"):
        return APIResponse.respond({"error": "expected_date is required"}, 400)

    v_date = data.get("vendor_dispatch_date")
    e_date = data["expected_date"]
    if v_date and e_date and str(e_date) < str(v_date):
        return APIResponse.respond(
            {"error": "Expected Receive Date cannot be before Vendor Dispatch Date."},
            400,
        )

    new_drop = PlannerDrop(
        drop_number=0,  # will be set by renumber
        vendor_dispatch_date=data.get("vendor_dispatch_date"),
        expected_date=data["expected_date"],
    )
    db.session.add(new_drop)
    db.session.flush()
    _renumber_drops()
    invalidate_planner_cache()

    return APIResponse.respond(_serialize_drop(new_drop), 201)


@planner_bp.route("/drops/<int:drop_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def delete_drop(user_id, user_role, drop_id):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond(
            {"message": "Drop already deleted or does not exist"}, 200
        )

    PlannerComponentReceipt.query.filter_by(drop_id=drop_id).delete()
    PlannerBundleDispatch.query.filter_by(drop_id=drop_id).delete()
    db.session.delete(drop)
    db.session.flush()
    _renumber_drops()
    invalidate_planner_cache()

    return APIResponse.respond({"message": "Drop deleted"}, 200)


@planner_bp.route("/drops/<int:drop_id>", methods=["PATCH"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_drop(user_id, user_role, drop_id):
    """Update a drop's expected_date and/or vendor_dispatch_date. Renumbers after date change."""
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)

    data = request.json
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond(
            {"message": "Drop already deleted or does not exist", "drop": None}, 200
        )

    if "expected_date" in data:
        drop.expected_date = data["expected_date"]
    if "vendor_dispatch_date" in data:
        drop.vendor_dispatch_date = data["vendor_dispatch_date"]

    # Validate dates
    v_date = drop.vendor_dispatch_date
    e_date = drop.expected_date
    if v_date and e_date and str(e_date) < str(v_date):
        return APIResponse.respond(
            {"error": "Expected Receive Date cannot be before Vendor Dispatch Date."},
            400,
        )

    # Check for merges if expected_date matches another drop
    if drop.expected_date:
        matching_drop = PlannerDrop.query.filter(
            PlannerDrop.id != drop.id,
            PlannerDrop.expected_date == drop.expected_date,
        ).first()

        if matching_drop:
            # Merge current drop into matching_drop
            for r in PlannerComponentReceipt.query.filter_by(drop_id=drop.id).all():
                existing = PlannerComponentReceipt.query.filter_by(
                    component_id=r.component_id, drop_id=matching_drop.id
                ).first()
                if existing:
                    existing.quantity = r.quantity
                    db.session.delete(r)
                else:
                    r.drop_id = matching_drop.id

            for d in PlannerBundleDispatch.query.filter_by(drop_id=drop.id).all():
                existing = PlannerBundleDispatch.query.filter_by(
                    bundle_sku_id=d.bundle_sku_id, drop_id=matching_drop.id
                ).first()
                if existing:
                    existing.dispatch_qty = d.dispatch_qty
                    db.session.delete(d)
                else:
                    d.drop_id = matching_drop.id

            db.session.delete(drop)
            db.session.flush()
            _renumber_drops()
            invalidate_planner_cache()
            return APIResponse.respond(_serialize_drop(matching_drop), 200)

    db.session.flush()
    _renumber_drops()
    invalidate_planner_cache()

    return APIResponse.respond(_serialize_drop(drop), 200)


# ======================== SKUs ========================


@planner_bp.route("/skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_skus(user_id, user_role):
    try:
        cached = cache.get("planner_saved_skus") if cache else None
        if cached:
            return APIResponse.respond(cached, 200)
    except Exception:
        pass

    products, meta_map = _get_hero_targets_data()
    sku_data = [
        {
            "id": p.id,
            "product_id": p.id,
            "sku": p.sku,
            "name": p.name,
            "is_bundle": bool(p.is_bundle),
            "priority": meta_map.get((p.sku or "").strip(), {}).get(
                "priority", "NORMAL"
            ),
            "target_inventory_qty": meta_map.get((p.sku or "").strip(), {}).get(
                "target_inventory_qty", 0.0
            ),
            "ready_dates": meta_map.get((p.sku or "").strip(), {}).get(
                "ready_dates", []
            ),
            "channel_targets": meta_map.get((p.sku or "").strip(), {}).get(
                "channel_targets", []
            ),
        }
        for p in products
    ]
    try:
        if cache:
            cache.set("planner_saved_skus", sku_data, timeout=180)
    except Exception:
        pass
    return APIResponse.respond(sku_data, 200)


@planner_bp.route("/skus/details", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_sku_details(user_id, user_role):
    """
    Lightning-fast endpoint returning BOM components and stock
    ONLY for the hero target SKUs, avoiding full catalog scans.
    """
    try:
        force = (
            request.args.get("sync", "false").lower() == "true"
            or request.args.get("force", "false").lower() == "true"
        )
        if not force:
            cached = cache.get("planner_skus_details") if cache else None
            if cached:
                return APIResponse.respond(cached, 200)
    except Exception:
        pass

    products = _get_hero_target_skus()
    if not products:
        return APIResponse.respond([], 200)

    product_ids = [p.id for p in products]

    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial
    from core.models.Project.Ticket import Ticket
    from core.models.Project.Ticket_sku import TicketSku
    from core.models.procurement.godown_inventory import GodownInventory
    from core.apis.dashboard.inventory import get_direct_components, safe_image_url
    from sqlalchemy import func

    # 1. Fetch in-assembly process qty from open Assembling tickets (requested_qty - completion_qty)
    open_assembling_skus = (
        db.session.query(
            TicketSku.sku_id,
            func.sum(TicketSku.qty).label("requested_qty"),
            func.sum(func.coalesce(TicketSku.completion_qty, 0)).label(
                "completion_qty"
            ),
        )
        .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
        .filter(Ticket.ticket_type.ilike("%assembling%"))
        .filter(
            Ticket.status.notin_(
                ["Completed", "Cancelled", "completed", "cancelled", "Closed", "closed"]
            )
        )
        .group_by(TicketSku.sku_id)
        .all()
    )
    in_assembly_by_product_id = {
        r.sku_id: max(0, int((r.requested_qty or 0) - (r.completion_qty or 0)))
        for r in open_assembling_skus
    }

    # 2. Fetch godown inventory for "Assembly Unit Ahmedabad"
    godown_assembly_query = (
        db.session.query(
            GodownInventory.product_id,
            func.sum(GodownInventory.qty).label("godown_qty"),
        )
        .filter(GodownInventory.location.ilike("%Assembly Unit%Ahmedabad%"))
        .group_by(GodownInventory.product_id)
        .all()
    )
    godown_assembly_by_product_id = {
        r.product_id: float(r.godown_qty or 0) for r in godown_assembly_query
    }

    product_by_id = {p.id: p for p in products}

    new_bom_map = {}
    for bm in BOMMaterial.query.filter(BOMMaterial.parent_id.in_(product_ids)).all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.filter(ProductBOM.parent_id.in_(product_ids)).all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.filter(
        ProductBombing.product_id.in_(product_ids)
    ).all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    component_ids = set()
    old_bom_skus = set()
    for p_id in product_ids:
        for bm in new_bom_map.get(p_id, []):
            component_ids.add(bm.component_id)
        for pbom in product_bom_map.get(p_id, []):
            component_ids.add(pbom.component_id)
        for pb in old_bom_map.get(p_id, []):
            old_bom_skus.add(pb.sku)

    # Batch query Level 2 components for multi-level In-House BOMs
    l1_comp_ids = list(component_ids)
    if l1_comp_ids:
        for bm in BOMMaterial.query.filter(
            BOMMaterial.parent_id.in_(l1_comp_ids)
        ).all():
            new_bom_map.setdefault(bm.parent_id, []).append(bm)
            component_ids.add(bm.component_id)
        for pbom in ProductBOM.query.filter(
            ProductBOM.parent_id.in_(l1_comp_ids)
        ).all():
            product_bom_map.setdefault(pbom.parent_id, []).append(pbom)
            component_ids.add(pbom.component_id)

    if component_ids or old_bom_skus:
        filters = []
        if component_ids:
            filters.append(Product.id.in_(list(component_ids)))
        if old_bom_skus:
            filters.append(Product.sku.in_(list(old_bom_skus)))
        comp_products = Product.query.filter(db.or_(*filters)).all()
        for cp in comp_products:
            product_by_id[cp.id] = cp

    product_by_sku = {p.sku: p for p in product_by_id.values()}

    # ── Allocation + Committed aggregates ─────────────────────────────────
    # Allocated / Unallocated are tracked per hero SKU only: the allocation
    # bucket is never exploded into components (see
    # hero_planner._get_targeted_component_skus).  Allocation is a VIRTUAL
    # reservation against a target, so the component view derives its own
    # figures by exploding these through the BOM on the client.
    #
    # Committed is resolved per SKU directly — for hero SKUs and components
    # alike — because POs / PRs / tickets are raised against whichever SKU is
    # actually procured or produced.  The procurement-type split mirrors
    # hero_planner.get_hero_planning exactly: in-house uses net ticket pending,
    # procured uses open PO + unreleased PR.  Planned pipeline is deliberately
    # excluded.
    from core.models.planner.hero_sku_targets import (
        HeroAllocationBucket,
        HeroSKUAllocationLog,
        HeroMonthlySnapshot,
    )
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr import MR
    from core.models.procurement.pr import PR
    from core.models.product.product import (
        ProductProcurementType,
        ProcurementType,
        TypeEnum,
    )
    from core.apis.planner.hero_planner import (
        _fetch_positive_godown_stock_by_product_ids,
        GODOWN_STOCK_LOCATIONS,
    )
    import datetime as _dt

    current_month_str = _dt.datetime.now().strftime("%Y-%m")

    all_product_ids = list(product_by_id.keys())
    all_skus = list(product_by_sku.keys())
    pid_to_sku = {pid: prod.sku for pid, prod in product_by_id.items()}

    # Positive godown stock across Gujarat, Manufacturing Unit Ahmedabad, and Assembly Unit Ahmedabad
    godown_totals, godown_breakdown_by_pid = (
        _fetch_positive_godown_stock_by_product_ids(all_product_ids)
    )

    # Month-end snapshot baseline for current month
    snapshot_rows = (
        db.session.query(HeroMonthlySnapshot)
        .filter(HeroMonthlySnapshot.month == current_month_str)
        .all()
    )
    snapshot_map = {r.sku: float(r.captured_stock or 0) for r in snapshot_rows}

    def _own_stock_for(prod):
        if not prod:
            return 0.0
        if prod.sku in snapshot_map:
            return float(snapshot_map[prod.sku] or 0.0)
        if prod.type == TypeEnum.finished_goods:
            return float(prod.available_stock or 0.0)
        return float(godown_totals.get(prod.id, 0.0))

    # Unallocated = live bucket balance (month-end stock snapshot + inwards,
    # less what is already reserved).  One row per SKU.
    unallocated_by_sku = {}
    if all_skus:
        for r in db.session.query(
            HeroAllocationBucket.sku, HeroAllocationBucket.unallocated_qty
        ).filter(HeroAllocationBucket.sku.in_(all_skus)):
            unallocated_by_sku[r.sku] = float(r.unallocated_qty or 0)

    # Allocated = current + future months only.  Past months are settled, and
    # allocations are never filtered by revision (a revision bump is a planning
    # change, not a release of the reservation).
    allocated_by_sku = {}
    allocated_by_sku_month = {}
    if all_skus:
        for r in (
            db.session.query(
                HeroSKUAllocationLog.sku,
                HeroSKUAllocationLog.month,
                func.sum(HeroSKUAllocationLog.allocated_qty).label("qty"),
            )
            .filter(HeroSKUAllocationLog.sku.in_(all_skus))
            .filter(HeroSKUAllocationLog.month >= current_month_str)
            .group_by(HeroSKUAllocationLog.sku, HeroSKUAllocationLog.month)
        ):
            qty = float(r.qty or 0)
            allocated_by_sku[r.sku] = allocated_by_sku.get(r.sku, 0.0) + qty
            allocated_by_sku_month.setdefault(r.sku, {})[r.month] = qty

    # Procurement type per SKU — in-house wins when a SKU carries both.
    sku_is_inhouse = {}
    if all_product_ids:
        for pid, pname in (
            db.session.query(ProductProcurementType.product_id, ProcurementType.name)
            .join(
                ProcurementType,
                ProductProcurementType.procurement_type_id == ProcurementType.id,
            )
            .filter(ProductProcurementType.product_id.in_(all_product_ids))
        ):
            psku = pid_to_sku.get(pid)
            if not psku:
                continue
            if (pname or "").lower() == "in-house":
                sku_is_inhouse[psku] = True
            else:
                sku_is_inhouse.setdefault(psku, False)

    # Procured: open PO balance (keyed by item_name, which holds the SKU).
    open_po_by_sku = {}
    if all_skus:
        for r in (
            db.session.query(
                OpenPurchaseOrder.item_name,
                func.sum(OpenPurchaseOrder.balance_quantity).label("qty"),
            )
            .filter(OpenPurchaseOrder.item_name.in_(all_skus))
            .filter(OpenPurchaseOrder.is_open == True)
            .group_by(OpenPurchaseOrder.item_name)
        ):
            open_po_by_sku[r.item_name] = float(r.qty or 0)

    # Procured: unreleased PR qty (no MR yet, or MR not yet on a PO drive).
    pr_pending_by_sku = {}
    if all_product_ids:
        for r in (
            db.session.query(
                SkuPRBifurcation.skuid,
                func.sum(SkuPRBifurcation.qty).label("qty"),
            )
            .outerjoin(MR, SkuPRBifurcation.mrid == MR.id)
            .join(PR, SkuPRBifurcation.prid == PR.id)
            .filter(SkuPRBifurcation.skuid.in_(all_product_ids))
            .filter((SkuPRBifurcation.mrid == None) | (MR.po_drive_id == None))
            .filter(PR.is_new == True)
            .group_by(SkuPRBifurcation.skuid)
        ):
            psku = pid_to_sku.get(r.skuid)
            if psku:
                pr_pending_by_sku[psku] = float(r.qty or 0)

    # In-house: net pending on open production tickets.  Completion qty is
    # already reflected in live stock, so only (requested - completed) is still
    # in flight.
    ticket_pending_by_sku = {}
    if all_product_ids:
        for r in (
            db.session.query(
                TicketSku.sku_id,
                func.sum(TicketSku.qty).label("requested_qty"),
                func.sum(func.coalesce(TicketSku.completion_qty, 0)).label(
                    "completion_qty"
                ),
            )
            .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
            .filter(Ticket.ticket_type == "Inventory")
            .filter(Ticket.assigned_department == "Production")
            .filter(Ticket.status.notin_(["Completed", "Cancelled"]))
            .filter(TicketSku.sku_id.in_(all_product_ids))
            .group_by(TicketSku.sku_id)
        ):
            psku = pid_to_sku.get(r.sku_id)
            if psku:
                ticket_pending_by_sku[psku] = max(
                    0.0, float(r.requested_qty or 0) - float(r.completion_qty or 0)
                )

    def _committed_for(sku_name):
        """Pipeline already committed for a SKU, scoped by procurement type."""
        if sku_is_inhouse.get(sku_name):
            return ticket_pending_by_sku.get(sku_name, 0.0)
        return open_po_by_sku.get(sku_name, 0.0) + pr_pending_by_sku.get(sku_name, 0.0)

    result = []
    for p in products:
        p_is_inhouse = bool(sku_is_inhouse.get(p.sku))
        p_is_bundle = bool(p.is_bundle)
        p_is_procured = (not p_is_bundle) and (not p_is_inhouse)

        if p_is_bundle:
            direct = get_direct_components(
                p.id,
                product_by_id,
                product_by_sku,
                new_bom_map,
                product_bom_map,
                old_bom_map,
            )

            bundle_in_assembly = in_assembly_by_product_id.get(p.id, 0)
            bom_components = []
            calc_qty = 99999999
            for comp in direct:
                cp = product_by_id.get(comp["component_id"])
                if cp:
                    raw_avail = float(cp.available_stock or 0)
                    avail = max(0.0, raw_avail)
                    req = comp["qty_per_unit"]
                    sys_qty = godown_breakdown_by_pid.get(cp.id, {}).get(
                        "assembly", 0.0
                    )
                    bom_components.append(
                        {
                            "component_sku": cp.sku,
                            "component_name": cp.name,
                            "required_qty": req,
                            "available_qty": raw_avail,
                            "in_assembly_actual_qty": req * bundle_in_assembly,
                            "in_assembly_system_qty": sys_qty,
                            "is_bundle_component": True,
                            "committed_qty": _committed_for(cp.sku),
                            "is_inhouse": bool(sku_is_inhouse.get(cp.sku)),
                            "image_url": safe_image_url(cp.image_url),
                            "own_stock": _own_stock_for(cp),
                            "godown_stock": float(godown_totals.get(cp.id, 0.0)),
                            "godown_breakdown": godown_breakdown_by_pid.get(cp.id, {}),
                            "level": 1,
                            "parent_sku": p.sku,
                            "is_leaf": True,
                            "uom": cp.unit_of_measure or "Nos",
                        }
                    )
                    if req > 0:
                        limiting = int(avail // req)
                        if limiting < calc_qty:
                            calc_qty = limiting

            if calc_qty == 99999999:
                calc_qty = 0
            else:
                calc_qty = max(0, calc_qty)

            result.append(
                {
                    "id": p.id,
                    "sku": p.sku,
                    "name": p.name,
                    "image_url": safe_image_url(p.image_url),
                    "available_qty": p.available_stock or 0,
                    "in_assembly_qty": bundle_in_assembly,
                    "committed_qty": float(bundle_in_assembly),
                    "calculated_available_qty": calc_qty,
                    "allocated_qty": allocated_by_sku.get(p.sku, 0.0),
                    "allocated_by_month": allocated_by_sku_month.get(p.sku, {}),
                    "unallocated_qty": unallocated_by_sku.get(p.sku, 0.0),
                    "bom_components": bom_components,
                    "is_bundle": True,
                    "is_inhouse": p_is_inhouse,
                    "is_procured": False,
                }
            )
            continue

        if p_is_inhouse:
            raw_comps = new_bom_map.get(p.id) or product_bom_map.get(p.id) or []
            bom_components = []

            for c in raw_comps:
                cid = getattr(c, "component_id", None)
                creq = getattr(c, "qty_per_unit", None) or 0
                cp = product_by_id.get(cid)
                if not cp:
                    continue
                sub_raw = new_bom_map.get(cp.id) or product_bom_map.get(cp.id) or []
                is_sub_leaf = len(sub_raw) == 0

                bom_components.append(
                    {
                        "component_sku": cp.sku,
                        "component_name": cp.name,
                        "required_qty": creq,
                        "available_qty": cp.available_stock or 0,
                        "in_assembly_actual_qty": 0,
                        "in_assembly_system_qty": 0,
                        "is_bundle_component": False,
                        "committed_qty": _committed_for(cp.sku),
                        "is_inhouse": bool(sku_is_inhouse.get(cp.sku)),
                        "image_url": safe_image_url(cp.image_url),
                        "own_stock": _own_stock_for(cp),
                        "godown_stock": float(godown_totals.get(cp.id, 0.0)),
                        "godown_breakdown": godown_breakdown_by_pid.get(cp.id, {}),
                        "level": 1,
                        "parent_sku": p.sku,
                        "is_leaf": is_sub_leaf,
                        "type": (
                            getattr(cp.type, "value", str(cp.type))
                            if hasattr(cp, "type")
                            else None
                        ),
                        "uom": cp.unit_of_measure or "Nos",
                    }
                )

                if not is_sub_leaf:
                    for sc in sub_raw:
                        scid = getattr(sc, "component_id", None)
                        screq = getattr(sc, "qty_per_unit", None) or 0
                        scp = product_by_id.get(scid)
                        if not scp:
                            continue
                        bom_components.append(
                            {
                                "component_sku": scp.sku,
                                "component_name": scp.name,
                                "required_qty": screq,
                                "available_qty": scp.available_stock or 0,
                                "in_assembly_actual_qty": 0,
                                "in_assembly_system_qty": 0,
                                "is_bundle_component": False,
                                "committed_qty": _committed_for(scp.sku),
                                "is_inhouse": bool(sku_is_inhouse.get(scp.sku)),
                                "image_url": safe_image_url(scp.image_url),
                                "own_stock": _own_stock_for(scp),
                                "godown_stock": float(godown_totals.get(scp.id, 0.0)),
                                "godown_breakdown": godown_breakdown_by_pid.get(
                                    scp.id, {}
                                ),
                                "level": 2,
                                "parent_sku": cp.sku,
                                "is_leaf": True,
                                "type": (
                                    getattr(scp.type, "value", str(scp.type))
                                    if hasattr(scp, "type")
                                    else None
                                ),
                                "uom": scp.unit_of_measure or "Nos",
                            }
                        )

            if not bom_components:
                bom_components = [
                    {
                        "component_sku": p.sku,
                        "component_name": p.name,
                        "required_qty": 1,
                        "available_qty": p.available_stock or 0,
                        "in_assembly_actual_qty": 0,
                        "in_assembly_system_qty": 0,
                        "is_bundle_component": False,
                        "committed_qty": _committed_for(p.sku),
                        "is_inhouse": True,
                        "image_url": safe_image_url(p.image_url),
                        "own_stock": _own_stock_for(p),
                        "godown_stock": float(godown_totals.get(p.id, 0.0)),
                        "godown_breakdown": godown_breakdown_by_pid.get(p.id, {}),
                        "level": 1,
                        "parent_sku": p.sku,
                        "is_leaf": True,
                        "type": (
                            getattr(p.type, "value", str(p.type))
                            if hasattr(p, "type")
                            else None
                        ),
                        "uom": p.unit_of_measure or "Nos",
                    }
                ]

            result.append(
                {
                    "id": p.id,
                    "sku": p.sku,
                    "name": p.name,
                    "image_url": safe_image_url(p.image_url),
                    "available_qty": p.available_stock or 0,
                    "in_assembly_qty": ticket_pending_by_sku.get(p.sku, 0.0),
                    "committed_qty": float(ticket_pending_by_sku.get(p.sku, 0.0)),
                    "calculated_available_qty": max(0.0, float(p.available_stock or 0)),
                    "allocated_qty": allocated_by_sku.get(p.sku, 0.0),
                    "allocated_by_month": allocated_by_sku_month.get(p.sku, {}),
                    "unallocated_qty": unallocated_by_sku.get(p.sku, 0.0),
                    "bom_components": bom_components,
                    "is_bundle": False,
                    "is_inhouse": True,
                    "is_procured": False,
                }
            )
            continue

        # Procured non-bundle
        result.append(
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "image_url": safe_image_url(p.image_url),
                "available_qty": p.available_stock or 0,
                "in_assembly_qty": 0,
                "committed_qty": float(
                    open_po_by_sku.get(p.sku, 0.0) + pr_pending_by_sku.get(p.sku, 0.0)
                ),
                "calculated_available_qty": max(0.0, float(p.available_stock or 0)),
                "allocated_qty": allocated_by_sku.get(p.sku, 0.0),
                "allocated_by_month": allocated_by_sku_month.get(p.sku, {}),
                "unallocated_qty": unallocated_by_sku.get(p.sku, 0.0),
                "bom_components": [
                    {
                        "component_sku": p.sku,
                        "component_name": p.name,
                        "required_qty": 1,
                        "available_qty": p.available_stock or 0,
                        "in_assembly_actual_qty": 0,
                        "in_assembly_system_qty": 0,
                        "is_bundle_component": False,
                        "committed_qty": _committed_for(p.sku),
                        "is_inhouse": False,
                        "image_url": safe_image_url(p.image_url),
                        "own_stock": _own_stock_for(p),
                        "godown_stock": float(godown_totals.get(p.id, 0.0)),
                        "godown_breakdown": godown_breakdown_by_pid.get(p.id, {}),
                        "level": 1,
                        "parent_sku": p.sku,
                        "is_leaf": True,
                        "type": (
                            getattr(p.type, "value", str(p.type))
                            if hasattr(p, "type")
                            else None
                        ),
                        "uom": p.unit_of_measure or "Nos",
                    }
                ],
                "is_bundle": False,
                "is_inhouse": False,
                "is_procured": True,
            }
        )

    try:
        if cache:
            cache.set("planner_skus_details", result, timeout=180)
    except Exception:
        pass
    return APIResponse.respond(result, 200)


@planner_bp.route("/skus", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def add_planner_sku(user_id, user_role):
    return APIResponse.respond(
        {"message": "SKUs are managed dynamically from Hero SKU Targets planner."}, 400
    )


@planner_bp.route("/skus/<int:sku_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def remove_planner_sku(user_id, user_role, sku_id):
    return APIResponse.respond(
        {"message": "SKUs are managed dynamically from Hero SKU Targets planner."}, 400
    )


# ======================== DATA ========================


@planner_bp.route("/data", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_data(user_id, user_role):
    # Ensure planner is synced (efficient no-op if already synced in drops endpoint)
    ensure_planner_synced(force=False)

    receipts = (
        db.session.query(
            PlannerComponentReceipt.id,
            PlannerComponentReceipt.drop_id,
            PlannerComponentReceipt.quantity,
            PlannerComponentReceipt.original_quantity,
            PlannerComponentReceipt.qc_passed_qty,
            PlannerComponentReceipt.status,
            PlannerComponentReceipt.vendor_dispatch_date,
            PlannerComponentReceipt.po_number,
            PlannerComponentReceipt.awb,
            PlannerComponentReceipt.is_received,
            Product.sku.label("component_sku"),
        )
        .join(Product, Product.id == PlannerComponentReceipt.component_id)
        .all()
    )

    dispatches = PlannerBundleDispatch.query.all()

    return APIResponse.respond(
        {
            "receipts": [
                {
                    "id": r.id,
                    "component_sku": r.component_sku,
                    "drop_id": r.drop_id,
                    "quantity": r.quantity,
                    "original_quantity": (
                        r.original_quantity
                        if r.original_quantity is not None
                        else r.quantity
                    ),
                    "qc_passed_qty": r.qc_passed_qty or 0,
                    "status": (
                        r.status.value
                        if hasattr(r.status, "value")
                        else str(r.status or "PROMISED")
                    ),
                    "vendor_dispatch_date": (
                        r.vendor_dispatch_date.isoformat()
                        if r.vendor_dispatch_date
                        else None
                    ),
                    "po_number": r.po_number,
                    "awb": r.awb,
                    "is_received": bool(r.is_received),
                }
                for r in receipts
            ],
            "dispatches": [
                {
                    "bundle_sku_id": d.bundle_sku_id,
                    "drop_id": d.drop_id,
                    "dispatch_qty": d.dispatch_qty,
                }
                for d in dispatches
            ],
        },
        200,
    )


@planner_bp.route("/update", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_planner_data(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json or {}

    target_drop_id = data.get("drop_id")
    drop = PlannerDrop.query.get(target_drop_id) if target_drop_id else None
    if not drop:
        return APIResponse.respond(
            {"status": "success", "message": "Drop no longer exists"}, 200
        )

    if data.get("type") == "receipt":
        qty = int(data.get("quantity", 0))
        component = Product.query.filter_by(sku=data["component_sku"]).first()
        if not component:
            return APIResponse.respond(
                {"error": f"Component '{data['component_sku']}' not found"}, 404
            )
        receipt = PlannerComponentReceipt.query.filter_by(
            component_id=component.id, drop_id=target_drop_id
        ).first()
        if qty <= 0:
            if receipt:
                db.session.delete(receipt)
        else:
            if not receipt:
                receipt = PlannerComponentReceipt(
                    component_id=component.id, drop_id=target_drop_id
                )
                db.session.add(receipt)
            receipt.quantity = qty

    elif data.get("type") == "dispatch":
        qty = int(data.get("quantity", 0))
        dispatch = PlannerBundleDispatch.query.filter_by(
            bundle_sku_id=data["bundle_sku_id"], drop_id=target_drop_id
        ).first()
        if qty <= 0:
            if dispatch:
                db.session.delete(dispatch)
        else:
            if not dispatch:
                dispatch = PlannerBundleDispatch(
                    bundle_sku_id=data["bundle_sku_id"], drop_id=target_drop_id
                )
                db.session.add(dispatch)
            dispatch.dispatch_qty = qty

    db.session.commit()
    invalidate_planner_cache()
    return APIResponse.respond({"status": "success"}, 200)


@planner_bp.route("/bulk-save", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def bulk_save_planner_data(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json or {}
    receipts_data = data.get("receipts", [])
    dispatches_data = data.get("dispatches", [])

    # Optimize receipts updates with batch prefetching and safe drop filtering
    if receipts_data:
        raw_drop_ids = list(
            {r.get("drop_id") for r in receipts_data if r.get("drop_id")}
        )
        valid_drops = (
            {
                d.id
                for d in PlannerDrop.query.filter(
                    PlannerDrop.id.in_(raw_drop_ids)
                ).all()
            }
            if raw_drop_ids
            else set()
        )
        receipts_data = [r for r in receipts_data if r.get("drop_id") in valid_drops]
        drop_ids = list(valid_drops)

        comp_skus = list(
            {r.get("component_sku") for r in receipts_data if r.get("component_sku")}
        )
        products_map = (
            {p.sku: p for p in Product.query.filter(Product.sku.in_(comp_skus)).all()}
            if comp_skus
            else {}
        )

        comp_ids = [p.id for p in products_map.values()]
        existing_receipts = (
            {
                (rec.component_id, rec.drop_id): rec
                for rec in PlannerComponentReceipt.query.filter(
                    PlannerComponentReceipt.component_id.in_(comp_ids),
                    PlannerComponentReceipt.drop_id.in_(drop_ids),
                ).all()
            }
            if comp_ids and drop_ids
            else {}
        )

        for r in receipts_data:
            comp_sku = r.get("component_sku")
            drop_id = r.get("drop_id")
            qty = int(r.get("quantity", 0))
            if not comp_sku or not drop_id:
                continue
            component = products_map.get(comp_sku)
            if not component:
                continue
            receipt = existing_receipts.get((component.id, drop_id))
            if qty <= 0:
                if receipt:
                    db.session.delete(receipt)
                    existing_receipts.pop((component.id, drop_id), None)
            else:
                if not receipt:
                    receipt = PlannerComponentReceipt(
                        component_id=component.id, drop_id=drop_id
                    )
                    db.session.add(receipt)
                    existing_receipts[(component.id, drop_id)] = receipt
                receipt.quantity = qty

    # Optimize dispatches updates with batch prefetching and safe drop filtering
    if dispatches_data:
        raw_disp_drop_ids = list(
            {d.get("drop_id") for d in dispatches_data if d.get("drop_id")}
        )
        valid_disp_drops = (
            {
                d.id
                for d in PlannerDrop.query.filter(
                    PlannerDrop.id.in_(raw_disp_drop_ids)
                ).all()
            }
            if raw_disp_drop_ids
            else set()
        )
        dispatches_data = [
            d for d in dispatches_data if d.get("drop_id") in valid_disp_drops
        ]
        disp_drop_ids = list(valid_disp_drops)

        bundle_ids = list(
            {d.get("bundle_sku_id") for d in dispatches_data if d.get("bundle_sku_id")}
        )
        existing_dispatches = (
            {
                (disp.bundle_sku_id, disp.drop_id): disp
                for disp in PlannerBundleDispatch.query.filter(
                    PlannerBundleDispatch.bundle_sku_id.in_(bundle_ids),
                    PlannerBundleDispatch.drop_id.in_(disp_drop_ids),
                ).all()
            }
            if bundle_ids and disp_drop_ids
            else {}
        )

        for d in dispatches_data:
            bundle_id = d.get("bundle_sku_id")
            drop_id = d.get("drop_id")
            qty = int(d.get("quantity", 0))
            if not bundle_id or not drop_id:
                continue
            dispatch = existing_dispatches.get((bundle_id, drop_id))
            if qty <= 0:
                if dispatch:
                    db.session.delete(dispatch)
                    existing_dispatches.pop((bundle_id, drop_id), None)
            else:
                if not dispatch:
                    dispatch = PlannerBundleDispatch(
                        bundle_sku_id=bundle_id, drop_id=drop_id
                    )
                    db.session.add(dispatch)
                    existing_dispatches[(bundle_id, drop_id)] = dispatch
                dispatch.dispatch_qty = qty

    db.session.commit()
    invalidate_planner_cache()
    return APIResponse.respond({"status": "success"}, 200)


@planner_bp.route("/sync", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def force_planner_sync(user_id, user_role):
    ensure_planner_synced(force=True)
    invalidate_planner_cache()
    return APIResponse.respond(
        {"status": "success", "message": "Planner synced successfully"}, 200
    )


@planner_bp.route("/inventory-readiness", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_inventory_readiness(user_id, user_role):
    """
    On-demand multi-tier inventory readiness analysis for a selected target month.
    Chronologically satisfies prior months (e.g. current month onwards before target month)
    from available stock and committed pipeline first, then calculates residual readiness
    across Raw Materials, In-House, Procured, and Bundles.
    """
    from datetime import datetime, timezone
    from core.models.product.product import (
        Product,
        ProductProcurementType,
        ProcurementType,
    )
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial
    from core.models.Project.Ticket import Ticket
    from core.models.Project.Ticket_sku import TicketSku
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr import MR
    from core.models.procurement.pr import PR
    from core.apis.dashboard.inventory import safe_image_url
    from sqlalchemy import func

    current_month_str = datetime.now(timezone.utc).strftime("%Y-%m")
    products, meta_by_sku = _get_hero_targets_data()

    if not products:
        return APIResponse.respond(
            {
                "selected_month": current_month_str,
                "available_months": [current_month_str],
                "prior_months": [],
                "overall_readiness_pct": 100.0,
                "tiers": {
                    "raw_materials": {
                        "target_qty": 0,
                        "prior_consumed_qty": 0,
                        "residual_avail_qty": 0,
                        "residual_committed_qty": 0,
                        "fulfilled_qty": 0,
                        "shortage_qty": 0,
                        "readiness_pct": 100.0,
                        "status": "READY",
                        "items_count": 0,
                        "critical_count": 0,
                        "items": [],
                    },
                    "in_house": {
                        "target_qty": 0,
                        "prior_consumed_qty": 0,
                        "residual_avail_qty": 0,
                        "residual_committed_qty": 0,
                        "fulfilled_qty": 0,
                        "shortage_qty": 0,
                        "readiness_pct": 100.0,
                        "status": "READY",
                        "items_count": 0,
                        "critical_count": 0,
                        "items": [],
                    },
                    "procured": {
                        "target_qty": 0,
                        "prior_consumed_qty": 0,
                        "residual_avail_qty": 0,
                        "residual_committed_qty": 0,
                        "fulfilled_qty": 0,
                        "shortage_qty": 0,
                        "readiness_pct": 100.0,
                        "status": "READY",
                        "items_count": 0,
                        "critical_count": 0,
                        "items": [],
                    },
                    "bundles": {
                        "target_qty": 0,
                        "prior_consumed_qty": 0,
                        "residual_avail_qty": 0,
                        "residual_committed_qty": 0,
                        "fulfilled_qty": 0,
                        "shortage_qty": 0,
                        "readiness_pct": 100.0,
                        "status": "READY",
                        "items_count": 0,
                        "critical_count": 0,
                        "items": [],
                    },
                },
            },
            200,
        )

    distinct_months = sorted(
        list(
            {
                ct["month"]
                for m in meta_by_sku.values()
                for ct in m.get("channel_targets", [])
                if ct.get("month") and ct["month"] >= current_month_str
            }
        )
    )
    if not distinct_months:
        distinct_months = [current_month_str]

    requested_month = (request.args.get("month") or "").strip()
    target_month = (
        requested_month if requested_month in distinct_months else distinct_months[0]
    )

    months_in_scope = [m for m in distinct_months if m <= target_month]
    prior_months = [m for m in months_in_scope if m < target_month]

    product_ids = [p.id for p in products]
    product_by_id = {p.id: p for p in products}

    # Fetch BOM mappings
    new_bom_map = {}
    for bm in BOMMaterial.query.filter(BOMMaterial.parent_id.in_(product_ids)).all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.filter(ProductBOM.parent_id.in_(product_ids)).all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.filter(
        ProductBombing.product_id.in_(product_ids)
    ).all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    component_ids = set()
    old_bom_skus = set()
    for p_id in product_ids:
        for bm in new_bom_map.get(p_id, []):
            component_ids.add(bm.component_id)
        for pbom in product_bom_map.get(p_id, []):
            component_ids.add(pbom.component_id)
        for pb in old_bom_map.get(p_id, []):
            old_bom_skus.add(pb.sku)

    # Level 2 subassemblies
    l1_comp_ids = list(component_ids)
    if l1_comp_ids:
        for bm in BOMMaterial.query.filter(
            BOMMaterial.parent_id.in_(l1_comp_ids)
        ).all():
            new_bom_map.setdefault(bm.parent_id, []).append(bm)
            component_ids.add(bm.component_id)
        for pbom in ProductBOM.query.filter(
            ProductBOM.parent_id.in_(l1_comp_ids)
        ).all():
            product_bom_map.setdefault(pbom.parent_id, []).append(pbom)
            component_ids.add(pbom.component_id)

    if component_ids or old_bom_skus:
        filters = []
        if component_ids:
            filters.append(Product.id.in_(list(component_ids)))
        if old_bom_skus:
            filters.append(Product.sku.in_(list(old_bom_skus)))
        for cp in Product.query.filter(db.or_(*filters)).all():
            product_by_id[cp.id] = cp

    product_by_sku = {p.sku: p for p in product_by_id.values()}
    all_product_ids = list(product_by_id.keys())
    all_skus = list(product_by_sku.keys())
    pid_to_sku = {p.id: p.sku for p in product_by_id.values()}

    # Procurement types
    sku_is_inhouse = {}
    if all_product_ids:
        for pid, pname in (
            db.session.query(ProductProcurementType.product_id, ProcurementType.name)
            .join(
                ProcurementType,
                ProductProcurementType.procurement_type_id == ProcurementType.id,
            )
            .filter(ProductProcurementType.product_id.in_(all_product_ids))
        ):
            psku = pid_to_sku.get(pid)
            if psku:
                sku_is_inhouse[psku] = (pname or "").lower() == "in-house"

    # Committed pipelines
    open_po_by_sku = {}
    if all_skus:
        for r in (
            db.session.query(
                OpenPurchaseOrder.item_name,
                func.sum(OpenPurchaseOrder.balance_quantity).label("qty"),
            )
            .filter(
                OpenPurchaseOrder.item_name.in_(all_skus),
                OpenPurchaseOrder.is_open == True,
            )
            .group_by(OpenPurchaseOrder.item_name)
        ):
            open_po_by_sku[r.item_name] = float(r.qty or 0.0)

    pr_pending_by_sku = {}
    if all_product_ids:
        for r in (
            db.session.query(
                SkuPRBifurcation.skuid, func.sum(SkuPRBifurcation.qty).label("qty")
            )
            .outerjoin(MR, SkuPRBifurcation.mrid == MR.id)
            .join(PR, SkuPRBifurcation.prid == PR.id)
            .filter(SkuPRBifurcation.skuid.in_(all_product_ids))
            .filter((SkuPRBifurcation.mrid == None) | (MR.po_drive_id == None))
            .filter(PR.is_new == True)
            .group_by(SkuPRBifurcation.skuid)
        ):
            psku = pid_to_sku.get(r.skuid)
            if psku:
                pr_pending_by_sku[psku] = float(r.qty or 0.0)

    ticket_pending_by_sku = {}
    if all_product_ids:
        for r in (
            db.session.query(
                TicketSku.sku_id,
                func.sum(TicketSku.qty).label("requested_qty"),
                func.sum(func.coalesce(TicketSku.completion_qty, 0)).label(
                    "completion_qty"
                ),
            )
            .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
            .filter(
                Ticket.status.notin_(
                    [
                        "Completed",
                        "Cancelled",
                        "completed",
                        "cancelled",
                        "Closed",
                        "closed",
                    ]
                )
            )
            .filter(TicketSku.sku_id.in_(all_product_ids))
            .group_by(TicketSku.sku_id)
        ):
            psku = pid_to_sku.get(r.sku_id)
            if psku:
                ticket_pending_by_sku[psku] = max(
                    0.0, float(r.requested_qty or 0.0) - float(r.completion_qty or 0.0)
                )

    def _committed_for(sku_name):
        if sku_is_inhouse.get(sku_name):
            return ticket_pending_by_sku.get(sku_name, 0.0)
        return open_po_by_sku.get(sku_name, 0.0) + pr_pending_by_sku.get(sku_name, 0.0)

    # 1. Direct Target demand by SKU and Month
    direct_sku_demands = {}
    for p in products:
        direct_sku_demands[p.sku] = {}
        for ct in meta_by_sku.get(p.sku, {}).get("channel_targets", []):
            m = ct.get("month")
            if m in months_in_scope:
                direct_sku_demands[p.sku][m] = direct_sku_demands[p.sku].get(
                    m, 0.0
                ) + float(ct.get("inventory_qty", 0.0))

    # 2. Explode Raw Materials demand by Month
    rm_demands = {}
    rm_products = {}

    for p in products:
        p_is_bundle = bool(p.is_bundle)
        p_is_inhouse = bool(sku_is_inhouse.get(p.sku))

        raw_comps = []
        if p_is_bundle:
            from core.apis.dashboard.inventory import get_direct_components

            direct_c = get_direct_components(
                p.id,
                product_by_id,
                product_by_sku,
                new_bom_map,
                product_bom_map,
                old_bom_map,
            )
            for dc in direct_c:
                cp = product_by_id.get(dc["component_id"])
                if cp:
                    raw_comps.append((cp, float(dc["qty_per_unit"] or 1.0)))
        elif p_is_inhouse:
            l1_comps = new_bom_map.get(p.id) or product_bom_map.get(p.id) or []
            for c in l1_comps:
                cid = getattr(c, "component_id", None)
                creq = float(getattr(c, "qty_per_unit", None) or 1.0)
                cp = product_by_id.get(cid)
                if not cp:
                    continue
                sub_raw = new_bom_map.get(cp.id) or product_bom_map.get(cp.id) or []
                if not sub_raw:
                    raw_comps.append((cp, creq))
                else:
                    for sc in sub_raw:
                        scid = getattr(sc, "component_id", None)
                        screq = float(getattr(sc, "qty_per_unit", None) or 1.0)
                        scp = product_by_id.get(scid)
                        if scp:
                            raw_comps.append((scp, creq * screq))

        for cp, bom_req in raw_comps:
            rm_sku = cp.sku
            rm_products[rm_sku] = cp
            if rm_sku not in rm_demands:
                rm_demands[rm_sku] = {}
            for m in months_in_scope:
                p_m_target = direct_sku_demands.get(p.sku, {}).get(m, 0.0)
                if p_m_target > 0:
                    rm_demands[rm_sku][m] = rm_demands[rm_sku].get(m, 0.0) + (
                        p_m_target * bom_req
                    )

    # 3. Simulate Month-by-Month consumption
    def _evaluate_item(sku, product_obj, demand_map, category):
        target_qty = demand_map.get(target_month, 0.0)
        avail = max(0.0, float(getattr(product_obj, "available_stock", 0) or 0))
        committed = max(0.0, float(_committed_for(sku) or 0.0))

        prior_consumed = 0.0
        for pm in prior_months:
            d = demand_map.get(pm, 0.0)
            if d <= 0:
                continue
            take_avail = min(avail, d)
            avail -= take_avail
            rem = d - take_avail
            take_comm = min(committed, rem)
            committed -= take_comm
            prior_consumed += take_avail + take_comm

        res_avail = avail
        res_comm = committed
        res_total = res_avail + res_comm
        fulfilled = min(target_qty, res_total)
        shortage = max(0.0, target_qty - fulfilled)
        readiness_pct = (fulfilled / target_qty * 100.0) if target_qty > 0 else 100.0

        if readiness_pct >= 99.9:
            status = "READY"
        elif readiness_pct >= 50.0:
            status = "PARTIAL"
        else:
            status = "CRITICAL"

        return {
            "sku": sku,
            "name": getattr(product_obj, "name", sku) or sku,
            "image_url": safe_image_url(getattr(product_obj, "image_url", None)),
            "category": category,
            "uom": getattr(product_obj, "unit_of_measure", "Nos") or "Nos",
            "target_qty": round(target_qty, 2),
            "prior_consumed_qty": round(prior_consumed, 2),
            "residual_avail_qty": round(res_avail, 2),
            "residual_committed_qty": round(res_comm, 2),
            "fulfilled_qty": round(fulfilled, 2),
            "shortage_qty": round(shortage, 2),
            "readiness_pct": round(readiness_pct, 1),
            "status": status,
        }

    # 4. Group into 4 tiers
    tier_bundles = []
    tier_inhouse = []
    tier_procured = []
    tier_raw_materials = []

    for p in products:
        d_map = direct_sku_demands.get(p.sku, {})
        if not any(d_map.get(m, 0) > 0 for m in months_in_scope):
            continue

        p_is_bundle = bool(p.is_bundle)
        p_is_inhouse = bool(sku_is_inhouse.get(p.sku))

        if p_is_bundle:
            tier_bundles.append(_evaluate_item(p.sku, p, d_map, "bundles"))
        elif p_is_inhouse:
            tier_inhouse.append(_evaluate_item(p.sku, p, d_map, "in_house"))
        else:
            tier_procured.append(_evaluate_item(p.sku, p, d_map, "procured"))

    for rm_sku, cp in rm_products.items():
        d_map = rm_demands.get(rm_sku, {})
        if not any(d_map.get(m, 0) > 0 for m in months_in_scope):
            continue
        tier_raw_materials.append(_evaluate_item(rm_sku, cp, d_map, "raw_materials"))

    def _summarize_tier(items):
        target_qty = sum(i["target_qty"] for i in items)
        prior_consumed = sum(i["prior_consumed_qty"] for i in items)
        res_avail = sum(i["residual_avail_qty"] for i in items)
        res_comm = sum(i["residual_committed_qty"] for i in items)
        fulfilled = sum(i["fulfilled_qty"] for i in items)
        shortage = sum(i["shortage_qty"] for i in items)
        readiness_pct = (fulfilled / target_qty * 100.0) if target_qty > 0 else 100.0

        if readiness_pct >= 99.9:
            status = "READY"
        elif readiness_pct >= 50.0:
            status = "PARTIAL"
        else:
            status = "CRITICAL"

        sorted_items = sorted(
            items, key=lambda x: (x["shortage_qty"], -x["readiness_pct"]), reverse=True
        )

        return {
            "target_qty": round(target_qty, 2),
            "prior_consumed_qty": round(prior_consumed, 2),
            "residual_avail_qty": round(res_avail, 2),
            "residual_committed_qty": round(res_comm, 2),
            "fulfilled_qty": round(fulfilled, 2),
            "shortage_qty": round(shortage, 2),
            "readiness_pct": round(readiness_pct, 1),
            "status": status,
            "items_count": len(items),
            "critical_count": sum(1 for i in items if i["status"] == "CRITICAL"),
            "items": sorted_items,
        }

    sum_bundles = _summarize_tier(tier_bundles)
    sum_inhouse = _summarize_tier(tier_inhouse)
    sum_procured = _summarize_tier(tier_procured)
    sum_rm = _summarize_tier(tier_raw_materials)

    all_targets = (
        sum_bundles["target_qty"]
        + sum_inhouse["target_qty"]
        + sum_procured["target_qty"]
        + sum_rm["target_qty"]
    )
    all_fulfilled = (
        sum_bundles["fulfilled_qty"]
        + sum_inhouse["fulfilled_qty"]
        + sum_procured["fulfilled_qty"]
        + sum_rm["fulfilled_qty"]
    )
    overall_pct = (all_fulfilled / all_targets * 100.0) if all_targets > 0 else 100.0

    return APIResponse.respond(
        {
            "selected_month": target_month,
            "available_months": distinct_months,
            "prior_months": prior_months,
            "overall_readiness_pct": round(overall_pct, 1),
            "tiers": {
                "raw_materials": sum_rm,
                "in_house": sum_inhouse,
                "procured": sum_procured,
                "bundles": sum_bundles,
            },
        },
        200,
    )
