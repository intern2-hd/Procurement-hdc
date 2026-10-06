from core import db
from core.libs import helpers
from sqlalchemy import text

from .role import Role


class User(db.Model):
    __tablename__ = "users"
    __table_args__ = (
        db.CheckConstraint(
            "status IN ('active', 'pending', 'blocked')",
            name="ck_users_status",
        ),
    )

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    email = db.Column(db.String(255), nullable=True, unique=True, index=True)
    name = db.Column(db.String(500), nullable=True, index=True)
    phone_number = db.Column(db.String(100), nullable=True, index=True)
    password = db.Column(db.String(500), nullable=True)
    role = db.Column(db.Integer, db.ForeignKey(Role.id), nullable=False, index=True)
    status = db.Column(
        db.String(50),
        default="active",
        server_default=text("'active'"),
        nullable=False,
        index=True,
    )
    is_super_admin = db.Column(
        db.Boolean,
        default=False,
        server_default=text("false"),
        nullable=False,
    )

    department = db.Column(db.String(100), nullable=True, index=True)
    location = db.Column(db.String(100), default="Ahmedabad", nullable=True)

    # Bank Details for Vendors (Role 6)
    payment_mode = db.Column(db.String(50), nullable=True)
    bene_account_name = db.Column(db.String(255), nullable=True)
    bene_account_no = db.Column(db.String(100), nullable=True, index=True)
    bene_ifsc = db.Column(db.String(50), nullable=True)

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )
    preferred_product_links = db.relationship(
        "ProductPreferredVendor", back_populates="vendor", cascade="all, delete-orphan"
    )

    @classmethod
    def filter(cls, *criterion):
        db_query = db.session.query(cls)
        return db_query.filter(*criterion)

    @classmethod
    def get_by_id(cls, _id: int):
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_email(cls, email: str):
        return cls.query.filter(cls.email == email).first()

    @classmethod
    def get_by_phone_number(cls, phone_number):
        return cls.query.filter(cls.phone_number.contains(phone_number)).first()

    @classmethod
    def get_by_name(cls, name):
        return cls.query.filter(cls.name == name).first()

    @classmethod
    def get_by_role(cls, role: int):  # use role id as role is fk
        return cls.query.filter(cls.role == role).all()

    @classmethod
    def get_all_vendors(cls):
        return cls.query.filter(cls.role == 6).order_by(cls.name.asc()).all()

    @classmethod
    def get_all_users(cls):
        return (
        cls.query.filter(cls.role != 6)   # Exclude vendors
        .filter(cls.role != 13)          # Also exclude karigars
        .order_by(cls.name.asc())
        .all()
    )

    @classmethod
    def get_all(cls):
        return cls.query.all()

    @classmethod
    def get_by_identifier(cls, identifier):
        return cls.query.filter(
            (cls.email == identifier) | (cls.phone_number == identifier)
        ).first()
