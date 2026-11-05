import enum
from core import db
from datetime import datetime, timezone
from core.models.product.product import Product


class ComponentReceiptStatusEnum(str, enum.Enum):
    PROMISED = "PROMISED"
    PROMISED_DELAYED = "PROMISED_DELAYED"
    DISPATCHED = "DISPATCHED"
    DELIVERY_DELAYED = "DELIVERY_DELAYED"
    RECEIVED = "RECEIVED"
    QC_DONE = "QC_DONE"


class PlannerDrop(db.Model):
    __tablename__ = "planner_drop"
    __table_args__ = (db.Index("idx_planner_drop_expected_date", "expected_date"),)
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    drop_number = db.Column(db.Integer, nullable=False)
    expected_date = db.Column(db.Date, nullable=True)  # When components arrive
    vendor_dispatch_date = db.Column(
        db.Date, nullable=True
    )  # When components are shipped by vendor


class PlannerComponentReceipt(db.Model):
    __tablename__ = "planner_component_receipt"
    __table_args__ = (
        db.Index("idx_pcr_component_drop", "component_id", "drop_id"),
        db.Index("idx_pcr_drop_id", "drop_id"),
    )
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    component_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    drop_id = db.Column(db.Integer, db.ForeignKey("planner_drop.id"), nullable=False)
    quantity = db.Column(db.Integer, default=0)
    vendor_dispatch_date = db.Column(db.Date, nullable=True)
    status = db.Column(
        db.Enum(ComponentReceiptStatusEnum, name="component_receipt_status_enum"),
        default=ComponentReceiptStatusEnum.PROMISED,
        nullable=False,
    )
    po_number = db.Column(db.String(255), nullable=True)
    awb = db.Column(db.String(100), nullable=True)
    is_received = db.Column(db.Boolean, default=False, nullable=True)
    original_quantity = db.Column(db.Integer, default=0, nullable=True)
    qc_passed_qty = db.Column(db.Integer, default=0, nullable=True)


class PlannerBundleDispatch(db.Model):
    __tablename__ = "planner_bundle_dispatch"
    __table_args__ = (
        db.Index("idx_pbd_bundle_drop", "bundle_sku_id", "drop_id"),
        db.Index("idx_pbd_drop_id", "drop_id"),
    )
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    bundle_sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    drop_id = db.Column(db.Integer, db.ForeignKey("planner_drop.id"), nullable=False)
    dispatch_qty = db.Column(db.Integer, default=0)
