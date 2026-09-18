from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product.product import Product

class ManufacturingPlan(db.Model):
    __tablename__ = "manufacturing_plans"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_name = db.Column(db.String(255), nullable=False)  # e.g., "April 2026 Production"
    tally_plan_number = db.Column(db.String(100), unique=True, nullable=True) # For Tally Sync
    
    # Month/Year tracking
    plan_month = db.Column(db.Integer, nullable=True) # 1-12
    plan_year = db.Column(db.Integer, nullable=True) # e.g., 2026
    
    status = db.Column(db.String(50), default="Open") # Open, Closed, mra_received, closed
    
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)
    location = db.Column(db.String(100), default="Ahmedabad", nullable=True)
    is_priority = db.Column(db.Boolean, default=False, nullable=True, index=True)

    mra_excel_url = db.Column(db.String(500), nullable=True)
    mra_excel_filename = db.Column(db.String(300), nullable=True)
    mra_excel_onedrive_id = db.Column(db.String(200), nullable=True)
    
    # Track when the MRA was officially linked
    mra_uploaded_at = db.Column(db.DateTime, default=helpers.get_ist_now,nullable=True)

    # Relationship to line items
    items = db.relationship("ManufacturingPlanItem", backref="plan", cascade="all, delete-orphan")



class ManufacturingPlanItem(db.Model):
    __tablename__ = "manufacturing_plan_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(db.Integer, db.ForeignKey("manufacturing_plans.id"), nullable=False)
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    
    # The pure quantity requested by the user
    raw_qty_requested = db.Column(db.Float, nullable=False)
    
    # The quantity after applying the min_batch_qty logic
    batch_adjusted_qty = db.Column(db.Float, nullable=True)

    # Completed Qty 
    completed_qty = db.Column(db.Float,nullable=True)
    
    # Metadata for the plan
    remark = db.Column(db.String(500), nullable=True)

    # Relationship to product to get min_batch_qty
    product = db.relationship("Product")