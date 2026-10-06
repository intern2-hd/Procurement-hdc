from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product.product import TypeEnum


class productCategory(db.Model):
    __tablename__ = "product_category"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    code = db.Column(db.String(100), nullable=False, index=True)
    type = db.Column(db.Enum(TypeEnum), nullable=False, default=TypeEnum.finished_goods)
    three_letter_code = db.Column(db.String(10), nullable=True, index=True)
    description = db.Column(db.String(1000), nullable=True)

    __table_args__ = (
        db.UniqueConstraint("code", "type", name="uq_category_code_type"),
    )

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
    def get_by_code(cls, code: str, category_type: TypeEnum = TypeEnum.finished_goods):
        """Retrives productCategory based on category code and type"""
        return cls.query.filter(cls.code == code, cls.type == category_type).first()

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the category by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the category by the given query criterion"""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)


class RawMaterialCategory(db.Model):
    __tablename__ = "raw_material_category"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    code = db.Column(db.String(100), nullable=False, unique=True, index=True)
    description = db.Column(db.String(1000), nullable=True)

    # Standard audit fields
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
    def get_by_code(cls, code: str):
        return cls.query.filter(cls.code == code).first()

    @classmethod
    def get_by_id(cls, _id):
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()
