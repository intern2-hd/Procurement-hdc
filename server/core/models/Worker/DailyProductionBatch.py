from core import db
from core.libs import helpers

class DailyProductionPlan(db.Model):
    __tablename__ = 'daily_production_plan'
    
    id = db.Column(db.Integer, primary_key=True)
    # Linked to your existing manufacturing_plans table
    plan_id = db.Column(db.Integer, db.ForeignKey('manufacturing_plans.id'), nullable=False)
    # Linked to your products table
    product_id = db.Column(db.Integer, db.ForeignKey('products.id'), nullable=False) 
    
    adjusted_batch_qty = db.Column(db.Float, nullable=False)
    completed_qty = db.Column(db.Float, default=0.0)
    
    # Status Flow: pending -> issued -> in_progress -> completed
    status = db.Column(db.String(20), default='pending') 
    
    # --- SLA & Tracking Columns ---
    # We remove defaults for issued/completed so they remain NULL until the action happens
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now) 
    issued_at = db.Column(db.DateTime, nullable=True)    
    completed_at = db.Column(db.DateTime, nullable=True) 
    
    # Linked to your users table
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    
    # Relationships for easy access in UI
    product = db.relationship("Product", foreign_keys=[product_id])
    plan = db.relationship("ManufacturingPlan")
    # Link to the issuance notes
    issue_notes = db.relationship("RawMaterialIssueNote", backref="batch", cascade="all, delete-orphan")

class RawMaterialIssueNote(db.Model):
    __tablename__ = 'raw_material_issue_note'
    
    id = db.Column(db.Integer, primary_key=True)
    batch_id = db.Column(db.Integer, db.ForeignKey('daily_production_plan.id'), nullable=False)
    plan_id = db.Column(db.Integer, db.ForeignKey('manufacturing_plans.id'), nullable=False)
    
    # Material Identifiers (FG and RM)
    parent_id = db.Column(db.Integer, db.ForeignKey('products.id'))    # The Headband SKU ID
    component_id = db.Column(db.Integer, db.ForeignKey('products.id')) # The Raw Material SKU ID
    
    # Snapshot of what was required from the MRA
    required_qty = db.Column(db.Float, nullable=False) 
    
    # Physical Tracking
    issued_qty = db.Column(db.Float, default=0.0)
    returned_qty = db.Column(db.Float, default=0.0)
    actual_consumed = db.Column(db.Float, default=0.0) # (Issued - Returned)
    variance = db.Column(db.Float, default=0.0)        # (Consumed - Required)
    
    # Audit & SLA
    added_at = db.Column(db.DateTime, default=helpers.get_ist_now) # Issuance Time
    returned_at = db.Column(db.DateTime, nullable=True)            # When Variance is locked
    added_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    
    # Relationships
    component = db.relationship("Product", foreign_keys=[component_id])
    parent_fg = db.relationship("Product", foreign_keys=[parent_id])