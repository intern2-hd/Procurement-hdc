from core import db
from .product import Product
from core.libs import helpers

class BOMMaterial(db.Model):
    """
    The 'Bom Materials' table. 
    Links a Parent SKU to its components using ID-wise allocation with full audit tracking.
    """
    __tablename__ = "bom_materials"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # --- CORE RELATIONSHIPS ---
    # The Parent (e.g., clp-0222)
    parent_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # The Component (e.g., Jumping Ring or eclp-0222)
    component_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )

    # --- QUANTITY & LOGIC ---
    qty_per_unit = db.Column(db.Float, nullable=False, default=1.0)
    uom = db.Column(db.String(50)) 
    level = db.Column(db.Integer, default=1) # 1 for direct RM, 2 for nested WIPs

    # --- AUDIT TRAIL ---
    created_at = db.Column(
        db.DateTime(timezone=True), 
        default=helpers.get_ist_now, 
        nullable=False
    )
    created_by = db.Column(
        db.Integer, 
        db.ForeignKey("users.id"), 
        nullable=True
    )
    updated_at = db.Column(
        db.DateTime(timezone=True), 
        onupdate=helpers.get_ist_now, 
        default=helpers.get_ist_now
    )
    updated_by = db.Column(
        db.Integer, 
        db.ForeignKey("users.id"), 
        nullable=True
    )

    # --- RELATIONSHIPS ---
    parent = db.relationship("Product", foreign_keys=[parent_id], backref="material_list")
    component = db.relationship("Product", foreign_keys=[component_id])
    
    # Audit Relationships (Optional but helpful for the UI)
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    __table_args__ = (
        db.UniqueConstraint("parent_id", "component_id", name="unique_bom_material_pair"),
    )