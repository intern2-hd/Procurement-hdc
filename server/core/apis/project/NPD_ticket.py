import os
import logging
from uuid import uuid4
from datetime import datetime
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core import db
from core.models.Project.NPD_ticket import NPDTicket, NPDTicketImage
from core.models.Project.Creative_Brief import CreativeBrief
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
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
    "priyanka@hairdramacompany.com",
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
                    "video_url": img.video_url,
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

        return APIResponse.respond({"message": "NPD Ticket approved successfully"}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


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
        db.session.commit()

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

        # Only the ticket owner can upload attachments
        if t.owner_id != user_id:
            return APIResponse.respond(
                {"message": "Only the ticket owner can upload attachments"}, 403
            )

        if t.status != "Raised":
            return APIResponse.respond(
                {"message": f"Cannot upload attachment in state: {t.status}"}, 400
            )

        # Upload to OneDrive
        token = get_token()
        folder_id = ensure_nested_folder(
            token, "npd_ticket_files", f"ticket_{ticket_id}"
        )

        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]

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
            onedrive_id=item_id,
            uploaded_by=user_id,
        )
        db.session.add(new_image)
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Attachment uploaded successfully",
                "attachment_id": new_image.id,
                "url": view_url,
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
