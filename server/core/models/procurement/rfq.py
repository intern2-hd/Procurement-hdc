from core import db
from core.libs import helpers
from core.models.user.user import User
from datetime import date


class RFQ(db.Model):
    __tablename__ = "rfq"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    due_date = db.Column(db.Date(), nullable=False, index=True)
    vendor_code = db.Column(db.String(50), nullable=False, index=True)
    owner = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False, index=True)

    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    created_at = db.Column(
        db.DateTime(), default=helpers.get_ist_now_datetime, nullable=False
    )
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now_datetime,
        onupdate=helpers.get_ist_now_datetime,
        nullable=False,
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the RFQ from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_owner(cls, owner):
        """Retrieves all RFQs from its owner."""
        return cls.query.filter(cls.owner == owner).all()

    @classmethod
    def get_by_vendor_code(cls, vendor_code):
        """Retrieves all RFQs from vendor code."""
        return cls.query.filter(cls.vendor_code.like(f"%{vendor_code}%")).all()

    @classmethod
    def get_new_by_vendor_code(cls, vendor_code):
        """Retrieves new RFQs from vendor code."""
        return (
            cls.query.filter(cls.vendor_code.like(f"%{vendor_code}%"))
            .filter(cls.due_date >= date.today().isoformat())
            .all()
        )

    @classmethod
    def get_new(cls):
        """Retrieves new RFQs."""
        return cls.query.filter(cls.due_date >= date.today().isoformat()).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_all_with_priority(cls):
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.pr import PR

        # We join RFQ -> SkuPRBifurcation -> PR
        # We use func.any_value or a group_by to check if ANY linked PR is priority
        return (
            db.session.query(cls, db.func.bool_or(PR.is_priority).label("is_priority"))
            .join(SkuPRBifurcation, SkuPRBifurcation.rfqid == cls.id)
            .join(PR, PR.id == SkuPRBifurcation.prid)
            .group_by(cls.id)
            .all()
        )
