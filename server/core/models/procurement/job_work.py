from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.procurement.pr import PR
from core.models.product.product import Product
from core.models.product.bombing import ProductBombing
from sqlalchemy.dialects.postgresql import JSONB


# when in frontend , add new Pr when Hdc will be selected than it will open ExtraChargesBfiurcation in that filed in remarks when raw/material processing will be selected than it will open this table jobwork if there is an bom from table than it will be show have bom or true if not than it will show False and i will add bom dilaog filed to fill bom ... and then it will add in bom data with this add pr bifuctation setup  i am done with this hdc part but this task is remening can you help me


class JobWork(db.Model):
    __tablename__ = "job_work"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    prid = db.Column(db.Integer, db.ForeignKey(PR.id), nullable=True, index=True)
    vendor_code = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )

    vendor = db.relationship("User", foreign_keys=[vendor_code])
    skuid = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False, index=True)
    qty = db.Column(db.Integer, nullable=False)
    cop_in_house = db.Column(db.Integer, nullable=False)
    cop_in_job = db.Column(db.Integer, nullable=False)
    Vendor_rate = db.Column(db.Integer, nullable=True)
    remarks = db.Column(db.String(1000), nullable=True)
    bom_data = db.Column(JSONB, nullable=True)
    process_type = db.Column(db.String(255), nullable=True)

    product = db.relationship("Product", backref="job_work")

    pr = db.relationship("PR", back_populates="job_works")

    @classmethod
    def get_by_prid(cls, prid):
        return cls.query.filter_by(prid=prid).all()
