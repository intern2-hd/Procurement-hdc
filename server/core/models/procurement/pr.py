from core import db
from core.libs import helpers
from core.models.user.user import User


class PR(db.Model):
    __tablename__ = "pr"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    owner = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False, index=True)
    date = db.Column(db.Date(), default=helpers.get_today_date, nullable=False)
    is_new = db.Column(db.Boolean, nullable=False, default=False, index=True)
    remarks = db.Column(db.String(200), nullable=True)

    pr_approved_date = db.Column(db.Date(), nullable=True)
    pr_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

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
    # Relationship: one PR → many ExtraChargesBifurcation
    extra_charges = db.relationship(
        "ExtraChargesBifurcation",
        back_populates="pr",
        cascade="all, delete-orphan",
    )

    job_works = db.relationship(
        "JobWork", back_populates="pr", cascade="all, delete-orphan"
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the PR from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_owner(cls, owner):
        """Retrieves the PR from its owner."""
        return cls.query.filter(cls.owner == owner).all()

    @classmethod
    def get_new(cls):
        """Retrieves new PR in which RFQ ID is not yet updated."""
        return cls.query.filter(cls.is_new == True).all()

    @classmethod
    def get_all(cls):
        return cls.query.order_by(cls.id.asc()).all()
