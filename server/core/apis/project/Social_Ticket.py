import json
import logging
from flask import Blueprint, request
from core import db
from core.models.Project.Social_Ticket import SocialTicket,SocialTicketRemark # Ensure this import is correct
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
from sqlalchemy.orm import joinedload

social_ticket_resources = Blueprint("social_ticket_resources", __name__)

@social_ticket_resources.route("/social-ticket-creation", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10]) # Use the same roles as your main ticket API
def create_social_tickets(user_id, user_role):
    # 1. Get JSON data from the form-data
    tickets_json = request.form.get("tickets_data")
    if not tickets_json:
        return APIResponse.respond({"message": "No ticket data provided"}, 400)

    try:
        tickets_list = json.loads(tickets_json)
    except Exception as e:
        return APIResponse.respond({"message": "Invalid JSON format"}, 400)

    created_tickets = []

    try:
        # 2. Iterate and Create Tickets
        for index, data in enumerate(tickets_list):
            subject = data.get("subject")
            assigned_agent_id = data.get("assigned_agent_id")

            if not subject or not assigned_agent_id:
                return APIResponse.respond(
                    {"message": f"Subject and Assigned Agent are required at row {index + 1}"}, 400
                )

            # Create the Social Ticket Object
            new_ticket = SocialTicket(
                subject=subject,
                description=data.get("description"),
                priority=data.get("priority", "Medium"),
                assigned_agent_id=assigned_agent_id,
                deadline_date=data.get("deadline_date"),
                
                created_by=user_id,
                source_platform=data.get("source_platform", "Manual"),

                status="Recieved"
            )

            db.session.add(new_ticket)
            created_tickets.append(new_ticket)
        
        # Flush to get the IDs before commit if needed for notifications
        db.session.flush()

        # 3. Add Basic Notifications (Optional - but recommended for consistency)
        # You can reuse your TicketNotification model or create a specific one for Social
        # For now, let's assume you want to notify the agent.

        db.session.commit()

        # 4. Trigger Async Emails (Optional)
        # You would create a specific template 'social_ticket_email' in your helpers
        current_user = User.query.get(user_id)
        sender_name = current_user.name if current_user else "System"

        for ticket in created_tickets:
            agent = User.query.get(ticket.assigned_agent_id)
            if agent and agent.email:
                recipients = [agent.email, "social-support@hairdramacompany.com"] # Add team lead
                
                # Note: You'll need to define 'send_social_ticket_email_async' in your helpers
                # helpers.send_social_ticket_email_async(
                #     subject=f"📱 New Social Ticket: {ticket.subject}",
                #     recipients=recipients,
                #     ticket=ticket,
                #     sender_name=sender_name
                # )

        # 5. Return success
        return APIResponse.respond({
            "message": f"Successfully created {len(created_tickets)} social tickets",
            "ticket_ids": [t.id for t in created_tickets]
        }, 200)

    except Exception as e:
        
       
        return HDCoError.server_error(rollback_db=True, error=e)
    

@social_ticket_resources.route("/get-Allsocial-tickets", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_social_tickets(user_id, user_role):
    try:
        # 1. Get query parameters for filtering (optional)
        status_filter = request.args.get('status')
        
        # 2. Build Query with Agent details joined
        query = SocialTicket.query.options(joinedload(SocialTicket.assigned_agent))
        
        if status_filter:
            query = query.filter(SocialTicket.status == status_filter)
            
        # Order by newest first
        tickets = query.order_by(SocialTicket.created_at.desc()).all()
        
        # 3. Format response
        result = []
        for t in tickets:
            result.append({
                "id": t.id,
                "ticket_number": t.ticket_number,
                "subject": t.subject,
                "description": t.description,
                "status": t.status,
                "priority": t.priority,
                "source_platform": t.source_platform,
                "deadline_date": t.deadline_date.isoformat() if t.deadline_date else None,
                "created_at": t.created_at.isoformat(),
                "assigned_agent": {
                    "id": t.assigned_agent.id,
                    "name": t.assigned_agent.name,
                    "email": t.assigned_agent.email
                } if t.assigned_agent else None,
                "created_by": {
                    "id": t.created_by,
                    "name": User.query.get(t.created_by).name if t.created_by else "System",
                    "email": User.query.get(t.created_by).email if t.created_by else None
                },
                
            })

        return APIResponse.respond(result, 200)

    except Exception as e:
        logging.error(f"Error fetching social tickets: {str(e)}")
        return HDCoError.server_error(error=e)