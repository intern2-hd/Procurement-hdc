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
from sqlalchemy import func
from core.models.Project.Notification_ticket import TicketNotification

social_ticket_resources = Blueprint("social_ticket_resources", __name__)

@social_ticket_resources.route("/social-ticket-creation", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_social_tickets(user_id, user_role):
    tickets_json = request.form.get("tickets_data")
    if not tickets_json:
        return APIResponse.respond({"message": "No ticket data provided"}, 400)

    try:
        tickets_list = json.loads(tickets_json)
    except Exception:
        return APIResponse.respond({"message": "Invalid JSON format"}, 400)

    created_tickets = []

    try:
        for index, data in enumerate(tickets_list):
            subject = data.get("subject")
            if not subject:
                return APIResponse.respond({"message": f"Subject required at row {index + 1}"}, 400)

            # 1. Handle Recursive Parent Link
            parent_id = data.get("parent_id")
            # If parent_id is passed, we fetch the parent to inherit platform/numbering
            parent_ticket = None
            if parent_id:
                parent_ticket = SocialTicket.query.get(parent_id)

            # 2. Handle Optional Fields
            agent_id = data.get("assigned_agent_id")
            assigned_agent_id = agent_id if agent_id and int(agent_id) > 0 else None
            
            deadline = data.get("deadline_date")
            deadline_date = deadline if deadline and deadline != "" else None

            # 3. Create Recursive Ticket
            new_ticket = SocialTicket(
                parent_id=parent_id if parent_id else None,
                subject=subject,
                description=data.get("description"),
                priority=data.get("priority", "Medium"),
                assigned_agent_id=assigned_agent_id,
                deadline_date=deadline_date,
                created_by=user_id,
                # Inherit platform from parent if it exists, else use data or default
                source_platform=parent_ticket.source_platform if parent_ticket else data.get("source_platform", "Manual"),
                status="Raised"
            )

            db.session.add(new_ticket)
            created_tickets.append(new_ticket)
        
        db.session.flush() # Flush to generate IDs for ticket numbering
        
        # 4. Handle Ticket Numbering (Recursive Format)
        for ticket in created_tickets:
            if ticket.parent_id:
                parent = SocialTicket.query.get(ticket.parent_id)
                sub_count = parent.sub_tickets.count()
                ticket.ticket_number = f"{parent.ticket_number}-{sub_count}"
            else:
                ticket.ticket_number = f"SOC-{ticket.id}"

        db.session.commit()

        return APIResponse.respond({
            "message": f"Successfully created {len(created_tickets)} tickets",
            "ticket_ids": [t.id for t in created_tickets]
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
    

@social_ticket_resources.route("/get-Allsocial-tickets", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_social_tickets(user_id, user_role):
    try:
        status_filter = request.args.get('status')
        
        # 1. Filter only Root Tickets (parent_id is None) to avoid duplicates in the main list
        query = SocialTicket.query.filter(SocialTicket.parent_id == None).options(
            joinedload(SocialTicket.assigned_agent),
            joinedload(SocialTicket.creator_user) 
        )
        
        if status_filter:
            query = query.filter(SocialTicket.status == status_filter)
            
        tickets = query.order_by(SocialTicket.created_at.desc()).all()
        
        result = []
        for t in tickets:
            latest = t.remarks_list.order_by(SocialTicketRemark.created_at.desc()).first()
            
            # 2. Calculate the number of child tickets
            # Using .count() on the dynamic relationship 'sub_tickets'
            sub_ticket_count = t.sub_tickets.count()
            
            result.append({
                "id": t.id,
                "ticket_number": t.ticket_number,
                "subject": t.subject,
                "description": t.description,
                "status": t.status,
                "priority": t.priority,
                "source_platform": t.source_platform,
                "sub_ticket_count": sub_ticket_count, # Sending the number to frontend
                "deadline_date": t.deadline_date.isoformat() if t.deadline_date else None,
                "created_at": t.created_at.isoformat(),
                "assigned_agent": {
                    "id": t.assigned_agent.id,
                    "name": t.assigned_agent.name or t.assigned_agent.email.split('@')[0],
                    "email": t.assigned_agent.email
                } if t.assigned_agent else None,
                "created_by": {
                    "id": t.creator_user.id if t.creator_user else None,
                    "name": t.creator_user.name or t.creator_user.email.split('@')[0] if t.creator_user else "System",
                    "email": t.creator_user.email if t.creator_user else None
                },
                "latest_remark": {
                    "text": latest.remark_text,
                    "user_name": latest.user.name or latest.user.email.split('@')[0],
                    "created_at": latest.created_at.isoformat()
                } if latest else None
            })

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        logging.error(f"Error fetching social tickets: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)





@social_ticket_resources.route("/update-social-ticket/<int:ticket_id>", methods=["PATCH"], strict_slashes=False)
@check_jwt
def update_social_ticket(user_id, user_role, ticket_id):
    data = request.json
    ticket = SocialTicket.query.get_or_404(ticket_id)
    
    # Define authorization: Is the user the creator or an Admin?
    # (Assuming roles 1 and 2 are SuperAdmin/Admin)
    is_creator = (ticket.created_by == user_id)
    is_admin = (user_role in [1, 2])

    try:
        # 1. Update Status (Usually anyone assigned or the creator can do this)
        if "status" in data:
            ticket.status = data["status"]
            # If status becomes "Accepted", you might want to track accepted_at
            if data["status"] == "Accepted" and not ticket.accepted_at:
                ticket.accepted_at = helpers.get_ist_now()

            if data["status"] == "Completed" and not ticket.completed_at:
                ticket.completed_at = helpers.get_ist_now()

            if data["status"] == "Cancelled" and not ticket.cancelled_at:
                ticket.cancelled_at = helpers.get_ist_now()        
        
        # 2. Update Deadline (RESTRICTED)
        if "deadline_date" in data:
            if not (is_creator or is_admin):
                return APIResponse.respond({"message": "Only the requester can update the deadline"}, 403)
            
            val = data["deadline_date"]
            ticket.deadline_date = val if val and val != "" else None
            
        # 3. Update Owner/Agent (RESTRICTED)
        if "assigned_agent_id" in data:
            if not (is_creator or is_admin):
                return APIResponse.respond({"message": "Only the requester can assign or change the owner"}, 403)
            
            agent_id = data["assigned_agent_id"]
            ticket.assigned_agent_id = agent_id if agent_id and int(agent_id) > 0 else None

        # Audit trailing
        ticket.updated_by = user_id
        ticket.updated_at = helpers.get_ist_now()

        db.session.commit()
        
        return APIResponse.respond({
            "message": "Ticket updated successfully",
            "id": ticket.id
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@social_ticket_resources.route("/add-remark/<int:ticket_id>", methods=["POST"], strict_slashes=False)
@check_jwt
def add_social_ticket_remark(user_id, user_role, ticket_id):
    data = request.json
    remark_text = data.get("remark_text")

    if not remark_text:
        return APIResponse.respond({"message": "Remark text is required"}, 400)

    try:
        # 1. Verify ticket exists
        ticket = SocialTicket.query.get_or_404(ticket_id)

        # 2. Create the remark
        new_remark = SocialTicketRemark(
            ticket_id=ticket_id,
            user_id=user_id,
            remark_text=remark_text
        )
        db.session.add(new_remark)
        
        # 3. Update the main ticket's audit fields
        ticket.updated_at = helpers.get_ist_now()
        ticket.updated_by = user_id

        # --- 🌟 NEW: NOTIFICATION LOGIC 🌟 ---
        # Identify recipients: Assigned Agent and Ticket Creator
        # We use a set to ensure if the Creator is also the Agent, they don't get 2 notifications
        recipients = {ticket.assigned_agent_id, ticket.created_by}
        
        # Remove the current user (don't notify yourself) and any None values
        recipients.discard(user_id)
        recipients.discard(None)

        author = User.query.get(user_id)

        for recipient_id in recipients:
            notification = TicketNotification(
                recipient_id=recipient_id,
                sender_id=user_id,
                social_ticket_id=ticket.id, # Ensure you added this column to TicketNotification
                event_type="SOCIAL_REMARK_ADDED",
                ticket_type="Social-ticket",
                title=f"New Remark: {ticket.ticket_number or 'Social Ticket'}",
                message=f"{author.name or 'Someone'} added a remark: {remark_text[:50]}...",
                is_read=False,
                created_at=helpers.get_ist_now()
            )
            print(f"Creating notification for recipient_id={recipient_id} about ticket_id={ticket.id},{notification}")
            db.session.add(notification)
        # ---------------------------------------

        db.session.commit()

        return APIResponse.respond({
            "message": "Remark added and notifications sent",
            "remark": {
                "id": new_remark.id,
                "text": new_remark.remark_text,
                "created_at": new_remark.created_at.isoformat()
            }
        }, 201)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
    



@social_ticket_resources.route(
    "/get-ticket-details/<int:ticket_id>",
    methods=["GET"],
    strict_slashes=False
)
@check_jwt
def get_social_ticket_details(user_id, user_role, ticket_id):
    try:
        # 1. Fetch main ticket (safe, single query)
        ticket = SocialTicket.query.get_or_404(ticket_id)

        # 2. Fetch remarks + users in ONE query
        remarks_q = (
            SocialTicketRemark.query
            .filter(SocialTicketRemark.ticket_id == ticket.id)
            .join(User)
            .order_by(SocialTicketRemark.created_at.asc())
            .all()
        )

        remarks = [
            {
                "id": r.id,
                "text": r.remark_text,
                "created_at": r.created_at.isoformat(),
                "user_name": r.user.name or r.user.email.split("@")[0],
                "user_email": r.user.email,
            }
            for r in remarks_q
        ]

        # 3. Fetch sub-tickets (dynamic → manual)
        subs = ticket.sub_tickets.all()

        # 4. Collect agent IDs (bulk fetch users)
        agent_ids = {s.assigned_agent_id for s in subs if s.assigned_agent_id}
        agents = (
            User.query.filter(User.id.in_(agent_ids)).all()
            if agent_ids else []
        )
        agent_map = {u.id: u for u in agents}

        created_by = {s.created_by for s in subs if s.created_by}
        creators = (
            User.query.filter(User.id.in_(created_by)).all()
            if created_by else []
        )
        creator_map = {u.id: u for u in creators}

        sub_tickets = []
        for sub in subs:
            agent = agent_map.get(sub.assigned_agent_id)
            creator = creator_map.get(sub.created_by)
            sub_tickets.append({
                "id": sub.id,
                "ticket_number": sub.ticket_number,
                "subject": sub.subject,
                "status": sub.status,
                "priority": sub.priority,
                "assigned_agent": (
                    {
                        "id": agent.id,
                        "name": agent.name or agent.email.split("@")[0],
                        "email": agent.email,
                    }
                    if agent else None
                ),
                "created_by": (
                    {
                        "id": creator.id,
                        "name": creator.name or creator.email.split("@")[0],
                        "email": creator.email,
                    }
                    if creator else {"name": "System"}
                ),
                "deadline_date": (
                    sub.deadline_date.isoformat()
                    if sub.deadline_date else None
                ),
                "created_at": sub.created_at.isoformat(),
            })

        # 5. Final response
        return APIResponse.respond({
            "id": ticket.id,
            "parent_id": ticket.parent_id,
            "ticket_number": ticket.ticket_number,
            "subject": ticket.subject,
            "description": ticket.description,
            "status": ticket.status,
            "priority": ticket.priority,
            "created_at": ticket.created_at.isoformat(),
            "deadline_date": (
                ticket.deadline_date.isoformat()
                if ticket.deadline_date else None
            ),
            "remarks": remarks,
            "sub_tickets": sub_tickets,
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)

