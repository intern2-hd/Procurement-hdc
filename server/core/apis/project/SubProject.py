from core.apis.project.schema import ticket_schema
from core.models.Project.Ticket import Ticket
from core.models.Project.SubProject import SubProject
from core.models.user.user import User

from core.models.Project.Ticket_sku import TicketSku 
from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json
from sqlalchemy import text # Import text for safe SQL execution

subProject_resources = Blueprint("subProject_resources", __name__)


def get_next_sub_project_sequence(connection, ticket_sku_id):
    """
    Safely retrieves the next sequence number for a given Ticket SKU.
    
    Example: If the last code for ticket_sku_id 10 was 'SP-10-5', this returns 6.
    """
    last_code = connection.execute(
        text(
            # Order by id DESC ensures we get the *most recently* created sub-project
            "SELECT sub_project_code FROM sub_projects WHERE ticket_sku_id = :tsku_id ORDER BY id DESC LIMIT 1"
        ),
        {"tsku_id": ticket_sku_id}
    ).fetchone()

    next_seq = 1
    if last_code and last_code[0]:
        try:
            # Assumes format is 'SP-<TICKET_SKU_ID>-<SEQUENCE>'
            parts = last_code[0].split("-")
            
            # Check if the last part is a digit and use it
            if len(parts) >= 3 and parts[-1].isdigit():
                last_seq = int(parts[-1])
                next_seq = last_seq + 1
            
        except Exception:
            # Fallback to next_seq = 1 if parsing fails (e.g., malformed code)
            pass
            
    return next_seq


@subProject_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create_sub_projects(user_id, user_role):
    try:
        data = request.get_json()

        project_id = data.get("project_id")
        # Ensure ticket_sku_id is an integer for sequence fetching and DB operations
        ticket_sku_id = int(data.get("ticket_sku_id")) if data.get("ticket_sku_id") else None
        
        sub_projects_data = data.get("sub_projects", [])

        if not project_id or not ticket_sku_id or not sub_projects_data:
            return APIResponse.respond({"message": "Missing required fields (project_id, ticket_sku_id, or sub_projects)"}, 400)

        # --- CRITICAL FIX 1: Get the starting sequence number only once ---
        # Get the next available sequence number from the database.
        starting_seq = get_next_sub_project_sequence(db.session, ticket_sku_id)
        current_seq = starting_seq
        # ------------------------------------------------------------------

        # Fetch requester info once for efficiency
        requester = db.session.get(User, user_id)
        requester_email = requester.email if requester else "unknown@system.com"


        created_sub_projects = []

        for sp in sub_projects_data:
            # Ensure assigned_to is present and assigned_qty is valid
            assigned_to = sp.get("assigned_to")
            assigned_qty = int(sp.get("assigned_qty", 0))

            if not assigned_to or assigned_qty <= 0:
                continue  # Skip invalid assignments

            # --- CRITICAL FIX 2: Generate unique code using current_seq and increment ---
            unique_code = f"SP-{ticket_sku_id}-{current_seq}"
            current_seq += 1 # Increment the sequence for the NEXT assignment in this batch
            # -----------------------------------------------------------------------------
            
            sub_project = SubProject(
                sub_project_code=unique_code, # <-- Set the unique code
                project_id=project_id,
                ticket_sku_id=ticket_sku_id,
                
                requester_id=user_id,
                requester_name=requester_email,
                
                assigned_to=assigned_to,
                assigned_qty=assigned_qty,
                remarks=sp.get("remarks", ""), # Use .get for safe access
                created_by=user_id
            )

            db.session.add(sub_project)
            created_sub_projects.append(sub_project)

        # If the list is empty (all assignments were skipped), don't commit
        if not created_sub_projects:
             return APIResponse.respond({"message": "No valid assignments provided. Nothing created."}, 400)

        db.session.commit()

        return APIResponse.respond({
            "message": f"{len(created_sub_projects)} Sub-project(s) created successfully",
            "sub_projects": [
                {
                    "id": sp.id,
                    "sub_project_code": sp.sub_project_code,
                    "assigned_to": sp.assigned_to,
                    "assigned_qty": sp.assigned_qty,
                    "remarks": sp.remarks
                } for sp in created_sub_projects
            ]
        }, 200)

    except Exception as e:
        # Ensure a rollback happens if the transaction fails
        db.session.rollback()
        # Log the error (optional)
        print(f"Error creating sub-projects: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)