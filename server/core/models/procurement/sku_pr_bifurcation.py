from core import db
from core.models.procurement.pr import PR
from core.models.product.product import Product
from core.models.procurement.rfq import RFQ
from core.models.procurement.mr import MR


class SkuPRBifurcation(db.Model):
    __tablename__ = "sku_pr_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    prid = db.Column(db.Integer, db.ForeignKey(PR.id), nullable=False, index=True)
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    rfqid = db.Column(db.Integer, db.ForeignKey(RFQ.id), nullable=True, index=True)

    qty = db.Column(db.Integer, nullable=False)
    delivery_date = db.Column(db.Date(), nullable=False)
    remarks = db.Column(db.String(00), nullable=True)

    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=True, index=True)

    mr = db.relationship("MR", backref="sku_pr_bifurcations")

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the Sku PR Bifurcation from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_prid(cls, prid):
        """Retrieves all Sku PR Bifurcation from its PR id."""
        return cls.query.filter(cls.prid == prid).all()

    @classmethod
    def get_by_skuid(cls, skuid):
        """Retrieves all Sku PR Bifurcation from its Sku id."""
        return cls.query.filter(cls.skuid == skuid).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Get all SKU PR Bifurcations linked to a given MR id"""
        return cls.query.filter(cls.mrid == mrid).all()

    @classmethod
    def get_by_mrid_skuid(cls, mrid, skuid):
        """Get all SKU PR Bifurcations linked to a given MR id and SKU id"""
        return cls.query.filter(cls.skuid == skuid).filter(cls.mrid == mrid).all()
