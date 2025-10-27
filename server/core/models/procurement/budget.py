from core import db
from core.libs import helpers
from core.models.procurement.mr_type import MRType


class Budget(db.Model):
    __tablename__ = "budget"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    month = db.Column(
        db.Date(), default=helpers.get_today_date, nullable=False, index=True
    )
    mr_type = db.Column(
        db.Integer, db.ForeignKey(MRType.id), nullable=False, index=True
    )
    amount = db.Column(db.Float, nullable=False)

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the Budget from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_month(cls, month):
        """Retrieves all Budgets from a month."""
        return cls.query.filter(cls.month == month).all()

    @classmethod
    def get_by_mr_type(cls, mr_type):
        """Retrieves all Budges for one MRType."""
        return cls.query.filter(cls.mr_type == mr_type).all()

    @classmethod
    def get_by_month_mr_type(cls, month, mr_type):
        """Retrieves the Budget of a month of one MRType."""
        return (
            cls.query.filter(cls.month == month).filter(cls.mr_type == mr_type).first()
        )

    @classmethod
    def get_by_date_range(cls, start_date, end_date):
        """Retrieves all Budgets between two dates (inclusive)."""
        return cls.query.filter(cls.month >= start_date, cls.month <= end_date).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()
