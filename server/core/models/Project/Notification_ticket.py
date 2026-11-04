from core import db
from core.libs import helpers
# Assuming your Ticket model is available here, if not, adjust the import path
# from .ticket import Ticket 
# Assuming User model is available
from core.models.user.user import User


class TicketNotification(db.Model):
    """
    Model to store persistent records of notifications related to tickets.
    This acts as the source of truth for the user's notification inbox.
    """
    __tablename__ = "ticket_notifications"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    
    # =========================================================
    # 🌟 CORE DATA 🌟
    # ---------------------------------------------------------
    
    # Which ticket triggered this notification (using your project_id)
    ticket_id = db.Column(
        db.Integer, 
        db.ForeignKey('tickets.project_id'), 
        nullable=True,
        index=True # Index for faster lookups based on ticket
    )

    social_ticket_id = db.Column(db.Integer, db.ForeignKey('social_tickets.id'), nullable=True)
    npd_ticket_id = db.Column(db.Integer, db.ForeignKey('npd_tickets.id', ondelete='SET NULL'), nullable=True, index=True)
    
    # Helper to identify what type of ticket it is
    ticket_type = db.Column(db.String(50), default="STANDARD-Ticket") # 'STANDARD', 'SOCIAL', or 'NPD-Ticket'
    
    # The user who should receive this notification
    recipient_id = db.Column(
        db.Integer, 
        db.ForeignKey(User.id), 
        nullable=True,
        index=True # Index for faster lookups for a specific user's inbox
    )
    
    # The user who triggered the event (e.g., the ticket creator or updater)
    sender_id = db.Column(
        db.Integer, 
        db.ForeignKey(User.id), 
        nullable=True # Could be None if system-triggered
    )
    
    # What kind of event happened (e.g., 'TICKET_ASSIGNED', 'STATUS_UPDATED', 'COMMENT_ADDED')
    event_type = db.Column(db.String(100), nullable=True)
    
    # Notification content
    title = db.Column(db.String(255), nullable=True)
    message = db.Column(db.String(500), nullable=True)
    
    # =========================================================
    # 🌟 STATUS & AUDIT 🌟
    # ---------------------------------------------------------
    
    # Whether the user has viewed the notification
    is_read = db.Column(db.Boolean, default=False, nullable=True)
    
    # When the event occurred (important for ordering the inbox)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=True)
    
    # When the user first read the notification
    read_at = db.Column(db.DateTime(), nullable=True)

    # =========================================================
    # 🌟 RELATIONSHIPS 🌟
    # ---------------------------------------------------------
    
    # Relationships back to other models (requires Ticket model to be imported)
    ticket = db.relationship("Ticket", backref=db.backref('notifications', lazy='dynamic'))
    recipient = db.relationship("User", foreign_keys=[recipient_id])
    sender = db.relationship("User", foreign_keys=[sender_id])


    def __repr__(self):
        return f'<TicketNotification {self.id} | Event: {self.event_type} | To: {self.recipient_id}>'
    
    @classmethod
    def mark_as_read(cls, notification_id, user_id):
        """Marks a specific notification as read for a given user."""
        notification = cls.query.filter(
            cls.id == notification_id,
            cls.recipient_id == user_id,
            cls.is_read == False
        ).first()
        
        if notification:
            notification.is_read = True
            notification.read_at = helpers.get_ist_now()
            db.session.commit()
            return True
        return False
    
    @classmethod
    def get_unread_count(cls, user_id):
        """Returns the number of unread notifications for a user."""
        return cls.query.filter(
            cls.recipient_id == user_id,
            cls.is_read == False
        ).count()