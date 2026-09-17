from core import db
from datetime import datetime, timezone
from core.models.product.product import Product


class BeautyPlannerSKU(db.Model):
    __tablename__ = "beauty_planner_sku"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    order_index = db.Column(db.Integer, default=0)

    # Relationship to get SKU details
    product = db.relationship("Product", foreign_keys=[product_id])


class PlannerDrop(db.Model):
    __tablename__ = "planner_drop"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    drop_number = db.Column(db.Integer, nullable=False)
    expected_date = db.Column(db.Date, nullable=True)  # When components arrive
    vendor_dispatch_date = db.Column(
        db.Date, nullable=True
    )  # When components are shipped by vendor
    dispatch_date = db.Column(db.Date, nullable=True)  # When bundles ship out


class PlannerComponentReceipt(db.Model):
    __tablename__ = "planner_component_receipt"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    component_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    drop_id = db.Column(db.Integer, db.ForeignKey("planner_drop.id"), nullable=False)
    quantity = db.Column(db.Integer, default=0)


class PlannerBundleDispatch(db.Model):
    __tablename__ = "planner_bundle_dispatch"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    bundle_sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    drop_id = db.Column(db.Integer, db.ForeignKey("planner_drop.id"), nullable=False)
    dispatch_qty = db.Column(db.Integer, default=0)
