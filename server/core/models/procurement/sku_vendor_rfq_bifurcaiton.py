from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.procurement.rfq import RFQ
from core.models.product.product import Product


class SkuVendorRFQBifurcation(db.Model):
    __tablename__ = "sku_vendor_rfq_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    rfqid = db.Column(db.Integer, db.ForeignKey(RFQ.id), nullable=False, index=True)
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    vendor_id = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )

    rate = db.Column(db.Float, nullable=True)
    qty = db.Column(db.Integer, nullable=True)
    delivery_date = db.Column(db.Date(), nullable=True)
    payment_terms = db.Column(db.String(200), nullable=True)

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
        """Returns the Sku Vendor RFQ Bifurcation from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_rfqid(cls, rfqid):
        """Returns all Sku Vendor RFQ Bifurcation from its RFQ id."""
        return cls.query.filter(cls.rfqid == rfqid).all()

    @classmethod
    def get_by_vendor_id(cls, vendor_id):
        """Returns all Sku Vendor RFQ Bifurcation from its Vendor id."""
        return cls.query.filter(cls.vendor_id == vendor_id).all()

    @classmethod
    def get_by_skuid(cls, skuid):
        """Returns all Sku Vendor RFQ Bifurcation from its Sku id."""
        return cls.query.filter(cls.skuid == skuid).all()

    @classmethod
    def get_by_rfqid_vendorid(cls, rfqid, vendor_id):
        """Return all Sku Vendor RFQ Bifurcation from its Sku and Vendor id."""
        return (
            cls.query.filter(cls.rfqid == rfqid)
            .filter(cls.vendor_id == vendor_id)
            .all()
        )

    @classmethod
    def get_all(cls):
        return cls.query.all()
