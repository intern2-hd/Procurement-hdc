from core import db
from core.libs import helpers
from core.models.procurement.mr import MR
from core.models.product.product import Product


class MRDeliveryTimeline(db.Model):
    __tablename__ = "mr_delivery_timeline"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=False, index=True)
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    delivery_label = db.Column(db.String(100), nullable=True)  # e.g. "Delivery 1", "Delivery 2"
    delivery_date = db.Column(db.Date(), nullable=False)
    quantity = db.Column(db.Float, nullable=False)

    # Tracking & Dispatch fields
    actual_dispatch_date = db.Column(db.Date(), nullable=True)
    awb = db.Column(db.String(100), nullable=True)
    dispatched_qty = db.Column(db.Float, default=0.0, nullable=False)
    status = db.Column(db.String(50), default="Pending", nullable=False)
    dispatched_by = db.Column(db.String(255), nullable=True)
    dispatched_at = db.Column(db.DateTime, nullable=True)

    # Rescheduled & Split tracking fields
    revised_delivery_date = db.Column(db.Date(), nullable=True)
    split_from_label = db.Column(db.String(100), nullable=True)

    # Gate Entry linkage fields
    gate_entry_no = db.Column(db.String(50), nullable=True)
    gate_entry_id = db.Column(db.Integer, nullable=True)

    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    product = db.relationship("Product", foreign_keys=[skuid])

    @classmethod
    def get_by_id(cls, id):
        """Retrieves MRDeliveryTimeline by ID."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves all MRDeliveryTimeline rows for a given MR ID."""
        return cls.query.filter(cls.mrid == mrid).order_by(cls.id.asc()).all()

    @classmethod
    def get_by_mrid_and_skuid(cls, mrid, skuid):
        """Retrieves all MRDeliveryTimeline rows for a given MR ID and SKU ID."""
        return (
            cls.query.filter(cls.mrid == mrid, cls.skuid == skuid)
            .order_by(cls.id.asc())
            .all()
        )

    @classmethod
    def get_all(cls):
        return cls.query.all()
