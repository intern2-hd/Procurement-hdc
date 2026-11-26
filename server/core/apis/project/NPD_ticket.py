import os
import logging
from uuid import uuid4
from datetime import datetime
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core import db
from core.models.Project.NPD_ticket import NPDTicket, NPDTicketImage, NPDTask, NPDTaskRemark, NPDTaskTypeEnum
from core.models.Project.Creative_Brief import CreativeBrief


def normalize_task_type(val):
    if not val:
        return NPDTaskTypeEnum.GENERAL.value
    val_clean = str(val).strip().lower()
    if "procure" in val_clean:
        return NPDTaskTypeEnum.PROCUREMENT.value
    if "produc" in val_clean or "mfg" in val_clean:
        return NPDTaskTypeEnum.PRODUCTION.value
    if "market" in val_clean:
        return NPDTaskTypeEnum.MARKETING.value
    if "creat" in val_clean or "design" in val_clean:
        return NPDTaskTypeEnum.CREATIVE.value
    return NPDTaskTypeEnum.GENERAL.value

from sqlalchemy.orm.attributes import flag_modified
from core.models.Project.NPD_costing import NPDCosting
from core.models.Project.NPD_margin_calculator import (
    NPDMarginCalculator,
    compute_aggregate_margin_status,
    merge_calculators_with_reapproval,
    normalize_calculators_list,
)
from core.models.product.product import Product, ProductPackaging
from core.apis.product.schemas import products_schema
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
from core.libs.npd_email import (
    notify_stage1_ticket_created,
    notify_stage1_ticket_approved,
    notify_stage1_ticket_rejected,
    notify_stage2_moodboard_uploaded,
    notify_stage2_moodboard_approved,
    notify_stage2_moodboard_rejected,
    notify_task_assigned,
    notify_task_escalated,
    notify_margin_calculator_submitted,
    notify_margin_calculator_approved,
    notify_margin_calculator_rejected,
    notify_task_owners_status_reminder,
)
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    upload_file_by_id,
)

npd_ticket_resources = Blueprint("npd_ticket_resources", __name__)

ALLOWED_APPROVERS = {
    "vivek.pawar@hairdramacompany.com",
    "aarti@hairdramacompany.com",
    "manas@hairdramacompany.com",
    "admin@admin.com",
}

ALLOWED_IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
ALLOWED_VIDEO_EXTENSIONS = {"mp4", "webm", "avi", "mov", "mkv"}


def allowed_file(filename):
    if "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    return ext in ALLOWED_IMAGE_EXTENSIONS or ext in ALLOWED_VIDEO_EXTENSIONS


def is_video_file(filename):
    if "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    return ext in ALLOWED_VIDEO_EXTENSIONS


@npd_ticket_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_npd_ticket(user_id, user_role):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    project_name = data.get("project_name")
    deadline_str = data.get("deadline")
    remarks = data.get("remarks")
    collection = (data.get("collection") or "Winter collection 2026-27").strip()
    main_product_id = data.get("main_product_id")

    if not project_name:
        return APIResponse.respond({"message": "Project name is required"}, 400)
    if not deadline_str:
        return APIResponse.respond({"message": "Deadline date is required"}, 400)

    try:
        deadline = datetime.strptime(deadline_str, "%Y-%m-%d").date()
    except ValueError:
        return APIResponse.respond(
            {"message": "Invalid deadline date format (YYYY-MM-DD)"}, 400
        )

    # Auto-match main_product_id if not explicitly provided
    if not main_product_id and project_name:
        p_cand = Product.query.filter(Product.sku.ilike(project_name.strip())).first()
        if p_cand:
            main_product_id = p_cand.id

    try:
        new_ticket = NPDTicket(
            project_name=project_name,
            owner_id=user_id,
            status="Pending Approval",
            deadline=deadline,
            remarks=remarks,
            collection=collection,
            main_product_id=main_product_id,
            created_by=user_id,
        )
        db.session.add(new_ticket)
        db.session.flush()

        if main_product_id:
            p_obj = Product.query.get(main_product_id)
            if p_obj:
                p_obj.npd_ticket_id = new_ticket.id

        db.session.commit()

        try:
            notify_stage1_ticket_created(new_ticket, list(ALLOWED_APPROVERS))
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Failed to send stage 1 created notification: {notify_err}")

        return APIResponse.respond(
            {"message": "NPD Ticket created successfully", "ticket_id": new_ticket.id},
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_npd_tickets(user_id, user_role):
    try:
        tickets = NPDTicket.query.order_by(NPDTicket.created_at.desc()).all()

        # Pre-fetch incomplete tasks across all tickets to compute task-driven timeline delays cleanly
        active_tasks = NPDTask.query.filter(NPDTask.status != "Completed").all()
        tasks_by_ticket = {}
        for tk in active_tasks:
            tasks_by_ticket.setdefault(tk.npd_ticket_id, []).append(tk)

        # Pre-fetch all products connected to NPD tickets via npd_ticket_id in one query
        connected_products = Product.query.filter(Product.npd_ticket_id.isnot(None)).all()
        connected_by_ticket = {}
        for p in connected_products:
            connected_by_ticket.setdefault(p.npd_ticket_id, []).append(p)

        result = []
        for t in tickets:
            ticket_target = t.revised_deadline or t.deadline
            t_tasks = tasks_by_ticket.get(t.id, [])

            extending_tasks = []
            max_task_date = None
            driving_task = None

            if ticket_target and t.status not in ("Completed", "Rejected"):
                # Priority 1: Active tasks explicitly extended via revised_deadline beyond ticket target
                revised_extending = []
                deadline_extending = []
                for tk in t_tasks:
                    if tk.revised_deadline and tk.revised_deadline > ticket_target:
                        revised_extending.append((tk.revised_deadline, tk))
                    elif tk.deadline and tk.deadline > ticket_target:
                        # Exclude post-launch Marketing milestones from inflating operational delay unless revised
                        t_type = str(tk.task_type.value if hasattr(tk.task_type, "value") else (tk.task_type or "")).lower()
                        if "market" not in t_type:
                            deadline_extending.append((tk.deadline, tk))

                extending_tasks = revised_extending if revised_extending else deadline_extending
                for eff_date, tk in extending_tasks:
                    if max_task_date is None or eff_date > max_task_date:
                        max_task_date = eff_date
                        driving_task = tk

            task_delay_days = (
                (max_task_date - ticket_target).days
                if (max_task_date and ticket_target and max_task_date > ticket_target)
                else 0
            )

            delayed_by_task = None
            if driving_task and max_task_date:
                owner_label = None
                if driving_task.owner:
                    if driving_task.owner.email and "@" in driving_task.owner.email:
                        owner_label = driving_task.owner.email.split("@")[0]
                    else:
                        owner_label = driving_task.owner.name
                delayed_by_task = {
                    "task_id": driving_task.id,
                    "stage_order": driving_task.stage_order,
                    "task_details": driving_task.task_details,
                    "deadline": driving_task.deadline.isoformat() if driving_task.deadline else None,
                    "revised_deadline": (
                        driving_task.revised_deadline.isoformat()
                        if driving_task.revised_deadline
                        else None
                    ),
                    "effective_date": max_task_date.isoformat(),
                    "owner_name": owner_label,
                    "status": driving_task.status,
                }

            connected_skus = []
            seen_sku_ids = set()
            if t.main_product:
                connected_skus.append(
                    {"id": t.main_product.id, "sku": t.main_product.sku, "name": t.main_product.name}
                )
                seen_sku_ids.add(t.main_product.id)
            for cp in connected_by_ticket.get(t.id, []):
                if cp.id not in seen_sku_ids:
                    connected_skus.append({"id": cp.id, "sku": cp.sku, "name": cp.name})
                    seen_sku_ids.add(cp.id)

            result.append(
                {
                    "id": t.id,
                    "project_name": t.project_name,
                    "owner_id": t.owner_id,
                    "owner_email": t.owner.email if t.owner else None,
                    "owner_name": t.owner.name if t.owner else None,
                    "status": t.status,
                    "deadline": t.deadline.isoformat() if t.deadline else None,
                    "revised_deadline": (
                        t.revised_deadline.isoformat() if t.revised_deadline else None
                    ),
                    "max_task_deadline": max_task_date.isoformat() if max_task_date else None,
                    "task_delay_days": task_delay_days,
                    "delayed_by_task": delayed_by_task,
                    "delayed_tasks_count": len(extending_tasks),
                    "approved_by": t.approved_by,
                    "approved_by_email": t.approver.email if t.approver else None,
                    "approved_at": t.approved_at.isoformat() if t.approved_at else None,
                    "remarks": t.remarks,
                    "collection": t.collection or "Winter collection 2026-27",
                    "main_product_id": t.main_product_id,
                    "main_sku": t.main_product.sku if t.main_product else None,
                    "main_product_name": t.main_product.name if t.main_product else None,
                    "connected_skus": connected_skus,
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route(
    "/details/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_ticket_details(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        images = t.images.all()

        ticket_data = {
            "id": t.id,
            "project_name": t.project_name,
            "owner_id": t.owner_id,
            "owner_email": t.owner.email if t.owner else None,
            "owner_name": t.owner.name if t.owner else None,
            "status": t.status,
            "deadline": t.deadline.isoformat() if t.deadline else None,
            "revised_deadline": (
                t.revised_deadline.isoformat() if t.revised_deadline else None
            ),
            "approved_by": t.approved_by,
            "approved_by_email": t.approver.email if t.approver else None,
            "approved_at": t.approved_at.isoformat() if t.approved_at else None,
            "moodboard_approved_by_email": (
                t.moodboard_approver.email if t.moodboard_approver else None
            ),
            "moodboard_approved_at": (
                t.moodboard_approved_at.isoformat() if t.moodboard_approved_at else None
            ),
            "remarks": t.remarks,
            "collection": t.collection or "Winter collection 2026-27",
            "main_product_id": t.main_product_id,
            "main_sku": t.main_product.sku if t.main_product else None,
            "main_product_name": t.main_product.name if t.main_product else None,
            "created_at": t.created_at.isoformat() if t.created_at else None,
            "attachments": [
                {
                    "id": img.id,
                    "image_url": safe_image_url(img.image_url),
                    "video_url": get_sas_url(img.video_url),
                    "image_name": img.image_name,
                    "uploaded_at": (
                        img.uploaded_at.isoformat() if img.uploaded_at else None
                    ),
                    "uploaded_by_email": img.uploader.email if img.uploader else None,
                }
                for img in images
            ],
        }

        return APIResponse.respond(ticket_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route(
    "/approve/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def approve_npd_ticket(user_id, user_role, ticket_id):
    try:
        user = User.query.get(user_id)
        if not user or user.email not in ALLOWED_APPROVERS:
            return APIResponse.respond(
                {"message": "You are not authorized to approve this ticket"}, 403
            )

        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        if t.status != "Pending Approval":
            return APIResponse.respond(
                {"message": f"Cannot approve ticket in state: {t.status}"}, 400
            )

        t.status = "Raised"
        t.approved_by = user_id
        t.approved_at = helpers.get_ist_now()
        db.session.commit()

        try:
            notify_stage1_ticket_approved(t, user)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Stage 1 approval notification failed: {notify_err}")

        return APIResponse.respond({"message": "NPD Ticket approved successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def _create_default_tasks_if_empty(ticket, creator_user_id):
    """Auto-generates standard NPD milestone tasks with respective department owners."""
    mgr = User.query.filter(User.email.in_(ALLOWED_APPROVERS)).first()
    mgr_id = mgr.id if mgr else ticket.owner_id

    # Department owners mapping:
    # Creative -> sanket.soni@hairdramacompany.com
    # Procurement -> bhavin.solanki@hairdramacompany.com
    # Production -> kusum.chauhan@hairdramacompany.com
    # Marketing -> aarti@hairdramacompany.com
    sanket_user = User.query.filter(User.email.ilike("%sanket%hairdrama%")).first()
    bhavin_user = User.query.filter(User.email.ilike("%bhavin%hairdrama%")).first()
    kusum_user = User.query.filter(User.email.ilike("%kusum%hairdrama%")).first()
    aarti_user = User.query.filter(User.email.ilike("%aarti%hairdrama%")).first()

    def get_assignee_for_type(task_type):
        if task_type == NPDTaskTypeEnum.CREATIVE.value and sanket_user:
            return sanket_user.id
        if task_type == NPDTaskTypeEnum.PROCUREMENT.value and bhavin_user:
            return bhavin_user.id
        if task_type == NPDTaskTypeEnum.PRODUCTION.value and kusum_user:
            return kusum_user.id
        if task_type == NPDTaskTypeEnum.MARKETING.value and aarti_user:
            return aarti_user.id
        return ticket.owner_id

    existing_task_titles = {t.task_details.strip().lower() for t in ticket.tasks.all()}

    STANDARD_TASKS = [
        ("1. Creative Brief Completion & Submission", 2, 1, NPDTaskTypeEnum.CREATIVE.value),
        ("2. Moodboard Review & Final Design Signoff", 4, 2, NPDTaskTypeEnum.CREATIVE.value),
        ("3. Sample Sourcing & Raw Material Procurement", 8, 3, NPDTaskTypeEnum.PROCUREMENT.value),
        ("4. Sample Development & Formulation of BOM", 13, 4, NPDTaskTypeEnum.PRODUCTION.value),
        ("5. Quality Review & Sample Management Signoff", 16, 5, NPDTaskTypeEnum.PRODUCTION.value),
        ("6. Costing (COP/MRP) & Commercial Pricing Approval", 19, 6, NPDTaskTypeEnum.PROCUREMENT.value),
        ("7. Master SKU & Barcode Generation in System", 22, 7, NPDTaskTypeEnum.MARKETING.value),
        ("8. Packaging Artwork, Labels & Insert Approval", 25, 8, NPDTaskTypeEnum.CREATIVE.value),
        ("9. Product Photography, PDP Images & Cataloging", 28, 9, NPDTaskTypeEnum.MARKETING.value),
    ]

    from datetime import date, timedelta
    base_date = date.today()
    created_tasks = []

    max_order = db.session.query(db.func.max(NPDTask.stage_order)).filter_by(npd_ticket_id=ticket.id).scalar() or 0

    for task_title, days_offset, order, t_type in STANDARD_TASKS:
        if task_title.strip().lower() in existing_task_titles:
            continue

        t_deadline = base_date + timedelta(days=days_offset)
        if ticket.deadline and t_deadline > ticket.deadline:
            t_deadline = ticket.deadline

        assignee_id = get_assignee_for_type(t_type)
        assigned_order = max_order + order if max_order > 0 else order

        task = NPDTask(
            npd_ticket_id=ticket.id,
            task_details=task_title,
            owner_id=assignee_id,
            designated_manager_id=mgr_id,
            deadline=t_deadline,
            task_type=t_type,
            status="Pending",
            stage_order=assigned_order,
            is_standard=True,
            created_by=creator_user_id,
        )
        db.session.add(task)
        created_tasks.append(task)

    return created_tasks


@npd_ticket_resources.route(
    "/approve-moodboard/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def approve_moodboard_npd_ticket(user_id, user_role, ticket_id):
    try:
        user = User.query.get(user_id)
        if not user or user.email not in ALLOWED_APPROVERS:
            return APIResponse.respond(
                {"message": "You are not authorized to approve this moodboard"}, 403
            )

        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        if t.status != "Raised":
            return APIResponse.respond(
                {"message": f"Cannot approve moodboard in state: {t.status}"}, 400
            )

        t.status = "In-Progress"
        t.moodboard_approved_by = user_id
        t.moodboard_approved_at = helpers.get_ist_now()

        # Auto-prefill standard milestone tasks for Stage 3
        _create_default_tasks_if_empty(t, user_id)

        db.session.commit()

        try:
            notify_stage2_moodboard_approved(t, user)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Stage 2 approval notification failed: {notify_err}")

        return APIResponse.respond({"message": "Moodboard approved successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/reject/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def reject_npd_ticket(user_id, user_role, ticket_id):
    try:
        user = User.query.get(user_id)
        if not user or user.email not in ALLOWED_APPROVERS:
            return APIResponse.respond(
                {"message": "You are not authorized to reject this ticket"}, 403
            )

        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        if t.status != "Pending Approval":
            return APIResponse.respond(
                {"message": f"Cannot reject ticket in state: {t.status}"}, 400
            )

        t.status = "Rejected"
        db.session.commit()

        try:
            notify_stage1_ticket_rejected(t, user)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Stage 1 rejection notification failed: {notify_err}")

        return APIResponse.respond({"message": "NPD Ticket rejected successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/reject-moodboard/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def reject_moodboard_npd_ticket(user_id, user_role, ticket_id):
    try:
        user = User.query.get(user_id)
        if not user or user.email not in ALLOWED_APPROVERS:
            return APIResponse.respond(
                {"message": "You are not authorized to reject this moodboard"}, 403
            )

        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        if t.status != "Raised":
            return APIResponse.respond(
                {"message": f"Cannot reject moodboard in state: {t.status}"}, 400
            )

        t.moodboard_approved_by = None
        t.moodboard_approved_at = None

        for img in t.images.all():
            db.session.delete(img)

        db.session.commit()

        try:
            notify_stage2_moodboard_rejected(t, user)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Moodboard rejection notification failed: {notify_err}")

        return APIResponse.respond({"message": "Moodboard rejected successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/update/<int:ticket_id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_npd_ticket(user_id, user_role, ticket_id):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        # Check if user is owner or admin (role 1, 7)
        is_owner = t.owner_id == user_id
        is_admin = user_role in [1, 7]

        if not (is_owner or is_admin):
            return APIResponse.respond(
                {
                    "message": "Only the ticket owner or administrator can update this ticket"
                },
                403,
            )

        if "status" in data:
            new_status = data["status"]
            valid_statuses = {
                "Pending Approval",
                "Raised",
                "In-Progress",
                "Completed",
                "Rejected",
            }
            if new_status not in valid_statuses:
                return APIResponse.respond({"message": "Invalid status value"}, 400)
            t.status = new_status

        if "revised_deadline" in data:
            rev_deadline_str = data["revised_deadline"]
            if rev_deadline_str:
                t.revised_deadline = datetime.strptime(
                    rev_deadline_str, "%Y-%m-%d"
                ).date()
            else:
                t.revised_deadline = None

        if "remarks" in data:
            t.remarks = data["remarks"]

        if "collection" in data:
            t.collection = (data["collection"] or "Winter collection 2026-27").strip()

        if "main_product_id" in data:
            t.main_product_id = data["main_product_id"]
            if t.main_product_id:
                mp = Product.query.get(t.main_product_id)
                if mp:
                    mp.npd_ticket_id = t.id

        db.session.commit()
        return APIResponse.respond({"message": "NPD Ticket updated successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/upload-attachment/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_npd_attachment(user_id, user_role, ticket_id):
    file = request.files.get("file")
    print("file", file)
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond(
            {"message": "Invalid file format. Only images and videos are allowed."}, 400
        )

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        # Only the ticket owner or admin can upload attachments
        if t.owner_id != user_id and user_role not in [1, 7]:
            return APIResponse.respond(
                {"message": "Only the ticket owner or admin can upload attachments"}, 403
            )

        if t.status not in ["Raised", "In-Progress"] and user_role not in [1, 7]:
            return APIResponse.respond(
                {"message": f"Cannot upload attachment in state: {t.status}"}, 400
            )

        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        from core.libs.azure_blob import optimize_and_upload

        blob_name = f"npd_ticket_files/ticket_{ticket_id}/{unique_name}"
        optimize_and_upload(blob_name, temp_path)
        view_url = blob_name

        # clean up
        try:
            os.remove(temp_path)
        except:
            pass

        # Determine type
        video_url = None
        image_url = None
        if is_video_file(file.filename):
            video_url = view_url
        else:
            image_url = view_url

        new_image = NPDTicketImage(
            npd_ticket_id=ticket_id,
            image_url=image_url,
            video_url=video_url,
            image_name=file.filename,
            onedrive_id=None,
            uploaded_by=user_id,
        )
        db.session.add(new_image)
        db.session.commit()

        try:
            uploader = User.query.get(user_id)
            notify_stage2_moodboard_uploaded(t, uploader, file.filename, list(ALLOWED_APPROVERS))
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Moodboard uploaded notification failed: {notify_err}")

        return APIResponse.respond(
            {
                "message": "Attachment uploaded successfully",
                "attachment_id": new_image.id,
                "url": get_sas_url(view_url),
                "is_video": video_url is not None,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/delete-attachment/<int:attachment_id>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def delete_npd_attachment(user_id, user_role, attachment_id):
    try:
        img = NPDTicketImage.query.get(attachment_id)
        if not img:
            return APIResponse.respond({"message": "Attachment not found"}, 404)

        t = NPDTicket.query.get(img.npd_ticket_id)
        if not t:
            return APIResponse.respond(
                {"message": "Associated NPD Ticket not found"}, 404
            )

        # Check if user is uploader or ticket owner or admin
        if (
            img.uploaded_by != user_id
            and t.owner_id != user_id
            and user_role not in [1, 7]
        ):
            return APIResponse.respond(
                {"message": "Unauthorized to delete this attachment"}, 403
            )

        db.session.delete(img)
        db.session.commit()

        return APIResponse.respond({"message": "Attachment deleted successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/creative-brief/<int:ticket_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_creative_brief(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        brief = CreativeBrief.query.filter_by(npd_ticket_id=ticket_id).first()
        if not brief:
            return APIResponse.respond({"data": None}, 200)

        brief_data = {
            "id": brief.id,
            "npd_ticket_id": brief.npd_ticket_id,
            "status": brief.status,
            "deliverable_type": brief.deliverable_type,
            "objective_type": brief.objective_type,
            "objective_detail": brief.objective_detail,
            "product_name": brief.product_name,
            "sku_code": brief.sku_code,
            "category": brief.category,
            "variant": brief.variant,
            "mrp_size": brief.mrp_size,
            "target_audience": brief.target_audience,
            "audience_insights": brief.audience_insights,
            "features_usp": brief.features_usp,
            "mandatory_info": brief.mandatory_info,
            "design_direction": brief.design_direction,
            "reference_links": brief.reference_links,
            "reference_images": brief.reference_images or [],
            "design_type": brief.design_type,
            "packaging_type": brief.packaging_type,
            "container_label_type": brief.container_label_type,
            "dimensions": brief.dimensions,
            "printing_details": brief.printing_details,
            "pdp_image_req": brief.pdp_image_req,
            "amazon_a_plus_req": brief.amazon_a_plus_req,
            "tone_of_voice": brief.tone_of_voice,
            "seo_keywords": brief.seo_keywords,
            "meta_description": brief.meta_description,
            "deliverables_needed": brief.deliverables_needed,
            "deadline": brief.deadline.isoformat() if brief.deadline else None,
            "priority_level": brief.priority_level,
            "additional_context": brief.additional_context,
            "created_at": brief.created_at.isoformat() if brief.created_at else None,
        }

        return APIResponse.respond({"data": brief_data}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route(
    "/creative-brief/<int:ticket_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_or_update_creative_brief(user_id, user_role, ticket_id):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        if t.owner_id != user_id and user_role not in [1, 7]:
            return APIResponse.respond(
                {"message": "Only ticket owner or admin can edit the brief"}, 403
            )

        brief = CreativeBrief.query.filter_by(npd_ticket_id=ticket_id).first()

        if not brief:
            brief = CreativeBrief(
                npd_ticket_id=ticket_id,
                created_by=user_id,
            )
            db.session.add(brief)

        brief.status = data.get("status", "Draft")

        if "deliverable_type" in data:
            brief.deliverable_type = data["deliverable_type"]
        if "objective_type" in data:
            brief.objective_type = data["objective_type"]
        if "objective_detail" in data:
            brief.objective_detail = data["objective_detail"]
        if "product_name" in data:
            brief.product_name = data["product_name"]
        if "sku_code" in data:
            brief.sku_code = data["sku_code"]
        if "category" in data:
            brief.category = data["category"]
        if "variant" in data:
            brief.variant = data["variant"]
        if "mrp_size" in data:
            brief.mrp_size = data["mrp_size"]
        if "target_audience" in data:
            brief.target_audience = data["target_audience"]
        if "audience_insights" in data:
            brief.audience_insights = data["audience_insights"]
        if "features_usp" in data:
            brief.features_usp = data["features_usp"]
        if "mandatory_info" in data:
            brief.mandatory_info = data["mandatory_info"]
        if "design_direction" in data:
            brief.design_direction = data["design_direction"]
        if "reference_links" in data:
            brief.reference_links = data["reference_links"]
        if "reference_images" in data:
            ref_imgs = data["reference_images"]
            brief.reference_images = ref_imgs if isinstance(ref_imgs, list) else []
        if "design_type" in data:
            brief.design_type = data["design_type"]
        if "packaging_type" in data:
            brief.packaging_type = data["packaging_type"]
        if "container_label_type" in data:
            brief.container_label_type = data["container_label_type"]
        if "dimensions" in data:
            brief.dimensions = data["dimensions"]
        if "printing_details" in data:
            brief.printing_details = data["printing_details"]
        if "pdp_image_req" in data:
            brief.pdp_image_req = data["pdp_image_req"]
        if "amazon_a_plus_req" in data:
            brief.amazon_a_plus_req = data["amazon_a_plus_req"]
        if "tone_of_voice" in data:
            brief.tone_of_voice = data["tone_of_voice"]
        if "seo_keywords" in data:
            brief.seo_keywords = data["seo_keywords"]
        if "meta_description" in data:
            brief.meta_description = data["meta_description"]
        if "deliverables_needed" in data:
            brief.deliverables_needed = data["deliverables_needed"]

        if "deadline" in data and data["deadline"]:
            try:
                brief.deadline = datetime.strptime(data["deadline"], "%Y-%m-%d").date()
            except ValueError:
                return APIResponse.respond(
                    {"message": "Invalid deadline date format (YYYY-MM-DD)"}, 400
                )
        else:
            brief.deadline = None

        if "priority_level" in data:
            brief.priority_level = data["priority_level"]
        if "additional_context" in data:
            brief.additional_context = data["additional_context"]

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"Creative brief {'submitted' if brief.status == 'Submitted' else 'saved as draft'} successfully",
                "brief_id": brief.id,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# STAGE 3: TASK TRACKING & PROGRESS ENDPOINTS
# ---------------------------------------------------------------------------

@npd_ticket_resources.route("/tasks/<int:ticket_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_ticket_tasks(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        tasks = t.tasks.order_by(NPDTask.stage_order.asc(), NPDTask.id.asc()).all()
        return APIResponse.respond([task.to_dict() for task in tasks], 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route("/tasks/<int:ticket_id>/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_npd_task(user_id, user_role, ticket_id):
    data = request.json or {}
    task_details = data.get("task_details")
    owner_id = data.get("owner_id")
    deadline_str = data.get("deadline")
    designated_manager_id = data.get("designated_manager_id")
    stage_order = data.get("stage_order")
    task_type = normalize_task_type(data.get("task_type"))
    reference_images = data.get("reference_images") or []

    if not task_details or not str(task_details).strip():
        return APIResponse.respond({"message": "Task details are required"}, 400)
    if not owner_id:
        return APIResponse.respond({"message": "Task owner is required"}, 400)
    if not deadline_str:
        return APIResponse.respond({"message": "Task deadline is required"}, 400)

    try:
        deadline = datetime.strptime(deadline_str, "%Y-%m-%d").date()
    except ValueError:
        return APIResponse.respond({"message": "Invalid deadline format (YYYY-MM-DD)"}, 400)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        new_task = NPDTask(
            npd_ticket_id=ticket_id,
            task_details=str(task_details).strip(),
            owner_id=int(owner_id),
            designated_manager_id=int(designated_manager_id) if designated_manager_id else t.owner_id,
            deadline=deadline,
            task_type=task_type,
            status="Pending",
            stage_order=int(stage_order) if stage_order else (t.tasks.count() + 1),
            is_standard=False,
            reference_images=reference_images if isinstance(reference_images, list) else [],
            created_by=user_id,
        )
        db.session.add(new_task)
        db.session.commit()

        try:
            assigner = User.query.get(user_id)
            notify_task_assigned(new_task, assigner)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Task assigned notification failed: {notify_err}")

        return APIResponse.respond(
            {"message": "Task created successfully", "task": new_task.to_dict()},
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:task_id>/update", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_npd_task(user_id, user_role, task_id):
    data = request.json or {}
    try:
        task = NPDTask.query.get(task_id)
        if not task:
            return APIResponse.respond({"message": "Task not found"}, 404)

        old_owner_id = task.owner_id
        old_status = task.status

        if "task_details" in data and str(data["task_details"]).strip():
            task.task_details = str(data["task_details"]).strip()

        if "owner_id" in data and data["owner_id"]:
            task.owner_id = int(data["owner_id"])

        if "designated_manager_id" in data:
            val = data["designated_manager_id"]
            task.designated_manager_id = int(val) if val else None

        if "deadline" in data and data["deadline"]:
            task.deadline = datetime.strptime(data["deadline"], "%Y-%m-%d").date()

        if "revised_deadline" in data:
            rev_str = data["revised_deadline"]
            task.revised_deadline = (
                datetime.strptime(rev_str, "%Y-%m-%d").date() if rev_str else None
            )

        if "stage_order" in data and data["stage_order"]:
            task.stage_order = int(data["stage_order"])

        if "task_type" in data and data["task_type"]:
            task.task_type = normalize_task_type(data["task_type"])

        if "reference_images" in data:
            ref_imgs = data["reference_images"]
            task.reference_images = ref_imgs if isinstance(ref_imgs, list) else []

        if "status" in data:
            new_status = data["status"]
            task.status = new_status
            if new_status == "Completed" and old_status != "Completed":
                task.completed_at = helpers.get_ist_now()
                task.completed_by = user_id
            elif new_status != "Completed":
                task.completed_at = None
                task.completed_by = None

        task.updated_by = user_id
        task.updated_at = helpers.get_ist_now()
        db.session.commit()

        updater = User.query.get(user_id)
        if task.owner_id != old_owner_id:
            try:
                notify_task_assigned(task, updater)
            except Exception as e:
                logging.error(f"[NPD Notification] Task reassigned notification failed: {e}")

        if task.status in ["Overdue", "Escalated"] and old_status not in ["Overdue", "Escalated"]:
            try:
                notify_task_escalated(task, updater)
            except Exception as e:
                logging.error(f"[NPD Notification] Task escalation notification failed: {e}")

        return APIResponse.respond(
            {"message": "Task updated successfully", "task": task.to_dict()},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:task_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def delete_npd_task(user_id, user_role, task_id):
    try:
        task = NPDTask.query.get(task_id)
        if not task:
            return APIResponse.respond({"message": "Task not found"}, 404)

        t = NPDTicket.query.get(task.npd_ticket_id)
        is_owner = t and t.owner_id == user_id
        is_creator = task.created_by == user_id
        is_admin = user_role in [1, 7]

        if not (is_owner or is_creator or is_admin):
            return APIResponse.respond({"message": "Unauthorized to delete this task"}, 403)

        db.session.delete(task)
        db.session.commit()
        return APIResponse.respond({"message": "Task deleted successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:task_id>/remarks", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def add_npd_task_remark(user_id, user_role, task_id):
    data = request.json or {}
    remark_text = data.get("remark")
    if not remark_text or not str(remark_text).strip():
        return APIResponse.respond({"message": "Remark text is required"}, 400)

    try:
        task = NPDTask.query.get(task_id)
        if not task:
            return APIResponse.respond({"message": "Task not found"}, 404)

        new_remark = NPDTaskRemark(
            task_id=task_id,
            user_id=user_id,
            remark=str(remark_text).strip(),
        )
        db.session.add(new_remark)
        task.updated_by = user_id
        task.updated_at = helpers.get_ist_now()
        db.session.commit()

        return APIResponse.respond(
            {"message": "Remark added successfully", "remark": new_remark.to_dict()},
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:task_id>/escalate", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def escalate_npd_task(user_id, user_role, task_id):
    try:
        task = NPDTask.query.get(task_id)
        if not task:
            return APIResponse.respond({"message": "Task not found"}, 404)

        task.status = "Overdue"
        task.escalated_at = helpers.get_ist_now()
        task.updated_by = user_id
        task.updated_at = helpers.get_ist_now()
        db.session.commit()

        escalator = User.query.get(user_id)
        try:
            notify_task_escalated(task, escalator)
        except Exception as notify_err:
            logging.error(f"[NPD Notification] Task escalation notification failed: {notify_err}")

        return APIResponse.respond(
            {"message": "Task escalated successfully to management", "task": task.to_dict()},
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:ticket_id>/prefill-standard", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def prefill_standard_tasks(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        _create_default_tasks_if_empty(t, user_id)
        db.session.commit()

        tasks = t.tasks.order_by(NPDTask.stage_order.asc(), NPDTask.id.asc()).all()
        return APIResponse.respond(
            {
                "message": "Standard milestones pre-filled successfully",
                "tasks": [tk.to_dict() for tk in tasks],
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/tasks/<int:ticket_id>/upload-reference-image", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_npd_task_reference_image(user_id, user_role, ticket_id):
    """Uploads one or multiple task reference images for an NPD ticket."""
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        files = request.files.getlist("files") or request.files.getlist("images")
        if not files:
            files = request.files.getlist("file")
        if not files and request.files:
            files = [f for f in request.files.values() if f and getattr(f, "filename", None)]

        files = [f for f in files if f and getattr(f, "filename", None)]

        if not files:
            return APIResponse.respond({"message": "No file provided"}, 400)

        from core.libs.azure_blob import optimize_and_upload

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        uploaded = []

        for file in files:
            if not file or not file.filename:
                continue
            ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "jpg"
            unique_name = f"task_ref_{uuid4().hex}.{ext}"
            temp_path = os.path.join(temp_dir, unique_name)
            file.save(temp_path)

            blob_name = f"npd_ticket_files/ticket_{ticket_id}/tasks/{unique_name}"
            optimize_and_upload(blob_name, temp_path)
            try:
                os.remove(temp_path)
            except Exception:
                pass

            sas_url = get_sas_url(blob_name)
            uploaded.append({
                "url": sas_url,
                "blob_name": blob_name,
                "name": file.filename,
            })

        return APIResponse.respond(
            {
                "message": f"Successfully uploaded {len(uploaded)} image(s)",
                "files": uploaded,
                "url": uploaded[0]["url"] if uploaded else None,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route(
    "/creative-brief/<int:ticket_id>/upload-reference-image",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def upload_creative_brief_reference_image(user_id, user_role, ticket_id):
    """Uploads one or multiple reference images for an NPD Creative Brief."""
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        files = request.files.getlist("files") or request.files.getlist("images")
        if not files:
            files = request.files.getlist("file")
        if not files and request.files:
            files = [f for f in request.files.values() if f and getattr(f, "filename", None)]

        files = [f for f in files if f and getattr(f, "filename", None)]

        if not files:
            return APIResponse.respond({"message": "No file provided"}, 400)

        from core.libs.azure_blob import optimize_and_upload

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        uploaded = []

        for file in files:
            if not file or not file.filename:
                continue
            ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "jpg"
            unique_name = f"brief_ref_{uuid4().hex}.{ext}"
            temp_path = os.path.join(temp_dir, unique_name)
            file.save(temp_path)

            blob_name = f"npd_ticket_files/ticket_{ticket_id}/creative_brief/{unique_name}"
            optimize_and_upload(blob_name, temp_path)
            try:
                os.remove(temp_path)
            except Exception:
                pass

            sas_url = get_sas_url(blob_name)
            uploaded.append({
                "url": sas_url,
                "blob_name": blob_name,
                "name": file.filename,
            })

        return APIResponse.respond(
            {
                "message": f"Successfully uploaded {len(uploaded)} reference image(s)",
                "files": uploaded,
                "url": uploaded[0]["url"] if uploaded else None,
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/products/<int:ticket_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_ticket_products(user_id, user_role, ticket_id):
    try:
        products = (
            Product.query.filter_by(npd_ticket_id=ticket_id)
            .order_by(Product.id.desc())
            .all()
        )
        return APIResponse.respond(products_schema.dump(products), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route("/costing/<int:ticket_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_ticket_costing(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        costing = NPDCosting.query.filter_by(npd_ticket_id=ticket_id).first()
        if not costing:
            return APIResponse.respond({"data": None}, 200)

        return APIResponse.respond({"data": costing.to_dict()}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route("/costing/<int:ticket_id>", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def save_npd_ticket_costing(user_id, user_role, ticket_id):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        costing = NPDCosting.query.filter_by(npd_ticket_id=ticket_id).first()
        if not costing:
            costing = NPDCosting(
                npd_ticket_id=ticket_id,
                created_by=user_id,
                launch_moq=int(data.get("launch_moq", 1000) or 1000),
                status=data.get("status", "Draft"),
                product_components=data.get("product_components", []),
                packaging_components=data.get("packaging_components", []),
                summary=data.get("summary", {}),
            )
            db.session.add(costing)
        else:
            if "launch_moq" in data:
                costing.launch_moq = int(data["launch_moq"] or 1000)
            if "status" in data:
                costing.status = data["status"]
            if "product_components" in data:
                costing.product_components = data["product_components"]
            if "packaging_components" in data:
                costing.packaging_components = data["packaging_components"]
            if "summary" in data:
                costing.summary = data["summary"]
            costing.updated_by = user_id
            costing.updated_at = helpers.get_ist_now()

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Costing saved successfully",
                "data": costing.to_dict(),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# STAGE 3: MARGIN CALCULATOR ENDPOINTS & APPROVAL WORKFLOW
# ---------------------------------------------------------------------------

@npd_ticket_resources.route("/margin-calculator/<int:ticket_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_ticket_margin_calculator(user_id, user_role, ticket_id):
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            return APIResponse.respond(None, 200)

        return APIResponse.respond(margin_calc.to_dict(), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route("/margin-calculator/<int:ticket_id>", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def save_npd_ticket_margin_calculator(user_id, user_role, ticket_id):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        calculators_data = data.get("calculators", [])

        if not margin_calc:
            merged_calcs = merge_calculators_with_reapproval([], calculators_data, doc=None)
            margin_calc = NPDMarginCalculator(
                npd_ticket_id=ticket_id,
                created_by=user_id,
                status=compute_aggregate_margin_status(merged_calcs),
                calculators=merged_calcs,
            )
            db.session.add(margin_calc)
        else:
            merged_calcs = merge_calculators_with_reapproval(
                margin_calc.calculators or [], calculators_data, doc=margin_calc
            )
            margin_calc.calculators = merged_calcs
            flag_modified(margin_calc, "calculators")
            margin_calc.status = compute_aggregate_margin_status(merged_calcs)
            margin_calc.updated_by = user_id
            margin_calc.updated_at = helpers.get_ist_now()

        db.session.commit()
        return APIResponse.respond(margin_calc.to_dict(), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/margin-calculator/<int:ticket_id>/submit", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def submit_margin_calculator(user_id, user_role, ticket_id):
    data = request.json or {}
    submission_notes = data.get("submission_notes", "")
    calculators_data = data.get("calculators")
    calculator_id = data.get("calculator_id")

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        submitter = User.query.get(user_id)
        submitter_name = (submitter.name or submitter.email) if submitter else "Team Member"
        now = helpers.get_ist_now_datetime()
        now_iso = now.isoformat()

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            calcs = merge_calculators_with_reapproval([], calculators_data or [], doc=None)
            margin_calc = NPDMarginCalculator(
                npd_ticket_id=ticket_id,
                created_by=user_id,
                status="Draft",
                calculators=calcs,
            )
            db.session.add(margin_calc)
        else:
            if calculators_data is not None:
                calcs = merge_calculators_with_reapproval(
                    margin_calc.calculators or [], calculators_data, doc=margin_calc
                )
            else:
                calcs = normalize_calculators_list(margin_calc.calculators or [], doc=margin_calc)

        target_names = []
        if calculator_id:
            target = next((c for c in calcs if c.get("id") == calculator_id), None)
            if not target:
                return APIResponse.respond({"message": "Channel calculator not found"}, 404)
            if target.get("status") == "Approved":
                return APIResponse.respond(
                    {"message": "This channel is already approved. Modify values to trigger re-approval."},
                    400,
                )
            target["status"] = "Pending Approval"
            target["submitted_by"] = user_id
            target["submitted_by_name"] = submitter_name
            target["submitted_at"] = now_iso
            target["submission_notes"] = submission_notes
            target["approved_by"] = None
            target["approved_by_name"] = None
            target["approved_at"] = None
            target["approval_remarks"] = None
            target_names.append(target.get("name") or target.get("channel") or "Channel")
        else:
            for c in calcs:
                if c.get("status") != "Approved":
                    c["status"] = "Pending Approval"
                    c["submitted_by"] = user_id
                    c["submitted_by_name"] = submitter_name
                    c["submitted_at"] = now_iso
                    c["submission_notes"] = submission_notes
                    c["approved_by"] = None
                    c["approved_by_name"] = None
                    c["approved_at"] = None
                    c["approval_remarks"] = None
                    target_names.append(c.get("name") or c.get("channel") or "Channel")

        margin_calc.calculators = calcs
        flag_modified(margin_calc, "calculators")
        margin_calc.status = compute_aggregate_margin_status(calcs)
        margin_calc.submitted_by = user_id
        margin_calc.submitted_at = now
        margin_calc.submission_notes = submission_notes
        margin_calc.updated_by = user_id
        margin_calc.updated_at = now

        db.session.commit()

        channel_label = ", ".join(target_names) if target_names else None
        try:
            notify_margin_calculator_submitted(
                t, margin_calc, submitter, submission_notes, channel_name=channel_label
            )
        except Exception as mail_err:
            logging.error(f"[NPD Mail] Failed to dispatch margin submission email: {mail_err}")

        return APIResponse.respond(margin_calc.to_dict(), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/margin-calculator/<int:ticket_id>/approve", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def approve_margin_calculator(user_id, user_role, ticket_id):
    user = User.query.get(user_id)
    user_email = user.email.lower() if user and user.email else ""
    is_approver = user_email in ALLOWED_APPROVERS or user_role in [1, 7]
    if not is_approver:
        return APIResponse.respond({"message": "Unauthorized. Only authorized approvers can approve margins."}, 403)

    data = request.json or {}
    approval_remarks = data.get("approval_remarks", "Approved as final margin structure")
    calculator_id = data.get("calculator_id")

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            return APIResponse.respond({"message": "Margin calculator record not found to approve"}, 404)

        now = helpers.get_ist_now_datetime()
        now_iso = now.isoformat()
        approver_name = (user.name or user.email) if user else "Approver"
        calcs = normalize_calculators_list(margin_calc.calculators or [], doc=margin_calc)

        target_names = []
        target_submitter_id = None
        if calculator_id:
            target = next((c for c in calcs if c.get("id") == calculator_id), None)
            if not target:
                return APIResponse.respond({"message": "Channel calculator not found to approve"}, 404)
            target_submitter_id = target.get("submitted_by")
            target["status"] = "Approved"
            target["approved_by"] = user_id
            target["approved_by_name"] = approver_name
            target["approved_at"] = now_iso
            target["approval_remarks"] = approval_remarks
            target["reapproval_required"] = False
            target_names.append(target.get("name") or target.get("channel") or "Channel")
        else:
            pending_items = [c for c in calcs if c.get("status") == "Pending Approval"]
            items_to_approve = pending_items or calcs
            for c in items_to_approve:
                if target_submitter_id is None:
                    target_submitter_id = c.get("submitted_by")
                c["status"] = "Approved"
                c["approved_by"] = user_id
                c["approved_by_name"] = approver_name
                c["approved_at"] = now_iso
                c["approval_remarks"] = approval_remarks
                c["reapproval_required"] = False
                target_names.append(c.get("name") or c.get("channel") or "Channel")

        margin_calc.calculators = calcs
        flag_modified(margin_calc, "calculators")
        margin_calc.status = compute_aggregate_margin_status(calcs)
        margin_calc.approved_by = user_id
        margin_calc.approved_at = now
        margin_calc.approval_remarks = approval_remarks
        margin_calc.updated_by = user_id
        margin_calc.updated_at = now

        db.session.commit()

        channel_label = ", ".join(target_names) if target_names else None
        try:
            notify_margin_calculator_approved(
                t,
                margin_calc,
                user,
                approval_remarks,
                channel_name=channel_label,
                submitter_id=target_submitter_id,
            )
        except Exception as mail_err:
            logging.error(f"[NPD Mail] Failed to dispatch margin approval email: {mail_err}")

        return APIResponse.respond(margin_calc.to_dict(), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/margin-calculator/<int:ticket_id>/reject", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def reject_margin_calculator(user_id, user_role, ticket_id):
    user = User.query.get(user_id)
    user_email = user.email.lower() if user and user.email else ""
    is_approver = user_email in ALLOWED_APPROVERS or user_role in [1, 7]
    if not is_approver:
        return APIResponse.respond({"message": "Unauthorized. Only authorized approvers can review margins."}, 403)

    data = request.json or {}
    rejection_remarks = data.get("approval_remarks") or data.get("rejection_remarks") or "Changes requested"
    calculator_id = data.get("calculator_id")

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            return APIResponse.respond({"message": "Margin calculator record not found"}, 404)

        now = helpers.get_ist_now_datetime()
        calcs = normalize_calculators_list(margin_calc.calculators or [], doc=margin_calc)
        target_names = []
        target_submitter_id = None

        if calculator_id:
            target = next((c for c in calcs if c.get("id") == calculator_id), None)
            if not target:
                return APIResponse.respond({"message": "Channel calculator not found"}, 404)
            target_submitter_id = target.get("submitted_by")
            target["status"] = "Rejected"
            target["approval_remarks"] = rejection_remarks
            target["approved_by"] = None
            target["approved_by_name"] = None
            target["approved_at"] = None
            target_names.append(target.get("name") or target.get("channel") or "Channel")
        else:
            pending_items = [c for c in calcs if c.get("status") == "Pending Approval"]
            items_to_reject = pending_items or calcs
            for c in items_to_reject:
                if target_submitter_id is None:
                    target_submitter_id = c.get("submitted_by")
                c["status"] = "Rejected"
                c["approval_remarks"] = rejection_remarks
                c["approved_by"] = None
                c["approved_by_name"] = None
                c["approved_at"] = None
                target_names.append(c.get("name") or c.get("channel") or "Channel")

        margin_calc.calculators = calcs
        flag_modified(margin_calc, "calculators")
        margin_calc.status = compute_aggregate_margin_status(calcs)
        margin_calc.approval_remarks = rejection_remarks
        margin_calc.updated_by = user_id
        margin_calc.updated_at = now

        db.session.commit()

        channel_label = ", ".join(target_names) if target_names else None
        try:
            notify_margin_calculator_rejected(
                t,
                margin_calc,
                user,
                rejection_remarks,
                channel_name=channel_label,
                submitter_id=target_submitter_id,
            )
        except Exception as mail_err:
            logging.error(f"[NPD Mail] Failed to dispatch margin rejection email: {mail_err}")

        return APIResponse.respond(margin_calc.to_dict(), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/<int:ticket_id>/send-task-reminders", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def send_npd_task_reminders(user_id, user_role, ticket_id):
    """
    Sends consolidated reminder emails to owners with pending tasks on an NPD ticket.
    Accessible only to Dev (7), Admin (1), or admin@admin / designated admins.
    """
    sender = User.query.get(user_id)
    sender_email = (sender.email or "").lower() if sender else ""
    is_allowed = user_role in [1, 7] or sender_email in [
        "admin@admin",
        "admin@admin.com",
        "utsav@hairdramacompany.com",
        "vivek.pawar@hairdramacompany.com",
    ]
    if not is_allowed:
        return APIResponse.respond({"message": "Unauthorized. Only Dev or Admin can send bulk reminders."}, 403)

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        # Get all non-completed tasks for this ticket
        active_tasks = NPDTask.query.filter(
            NPDTask.npd_ticket_id == ticket_id,
            NPDTask.status != "Completed",
        ).all()

        if not active_tasks:
            return APIResponse.respond({
                "message": "All tasks are already completed! No reminders needed.",
                "reminders_sent": 0,
                "owners": [],
            }, 200)

        # Group tasks by owner
        owner_tasks_map = {}
        for tk in active_tasks:
            if not tk.owner_id:
                continue
            owner_tasks_map.setdefault(tk.owner_id, []).append(tk)

        sent_owners = []
        for owner_id, task_list in owner_tasks_map.items():
            owner = User.query.get(owner_id)
            if not owner or not owner.email:
                continue
            try:
                notify_task_owners_status_reminder(t, owner, task_list, sender=sender)
                sent_owners.append({
                    "id": owner.id,
                    "name": owner.name or owner.email,
                    "email": owner.email,
                    "task_count": len(task_list),
                })
            except Exception as mail_err:
                logging.error(f"[NPD Mail] Error dispatching reminder to {owner.email}: {mail_err}")

        return APIResponse.respond({
            "message": f"Successfully sent task status reminder to {len(sent_owners)} owner(s).",
            "reminders_sent": len(sent_owners),
            "owners": sent_owners,
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.pr import PR
from core.models.procurement.mr import MR
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from core.models.procurement.gate_entry_point import GateEntry
from core.models.procurement.po_invoice import PoInvoice
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.po_delivery_monitoring import PurchaseOrder, POLine, DeliverySchedule
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.bombing import ProductBOM, ProductBombing
from core.models.product.BOMMaterial import BOMMaterial


def _normalize_product_type(p_type):
    if not p_type:
        return "finished_goods"
    if hasattr(p_type, "value"):
        val = p_type.value
    elif hasattr(p_type, "name"):
        val = p_type.name
    else:
        val = str(p_type)
    return str(val or "").strip().lower().replace(" ", "_")


def _get_sku_supply_chain_data(product, parent_sku=None, bom_qty=1.0, uom=None):
    """Gathers comprehensive live inventory, PR, PO delivery timeline, and production ticket details for an SKU."""
    prod_id = product.id
    sku_code = (product.sku or "").strip()

    # 1. Live Inventory & Stock Status
    avail_stock = product.available_stock or 0
    min_stock = product.min_stock or 0
    if avail_stock <= 0:
        stock_status = "Out of Stock"
    elif min_stock > 0 and avail_stock <= min_stock:
        stock_status = "Low Stock"
    else:
        stock_status = "In Stock"

    # 2. Purchase Requisitions (PR) + Linked MR / PO map
    pr_rows = (
        db.session.query(SkuPRBifurcation, PR, MR)
        .join(PR, PR.id == SkuPRBifurcation.prid)
        .outerjoin(MR, MR.id == SkuPRBifurcation.mrid)
        .filter(SkuPRBifurcation.skuid == prod_id)
        .order_by(PR.date.desc(), PR.id.desc())
        .all()
    )
    prs_list = []
    mr_sku_entries = {}  # mrid -> { mr, total_qty, pr_ids, rfq_ids }
    for sb, pr, mr_row in pr_rows:
        if pr.pr_approved_date:
            pr_st = "Approved"
        elif pr.pr_reviewed_date:
            pr_st = "Reviewed"
        else:
            pr_st = "Pending Review"

        prs_list.append({
            "pr_id": pr.id,
            "date": pr.date.strftime("%Y-%m-%d") if pr.date else None,
            "qty": float(sb.qty or 0),
            "delivery_date": sb.delivery_date.strftime("%Y-%m-%d") if sb.delivery_date else None,
            "status": pr_st,
            "is_priority": bool(pr.is_priority),
            "remarks": sb.remarks or pr.remarks or "",
            "location": pr.location or "Ahmedabad",
            "rfq_id": sb.rfqid,
            "mr_id": sb.mrid,
            "po_number": mr_row.po_number if mr_row else None,
        })

        if mr_row and (mr_row.po_number or mr_row.po_created_date or mr_row.po_released_date):
            bucket = mr_sku_entries.setdefault(mr_row.id, {
                "mr": mr_row,
                "qty": 0.0,
                "pr_ids": [],
                "rfq_ids": [],
            })
            bucket["qty"] += float(sb.qty or 0)
            if pr.id not in bucket["pr_ids"]:
                bucket["pr_ids"].append(pr.id)
            if sb.rfqid and sb.rfqid not in bucket["rfq_ids"]:
                bucket["rfq_ids"].append(sb.rfqid)

    # 3. Purchase Orders (PO) & Delivery Timelines (combining MR/ERP lifecycle + po_delivery_monitoring)
    from datetime import date as _date_cls

    def _to_date(val):
        if val is None:
            return None
        if isinstance(val, datetime):
            return val.date()
        if isinstance(val, _date_cls):
            return val
        if isinstance(val, str):
            try:
                return datetime.strptime(val.strip()[:10], "%Y-%m-%d").date()
            except ValueError:
                return None
        return None

    pos_list = []
    today_date = _to_date(helpers.get_ist_now()) if hasattr(helpers, "get_ist_now") else datetime.now().date()
    if today_date is None:
        today_date = datetime.now().date()

    # Preload POLine records by SKU for merging/fallback
    po_lines = (
        db.session.query(POLine, PurchaseOrder)
        .join(PurchaseOrder, PurchaseOrder.po_number == POLine.po_number)
        .filter(POLine.sku.ilike(sku_code))
        .order_by(PurchaseOrder.po_date.desc(), POLine.id.desc())
        .all()
    )
    po_line_by_num = {}
    for line, po in po_lines:
        po_line_by_num[(po.po_number or "").strip().upper()] = (line, po)

    mr_po_numbers = [
        entry["mr"].po_number
        for entry in mr_sku_entries.values()
        if entry["mr"].po_number
    ]
    all_ge_rows = GateEntry.query.filter(GateEntry.po_number.in_(mr_po_numbers)).all() if mr_po_numbers else []
    all_inv_rows = PoInvoice.query.filter(PoInvoice.order_number.in_(mr_po_numbers)).all() if mr_po_numbers else []
    all_open_pos = OpenPurchaseOrder.query.filter(OpenPurchaseOrder.order_number.in_(mr_po_numbers)).all() if mr_po_numbers else []

    seen_po_numbers = set()

    # A. Build PO details from MR + MRDeliveryTimeline + GateEntry + PoInvoice + OpenPurchaseOrder
    for mrid, entry in sorted(mr_sku_entries.items(), key=lambda kv: kv[0], reverse=True):
        mr_obj = entry["mr"]
        po_num = (mr_obj.po_number or f"MR #{mr_obj.id}").strip()
        po_key = po_num.upper()
        seen_po_numbers.add(po_key)

        vendor_name = "Vendor"
        if mr_obj.vendor:
            vendor_name = mr_obj.vendor.name or mr_obj.vendor.email or "Vendor"

        # OpenPurchaseOrder lookup (prefer matching SKU or same order_number)
        matched_open_po = next(
            (op for op in all_open_pos if (op.order_number or "").strip().upper() == po_key and sku_code and sku_code.lower() in (op.item_name or "").lower()),
            next((op for op in all_open_pos if (op.order_number or "").strip().upper() == po_key), None),
        )
        if vendor_name == "Vendor" and matched_open_po and matched_open_po.party_name:
            vendor_name = matched_open_po.party_name

        # Gate entries & invoices for this PO & SKU
        receipts_list = []
        total_ge_received = 0.0
        for ge in all_ge_rows:
            if (ge.po_number or "").strip().upper() != po_key:
                continue
            ge_qty = None
            if ge.identified_items and sku_code:
                found_it = next(
                    (it for it in ge.identified_items if (it.get("sku") or "").strip().upper() == sku_code.upper()),
                    None,
                )
                if not found_it:
                    continue
                ge_qty = found_it.get("qty") or found_it.get("received_qty")
                if ge_qty:
                    try:
                        total_ge_received += float(ge_qty)
                    except (TypeError, ValueError):
                        pass

            matched_inv = next((inv for inv in all_inv_rows if inv.gate_entry_id == ge.id), None)
            if not matched_inv:
                matched_inv = next(
                    (inv for inv in all_inv_rows if (inv.order_number or "").strip().upper() == po_key),
                    None,
                )

            grn_no = (matched_inv.grn_number if matched_inv else None) or ge.grn_number
            pb_no = (matched_inv.purchase_booking_number if matched_inv else None) or ge.purchase_booking_number
            receipts_list.append({
                "ge_no": ge.gate_entry_no,
                "ge_date": ge.in_time.strftime("%Y-%m-%d") if ge.in_time else None,
                "ge_status": ge.status,
                "received_qty": float(ge_qty) if ge_qty is not None else None,
                "grn_number": grn_no,
                "grn_date": matched_inv.grn_date.strftime("%Y-%m-%d") if (matched_inv and matched_inv.grn_date) else None,
                "pb_number": pb_no,
                "pb_date": matched_inv.purchase_booking_date.strftime("%Y-%m-%d") if (matched_inv and matched_inv.purchase_booking_date) else None,
            })

        # Also check MRDeliveryTimeline rows for this MR + SKU
        mr_timelines = (
            MRDeliveryTimeline.query.filter_by(mrid=mr_obj.id, skuid=prod_id)
            .order_by(MRDeliveryTimeline.delivery_date.asc(), MRDeliveryTimeline.id.asc())
            .all()
        )
        schedules_list = []
        total_sched_received = 0.0
        for idx_tl, tl in enumerate(mr_timelines, start=1):
            eff_tl_date = tl.revised_delivery_date or tl.delivery_date
            p_qty = float(tl.quantity or 0)
            d_qty = float(tl.dispatched_qty or 0)
            tl_status_raw = (tl.status or "Pending").strip()
            is_inward_done = "inward" in tl_status_raw.lower() or "completed" in tl_status_raw.lower() or bool(tl.gate_entry_no)
            r_qty = d_qty if is_inward_done else 0.0
            total_sched_received += r_qty

            eff_tl_date_obj = _to_date(eff_tl_date)
            delay_days = 0
            if eff_tl_date_obj and today_date > eff_tl_date_obj and not is_inward_done and (p_qty - r_qty) > 0:
                delay_days = (today_date - eff_tl_date_obj).days

            sched_status = tl_status_raw
            if is_inward_done:
                sched_status = "Inward Received"
            elif delay_days > 0:
                sched_status = "Delayed"
            elif d_qty > 0:
                sched_status = "In-Transit"

            schedules_list.append({
                "part_no": idx_tl,
                "delivery_label": tl.delivery_label,
                "planned_qty": p_qty,
                "dispatch_qty": d_qty,
                "received_qty": r_qty,
                "pending_qty": max(0.0, p_qty - r_qty),
                "planned_dispatch_date": tl.delivery_date.strftime("%Y-%m-%d") if tl.delivery_date else None,
                "receiving_date": eff_tl_date.strftime("%Y-%m-%d") if eff_tl_date else None,
                "actual_dispatch_date": tl.actual_dispatch_date.strftime("%Y-%m-%d") if tl.actual_dispatch_date else None,
                "awb": tl.awb or "",
                "gate_entry_no": tl.gate_entry_no,
                "status": sched_status,
                "delay_days": delay_days,
            })

        # Fallback: if no MRDeliveryTimeline rows, check POLine schedules if tracked in po_delivery_monitoring
        if not schedules_list and po_key in po_line_by_num:
            mon_line, _mon_po = po_line_by_num[po_key]
            for s in (mon_line.schedules or []):
                planned_d = s.planned_dispatch_date.strftime("%Y-%m-%d") if s.planned_dispatch_date else None
                rec_d = s.receiving_date.strftime("%Y-%m-%d") if s.receiving_date else None
                p_qty = s.planned_qty or 0
                r_qty = s.received_qty or 0
                s_planned_obj = _to_date(s.planned_dispatch_date)
                delay_days = 0
                if s_planned_obj and today_date > s_planned_obj and (p_qty - r_qty) > 0:
                    delay_days = (today_date - s_planned_obj).days
                sched_status = s.status or "Pending"
                if s.is_cancelled:
                    sched_status = "Cancelled"
                elif r_qty >= p_qty and p_qty > 0:
                    sched_status = "Completed"
                elif delay_days > 0:
                    sched_status = "Delayed"
                elif (s.dispatch_qty or 0) > 0 and r_qty < p_qty:
                    sched_status = "In-Transit"
                schedules_list.append({
                    "part_no": s.part_no or 1,
                    "planned_qty": p_qty,
                    "dispatch_qty": s.dispatch_qty or 0,
                    "received_qty": r_qty,
                    "pending_qty": max(0, p_qty - r_qty),
                    "planned_dispatch_date": planned_d,
                    "receiving_date": rec_d,
                    "actual_dispatch_date": s.actual_dispatch_date.strftime("%Y-%m-%d") if s.actual_dispatch_date else None,
                    "awb": s.awb or "",
                    "status": sched_status,
                    "delay_days": delay_days,
                })

        mr_due = mr_obj.revised_po_due_date or mr_obj.po_due_date
        if not mr_due and matched_open_po:
            mr_due = matched_open_po.revised_due_on or matched_open_po.due_on

        promised_qty = float(entry["qty"] or (matched_open_po.ordered_quantity if matched_open_po else 0))
        received_total = max(total_ge_received, total_sched_received)

        # Next pending delivery date (or latest receiving date)
        pending_scheds = [s for s in schedules_list if s["pending_qty"] > 0 and s["status"] not in ("Completed", "Inward Received", "Cancelled")]
        next_due = pending_scheds[0]["receiving_date"] if pending_scheds else (schedules_list[-1]["receiving_date"] if schedules_list else None)
        latest_delivery_date = next_due or (mr_due.strftime("%Y-%m-%d") if mr_due else None)

        # Determine clear overall PO lifecycle status
        has_any_delayed = any(s["status"] == "Delayed" for s in schedules_list)
        has_any_in_transit = any(s["status"] == "In-Transit" for s in schedules_list)
        all_sched_done = bool(schedules_list) and all(s["status"] in ("Completed", "Inward Received") for s in schedules_list)
        has_receipts = len(receipts_list) > 0 or received_total > 0

        if (matched_open_po and not matched_open_po.is_open) or all_sched_done or (promised_qty > 0 and received_total >= promised_qty):
            overall_po_status = "Completed"
        elif has_receipts:
            overall_po_status = "Partial Inward"
        elif has_any_delayed:
            overall_po_status = "Delayed"
        elif has_any_in_transit:
            overall_po_status = "In-Transit"
        elif mr_obj.po_released_date or mr_obj.po_drive_id:
            overall_po_status = "PO Released"
        elif mr_obj.po_approved_date:
            overall_po_status = "PO Approved"
        elif mr_obj.po_number:
            overall_po_status = "PO Raised"
        else:
            overall_po_status = "Pending PO"

        po_created_dt = mr_obj.po_created_date or mr_obj.date
        pos_list.append({
            "po_number": po_num,
            "mr_id": mr_obj.id,
            "pr_ids": entry["pr_ids"],
            "rfq_ids": entry["rfq_ids"],
            "vendor": vendor_name,
            "po_date": po_created_dt.strftime("%Y-%m-%d") if po_created_dt else None,
            "po_released_date": mr_obj.po_released_date.strftime("%Y-%m-%d") if mr_obj.po_released_date else None,
            "is_released": bool(mr_obj.po_released_date or mr_obj.po_drive_id),
            "promised_qty": promised_qty,
            "received_qty": received_total,
            "original_promised_dispatch_date": mr_due.strftime("%Y-%m-%d") if mr_due else None,
            "schedules": schedules_list,
            "receipts": receipts_list,
            "latest_delivery_date": latest_delivery_date,
            "status": overall_po_status,
        })

    # B. Also include any standalone po_delivery_monitoring rows not linked via MR
    for line, po in po_lines:
        po_key = (po.po_number or "").strip().upper()
        if po_key in seen_po_numbers:
            continue
        schedules_list = []
        for s in (line.schedules or []):
            planned_d = s.planned_dispatch_date.strftime("%Y-%m-%d") if s.planned_dispatch_date else None
            rec_d = s.receiving_date.strftime("%Y-%m-%d") if s.receiving_date else None
            p_qty = s.planned_qty or 0
            r_qty = s.received_qty or 0

            s_planned_obj = _to_date(s.planned_dispatch_date)
            delay_days = 0
            if s_planned_obj and today_date > s_planned_obj and (p_qty - r_qty) > 0:
                delay_days = (today_date - s_planned_obj).days

            sched_status = s.status or "Pending"
            if s.is_cancelled:
                sched_status = "Cancelled"
            elif r_qty >= p_qty and p_qty > 0:
                sched_status = "Completed"
            elif delay_days > 0:
                sched_status = "Delayed"
            elif (s.dispatch_qty or 0) > 0 and r_qty < p_qty:
                sched_status = "In-Transit"

            schedules_list.append({
                "part_no": s.part_no or 1,
                "planned_qty": p_qty,
                "dispatch_qty": s.dispatch_qty or 0,
                "received_qty": r_qty,
                "pending_qty": max(0, p_qty - r_qty),
                "planned_dispatch_date": planned_d,
                "receiving_date": rec_d,
                "actual_dispatch_date": s.actual_dispatch_date.strftime("%Y-%m-%d") if s.actual_dispatch_date else None,
                "awb": s.awb or "",
                "status": sched_status,
                "delay_days": delay_days,
            })

        latest_sched = schedules_list[0] if schedules_list else None
        overall_po_status = "Pending Dispatch"
        if latest_sched:
            overall_po_status = latest_sched["status"]
        elif line.promised_qty:
            overall_po_status = "PO Placed"

        pos_list.append({
            "po_number": po.po_number,
            "vendor": po.vendor,
            "po_date": po.po_date.strftime("%Y-%m-%d") if po.po_date else None,
            "promised_qty": line.promised_qty or 0,
            "original_promised_dispatch_date": (
                line.original_promised_dispatch_date.strftime("%Y-%m-%d")
                if line.original_promised_dispatch_date
                else None
            ),
            "schedules": schedules_list,
            "receipts": [],
            "latest_delivery_date": (
                latest_sched["receiving_date"]
                if latest_sched and latest_sched["receiving_date"]
                else (
                    line.original_promised_dispatch_date.strftime("%Y-%m-%d")
                    if line.original_promised_dispatch_date
                    else None
                )
            ),
            "status": overall_po_status,
        })

    # 4. Production / Inventory Tickets
    ticket_sku_rows = (
        db.session.query(TicketSku, Ticket)
        .join(Ticket, Ticket.project_id == TicketSku.ticket_id)
        .filter(TicketSku.sku_id == prod_id)
        .order_by(Ticket.project_id.desc())
        .all()
    )
    direct_tickets = (
        Ticket.query.filter(Ticket.sku_id == prod_id)
        .order_by(Ticket.project_id.desc())
        .all()
    )

    seen_ticket_ids = set()
    tickets_list = []

    for tsku, tk in ticket_sku_rows:
        if tk.project_id in seen_ticket_ids:
            continue
        seen_ticket_ids.add(tk.project_id)
        tickets_list.append({
            "ticket_id": tk.project_id,
            "project_name": tk.project_name or f"Ticket #{tk.project_id}",
            "ticket_type": tk.ticket_type or "General",
            "assigned_department": tk.assigned_department or "Production",
            "status": tk.status or "Raised",
            "allocated_qty": tsku.qty or tk.qty or 0,
            "completion_qty": tsku.completion_qty or 0,
            "deadline_date": tk.deadline_date.strftime("%Y-%m-%d") if tk.deadline_date else None,
            "location": tk.location or "Ahmedabad",
        })

    for tk in direct_tickets:
        if tk.project_id in seen_ticket_ids:
            continue
        seen_ticket_ids.add(tk.project_id)
        tickets_list.append({
            "ticket_id": tk.project_id,
            "project_name": tk.project_name or f"Ticket #{tk.project_id}",
            "ticket_type": tk.ticket_type or "General",
            "assigned_department": tk.assigned_department or "Production",
            "status": tk.status or "Raised",
            "allocated_qty": tk.qty or 0,
            "completion_qty": 0,
            "deadline_date": tk.deadline_date.strftime("%Y-%m-%d") if tk.deadline_date else None,
            "location": tk.location or "Ahmedabad",
        })

    has_pr = len(prs_list) > 0
    latest_pr = prs_list[0] if has_pr else None

    has_po = len(pos_list) > 0
    latest_po = pos_list[0] if has_po else None

    has_prod_ticket = len(tickets_list) > 0
    latest_prod_tk = tickets_list[0] if has_prod_ticket else None

    return {
        "product_id": prod_id,
        "sku": sku_code,
        "name": product.name or "-",
        "type": _normalize_product_type(product.type),
        "is_parent": parent_sku is None,
        "parent_sku": parent_sku,
        "bom_qty": float(bom_qty or 1.0),
        "uom": uom or product.unit_of_measure or "PCS",
        "image_url": safe_image_url(product.image_url) if getattr(product, "image_url", None) else None,
        "available_stock": avail_stock,
        "min_stock": min_stock,
        "stock_status": stock_status,
        # PR
        "has_pr": has_pr,
        "latest_pr_id": latest_pr["pr_id"] if latest_pr else None,
        "latest_pr_status": latest_pr["status"] if latest_pr else "No PR",
        "latest_pr_date": latest_pr["date"] if latest_pr else None,
        "total_pr_qty": sum(p["qty"] for p in prs_list),
        "prs": prs_list,
        # PO
        "has_po": has_po,
        "latest_po_number": latest_po["po_number"] if latest_po else None,
        "latest_po_vendor": latest_po["vendor"] if latest_po else None,
        "latest_po_status": latest_po["status"] if latest_po else "No PO",
        "latest_delivery_date": latest_po["latest_delivery_date"] if latest_po else None,
        "pos": pos_list,
        # Production Ticket
        "has_production_ticket": has_prod_ticket,
        "latest_production_ticket_id": latest_prod_tk["ticket_id"] if latest_prod_tk else None,
        "latest_production_status": latest_prod_tk["status"] if latest_prod_tk else "No Ticket",
        "latest_production_type": latest_prod_tk["ticket_type"] if latest_prod_tk else None,
        "production_tickets": tickets_list,
    }


@npd_ticket_resources.route(
    "/<int:ticket_id>/skus-supply-chain-status",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_skus_supply_chain_status(user_id, user_role, ticket_id):
    """
    Returns full supply chain readiness (Live Stock, PR, PO Delivery Timelines, and Production Tickets)
    for all finished goods SKUs linked to this NPD Ticket and all their respective BOM subcomponents.
    """
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        # 1. Determine primary root parent product (from main_product_id or ticket project_name)
        main_root_prod = None
        if t.main_product_id:
            main_root_prod = Product.query.get(t.main_product_id)

        if not main_root_prod and t.project_name:
            import re
            sku_match = re.search(r'\b(SET-\d+|CLP-\d+|SCN-\d+|BND-\d+|[A-Z]{3,4}-\d+)\b', t.project_name, re.IGNORECASE)
            cand_sku = sku_match.group(1).upper() if sku_match else t.project_name.strip()
            main_root_prod = Product.query.filter(Product.sku.ilike(cand_sku)).first()

        # 2. Retrieve products directly linked via npd_ticket_id
        linked_prods = Product.query.filter_by(npd_ticket_id=ticket_id).all()
        if main_root_prod and main_root_prod not in linked_prods:
            linked_prods.insert(0, main_root_prod)

        # 3. Check NPDCosting components for this ticket (fallback & packaging)
        costing = NPDCosting.query.filter_by(npd_ticket_id=ticket_id).first()
        costing_components = (costing.product_components or []) if costing else []
        costing_packaging = (costing.packaging_components or []) if costing else []
        costing_sku_codes = [c.get("sku_code") for c in costing_components if c.get("sku_code")]

        if not linked_prods and costing_sku_codes:
            matched_costing_prods = Product.query.filter(Product.sku.in_(costing_sku_codes)).all()
            linked_prods = matched_costing_prods

        # 4. Identify child component IDs across linked products so they are not treated as top-level parents
        linked_ids = [p.id for p in linked_prods]
        child_ids = set()
        if linked_ids:
            for bm in BOMMaterial.query.filter(BOMMaterial.parent_id.in_(linked_ids)).all():
                child_ids.add(bm.component_id)
            for pb in ProductBOM.query.filter(ProductBOM.parent_id.in_(linked_ids)).all():
                child_ids.add(pb.component_id)

        # 5. Categorize into root parents (Finished Goods) and standalone components
        parent_prods = []
        direct_components = []
        direct_packaging_prods = []
        if main_root_prod:
            parent_prods.append(main_root_prod)
            for p in linked_prods:
                if p.id != main_root_prod.id and p.id not in child_ids:
                    p_type = _normalize_product_type(p.type)
                    if "packag" in p_type:
                        direct_packaging_prods.append(p)
                    elif p_type in ["finished_goods", "bundle", "fg"] or "finish" in p_type or not p_type:
                        parent_prods.append(p)
                    else:
                        direct_components.append(p)
        else:
            for p in linked_prods:
                if p.id not in child_ids:
                    p_type = _normalize_product_type(p.type)
                    if "packag" in p_type:
                        direct_packaging_prods.append(p)
                    elif p_type in ["finished_goods", "bundle", "fg"] or "finish" in p_type or not p_type:
                        parent_prods.append(p)
                    else:
                        direct_components.append(p)

        results = []
        all_packaging_items = []
        seen_component_ids = set()
        seen_packaging_keys = set()

        def _is_packaging_type(prod):
            return "packag" in _normalize_product_type(getattr(prod, "type", None))

        def _collect_packaging_for(item_prod, is_main_ticket=False):
            pkg_list = []
            local_seen = set()

            def _add_pkg_product(pkg_prod, bom_qty=1.0, uom=None, channel=None, source="BOM"):
                if not pkg_prod or pkg_prod.id in local_seen:
                    return
                local_seen.add(pkg_prod.id)
                pkg_data = _get_sku_supply_chain_data(
                    pkg_prod,
                    parent_sku=item_prod.sku,
                    bom_qty=bom_qty,
                    uom=uom or pkg_prod.unit_of_measure,
                )
                pkg_data["is_parent"] = False
                pkg_data["channel"] = channel
                pkg_data["source"] = source
                pkg_list.append(pkg_data)

                global_key = ("prod", pkg_prod.id)
                if global_key not in seen_packaging_keys:
                    seen_packaging_keys.add(global_key)
                    all_packaging_items.append(pkg_data)

            # A. Packaging items inside BOMMaterial
            for bmr in BOMMaterial.query.filter_by(parent_id=item_prod.id).all():
                comp = Product.query.get(bmr.component_id)
                if comp and _is_packaging_type(comp):
                    _add_pkg_product(comp, bmr.qty_per_unit or 1.0, bmr.uom, source="BOM Materials")

            # B. Packaging items inside ProductBOM
            for br in ProductBOM.query.filter_by(parent_id=item_prod.id).all():
                comp = Product.query.get(br.component_id)
                if comp and _is_packaging_type(comp):
                    _add_pkg_product(comp, br.qty_per_unit or 1.0, br.uom, source="Product BOM")

            # C. Packaging items inside ProductBombing
            for pbr in ProductBombing.query.filter_by(product_id=item_prod.id).all():
                comp_sku = (pbr.sku or "").strip()
                comp = Product.query.filter(Product.sku.ilike(comp_sku)).first() if comp_sku else None
                if comp and _is_packaging_type(comp):
                    _add_pkg_product(comp, pbr.quantity or 1.0, pbr.unit_of_measure, source="Product Bombing")

            # D. Packaging items inside ProductPackaging table
            for pp in ProductPackaging.query.filter_by(parent_product_id=item_prod.id).all():
                pkg_prod = Product.query.get(pp.packaging_sku_id)
                if pkg_prod:
                    _add_pkg_product(pkg_prod, pp.quantity or 1.0, pkg_prod.unit_of_measure, channel=pp.channel, source="Product Packaging")

            # E. For main ticket product, include NPDCosting.packaging_components & directly linked packaging products
            if is_main_ticket:
                for p_direct in direct_packaging_prods:
                    _add_pkg_product(p_direct, 1.0, p_direct.unit_of_measure, source="Linked to Ticket")

                for cp in costing_packaging:
                    cp_prod_id = cp.get("product_id")
                    cp_sku = (cp.get("sku_code") or "").strip()
                    cp_name = (cp.get("item_name") or "").strip()
                    matched_p = None
                    if cp_prod_id:
                        matched_p = Product.query.get(cp_prod_id)
                    elif cp_sku:
                        matched_p = Product.query.filter(Product.sku.ilike(cp_sku)).first()

                    if matched_p:
                        _add_pkg_product(
                            matched_p,
                            float(cp.get("bom") or 1.0),
                            cp.get("uom") or matched_p.unit_of_measure,
                            source="NPD Costing",
                        )
                    elif cp_name:
                        # Unlinked costing-only packaging entry (e.g., Barcode Stickers, Polybag)
                        cost_key = ("costing", cp_name.lower())
                        if cost_key not in local_seen:
                            local_seen.add(cost_key)
                            cost_entry = {
                                "product_id": None,
                                "sku": cp_sku or "COSTING-PKG",
                                "name": cp_name,
                                "type": "packaging",
                                "is_parent": False,
                                "is_costing_only": True,
                                "parent_sku": item_prod.sku,
                                "bom_qty": float(cp.get("bom") or 1.0),
                                "costing_qty": float(cp.get("qty") or 0),
                                "uom": cp.get("uom") or "PCS",
                                "vendor_name": cp.get("vendor") or "",
                                "unit_rate": float(cp.get("unit_rate") or 0),
                                "image_url": None,
                                "available_stock": 0,
                                "min_stock": 0,
                                "stock_status": "Costing Only",
                                "source": "NPD Costing",
                                "has_pr": False,
                                "latest_pr_id": None,
                                "latest_pr_status": "No PR",
                                "latest_pr_date": None,
                                "total_pr_qty": 0,
                                "prs": [],
                                "has_po": False,
                                "latest_po_number": None,
                                "latest_po_vendor": cp.get("vendor") or None,
                                "latest_po_status": "No PO",
                                "latest_delivery_date": None,
                                "pos": [],
                                "has_production_ticket": False,
                                "latest_production_ticket_id": None,
                                "latest_production_status": "No Ticket",
                                "latest_production_type": None,
                                "production_tickets": [],
                            }
                            pkg_list.append(cost_entry)
                            if cost_key not in seen_packaging_keys:
                                seen_packaging_keys.add(cost_key)
                                all_packaging_items.append(cost_entry)

            return pkg_list

        def _fetch_bom_children_for(parent_item, seen_set, is_main_ticket=False):
            children = []
            # A. From bom_materials (non-packaging components)
            bm_relations = BOMMaterial.query.filter_by(parent_id=parent_item.id).all()
            for bmr in bm_relations:
                comp = Product.query.get(bmr.component_id)
                if comp and not _is_packaging_type(comp) and comp.id not in seen_set:
                    seen_set.add(comp.id)
                    comp_data = _get_sku_supply_chain_data(
                        comp,
                        parent_sku=parent_item.sku,
                        bom_qty=bmr.qty_per_unit or 1.0,
                        uom=bmr.uom or comp.unit_of_measure,
                    )
                    # Attach packaging for this sub-component if any
                    comp_data["packaging_materials"] = _collect_packaging_for(comp, is_main_ticket=False)
                    # Check sub-components (multi-level BOM, excluding packaging)
                    sub_bms = BOMMaterial.query.filter_by(parent_id=comp.id).all()
                    sub_children = []
                    for sub_bm in sub_bms:
                        sub_comp = Product.query.get(sub_bm.component_id)
                        if sub_comp and not _is_packaging_type(sub_comp):
                            sub_children.append(_get_sku_supply_chain_data(
                                sub_comp,
                                parent_sku=comp.sku,
                                bom_qty=sub_bm.qty_per_unit or 1.0,
                                uom=sub_bm.uom or sub_comp.unit_of_measure,
                            ))
                    comp_data["bom_components"] = sub_children
                    children.append(comp_data)

            # B. From product_bom (non-packaging components)
            bom_relations = ProductBOM.query.filter_by(parent_id=parent_item.id).all()
            for br in bom_relations:
                comp = Product.query.get(br.component_id)
                if comp and not _is_packaging_type(comp) and comp.id not in seen_set:
                    seen_set.add(comp.id)
                    comp_data = _get_sku_supply_chain_data(
                        comp,
                        parent_sku=parent_item.sku,
                        bom_qty=br.qty_per_unit or 1.0,
                        uom=br.uom or comp.unit_of_measure,
                    )
                    comp_data["packaging_materials"] = _collect_packaging_for(comp, is_main_ticket=False)
                    children.append(comp_data)

            # C. From product_bombing (non-packaging components)
            bombing_relations = ProductBombing.query.filter_by(product_id=parent_item.id).all()
            for pbr in bombing_relations:
                comp_sku = (pbr.sku or "").strip()
                comp = Product.query.filter(Product.sku.ilike(comp_sku)).first()
                if comp and not _is_packaging_type(comp) and comp.id not in seen_set:
                    seen_set.add(comp.id)
                    comp_data = _get_sku_supply_chain_data(
                        comp,
                        parent_sku=parent_item.sku,
                        bom_qty=pbr.quantity or 1.0,
                        uom=pbr.unit_of_measure or comp.unit_of_measure,
                    )
                    comp_data["packaging_materials"] = _collect_packaging_for(comp, is_main_ticket=False)
                    children.append(comp_data)

            # D. Fallback from NPDCosting only if no BOM components found and this is the main ticket parent
            if not children and is_main_ticket and costing_components:
                for c_comp in costing_components:
                    c_sku = (c_comp.get("sku_code") or "").strip()
                    if c_sku:
                        comp = Product.query.filter(Product.sku.ilike(c_sku)).first()
                        if comp and not _is_packaging_type(comp) and comp.id not in seen_set:
                            seen_set.add(comp.id)
                            comp_data = _get_sku_supply_chain_data(
                                comp,
                                parent_sku=parent_item.sku,
                                bom_qty=float(c_comp.get("bom") or 1.0),
                                uom=c_comp.get("uom") or comp.unit_of_measure,
                            )
                            comp_data["packaging_materials"] = _collect_packaging_for(comp, is_main_ticket=False)
                            children.append(comp_data)

            return children

        for parent in parent_prods:
            parent_data = _get_sku_supply_chain_data(parent, parent_sku=None, bom_qty=1.0)
            is_main = bool(main_root_prod and parent.id == main_root_prod.id)
            parent_data["bom_components"] = _fetch_bom_children_for(parent, seen_component_ids, is_main_ticket=is_main)
            parent_data["packaging_materials"] = _collect_packaging_for(parent, is_main_ticket=is_main)
            results.append(parent_data)

        # Include any remaining direct components not nested under parents
        for comp in direct_components:
            if comp.id not in seen_component_ids:
                seen_component_ids.add(comp.id)
                comp_data = _get_sku_supply_chain_data(comp, parent_sku=None, bom_qty=1.0)
                comp_data["bom_components"] = []
                comp_data["packaging_materials"] = _collect_packaging_for(comp, is_main_ticket=False)
                results.append(comp_data)

        # If ticket has packaging items but no parent_prods were found, collect from direct_packaging_prods & costing_packaging
        if not parent_prods:
            for p_direct in direct_packaging_prods:
                gk = ("prod", p_direct.id)
                if gk not in seen_packaging_keys:
                    seen_packaging_keys.add(gk)
                    pk_data = _get_sku_supply_chain_data(p_direct, parent_sku=t.project_name, bom_qty=1.0)
                    pk_data["is_parent"] = False
                    pk_data["source"] = "Linked to Ticket"
                    all_packaging_items.append(pk_data)

        # Calculate high-level summary KPIs (deduplicated across FG, BOM, and real packaging SKUs)
        all_flattened_items = []
        seen_kpi_prod_ids = set()
        for r in results:
            if r.get("product_id") not in seen_kpi_prod_ids:
                if r.get("product_id"):
                    seen_kpi_prod_ids.add(r["product_id"])
                all_flattened_items.append(r)
            for c in r.get("bom_components", []):
                if c.get("product_id") not in seen_kpi_prod_ids:
                    if c.get("product_id"):
                        seen_kpi_prod_ids.add(c["product_id"])
                    all_flattened_items.append(c)

        real_packaging_skus = [p for p in all_packaging_items if p.get("product_id")]
        for pk in real_packaging_skus:
            if pk["product_id"] not in seen_kpi_prod_ids:
                seen_kpi_prod_ids.add(pk["product_id"])
                all_flattened_items.append(pk)

        total_skus = len(all_flattened_items)
        pr_raised_count = sum(1 for item in all_flattened_items if item["has_pr"])
        po_raised_count = sum(1 for item in all_flattened_items if item["has_po"])
        in_stock_count = sum(1 for item in all_flattened_items if item["available_stock"] > 0)
        prod_tickets_count = sum(len(item.get("production_tickets", [])) for item in all_flattened_items)

        procurement_readiness_pct = (
            round((pr_raised_count / total_skus) * 100) if total_skus > 0 else 0
        )
        inventory_coverage_pct = (
            round((in_stock_count / total_skus) * 100) if total_skus > 0 else 0
        )

        return APIResponse.respond({
            "ticket_id": ticket_id,
            "project_name": t.project_name,
            "summary": {
                "total_skus": total_skus,
                "parent_skus_count": len(parent_prods),
                "bom_components_count": max(0, total_skus - len(parent_prods) - len(real_packaging_skus)),
                "packaging_count": len(all_packaging_items),
                "pr_raised_count": pr_raised_count,
                "po_raised_count": po_raised_count,
                "in_stock_count": in_stock_count,
                "production_tickets_count": prod_tickets_count,
                "procurement_readiness_pct": procurement_readiness_pct,
                "inventory_coverage_pct": inventory_coverage_pct,
            },
            "items": results,
            "packaging_items": all_packaging_items,
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_ticket_resources.route("/<int:ticket_id>/link-sku", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def link_sku_to_npd_ticket(user_id, user_role, ticket_id):
    """
    Links a finished good SKU (and optionally all its formulated BOM subcomponents)
    directly to the specified NPD Ticket.
    """
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        data = request.json or {}
        sku_str = (data.get("sku") or "").strip()
        product_id = data.get("product_id")
        link_bom_components = data.get("link_bom_components", True)

        prod = None
        if product_id:
            prod = Product.query.get(int(product_id))
        elif sku_str:
            prod = Product.query.filter(Product.sku.ilike(sku_str)).first()

        if not prod:
            return APIResponse.respond({"message": "Product SKU not found in Product Master"}, 404)

        # 1. Link main product
        prod.npd_ticket_id = ticket_id
        linked_count = 1
        bom_linked_names = []

        # 2. Link BOM components if requested
        if link_bom_components:
            # A. From product_bom
            pb_relations = ProductBOM.query.filter_by(parent_id=prod.id).all()
            for r in pb_relations:
                comp = Product.query.get(r.component_id)
                if comp and comp.npd_ticket_id != ticket_id:
                    comp.npd_ticket_id = ticket_id
                    linked_count += 1
                    bom_linked_names.append(comp.sku)

            # B. From bom_materials
            bm_relations = BOMMaterial.query.filter_by(parent_id=prod.id).all()
            for r in bm_relations:
                comp = Product.query.get(r.component_id)
                if comp and comp.npd_ticket_id != ticket_id:
                    comp.npd_ticket_id = ticket_id
                    linked_count += 1
                    bom_linked_names.append(comp.sku)

            # C. From product_bombing
            pbomb_relations = ProductBombing.query.filter_by(product_id=prod.id).all()
            for r in pbomb_relations:
                c_sku = (r.sku or "").strip()
                if c_sku:
                    comp = Product.query.filter(Product.sku.ilike(c_sku)).first()
                    if comp and comp.npd_ticket_id != ticket_id:
                        comp.npd_ticket_id = ticket_id
                        linked_count += 1
                        bom_linked_names.append(comp.sku)

        # 3. If milestone 7 (Master SKU) is present, mark completed
        sku_task = NPDTask.query.filter(
            NPDTask.npd_ticket_id == ticket_id,
            NPDTask.task_details.ilike("%Master SKU%"),
        ).first()
        if sku_task and sku_task.status != "Completed":
            sku_task.status = "Completed"
            sku_task.completed_at = helpers.get_ist_now()

        db.session.commit()

        msg = f"Successfully linked {prod.sku} to NPD Ticket #{ticket_id}"
        if bom_linked_names:
            msg += f" along with {len(bom_linked_names)} BOM subcomponent(s)"

        return APIResponse.respond({
            "message": msg,
            "product_id": prod.id,
            "sku": prod.sku,
            "total_linked_items": linked_count,
            "bom_components_linked": bom_linked_names,
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_ticket_resources.route("/<int:ticket_id>/unlink-sku", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def unlink_sku_from_npd_ticket(user_id, user_role, ticket_id):
    """
    Unlinks a product SKU (and optionally its subcomponents) from an NPD Ticket.
    """
    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        data = request.json or {}
        sku_str = (data.get("sku") or "").strip()
        product_id = data.get("product_id")
        unlink_bom = data.get("unlink_bom_components", False)

        prod = None
        if product_id:
            prod = Product.query.get(int(product_id))
        elif sku_str:
            prod = Product.query.filter(Product.sku.ilike(sku_str)).first()

        if not prod:
            return APIResponse.respond({"message": "Product SKU not found"}, 404)

        prod.npd_ticket_id = None
        unlinked_count = 1

        if unlink_bom:
            pb_relations = ProductBOM.query.filter_by(parent_id=prod.id).all()
            for r in pb_relations:
                comp = Product.query.get(r.component_id)
                if comp and comp.npd_ticket_id == ticket_id:
                    comp.npd_ticket_id = None
                    unlinked_count += 1

            bm_relations = BOMMaterial.query.filter_by(parent_id=prod.id).all()
            for r in bm_relations:
                comp = Product.query.get(r.component_id)
                if comp and comp.npd_ticket_id == ticket_id:
                    comp.npd_ticket_id = None
                    unlinked_count += 1

        db.session.commit()

        return APIResponse.respond({
            "message": f"Successfully unlinked {prod.sku} from NPD Ticket #{ticket_id}",
            "unlinked_count": unlinked_count,
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)





