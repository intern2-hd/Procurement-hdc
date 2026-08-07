import enum

from core import db
from core.libs import helpers
from core.models.procurement.mr import MR
from core.models.user.user import User
from core.models.user.user import User


class StatusEnum(enum.Enum):
    pending = "pending"
    approved = "approved"
    out_for_shipping = "out_for_shipping"
    shipped = "shipped"
    rejected = "rejected"


class Invoice(db.Model):
    __tablename__ = "invoice"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mr_id = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=False, index=True)
    vendor_code = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    name = db.Column(db.String(20), nullable=False)
    image_id = db.Column(db.String(1000), nullable=False)

    status = db.Column(
        db.Enum(StatusEnum), default=StatusEnum.pending, nullable=False, index=True
    )

    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the Invoice from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_vendor(cls, id):
        """Retrieves the invoice based on the vendor"""
        return cls.query.filter(cls.vendor_code == id).all()

    @classmethod
    def get_by_mr(cls, id):
        """Retrives invoices based on mr"""
        return cls.query.filter(cls.mr_id == id).all()

    @classmethod
    def get_by_status(cls, status: StatusEnum):
        """Retrieves all Invoices with the given status."""
        return cls.query.filter(cls.status == status).all()
