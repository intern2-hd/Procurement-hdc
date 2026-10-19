from core import db
from core.libs import helpers
from core.models.procurement.mr import MR


class MRPaymentTimeline(db.Model):
    __tablename__ = "mr_payment_timeline"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(
        db.Integer,
        db.ForeignKey(MR.id, ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payment_label = db.Column(db.String(100), nullable=True)  # e.g., "Payment 1", "Advance", "Final"
    payment_date = db.Column(db.Date(), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    credit_days = db.Column(db.Integer, nullable=True)
    linked_delivery_label = db.Column(db.String(100), nullable=True)
    created_at = db.Column(
        db.DateTime(), default=helpers.get_ist_now_datetime, nullable=False
    )
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now_datetime,
        onupdate=helpers.get_ist_now_datetime,
        nullable=False,
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves MRPaymentTimeline by ID."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves all MRPaymentTimeline rows for a given MR ID."""
        return cls.query.filter(cls.mrid == mrid).order_by(cls.payment_date.asc(), cls.id.asc()).all()

    @classmethod
    def get_all(cls):
        """Retrieves all MRPaymentTimeline rows."""
        return cls.query.all()
