import enum
from core import db
from core.libs import helpers


class IssueStatus(enum.Enum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"


class IssuePriority(enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class Issue(db.Model):
    __tablename__ = "issues"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    # Generic Tracking
    issue_type = db.Column(db.String(100), nullable=False, index=True)
    reference_type = db.Column(db.String(50), nullable=False, index=True)
    reference_id = db.Column(db.String(100), nullable=False, index=True)

    description = db.Column(db.Text, nullable=True)
    status = db.Column(
        db.Enum(IssueStatus), default=IssueStatus.OPEN, nullable=False, index=True
    )
    priority = db.Column(
        db.Enum(IssuePriority), default=IssuePriority.MEDIUM, nullable=False, index=True
    )

    # Metadata
    report_count = db.Column(db.Integer, default=1, nullable=False)

    # Ownership
    owner_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    reporter_id = db.Column(db.String(100), nullable=True)

    remarks = db.Column(db.Text, nullable=True)

    # Timestamps
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
        index=True,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    first_reported_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False
    )
    last_reported_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
        index=True,
    )
    resolved_at = db.Column(db.DateTime(timezone=True), nullable=True)

    # Relationships
    owner = db.relationship("User", foreign_keys=[owner_id])

    __table_args__ = (
        db.UniqueConstraint(
            "issue_type",
            "reference_type",
            "reference_id",
            name="uq_issue_type_ref_type_id",
        ),
        db.Index("ix_status_last_reported", "status", "last_reported_at"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "issue_type": self.issue_type,
            "reference_type": self.reference_type,
            "reference_id": self.reference_id,
            "description": self.description,
            "status": self.status.value,
            "priority": self.priority.value,
            "report_count": self.report_count,
            "owner_id": self.owner_id,
            "owner_name": (
                self.owner.name
                if self.owner and self.owner.name
                else (
                    self.owner.email.split("@")[0]
                    if self.owner and self.owner.email
                    else "Unassigned"
                )
            ),
            "reporter_id": self.reporter_id,
            "remarks": self.remarks,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "first_reported_at": (
                self.first_reported_at.isoformat() if self.first_reported_at else None
            ),
            "last_reported_at": (
                self.last_reported_at.isoformat() if self.last_reported_at else None
            ),
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
        }
