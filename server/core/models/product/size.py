from core import db


class Size(db.Model):
    __tablename__ = "product_size"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    name = db.Column(db.String(255), nullable=False, unique=True, index=True)
    code = db.Column(db.String(10), nullable=True)

    @classmethod
    def filter(cls, *criterion):
        """Retrieves the productSize by the given query criterion"""
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_by_id(cls, _id):
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_name(cls, name):
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_all(cls):
        return cls.query.all()
