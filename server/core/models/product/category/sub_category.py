from core import db
from core.libs import helpers
from core.models.user.user import User

from .category import productCategory


class productSubCategory(db.Model):
    __tablename__ = "product_sub_category"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    category_id = db.Column(
        db.Integer, db.ForeignKey(productCategory.id), nullable=False, index=True
    )
    code = db.Column(db.String(100), nullable=False, index=True)
    description = db.Column(db.String(1000), nullable=False)

    # for backend only
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the subCategory by the given query criterion"""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the subCategory by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_code(cls, code):
        return cls.query.filter(cls.code == code).first()

    @classmethod
    def get_by_category(cls, category_id):
        return cls.query.filter(cls.category_id == category_id).all()
