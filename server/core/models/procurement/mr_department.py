from core import db
from core.libs import helpers
from core.models.user.user import User


class MRDepartment(db.Model):
    __tablename__ = "mr_departments"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(100), nullable=False, unique=True, index=True)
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

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the MR Department from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_name(cls, name):
        """Retrieves the MR Department from its name."""
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()
