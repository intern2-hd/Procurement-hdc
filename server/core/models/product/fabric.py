from core import db
from core.libs import helpers


class Fabric(db.Model):
    __tablename__ = "fabrics"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    product_links = db.relationship("ProductFabric", back_populates="fabric")
    name = db.Column(db.String(255), nullable=False, unique=True)
    code = db.Column(db.String(255), nullable=False, unique=True)
    description = db.Column(db.String(1000), nullable=False)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the Fabric by the given query criterion."""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the Fabric by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_name(cls, name):
        """Retrieves the Fabric by its name."""
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_by_code(cls, code):
        """Retrieves the Fabric by its code."""
        return cls.query.filter(cls.code == code).first()

    @classmethod
    def get_all(cls):
        """Retrieves all the Fabrics."""
        return cls.query.all()
