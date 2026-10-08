import enum
from core import db


class TransportCostResponsibilityEnum(enum.Enum):
    VENDOR = "VENDOR"
    COMPANY = "COMPANY"
    SPLIT = "SPLIT"


class QualityReturnTerms(db.Model):
    __tablename__ = "quality_return_terms"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    mrid = db.Column(db.Integer, db.ForeignKey("mr.id"), nullable=False, index=True)

    return_allowed = db.Column(db.Boolean, nullable=False, default=True)
    replacement_allowed = db.Column(db.Boolean, nullable=False, default=True)
    replacement_days_limit = db.Column(db.Integer, nullable=True)
    fault_tolerance_percentage = db.Column(db.Numeric(5, 2), nullable=True)
    transport_cost_responsibility = db.Column(
        db.Enum(TransportCostResponsibilityEnum), nullable=True
    )
    vendor_transport_percentage = db.Column(db.Numeric(5, 2), nullable=True)
    company_transport_percentage = db.Column(db.Numeric(5, 2), nullable=True)
    mode_of_transportation = db.Column(db.String(100), nullable=True)

    # Vendor Approval Flow Fields
    status = db.Column(db.String(50), nullable=False, default="Pending")
    approval_token = db.Column(db.String(100), nullable=True, unique=True, index=True)
    token_expires_at = db.Column(db.DateTime(), nullable=True)
    vendor_response_at = db.Column(db.DateTime(), nullable=True)
    vendor_rejection_reason = db.Column(db.String(500), nullable=True)
    vendor_remarks = db.Column(db.String(500), nullable=True)

    @classmethod
    def get_by_id(cls, id):
        """Retrieves QualityReturnTerms by id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_mrid(cls, mrid):
        """Retrieves QualityReturnTerms by MR id."""
        return cls.query.filter(cls.mrid == mrid).first()

    @classmethod
    def get_by_token(cls, token):
        """Retrieves QualityReturnTerms by approval token."""
        return cls.query.filter(cls.approval_token == token).first()
