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
