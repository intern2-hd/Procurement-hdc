from core import db
from core.libs import helpers
from core.models.user.user import User


# Canonical channels matching Ticket model & Project House forms
TICKET_CHANNELS = [
    "General",
    "Blinkit",
    "Swiggy",
    "Amazon-Fba",
    "Myntra-Sjit",
    "Retails-Stores",
    "Hamleys-Stores",
    "Export-orders",
    "Amazon-Exports",
    "Exports-Exclusive",
    "Promotional",
    "Offline-Order",
    "Broadway",
    "Aza-Fashion",
    "D2C",
    "Other",
]


class NPDTaskTemplate(db.Model):
    __tablename__ = "npd_task_templates"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(255), nullable=False)
    channel = db.Column(db.String(100), nullable=True, index=True)
    collection = db.Column(db.String(255), nullable=True, index=True)
    description = db.Column(db.Text, nullable=True)

    # Status: Draft | Published | Archived
    status = db.Column(db.String(50), default="Published", nullable=False, index=True)

    # JSON array of template tasks:
    # [ { id, task_details, task_type, default_owner_id, default_owner_name, default_owner_email,
    #     channel, collection_part, days_offset, deadline_anchor, default_target_deadline, stage_order } ]
    tasks = db.Column(db.JSON, nullable=False, default=list)

    is_active = db.Column(db.Boolean, default=True, nullable=False)

    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now_datetime,
        onupdate=helpers.get_ist_now_datetime,
        nullable=False,
    )

    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "channel": self.channel,
            "collection": self.collection,
            "description": self.description,
            "status": self.status or "Published",
            "tasks": self.tasks or [],
            "task_count": len(self.tasks or []),
            "is_active": self.is_active,
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_by_name": (self.updater.name or self.updater.email) if self.updater else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<NPDTaskTemplate {self.id} | {self.name} ({self.channel or 'General'})>"
