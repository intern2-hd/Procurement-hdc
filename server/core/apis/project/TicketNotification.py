from core.apis.project.schema import ticket_schema
from core.models.Project.Ticket import Ticket
from core.models.Project.Notification_ticket import TicketNotification
from core.models.user.user import User
from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import logging

ticketNotification_resources = Blueprint("ticketNotification_resource", __name__)

@ticketNotification_resources.route("/notification", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def get_ticket_notifications(user_id, user_role):
    """
    Fetches all notifications for the currently logged-in user, sorted by date.
    """
    try:
        limit = request.args.get("limit", 50, type=int)
        unread_count = (
            db.session.query(db.func.count(TicketNotification.id))
            .filter(
                TicketNotification.recipient_id == user_id,
                TicketNotification.is_read == False,
            )
            .scalar()
            or 0
        )
        notifications = (
            db.session.query(TicketNotification)
            .filter(TicketNotification.recipient_id == user_id)
            .order_by(TicketNotification.created_at.desc())
            .limit(limit)
            .all()
        )

        if not notifications:
            # ✅ Return a clean empty response that frontend can easily parse
            return APIResponse.respond({
                "notifications": [],
                "unread_count": unread_count,
                "message": "No notifications found for this user."
            }, 200)

        result = []

        for n in notifications:
            item = {
                "id": n.id,
        "title": n.title,
        "message": n.message,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat(),
        "event_type": n.event_type,
        "ticket_id": n.ticket_id,
        "social_ticket_id": getattr(n, 'social_ticket_id', None),
        "npd_ticket_id": getattr(n, 'npd_ticket_id', None),
        "ticket_type": getattr(n, 'ticket_type', None),
            }
            result.append(item)
            if not n.is_read:
                unread_count += 1

        response_data = {
            "notifications": result,
            "unread_count": unread_count,
            "message": f"Fetched {len(result)} notifications."
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)

@ticketNotification_resources.route("/mark-as-read/<int:notification_id>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def mark_as_read(user_id, user_role, notification_id):
    """Mark a notification as read."""     

    try:
        notification = (
            db.session.query(TicketNotification)
            .filter(TicketNotification.id == notification_id, TicketNotification.recipient_id == user_id)
            .first()
        )

        if not notification:
            return APIResponse.respond({
                "message": "Notification not found or not authorized."
            }, 404)
        if not notification.is_read:
            notification.is_read = True
            db.session.commit()

        return APIResponse.respond({
            "message": f"Notification {notification_id} marked as read."
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticketNotification_resources.route("/mark-all-as-read", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def mark_all_notifications_as_read(user_id, user_role):
    """
    Marks all notifications as read for the logged-in user.
    """
    try:
        updated_rows = (
            db.session.query(TicketNotification)
            .filter(
                TicketNotification.recipient_id == user_id,
                TicketNotification.is_read == False
            )
            .update({TicketNotification.is_read: True}, synchronize_session=False)
        )
        db.session.commit()

        return APIResponse.respond({
            "message": f"{updated_rows} notifications marked as read."
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
    

