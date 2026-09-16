from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.Project.Notification_ticket import TicketNotification
from sqlalchemy import Index

class SocialTicket(db.Model):
    __tablename__ = "social_tickets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    parent_id = db.Column(
        db.Integer, 
        db.ForeignKey("social_tickets.id"), 
        nullable=True
    )

    reference_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("social_tickets.id"),
        nullable=True
    )

    # Relationship to parent and children
    parent = db.relationship(
        "SocialTicket",
        foreign_keys=[parent_id],
        remote_side=[id],
        backref=db.backref("sub_tickets", lazy="dynamic", cascade="all, delete-orphan")
    )

    # Relationship to reference ticket
    reference_ticket = db.relationship(
        "SocialTicket",
        foreign_keys=[reference_ticket_id],
        remote_side=[id],
        backref=db.backref("referenced_by_tickets", lazy="dynamic")
    )
    
    # Core Identification
    ticket_number = db.Column(db.String(100), unique=True, nullable=True)
    source_platform = db.Column(db.String(100), nullable=False)
    source_link = db.Column(db.String(1000), nullable=True)
    
    # Customer Info (Specific to Social Media)
    customer_handle = db.Column(db.String(200), nullable=True)
    customer_name = db.Column(db.String(500), nullable=True)
    customer_phone = db.Column(db.String(20), nullable=True)

    deadline_date = db.Column(db.Date(), nullable=True)
    
    # Content
    subject = db.Column(db.String(500), nullable=False)
    description = db.Column(db.Text, nullable=True)
    
    # State & Workflow
    status = db.Column(db.String(100), default="Open", nullable=False)
    priority = db.Column(db.String(50), default="Medium", nullable=False)
    ticket_type = db.Column(db.String(50), default="Content", server_default="Content", nullable=False)
    
    # Assignments
    assigned_agent_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    
    # Audit Fields
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(db.DateTime(), default=helpers.get_ist_now, onupdate=helpers.get_ist_now, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    accepted_at = db.Column(db.DateTime(), nullable=True)
    completed_at = db.Column(db.DateTime(), nullable=True)
    cancelled_at = db.Column(db.DateTime(), nullable=True)

    # Relationships
    assigned_agent = db.relationship("User", foreign_keys=[assigned_agent_id])
    creator_user = db.relationship("User", foreign_keys=[created_by])

    # ─── Indexes ──────────────────────────────────────────────────────────────
    # Covers: WHERE status=? AND parent_id IS NULL ORDER BY created_at DESC
    __table_args__ = (
        Index("ix_social_tickets_status_parent_created", "status", "parent_id", "created_at"),
        Index("ix_social_tickets_parent_id", "parent_id"),
        Index("ix_social_tickets_ticket_type", "ticket_type"),
        Index("ix_social_tickets_reference_ticket_id", "reference_ticket_id"),
    )

    def __repr__(self):
        return f"<SocialTicket {self.id} | {self.source_platform} | {self.status}>"


class SocialTicketRemark(db.Model):
    __tablename__ = "social_ticket_remarks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey("social_tickets.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    
    remark_text = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)

    # Relationships
    user = db.relationship("User")
    ticket = db.relationship("SocialTicket", backref=db.backref("remarks_list", lazy="dynamic", cascade="all, delete-orphan"))

    # ─── Indexes ──────────────────────────────────────────────────────────────
    # Covers: GROUP BY ticket_id + MAX(id) lookup for latest-remark bulk query
    __table_args__ = (
        Index("ix_social_ticket_remarks_ticket_id", "ticket_id"),
    )