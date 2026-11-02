import json
import logging
from flask import Blueprint, request
from core import db
from core.models.Project.Social_Ticket import SocialTicket, SocialTicketRemark
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy import func, or_
from core.models.Project.Notification_ticket import TicketNotification
from core.libs.helpers import (
    datetime,
    send_ticket_email_async,
    ticket_created_email,
    send_inventory_update_email,
    send_status_update_email,
    send_sent_sku_info_email,
    customization_ticket_email,
    send_packaging_stock_journal_email,
    social_ticket_created_email,
    social_ticket_update_email,
)

social_ticket_resources = Blueprint("social_ticket_resources", __name__)


@social_ticket_resources.route(
    "/check-creation-lock",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
def check_social_ticket_creation_lock(user_id, user_role):
    """
    Check if the user is locked from creating new tickets due to
    having main tickets currently in 'Completed' status.
    Returns lock status and list of completed main tickets needing closure.
    """
    try:
        completed_main_tickets = (
            SocialTicket.query.filter(
                SocialTicket.created_by == user_id,
                SocialTicket.status == "Completed",
                SocialTicket.parent_id.is_(None),
            )
            .order_by(SocialTicket.id.desc())
            .all()
        )

        ticket_list = [
            {
                "id": t.id,
                "ticket_number": t.ticket_number or f"SOC-{t.id}",
                "subject": t.subject,
                "status": t.status,
                "ticket_type": t.ticket_type,
                "priority": t.priority,
                "assigned_agent_name": (
                    t.assigned_agent.name or t.assigned_agent.email
                    if t.assigned_agent
                    else None
                ),
                "created_at": (
                    t.created_at.strftime("%d-%m-%Y %H:%M")
                    if t.created_at
                    else None
                ),
                "completed_at": (
                    t.completed_at.strftime("%d-%m-%Y %H:%M")
                    if t.completed_at
                    else None
                ),
            }
            for t in completed_main_tickets
        ]

        return APIResponse.respond(
            {
                "is_locked": len(completed_main_tickets) > 0,
                "completed_tickets": ticket_list,
            },
            200,
        )
    except Exception as e:
        logging.error(f"Error checking creation lock for user {user_id}: {str(e)}")
        return APIResponse.respond(
            {
                "message": "Failed to check ticket creation lock",
                "error": str(e),
            },
            500,
        )


@social_ticket_resources.route(
    "/social-ticket-creation",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def create_social_tickets(user_id, user_role):

    tickets_json = request.form.get(
        "tickets_data"
    )

    if not tickets_json:
        return APIResponse.respond(
            {
                "message":
                "No ticket data provided"
            },
            400,
        )

    try:
        tickets_list = json.loads(
            tickets_json
        )

    except Exception:

        return APIResponse.respond(
            {
                "message":
                "Invalid JSON format"
            },
            400,
        )

    # ---------------------------------
    # 🔒 LOCK CHECK: User Completed Main Tickets
    # If the user (requester) has already created main tickets that are in 'Completed' status,
    # block ticket creation until those tickets are updated to 'Closed' or 'Cancelled'.
    # ---------------------------------
    completed_main_tickets = (
        SocialTicket.query.filter(
            SocialTicket.created_by == user_id,
            SocialTicket.status == "Completed",
            SocialTicket.parent_id.is_(None),
        )
        .order_by(SocialTicket.id.desc())
        .all()
    )

    if completed_main_tickets:
        ticket_list = [
            {
                "id": t.id,
                "ticket_number": t.ticket_number or f"SOC-{t.id}",
                "subject": t.subject,
                "status": t.status,
                "ticket_type": t.ticket_type,
                "priority": t.priority,
                "assigned_agent_name": (
                    t.assigned_agent.name or t.assigned_agent.email
                    if t.assigned_agent
                    else None
                ),
                "created_at": (
                    t.created_at.strftime("%d-%m-%Y %H:%M")
                    if t.created_at
                    else None
                ),
                "completed_at": (
                    t.completed_at.strftime("%d-%m-%Y %H:%M")
                    if t.completed_at
                    else None
                ),
            }
            for t in completed_main_tickets
        ]
        ticket_nums = [t.ticket_number or f"SOC-{t.id}" for t in completed_main_tickets]
        return APIResponse.respond(
            {
                "message": (
                    f"Ticket creation is locked. You have {len(completed_main_tickets)} completed ticket(s) "
                    f"({', '.join(ticket_nums)}) that must be updated to Closed or Cancelled before creating a new ticket."
                ),
                "is_locked": True,
                "completed_tickets": ticket_list,
            },
            400,
        )

    created_tickets = []

    try:

        # ---------------------------------
        # ✅ CREATE TICKETS
        # ---------------------------------

        for index, data in enumerate(
            tickets_list
        ):

            subject = data.get(
                "subject"
            )

            if not subject:

                return APIResponse.respond(
                    {
                        "message":
                        f"Subject required at row {index + 1}"
                    },
                    400,
                )

            # ---------------------------------
            # ✅ Parent Ticket Logic
            # ---------------------------------

            parent_id = data.get(
                "parent_id"
            )

            parent_ticket = None

            if parent_id:

                parent_ticket = (
                    SocialTicket.query.get(
                        parent_id
                    )
                )

            # ---------------------------------
            # ✅ Optional Fields
            # ---------------------------------

            agent_id = data.get(
                "assigned_agent_id"
            )

            assigned_agent_id = (
                int(agent_id)
                if agent_id
                and int(agent_id) > 0
                else None
            )

            deadline = data.get(
                "deadline_date"
            )

            deadline_date = (
                deadline
                if deadline
                and deadline != ""
                else None
            )

            # ---------------------------------
            # ✅ Create Ticket
            # ---------------------------------

            new_ticket = SocialTicket(

                parent_id=(
                    parent_id
                    if parent_id
                    else None
                ),

                subject=subject,

                description=data.get(
                    "description"
                ),

                priority=data.get(
                    "priority",
                    "Medium",
                ),

                assigned_agent_id=(
                    assigned_agent_id
                ),

                deadline_date=(
                    deadline_date
                ),

                created_by=user_id,

                source_platform=(
                    parent_ticket.source_platform
                    if parent_ticket
                    else data.get(
                        "source_platform",
                        "Manual",
                    )
                ),

                source_link=data.get(
                    "source_link"
                ),

                customer_handle=data.get(
                    "customer_handle"
                ),

                customer_name=data.get(
                    "customer_name"
                ),

                customer_phone=data.get(
                    "customer_phone"
                ),

                ticket_type=(
                    data.get("ticket_type")
                    if data.get("ticket_type") in ["Content", "Creatives", "Content + Creative"]
                    else "Content"
                ),

                reference_ticket_id=(
                    data.get("reference_ticket_id")
                    if data.get("reference_ticket_id")
                    else None
                ),

                status="Raised",
            )

            db.session.add(
                new_ticket
            )

            created_tickets.append(
                new_ticket
            )

        # ---------------------------------
        # ✅ Flush IDs
        # ---------------------------------

        db.session.flush()

        # ---------------------------------
        # ✅ Ticket Numbering
        # ---------------------------------

        for ticket in created_tickets:

            if ticket.parent_id:

                parent = (
                    SocialTicket.query.get(
                        ticket.parent_id
                    )
                )

                sub_count = (
                    parent.sub_tickets.count()
                )

                ticket.ticket_number = (
                    f"{parent.ticket_number}-{sub_count}"
                )

            else:

                ticket.ticket_number = (
                    f"SOC-{ticket.id}"
                )

        # ---------------------------------
        # ✅ Commit DB
        # ---------------------------------

        db.session.commit()

        # ---------------------------------
        # ✅ SEND EMAILS
        # ---------------------------------

        created_by_user = (
            User.query.get(user_id)
        )

        created_by_name = (
            created_by_user.email
            if created_by_user
            else "System"
        )

        for ticket in created_tickets:

            # ✅ Skip if no assigned agent
            if not ticket.assigned_agent_id:
                continue

            assigned_user = (
                User.query.get(
                    ticket.assigned_agent_id
                )
            )

            # ✅ Skip if no email
            if (
                not assigned_user
                or not assigned_user.email
            ):
                continue

            recipients = [
                assigned_user.email,
            ]

            # ✅ Optional Internal CC
            recipients.extend([
                "utsav@hardramacompany.com",
                
            ])

            # ✅ Subject
            subject = (
                f"📱 New Social Ticket Assigned | "
                f"{ticket.ticket_number}"
            )

            # ✅ HTML
            html = (
                social_ticket_created_email(
                    ticket=ticket,
                    created_by_name=created_by_name,
                )
            )

            # ✅ Async Mail Send
            send_ticket_email_async(
                subject=subject,
                recipients=recipients,
                html=html,
            )

        # ---------------------------------
        # ✅ RESPONSE
        # ---------------------------------

        return APIResponse.respond(
            {
                "message":
                f"Successfully created {len(created_tickets)} tickets",

                "ticket_ids": [
                    t.id
                    for t in created_tickets
                ],
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )
    




@social_ticket_resources.route(
    "/get-Allsocial-tickets",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_social_tickets(user_id, user_role):

    try:

        status_filter = request.args.get("status")

        # -----------------------------------
        # BASE QUERY
        # -----------------------------------
        query = (
            db.session.query(SocialTicket)
            .options(
                joinedload(SocialTicket.assigned_agent),
                joinedload(SocialTicket.creator_user),
                joinedload(SocialTicket.reference_ticket),
            )
            .filter(
                SocialTicket.parent_id.is_(None)
            )
        )

        # -----------------------------------
        # STATUS FILTER
        # -----------------------------------
        if status_filter:
            query = query.filter(
                SocialTicket.status == status_filter
            )

        # -----------------------------------
        # FETCH TICKETS
        # -----------------------------------
        tickets = (
            query.order_by(
                SocialTicket.created_at.desc()
            ).all()
        )

        # -----------------------------------
        # SUB TICKET COUNTS
        # -----------------------------------
        sub_ticket_counts = dict(
            db.session.query(
                SocialTicket.parent_id,
                func.count(SocialTicket.id),
            )
            .filter(
                SocialTicket.parent_id.isnot(None)
            )
            .group_by(SocialTicket.parent_id)
            .all()
        )

        result = []

        # -----------------------------------
        # SERIALIZE
        # -----------------------------------
        for t in tickets:

            # ✅ Latest Remark
            latest = (
                SocialTicketRemark.query
                .filter_by(ticket_id=t.id)
                .order_by(
                    SocialTicketRemark.created_at.desc()
                )
                .first()
            )

            result.append(
                {
                    "id": t.id,

                    "ticket_number": t.ticket_number,

                    "subject": t.subject,

                    "description": t.description,

                    "status": t.status,

                    "priority": t.priority,

                    "ticket_type": getattr(t, "ticket_type", "Content") or "Content",

                    "reference_ticket_id": t.reference_ticket_id,

                    "reference_ticket_number": (
                        t.reference_ticket.ticket_number if t.reference_ticket else None
                    ),

                    "source_platform": t.source_platform,

                    "source_link": t.source_link,

                    "customer_handle": t.customer_handle,

                    "customer_name": t.customer_name,

                    "customer_phone": t.customer_phone,

                    "deadline_date": (
                        t.deadline_date.isoformat()
                        if t.deadline_date
                        else None
                    ),

                    "created_at": (
                        t.created_at.isoformat()
                        if t.created_at
                        else None
                    ),

                    "updated_at": (
                        t.updated_at.isoformat()
                        if t.updated_at
                        else None
                    ),

                    "accepted_at": (
                        t.accepted_at.isoformat()
                        if t.accepted_at
                        else None
                    ),

                    "completed_at": (
                        t.completed_at.isoformat()
                        if t.completed_at
                        else None
                    ),

                    "cancelled_at": (
                        t.cancelled_at.isoformat()
                        if t.cancelled_at
                        else None
                    ),

                    # ✅ Sub Ticket Count
                    "sub_ticket_count": (
                        sub_ticket_counts.get(
                            t.id,
                            0,
                        )
                    ),

                    # ✅ Assigned Agent
                    "assigned_agent": (
                        {
                            "id": t.assigned_agent.id,

                            "name": (
                                t.assigned_agent.name
                                or t.assigned_agent.email.split("@")[0]
                            ),

                            "email": t.assigned_agent.email,
                        }
                        if t.assigned_agent
                        else None
                    ),

                    # ✅ Creator
                    "created_by": (
                        {
                            "id": (
                                t.creator_user.id
                                if t.creator_user
                                else None
                            ),

                            "name": (
                                t.creator_user.name
                                or t.creator_user.email.split("@")[0]
                            )
                            if t.creator_user
                            else "System",

                            "email": (
                                t.creator_user.email
                                if t.creator_user
                                else None
                            ),
                        }
                    ),

                    # ✅ Latest Remark
                    "latest_remark": (
                        {
                            "text": latest.remark_text,

                            "user_name": (
                                latest.user.name
                                or latest.user.email.split("@")[0]
                            )
                            if latest.user
                            else "Unknown",

                            "created_at": (
                                latest.created_at.isoformat()
                            ),
                        }
                        if latest
                        else None
                    ),
                }
            )

        return APIResponse.respond(
            result,
            200,
        )

    except Exception as e:

        db.session.rollback()

        logging.error(
            f"Error fetching social tickets: {str(e)}"
        )

        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )





@social_ticket_resources.route(
    "/update-social-ticket/<int:ticket_id>",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
def update_social_ticket(
    user_id,
    user_role,
    ticket_id,
):

    data = request.json

    ticket = (
        SocialTicket.query.get_or_404(
            ticket_id
        )
    )

    # ---------------------------------
    # ✅ AUTHORIZATION
    # ---------------------------------

    is_creator = (
        ticket.created_by == user_id
    )

    is_admin = (
        user_role in [1, 2]
    )

    try:

        # ---------------------------------
        # ✅ Track Changes
        # ---------------------------------

        changes = []

        old_status = ticket.status
        old_deadline = (
            ticket.deadline_date
        )
        old_agent_id = (
            ticket.assigned_agent_id
        )

        # ---------------------------------
        # ✅ STATUS UPDATE
        # ---------------------------------

        if "status" in data:

            new_status = data["status"]

            if (
                new_status
                and new_status != ticket.status
            ):

                ticket.status = new_status

                changes.append(
                    f"Status changed from "
                    f"{old_status} → {new_status}"
                )

                # Accepted
                if (
                    new_status == "Accepted"
                    and not ticket.accepted_at
                ):

                    ticket.accepted_at = (
                        helpers.get_ist_now()
                    )

                # Completed
                if (
                    new_status == "Completed"
                    and not ticket.completed_at
                ):

                    ticket.completed_at = (
                        helpers.get_ist_now()
                    )

                # Cancelled
                if (
                    new_status == "Cancelled"
                    and not ticket.cancelled_at
                ):

                    ticket.cancelled_at = (
                        helpers.get_ist_now()
                    )

        # ---------------------------------
        # ✅ DEADLINE UPDATE
        # ---------------------------------

        if "deadline_date" in data:

            if not (
                is_creator
                or is_admin
            ):

                return APIResponse.respond(
                    {
                        "message":
                        "Only the requester can update the deadline"
                    },
                    403,
                )

            val = data["deadline_date"]

            new_deadline = (
                val
                if val
                and val != ""
                else None
            )

            if (
                str(old_deadline)
                != str(new_deadline)
            ):

                changes.append(
                    f"Deadline updated from "
                    f"{old_deadline} → {new_deadline}"
                )

            ticket.deadline_date = (
                new_deadline
            )

        # ---------------------------------
        # ✅ AGENT UPDATE
        # ---------------------------------

        if "assigned_agent_id" in data:

            if not (
                is_creator
                or is_admin
            ):

                return APIResponse.respond(
                    {
                        "message":
                        "Only the requester can assign or change the owner"
                    },
                    403,
                )

            agent_id = data.get(
                "assigned_agent_id"
            )

            new_agent_id = (
                int(agent_id)
                if agent_id
                and int(agent_id) > 0
                else None
            )

            if (
                old_agent_id
                != new_agent_id
            ):

                old_agent = (
                    User.query.get(
                        old_agent_id
                    )
                    if old_agent_id
                    else None
                )

                new_agent = (
                    User.query.get(
                        new_agent_id
                    )
                    if new_agent_id
                    else None
                )

                changes.append(
                    f"Assigned agent changed from "
                    f"{old_agent.email if old_agent else 'None'} "
                    f"→ "
                    f"{new_agent.email if new_agent else 'None'}"
                )

            ticket.assigned_agent_id = (
                new_agent_id
            )

        # ---------------------------------
        # ✅ TICKET TYPE UPDATE
        # ---------------------------------

        if "ticket_type" in data:

            new_ticket_type = data["ticket_type"]

            if (
                new_ticket_type in ["Content", "Creatives", "Content + Creative"]
                and new_ticket_type != ticket.ticket_type
            ):

                changes.append(
                    f"Ticket type changed from "
                    f"{ticket.ticket_type} → {new_ticket_type}"
                )

                ticket.ticket_type = new_ticket_type

        # ---------------------------------
        # ✅ AUTOMATED CREATIVE TICKET SPAWN
        # If Content + Creative is Closed, spawn Creatives ticket assigned to Sanket
        # ---------------------------------

        spawned_ticket = None

        if (
            "status" in data
            and data.get("status") == "Closed"
            and ticket.ticket_type == "Content + Creative"
        ):

            existing_spawn = SocialTicket.query.filter_by(
                reference_ticket_id=ticket.id
            ).first()

            if not existing_spawn:

                sanket_user = User.query.filter(
                    User.email.ilike("sanket@hairdramacompany.com")
                ).first()

                sanket_id = sanket_user.id if sanket_user else None

                spawned_ticket = SocialTicket(
                    parent_id=None,
                    subject=(
                        f"[Creative] {ticket.subject}"
                        if not ticket.subject.startswith("[Creative]")
                        else ticket.subject
                    ),
                    description=ticket.description,
                    priority=ticket.priority,
                    deadline_date=ticket.deadline_date,
                    source_platform=ticket.source_platform,
                    source_link=ticket.source_link,
                    customer_handle=ticket.customer_handle,
                    customer_name=ticket.customer_name,
                    customer_phone=ticket.customer_phone,
                    ticket_type="Creatives",
                    reference_ticket_id=ticket.id,
                    assigned_agent_id=sanket_id,
                    created_by=user_id,
                    status="Raised",
                )

                db.session.add(spawned_ticket)
                db.session.flush()
                spawned_ticket.ticket_number = f"SOC-{spawned_ticket.id}"

                # Cross-referencing remarks
                remark_original = SocialTicketRemark(
                    ticket_id=ticket.id,
                    user_id=user_id,
                    remark_text=(
                        f"System: Ticket closed. Follow-up Creative ticket "
                        f"{spawned_ticket.ticket_number} auto-generated and assigned to Sanket."
                    ),
                )

                remark_spawned = SocialTicketRemark(
                    ticket_id=spawned_ticket.id,
                    user_id=user_id,
                    remark_text=(
                        f"System: Creative ticket generated from closed Content + Creative ticket "
                        f"{ticket.ticket_number or f'SOC-{ticket.id}'}."
                    ),
                )

                db.session.add(remark_original)
                db.session.add(remark_spawned)

                changes.append(
                    f"Generated follow-up Creative ticket {spawned_ticket.ticket_number} assigned to Sanket"
                )

                # Email notification to Sanket
                if sanket_user and sanket_user.email:
                    try:
                        creator = User.query.get(user_id)
                        creator_name = creator.email if creator else "System"
                        subject_mail, html_body = social_ticket_created_email(
                            ticket=spawned_ticket,
                            created_by_name=creator_name,
                        )
                        send_ticket_email_async(
                            subject=subject_mail,
                            html_body=html_body,
                            recipients=[sanket_user.email],
                        )
                    except Exception as mail_err:
                        logging.error(f"Error sending email to Sanket: {mail_err}")

        # ---------------------------------
        # ✅ AUDIT
        # ---------------------------------

        ticket.updated_by = user_id

        ticket.updated_at = (
            helpers.get_ist_now()
        )

        db.session.commit()

        # ---------------------------------
        # ✅ SEND UPDATE EMAIL
        # ---------------------------------

        if changes:

            updated_by_user = (
                User.query.get(user_id)
            )

            updated_by_name = (
                updated_by_user.email
                if updated_by_user
                else "System"
            )

            recipients = []

            # Assigned Agent
            if (
                ticket.assigned_agent
                and ticket.assigned_agent.email
            ):

                recipients.append(
                    ticket.assigned_agent.email
                )

            # Creator
            if (
                ticket.creator_user
                and ticket.creator_user.email
            ):

                recipients.append(
                    ticket.creator_user.email
                )

            # Remove duplicates
            recipients = list(
                set(recipients)
            )

            # Internal CC
            # ✅ Optional Internal CC
            recipients.extend([
                "utsav@hardramacompany.com",
                
            ])

            # Email Subject
            subject = (
                f"🔄 Social Ticket Updated | "
                f"{ticket.ticket_number}"
            )

            # Email HTML
            html = (
                social_ticket_update_email(
                    ticket=ticket,
                    changes=changes,
                    updated_by_name=updated_by_name,
                )
            )

            # Async Send
            send_ticket_email_async(
                subject=subject,
                recipients=recipients,
                html=html,
            )

        # ---------------------------------
        # ✅ RESPONSE
        # ---------------------------------

        response_payload = {
            "message": "Ticket updated successfully",
            "id": ticket.id,
        }

        if spawned_ticket:
            response_payload["spawned_ticket_id"] = spawned_ticket.id
            response_payload["spawned_ticket_number"] = spawned_ticket.ticket_number
            response_payload["message"] = (
                f"Ticket closed. Follow-up Creative ticket {spawned_ticket.ticket_number} "
                f"created and assigned to Sanket."
            )

        return APIResponse.respond(
            response_payload,
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )

@social_ticket_resources.route(
    "/add-remark/<int:ticket_id>",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
def add_social_ticket_remark(
    user_id,
    user_role,
    ticket_id,
):

    data = request.json

    remark_text = data.get("remark_text")

    if not remark_text:
        return APIResponse.respond(
            {
                "message": "Remark text is required"
            },
            400,
        )

    try:

        # -----------------------------------
        # FETCH TICKET
        # -----------------------------------
        ticket = SocialTicket.query.get_or_404(
            ticket_id
        )

        # -----------------------------------
        # CREATE REMARK
        # -----------------------------------
        new_remark = SocialTicketRemark(
            ticket_id=ticket_id,
            user_id=user_id,
            remark_text=remark_text,
        )

        db.session.add(new_remark)

        # -----------------------------------
        # UPDATE AUDIT
        # -----------------------------------
        ticket.updated_at = (
            helpers.get_ist_now()
        )

        ticket.updated_by = user_id

        # -----------------------------------
        # USERS
        # -----------------------------------
        author = User.query.get(user_id)

        author_name = (
            author.name
            or author.email.split("@")[0]
            if author
            else "Someone"
        )

        # -----------------------------------
        # RECIPIENTS
        # -----------------------------------
        recipients = set()

        # Main ticket owner
        if ticket.assigned_agent_id:
            recipients.add(
                ticket.assigned_agent_id
            )

        # Creator
        if ticket.created_by:
            recipients.add(ticket.created_by)

        # -----------------------------------
        # SUB TICKET OWNERS
        # -----------------------------------
        sub_tickets = (
            SocialTicket.query.filter(
                SocialTicket.parent_id == ticket.id
            ).all()
        )

        for sub in sub_tickets:

            if sub.assigned_agent_id:
                recipients.add(
                    sub.assigned_agent_id
                )

        # Don't notify yourself
        recipients.discard(user_id)

        # Remove None
        recipients.discard(None)

        # -----------------------------------
        # CREATE NOTIFICATIONS
        # -----------------------------------
        for recipient_id in recipients:

            notification = TicketNotification(
                recipient_id=recipient_id,

                sender_id=user_id,

                social_ticket_id=ticket.id,

                event_type="SOCIAL_REMARK_ADDED",

                ticket_type="Social-ticket",

                title=(
                    f"New Remark: "
                    f"{ticket.ticket_number or 'Social Ticket'}"
                ),

                message=(
                    f"{author_name} added a remark: "
                    f"{remark_text[:80]}..."
                ),

                is_read=False,

                created_at=helpers.get_ist_now(),
            )

            db.session.add(notification)

        # -----------------------------------
        # COMMIT DB FIRST
        # -----------------------------------
        db.session.commit()

        # -----------------------------------
        # SEND EMAILS
        # -----------------------------------
        for recipient_id in recipients:

            recipient_user = User.query.get(
                recipient_id
            )

            if (
                not recipient_user
                or not recipient_user.email
            ):
                continue

            try:

                subject = (
                    f"💬 New Remark Added | "
                    f"{ticket.ticket_number or ticket.id}"
                )

                html = f"""
                <html>
                    <body style="font-family: Arial, sans-serif; background:#f4f4f4; padding:20px;">

                        <div style="max-width:700px; margin:auto; background:white; border-radius:10px; padding:25px;">

                            <h2 style="color:#2563eb;">
                                New Remark Added
                            </h2>

                            <hr />

                            <p>
                                <strong>Ticket:</strong>
                                {ticket.ticket_number or ticket.id}
                            </p>

                            <p>
                                <strong>Subject:</strong>
                                {ticket.subject}
                            </p>

                            <p>
                                <strong>Status:</strong>
                                {ticket.status}
                            </p>

                            <p>
                                <strong>Priority:</strong>
                                {ticket.priority}
                            </p>

                            <p>
                                <strong>Added By:</strong>
                                {author_name}
                            </p>

                            <br />

                            <div style="background:#f3f4f6; padding:15px; border-radius:8px;">
                                <strong>Remark:</strong>
                                <br /><br />
                                {remark_text}
                            </div>

                            <br />

                            <p>
                                Please login to the system
                                to review the update.
                            </p>

                            <br />

                            <p style="font-size:12px; color:#6b7280;">
                                HairDrama Internal Ticketing System
                            </p>

                        </div>

                    </body>
                </html>
                """

                send_ticket_email_async(
                    subject=subject,
                    recipients=[
                        recipient_user.email
                    ],
                    html=html,
                )

            except Exception as mail_error:
                print(
                    "MAIL ERROR:",
                    mail_error,
                )

        # -----------------------------------
        # RESPONSE
        # -----------------------------------
        return APIResponse.respond(
            {
                "message": (
                    "Remark added successfully"
                ),

                "remark": {
                    "id": new_remark.id,

                    "text": (
                        new_remark.remark_text
                    ),

                    "created_at": (
                        new_remark.created_at.isoformat()
                    ),
                },
            },
            201,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(
            rollback_db=True,
            error=e,
        )
    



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
                "ticket_type": getattr(sub, "ticket_type", "Content") or "Content",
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

        # Check for spawned creative ticket (if this ticket was referenced by one)
        spawned = SocialTicket.query.filter_by(reference_ticket_id=ticket.id).first()

        # 5. Final response
        return APIResponse.respond({
            "id": ticket.id,
            "parent_id": ticket.parent_id,
            "ticket_number": ticket.ticket_number,
            "subject": ticket.subject,
            "description": ticket.description,
            "status": ticket.status,
            "priority": ticket.priority,
            "ticket_type": getattr(ticket, "ticket_type", "Content") or "Content",
            "reference_ticket_id": ticket.reference_ticket_id,
            "reference_ticket": (
                {
                    "id": ticket.reference_ticket.id,
                    "ticket_number": ticket.reference_ticket.ticket_number,
                    "subject": ticket.reference_ticket.subject,
                    "status": ticket.reference_ticket.status,
                    "ticket_type": getattr(ticket.reference_ticket, "ticket_type", "Content") or "Content",
                }
                if ticket.reference_ticket
                else None
            ),
            "spawned_creative_ticket": (
                {
                    "id": spawned.id,
                    "ticket_number": spawned.ticket_number,
                    "subject": spawned.subject,
                    "status": spawned.status,
                    "ticket_type": getattr(spawned, "ticket_type", "Creatives") or "Creatives",
                }
                if spawned
                else None
            ),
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


# =============================================================================
# ✅ SHARED SERIALIZER  (remark pre-fetched — no per-row DB call)
# =============================================================================

def _serialize_ticket(t, sub_ticket_counts, latest_remark=None, spawned_creative=None):
    """
    Serialize a SocialTicket ORM object to a dict.
    latest_remark must be pre-fetched by the caller in bulk to avoid N+1.
    """
    return {
        "id": t.id,
        "ticket_number": t.ticket_number,
        "subject": t.subject,
        "description": t.description,
        "status": t.status,
        "priority": t.priority,
        "ticket_type": getattr(t, "ticket_type", "Content") or "Content",
        "reference_ticket_id": t.reference_ticket_id,
        "reference_ticket_number": (
            t.reference_ticket.ticket_number if t.reference_ticket else None
        ),
        "spawned_creative_ticket": spawned_creative,
        "source_platform": t.source_platform,
        "source_link": t.source_link,
        "customer_handle": t.customer_handle,
        "customer_name": t.customer_name,
        "customer_phone": t.customer_phone,
        "deadline_date": t.deadline_date.isoformat() if t.deadline_date else None,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
        "accepted_at": t.accepted_at.isoformat() if t.accepted_at else None,
        "completed_at": t.completed_at.isoformat() if t.completed_at else None,
        "cancelled_at": t.cancelled_at.isoformat() if t.cancelled_at else None,
        "sub_ticket_count": sub_ticket_counts.get(t.id, 0),
        "assigned_agent": (
            {
                "id": t.assigned_agent.id,
                "name": t.assigned_agent.name or t.assigned_agent.email.split("@")[0],
                "email": t.assigned_agent.email,
            }
            if t.assigned_agent
            else None
        ),
        "created_by": (
            {
                "id": t.creator_user.id if t.creator_user else None,
                "name": (
                    t.creator_user.name or t.creator_user.email.split("@")[0]
                )
                if t.creator_user
                else "System",
                "email": t.creator_user.email if t.creator_user else None,
            }
        ),
        "latest_remark": (
            {
                "text": latest_remark.remark_text,
                "user_name": (
                    latest_remark.user.name or latest_remark.user.email.split("@")[0]
                )
                if latest_remark.user
                else "Unknown",
                "created_at": latest_remark.created_at.isoformat(),
            }
            if latest_remark
            else None
        ),
    }


# =============================================================================
# ✅ PER-STATUS USER LIST ENDPOINT
# Returns only distinct agents/requesters relevant to the given status.
# Frontend uses this to populate the owner-filter dropdown.
# =============================================================================

_VALID_STATUSES = {"Raised", "Accepted", "Completed", "Closed", "Cancelled"}


@social_ticket_resources.route(
    "/social-tickets/<string:status>/users",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_social_ticket_users_for_status(user_id, user_role, status):
    """Return distinct assigned_agents + creators for the given status."""
    try:
        if status not in _VALID_STATUSES:
            return APIResponse.respond(
                {"message": f"Invalid status: {status}"}, 400
            )

        base = [
            SocialTicket.parent_id.is_(None),
            SocialTicket.status == status,
        ]

        agent_ids = {
            row[0]
            for row in db.session.query(SocialTicket.assigned_agent_id)
            .filter(*base, SocialTicket.assigned_agent_id.isnot(None))
            .distinct()
        }

        creator_ids = {
            row[0]
            for row in db.session.query(SocialTicket.created_by)
            .filter(*base, SocialTicket.created_by.isnot(None))
            .distinct()
        }

        all_ids = agent_ids | creator_ids
        if not all_ids:
            return APIResponse.respond([], 200)

        users = User.query.filter(User.id.in_(all_ids)).all()
        result = [
            {
                "id": u.id,
                "name": u.name or u.email.split("@")[0],
                "email": u.email,
                "is_agent": u.id in agent_ids,
                "is_requester": u.id in creator_ids,
            }
            for u in users
        ]
        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        logging.error(f"Error fetching users for status {status}: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)


# =============================================================================
# ✅ SHARED PAGINATED QUERY HELPER
# =============================================================================

def _get_tickets_by_status(status: str):
    """
    Shared logic for the 5 per-status paginated endpoints.

    Exactly 4 DB round-trips regardless of page size:
      1. COUNT  — lean scalar query, no joins
      2. SELECT — paginated tickets with joined agent + creator
      3. REMARKS — bulk latest remark per ticket in this page
      4. SUB-TICKET COUNTS — aggregation over page ticket IDs

    Query params:
      page     (int, default 1)
      per_page (int, default 25; 0 = all)
      search   (str) — ILIKE on ticket_number, subject, description,
                        customer_handle, customer_name
      owner_id (int) — filter by assigned_agent_id
    """
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 25))
        search = request.args.get("search", "").strip()
        owner_id_raw = request.args.get("owner_id", "")
        owner_id = int(owner_id_raw) if owner_id_raw.isdigit() else None

        if page < 1:
            page = 1

        # -----------------------------------
        # Base status filter list (before ticket_type filter) for accurate category counts
        # -----------------------------------
        base_status_filters = [
            SocialTicket.parent_id.is_(None),
            SocialTicket.status == status,
        ]

        if search:
            pattern = f"%{search}%"
            base_status_filters.append(
                or_(
                    SocialTicket.ticket_number.ilike(pattern),
                    SocialTicket.subject.ilike(pattern),
                    SocialTicket.description.ilike(pattern),
                    SocialTicket.customer_handle.ilike(pattern),
                    SocialTicket.customer_name.ilike(pattern),
                )
            )

        if owner_id:
            base_status_filters.append(SocialTicket.assigned_agent_id == owner_id)

        # -----------------------------------
        # Aggregate type counts for this status tab
        # -----------------------------------
        type_count_rows = (
            db.session.query(SocialTicket.ticket_type, func.count(SocialTicket.id))
            .filter(*base_status_filters)
            .group_by(SocialTicket.ticket_type)
            .all()
        )
        type_counts = {"Content": 0, "Creatives": 0, "Content + Creative": 0, "ALL": 0}
        total_for_status = 0
        for tt, cnt in type_count_rows:
            key = tt or "Content"
            type_counts[key] = type_counts.get(key, 0) + cnt
            total_for_status += cnt
        type_counts["ALL"] = total_for_status

        # Active filters (with ticket_type applied)
        filters = list(base_status_filters)

        ticket_type = request.args.get("ticket_type", "").strip()
        if ticket_type and ticket_type in ["Content", "Creatives", "Content + Creative"]:
            filters.append(SocialTicket.ticket_type == ticket_type)

        # -----------------------------------
        # 1. LEAN COUNT
        # -----------------------------------
        total = (
            db.session.query(func.count(SocialTicket.id))
            .filter(*filters)
            .scalar()
        ) or 0

        # -----------------------------------
        # 2. PAGINATED TICKET FETCH
        # -----------------------------------
        data_query = (
            db.session.query(SocialTicket)
            .options(
                joinedload(SocialTicket.assigned_agent),
                joinedload(SocialTicket.creator_user),
                joinedload(SocialTicket.reference_ticket),
            )
            .filter(*filters)
            .order_by(SocialTicket.created_at.desc())
        )

        if per_page == 0:
            tickets = data_query.all()
            total_pages = 1
            page = 1
        else:
            offset = (page - 1) * per_page
            tickets = data_query.offset(offset).limit(per_page).all()
            total_pages = max(1, -(-total // per_page))

        ticket_ids = [t.id for t in tickets]

        if not ticket_ids:
            return APIResponse.respond(
                {
                    "tickets": [],
                    "type_counts": type_counts,
                    "pagination": {
                        "page": page,
                        "per_page": per_page,
                        "total": total,
                        "total_pages": total_pages,
                        "has_prev": page > 1,
                        "has_next": page < total_pages,
                    },
                },
                200,
            )

        # -----------------------------------
        # 3. BULK LATEST REMARKS — 1 query
        # -----------------------------------
        max_remark_sq = (
            db.session.query(
                SocialTicketRemark.ticket_id,
                func.max(SocialTicketRemark.id).label("max_id"),
            )
            .filter(SocialTicketRemark.ticket_id.in_(ticket_ids))
            .group_by(SocialTicketRemark.ticket_id)
            .subquery()
        )

        latest_remarks = (
            db.session.query(SocialTicketRemark)
            .join(max_remark_sq, SocialTicketRemark.id == max_remark_sq.c.max_id)
            .options(joinedload(SocialTicketRemark.user))
            .all()
        )
        latest_remark_map = {r.ticket_id: r for r in latest_remarks}

        # -----------------------------------
        # 4. BULK SUB-TICKET COUNTS — 1 query
        # -----------------------------------
        sub_ticket_counts = dict(
            db.session.query(SocialTicket.parent_id, func.count(SocialTicket.id))
            .filter(SocialTicket.parent_id.in_(ticket_ids))
            .group_by(SocialTicket.parent_id)
            .all()
        )

        # -----------------------------------
        # 5. BULK SPAWNED CREATIVE TICKETS — 1 query
        # -----------------------------------
        spawned_creative_rows = (
            db.session.query(
                SocialTicket.id,
                SocialTicket.ticket_number,
                SocialTicket.reference_ticket_id,
            )
            .filter(SocialTicket.reference_ticket_id.in_(ticket_ids))
            .all()
        )
        spawned_creative_map = {
            r.reference_ticket_id: {
                "id": r.id,
                "ticket_number": r.ticket_number,
            }
            for r in spawned_creative_rows
        }

        # -----------------------------------
        # SERIALIZE (no DB calls inside loop)
        # -----------------------------------
        result = [
            _serialize_ticket(
                t,
                sub_ticket_counts,
                latest_remark_map.get(t.id),
                spawned_creative_map.get(t.id),
            )
            for t in tickets
        ]

        return APIResponse.respond(
            {
                "tickets": result,
                "type_counts": type_counts,
                "pagination": {
                    "page": page,
                    "per_page": per_page,
                    "total": total,
                    "total_pages": total_pages,
                    "has_prev": page > 1,
                    "has_next": page < total_pages,
                },
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        logging.error(f"Error fetching {status} social tickets: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)


# =============================================================================
# ✅ 5 PER-STATUS ENDPOINTS
# =============================================================================

@social_ticket_resources.route(
    "/social-tickets/raised",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_raised_social_tickets(user_id, user_role):
    """Paginated list of Raised social tickets."""
    return _get_tickets_by_status("Raised")


@social_ticket_resources.route(
    "/social-tickets/accepted",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_accepted_social_tickets(user_id, user_role):
    """Paginated list of Accepted social tickets."""
    return _get_tickets_by_status("Accepted")


@social_ticket_resources.route(
    "/social-tickets/completed",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_completed_social_tickets(user_id, user_role):
    """Paginated list of Completed social tickets."""
    return _get_tickets_by_status("Completed")


@social_ticket_resources.route(
    "/social-tickets/closed",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_closed_social_tickets(user_id, user_role):
    """Paginated list of Closed social tickets."""
    return _get_tickets_by_status("Closed")


@social_ticket_resources.route(
    "/social-tickets/cancelled",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_cancelled_social_tickets(user_id, user_role):
    """Paginated list of Cancelled social tickets."""
    return _get_tickets_by_status("Cancelled")
