from core import db
from core.libs import helpers

class ProductionDispatch(db.Model):
    """LEVEL 1: The 'Batch Folder' - Tracks the overall movement of a group of SKUs"""
    __tablename__ = 'production_dispatch'
    id = db.Column(db.Integer, primary_key=True)
    plan_id = db.Column(db.Integer, db.ForeignKey('manufacturing_plans.id'), nullable=False)
    
    dispatch_no = db.Column(db.String(50), unique=True) # e.g., DISP-2026-001
    
    # Status: draft -> ready_for_issue -> out_for_production -> partially_returned -> closed
    status = db.Column(db.String(30), default='draft') 

    # --- Timing & SLA ---
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    issued_at = db.Column(db.DateTime, nullable=True)     # When materials left RM room
    closed_at = db.Column(db.DateTime, nullable=True)     # When all returns are settled
    
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    issued_by = db.Column(db.Integer, db.ForeignKey('users.id')) # The Allocator

    # Relationships
    manifest_items = db.relationship("DispatchManifest", backref="dispatch_header", cascade="all, delete-orphan")


class DispatchManifest(db.Model):
    """LEVEL 2: The 'SKU Batch' - Tracks the progress of a specific product"""
    __tablename__ = 'dispatch_manifest'
    id = db.Column(db.Integer, primary_key=True)
    dispatch_id = db.Column(db.Integer, db.ForeignKey('production_dispatch.id'), nullable=False)
    product_id = db.Column(db.Integer, db.ForeignKey('products.id'), nullable=False)
    
    planned_qty = db.Column(db.Float, nullable=False)
    produced_qty = db.Column(db.Float, default=0.0)
    
    # status: pending -> in_production -> completed
    status = db.Column(db.String(20), default='pending')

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
    
    # status: allocated -> issued -> returned
    line_status = db.Column(db.String(20), default='allocated')

    added_at = db.Column(db.DateTime, default=helpers.get_ist_now) # Issuance Time
    returned_at = db.Column(db.DateTime, nullable=True)            # When Variance is locked
    added_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    
    # --- Timing ---
    last_updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)