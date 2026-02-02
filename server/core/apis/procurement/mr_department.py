from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.mr_department import MRDepartment
from sqlalchemy import update
from .schemas import (
    mr_department_schema,
    mr_departments_schema,
    DepartmentReportSchema,
    DepartmentSpendingDetailsSchema,
)

mr_department_resources = Blueprint("mr_department_resources", __name__)


@mr_department_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
@cache.cached(timeout=3600, key_prefix="all_mr_departments")
def list_all_mr_departments(user_id, user_role):
    """List all MR Departments."""
    try:
        mr_department = MRDepartment.get_all()
        if not mr_department:
            return APIResponse.respond({"message": "No MR Department in Database"}, 204)
        return APIResponse.respond(mr_departments_schema.dump(mr_department), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_department_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):
    """Create a new MR Department."""
    data = request.get_json()
    mr_department_name = data["name"]

    if MRDepartment.get_by_name(mr_department_name):
        return APIResponse.respond(
            {"message": f"MR Department {mr_department_name} already exists."}, 403
        )

    try:
        mr_department = MRDepartment(
            name=mr_department_name, created_by=user_id, updated_by=user_id
        )
        db.session.add(mr_department)
        db.session.commit()
        cache.delete("all_mr_departments")
        return APIResponse.respond(mr_department_schema.dump(mr_department), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_department_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit(user_id, user_role):
    """Edit an existing MR Department."""
    data = request.get_json()
    mr_department_id = int(data["id"])
    mr_department_name = data["name"]

    db_mr_department_name_entry = MRDepartment.get_by_name(mr_department_name)

    if not MRDepartment.get_by_id(mr_department_id):
        return APIResponse.respond(
            {"message": f"MR Department {mr_department_name} does not exist."}, 403
        )
    if db_mr_department_name_entry:
        if db_mr_department_name_entry.id != mr_department_id:
            return APIResponse.respond(
                {"message": f"MR Department {mr_department_name} already exists."}, 403
            )

    data.pop("id")
    data["updated_by"] = user_id
    try:
        mr_department_update = (
            update(MRDepartment).where(MRDepartment.id == mr_department_id).values(data)
        )
        db.session.execute(mr_department_update)
        db.session.commit()
        cache.delete("all_mr_departments")
        return APIResponse.respond(
            {"message": f"MR Department {mr_department_name} updated successfully."},
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_department_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete(user_id, user_role):
    """Delete an existing MR Department."""
    data = request.get_json()
    mr_department_name = data["name"]

    mr_department = MRDepartment.get_by_name(mr_department_name)

    if not mr_department:
        return APIResponse.respond(
            {"message": f"MR Department {mr_department_name} does not exist."}, 403
        )

    try:
        db.session.delete(mr_department)
        db.session.commit()
        cache.delete("all_mr_departments")
        return APIResponse.respond(
            {"message": f"MR Department {mr_department_name} deleted successfully."},
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_department_resources.route(
    "/spending_report", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])  # Using the same roles as your /list endpoint
def get_department_spending_report(user_id, user_role):
    """
    Fetches a department-wise monthly spending report for a given year.
    Requires a 'year' query parameter (e.g., /spending_report?year=2025)
    """
    try:
        report_args = DepartmentReportSchema().load(request.args)
        year = report_args["year"]

        # 2. Call the new model classmethod to get the data
        report_data = MRDepartment.get_department_spending_report(year)

        # 3. Handle case with no data
        if not report_data:
            return APIResponse.respond(
                {"message": f"No spending data found for year {year}"}, 204
            )

        # 4. Return the formatted data
        return APIResponse.respond(data=report_data, code=200)

    except Exception as e:
        # This will catch Marshmallow validation errors and other exceptions
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_department_resources.route(
    "/spending_report/details", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])  # Use the same roles
def get_department_spending_details(user_id, user_role):
    """
    Fetches the detailed MRs for a specific department, year, and month.
    Query Params:
    - year (int)
    - month (int, 1-12)
    - department_name (str)
    """
    try:
        # 1. Validate query parameters
        schema = DepartmentSpendingDetailsSchema()
        try:
            args = schema.load(request.args)
        except Exception as e:
            # Return Marshmallow validation errors
            return APIResponse.respond(error=e.messages, code=400)

        year = args["year"]
        month_number = args["month"]
        department_name = args["department_name"]

        # 2. Call the new model method
        details_data = MRDepartment.get_department_spending_details(
            year, month_number, department_name
        )

        # 3. Handle data not found (or error)
        if details_data is None:
            # This indicates an error during the query
            return HDCoError.server_error(rollback_db=False)

        if not details_data:
            # This means the query ran but found no items
            return APIResponse.respond({"message": "No detailed records found."}, 204)

        # 4. Return the list of dictionaries
        return APIResponse.respond(data=details_data, code=200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
