from core import db


class Classification(db.Model):
    __tablename__ = "classifications"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(256), nullable=False, unique=True, index=True)

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the Classification by the given query criterion."""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves the Classification by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_name(cls, name):
        """Retrieves the Classification by its Name."""
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_all(cls):
        """Retrieves all the Classifications."""
        return cls.query.all()
