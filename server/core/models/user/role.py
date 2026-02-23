from core import db
from sqlalchemy import select


class Role(db.Model):
    __tablename__ = "user_role"

    # TODO update all models methods using the following logic as session.query is legacy(depricated)

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    role = db.Column(db.String(100), nullable=False, unique=True, index=True)
    
    


    @classmethod
    def filter(cls, *criterion):
        return db.session.execute(select(cls).filter(*criterion)).scalars().all()

    @classmethod
    def get_by_id(cls, _id: int):
        return db.session.execute(select(cls).filter(cls.id == _id)).scalars().first()

    @classmethod
    def get_by_role(cls, role: str):
        return (
            db.session.execute(select(cls).filter(cls.role == role)).scalars().first()
        )

    @classmethod
    def get_all(cls):
        return cls.query.all()
