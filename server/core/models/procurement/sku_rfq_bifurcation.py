from core import db
from core.models.procurement.rfq import RFQ
from core.models.product.product import Product


class SkuRFQBifurcation(db.Model):
    __tablename__ = "sku_rfq_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    rfqid = db.Column(db.Integer, db.ForeignKey(RFQ.id), nullable=False, index=True)
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    rate_suggested = db.Column(db.Float, nullable=False)
    qty_suggested = db.Column(db.Integer, nullable=False)
    delivery_date_suggested = db.Column(db.Date(), nullable=False)
    payment_terms_suggested = db.Column(db.String(200), nullable=False)

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the Sku RFQ Bifurcation from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_rfqid(cls, rfqid):
        """Retrieves all Sku RFQ Bifurcation from RFQ id."""
        return cls.query.filter(cls.rfqid == rfqid).all()

    @classmethod
    def get_by_skuid(cls, skuid):
        """Retrieves all Sku RFQ Bifurcation from Sku id."""
        return cls.query.filter(cls.skuid == skuid).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()
