from core import db
from core.libs import helpers
from core.models.user.user import User

class NPDCosting(db.Model):
    __tablename__ = "npd_ticket_costings"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    
    launch_moq = db.Column(db.Integer, default=1000, nullable=False)
    status = db.Column(db.String(50), default="Draft", nullable=False)
    
    # JSON list of product components
    product_components = db.Column(db.JSON, nullable=True, default=list)
    
    # JSON list of packaging components
    packaging_components = db.Column(db.JSON, nullable=True, default=list)
    
    # JSON summary object (totals, cop, etc.)
    summary = db.Column(db.JSON, nullable=True, default=dict)
    
    # Metadata
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )
    
    # Relationships
    npd_ticket = db.relationship(
        "NPDTicket",
        backref=db.backref("costing", uselist=False, cascade="all, delete-orphan"),
    )
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    def to_dict(self):
        return {
            "id": self.id,
            "npd_ticket_id": self.npd_ticket_id,
            "launch_moq": self.launch_moq or 1000,
            "status": self.status or "Draft",
            "product_components": self.product_components or [],
            "packaging_components": self.packaging_components or [],
            "summary": self.summary or {},
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_by_name": (self.updater.name or self.updater.email) if self.updater else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<NPDCosting {self.id} | Ticket: {self.npd_ticket_id} | MOQ: {self.launch_moq}>"
