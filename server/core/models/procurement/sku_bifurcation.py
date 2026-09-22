from core import db
from core.models.procurement.mr import MR
from core.models.product.product import Product


class SkuBifurcation(db.Model):
    __tablename__ = "sku_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=False, index=True)
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    rate = db.Column(db.Float, nullable=False)
    qty = db.Column(db.Float, nullable=False)
    tax = db.Column(db.Float, nullable=False)
    comparative_statement = db.Column(db.String(200), nullable=False)
    remarks = db.Column(db.String(1000), nullable=True)

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the SKU Bifurcation from the id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves all SKU Bifurcation from the MR id."""
        return cls.query.filter(cls.mrid == mrid).all()

    @classmethod
    def get_by_skuid(cls, skuid):
        """Retrieves all SKU Bifurcation from the SKU id."""
        return cls.query.filter(cls.skuid == skuid).all()

    @classmethod
    def get_by_mrid_skuid(cls, mrid, skuid):
        """Retrives the SKU Bifurcation from the MR id and SKU id."""
        return cls.query.filter(cls.mrid == mrid).filter(cls.skuid == skuid).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()
