from core import db
from core.libs import helpers


class Tag(db.Model):
    __tablename__ = "tags"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    product_links = db.relationship("ProductTag", back_populates="tag")
    name = db.Column(db.String(255), nullable=False, unique=True, index=True)
    owners = db.Column(db.String, nullable=True, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    created_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=False, index=True
    )
    updated_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the Tag by the given query criterion."""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the Tag by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_name(cls, name):
        """Retrieves the Tag by its name."""
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_all(cls):
        """Retrieves all the Tags."""
        return cls.query.all()
