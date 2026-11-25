from core import db
from core.libs import helpers
from core.models.Worker.ManufacturingPlan import ManufacturingPlan


class StockAdjustmentHistory(db.Model):
    """
    Audit history table for SKU available stock adjustments.
    Tracks every adjustment with previous stock, new stock, difference,
    associated manufacturing plan, user, remarks, and timestamp.
    """
    __tablename__ = "stock_adjustment_history"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Product linkage
    sku_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    sku = db.Column(db.String(100), nullable=False, index=True)
    product_name = db.Column(db.String(255), nullable=True)

    # Stock numbers
    previous_stock = db.Column(db.Integer, nullable=False, default=0)
    new_stock = db.Column(db.Integer, nullable=False, default=0)
    difference = db.Column(db.Integer, nullable=False, default=0)

    # Context (Manufacturing Plan, if applicable)
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("manufacturing_plans.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    plan_name = db.Column(db.String(255), nullable=True)

    # Action source (e.g. "Manufacturing Plan Pre-Flight Checklist", "Product Master", etc.)
    action_source = db.Column(db.String(100), nullable=False, default="Manufacturing Plan")

    # Remarks / Notes
    remarks = db.Column(db.Text, nullable=True)

    # User who adjusted the stock
    updated_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now_aware,
        nullable=False,
        index=True,
    )

    # Relationships
    product = db.relationship(
        "Product",
        foreign_keys=[sku_id],
        backref=db.backref("stock_adjustment_history_entries", lazy="dynamic", cascade="all, delete-orphan"),
    )
    plan = db.relationship("ManufacturingPlan", foreign_keys=[plan_id])
    user = db.relationship("User", foreign_keys=[updated_by])

