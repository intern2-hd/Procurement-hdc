from core import db
from core.models.procurement.mr import MR


from core.models.procurement.pr import PR

class ExtraChargesBifurcation(db.Model):
    __tablename__ = "extra_charges_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=True, index=True)
    prid = db.Column(db.Integer, db.ForeignKey("pr.id"), nullable=True, index=True)
    amount = db.Column(db.Float, nullable=False, index=True)
    tax = db.Column(db.Float, nullable=False)
    remarks = db.Column(db.String(1000), nullable=False)

    pr = db.relationship("PR", back_populates="extra_charges")

    @classmethod
    def get_by_id(cls, id):
        """Retrives the Extra Charges Bifurcation from the id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves all Extra Charges Bifurcation from the MR id."""
        return cls.query.filter(cls.mrid == mrid).all()

    @classmethod
    def get_by_amount_greater_than(cls, amount):
        """Retrieves all Amount Bifurcation whose amount is greater than the given amount (inclusive)."""
        return cls.query.filter(cls.amount >= amount).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_by_prid(cls, prid):
        """Retrieves all Extra Charges Bifurcation from the PR id."""
        return cls.query.filter(cls.prid == prid).all()
