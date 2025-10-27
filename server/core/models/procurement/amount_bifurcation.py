from core import db
from core.models.procurement.mr import MR


class AmountBifurcation(db.Model):
    __tablename__ = "amount_bifurcation"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey(MR.id), nullable=False, index=True)
    amount = db.Column(db.Float, nullable=False, index=True)
    month = db.Column(db.Date(), nullable=False, index=True)

    @classmethod
    def get_by_id(cls, id):
        """Retrives the Amount Bifurcation from the id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves all Amount Bifurcation for the MR id."""
        return cls.query.filter(cls.mrid == mrid).all()

    @classmethod
    def get_by_amount_greater_than(cls, amount):
        """Retrieves all Amount Bifurcation whose amount is greater than the given amount."""
        return cls.query.filter(cls.amount >= amount).all()

    @classmethod
    def get_by_amount_greater_than_date_range(cls, amount, start_date, end_date):
        """Retrieves all Amount Bifurcation whose amount is greater than the given amount within the given dates (inclusive)."""
        return (
            cls.query.filter(cls.amount >= amount)
            .filter(cls.month >= start_date, cls.month <= end_date)
            .all()
        )

    @classmethod
    def get_by_date_range(cls, start_date, end_date):
        """Retrieves all Amount Bifurcation within the given dates (inclusive)."""
        return cls.query.filter(cls.month >= start_date, cls.month <= end_date).all()
