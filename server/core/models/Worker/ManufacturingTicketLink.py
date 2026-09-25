from core import db
from core.libs import helpers

class ManufacturingTicketLink(db.Model):
    __tablename__ = "mfg_plan_ticket_links"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    
    # --- RELATIONSHIPS (The 'Where', 'Who', 'What') ---
    plan_id = db.Column(db.Integer, db.ForeignKey("manufacturing_plans.id"), nullable=False)
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)
    daily_plan_id = db.Column(db.Integer, nullable=True) # For Column 2 of your screenshot
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    
    # --- QUANTITIES ---
    qty = db.Column(db.Float, nullable=True) # Original required
    Adjusted_batch_qty = db.Column(db.Float, nullable=True) # After applying min_batch logic
    issued_qty = db.Column(db.Float, default=0.0)
    returned_qty = db.Column(db.Float, default=0.0)
    completed_qty = db.Column(db.Float, default=0.0)

    # --- WORKFLOW STATUS (The Checkboxes) ---
    is_material_issued = db.Column(db.Boolean, default=False)
    is_production_complete = db.Column(db.Boolean, default=False)
    is_extra_material_submitted = db.Column(db.Boolean, default=False)
    auto_transfer = db.Column(db.Boolean, default=False)
    
    # Tally / Procurement / QC
    bom_updated_procure = db.Column(db.String(50), default="Pending") # "Pending", "Done", "NA"
    bom_updated_tally = db.Column(db.String(50), default="Pending")
    tally_entry_complete = db.Column(db.Boolean, default=False)
    tally_voucher_no = db.Column(db.String(200), nullable=True)
    is_qc_complete = db.Column(db.Boolean, default=False)
    is_vinculum_updated = db.Column(db.Boolean, default=False)
    has_variance = db.Column(db.Boolean, default=False)
    is_variance_resolved = db.Column(db.Boolean, default=False)

    # --- METADATA & TIMING ---
    batch_created_at = db.Column(db.DateTime, nullable=True)
    completed_at = db.Column(db.DateTime, nullable=True)
    lead_time_days = db.Column(db.Float, nullable=True)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

    # Relationships for easier JOINs
    plan = db.relationship("ManufacturingPlan", backref="ticket_links")
    ticket = db.relationship("Ticket", backref="mfg_plan_links")
    product = db.relationship("Product")