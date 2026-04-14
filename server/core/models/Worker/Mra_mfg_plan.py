from core import db
from core.libs import helpers
from core.models.product.product import Product

class ManufacturingPlanMRA(db.Model):
    """
    STAGING AREA: Stores the exploded Bill of Materials (BOM) imported from Tally.
    This acts as the 'Baseline' requirement for all daily production tasks.
    """
    __tablename__ = "manufacturing_plan_mra"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(db.Integer, db.ForeignKey("manufacturing_plans.id"), nullable=False)
    
    # 🔗 1. RELATIONAL LINKS (Joining with your Product Master)
    # The Finished Good (e.g., BNI-0021) - Lookup by SKU in Excel
    parent_product_id = db.Column(db.Integer, db.ForeignKey("products.id"), index=True, nullable=True)
    # The Raw Material / Component (e.g., RMBI115) - Lookup by SKU in Excel
    component_id = db.Column(db.Integer, db.ForeignKey("products.id"), index=True, nullable=True)
    
    # 📊 2. TALLY HIERARCHY DATA
    explode_level = db.Column(db.String(10))  # e.g., "L-1", "L-2"
    group_name = db.Column(db.String(100))     # e.g., "Raw Materials", "WIP"
    
    # 🔢 3. QUANTITY & UOM (Parsed from Tally's '400.000 Mtr')
    required_qty = db.Column(db.Float, nullable=False, default=0.0)
    closing_balance = db.Column(db.Float, default=0.0)
    
    # Stores the original unit found in Excel (Mtr, Grms, PCS)
    excel_uom = db.Column(db.String(20), nullable=True) 

    # 🕒 4. METADATA
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)

    # --- RELATIONSHIPS ---
    # Links back to the main plan header
    plan = db.relationship("ManufacturingPlan", backref=db.backref("mra_items", cascade="all, delete-orphan"))
    
    # Easy access to Product details (Name, Image, Category) in UI
    parent_product = db.relationship("Product", foreign_keys=[parent_product_id])
    component = db.relationship("Product", foreign_keys=[component_id])

    def __repr__(self):
        return f"<MFG_MRA Plan:{self.plan_id} CompID:{self.component_id} Qty:{self.required_qty}>"