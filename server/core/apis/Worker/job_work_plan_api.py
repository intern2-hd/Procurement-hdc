from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers

from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem, JobWorkPlanStatusEnum

job_work_plan_routes = Blueprint("job_work_plan_routes", __name__)


def _serialize_plan(plan: JobWorkPlan) -> dict:
    """Serialize a JobWorkPlan and its items to a dict."""
    is_locked = False
    if plan.pr_id:
        from core.models.procurement.pr import PR
        pr = PR.query.filter(PR.id == plan.pr_id).populate_existing().first()
        if pr and (pr.pr_approved_by or pr.pr_approved_date or pr.pr_reviewed_by or pr.pr_reviewed_date):
            is_locked = True
    if plan.status and plan.status != JobWorkPlanStatusEnum.PR:
        is_locked = True

    # Build a map of {sku_id -> bom_data} from the linked job_work records so
    # the edit form can restore previously-selected BOM components.
    jw_bom_map = {}
    if plan.pr_id:
        try:
            from core.models.procurement.job_work import JobWork
            jw_records = JobWork.query.filter_by(prid=plan.pr_id).all()
            for jw in jw_records:
                if jw.bom_data and isinstance(jw.bom_data, list):
                    jw_bom_map[jw.skuid] = jw.bom_data
        except Exception:
            pass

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

    # Check linked MRs for PO release status & download links
    mr_id = None
    po_drive_id = None
    is_po_released = False
    po_download_link = None
    po_number = None
    released_pos = []

    if plan.pr_id:
        try:
            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from core.models.procurement.mr import MR
            from core.libs.azure_blob import get_sas_url

            sku_prs = SkuPRBifurcation.query.filter_by(prid=plan.pr_id).all()
            linked_mr_ids = list({sp.mrid for sp in sku_prs if sp.mrid})
            if linked_mr_ids:
                mrs = MR.query.filter(MR.id.in_(linked_mr_ids)).all()
                for m in mrs:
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
                    mr_id = released_pos[0]["mr_id"]
                    po_number = released_pos[0]["po_number"]
                elif mrs:
                    mr_id = mrs[0].id
                    po_number = mrs[0].po_number
        except Exception as ex:
            print(f"Error checking PO release status for plan #{plan.id}: {ex}")

    return {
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
        "items": [_serialize_item(item, jw_bom_map.get(item.sku_id)) for item in plan.items],
    }


def _serialize_item(item: JobWorkPlanItem, saved_bom: list = None) -> dict:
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

    return {
        "id": item.id,
        "plan_id": item.plan_id,
        "sku_id": item.sku_id,
        "sku_code": item.product.sku if item.product else None,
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
        "completed_qty": item.completed_qty,
        "status": item.status,
        "material_issue_status": issue_status_str,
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
        plan = JobWorkPlan(
            plan_name=plan_name,
            pr_id=data.get("pr_id"),
            location=data.get("location", "Ahmedabad"),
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

            item = JobWorkPlanItem(
                plan_id=plan.id,
                sku_id=int(item_data["sku_id"]),
                qty=float(item_data.get("qty", 1)),
                vendor_id=int(item_data["vendor_id"]) if item_data.get("vendor_id") else None,
                vendor_rate=float(item_data.get("vendor_rate", 0)),
                process_type=item_data.get("process_type"),
                deadline=deadline_val,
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
                    item_rem = f"Plan - {plan_name}, Vendor - {v_name}, Price - {v_rate}" if plan_name else f"Vendor - {v_name}, Price - {v_rate}"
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

        query = JobWorkPlan.query.order_by(JobWorkPlan.id.desc())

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
                "data": [_serialize_plan(p) for p in plans],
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
        prs = (
            PR.query.filter(PR.type == job_work_type.id)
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

                item = JobWorkPlanItem(
                    plan_id=plan.id,
                    sku_id=int(item_data["sku_id"]),
                    qty=float(item_data.get("qty", 1)),
                    vendor_id=int(item_data["vendor_id"]) if item_data.get("vendor_id") else None,
                    vendor_rate=float(item_data.get("vendor_rate", 0)),
                    process_type=item_data.get("process_type"),
                    deadline=deadline_val,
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

                        jw_remark = f"Plan - {plan_name}, Vendor - {vendor_name}, Price - {rate}" if plan_name else f"Vendor - {vendor_name}, Price - {rate}"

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
            if jw and jw.bom_data and isinstance(jw.bom_data, list):
                valid_entries = []
                for b in jw.bom_data:
                    if not isinstance(b, dict):
                        continue
                    sku = (b.get("sku") or b.get("component_sku") or b.get("sku_code") or "").strip()
                    if sku:
                        valid_entries.append({
                            "component_id": b.get("component_id") or b.get("id"),
                            "sku": sku,
                            "quantity": float(b.get("quantity") or b.get("qty") or 1.0),
                            "unit_of_measure": b.get("unit_of_measure") or b.get("uom") or "Nos",
                        })
                if valid_entries:
                    bom_entries = valid_entries

            # Primary DB Source: BOMMaterial (the approved BOM table)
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
                req_qty = unit_qty * float(item.qty or 0)

                comp_prod = prod_map.get(comp_sku)
                comp_id = comp_prod.id if comp_prod else (b.get("component_id") or 0)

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
                        "uom": uom,
                        "unit_bom_qty": unit_qty,
                        "total_required_qty": 0.0,
                        "current_stock": current_stock,
                        "issued_qty": 0.0,
                        "returned_qty": 0.0,
                        "allocations": [],
                    }

                materials_map[comp_sku]["total_required_qty"] += req_qty
                materials_map[comp_sku]["allocations"].append({
                    "sku_id": item.sku_id,
                    "sku_code": item.product.sku if item.product else None,
                    "plan_qty": item.qty,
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
                issue.issued_qty = float(rec.get("issued_qty") or 0)
                if item and getattr(item, "material_issue_status", None) in [MaterialIssueStatusEnum.Pending, "Pending", None]:
                    item.material_issue_status = MaterialIssueStatusEnum.Draft

            issue.extra_issued_qty = float(rec.get("extra_issued_qty") or 0)
            issue.tally_voucher_no = rec.get("tally_voucher_no") or None
            issue.tally_return_voucher_no = rec.get("tally_return_voucher_no") or None
            issue.returned_qty = float(rec.get("returned_qty") or 0)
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

        return APIResponse.respond(
            {
                "data": [_ser_ge(ge) for ge in gate_entries],
                "total": len(gate_entries),
                "pr_id": plan.pr_id,
                "po_number": po_number,
                "is_po_released": is_po_released,
                "po_download_link": po_download_link,
                "released_pos": released_pos,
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
        user_location = getattr(req_user, "location", "Ahmedabad")

        if user_location == "Ahmedabad":
            loc_filter = or_(JobWorkPlan.location == "Ahmedabad", JobWorkPlan.location.is_(None))
        else:
            loc_filter = JobWorkPlan.location == user_location

        issues = (
            db.session.query(JobWorkMaterialIssue, JobWorkPlan)
            .join(JobWorkPlan, JobWorkPlan.id == JobWorkMaterialIssue.plan_id)
            .filter(
                loc_filter,
                JobWorkPlan.status != JobWorkPlanStatusEnum.Cancelled,
                or_(
                    JobWorkMaterialIssue.issued_qty > 0,
                    JobWorkMaterialIssue.extra_issued_qty > 0,
                )
            )
            .all()
        )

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
        user_location = getattr(req_user, "location", "Ahmedabad")

        if user_location == "Ahmedabad":
            loc_filter = or_(JobWorkPlan.location == "Ahmedabad", JobWorkPlan.location.is_(None))
        else:
            loc_filter = JobWorkPlan.location == user_location

        issues = (
            db.session.query(JobWorkMaterialIssue, JobWorkPlan)
            .join(JobWorkPlan, JobWorkPlan.id == JobWorkMaterialIssue.plan_id)
            .filter(
                loc_filter,
                JobWorkPlan.status != JobWorkPlanStatusEnum.Cancelled,
                JobWorkMaterialIssue.returned_qty > 0,
            )
            .all()
        )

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


