from datetime import datetime
from flask import Blueprint, request
from core import db
from core.models.Project.NPD_project import NPDProject, NPDProjectStatusEnum
from core.models.product.product import Product
from core.models.user.user import User
from core.apis.product.schemas import products_schema
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required

npd_project_resources = Blueprint("npd_project_resources", __name__)


@npd_project_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_npd_project(user_id, user_role):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    project_name = data.get("project_name")
    owner_id = data.get("owner_id")
    start_date_str = data.get("start_date")
    deadline_str = data.get("deadline")
    remarks = data.get("remarks")

    if not project_name or not str(project_name).strip():
        return APIResponse.respond({"message": "Project name is required"}, 400)
    if not owner_id:
        return APIResponse.respond({"message": "Owner is required"}, 400)

    start_date = None
    if start_date_str:
        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        except ValueError:
            return APIResponse.respond(
                {"message": "Invalid start date format (YYYY-MM-DD)"}, 400
            )

    deadline = None
    if deadline_str:
        try:
            deadline = datetime.strptime(deadline_str, "%Y-%m-%d").date()
        except ValueError:
            return APIResponse.respond(
                {"message": "Invalid deadline date format (YYYY-MM-DD)"}, 400
            )

    # Verify owner exists
    owner = User.query.get(owner_id)
    if not owner:
        return APIResponse.respond({"message": "Selected owner does not exist"}, 400)

    try:
        new_project = NPDProject(
            project_name=project_name.strip(),
            owner_id=owner_id,
            start_date=start_date,
            deadline=deadline,
            remarks=remarks.strip() if remarks else None,
            created_by=user_id,
        )
        db.session.add(new_project)
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "NPD Project created successfully",
                "project": new_project.to_dict(),
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@npd_project_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_all_npd_projects(user_id, user_role):
    try:
        projects = NPDProject.query.order_by(NPDProject.id.desc()).all()
        return APIResponse.respond(
            [p.to_dict() for p in projects],
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_project_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_project_list(user_id, user_role):
    try:
        projects = NPDProject.query.order_by(NPDProject.id.desc()).all()
        return APIResponse.respond(
            [{"id": p.id, "project_name": p.project_name} for p in projects],
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_project_resources.route("/<int:project_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_npd_project_details(user_id, user_role, project_id):
    try:
        project = NPDProject.query.get(project_id)
        if not project:
            return APIResponse.respond({"message": "NPD Project not found"}, 404)

        project_dict = project.to_dict()
        products = (
            Product.query.filter_by(npd_project_id=project_id)
            .order_by(Product.id.desc())
            .all()
        )
        project_dict["products"] = products_schema.dump(products)

        return APIResponse.respond(project_dict, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@npd_project_resources.route(
    "/update/<int:project_id>", methods=["PATCH", "PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def update_npd_project(user_id, user_role, project_id):
    data = request.json
    if not data:
        return APIResponse.respond({"message": "No data provided"}, 400)

    try:
        project = NPDProject.query.get(project_id)
        if not project:
            return APIResponse.respond({"message": "NPD Project not found"}, 404)

        if "project_name" in data:
            val = str(data["project_name"]).strip()
            if val:
                project.project_name = val

        if "owner_id" in data:
            owner = User.query.get(data["owner_id"])
            if not owner:
                return APIResponse.respond(
                    {"message": "Selected owner does not exist"}, 400
                )
            project.owner_id = data["owner_id"]

        if "status" in data:
            status_val = data["status"]
            valid_statuses = [e.value for e in NPDProjectStatusEnum]
            if status_val not in valid_statuses:
                return APIResponse.respond(
                    {
                        "message": f"Invalid status value. Must be one of: {', '.join(valid_statuses)}"
                    },
                    400,
                )
            project.status = status_val

        if "start_date" in data:
            start_date_str = data["start_date"]
            if start_date_str:
                try:
                    project.start_date = datetime.strptime(
                        start_date_str, "%Y-%m-%d"
                    ).date()
                except ValueError:
                    return APIResponse.respond(
                        {"message": "Invalid start date format (YYYY-MM-DD)"}, 400
                    )
            else:
                project.start_date = None

        if "deadline" in data:
            deadline_str = data["deadline"]
            if deadline_str:
                try:
                    project.deadline = datetime.strptime(
                        deadline_str, "%Y-%m-%d"
                    ).date()
                except ValueError:
                    return APIResponse.respond(
                        {"message": "Invalid deadline format (YYYY-MM-DD)"}, 400
                    )
            else:
                project.deadline = None

        if "revised_deadline" in data:
            rev_deadline_str = data["revised_deadline"]
            if rev_deadline_str:
                try:
                    project.revised_deadline = datetime.strptime(
                        rev_deadline_str, "%Y-%m-%d"
                    ).date()
                except ValueError:
                    return APIResponse.respond(
                        {
                            "message": "Invalid revised deadline format (YYYY-MM-DD)"
                        },
                        400,
                    )
            else:
                project.revised_deadline = None

        if "remarks" in data:
            remarks_val = data["remarks"]
            project.remarks = str(remarks_val).strip() if remarks_val else None

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "NPD Project updated successfully",
                "project": project.to_dict(),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
