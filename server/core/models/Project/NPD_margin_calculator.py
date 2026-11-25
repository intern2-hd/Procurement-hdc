from core import db
from core.libs import helpers
from core.models.user.user import User


class NPDMarginCalculator(db.Model):
    __tablename__ = "npd_ticket_margin_calculators"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    # Status: Draft | Pending Approval | Approved | Rejected
    status = db.Column(db.String(50), default="Draft", nullable=False)

    # JSON array of calculators (each with id, name, rows: [ { id, name, type, value, formula, fmt } ])
    calculators = db.Column(db.JSON, nullable=True, default=list)

    # Submission Tracking
    submitted_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    submitted_at = db.Column(db.DateTime(), nullable=True)
    submission_notes = db.Column(db.String(500), nullable=True)

    # Approval Tracking
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approved_at = db.Column(db.DateTime(), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)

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
        backref=db.backref("margin_calculator", uselist=False, cascade="all, delete-orphan"),
    )
    submitter = db.relationship("User", foreign_keys=[submitted_by])
    approver = db.relationship("User", foreign_keys=[approved_by])
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    def to_dict(self):
        return {
            "id": self.id,
            "npd_ticket_id": self.npd_ticket_id,
            "status": self.status or "Draft",
            "calculators": self.calculators or [],
            "submitted_by": self.submitted_by,
            "submitted_by_name": (self.submitter.name or self.submitter.email) if self.submitter else None,
            "submitted_at": self.submitted_at.isoformat() if self.submitted_at else None,
            "submission_notes": self.submission_notes,
            "approved_by": self.approved_by,
            "approved_by_name": (self.approver.name or self.approver.email) if self.approver else None,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "approval_remarks": self.approval_remarks,
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_by_name": (self.updater.name or self.updater.email) if self.updater else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<NPDMarginCalculator {self.id} | Ticket: {self.npd_ticket_id} | Status: {self.status}>"
