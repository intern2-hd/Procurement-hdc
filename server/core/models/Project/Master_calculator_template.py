from core import db
from core.libs import helpers
from core.models.user.user import User


class MasterCalculatorTemplate(db.Model):
    __tablename__ = "master_calculator_templates"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(255), nullable=False)
    template_type = db.Column(
        db.String(100), default="margin_calculator", nullable=False, index=True
    )  # e.g. "margin_calculator", "vendor_calculator"
    channel = db.Column(db.String(100), nullable=True)  # e.g. "Blinkit", "Hamleys", "Amazon", "Retail"
    description = db.Column(db.Text, nullable=True)

    # Status: Draft | Published | Archived
    status = db.Column(db.String(50), default="Draft", nullable=False, index=True)

    # JSON array of rows: [ { id, name, type, value, formula, fmt } ]
    rows = db.Column(db.JSON, nullable=False, default=list)

    is_active = db.Column(db.Boolean, default=True, nullable=False)

    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "template_type": self.template_type,
            "channel": self.channel,
            "description": self.description,
            "status": self.status or "Draft",
            "rows": self.rows or [],
            "is_active": self.is_active,
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_by_name": (self.updater.name or self.updater.email) if self.updater else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
