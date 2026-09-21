from core import db
from core.libs import helpers

class ProductBinStock(db.Model):
    __tablename__ = "product_bin_stock"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku = db.Column(db.String(50), nullable=False, index=True)
    style = db.Column(db.String(100), nullable=True)
    sku_desc = db.Column(db.String(1000), nullable=True)
    mfg_sku_code = db.Column(db.String(100), nullable=True)
    hierarchy_code = db.Column(db.String(100), nullable=True)
    size = db.Column(db.String(50), nullable=True)
    zone = db.Column(db.String(100), nullable=True)
    bin = db.Column(db.String(100), nullable=False, index=True)
    inv_bucket = db.Column(db.String(100), nullable=False, index=True)
    total_qty = db.Column(db.Integer, nullable=False, default=0)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    # Relationship
    product = db.relationship("Product", foreign_keys=[product_id])

    __table_args__ = (
        db.UniqueConstraint(
            "product_id", "bin", "inv_bucket", name="uq_product_bin_stock_key"
        ),
    )


class CycleCountBatch(db.Model):
    __tablename__ = "cycle_count_batches"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    batch_date = db.Column(db.Date, nullable=False, index=True)
    batch_type = db.Column(db.String(50), nullable=False, default="FinishedGoods")
    batch_name = db.Column(db.String(100), nullable=False)
    # Location for this batch — e.g. "Ahmedabad" or "Delhi"
    # Allows multiple batches per day (one per location)
    location = db.Column(db.String(100), nullable=True, index=True)
    status = db.Column(db.String(50), nullable=False, default="Pending")  # 'Pending', 'Completed', 'Verified'
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    # Batch Verification — who marked this batch as fully verified and when
    verified_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at = db.Column(db.DateTime(timezone=True), nullable=True)

    __table_args__ = (
        db.UniqueConstraint(
            "batch_date", "batch_type", "location",
            name="uq_cycle_count_batch_date_type_location"
        ),
    )

    # Relationships
    items = db.relationship(
        "CycleCountBatchItem",
        back_populates="batch",
        cascade="all, delete-orphan",
    )
    verified_user = db.relationship("User", foreign_keys=[verified_by])


class CycleCountBatchItem(db.Model):
    __tablename__ = "cycle_count_batch_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    batch_id = db.Column(
        db.Integer,
        db.ForeignKey("cycle_count_batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku = db.Column(db.String(50), nullable=False, index=True)
    bin = db.Column(db.String(100), nullable=False, index=True)
    inv_bucket = db.Column(db.String(100), nullable=False, index=True)
    system_qty = db.Column(db.Integer, nullable=False, default=0)
    physical_qty = db.Column(db.Integer, nullable=True)
    status = db.Column(db.String(50), nullable=False, default="Pending")
    # Status values:
    # 'Pending'   → not yet physically counted
    # 'Matched'   → physical == system, no action needed → Completed tab
    # 'Completed' → physical != system, awaiting rectification → Rectification tab  
    # 'Closed'    → rectified by Tulsi → Closed tab
    counted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    counted_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    rectified_physical_qty = db.Column(db.Integer, nullable=True)
    remarks = db.Column(db.String(500), nullable=True)
    rectification_reason = db.Column(db.String(100), nullable=True)
    rectified_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    rectified_at = db.Column(db.DateTime(timezone=True), nullable=True)

    # Relationships
    batch = db.relationship("CycleCountBatch", back_populates="items")
    product = db.relationship("Product", foreign_keys=[product_id])
    counter_user = db.relationship("User", foreign_keys=[counted_by])
    rectified_user = db.relationship("User", foreign_keys=[rectified_by])
