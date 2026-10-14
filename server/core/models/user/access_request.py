from core import db
from core.libs import helpers
from sqlalchemy import CheckConstraint, Identity, Index, func, text


# Stores verified Entra identities and their access-review decisions.
class AccessRequest(db.Model):
    __tablename__ = "access_requests"

    id = db.Column(db.BigInteger, Identity(always=False), primary_key=True, nullable=False)
    email = db.Column(db.String(255), nullable=False)
    display_name = db.Column(db.String(500), nullable=True)
    entra_tenant_id = db.Column(db.String(255), nullable=False)
    entra_object_id = db.Column(db.String(255), nullable=False)
    status = db.Column(
        db.String(50),
        default="pending",
        server_default=text("'pending'"),
        nullable=False,
    )
    assigned_role_id = db.Column(
        db.Integer, db.ForeignKey("user_role.id", ondelete="RESTRICT"), nullable=True
    )
    reviewed_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    requested_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        server_default=func.now(),
        nullable=False,
    )
    reviewed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index(
            "uq_access_requests_pending_entra_identity",
            "entra_tenant_id",
            "entra_object_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index(
            "uq_access_requests_pending_normalized_email",
            func.lower(func.btrim(email)),
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index(
            "ix_access_requests_status_requested_at",
            "status",
            requested_at.desc(),
        ),
        CheckConstraint(
            "status IN ('pending', 'approved', 'blocked')",
            name="ck_access_requests_status",
        ),
    )

    @classmethod
    def get_by_id(cls, _id: int):
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_by_entra_identity(cls, tenant_id: str, object_id: str):
        return cls.query.filter(
            (cls.entra_tenant_id == tenant_id) & (cls.entra_object_id == object_id)
        ).first()

    @classmethod
    def get_pending_by_entra_identity(cls, tenant_id: str, object_id: str):
        return cls.query.filter(
            cls.entra_tenant_id == tenant_id,
            cls.entra_object_id == object_id,
            cls.status == "pending",
        ).order_by(cls.requested_at.desc()).first()

    @classmethod
    def get_latest_by_entra_identity(cls, tenant_id: str, object_id: str):
        return cls.query.filter(
            cls.entra_tenant_id == tenant_id,
            cls.entra_object_id == object_id,
        ).order_by(cls.requested_at.desc(), cls.id.desc()).first()

    @classmethod
    def get_by_email(cls, email: str):
        normalized_email = email.strip().lower()
        return cls.query.filter(
            func.lower(func.btrim(cls.email)) == normalized_email
        ).first()

    @classmethod
    def get_pending_requests(cls, limit=None):
        query = cls.query.filter(cls.status == "pending").order_by(
            cls.requested_at.desc()
        )
        if limit:
            query = query.limit(limit)
        return query.all()

    @classmethod
    def get_all_with_status(cls, status: str = None):
        query = cls.query
        if status:
            query = query.filter(cls.status == status)
        return query.order_by(cls.status == "pending", cls.requested_at.desc()).all()
