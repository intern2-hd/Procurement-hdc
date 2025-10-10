from core.apis.project.schema import ticket_schema

from core.models.Project.Ticket import Ticket

from core.models.Project.Ticket_sku import TicketSku 
from core.models.user.user import User
from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json

ticket_resources = Blueprint("ticket_resources", __name__)


@ticket_resources.route("/ticket-creation", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def ticket_creation(user_id, user_role):
    # Retrieve the array of tickets sent from the frontend
    tickets_data = request.get_json()

    if not isinstance(tickets_data, list) or not tickets_data:
        return APIResponse.respond(
            {"message": "Invalid or no ticket data provided"}, 400
        )

    created_tickets = []

    try:
        for data in tickets_data:
            # 1. Extract fields from the frontend payload
            owner_id = data.get("owner_id")
            project_name = data.get("project_name")

            # Nullable fields
            sku_id = data.get("sku_id")
            qty = data.get("qty")
            uom = data.get("uom")
            deadline_date = data.get("deadline_date")
            remarks = data.get("remarks")

            # 2. Validation Check (only owner_id is required from frontend)
            if not owner_id:
                return APIResponse.respond(
                    {"message": "Owner is required for all tickets"}, 400
                )

            # 3. Create Ticket Object
            ticket = Ticket(
                # Requester and Audit fields are set by the logged-in user (user_id)
                requester_id=user_id,
                created_by=user_id,
                updated_by=user_id,
                project_name=project_name,
                # Fields from frontend data
                owner_id=owner_id,
                sku_id=sku_id,
                qty=qty,
                uom=uom,
                deadline_date=deadline_date,
                remarks=remarks,
            )

            db.session.add(ticket)
            created_tickets.append(ticket)

        # 4. Atomic Commit
        db.session.commit()

        # 5. Respond
        # Note: Ensure your 'ticket_schema' is capable of handling 'many=True'
        return APIResponse.respond(ticket_schema.dump(created_tickets, many=True), 200)

    except HDCoError as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def list_all(user_id, user_role):
    try:
        tickets = db.session.execute(db.select(Ticket)).scalars().all()

        if not tickets:
            return APIResponse.respond({"message": "No Tickets in the database"}, 204)

        serialized_tickets = []
        for t in tickets:
            serialized_tickets.append({
                "project_id": t.project_id,
                "project_name": t.project_name,
                "owner_id": t.owner_id,
                "requester_id": t.requester_id,
                "deadline_date": t.deadline_date,
                "remarks": t.remarks,
                "state": t.state,
                "status": t.status,
                "created_at": t.created_at,
                "updated_at": t.updated_at,

                "skus": [
                    {"sku_id": s.sku_id, "qty": s.qty, "uom": s.uom}
                    for s in t.skus
                ]
            })

        return APIResponse.respond(serialized_tickets, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)






@ticket_resources.route("/update-skus/<int:ticket_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def update_ticket_skus(user_id, user_role, ticket_id):
    """
    Update SKUs/Qty for a given ticket using the TicketSku table.
    """
    try:
        data = request.get_json()
        print("Backend received data:", data)

        skus = data.get("skus")
        if not isinstance(skus, list) or not skus:
            return APIResponse.respond({"message": "Invalid or empty SKUs array"}, 400)

        # 1. Fetch ticket
        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return APIResponse.respond({"message": f"Ticket {ticket_id} not found"}, 404)

        # 2. Delete old SKUs for this ticket
        db.session.query(TicketSku).filter_by(ticket_id=ticket_id).delete()

        # 3. Insert new SKUs
        new_skus = []
        for s in skus:
            new_sku = TicketSku(
                ticket_id=ticket_id,
                sku_id=s.get("sku_id"),
                qty=s.get("qty"),
                uom=s.get("uom")  # will be None for now, later frontend sends it
            )
            db.session.add(new_sku)
            new_skus.append(new_sku)

        # 4. Update audit fields
        ticket.updated_by = user_id

        db.session.commit()

        return APIResponse.respond({
            "message": "Ticket SKUs updated successfully",
            "ticket_id": ticket.project_id,
            "skus": [
                {"sku_id": ts.sku_id, "qty": ts.qty, "uom": ts.uom}
                for ts in new_skus
            ]
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)



@ticket_resources.route("/ticket-details/<int:ticket_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2,])
def get_ticket_sku_details(user_id, user_role, ticket_id):
    """
    Fetch a ticket by ID, including its SKUs and related details.
    """
    try:
        # 1. Fetch Ticket
        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return APIResponse.respond({"message": f"Ticket ID {ticket_id} not found"}, 404)

        # 2. Serialize Ticket Data
        ticket_data = {
            "ticket_id": ticket.project_id,
            "project_name": ticket.project_name,
            "requester_id": ticket.requester_id,
            "owner_id": ticket.owner_id,
            "deadline_date": ticket.deadline_date,
            "remarks": ticket.remarks,
            "state": ticket.state,
            "status": ticket.status,
            "created_at": ticket.created_at,
            "updated_at": ticket.updated_at,
            "skus": []
        }

        # 3. Fetch Related SKUs
        ticket_skus = db.session.query(TicketSku).filter_by(ticket_id=ticket_id).all()
        for ts in ticket_skus:
            ticket_data["skus"].append({
                "id": ts.id,
                "sku_id": ts.sku_id,
                "sku_name": ts.sku.sku if ts.sku else None,
                "qty": ts.qty,
                "uom": ts.uom,
            })

        # 4. Optionally include requester and owner names
        requester = db.session.get(User, ticket.requester_id)
        owner = db.session.get(User, ticket.owner_id)

        ticket_data["requester_name"] = requester.email if requester else None
        ticket_data["owner_name"] = owner.email if owner else None

        print("Serialized Ticket Data:", ticket_data)

        return APIResponse.respond(ticket_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
   
        


    









