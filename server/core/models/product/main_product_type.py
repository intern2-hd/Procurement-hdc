from core import db
from core.libs import helpers
from core.models.user.user import User


class MainProductType(db.Model):
    __tablename__ = "main_product_types"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(100), nullable=False, unique=True, index=True)
    prefix_code = db.Column(db.String(10), nullable=True)
    description = db.Column(db.String(1000), nullable=True)
    requires_hyphen = db.Column(db.Boolean, default=True, nullable=False)
    requires_barcode = db.Column(db.Boolean, default=True, nullable=False)
    is_finished_good_need_approval = db.Column(
        db.Boolean, default=True, server_default=db.text("true"), nullable=False
    )

    # Standard audit fields
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    @classmethod
    def get_by_name(cls, name: str):
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_by_id(cls, _id):
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()
