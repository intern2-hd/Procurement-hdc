from core import db
from core.libs import helpers


class ProductApprovalEvent(db.Model):
    __tablename__ = "product_approval_events"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    field_name = db.Column(db.String(100), nullable=False)
    stage = db.Column(db.Integer, nullable=False)  # 2, 3, 4, 0 (parallel)

    completed_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )
    action_by_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_by_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # "Smart Time" calculation in seconds
    time_taken_seconds = db.Column(db.Float, nullable=True)

    product = db.relationship(
        "Product",
        backref=db.backref(
            "approval_events", lazy="dynamic", cascade="all, delete-orphan"
        ),
    )
    action_by = db.relationship("User", foreign_keys=[action_by_id])
    updated_by = db.relationship("User", foreign_keys=[updated_by_id])
