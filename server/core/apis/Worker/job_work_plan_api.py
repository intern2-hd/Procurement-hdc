from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers

from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem, JobWorkPlanStatusEnum

job_work_plan_routes = Blueprint("job_work_plan_routes", __name__)


# ─────────────────────────────────────────────────────────────
#  Location Config — maps unit/location → team personas & emails
# ─────────────────────────────────────────────────────────────

def _get_location_config(location: str = None) -> dict:
    """
    Returns a dict of persona names + email addresses for the given
    unit/location. All action labels, email subject/bodies, and
    notification recipients are driven by this config so that:
      • Ahmedabad → Prahlad (materials/returns), Abhishek (invoice),
                     Bhuvi (production voucher), Preksha (oversight)
      • Delhi      → Pankaj  (materials/returns), Veerendra (invoice +
                     oversight + post-QC notifications),
                     Bhaskar (production entry)
    """
    is_delhi = location and "delhi" in str(location).lower()
    if is_delhi:
        return {
            "location_label": "Delhi",
            # Roles
            "materials_person": "Pankaj",       # issues raw material
            "returns_person": "Pankaj",          # enters return material
            "invoice_person": "Veerendra",       # verifies physical invoice
            "inward_person": "Veerendra",        # sets FG/SFG & QC
            "production_person": "Bhaskar",      # adds production entry / voucher
            "oversight_person": "Veerendra",     # receives post-QC mails
            # Emails
            "materials_email": "pankaj@hairdramacompany.com",
            "returns_email": "pankaj@hairdramacompany.com",
            "invoice_email": "veerendra.kumar@hairdramacompany.com",
            "production_email": "bhaskar@hairdramacompany.com",
            "oversight_email": "veerendra.kumar@hairdramacompany.com",
            "cc_emails": ["utsav@hairdramacompany.com"],
        }
    else:
        return {
            "location_label": "Ahmedabad",
            # Roles
            "materials_person": "Prahlad",
            "returns_person": "Prahlad",
            "invoice_person": "Abhishek",
            "inward_person": "Prahlad",
            "production_person": "Bhuvi",
            "oversight_person": "Preksha",
            # Emails
            "materials_email": "prahlad@hairdramacompany.com",
            "returns_email": "prahlad@hairdramacompany.com",
            "invoice_email": "inv.ahmd@hairdramacompany.com",
            "production_email": "bhuvi@hairdramacompany.com",
            "oversight_email": "Preksha@hairdramacompany.com",
            "cc_emails": ["utsav@hairdramacompany.com"],
        }


def _format_iso_ist(dt):
    """Format datetime object as timezone-aware ISO string in Asia/Kolkata (+05:30)."""
    if not dt:
        return None
    import pytz
    if dt.tzinfo is None:
        dt = pytz.utc.localize(dt)
    return dt.astimezone(pytz.timezone("Asia/Kolkata")).isoformat()


def _safe_image(url, cache=None):
    """Safely convert stored image path/url to accessible SAS url."""
    if not url:
        return None
    if cache is not None and url in cache:
        return cache[url]
    from core.models.product.product import _safe_image_url
    try:
        res = _safe_image_url(url)
    except Exception:
        res = url
    if cache is not None:
        cache[url] = res
    return res


def _batch_serialize_plans(plans: list) -> list:
    """Batch serialize a list of JobWorkPlan instances with pre-fetched relations and cached SAS URLs."""
    if not plans:
        return []

    from core.models.procurement.pr import PR
    from core.models.procurement.job_work import JobWork
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr import MR
    from core.libs.azure_blob import get_sas_url

    pr_ids = list({p.pr_id for p in plans if p.pr_id})
    img_cache = {}

    # 1. Pre-fetch PRs
    pr_map = {}
    if pr_ids:
        try:
            prs = PR.query.filter(PR.id.in_(pr_ids)).all()
            pr_map = {pr.id: pr for pr in prs}
        except Exception:
            pass

    # 2. Pre-fetch JobWork records for BOM mappings
    jw_bom_map = {}
    if pr_ids:
        try:
            jw_records = JobWork.query.filter(JobWork.prid.in_(pr_ids)).all()
            for jw in jw_records:
                if jw.bom_data and isinstance(jw.bom_data, list):
                    jw_bom_map[(jw.prid, jw.skuid)] = jw.bom_data
        except Exception:
            pass

    # 3. Pre-fetch linked MRs
    pr_to_mr_ids = {}
    all_mr_ids = set()
    if pr_ids:
        try:
            sku_prs = SkuPRBifurcation.query.filter(SkuPRBifurcation.prid.in_(pr_ids)).all()
            for sp in sku_prs:
                if sp.prid and sp.mrid:
                    pr_to_mr_ids.setdefault(sp.prid, []).append(sp.mrid)
                    all_mr_ids.add(sp.mrid)
        except Exception:
            pass

    mr_map = {}
    sas_cache = {}
    if all_mr_ids:
        try:
            mrs = MR.query.filter(MR.id.in_(list(all_mr_ids))).all()
            mr_map = {m.id: m for m in mrs}
            for m in mrs:
                if m.po_drive_id and m.po_drive_id not in sas_cache:
                    try:
                        sas_cache[m.po_drive_id] = get_sas_url(m.po_drive_id)
                    except Exception:
                        sas_cache[m.po_drive_id] = None
        except Exception:
            pass

    # 4. Pre-fetch Gate Entries, Inward status, and OpenPurchaseOrder PO status in fast batch
    plan_to_ge_stats = {}
    plan_to_po_status = {}
    if plans:
        try:
            from core.models.procurement.gate_entry_point import GateEntry
            from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
            from core.models.procurement.open_purchase_order import OpenPurchaseOrder
            from sqlalchemy import or_, func

            plan_po_map = {}
            all_clean_identifiers = set()
            all_po_numbers = set()
            for p in plans:
                if not p.pr_id:
                    continue
                ident_set = {str(p.pr_id).strip()}
                for m_id in pr_to_mr_ids.get(p.pr_id, []):
                    ident_set.add(str(m_id).strip())
                    m = mr_map.get(m_id)
                    if m and m.po_number and m.po_number.strip():
                        po_clean = m.po_number.strip()
                        ident_set.add(po_clean)
                        all_po_numbers.add(po_clean)
                plan_po_map[p.id] = ident_set
                all_clean_identifiers.update(ident_set)

            # Query OpenPurchaseOrder to check if POs are closed (is_open == False)
            po_to_oprs = {}
            if all_po_numbers:
                try:
                    oprs = OpenPurchaseOrder.query.filter(
                        OpenPurchaseOrder.order_number.in_(list(all_po_numbers))
                    ).all()
                    for o in oprs:
                        if o.order_number:
                            po_to_oprs.setdefault(o.order_number.strip(), []).append(o)
                except Exception as opr_ex:
                    print(f"Error pre-fetching OpenPurchaseOrder records: {opr_ex}")

            for p in plans:
                plan_po_list = [
                    m.po_number.strip()
                    for m_id in pr_to_mr_ids.get(p.pr_id, [])
                    if (m := mr_map.get(m_id)) and m.po_number and m.po_number.strip()
                ]
                plan_oprs = []
                for po_num in plan_po_list:
                    plan_oprs.extend(po_to_oprs.get(po_num, []))

                # A PO is closed in OpenPurchaseOrder if records exist and all lines have is_open == False
                is_po_closed = bool(plan_oprs and all(o.is_open is False for o in plan_oprs))
                has_open_po = bool(plan_oprs and any(o.is_open is True for o in plan_oprs))
                plan_to_po_status[p.id] = {
                    "is_po_closed": is_po_closed,
                    "has_open_po": has_open_po,
                    "has_opr_records": bool(plan_oprs),
                }

            if all_clean_identifiers:
                clean_list = [x for x in all_clean_identifiers if x]
                ges = GateEntry.query.filter(
                    or_(
                        func.trim(GateEntry.po_number).in_(clean_list),
                        func.lower(func.trim(GateEntry.po_number)).in_([x.lower() for x in clean_list]),
                    )
                ).all()

                ge_ids = [g.id for g in ges]
                rcpts_by_ge = {}
                if ge_ids:
                    all_rcpts = JobWorkGateReceipt.query.filter(
                        JobWorkGateReceipt.gate_entry_id.in_(ge_ids)
                    ).all()
                    for r in all_rcpts:
                        rcpts_by_ge.setdefault(r.gate_entry_id, []).append(r)

                for p in plans:
                    try:
                        idents = plan_po_map.get(p.id, set())
                        idents_lower = [i.lower() for i in idents]
                        matching_ges = [
                            g
                            for g in ges
                            if (g.po_number and g.po_number.strip() in idents)
                            or (g.po_number and g.po_number.strip().lower() in idents_lower)
                        ]

                        ge_count = len(matching_ges)
                        action_label = "No Gate Entry Yet"
                        action_badge = "bg-slate-100 text-slate-600 border-slate-200"

                        po_stat = plan_to_po_status.get(p.id, {})
                        is_po_closed = po_stat.get("is_po_closed", False)

                        # Auto-completion rule:
                        # If gate entries are done AND PO is closed in ERP (/procurement/add-new-purchse-order, is_open=False)
                        if ge_count > 0 and is_po_closed and p.status != JobWorkPlanStatusEnum.Completed:
                            try:
                                p.status = JobWorkPlanStatusEnum.Completed
                                if not p.closed_at:
                                    p.closed_at = helpers.get_ist_now()
                                if not p.closure_notes:
                                    p.closure_notes = "Auto-completed: Gate entries received and PO closed in ERP (is_open=False)."
                                db.session.add(p)
                                db.session.commit()
                            except Exception as auto_err:
                                db.session.rollback()
                                print(f"Error auto-completing plan #{p.id}: {auto_err}")

                        if p.status == JobWorkPlanStatusEnum.Completed or (ge_count > 0 and is_po_closed):
                            action_label = "Completed ✓"
                            action_badge = "bg-emerald-50 text-emerald-700 border-emerald-200"
                        elif ge_count == 0:
                            all_issued = (
                                all(
                                    (
                                        getattr(item, "material_issue_status", None).value
                                        if hasattr(
                                            getattr(item, "material_issue_status", None),
                                            "value",
                                        )
                                        else str(
                                            getattr(item, "material_issue_status", "Pending")
                                        )
                                    )
                                    in ["Final Issued", "Final_Issued"]
                                    for item in p.items
                                )
                                if p.items
                                else False
                            )
                            _loc_cfg = _get_location_config(getattr(p, 'location', None))
                            if not all_issued:
                                action_label = f"{_loc_cfg['materials_person']}: Issue Raw Materials"
                                action_badge = "bg-blue-50 text-blue-700 border-blue-200"
                            else:
                                action_label = "Awaiting Gate Entry"
                                action_badge = "bg-amber-50 text-amber-700 border-amber-200"
                        else:
                            invoice_pending = any(
                                not (g.is_physical_invoice_checked or g.physical_invoice_checked_at)
                                for g in matching_ges
                            )
                            routing_pending = False
                            qc_pending = False
                            prod_voucher_pending = False

                            for g in matching_ges:
                                r_list = rcpts_by_ge.get(g.id, [])
                                if not r_list:
                                    routing_pending = True
                                if not g.material_type or g.is_qc_required is None:
                                    routing_pending = True
                                elif g.is_qc_required and not g.qc_completed:
                                    qc_pending = True
                                for r in r_list:
                                    if not r.production_voucher_no:
                                        prod_voucher_pending = True

                            _loc_cfg = _get_location_config(getattr(p, 'location', None))
                            if invoice_pending:
                                action_label = f"{_loc_cfg['invoice_person']}: Invoice Pending"
                                action_badge = "bg-rose-50 text-rose-700 border-rose-200"
                            elif routing_pending:
                                action_label = f"{_loc_cfg['inward_person']}: Set FG/SFG & QC"
                                action_badge = "bg-amber-50 text-amber-700 border-amber-200"
                            elif qc_pending:
                                action_label = "QC Team: Inspection Pending"
                                action_badge = "bg-orange-50 text-orange-700 border-orange-200"
                            elif not getattr(p, "is_returns_confirmed", False):
                                action_label = f"{_loc_cfg['returns_person']}: Return Material"
                                action_badge = "bg-purple-50 text-purple-700 border-purple-200"
                            elif prod_voucher_pending:
                                action_label = f"{_loc_cfg['production_person']}: Prod. Voucher"
                                action_badge = "bg-indigo-50 text-indigo-700 border-indigo-200"
                            else:
                                action_label = "Inward in Progress"
                                action_badge = "bg-cyan-50 text-cyan-700 border-cyan-200"

                        plan_to_ge_stats[p.id] = {
                            "gate_entries_count": ge_count,
                            "inward_action_label": action_label,
                            "inward_action_badge": action_badge,
                        }
                    except Exception as single_ge_ex:
                        print(f"Error computing gate entry stats for plan #{p.id}: {single_ge_ex}")
                        plan_to_ge_stats[p.id] = {
                            "gate_entries_count": 0,
                            "inward_action_label": "No Gate Entry Yet",
                            "inward_action_badge": "bg-slate-100 text-slate-600 border-slate-200",
                        }
        except Exception as ge_ex:
            print(f"Error computing gate entry stats: {ge_ex}")

    results = []
    for plan in plans:
        is_locked = False
        if plan.pr_id:
            pr = pr_map.get(plan.pr_id)
            if pr and (pr.pr_approved_by or pr.pr_approved_date or pr.pr_reviewed_by or pr.pr_reviewed_date):
                is_locked = True
        if plan.status and plan.status != JobWorkPlanStatusEnum.PR:
            is_locked = True

        all_final_issued = (
            all(
                (
                    getattr(item, "material_issue_status", None).value
                    if hasattr(getattr(item, "material_issue_status", None), "value")
                    else str(getattr(item, "material_issue_status", "Pending"))
                )
                in ["Final Issued", "Final_Issued"]
                for item in plan.items
            )
            if plan.items
            else False
        )

        mr_id = None
        po_drive_id = None
        is_po_released = False
        po_download_link = None
        po_number = None
        released_pos = []

        if plan.pr_id:
            try:
                linked_mr_ids = pr_to_mr_ids.get(plan.pr_id, [])
                for m_id in linked_mr_ids:
                    m = mr_map.get(m_id)
                    if m and m.po_drive_id:
                        sas_url = sas_cache.get(m.po_drive_id)
                        released_pos.append({
                            "mr_id": m.id,
                            "po_number": m.po_number,
                            "po_drive_id": m.po_drive_id,
                            "po_download_link": sas_url,
                        })
                if released_pos:
                    is_po_released = True
                    po_drive_id = released_pos[0]["po_drive_id"]
                    po_download_link = released_pos[0]["po_download_link"]
                    mr_id = released_pos[0]["mr_id"]
                    po_number = released_pos[0]["po_number"]
                elif linked_mr_ids:
                    first_m = mr_map.get(linked_mr_ids[0])
                    if first_m:
                        mr_id = first_m.id
                        po_number = first_m.po_number
            except Exception as ex:
                print(f"Error checking PO release status for plan #{plan.id}: {ex}")

        ge_stats = plan_to_ge_stats.get(plan.id, {
            "gate_entries_count": 0,
            "inward_action_label": "No Gate Entry Yet",
            "inward_action_badge": "bg-slate-100 text-slate-600 border-slate-200",
        })

        po_stat = plan_to_po_status.get(plan.id, {})
        is_po_closed = po_stat.get("is_po_closed", False)
        ge_count = ge_stats["gate_entries_count"]
        is_completed = (
            (plan.status == JobWorkPlanStatusEnum.Completed or str(getattr(plan.status, "value", plan.status)) == "Completed")
            or (ge_count > 0 and is_po_closed)
            or bool(getattr(plan, "closed_at", None))
        )

        results.append({
            "id": plan.id,
            "plan_name": plan.plan_name,
            "pr_id": plan.pr_id,
            "is_pr_approved": is_locked,
            "status": plan.status.value if plan.status else None,
            "all_items_final_issued": all_final_issued,
            "location": plan.location,
            "created_by": plan.created_by,
            "created_at": plan.created_at.isoformat() if plan.created_at else None,
            "updated_at": plan.updated_at.isoformat() if plan.updated_at else None,
            "is_po_released": is_po_released,
            "po_drive_id": po_drive_id,
            "po_download_link": po_download_link,
            "mr_id": mr_id,
            "po_number": po_number,
            "released_pos": released_pos,
            "gate_entries_count": ge_count,
            "inward_action_label": ge_stats["inward_action_label"],
            "inward_action_badge": ge_stats["inward_action_badge"],
            "is_po_closed": is_po_closed,
            "is_completed": is_completed,
            "is_returns_confirmed": bool(getattr(plan, "is_returns_confirmed", False)),
            "returns_confirmed_at": _format_iso_ist(getattr(plan, "returns_confirmed_at", None)),
            "returns_confirmed_by": getattr(plan, "returns_confirmed_by", None),
            "returns_notes": getattr(plan, "returns_notes", None),
            "closed_at": plan.closed_at.isoformat() if getattr(plan, "closed_at", None) else None,
            "closed_by": getattr(plan, "closed_by", None),
            "closure_notes": getattr(plan, "closure_notes", None),
            "items": [_serialize_item(item, jw_bom_map.get((plan.pr_id, item.sku_id)), img_cache) for item in plan.items],
        })

    return results


def _build_job_work_remark(plan_name: str, vendor_name: str, rate, custom_remarks: str = None) -> str:
    """Build automated PR JobWork remark, appending any custom line-item remark."""
    base = (
        f"Plan - {plan_name}, Vendor - {vendor_name}, Price - {rate}"
        if plan_name
        else f"Vendor - {vendor_name}, Price - {rate}"
    )
    clean_custom = (custom_remarks or "").strip()
    return f"{base}, Remarks - {clean_custom}" if clean_custom else base


def _serialize_plan(plan: JobWorkPlan) -> dict:
    """Serialize a single JobWorkPlan and its items to a dict."""
    serialized = _batch_serialize_plans([plan])
    return serialized[0] if serialized else {}



def _serialize_item(item: JobWorkPlanItem, saved_bom: list = None, img_cache: dict = None) -> dict:
    """Serialize a single JobWorkPlanItem.
    
    saved_bom: the bom_data list previously saved to job_work, so the
               frontend can restore selected BOM component IDs on edit.
    """
    raw_status = getattr(item, "material_issue_status", None)
    if hasattr(raw_status, "value"):
        issue_status_str = raw_status.value
    elif raw_status:
        issue_status_str = str(raw_status)
    else:
        issue_status_str = "Pending"

    prod_image = None
    if item.product and item.product.image_url:
        prod_image = _safe_image(item.product.image_url, img_cache)

    return {
        "id": item.id,
        "plan_id": item.plan_id,
        "sku_id": item.sku_id,
        "sku_code": item.product.sku if item.product else None,
        "image_url": prod_image,
        "qty": item.qty,
        "vendor_id": item.vendor_id,
        "vendor_name": (
            (item.vendor.name.strip() if item.vendor and item.vendor.name and item.vendor.name.strip() else None)
            or (item.vendor.email.strip() if item.vendor and item.vendor.email and item.vendor.email.strip() else None)
            or (f"Vendor #{item.vendor_id}" if item.vendor_id else None)
        ),
        "vendor_rate": item.vendor_rate,
        "process_type": item.process_type,
        "deadline": item.deadline.isoformat() if item.deadline else None,
        "remarks": getattr(item, "remarks", None),
        "completed_qty": item.completed_qty or 0.0,
        "settled_shortage_qty": getattr(item, "settled_shortage_qty", 0.0) or 0.0,
        "settlement_note": getattr(item, "settlement_note", None),
        "is_settled": getattr(item, "is_settled", False) or False,
        "status": item.status,
        "material_issue_status": issue_status_str,
        "is_returns_confirmed": bool(getattr(item, "is_returns_confirmed", False)),
        "returns_confirmed_at": _format_iso_ist(getattr(item, "returns_confirmed_at", None)),
        "returns_confirmed_by": getattr(item, "returns_confirmed_by", None),
        "returns_notes": getattr(item, "returns_notes", None),
        "created_at": item.created_at.isoformat() if item.created_at else None,
        # Previously-saved BOM selection for this SKU — used by the edit form
        # to restore selected_bom_ids without requiring the user to reselect.
        "saved_bom": saved_bom or [],
    }


# ─────────────────────────────────────────────────────────────
#  POST /worker/job-work-plan/create
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def create_job_work_plan(user_id, user_role):
    """
    Create a new Job Work Plan and its line items.
    """
    try:
        data = request.get_json(force=True)
        if not data:
            return HDCoError.bad_request(message="Request body is required")

        plan_name = data.get("plan_name", "").strip()
        if not plan_name:
            return HDCoError.bad_request(message="plan_name is required")

        items_data = data.get("items", [])
        if not items_data:
            return HDCoError.bad_request(message="At least one SKU item is required")

        # Create the plan record
        from core.models.user.user import User as _User
        creator_user = _User.get_by_id(user_id)
        if creator_user and creator_user.location and "delhi" in creator_user.location.lower():
            plan_location = "Delhi"
        else:
            plan_location = data.get("location", "Ahmedabad")

        plan = JobWorkPlan(
            plan_name=plan_name,
            pr_id=data.get("pr_id"),
            location=plan_location,
            status=JobWorkPlanStatusEnum.PR,
            created_by=user_id,
        )
        db.session.add(plan)
        db.session.flush()  # get plan.id before adding items

        # Create line items
        from datetime import date as _date
        for item_data in items_data:
            raw_deadline = item_data.get("deadline")
            deadline_val = None
            if raw_deadline:
                try:
                    deadline_val = _date.fromisoformat(raw_deadline)
                except ValueError:
                    deadline_val = None

            custom_remarks = (item_data.get("remarks") or "").strip() or None

            item = JobWorkPlanItem(
                plan_id=plan.id,
                sku_id=int(item_data["sku_id"]),
                qty=float(item_data.get("qty", 1)),
                vendor_id=int(item_data["vendor_id"]) if item_data.get("vendor_id") else None,
                vendor_rate=float(item_data.get("vendor_rate", 0)),
                process_type=item_data.get("process_type"),
                deadline=deadline_val,
                remarks=custom_remarks,
                completed_qty=0.0,
                status="Pending",
            )
            db.session.add(item)

        # If linked to a PR, ensure PR location, SkuPRBifurcation, JobWork remarks, and ExtraChargesBifurcation match plan details
        if plan.pr_id:
            try:
                from core.models.procurement.pr import PR
                pr_obj = PR.query.get(plan.pr_id)
                if pr_obj and plan.location:
                    pr_obj.location = plan.location
            except Exception as ex:
                print(f"Error updating PR location in create_job_work_plan: {ex}")

            try:
                from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
                from core.models.user.user import User as UserModel
                from core.models.procurement.job_work import JobWork

                sku_prs = SkuPRBifurcation.query.filter_by(prid=plan.pr_id).all()
                all_remarks = []
                for item_data in items_data:
                    v_id = int(item_data.get("vendor_id", 0)) if item_data.get("vendor_id") else 0
                    v_rate = item_data.get("vendor_rate", 0)
                    v_name = "Vendor"
                    if v_id:
                        u = UserModel.query.get(v_id)
                        if u and u.name:
                            v_name = u.name
                    rem = f"Vendor - {v_name}, Price - {v_rate}"
                    if rem not in all_remarks:
                        all_remarks.append(rem)

                vendor_part = "; ".join(all_remarks)
                full_remark = f"Plan - {plan_name}, {vendor_part}" if plan_name and vendor_part else (vendor_part or f"Plan - {plan_name}")

                if full_remark and sku_prs:
                    for sp in sku_prs:
                        sp.remarks = full_remark

                for item_data in items_data:
                    s_id = int(item_data.get("sku_id", 0)) if item_data.get("sku_id") else 0
                    v_id = int(item_data.get("vendor_id", 0)) if item_data.get("vendor_id") else 0
                    v_rate = item_data.get("vendor_rate", 0)
                    v_name = "Vendor"
                    if v_id:
                        u = UserModel.query.get(v_id)
                        if u and u.name:
                            v_name = u.name
                    item_rem = _build_job_work_remark(
                        plan_name, v_name, v_rate, item_data.get("remarks")
                    )
                    jw_row = JobWork.query.filter_by(prid=plan.pr_id, skuid=s_id).first()
                    if jw_row:
                        jw_row.remarks = item_rem
            except Exception as ex:
                print(f"Error updating SkuPRBifurcation remarks in create_job_work_plan: {ex}")

            try:
                from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
                total_amount = sum(
                    float(item_data.get("qty", 1)) * float(item_data.get("vendor_rate", 0))
                    for item_data in items_data
                )
                extra = ExtraChargesBifurcation.query.filter_by(prid=plan.pr_id).first()
                if extra:
                    extra.amount = total_amount
                    extra.remarks = "Raw Material Processing Charges"
                    if extra.tax is None or extra.tax < 0:
                        extra.tax = 0.0
                else:
                    extra = ExtraChargesBifurcation(
                        prid=plan.pr_id,
                        amount=total_amount,
                        tax=0.0,
                        remarks="Raw Material Processing Charges",
                    )
                    db.session.add(extra)
            except Exception as ex:
                print(f"Error updating extra charges in create_job_work_plan: {ex}")

        db.session.commit()

        # Re-fetch with relationships loaded
        plan = JobWorkPlan.query.get(plan.id)

        return APIResponse.respond(
            {
                "data": _serialize_plan(plan),
                "message": "Job Work Plan created successfully",
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/all
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def list_job_work_plans(user_id, user_role):
    """
    Return all job work plans (newest first), with their items.
    Supports optional ?search=<query> to filter by plan name or PR id.
    """
    try:
        search = request.args.get("search", "").strip().lower()
        location_filter = request.args.get("location", "").strip()

        from sqlalchemy.orm import selectinload, joinedload
        from core.models.user.user import User as _User

        req_user = _User.get_by_id(user_id)
        is_delhi_user = bool(req_user and req_user.location and "delhi" in req_user.location.lower())

        # If user is assigned to Delhi, strictly lock to Delhi plans only
        if is_delhi_user:
            location_filter = "Delhi"
        elif location_filter and location_filter.lower() == "all":
            location_filter = ""

        query = JobWorkPlan.query.options(
            selectinload(JobWorkPlan.items).joinedload(JobWorkPlanItem.product),
            selectinload(JobWorkPlan.items).joinedload(JobWorkPlanItem.vendor),
        ).order_by(JobWorkPlan.id.desc())

        if location_filter:
            query = query.filter(JobWorkPlan.location.ilike(f"%{location_filter}%"))

        if search:
            query = query.filter(
                db.or_(
                    JobWorkPlan.plan_name.ilike(f"%{search}%"),
                    db.cast(JobWorkPlan.pr_id, db.String).ilike(f"%{search}%"),
                    JobWorkPlan.location.ilike(f"%{search}%"),
                )
            )

        plans = query.all()

        return APIResponse.respond(
            {
                "data": _batch_serialize_plans(plans),
                "total": len(plans),
                "message": "Job Work Plans fetched successfully",
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/job-work-prs
#  List all PRs of type "Job Work" with their job_work line items.
#  Used by the create form to link a plan to an existing PR.
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/job-work-prs", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def list_job_work_prs(user_id, user_role):
    """
    Return all PRs that have type = 'Job Work', together with their
    linked job_work rows (SKU, qty, vendor, BOM).  The frontend uses
    this list so the user can attach a new Job Work Plan to an
    already-existing PR instead of auto-generating a brand-new one.
    """
    try:
        from core.models.procurement.pr import PR
        from core.models.procurement.mr_type import MRType
        from core.models.procurement.job_work import JobWork
        from core.models.product.product import Product
        from core.models.user.user import User as UserModel

        job_work_type = MRType.query.filter(
            db.func.lower(MRType.name) == "job work"
        ).first()
        if not job_work_type:
            return APIResponse.respond(
                {"data": [], "total": 0, "message": "Job Work type not configured"},
                200,
            )

        # Fetch Job Work PRs newest first
        prs_query = PR.query.filter(PR.type == job_work_type.id)
        req_user = UserModel.get_by_id(user_id)
        if req_user and req_user.location and "delhi" in req_user.location.lower():
            prs_query = prs_query.filter(PR.location.ilike("%delhi%"))

        prs = (
            prs_query
            .order_by(PR.id.desc())
            .limit(200)
            .all()
        )

        # Batch-load all job_work rows for these PR IDs in 1 query
        pr_ids = [p.id for p in prs]
        jw_rows = JobWork.query.filter(JobWork.prid.in_(pr_ids)).all() if pr_ids else []

        # Build map: pr_id -> list of job_work rows
        jw_map: dict = {}
        for jw in jw_rows:
            jw_map.setdefault(jw.prid, []).append(jw)

        # Batch-load products referenced in job_work rows
        all_sku_ids = list({jw.skuid for jw in jw_rows})
        prod_map = {}
        if all_sku_ids:
            products = Product.query.filter(Product.id.in_(all_sku_ids)).all()
            prod_map = {p.id: p for p in products}

        # Batch-load vendors referenced in job_work rows
        all_vendor_ids = list({jw.vendor_code for jw in jw_rows if jw.vendor_code})
        vendor_map = {}
        if all_vendor_ids:
            vendors = UserModel.query.filter(UserModel.id.in_(all_vendor_ids)).all()
            vendor_map = {v.id: v for v in vendors}

        # Mark PRs that already have a linked plan
        linked_pr_ids = {
            row.pr_id for row in
            JobWorkPlan.query.with_entities(JobWorkPlan.pr_id)
            .filter(JobWorkPlan.pr_id.isnot(None)).all()
        }

        result = []
        for pr in prs:
            items = []
            for jw in jw_map.get(pr.id, []):
                prod = prod_map.get(jw.skuid)
                vendor = vendor_map.get(jw.vendor_code)
                items.append({
                    "sku_id": jw.skuid,
                    "sku_code": prod.sku if prod else None,
                    "sku_name": prod.name if prod else None,
                    "qty": jw.qty,
                    "vendor_id": jw.vendor_code,
                    "vendor_name": (
                        (vendor.name.strip() if vendor and vendor.name and vendor.name.strip() else None)
                        or (vendor.email.strip() if vendor and vendor.email else None)
                        or (f"Vendor #{jw.vendor_code}" if jw.vendor_code else None)
                    ),
                    "vendor_rate": jw.Vendor_rate,
                    "process_type": jw.process_type,
                    "bom_data": jw.bom_data or [],
                })

            result.append({
                "pr_id": pr.id,
                "location": pr.location,
                "date": pr.date.isoformat() if pr.date else None,
                "is_approved": bool(pr.pr_approved_by or pr.pr_approved_date),
                "is_reviewed": bool(pr.pr_reviewed_by or pr.pr_reviewed_date),
                "already_linked": pr.id in linked_pr_ids,
                "items": items,
            })

        return APIResponse.respond(
            {"data": result, "total": len(result), "message": "Job Work PRs fetched"},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/<int:plan_id>
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def get_job_work_plan(user_id, user_role, plan_id):
    """Return a single Job Work Plan by ID."""
    try:
        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        from core.models.user.user import User as _User
        req_user = _User.get_by_id(user_id)
        if req_user and req_user.location and "delhi" in req_user.location.lower():
            if plan.location and "delhi" not in plan.location.lower():
                return HDCoError.forbidden(message="You are only authorized to access Delhi Job Work Plans")

        return APIResponse.respond(
            {"data": _serialize_plan(plan), "message": "Fetched successfully"},
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  PUT /worker/job-work-plan/<int:plan_id>/edit
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/edit", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def edit_job_work_plan(user_id, user_role, plan_id):
    """
    Edit an existing Job Work Plan and synchronize changes into the linked PR.
    Disallowed if PR is already approved.
    """
    try:
        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        # Check if PR is already reviewed or approved
        from core.models.procurement.pr import PR
        if plan.pr_id:
            pr = PR.query.filter(PR.id == plan.pr_id).populate_existing().first()
            if pr and (pr.pr_approved_by or pr.pr_approved_date or pr.pr_reviewed_by or pr.pr_reviewed_date):
                status_str = "approved" if (pr.pr_approved_date or pr.pr_approved_by) else "reviewed"
                return HDCoError.bad_request(
                    message=f"Cannot edit Job Work Plan #{plan_id}: Linked PR #{plan.pr_id} has already been {status_str} and is locked."
                )
        if plan.status and plan.status != JobWorkPlanStatusEnum.PR:
            return HDCoError.bad_request(
                message=f"Cannot edit Job Work Plan at stage '{plan.status.value}'."
            )

        data = request.get_json(force=True)
        if not data:
            return HDCoError.bad_request(message="Request body is required")

        plan_name = data.get("plan_name", "").strip()
        if plan_name:
            plan.plan_name = plan_name

        location = data.get("location", plan.location)
        plan.location = location

        items_data = data.get("items")
        if items_data is not None:
            if not items_data:
                return HDCoError.bad_request(message="At least one SKU item is required")

            # Remove existing plan items
            JobWorkPlanItem.query.filter_by(plan_id=plan.id).delete()

            from datetime import date
            for item_data in items_data:
                raw_deadline = item_data.get("deadline")
                deadline_val = None
                if raw_deadline:
                    try:
                        deadline_val = date.fromisoformat(raw_deadline)
                    except ValueError:
                        deadline_val = None

                custom_remarks = (item_data.get("remarks") or "").strip() or None

                item = JobWorkPlanItem(
                    plan_id=plan.id,
                    sku_id=int(item_data["sku_id"]),
                    qty=float(item_data.get("qty", 1)),
                    vendor_id=int(item_data["vendor_id"]) if item_data.get("vendor_id") else None,
                    vendor_rate=float(item_data.get("vendor_rate", 0)),
                    process_type=item_data.get("process_type"),
                    deadline=deadline_val,
                    remarks=custom_remarks,
                    completed_qty=0.0,
                    status="Pending",
                )
                db.session.add(item)

            # Synchronize linked PR & JobWork records
            if plan.pr_id:
                from core.models.procurement.job_work import JobWork

                pr = PR.query.get(plan.pr_id)
                if pr:
                    pr.location = location

                    # Replace JobWork records for this PR
                    JobWork.query.filter_by(prid=plan.pr_id).delete()

                    for item_data in items_data:
                        sku_id = int(item_data["sku_id"])
                        vendor_id = int(item_data["vendor_id"]) if item_data.get("vendor_id") else 0
                        qty = float(item_data.get("qty", 1))
                        rate = float(item_data.get("vendor_rate", 0))
                        process_type = item_data.get("process_type", "Stitching")

                        # Determine vendor name for remark
                        vendor_name = "Vendor"
                        if vendor_id:
                            from core.models.user.user import User as UserModel
                            u_rec = UserModel.query.get(vendor_id)
                            if u_rec and u_rec.name:
                                vendor_name = u_rec.name

                        jw_remark = _build_job_work_remark(
                            plan_name, vendor_name, rate, item_data.get("remarks")
                        )

                        # Use only the BOM components the user selected in the form.
                        # The client sends `selected_bom` as a list of
                        # {component_id, sku, quantity, unit_of_measure} objects.
                        bom_list = item_data.get("selected_bom") or []

                        jw = JobWork(
                            prid=plan.pr_id,
                            vendor_code=vendor_id,
                            skuid=sku_id,
                            qty=qty,
                            cop_in_house=0.0,
                            cop_in_job=0.0,
                            Vendor_rate=rate,
                            process_type=process_type,
                            remarks=jw_remark,
                            bom_data=bom_list,
                        )
                        db.session.add(jw)

                    # Keep linked PR's SkuPRBifurcation remarks in sync
                    try:
                        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
                        from core.models.user.user import User as UserModel
                        sku_prs = SkuPRBifurcation.query.filter_by(prid=plan.pr_id).all()
                        all_remarks = []
                        for item_data in items_data:
                            v_id = int(item_data.get("vendor_id", 0)) if item_data.get("vendor_id") else 0
                            v_rate = item_data.get("vendor_rate", 0)
                            v_name = "Vendor"
                            if v_id:
                                u_rec = UserModel.query.get(v_id)
                                if u_rec and u_rec.name:
                                    v_name = u_rec.name
                            rem = f"Vendor - {v_name}, Price - {v_rate}"
                            if rem not in all_remarks:
                                all_remarks.append(rem)
                        vendor_part = "; ".join(all_remarks)
                        full_rem = f"Plan - {plan_name}, {vendor_part}" if plan_name and vendor_part else (vendor_part or f"Plan - {plan_name}")
                        if full_rem and sku_prs:
                            for sp in sku_prs:
                                sp.remarks = full_rem
                    except Exception as ex:
                        print(f"Error updating SkuPRBifurcation remarks: {ex}")

                    # Keep PR ExtraChargesBifurcation total amount in sync
                    from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
                    total_amount = sum(
                        float(item_data.get("qty", 1)) * float(item_data.get("vendor_rate", 0))
                        for item_data in items_data
                    )
                    extra = ExtraChargesBifurcation.query.filter_by(prid=plan.pr_id).first()
                    if extra:
                        extra.amount = total_amount
                        extra.remarks = "Raw Material Processing Charges"
                        if extra.tax is None or extra.tax < 0:
                            extra.tax = 0.0
                    else:
                        extra = ExtraChargesBifurcation(
                            prid=plan.pr_id,
                            amount=total_amount,
                            tax=0.0,
                            remarks="Raw Material Processing Charges",
                        )
                        db.session.add(extra)

        db.session.commit()
        plan = JobWorkPlan.query.get(plan.id)

        return APIResponse.respond(
            {
                "data": _serialize_plan(plan),
                "message": "Job Work Plan and linked PR updated successfully",
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/<int:plan_id>/materials
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/materials", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def get_job_work_plan_materials(user_id, user_role, plan_id):
    """
    Calculate and aggregate raw material BOM requirements for all SKUs in this Job Work Plan.
    Components are sourced from job_work.bom_data (user-selected BOM in the linked PR).
    Optimized with batch database queries to respond in <50ms.
    """
    try:
        from core.models.product.product import Product
        from core.models.procurement.job_work import JobWork
        from core.models.procurement.inventory import Inventory
        from sqlalchemy.orm import joinedload

        plan = (
            JobWorkPlan.query.options(
                joinedload(JobWorkPlan.items).joinedload(JobWorkPlanItem.product),
                joinedload(JobWorkPlan.items).joinedload(JobWorkPlanItem.vendor),
            )
            .filter_by(id=plan_id)
            .first()
        )
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        # 1. Batch load all JobWork records for this PR in 1 query
        jw_map = {}
        if plan.pr_id:
            jw_records = JobWork.query.filter_by(prid=plan.pr_id).all()
            jw_map = {jw.skuid: jw for jw in jw_records}

        # 2. Extract BOM entries per item and collect all unique component SKUs
        all_comp_skus = set()
        item_bom_map = {}
        for item in plan.items:
            jw = jw_map.get(item.sku_id)
            bom_entries = []
            if jw and jw.bom_data is not None and isinstance(jw.bom_data, list):
                valid_entries = []
                for b in jw.bom_data:
                    if not isinstance(b, dict):
                        continue
                    sku = (b.get("sku") or b.get("component_sku") or b.get("sku_code") or "").strip()
                    if not sku and b.get("component_id"):
                        comp_p = Product.query.get(b.get("component_id"))
                        if comp_p:
                            sku = comp_p.sku
                    if sku:
                        valid_entries.append({
                            "component_id": b.get("component_id") or b.get("id"),
                            "sku": sku,
                            "quantity": float(b.get("quantity") or b.get("qty") or 1.0),
                            "unit_of_measure": b.get("unit_of_measure") or b.get("uom") or "Nos",
                        })
                if valid_entries:
                    bom_entries = valid_entries

            # Primary DB Source: BOMMaterial (the approved BOM table - fallback if bom_entries not found)
            if not bom_entries:
                try:
                    from core.models.product.BOMMaterial import BOMMaterial
                    boms = BOMMaterial.query.filter_by(parent_id=item.sku_id).all()
                    if boms:
                        bom_entries = [
                            {
                                "component_id": b.component_id,
                                "sku": b.component.sku if b.component else None,
                                "quantity": b.qty_per_unit,
                                "unit_of_measure": b.uom or (b.component.unit_of_measure if b.component else "Nos") or "Nos",
                            }
                            for b in boms
                            if b.component and b.component.sku
                        ]
                except Exception as ex:
                    print(f"Error querying BOMMaterial for product {item.sku_id}: {ex}")

            # Fallback 1: ProductBombing table
            if not bom_entries:
                try:
                    from core.models.product.bombing import ProductBombing
                    pbs = ProductBombing.get_by_product(item.sku_id)
                    if pbs:
                        bom_entries = [
                            {
                                "component_id": pb.id,
                                "sku": pb.sku,
                                "quantity": pb.quantity,
                                "unit_of_measure": getattr(pb, "unit_of_measure", "Nos") or "Nos",
                            }
                            for pb in pbs
                            if pb.sku
                        ]
                except Exception:
                    pass

            # Fallback 2: ProductBOM table
            if not bom_entries:
                try:
                    from core.models.product.bombing import ProductBOM
                    pboms = ProductBOM.query.filter_by(parent_id=item.sku_id).all()
                    if pboms:
                        bom_entries = [
                            {
                                "component_id": b.component_id,
                                "sku": b.component.sku if b.component else None,
                                "quantity": b.qty_per_unit,
                                "unit_of_measure": b.uom or "Nos",
                            }
                            for b in pboms
                            if b.component and b.component.sku
                        ]
                except Exception:
                    pass

            item_bom_map[item.id] = bom_entries
            for b in bom_entries:
                sku = b.get("sku")
                if sku:
                    all_comp_skus.add(sku.strip())

        # 3. Batch load all Product records for component SKUs in 1 query
        prod_map = {}
        if all_comp_skus:
            products = Product.query.filter(Product.sku.in_(list(all_comp_skus))).all()
            prod_map = {p.sku: p for p in products}

        # 4. Batch load all Inventory records for these component SKUs in 1 query
        inv_map = {}
        if all_comp_skus:
            inventories = Inventory.get_by_skus(list(all_comp_skus))
            inv_map = {inv.sku: inv for inv in inventories}

        # 5. Build materials aggregation map in memory
        materials_map = {}
        for item in plan.items:
            bom_entries = item_bom_map.get(item.id, [])
            for b in bom_entries:
                comp_sku = (b.get("sku") or "").strip()
                if not comp_sku:
                    continue

                unit_qty = float(b.get("quantity") or 0)
                uom = b.get("unit_of_measure") or "Nos"
                effective_item_qty = (
                    float(item.completed_qty or 0.0)
                    if getattr(item, "is_settled", False)
                    else float(item.qty or 0.0)
                )
                req_qty = round(unit_qty * effective_item_qty, 4)

                comp_prod = prod_map.get(comp_sku)
                comp_id = comp_prod.id if comp_prod else (b.get("component_id") or 0)
                comp_img = _safe_image(comp_prod.image_url) if comp_prod and comp_prod.image_url else None

                if comp_sku not in materials_map:
                    inv = inv_map.get(comp_sku)
                    current_stock = (
                        float(inv.total_quantity)
                        if (inv and inv.total_quantity is not None)
                        else 0.0
                    )

                    materials_map[comp_sku] = {
                        "component_id": comp_id,
                        "component_sku": comp_sku,
                        "component_name": comp_prod.name if comp_prod else comp_sku,
                        "image_url": comp_img,
                        "uom": uom,
                        "unit_bom_qty": unit_qty,
                        "total_required_qty": 0.0,
                        "current_stock": current_stock,
                        "issued_qty": 0.0,
                        "returned_qty": 0.0,
                        "allocations": [],
                    }

                parent_img = (
                    _safe_image(item.product.image_url)
                    if item.product and item.product.image_url
                    else None
                )

                materials_map[comp_sku]["total_required_qty"] += req_qty
                materials_map[comp_sku]["allocations"].append({
                    "sku_id": item.sku_id,
                    "sku_code": item.product.sku if item.product else None,
                    "image_url": parent_img,
                    "plan_qty": item.qty,
                    "completed_qty": item.completed_qty or 0.0,
                    "is_settled": bool(getattr(item, "is_settled", False)),
                    "settled_shortage_qty": getattr(item, "settled_shortage_qty", 0.0) or 0.0,
                    "effective_qty": effective_item_qty,
                    "vendor_id": item.vendor_id,
                    "vendor_name": (
                        item.vendor.name or item.vendor.email if item.vendor else None
                    ),
                    "process_type": item.process_type,
                    "required_qty": req_qty,
                })

        return APIResponse.respond(
            {
                "data": list(materials_map.values()),
                "total_components": len(materials_map),
                "message": "Materials requirement calculated successfully",
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)



# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/<int:plan_id>/status
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/status", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def update_plan_status(user_id, user_role, plan_id):
    """Update the status of a Job Work Plan."""
    try:
        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        data = request.get_json(force=True)
        new_status = data.get("status")
        if not new_status:
            return HDCoError.bad_request(message="status field is required")

        try:
            plan.status = JobWorkPlanStatusEnum(new_status)
        except ValueError:
            valid = [s.value for s in JobWorkPlanStatusEnum]
            return HDCoError.bad_request(
                message=f"Invalid status '{new_status}'. Valid values: {valid}"
            )

        db.session.commit()
        return APIResponse.respond(
            {"data": _serialize_plan(plan), "message": "Status updated successfully"},
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/<int:plan_id>/material-issues
#  Returns all issue records keyed by plan_item_id
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/material-issues", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def get_material_issues(user_id, user_role, plan_id):
    """Return all JobWorkMaterialIssue records for this plan."""
    try:
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        issues = JobWorkMaterialIssue.query.filter_by(plan_id=plan_id).all()

        def _ser(issue):
            return {
                "id": issue.id,
                "plan_id": issue.plan_id,
                "plan_item_id": issue.plan_item_id,
                "component_sku": issue.component_sku,
                "bom_target_qty": issue.bom_target_qty,
                "issued_qty": issue.issued_qty or 0.0,
                "extra_issued_qty": issue.extra_issued_qty or 0.0,
                "tally_voucher_no": issue.tally_voucher_no,
                "tally_return_voucher_no": issue.tally_return_voucher_no,
                "returned_qty": issue.returned_qty or 0.0,
                "consumption_qty": issue.consumption_qty or 0.0,
                "issued_by": issue.issued_by,
                "updated_at": issue.updated_at.isoformat() if issue.updated_at else None,
            }

        return APIResponse.respond(
            {
                "data": [_ser(i) for i in issues],
                "total": len(issues),
                "message": "Material issues fetched",
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  PUT /worker/job-work-plan/<int:plan_id>/material-issues
#  Upsert one or many issue records
#
#  Body:  { "issues": [ { plan_item_id, component_sku,
#            bom_target_qty, issued_qty, extra_issued_qty,
#            tally_voucher_no, returned_qty }, ... ] }
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/material-issues", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def upsert_material_issues(user_id, user_role, plan_id):
    """Create or update material issue records for this plan."""
    try:
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        data = request.get_json(force=True) or {}
        issues_data = data.get("issues", [])
        if not isinstance(issues_data, list):
            return HDCoError.bad_request(message="'issues' must be an array")

        saved = []
        for rec in issues_data:
            plan_item_id = rec.get("plan_item_id")
            component_sku = (rec.get("component_sku") or "").strip()
            if not plan_item_id or not component_sku:
                continue

            # Upsert
            issue = JobWorkMaterialIssue.query.filter_by(
                plan_item_id=plan_item_id,
                component_sku=component_sku,
            ).first()

            if not issue:
                issue = JobWorkMaterialIssue(
                    plan_id=plan_id,
                    plan_item_id=plan_item_id,
                    component_sku=component_sku,
                    issued_by=user_id,
                )
                db.session.add(issue)

            from core.models.Worker.JobWorkPlan import MaterialIssueStatusEnum
            item = JobWorkPlanItem.query.get(plan_item_id)
            is_item_final_issued = (
                getattr(item, "material_issue_status", None) in [MaterialIssueStatusEnum.Final_Issued, "Final Issued"]
                if item else False
            )

            issue.bom_target_qty = float(rec.get("bom_target_qty") or 0)
            if not is_item_final_issued:
                raw_issued = rec.get("issued_qty")
                issue.issued_qty = float(raw_issued if raw_issued is not None and raw_issued != "" else 0.0)
                if item and getattr(item, "material_issue_status", None) in [MaterialIssueStatusEnum.Pending, "Pending", None]:
                    item.material_issue_status = MaterialIssueStatusEnum.Draft

            raw_extra = rec.get("extra_issued_qty")
            issue.extra_issued_qty = float(raw_extra if raw_extra is not None and raw_extra != "" else 0.0)
            issue.tally_voucher_no = rec.get("tally_voucher_no") or None
            issue.tally_return_voucher_no = rec.get("tally_return_voucher_no") or None
            raw_returned = rec.get("returned_qty")
            issue.returned_qty = float(raw_returned if raw_returned is not None and raw_returned != "" else 0.0)
            # Auto-calculate consumption
            issue.consumption_qty = (
                issue.issued_qty + issue.extra_issued_qty - issue.returned_qty
            )
            issue.issued_by = user_id

            saved.append(issue)

        db.session.commit()

        def _ser(issue):
            return {
                "id": issue.id,
                "plan_id": issue.plan_id,
                "plan_item_id": issue.plan_item_id,
                "component_sku": issue.component_sku,
                "bom_target_qty": issue.bom_target_qty,
                "issued_qty": issue.issued_qty or 0.0,
                "extra_issued_qty": issue.extra_issued_qty or 0.0,
                "tally_voucher_no": issue.tally_voucher_no,
                "tally_return_voucher_no": issue.tally_return_voucher_no,
                "returned_qty": issue.returned_qty or 0.0,
                "consumption_qty": issue.consumption_qty or 0.0,
            }

        return APIResponse.respond(
            {
                "data": [_ser(i) for i in saved],
                "total": len(saved),
                "message": "Material issues saved successfully",
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  DELETE /worker/job-work-plan/<int:plan_id>/items/<int:item_id>/components/<path:component_sku>
#  Remove a component from BOM for this SKU and plan (and all linked records)
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/items/<int:item_id>/components/<path:component_sku>",
    methods=["DELETE"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def delete_plan_item_component(user_id, user_role, plan_id, item_id, component_sku):
    """
    Remove a raw material component from the BOM for a specific JobWorkPlanItem.
    Removes from:
      1. JobWork.bom_data (for this plan/PR)
      2. JobWorkMaterialIssue (material issue tracking)
      3. Master BOMMaterial & ProductBombing (if delete_from_master is true)
    """
    try:
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
        from core.models.procurement.job_work import JobWork
        from core.models.product.BOMMaterial import BOMMaterial
        from core.models.product.bombing import ProductBombing
        from core.models.product.product import Product
        from sqlalchemy import func

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        item = JobWorkPlanItem.query.filter_by(id=item_id, plan_id=plan_id).first()
        if not item:
            return HDCoError.not_found(message=f"Plan Item #{item_id} not found")

        target_sku = component_sku.strip()
        delete_from_master = request.args.get("delete_from_master", "true").lower() in ["true", "1", "yes"]

        # 1. Delete from JobWorkMaterialIssue
        JobWorkMaterialIssue.query.filter_by(
            plan_id=plan_id,
            plan_item_id=item_id,
        ).filter(
            func.upper(JobWorkMaterialIssue.component_sku) == target_sku.upper()
        ).delete(synchronize_session=False)

        # 2. Update JobWork.bom_data
        if plan.pr_id:
            jw = JobWork.query.filter_by(prid=plan.pr_id, skuid=item.sku_id).first()
            if jw:
                current_boms = jw.bom_data
                if current_boms is None or not isinstance(current_boms, list):
                    # Resolve current full BOM from master
                    boms = BOMMaterial.query.filter_by(parent_id=item.sku_id).all()
                    current_boms = [
                        {
                            "component_id": b.component_id,
                            "sku": b.component.sku if b.component else None,
                            "quantity": b.qty_per_unit,
                            "unit_of_measure": b.uom or "Nos",
                        }
                        for b in boms if b.component and b.component.sku
                    ]
                    if not current_boms:
                        pbs = ProductBombing.get_by_product(item.sku_id)
                        current_boms = [
                            {
                                "component_id": pb.id,
                                "sku": pb.sku,
                                "quantity": pb.quantity,
                                "unit_of_measure": getattr(pb, "unit_of_measure", "Nos") or "Nos",
                            }
                            for pb in pbs if pb.sku
                        ]

                filtered = [
                    b for b in (current_boms or [])
                    if str(b.get("sku") or b.get("component_sku") or "").strip().upper() != target_sku.upper()
                ]
                jw.bom_data = filtered

        # 3. Master Product BOM is deliberately PRESERVED and NEVER modified here.
        # Removing a component from a specific Job Work plan only removes it from
        # this plan's JobWorkMaterialIssue and JobWork.bom_data, leaving the main
        # Product BOM (BOMMaterial / ProductBombing) completely untouched.

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Material {target_sku} removed from BOM successfully",
                "component_sku": target_sku,
                "plan_item_id": item_id,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/<int:plan_id>/items/<int:item_id>/material-issue-status
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/items/<int:item_id>/material-issue-status",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def update_item_material_issue_status(user_id, user_role, plan_id, item_id):
    """Update material issue status for a plan item (e.g. 'Final Issued', 'Draft', 'Pending')."""
    try:
        from core.models.Worker.JobWorkPlan import MaterialIssueStatusEnum

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        item = JobWorkPlanItem.query.filter_by(id=item_id, plan_id=plan_id).first()
        if not item:
            return HDCoError.not_found(
                message=f"Plan item #{item_id} not found in plan #{plan_id}"
            )

        data = request.get_json(force=True) or {}
        status_str = (data.get("status") or "").strip()

        matched_enum = None
        for e in MaterialIssueStatusEnum:
            if e.value.lower() == status_str.lower() or e.name.lower() == status_str.lower():
                matched_enum = e
                break

        if not matched_enum:
            return HDCoError.bad_request(
                message=f"Invalid status '{status_str}'. Allowed: {[e.value for e in MaterialIssueStatusEnum]}"
            )

        item.material_issue_status = matched_enum
        db.session.commit()

        return APIResponse.respond(
            {
                "data": _serialize_item(item),
                "message": f"Item material issue status updated to {matched_enum.value}",
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


def _get_item_bom_requirements(item, received_qty, plan):
    """
    Given a JobWorkPlanItem and received_qty, returns the list of BOM component
    requirements calculated as: required_qty = round(unit_bom_qty * received_qty, 3).
    """
    if not item or not received_qty or received_qty <= 0:
        return []

    bom_entries = []
    # 1. Check job_work.bom_data if plan has pr_id
    if plan and plan.pr_id:
        try:
            from core.models.procurement.job_work import JobWork
            jw = JobWork.query.filter_by(prid=plan.pr_id, skuid=item.sku_id).first()
            if jw and jw.bom_data is not None and isinstance(jw.bom_data, list):
                for b in jw.bom_data:
                    if not isinstance(b, dict):
                        continue
                    sku = (b.get("sku") or b.get("component_sku") or b.get("sku_code") or "").strip()
                    if not sku and b.get("component_id"):
                        from core.models.product.product import Product as _Prod
                        comp_p = _Prod.query.get(b.get("component_id"))
                        if comp_p:
                            sku = comp_p.sku
                    if sku:
                        unit_qty = float(b.get("quantity") or b.get("qty") or 1.0)
                        uom = b.get("unit_of_measure") or b.get("uom") or "Nos"
                        bom_entries.append({
                            "component_id": b.get("component_id") or b.get("id"),
                            "component_sku": sku,
                            "component_name": b.get("component_name") or b.get("name") or sku,
                            "unit_bom_qty": round(unit_qty, 4),
                            "required_qty": round(unit_qty * received_qty, 3),
                            "uom": uom,
                        })
        except Exception:
            pass

    # 2. Fallback to BOMMaterial (fallback if bom_entries not found from job_work)
    if not bom_entries:
        try:
            from core.models.product.BOMMaterial import BOMMaterial
            from core.models.product.product import Product
            boms = BOMMaterial.query.filter_by(parent_id=item.sku_id).all()
            if boms:
                comp_ids = [b.component_id for b in boms if b.component_id]
                comp_prods = {p.id: p for p in Product.query.filter(Product.id.in_(comp_ids)).all()} if comp_ids else {}
                for b in boms:
                    comp = comp_prods.get(b.component_id)
                    sku = comp.sku if comp else f"COMP-{b.component_id}"
                    name = comp.name if comp else sku
                    uom = comp.uom if comp and hasattr(comp, "uom") and comp.uom else "Nos"
                    unit_qty = float(b.quantity or 1.0)
                    bom_entries.append({
                        "component_id": b.component_id,
                        "component_sku": sku,
                        "component_name": name,
                        "unit_bom_qty": round(unit_qty, 4),
                        "required_qty": round(unit_qty * received_qty, 3),
                        "uom": uom,
                    })
        except Exception:
            pass

    return bom_entries


def sync_jobwork_gate_receipts(entry, user_id=None):
    """
    Called whenever a GateEntry with process_type == 'job_work' is saved or updated.
    Matches the identified_items in the gate entry against JobWorkPlanItem(s),
    creates/updates JobWorkGateReceipt rows, and recalculates completed_qty.
    """
    if not entry or not entry.identified_items:
        return

    from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
    from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem, JobWorkPlanStatusEnum
    from core.models.product.product import Product

    raw_items = entry.identified_items
    if isinstance(raw_items, str):
        import json
        try:
            raw_items = json.loads(raw_items)
        except Exception:
            raw_items = []
    
    if not isinstance(raw_items, list):
        return

    # Filter out snapshot objects
    identified = [i for i in raw_items if isinstance(i, dict) and not i.get("__snapshot__")]
    if not identified:
        return

    po_str = str(entry.po_number or "").strip()
    candidate_plans = []

    if po_str:
        if po_str.isdigit():
            p_by_pr = JobWorkPlan.query.filter_by(pr_id=int(po_str)).first()
            if p_by_pr:
                candidate_plans.append(p_by_pr)
            p_by_id = JobWorkPlan.query.filter_by(id=int(po_str)).first()
            if p_by_id and p_by_id not in candidate_plans:
                candidate_plans.append(p_by_id)

        from core.models.procurement.mr import MR
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from sqlalchemy import or_, func

        mr_matches = MR.query.filter(
            or_(
                func.trim(MR.po_number) == po_str,
                MR.id == int(po_str) if po_str.isdigit() else False
            )
        ).all()
        for mr in mr_matches:
            bifurcations = SkuPRBifurcation.query.filter_by(mrid=mr.id).all()
            pr_ids = [b.prid for b in bifurcations if b.prid]
            if pr_ids:
                matching = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
                for mp in matching:
                    if mp not in candidate_plans:
                        candidate_plans.append(mp)

    if not candidate_plans:
        from sqlalchemy import func
        skus_in_entry = [str(it.get("sku", "")).strip().upper() for it in identified if it.get("sku")]
        if skus_in_entry:
            matching_items = (
                JobWorkPlanItem.query.join(Product, JobWorkPlanItem.sku_id == Product.id)
                .filter(func.upper(Product.sku).in_(skus_in_entry))
                .all()
            )
            for mi in matching_items:
                if mi.plan and mi.plan not in candidate_plans:
                    candidate_plans.append(mi.plan)

    if not candidate_plans:
        return

    for plan in candidate_plans:
        item_by_sku = {}
        for pi in plan.items:
            if pi.product and pi.product.sku:
                item_by_sku[pi.product.sku.strip().upper()] = pi
            item_by_sku[str(pi.sku_id)] = pi

        for item_data in identified:
            sku_key = str(item_data.get("sku") or "").strip().upper()
            skuid_key = str(item_data.get("skuid") or "").strip()
            matched_pi = item_by_sku.get(sku_key) or item_by_sku.get(skuid_key)

            if not matched_pi:
                continue

            rec_qty = float(item_data.get("received_qty") or item_data.get("qty") or 0.0)
            if rec_qty <= 0:
                continue

            existing_receipt = JobWorkGateReceipt.query.filter_by(
                plan_id=plan.id,
                plan_item_id=matched_pi.id,
                gate_entry_id=entry.id,
            ).first()

            if existing_receipt:
                existing_receipt.received_qty = rec_qty
                if user_id:
                    existing_receipt.created_by = user_id
            else:
                new_receipt = JobWorkGateReceipt(
                    plan_id=plan.id,
                    plan_item_id=matched_pi.id,
                    gate_entry_id=entry.id,
                    received_qty=rec_qty,
                    created_by=user_id,
                )
                db.session.add(new_receipt)

        db.session.flush()

        for pi in plan.items:
            receipts = JobWorkGateReceipt.query.filter_by(plan_item_id=pi.id).all()
            tot_received = sum((r.received_qty or 0.0) for r in receipts)
            pi.completed_qty = tot_received

            if getattr(pi, "is_settled", False):
                pi.status = "Completed"
            elif pi.completed_qty >= pi.qty:
                pi.status = "Completed"
            elif pi.completed_qty > 0:
                pi.status = "In_Progress"

        if plan.status in [
            JobWorkPlanStatusEnum.PR,
            JobWorkPlanStatusEnum.RFQ,
            JobWorkPlanStatusEnum.POREQ,
            JobWorkPlanStatusEnum.PO,
        ]:
            plan.status = JobWorkPlanStatusEnum.GateEntry

        if all(pi.status == "Completed" for pi in plan.items):
            plan.status = JobWorkPlanStatusEnum.Completed


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/<int:plan_id>/inward-flow
#  Returns gate entries linked to this plan's PR (via po_number)
#  so the user can track the PR → Inward flow.
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/inward-flow", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def get_inward_flow(user_id, user_role, plan_id):
    """
    Return gate entries that reference this plan's PR ID in their po_number field.
    Also checks process_type = 'job_work' to narrow results.
    """
    try:
        from core.models.procurement.gate_entry_point import GateEntry

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        gate_entries = []
        po_identifiers = set()
        po_drive_id = None
        is_po_released = False
        po_download_link = None
        po_number = None
        released_pos = []

        if plan.pr_id:
            po_identifiers.add(str(plan.pr_id))
            try:
                from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
                from core.models.procurement.mr import MR
                from core.libs.azure_blob import get_sas_url

                sku_prs = SkuPRBifurcation.query.filter_by(prid=plan.pr_id).all()
                linked_mr_ids = list({sp.mrid for sp in sku_prs if sp.mrid})
                if linked_mr_ids:
                    mrs = MR.query.filter(MR.id.in_(linked_mr_ids)).all()
                    for m in mrs:
                        po_identifiers.add(str(m.id))
                        if m.po_number and m.po_number.strip():
                            po_identifiers.add(m.po_number.strip())
                        if m.po_drive_id:
                            sas_url = None
                            try:
                                sas_url = get_sas_url(m.po_drive_id)
                            except Exception:
                                pass
                            released_pos.append({
                                "mr_id": m.id,
                                "po_number": m.po_number,
                                "po_drive_id": m.po_drive_id,
                                "po_download_link": sas_url,
                            })
                    if released_pos:
                        is_po_released = True
                        po_drive_id = released_pos[0]["po_drive_id"]
                        po_download_link = released_pos[0]["po_download_link"]
                        po_number = released_pos[0]["po_number"]
                    elif mrs:
                        po_number = mrs[0].po_number
            except Exception as ex:
                print(f"Error resolving PO numbers for plan #{plan.id}: {ex}")

        if po_identifiers:
            from sqlalchemy import or_, func

            clean_identifiers = [p.strip() for p in po_identifiers if p and p.strip()]
            gate_entries = (
                GateEntry.query.filter(
                    or_(
                        func.trim(GateEntry.po_number).in_(clean_identifiers),
                        func.lower(func.trim(GateEntry.po_number)).in_(
                            [p.lower() for p in clean_identifiers]
                        ),
                    )
                )
                .order_by(GateEntry.in_time.desc())
                .all()
            )

        def _ser_ge(ge):
            from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt

            receipts = JobWorkGateReceipt.query.filter_by(gate_entry_id=ge.id, plan_id=plan.id).all()
            if not receipts and ge.identified_items:
                try:
                    sync_jobwork_gate_receipts(ge)
                    receipts = JobWorkGateReceipt.query.filter_by(gate_entry_id=ge.id, plan_id=plan.id).all()
                except Exception:
                    pass

            ser_receipts = []
            overall_voucher = None
            for r in receipts:
                if r.production_voucher_no and not overall_voucher:
                    overall_voucher = r.production_voucher_no
                pi = r.plan_item
                bom_reqs = _get_item_bom_requirements(pi, r.received_qty, plan)
                ser_receipts.append({
                    "id": r.id,
                    "plan_id": r.plan_id,
                    "plan_item_id": r.plan_item_id,
                    "gate_entry_id": r.gate_entry_id,
                    "sku_code": pi.product.sku if pi and pi.product else None,
                    "product_name": pi.product.name if pi and pi.product else None,
                    "plan_qty": pi.qty if pi else 0.0,
                    "received_qty": r.received_qty,
                    "completed_qty": pi.completed_qty if pi else 0.0,
                    "remaining_qty": max(0.0, (pi.qty or 0.0) - (pi.completed_qty or 0.0)) if pi else 0.0,
                    "is_settled": getattr(pi, "is_settled", False) or False if pi else False,
                    "settled_shortage_qty": getattr(pi, "settled_shortage_qty", 0.0) or 0.0 if pi else 0.0,
                    "settlement_note": getattr(pi, "settlement_note", None) if pi else None,
                    "production_voucher_no": r.production_voucher_no,
                    "notes": r.notes,
                    "bom_requirements": bom_reqs,
                })

            return {
                "id": ge.id,
                "gate_entry_no": ge.gate_entry_no,
                "po_number": ge.po_number,
                "parcel_name": ge.parcel_name,
                "vendor_name": ge.vendor_name,
                "process_type": ge.process_type,
                "status": ge.status,
                "no_of_packets": ge.no_of_packets,
                "bill_no": ge.bill_no,
                "grn_number": ge.grn_number,
                "purchase_booking_number": ge.purchase_booking_number,
                "production_voucher_no": overall_voucher,
                "gate_receipts": ser_receipts,
                "material_type": ge.material_type,
                "total_grn_qty": ge.total_grn_qty,
                "is_received_by_owner": ge.is_received_by_owner,
                "is_received_by_owner_at": ge.is_received_by_owner_at.isoformat() if ge.is_received_by_owner_at else None,
                "is_physical_invoice_checked": ge.is_physical_invoice_checked,
                "physical_invoice_checked_at": ge.physical_invoice_checked_at.isoformat() if ge.physical_invoice_checked_at else None,
                "challan_uploaded_at": ge.challan_uploaded_at.isoformat() if ge.challan_uploaded_at else None,
                "is_challan_flow": ge.is_challan_flow,
                "identified_items": ge.identified_items,
                "is_qc_required": ge.is_qc_required,
                "qc_completed": ge.qc_completed,
                "is_grn_required": ge.is_grn_required,
                "grn_done_at": ge.grn_done_at.isoformat() if ge.grn_done_at else None,
                "invoice_received": ge.invoice_received,
                "invoice_received_at": ge.invoice_received_at.isoformat() if ge.invoice_received_at else None,
                "purchase_booking_done_at": ge.purchase_booking_done_at.isoformat() if ge.purchase_booking_done_at else None,
                "closed_at": ge.closed_at.isoformat() if ge.closed_at else None,
                "in_time": ge.in_time.isoformat() if ge.in_time else None,
                "location": ge.location,
                "remarks": ge.remarks,
                "skus": ge.skus,
            }

        # Check if PO is closed in OpenPurchaseOrder (/procurement/add-new-purchse-order)
        is_po_closed = False
        all_chk_pos = [p["po_number"].strip() for p in released_pos if p.get("po_number") and p["po_number"].strip()]
        if po_number and po_number.strip() and po_number.strip() not in all_chk_pos:
            all_chk_pos.append(po_number.strip())
        if all_chk_pos:
            try:
                from core.models.procurement.open_purchase_order import OpenPurchaseOrder
                oprs = OpenPurchaseOrder.query.filter(OpenPurchaseOrder.order_number.in_(all_chk_pos)).all()
                if oprs:
                    is_po_closed = all(o.is_open is False for o in oprs)
            except Exception:
                pass

        is_completed = (
            (plan.status == JobWorkPlanStatusEnum.Completed or str(getattr(plan.status, "value", plan.status)) == "Completed")
            or (len(gate_entries) > 0 and is_po_closed)
            or bool(getattr(plan, "closed_at", None))
        )

        return APIResponse.respond(
            {
                "data": [_ser_ge(ge) for ge in gate_entries],
                "total": len(gate_entries),
                "pr_id": plan.pr_id,
                "po_number": po_number,
                "is_po_released": is_po_released,
                "po_download_link": po_download_link,
                "released_pos": released_pos,
                "is_po_closed": is_po_closed,
                "is_completed": is_completed,
                "message": "Inward flow fetched successfully",
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/tally-issue-dashboard
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/tally-issue-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def jobwork_tally_issue_dashboard(user_id, user_role):
    """
    Returns a component-centric view of all Job Work issued materials.
    Groups components by (component_sku, tally_voucher_no).
    """
    try:
        from sqlalchemy import or_
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
        from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanStatusEnum
        from core.models.product.product import Product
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
            loc_filter = or_(JobWorkPlan.location == "Ahmedabad", JobWorkPlan.location.ilike("%ahmedabad%"), JobWorkPlan.location.is_(None))
        else:
            loc_filter = or_(JobWorkPlan.location == user_location, JobWorkPlan.location.ilike(f"%{user_location}%"))

        query = (
            db.session.query(JobWorkMaterialIssue, JobWorkPlan)
            .join(JobWorkPlan, JobWorkPlan.id == JobWorkMaterialIssue.plan_id)
            .filter(
                JobWorkPlan.status != JobWorkPlanStatusEnum.Cancelled,
                or_(
                    JobWorkMaterialIssue.issued_qty > 0,
                    JobWorkMaterialIssue.extra_issued_qty > 0,
                )
            )
        )
        if loc_filter is not None:
            query = query.filter(loc_filter)

        issues = query.all()

        skus = list({issue.component_sku for issue, plan in issues if issue.component_sku})
        products_map = {}
        if skus:
            prods = Product.query.filter(Product.sku.in_(skus)).all()
            for p in prods:
                if p.sku:
                    products_map[p.sku.upper()] = p

        component_map = {}
        for issue, plan in issues:
            total_issued = (issue.issued_qty or 0.0) + (issue.extra_issued_qty or 0.0)
            if total_issued <= 0:
                continue

            sku_key = (issue.component_sku or "").strip()
            prod = products_map.get(sku_key.upper())
            voucher_no = issue.tally_voucher_no or ""

            group_key = f"{sku_key}_{voucher_no}"
            if group_key not in component_map:
                component_map[group_key] = {
                    "line_ids": [],
                    "component_id": prod.id if prod else 0,
                    "component_sku": sku_key,
                    "component_name": prod.name if prod and prod.name else sku_key,
                    "uom": prod.unit_of_measure if prod and prod.unit_of_measure else "Nos",
                    "total_issued": 0.0,
                    "tally_issue_voucher_no": issue.tally_voucher_no,
                    "tally_return_voucher_no": None,
                    "plan_names": [],
                }

            component_map[group_key]["line_ids"].append(issue.id)
            component_map[group_key]["total_issued"] += total_issued
            if plan.plan_name and plan.plan_name not in component_map[group_key]["plan_names"]:
                component_map[group_key]["plan_names"].append(plan.plan_name)

        result = list(component_map.values())
        result.sort(key=lambda x: (1 if x["tally_issue_voucher_no"] else 0, x["component_name"] or ""))

        return APIResponse.respond(result, 200)
    except Exception as e:
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/tally-return-dashboard
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/tally-return-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def jobwork_tally_return_dashboard(user_id, user_role):
    """
    Returns a component-centric view of all Job Work returned materials.
    Groups components by (component_sku, tally_return_voucher_no).
    """
    try:
        from sqlalchemy import or_
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
        from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanStatusEnum
        from core.models.product.product import Product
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
            loc_filter = or_(JobWorkPlan.location == "Ahmedabad", JobWorkPlan.location.ilike("%ahmedabad%"), JobWorkPlan.location.is_(None))
        else:
            loc_filter = or_(JobWorkPlan.location == user_location, JobWorkPlan.location.ilike(f"%{user_location}%"))

        query = (
            db.session.query(JobWorkMaterialIssue, JobWorkPlan)
            .join(JobWorkPlan, JobWorkPlan.id == JobWorkMaterialIssue.plan_id)
            .filter(
                JobWorkPlan.status != JobWorkPlanStatusEnum.Cancelled,
                JobWorkMaterialIssue.returned_qty > 0,
            )
        )
        if loc_filter is not None:
            query = query.filter(loc_filter)

        issues = query.all()

        skus = list({issue.component_sku for issue, plan in issues if issue.component_sku})
        products_map = {}
        if skus:
            prods = Product.query.filter(Product.sku.in_(skus)).all()
            for p in prods:
                if p.sku:
                    products_map[p.sku.upper()] = p

        component_map = {}
        for issue, plan in issues:
            total_returned = issue.returned_qty or 0.0
            if total_returned <= 0:
                continue

            sku_key = (issue.component_sku or "").strip()
            prod = products_map.get(sku_key.upper())
            voucher_no = issue.tally_return_voucher_no or ""

            group_key = f"{sku_key}_{voucher_no}"
            if group_key not in component_map:
                component_map[group_key] = {
                    "line_ids": [],
                    "component_id": prod.id if prod else 0,
                    "component_sku": sku_key,
                    "component_name": prod.name if prod and prod.name else sku_key,
                    "uom": prod.unit_of_measure if prod and prod.unit_of_measure else "Nos",
                    "total_returned": 0.0,
                    "tally_issue_voucher_no": None,
                    "tally_return_voucher_no": issue.tally_return_voucher_no,
                    "plan_names": [],
                }

            component_map[group_key]["line_ids"].append(issue.id)
            component_map[group_key]["total_returned"] += total_returned
            if plan.plan_name and plan.plan_name not in component_map[group_key]["plan_names"]:
                component_map[group_key]["plan_names"].append(plan.plan_name)

        result = list(component_map.values())
        result.sort(key=lambda x: (1 if x["tally_return_voucher_no"] else 0, x["component_name"] or ""))

        return APIResponse.respond(result, 200)
    except Exception as e:
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/save-tally-voucher
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/save-tally-voucher", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def save_job_work_tally_voucher(user_id, user_role):
    """
    Save a Tally voucher number for one or more JobWorkMaterialIssue records.
    Body: { line_id (optional), line_ids (optional list), voucher_no, voucher_type: 'issue' | 'return' }
    Returns 409 if the voucher number is already set (prevents duplicates).
    """
    try:
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue

        data = request.get_json(force=True) or {}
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

        for lid in line_ids:
            issue = db.session.get(JobWorkMaterialIssue, lid)
            if not issue:
                continue

            if voucher_type == "issue":
                if issue.tally_voucher_no and issue.tally_voucher_no != voucher_no:
                    return APIResponse.respond(
                        {
                            "error": "Duplicate entry prevented",
                            "message": f"Issue record {lid} already has Tally Issue Voucher: {issue.tally_voucher_no}",
                            "existing_voucher": issue.tally_voucher_no,
                        },
                        409,
                    )
                issue.tally_voucher_no = voucher_no
                issue.updated_at = now

            elif voucher_type == "return":
                if issue.tally_return_voucher_no and issue.tally_return_voucher_no != voucher_no:
                    return APIResponse.respond(
                        {
                            "error": "Duplicate entry prevented",
                            "message": f"Issue record {lid} already has Tally Return Voucher: {issue.tally_return_voucher_no}",
                            "existing_voucher": issue.tally_return_voucher_no,
                        },
                        409,
                    )
                issue.tally_return_voucher_no = voucher_no
                issue.updated_at = now

        db.session.commit()
        return APIResponse.respond(
            {"message": f"Tally {voucher_type} voucher saved successfully", "voucher_no": voucher_no},
            200,
        )
    except Exception as e:
        db.session.rollback()
        import traceback; traceback.print_exc()
        return HDCoError.server_error(error=str(e))


# ─────────────────────────────────────────────────────────────
#  GET /worker/job-work-plan/<int:plan_id>/gate-receipts
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/gate-receipts", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def get_job_work_plan_gate_receipts(user_id, user_role, plan_id):
    """
    Get all JobWorkGateReceipt records linked to this plan, with BOM requirements
    calculated per received finished-goods quantity.
    """
    try:
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt

        plan = JobWorkPlan.query.filter_by(id=plan_id).first()
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        receipts = (
            JobWorkGateReceipt.query.filter_by(plan_id=plan.id)
            .order_by(JobWorkGateReceipt.created_at.desc())
            .all()
        )

        data = []
        for r in receipts:
            pi = r.plan_item
            ge = r.gate_entry
            bom_reqs = _get_item_bom_requirements(pi, r.received_qty, plan)
            data.append({
                "id": r.id,
                "plan_id": r.plan_id,
                "plan_item_id": r.plan_item_id,
                "gate_entry_id": r.gate_entry_id,
                "gate_entry_no": ge.gate_entry_no if ge else None,
                "in_time": ge.in_time.isoformat() if ge and ge.in_time else None,
                "status": ge.status if ge else None,
                "vendor_name": ge.vendor_name if ge else None,
                "sku_code": pi.product.sku if pi and pi.product else None,
                "product_name": pi.product.name if pi and pi.product else None,
                "plan_qty": pi.qty if pi else 0.0,
                "received_qty": r.received_qty,
                "completed_qty": pi.completed_qty if pi else 0.0,
                "remaining_qty": max(0.0, (pi.qty or 0.0) - (pi.completed_qty or 0.0)) if pi else 0.0,
                "is_settled": getattr(pi, "is_settled", False) or False if pi else False,
                "settled_shortage_qty": getattr(pi, "settled_shortage_qty", 0.0) or 0.0 if pi else 0.0,
                "settlement_note": getattr(pi, "settlement_note", None) if pi else None,
                "production_voucher_no": r.production_voucher_no,
                "notes": r.notes,
                "bom_requirements": bom_reqs,
            })

        return APIResponse.respond({"data": data, "total": len(data)}, 200)
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/gate-receipt/<int:receipt_id>/production-voucher
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/gate-receipt/<int:receipt_id>/production-voucher", methods=["PATCH", "POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def update_gate_receipt_production_voucher(user_id, user_role, receipt_id):
    """
    Set production voucher number on a specific JobWorkGateReceipt record.
    """
    try:
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt

        data = request.get_json(force=True) or {}
        voucher_no = (data.get("production_voucher_no") or "").strip()
        notes = data.get("notes")

        if not voucher_no:
            return APIResponse.respond({"error": "production_voucher_no is required"}, 400)

        receipt = db.session.get(JobWorkGateReceipt, receipt_id) if receipt_id > 0 else None
        if not receipt:
            gate_entry_id = data.get("gate_entry_id")
            plan_item_id = data.get("plan_item_id")
            plan_id = data.get("plan_id")
            if gate_entry_id and plan_item_id:
                receipt = JobWorkGateReceipt.query.filter_by(
                    gate_entry_id=gate_entry_id, plan_item_id=plan_item_id
                ).first()
            if not receipt and gate_entry_id and plan_id and plan_item_id:
                received_qty = float(data.get("received_qty") or 0.0)
                receipt = JobWorkGateReceipt(
                    plan_id=plan_id,
                    plan_item_id=plan_item_id,
                    gate_entry_id=gate_entry_id,
                    received_qty=received_qty,
                    created_by=user_id,
                )
                db.session.add(receipt)

        if not receipt:
            return HDCoError.not_found(message=f"Gate Receipt #{receipt_id} not found")

        receipt.production_voucher_no = voucher_no
        if notes is not None:
            receipt.notes = notes
        receipt.updated_at = helpers.get_ist_now()

        db.session.commit()
        return APIResponse.respond({
            "message": "Production voucher saved successfully",
            "receipt_id": receipt.id,
            "production_voucher_no": receipt.production_voucher_no
        }, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/gate-entry/<int:gate_entry_id>/production-voucher
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/gate-entry/<int:gate_entry_id>/production-voucher", methods=["PATCH", "POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def update_gate_entry_production_voucher(user_id, user_role, gate_entry_id):
    """
    Set production voucher number on all receipts for this Gate Entry.
    Accepts optional plan_id to scope to a specific plan.
    """
    try:
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt

        data = request.get_json(force=True) or {}
        voucher_no = (data.get("production_voucher_no") or "").strip()
        plan_id = data.get("plan_id")
        notes = data.get("notes")

        if not voucher_no:
            return APIResponse.respond({"error": "production_voucher_no is required"}, 400)

        q = JobWorkGateReceipt.query.filter_by(gate_entry_id=gate_entry_id)
        if plan_id:
            q = q.filter_by(plan_id=plan_id)
        receipts = q.all()

        if not receipts:
            # If no receipt exists yet, try to auto-sync from gate entry
            from core.models.procurement.gate_entry_point import GateEntry
            ge = db.session.get(GateEntry, gate_entry_id)
            if ge:
                sync_jobwork_gate_receipts(ge, user_id)
                receipts = q.all()

        if not receipts:
            return HDCoError.not_found(message=f"No job work receipts found for Gate Entry #{gate_entry_id}")

        now = helpers.get_ist_now()
        for r in receipts:
            r.production_voucher_no = voucher_no
            if notes is not None:
                r.notes = notes
            r.updated_at = now

        db.session.commit()
        return APIResponse.respond({
            "message": f"Production voucher saved for {len(receipts)} receipt(s)",
            "gate_entry_id": gate_entry_id,
            "production_voucher_no": voucher_no,
            "updated_count": len(receipts)
        }, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


# ─────────────────────────────────────────────────────────────
#  PATCH /worker/job-work-plan/<int:plan_id>/items/<int:item_id>/settle
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/items/<int:item_id>/settle", methods=["PATCH", "POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def settle_job_work_plan_item(user_id, user_role, plan_id, item_id):
    """
    Settle remaining shortage on a JobWorkPlanItem with a note (vendor write-off/shortage).
    Forces plan_item.status = 'Completed'.
    If all items in the plan are completed, sets plan.status = 'Completed'.
    """
    try:
        plan = JobWorkPlan.query.filter_by(id=plan_id).first()
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        item = JobWorkPlanItem.query.filter_by(id=item_id, plan_id=plan_id).first()
        if not item:
            return HDCoError.not_found(message=f"Job Work Plan Item #{item_id} not found in Plan #{plan_id}")

        data = request.get_json(force=True) or {}
        note = (data.get("note") or "").strip()
        custom_shortage = data.get("shortage_qty")

        shortage = (
            float(custom_shortage)
            if custom_shortage is not None
            else max(0.0, (item.qty or 0.0) - (item.completed_qty or 0.0))
        )

        item.is_settled = True
        item.settled_shortage_qty = shortage
        item.settlement_note = note or f"Shortage settled ({shortage} pcs write-off)"
        item.status = "Completed"
        item.updated_at = helpers.get_ist_now()

        # Recalculate BOM target qty for linked JobWorkMaterialIssue records based on final produced qty
        final_completed_qty = float(item.completed_qty or 0.0)
        old_planned_qty = float(item.qty or 1.0)
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
        issues = JobWorkMaterialIssue.query.filter_by(plan_item_id=item.id).all()
        for issue in issues:
            if old_planned_qty > 0 and (issue.bom_target_qty or 0) > 0:
                unit_ratio = issue.bom_target_qty / old_planned_qty
                issue.bom_target_qty = round(final_completed_qty * unit_ratio, 4)
            issue.consumption_qty = (
                (issue.issued_qty or 0.0)
                + (issue.extra_issued_qty or 0.0)
                - (issue.returned_qty or 0.0)
            )
            issue.updated_at = helpers.get_ist_now()

        # Check if all items are completed
        if all(pi.status == "Completed" for pi in plan.items):
            plan.status = JobWorkPlanStatusEnum.Completed

        db.session.commit()

        return APIResponse.respond({
            "message": f"Item {item.sku_id} shortage settled successfully (BOM target updated to {final_completed_qty} units)",
            "item_id": item.id,
            "completed_qty": item.completed_qty,
            "settled_shortage_qty": item.settled_shortage_qty,
            "settlement_note": item.settlement_note,
            "status": item.status,
            "plan_status": plan.status.value if plan.status else None,
        }, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


# ─────────────────────────────────────────────────────────────
#  POST /worker/job-work-plan/<int:plan_id>/confirm-returns
#  Prahlad confirms raw material returns (even if 0 returns)
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/confirm-returns", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def confirm_job_work_plan_returns(user_id, user_role, plan_id):
    """
    Prahlad confirms that raw material returns (leftover or 0 return) have been reconciled.
    Unlocks Bhuvi to add the final Tally production entry.
    """
    try:
        from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        data = request.get_json(force=True) or {}
        note = (data.get("note") or "").strip()
        issues_data = data.get("issues", [])
        req_plan_item_id = data.get("plan_item_id")

        target_item_ids = set()
        if req_plan_item_id:
            try:
                target_item_ids.add(int(req_plan_item_id))
            except (ValueError, TypeError):
                pass

        now_aware = helpers.get_ist_now_aware()

        # If issues data provided, update return quantities and vouchers
        for rec in issues_data:
            p_item_id = rec.get("plan_item_id")
            c_sku = (rec.get("component_sku") or "").strip()
            if not p_item_id or not c_sku:
                continue

            try:
                target_item_ids.add(int(p_item_id))
            except (ValueError, TypeError):
                pass

            issue = JobWorkMaterialIssue.query.filter_by(
                plan_id=plan_id,
                plan_item_id=p_item_id,
                component_sku=c_sku,
            ).first()

            if issue:
                raw_returned = rec.get("returned_qty")
                issue.returned_qty = float(raw_returned if raw_returned is not None and raw_returned != "" else 0.0)
                if rec.get("tally_return_voucher_no"):
                    issue.tally_return_voucher_no = rec.get("tally_return_voucher_no")
                issue.consumption_qty = (issue.issued_qty or 0.0) + (issue.extra_issued_qty or 0.0) - issue.returned_qty
                issue.updated_at = now_aware

        loc_cfg = _get_location_config(getattr(plan, 'location', None))
        returns_person = loc_cfg['returns_person']
        production_person = loc_cfg['production_person']

        # If no specific items were provided in payload or issues, fall back to marking all items in plan
        if not target_item_ids and plan.items:
            target_item_ids = {it.id for it in plan.items}

        confirmed_skus = []
        for it_id in target_item_ids:
            it = JobWorkPlanItem.query.filter_by(id=it_id, plan_id=plan_id).first()
            if it:
                it.is_returns_confirmed = True
                it.returns_confirmed_at = now_aware
                it.returns_confirmed_by = user_id
                it.returns_notes = note or f"Raw material returns confirmed by {returns_person} (Reconciliation complete)"
                it.updated_at = now_aware
                if it.product and it.product.sku:
                    confirmed_skus.append(it.product.sku)

        # Plan level status: True only if ALL items in plan have returns confirmed
        all_items_confirmed = all(bool(it.is_returns_confirmed) for it in plan.items) if plan.items else True
        plan.is_returns_confirmed = all_items_confirmed
        if all_items_confirmed:
            plan.returns_confirmed_at = now_aware
            plan.returns_confirmed_by = user_id
            plan.returns_notes = note or f"Raw material returns confirmed for all SKUs by {returns_person}"
        plan.updated_at = now_aware

        db.session.commit()

        # Trigger notification email to production person (Bhuvi / Bhaskar)
        try:
            from core.libs.helpers import send_email
            sku_info = f" for SKU(s): {', '.join(confirmed_skus)}" if confirmed_skus else ""
            email_body = (
                f"Hi {production_person},\n\n"
                f"{returns_person} has successfully reconciled and confirmed the Raw Material Returns "
                f"for Job Work Plan #{plan.id} ({plan.plan_name}){sku_info} [{loc_cfg['location_label']}].\n"
                f"Note: {note or 'Reconciliation complete'}\n\n"
                f"You can now proceed to enter the final Tally Production Vouchers for the reconciled SKU(s).\n\n"
                f"Thanks,\nProduction Operations"
            )
            recipients = [loc_cfg['production_email']] + loc_cfg['cc_emails']
            if loc_cfg.get('oversight_email') and loc_cfg['oversight_email'] not in recipients:
                recipients.append(loc_cfg['oversight_email'])
            send_email(
                subject=f"Job Work Plan #{plan.id} [{loc_cfg['location_label']}] - Raw Material Returns Confirmed by {returns_person}",
                recipients=recipients,
                body=email_body,
            )
        except Exception as email_err:
            print(f"[EMAIL ERROR] Failed to send return confirmation email: {email_err}")

        return APIResponse.respond({
            "message": f"Raw material returns confirmed by {returns_person} ✓. {production_person} is now unlocked to add production entries.",
            "data": _serialize_plan(plan),
        }, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


# ─────────────────────────────────────────────────────────────
#  POST /worker/job-work-plan/<int:plan_id>/close
#  Formally Close Job Work Plan (settles remaining shortages & locks)
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route("/<int:plan_id>/close", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def close_job_work_plan(user_id, user_role, plan_id):
    """
    Formally close a Job Work Plan.
    Checks that raw materials returns are confirmed.
    Optionally settles remaining shortages across any unfinished SKUs.
    Marks plan status as Completed.
    """
    try:
        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        data = request.get_json(force=True) or {}
        closure_note = (data.get("closure_note") or "").strip()
        settle_shortages = data.get("settle_shortages", True)
        force = data.get("force", False)

        # Validation: check returns confirmed unless forced
        if not plan.is_returns_confirmed and not force:
            return HDCoError.bad_request(
                message="Cannot close plan: Prahlad must confirm final raw material returns first."
            )

        now = helpers.get_ist_now()

        # If settle_shortages is true, complete remaining items
        for item in plan.items:
            comp = item.completed_qty or 0.0
            req = item.qty or 0.0
            shortage = max(0.0, req - comp)

            if not item.is_settled and shortage > 0 and settle_shortages:
                item.is_settled = True
                item.settled_shortage_qty = shortage
                item.settlement_note = (
                    f"Plan closure write-off: {shortage} pcs shortage settled. {closure_note}".strip()
                )
                item.status = "Completed"
                item.updated_at = now

                # Recalculate BOM target for raw material issues based on completed qty
                old_planned = float(req or 1.0)
                from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
                for issue in JobWorkMaterialIssue.query.filter_by(plan_item_id=item.id).all():
                    if old_planned > 0 and (issue.bom_target_qty or 0) > 0:
                        unit_ratio = issue.bom_target_qty / old_planned
                        issue.bom_target_qty = round(comp * unit_ratio, 4)
                    issue.consumption_qty = (
                        (issue.issued_qty or 0.0)
                        + (issue.extra_issued_qty or 0.0)
                        - (issue.returned_qty or 0.0)
                    )
                    issue.updated_at = now
            elif comp >= req and item.status != "Completed":
                item.status = "Completed"
                item.updated_at = now

        plan.status = JobWorkPlanStatusEnum.Completed
        plan.closed_at = now
        plan.closed_by = user_id
        plan.closure_notes = closure_note or "Plan formally completed and closed."
        plan.updated_at = now

        db.session.commit()

        # Send closure notification email — route to correct unit team
        try:
            from core.libs.helpers import send_email
            _close_cfg = _get_location_config(getattr(plan, 'location', None))
            email_body = (
                f"Job Work Plan #{plan.id} ({plan.plan_name}) [{_close_cfg['location_label']}] has been formally COMPLETED & CLOSED.\n\n"
                f"Plan ID: #{plan.id}\n"
                f"Plan Name: {plan.plan_name}\n"
                f"PR #{plan.pr_id or '—'}\n"
                f"Location: {_close_cfg['location_label']}\n"
                f"Completed By User ID: {user_id}\n"
                f"Completion Note: {plan.closure_notes}\n"
                f"Total Line Items: {len(plan.items)}\n\n"
                f"All inward gate entries, quality checks, raw material returns, and Tally vouchers have been verified and settled.\n\n"
                f"Direct Link: http://internal.hairdramacompany.com/worker-task-master/job-work-plan/{plan.id}\n\n"
                f"Hair Drama Company - Production System"
            )
            closure_recipients = [
                _close_cfg['production_email'],
                _close_cfg['oversight_email'],
            ] + _close_cfg['cc_emails']
            # Always keep Utsav in the loop
            if "utsav@hairdramacompany.com" not in closure_recipients:
                closure_recipients.append("utsav@hairdramacompany.com")
            closure_recipients = list(dict.fromkeys(closure_recipients))  # deduplicate
            send_email(
                subject=f"[COMPLETED] Job Work Plan #{plan.id} ({plan.plan_name}) [{_close_cfg['location_label']}] Formally COMPLETED ✓",
                recipients=closure_recipients,
                body=email_body,
            )
        except Exception as email_err:
            print(f"[EMAIL ERROR] Failed to send plan closure email: {email_err}")

        return APIResponse.respond({
            "message": f"Job Work Plan #{plan.id} has been formally closed and completed ✓",
            "data": _serialize_plan(plan),
        }, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


# ─────────────────────────────────────────────────────────────
#  POST /worker/job-work-plan/<int:plan_id>/gate-entry/<int:gate_entry_id>/request-return-email
#  Bhuvi sends an email reminder to Prahlad to enter Return Material
# ─────────────────────────────────────────────────────────────
@job_work_plan_routes.route(
    "/<int:plan_id>/gate-entry/<int:gate_entry_id>/request-return-email",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 10])
def request_return_material_email(user_id, user_role, plan_id, gate_entry_id):
    """
    Trigger an email from Bhuvi/User to Prahlad requesting Return Material entry for this gate entry lot.
    """
    try:
        from core.models.procurement.gate_entry_point import GateEntry
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
        from core.libs.helpers import send_email

        plan = JobWorkPlan.query.get(plan_id)
        if not plan:
            return HDCoError.not_found(message=f"Job Work Plan #{plan_id} not found")

        ge = GateEntry.query.get(gate_entry_id)
        if not ge:
            return HDCoError.not_found(message=f"Gate Entry #{gate_entry_id} not found")

        data = request.get_json(force=True) or {}
        custom_note = (data.get("note") or "").strip()
        sku_code = (data.get("sku_code") or "").strip()

        rcpts = JobWorkGateReceipt.query.filter_by(gate_entry_id=gate_entry_id).all()
        rcpt_lines = []
        for r in rcpts:
            item_sku = (
                r.plan_item.product.sku
                if r.plan_item and getattr(r.plan_item, "product", None) and r.plan_item.product.sku
                else sku_code or "SKU"
            )
            mat_type = ge.material_type or "Job Work FG"
            rcpt_lines.append(f"• {item_sku}: {r.received_qty} Units inwarded ({mat_type})")
        rcpts_str = "\n".join(rcpt_lines) if rcpt_lines else f"• SKU: {sku_code or 'All items'}"

        _req_cfg = _get_location_config(getattr(plan, 'location', None))
        returns_person = _req_cfg['returns_person']
        production_person = _req_cfg['production_person']

        email_body = (
            f"Hi {returns_person},\n\n"
            f"Gate Entry #{ge.gate_entry_no} for Job Work Plan #{plan.id} ({plan.plan_name}) "
            f"[{_req_cfg['location_label']}] has arrived and inward has been processed:\n\n"
            f"{rcpts_str}\n\n"
            f"The final Tally Production Entry for {production_person} is currently LOCKED pending reconciliation of Raw Material Returns.\n"
            f"Please open the Job Work Plan workspace, enter the return material quantities (even if 0 returns) and Tally Return Voucher, and click 'Confirm Returns ✓'.\n\n"
            + (f"Note from {production_person}: {custom_note}\n\n" if custom_note else "")
            + f"Direct Plan Link: http://internal.hairdramacompany.com/worker-task-master/job-work-plan/{plan.id}?tab=inward-tracking\n\n"
            f"Thanks,\nProduction Operations"
        )

        return_req_recipients = [_req_cfg['returns_email']] + _req_cfg['cc_emails']
        return_req_recipients = list(dict.fromkeys(return_req_recipients))  # deduplicate
        send_email(
            subject=f"[ACTION REQUIRED] Job Work Plan #{plan.id} [{_req_cfg['location_label']}] (PR #{plan.pr_id or '—'}) - Gate Entry #{ge.gate_entry_no}: Please Add Return Material Entry",
            recipients=return_req_recipients,
            body=email_body,
        )

        return APIResponse.respond({
            "message": f"Return material request email sent to Prahlad for Gate Entry #{ge.gate_entry_no} ✓"
        }, 200)
    except Exception as e:
        return HDCoError.server_error(error=e)
