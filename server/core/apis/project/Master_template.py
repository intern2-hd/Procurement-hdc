import logging
from flask import Blueprint, request
from core import db
from core.models.Project.Master_calculator_template import MasterCalculatorTemplate
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers

master_template_resources = Blueprint("master_template", __name__)


@master_template_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_templates(user_id, user_role):
    """
    Get all active master calculation templates.
    Query params:
      - type: e.g. 'margin_calculator', 'vendor_calculator' (default: margin_calculator)
      - status: e.g. 'Published', 'Draft', or 'all' (default: all active)
    """
    template_type = request.args.get("type", "margin_calculator")
    status_filter = request.args.get("status", None)

    query = MasterCalculatorTemplate.query.filter_by(
        is_active=True, template_type=template_type
    )

    if status_filter and status_filter.lower() != "all":
        query = query.filter(MasterCalculatorTemplate.status == status_filter)

    templates = query.order_by(MasterCalculatorTemplate.created_at.desc()).all()
    return APIResponse.respond([t.to_dict() for t in templates], 200)


@master_template_resources.route("/<int:template_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_template_by_id(user_id, user_role, template_id):
    template = MasterCalculatorTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not template:
        return APIResponse.respond({"message": "Template not found"}, 404)
    return APIResponse.respond(template.to_dict(), 200)


@master_template_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_template(user_id, user_role):
    """
    Create a new master template.
    Status can be 'Draft' or 'Published'.
    """
    data = request.json or {}
    name = (data.get("name") or "").strip()
    if not name:
        return APIResponse.respond({"message": "Template name is required"}, 400)

    template_type = data.get("template_type", "margin_calculator")
    channel = (data.get("channel") or "").strip() or None
    description = (data.get("description") or "").strip() or None
    status = data.get("status", "Draft")
    rows = data.get("rows", [])

    if status not in ["Draft", "Published", "Archived"]:
        status = "Draft"

    template = MasterCalculatorTemplate(
        name=name,
        template_type=template_type,
        channel=channel,
        description=description,
        status=status,
        rows=rows,
        is_active=True,
        created_by=user_id,
        updated_by=user_id,
    )

    db.session.add(template)
    db.session.commit()

    return APIResponse.respond(
        {
            "message": f"Template '{template.name}' created successfully with status '{template.status}'",
            "data": template.to_dict(),
        },
        201,
    )


@master_template_resources.route("/<int:template_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_template(user_id, user_role, template_id):
    """
    Update master template details, rows, or status.
    """
    template = MasterCalculatorTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not template:
        return APIResponse.respond({"message": "Template not found"}, 404)

    data = request.json or {}
    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            return APIResponse.respond({"message": "Template name cannot be empty"}, 400)
        template.name = name

    if "channel" in data:
        template.channel = (data.get("channel") or "").strip() or None

    if "description" in data:
        template.description = (data.get("description") or "").strip() or None

    if "status" in data:
        st = data.get("status")
        if st in ["Draft", "Published", "Archived"]:
            template.status = st

    if "rows" in data:
        template.rows = data.get("rows") or []

    if "is_active" in data:
        template.is_active = bool(data.get("is_active"))

    template.updated_by = user_id
    template.updated_at = helpers.get_ist_now()

    db.session.commit()

    return APIResponse.respond(
        {
            "message": f"Template '{template.name}' updated successfully",
            "data": template.to_dict(),
        },
        200,
    )


@master_template_resources.route("/<int:template_id>/publish", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def publish_template(user_id, user_role, template_id):
    """
    Quick endpoint to mark template as Published.
    """
    template = MasterCalculatorTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not template:
        return APIResponse.respond({"message": "Template not found"}, 404)

    template.status = "Published"
    template.updated_by = user_id
    template.updated_at = helpers.get_ist_now()
    db.session.commit()

    return APIResponse.respond(
        {
            "message": f"Template '{template.name}' is now Published and ready for NPD tickets",
            "data": template.to_dict(),
        },
        200,
    )


@master_template_resources.route("/<int:template_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def delete_template(user_id, user_role, template_id):
    template = MasterCalculatorTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not template:
        return APIResponse.respond({"message": "Template not found"}, 404)

    template.is_active = False
    template.updated_by = user_id
    template.updated_at = helpers.get_ist_now()
    db.session.commit()

    return APIResponse.respond({"message": f"Template '{template.name}' removed successfully"}, 200)
