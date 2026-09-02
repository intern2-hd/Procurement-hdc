from core import db
from core.libs import helpers

class ProductionDispatch(db.Model):
    """LEVEL 1: The 'Batch Folder' - Tracks the overall movement of a group of SKUs"""
    __tablename__ = 'production_dispatch'
    id = db.Column(db.Integer, primary_key=True)
    plan_id = db.Column(db.Integer, db.ForeignKey('manufacturing_plans.id'), nullable=False)
    
    dispatch_no = db.Column(db.String(50), unique=True) # e.g., DISP-2026-001

    daily_plan_name = db.Column(db.String(100), nullable=True) # e.g., "Headband Batch - 2026-09-15"
    
    # Status: draft -> ready_for_issue -> out_for_production -> partially_returned -> closed
    status = db.Column(db.String(30), default='Open') 


    batch_type = db.Column(
       db.String(50),
       default="normal",
       nullable=True
    )

    # Original batch from which this rework batch originated
    parent_dispatch_id = db.Column(
        db.Integer,
        db.ForeignKey("production_dispatch.id"),
        nullable=True
    )

    # Which QC generated this batch
    source_qc_id = db.Column(
        db.Integer,
        db.ForeignKey("production_qc.id"),
        nullable=True
    )





    # --- Timing & SLA ---
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    issued_at = db.Column(db.DateTime, nullable=True)     # When materials left RM room
    closed_at = db.Column(db.DateTime, nullable=True)     # When all returns are settled
    
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    issued_by = db.Column(db.Integer, db.ForeignKey('users.id')) # The Allocator

    # Relationships
    plan = db.relationship("ManufacturingPlan", foreign_keys=[plan_id])
    manifest_items = db.relationship("DispatchManifest", backref="dispatch_header", cascade="all, delete-orphan")


class DispatchManifest(db.Model):
    """LEVEL 2: The 'SKU Batch' - Tracks the progress of a specific product"""
    __tablename__ = 'dispatch_manifest'
    id = db.Column(db.Integer, primary_key=True)
    dispatch_id = db.Column(db.Integer, db.ForeignKey('production_dispatch.id'), nullable=False)
    product_id = db.Column(db.Integer, db.ForeignKey('products.id'), nullable=False)
    
    planned_qty = db.Column(db.Float, nullable=False)
    produced_qty = db.Column(db.Float, default=0.0)


    product = db.relationship("Product", foreign_keys=[product_id])
    
    # status: pending -> in_production -> completed
    status = db.Column(db.String(20), default='pending')

    variance_remarks = db.Column(db.String(500), nullable=True)
    audit_log = db.Column(db.Text, nullable=True)

    def add_log(self, message):
        """Append a timestamped entry to the audit_log."""
        timestamp = helpers.get_ist_now()
        new_entry = f"[{timestamp}] {message}"
        if self.audit_log:
            self.audit_log = f"{self.audit_log}\n{new_entry}"
        else:
            self.audit_log = new_entry

    # Relationships
    material_lines = db.relationship("MaterialIssueLine", backref="manifest_item", cascade="all, delete-orphan")


class MaterialIssueLine(db.Model):
    """LEVEL 3: The 'Material Line' - Tracks granular issuance, returns, and wastage"""
    __tablename__ = 'material_issue_line'
    id = db.Column(db.Integer, primary_key=True)
    manifest_id = db.Column(db.Integer, db.ForeignKey('dispatch_manifest.id'), nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey('products.id'))    # The Headband SKU ID
    component_id = db.Column(db.Integer, db.ForeignKey('products.id'))
    
    # Snapshots from MRA
    theoretical_req_qty = db.Column(db.Float, nullable=False) 
    
    # Physical Tracking
    issued_qty = db.Column(db.Float, default=0.0)
    returned_qty = db.Column(db.Float, default=0.0)
    actual_consumption = db.Column(db.Float, default=0.0) # (Issued - Returned)
    wastage_variance = db.Column(db.Float, default=0.0)   # (Actual - Theoretical)

    extra_issued_qty = db.Column(db.Float, default=0.0)
    extra_returned_qty = db.Column(db.Float, default=0.0)

    # Tally Voucher Tracking (Option B: per-line granular)
    tally_issue_voucher_no = db.Column(db.String(100), nullable=True)
    tally_issue_voucher_added_at = db.Column(db.DateTime, nullable=True)   # SLA: when issue voucher was recorded
    tally_issue_voucher_added_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)

    tally_return_voucher_no = db.Column(db.String(100), nullable=True)
    tally_return_voucher_added_at = db.Column(db.DateTime, nullable=True)  # SLA: when return voucher was recorded
    tally_return_voucher_added_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)

    # status: allocated -> issued -> returned
    line_status = db.Column(db.String(20), default='allocated')

    added_at = db.Column(db.DateTime, default=helpers.get_ist_now) # Issuance Time
    returned_at = db.Column(db.DateTime, nullable=True)            # When Variance is locked
    added_by = db.Column(db.Integer, db.ForeignKey('users.id'))

    # --- Relationships & Timing ---
    component = db.relationship("Product", foreign_keys=[component_id])
    parent_fg = db.relationship("Product", foreign_keys=[parent_id])
    tally_issue_user = db.relationship("User", foreign_keys=[tally_issue_voucher_added_by])
    tally_return_user = db.relationship("User", foreign_keys=[tally_return_voucher_added_by])
    last_updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

