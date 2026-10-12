from core import db
from core.libs import helpers
from core.models.user.user import User


class JobWorkGateReceipt(db.Model):
    __tablename__ = "jobwork_gate_receipts"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(
        db.Integer, db.ForeignKey("jobwork_plans.id"), nullable=False, index=True
    )
    plan_item_id = db.Column(
        db.Integer, db.ForeignKey("jobwork_plan_items.id"), nullable=True, index=True
    )
    gate_entry_id = db.Column(
        db.Integer, db.ForeignKey("gate_entries.id"), nullable=False, index=True
    )

    received_qty = db.Column(db.Float, nullable=False, default=0.0)
    production_voucher_no = db.Column(db.String(100), nullable=True)
    notes = db.Column(db.Text, nullable=True)

    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

    # Relationships
    plan = db.relationship("JobWorkPlan", foreign_keys=[plan_id], backref="gate_receipts")
    plan_item = db.relationship("JobWorkPlanItem", foreign_keys=[plan_item_id], backref="gate_receipts")
    gate_entry = db.relationship("GateEntry", foreign_keys=[gate_entry_id], backref="jobwork_gate_receipts")
    creator = db.relationship("User", foreign_keys=[created_by])
