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

from core.models.Project.NPD_costing import NPDCosting
from core.models.Project.NPD_margin_calculator import NPDMarginCalculator
from core.models.product.product import Product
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

    try:
        new_ticket = NPDTicket(
            project_name=project_name,
            owner_id=user_id,
            status="Pending Approval",
            deadline=deadline,
            remarks=remarks,
            created_by=user_id,
        )
        db.session.add(new_ticket)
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

        result = []
        for t in tickets:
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
                    "approved_by": t.approved_by,
                    "approved_by_email": t.approver.email if t.approver else None,
                    "approved_at": t.approved_at.isoformat() if t.approved_at else None,
                    "remarks": t.remarks,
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
            margin_calc = NPDMarginCalculator(
                npd_ticket_id=ticket_id,
                created_by=user_id,
                status=data.get("status", "Draft"),
                calculators=calculators_data,
            )
            db.session.add(margin_calc)
        else:
            if margin_calc.status == "Approved" and user_role not in [1, 7]:
                # Allow user to update back to draft for revisions
                margin_calc.status = "Draft"
            elif "status" in data and margin_calc.status != "Approved":
                margin_calc.status = data["status"]

            margin_calc.calculators = calculators_data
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

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            margin_calc = NPDMarginCalculator(
                npd_ticket_id=ticket_id,
                created_by=user_id,
                status="Pending Approval",
                calculators=calculators_data or [],
                submitted_by=user_id,
                submitted_at=helpers.get_ist_now(),
                submission_notes=submission_notes,
            )
            db.session.add(margin_calc)
        else:
            if calculators_data is not None:
                margin_calc.calculators = calculators_data
            margin_calc.status = "Pending Approval"
            margin_calc.submitted_by = user_id
            margin_calc.submitted_at = helpers.get_ist_now()
            margin_calc.submission_notes = submission_notes
            margin_calc.updated_by = user_id
            margin_calc.updated_at = helpers.get_ist_now()

        db.session.commit()

        # Send Email Notification to Vivek Sir & Utsav
        submitter = User.query.get(user_id)
        try:
            notify_margin_calculator_submitted(t, margin_calc, submitter, submission_notes)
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

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            return APIResponse.respond({"message": "Margin calculator record not found to approve"}, 404)

        margin_calc.status = "Approved"
        margin_calc.approved_by = user_id
        margin_calc.approved_at = helpers.get_ist_now()
        margin_calc.approval_remarks = approval_remarks
        margin_calc.updated_by = user_id
        margin_calc.updated_at = helpers.get_ist_now()

        db.session.commit()

        # Send Confirmation Email
        try:
            notify_margin_calculator_approved(t, margin_calc, user, approval_remarks)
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

    try:
        t = NPDTicket.query.get(ticket_id)
        if not t:
            return APIResponse.respond({"message": "NPD Ticket not found"}, 404)

        margin_calc = NPDMarginCalculator.query.filter_by(npd_ticket_id=ticket_id).first()
        if not margin_calc:
            return APIResponse.respond({"message": "Margin calculator record not found"}, 404)

        margin_calc.status = "Rejected"
        margin_calc.approval_remarks = rejection_remarks
        margin_calc.updated_by = user_id
        margin_calc.updated_at = helpers.get_ist_now()

        db.session.commit()

        # Send Rejection Email
        try:
            notify_margin_calculator_rejected(t, margin_calc, user, rejection_remarks)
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




