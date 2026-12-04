from uuid import uuid4
import logging
from flask import Blueprint, request
from sqlalchemy.orm.attributes import flag_modified
from core import db
from core.models.Project.NPD_task_template import NPDTaskTemplate, TICKET_CHANNELS
from core.models.Project.NPD_ticket import NPDTicket
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers

npd_task_template_resources = Blueprint("npd_task_template_resources", __name__)


def _norm_type(val):
    if not val:
        return "General"
    v = str(val).strip().lower()
    if "procure" in v:
        return "Procurement"
    if "produc" in v or "mfg" in v:
        return "Production"
    if "market" in v:
        return "Marketing"
    if "creat" in v or "design" in v:
        return "Creative"
    return "General"


def normalize_template_tasks(tasks_list):
    """Normalize and enrich template task items with clean types and owner metadata."""
    if not isinstance(tasks_list, list):
        return []

    owner_ids = set()
    for item in tasks_list:
        if isinstance(item, dict) and item.get("default_owner_id"):
            try:
                owner_ids.add(int(item["default_owner_id"]))
            except (TypeError, ValueError):
                pass

    user_map = {}
    if owner_ids:
        for u in User.query.filter(User.id.in_(list(owner_ids))).all():
            user_map[u.id] = u

    normalized = []
    for idx, item in enumerate(tasks_list, start=1):
        if not isinstance(item, dict):
            continue
        title = (item.get("task_details") or item.get("title") or "").strip()
        if not title:
            continue

        owner_id = None
        if item.get("default_owner_id") is not None and str(item.get("default_owner_id")).strip() != "":
            try:
                owner_id = int(item["default_owner_id"])
            except (TypeError, ValueError):
                owner_id = None

        u_obj = user_map.get(owner_id)
        try:
            days_offset = int(item["days_offset"]) if item.get("days_offset") not in (None, "") else idx * 2
        except (TypeError, ValueError):
            days_offset = idx * 2

        try:
            stage_order = int(item["stage_order"]) if item.get("stage_order") not in (None, "") else idx
        except (TypeError, ValueError):
            stage_order = idx

        anchor = item.get("deadline_anchor") or "from_start"
        if anchor not in ("from_start", "before_ticket_deadline", "fixed_date"):
            anchor = "from_start"

        normalized.append({
            "id": str(item.get("id") or f"t_{uuid4().hex[:8]}"),
            "task_details": title,
            "task_type": _norm_type(item.get("task_type")),
            "default_owner_id": owner_id,
            "default_owner_name": (u_obj.name or u_obj.email) if u_obj else item.get("default_owner_name"),
            "default_owner_email": u_obj.email if u_obj else item.get("default_owner_email"),
            "channel": (item.get("channel") or "").strip() or None,
            "collection_part": (item.get("collection_part") or "").strip() or None,
            "days_offset": days_offset,
            "deadline_anchor": anchor,
            "default_target_deadline": (item.get("default_target_deadline") or "").strip() or None,
            "stage_order": stage_order,
            "is_active": bool(item.get("is_active", True)),
        })

    normalized.sort(key=lambda x: (x.get("stage_order") or 9999))
    return normalized


def append_task_to_template(template_obj, task_payload, user_id=None):
    """
    Append a task item into NPDTaskTemplate.tasks if not already present (case-insensitive
    match on task_details + channel). Returns (added_bool, item_dict).
    """
    existing = list(template_obj.tasks or [])
    title = (task_payload.get("task_details") or "").strip()
    channel = (task_payload.get("channel") or "").strip() or None

    for ex in existing:
        ex_title = (ex.get("task_details") or "").strip().lower()
        ex_ch = (ex.get("channel") or "").strip().lower()
        if ex_title == title.lower() and ex_ch == (channel or "").lower():
            return False, ex

    next_order = (max((int(x.get("stage_order") or 0) for x in existing), default=0)) + 1
    new_item_raw = {
        "id": f"t_{uuid4().hex[:8]}",
        "task_details": title,
        "task_type": _norm_type(task_payload.get("task_type")),
        "default_owner_id": task_payload.get("default_owner_id"),
        "channel": channel or template_obj.channel,
        "collection_part": (task_payload.get("collection_part") or "").strip() or template_obj.collection,
        "days_offset": task_payload.get("days_offset") if task_payload.get("days_offset") not in (None, "") else next_order * 2,
        "deadline_anchor": task_payload.get("deadline_anchor") or "from_start",
        "default_target_deadline": task_payload.get("default_target_deadline"),
        "stage_order": next_order,
        "is_active": True,
    }
    normalized_item = normalize_template_tasks([new_item_raw])[0]
    existing.append(normalized_item)
    template_obj.tasks = existing
    flag_modified(template_obj, "tasks")
    if user_id:
        template_obj.updated_by = user_id
        template_obj.updated_at = helpers.get_ist_now_datetime()
    return True, normalized_item


@npd_task_template_resources.route("/meta", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_task_template_meta(user_id, user_role):
    """Returns canonical ERP channels, collections in use, and active internal users."""
    try:
        db_collections = [
            row[0]
            for row in db.session.query(NPDTicket.collection)
            .filter(NPDTicket.collection.isnot(None))
            .distinct()
            .all()
            if row[0]
        ]
        default_collections = [
            "All Collections",
            "Winter collection 2026-27",
            "Wedding collection 2026-27",
            "Gifting collection 2026-27",
            "Avant Garde 2026-27",
            "Festive collection 2026-27",
        ]
        seen_cols = set()
        collections = []
        for c in default_collections + db_collections:
            c_clean = str(c).strip()
            if c_clean and c_clean.lower() not in seen_cols:
                seen_cols.add(c_clean.lower())
                collections.append(c_clean)

        internal_users = (
            User.query.filter(User.role != 6)
            .order_by(User.name.asc(), User.email.asc())
            .all()
        )
        users_list = [
            {
                "id": u.id,
                "name": u.name or u.email,
                "email": u.email,
                "role": u.role,
            }
            for u in internal_users
        ]

        return APIResponse.respond(
            {
                "channels": TICKET_CHANNELS,
                "collections": collections,
                "users": users_list,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_task_template_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_npd_task_templates(user_id, user_role):
    try:
        status_filter = request.args.get("status")
        channel_filter = request.args.get("channel")
        collection_filter = request.args.get("collection")
        search_q = (request.args.get("q") or "").strip().lower()

        query = NPDTaskTemplate.query.filter_by(is_active=True)

        if status_filter and status_filter.lower() != "all":
            query = query.filter(NPDTaskTemplate.status == status_filter)
        if channel_filter and channel_filter.lower() != "all":
            query = query.filter(NPDTaskTemplate.channel.ilike(channel_filter.strip()))
        if collection_filter and collection_filter.lower() != "all":
            query = query.filter(NPDTaskTemplate.collection.ilike(collection_filter.strip()))

        templates = query.order_by(NPDTaskTemplate.updated_at.desc(), NPDTaskTemplate.id.desc()).all()
        results = []
        for tpl in templates:
            d = tpl.to_dict()
            if search_q:
                hay = " ".join([
                    d.get("name") or "",
                    d.get("channel") or "",
                    d.get("collection") or "",
                    d.get("description") or "",
                ]).lower()
                if search_q not in hay:
                    continue
            results.append(d)

        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_task_template_resources.route("/<int:template_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_task_template_by_id(user_id, user_role, template_id):
    tpl = NPDTaskTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not tpl:
        return APIResponse.respond({"message": "Task template not found"}, 404)
    return APIResponse.respond(tpl.to_dict(), 200)


@npd_task_template_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_npd_task_template(user_id, user_role):
    data = request.json or {}
    name = (data.get("name") or "").strip()
    if not name:
        return APIResponse.respond({"message": "Template name is required"}, 400)

    try:
        status = data.get("status", "Published")
        if status not in ("Draft", "Published", "Archived"):
            status = "Published"

        tasks = normalize_template_tasks(data.get("tasks") or [])
        tpl = NPDTaskTemplate(
            name=name,
            channel=(data.get("channel") or "").strip() or "General",
            collection=(data.get("collection") or "").strip() or None,
            description=(data.get("description") or "").strip() or None,
            status=status,
            tasks=tasks,
            is_active=True,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(tpl)
        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"NPD Task Template '{tpl.name}' created successfully",
                "data": tpl.to_dict(),
            },
            201,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_task_template_resources.route("/<int:template_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_npd_task_template(user_id, user_role, template_id):
    tpl = NPDTaskTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not tpl:
        return APIResponse.respond({"message": "Task template not found"}, 404)

    data = request.json or {}
    try:
        if "name" in data:
            name = (data.get("name") or "").strip()
            if not name:
                return APIResponse.respond({"message": "Template name cannot be empty"}, 400)
            tpl.name = name

        if "channel" in data:
            tpl.channel = (data.get("channel") or "").strip() or "General"

        if "collection" in data:
            tpl.collection = (data.get("collection") or "").strip() or None

        if "description" in data:
            tpl.description = (data.get("description") or "").strip() or None

        if "status" in data and data["status"] in ("Draft", "Published", "Archived"):
            tpl.status = data["status"]

        if "tasks" in data:
            tpl.tasks = normalize_template_tasks(data.get("tasks") or [])
            flag_modified(tpl, "tasks")

        tpl.updated_by = user_id
        tpl.updated_at = helpers.get_ist_now_datetime()
        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"NPD Task Template '{tpl.name}' updated",
                "data": tpl.to_dict(),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_task_template_resources.route("/<int:template_id>/duplicate", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def duplicate_npd_task_template(user_id, user_role, template_id):
    src = NPDTaskTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not src:
        return APIResponse.respond({"message": "Task template not found"}, 404)

    try:
        cloned_tasks = []
        for idx, item in enumerate(src.tasks or [], start=1):
            copy_item = dict(item)
            copy_item["id"] = f"t_{uuid4().hex[:8]}"
            copy_item["stage_order"] = copy_item.get("stage_order") or idx
            cloned_tasks.append(copy_item)

        dup = NPDTaskTemplate(
            name=f"{src.name} (Copy)",
            channel=src.channel,
            collection=src.collection,
            description=src.description,
            status="Draft",
            tasks=cloned_tasks,
            is_active=True,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(dup)
        db.session.commit()
        return APIResponse.respond(
            {"message": f"Duplicated as '{dup.name}'", "data": dup.to_dict()},
            201,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_task_template_resources.route("/<int:template_id>/add-task", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def add_single_task_to_template(user_id, user_role, template_id):
    tpl = NPDTaskTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not tpl:
        return APIResponse.respond({"message": "Task template not found"}, 404)

    data = request.json or {}
    if not (data.get("task_details") or "").strip():
        return APIResponse.respond({"message": "Task details are required"}, 400)

    try:
        added, item = append_task_to_template(tpl, data, user_id=user_id)
        db.session.commit()
        return APIResponse.respond(
            {
                "message": (
                    f"Task added to template '{tpl.name}'"
                    if added
                    else f"Task already exists in template '{tpl.name}'"
                ),
                "added": added,
                "item": item,
                "data": tpl.to_dict(),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_task_template_resources.route("/<int:template_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def delete_npd_task_template(user_id, user_role, template_id):
    tpl = NPDTaskTemplate.query.filter_by(id=template_id, is_active=True).first()
    if not tpl:
        return APIResponse.respond({"message": "Task template not found"}, 404)

    try:
        tpl.is_active = False
        tpl.updated_by = user_id
        tpl.updated_at = helpers.get_ist_now_datetime()
        db.session.commit()
        return APIResponse.respond({"message": f"Template '{tpl.name}' deleted"}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
