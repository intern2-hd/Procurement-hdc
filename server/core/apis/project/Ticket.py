from core.apis.project.schema import ticket_schema

from core.models.Project.Ticket import Ticket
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


<<<<<<< HEAD

=======
>>>>>>> main
@ticket_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def list_all(user_id, user_role):
    try:
<<<<<<< HEAD
        tickets = db.session.execute(db.select(Ticket)).scalars().all()

        if not tickets:
            return APIResponse.respond({"message": "No Tickets in the database"}, 204)

        serialized_tickets = []
        for t in tickets:
            ticket_data = ticket_schema.dump(t)
            try:
                ticket_data["skus"] = json.loads(t.uom) if t.uom else []
            except (ValueError, TypeError):
                ticket_data["skus"] = []
            serialized_tickets.append(ticket_data)
=======

        tickets = db.session.execute(db.select(Ticket)).scalars().all()
        print(tickets)

        if not tickets:
            # Respond with 204 No Content if the list is empty
            return APIResponse.respond({"message": "No Tcikets in the database"}, 204)

        # Serialize the list of tickets using the schema.
        # The 'many=True' flag ensures the schema handles an array of objects.
        serialized_tickets = ticket_schema.dump(tickets, many=True)
        print(serialized_tickets, "serialized tickets")
>>>>>>> main

        return APIResponse.respond(serialized_tickets, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
<<<<<<< HEAD




@ticket_resources.route("/update-skus/<int:ticket_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def update_ticket_skus(user_id, user_role, ticket_id):
    """
    Update SKUs/Qty for a given ticket by storing them as JSON in the `uom` field.
    """
    try:
        data = request.get_json()
        print(data,"Backend received data")
        skus = data.get("skus")

        if not isinstance(skus, list) or not skus:
            return APIResponse.respond({"message": "Invalid or empty SKUs array"}, 400)

        ticket = db.session.get(Ticket, ticket_id)
        if not ticket:
            return APIResponse.respond({"message": f"Ticket {ticket_id} not found"}, 404)

        # Save skus as JSON string in uom column
        ticket.uom = json.dumps(skus)

        ticket.updated_by = user_id
        db.session.commit()

        return APIResponse.respond({
            "message": "Ticket SKUs updated successfully",
            "ticket_id": ticket.project_id,
            "skus": skus
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


        
        


    








=======
>>>>>>> main
