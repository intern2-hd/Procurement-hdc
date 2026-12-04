import enum
from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product.product import Product
from core.models.procurement.pr import PR


class JobWorkPlanStatusEnum(str, enum.Enum):
    PR = "PR"
    RFQ = "RFQ"
    POREQ = "POREQ"
    PO = "PO"
    GateEntry = "GateEntry"
    ParcelIdentification = "ParcelIdentification"
    Completed = "Completed"
    Cancelled = "Cancelled"


class MaterialIssueStatusEnum(str, enum.Enum):
    Pending = "Pending"
    Draft = "Draft"
    Final_Issued = "Final Issued"


class JobWorkPlan(db.Model):
    __tablename__ = "jobwork_plans"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_name = db.Column(db.String(255), nullable=False)

    # Linked Purchase Requisition (PR)
    pr_id = db.Column(db.Integer, db.ForeignKey("pr.id"), nullable=True, index=True)

    # Stage / Status Enum
    status = db.Column(
        db.Enum(JobWorkPlanStatusEnum),
        default=JobWorkPlanStatusEnum.PR,
        nullable=False,
    )

    location = db.Column(db.String(100), default="Ahmedabad", nullable=True)

    # Returns Reconciliation Tracking (Prahlad)
    is_returns_confirmed = db.Column(db.Boolean, default=False, nullable=True)
    returns_confirmed_at = db.Column(db.DateTime, nullable=True)
    returns_confirmed_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    returns_notes = db.Column(db.Text, nullable=True)

    # Closure Tracking
    closed_at = db.Column(db.DateTime, nullable=True)
    closed_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    closure_notes = db.Column(db.Text, nullable=True)

    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

    # Relationships
    return_confirmer = db.relationship("User", foreign_keys=[returns_confirmed_by])
    closer = db.relationship("User", foreign_keys=[closed_by])
    pr = db.relationship("PR", foreign_keys=[pr_id])

    # Relationship to line items
    items = db.relationship(
        "JobWorkPlanItem", backref="plan", cascade="all, delete-orphan"
    )


class JobWorkPlanItem(db.Model):
    __tablename__ = "jobwork_plan_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(
        db.Integer, db.ForeignKey("jobwork_plans.id"), nullable=False, index=True
    )
    sku_id = db.Column(
        db.Integer, db.ForeignKey("products.id"), nullable=False, index=True
    )

    # Quantity requested for job work
    qty = db.Column(db.Float, nullable=False)

    # Vendor assigned for this SKU
    vendor_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)

    # Vendor Rate & Process Type
    vendor_rate = db.Column(db.Float, nullable=True, default=0.0)
    process_type = db.Column(db.String(100), nullable=True)

    # Deadline for vendor delivery
    deadline = db.Column(db.Date, nullable=True)

    # Optional custom remarks per line item
    remarks = db.Column(db.Text, nullable=True)

    # Completed Qty tracking
    completed_qty = db.Column(db.Float, nullable=True, default=0.0)

    # Status of line item
    status = db.Column(
        db.String(50), default="Pending", nullable=True
    )  # Pending, In_Progress, Completed

    # Shortage & settlement tracking
    settled_shortage_qty = db.Column(db.Float, default=0.0, nullable=True)
    settlement_note = db.Column(db.Text, nullable=True)
    is_settled = db.Column(db.Boolean, default=False, nullable=True)

    # Material issue status (Pending, Draft, Final Issued)
    material_issue_status = db.Column(
        db.Enum(MaterialIssueStatusEnum, native_enum=False),
        default=MaterialIssueStatusEnum.Pending,
        nullable=True,
    )

    # Line-wise Returns Reconciliation Tracking (Prahlad)
    is_returns_confirmed = db.Column(db.Boolean, default=False, nullable=True)
    returns_confirmed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    returns_confirmed_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    returns_notes = db.Column(db.Text, nullable=True)

    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, onupdate=helpers.get_ist_now)

    # Relationships
    product = db.relationship("Product", foreign_keys=[sku_id])
    vendor = db.relationship("User", foreign_keys=[vendor_id])
    return_confirmer = db.relationship("User", foreign_keys=[returns_confirmed_by])
