from core import db
from core.libs import helpers
from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem
from core.models.user.user import User


class JobWorkMaterialIssue(db.Model):
    """
    Tracks the actual raw-material issuance per (plan, plan_item, component).

    One record per finished-good SKU line item × BOM component combination.
    """

    __tablename__ = "jobwork_material_issues"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Which Job Work Plan does this belong to
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("jobwork_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Which finished-good line item (JobWorkPlanItem) this is for
    plan_item_id = db.Column(
        db.Integer,
        db.ForeignKey("jobwork_plan_items.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # The raw-material component SKU code (from ProductBombing.sku)
    component_sku = db.Column(db.String(100), nullable=False)

    # BOM required qty (qty_per_unit × plan item qty) – stored for fast display
    bom_target_qty = db.Column(db.Float, nullable=False, default=0.0)

    # Actual qty physically issued to the vendor
    issued_qty = db.Column(db.Float, nullable=True, default=0.0)

    # Additional / extra qty issued beyond target
    extra_issued_qty = db.Column(db.Float, nullable=True, default=0.0)

    # Tally Issue Voucher reference number (outgoing)
    tally_voucher_no = db.Column(db.String(100), nullable=True)

    # Qty returned from the vendor / scrap
    returned_qty = db.Column(db.Float, nullable=True, default=0.0)

    # Tally Return Voucher reference number (for goods returned from vendor)
    tally_return_voucher_no = db.Column(db.String(100), nullable=True)

    # Consumption = issued_qty + extra_issued_qty − returned_qty (stored for fast reporting)
    consumption_qty = db.Column(db.Float, nullable=True, default=0.0)

    # Who issued
    issued_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True
    )

    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

    # Relationships
    plan = db.relationship("JobWorkPlan", foreign_keys=[plan_id])
    plan_item = db.relationship("JobWorkPlanItem", foreign_keys=[plan_item_id])
    issuer = db.relationship("User", foreign_keys=[issued_by])

    __table_args__ = (
        # Uniqueness: one record per (plan_item, component)
        db.UniqueConstraint(
            "plan_item_id",
            "component_sku",
            name="uq_jobwork_issue_item_component",
        ),
    )
