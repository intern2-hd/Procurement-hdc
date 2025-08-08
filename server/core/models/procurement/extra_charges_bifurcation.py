from core import db
from core.models.procurement.mr import MR

class ExtraChargesBifurcation(db.Model):
    __tablename__="extra_charges_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    tax = db.Column(db.Float, nullable=False)
    remarks = db.Column(db.String(200), nullable=False)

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